import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';

import { hapticError, hapticSuccess } from './haptics';
import {
  DEFAULT_HOST,
  DRIVE_KEEPALIVE_MS,
  DRIVE_MIN_INTERVAL_MS,
  HELLO_TIMEOUT_MS,
  PING_INTERVAL_MS,
  RECONNECT_DELAYS_MS,
  STATE_TIMEOUT_MS,
  clamp,
  clamp01,
  normalizeHost,
  parseServerMessage,
  wsUrl,
  type ClientMessage,
  type HelloMessage,
  type Mode,
  type StateMessage,
} from './protocol';
import {
  clearRecentDevices,
  loadSettings,
  saveAddress,
  saveShowDebug,
  upsertRecentDevice,
  type RecentDevice,
} from './storage';

/* ------------------------------------------------------------------ */
/* 类型                                                               */
/* ------------------------------------------------------------------ */

export type LinkStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';
export type ToastTone = 'info' | 'warning' | 'error' | 'success';

export interface ToastState {
  id: number;
  tone: ToastTone;
  text: string;
}

export interface BotError {
  code: string;
  msg: string;
  at: number;
}

export interface BotCarContextValue {
  /** 链路状态：收到 hello 才算 connected */
  status: LinkStatus;
  /** 当前（或最近一次）目标地址 */
  address: string;
  /** 小车的 hello（设备信息） */
  hello: HelloMessage | null;
  /** 最近一条 state（10 Hz） */
  telemetry: StateMessage | null;
  /** true = 超过 5 s 没收到 state，UI 降级但 WS 仍在 */
  stale: boolean;
  /** ping/pong 往返时间 */
  rttMs: number | null;
  /** 当前重连尝试次数（0 = 未在重连） */
  attempt: number;
  /** 最近一次 error 报文 */
  error: BotError | null;
  toast: ToastState | null;
  /** 是否在控制台显示原始 JSON */
  showDebug: boolean;
  /** 最近一条原始报文（截断） */
  lastRaw: string;
  recent: RecentDevice[];
  /** 本地期望模式：未连接也可预选，连接后自动同步 */
  desiredMode: Mode;
  /** 本地期望速度 0..1 */
  desiredSpeed: number;

  connect: (address: string) => void;
  disconnect: () => void;
  retry: () => void;
  sendDrive: (l: number, r: number) => void;
  stop: () => void;
  setMode: (mode: Mode) => void;
  setSpeed: (value: number) => void;
  setDefaultAddress: (address: string) => boolean;
  setShowDebug: (value: boolean) => void;
  clearRecent: () => void;
  clearError: () => void;
  showToast: (text: string, tone?: ToastTone) => void;
  clearToast: () => void;
}

const ERROR_LABELS: Record<string, string> = {
  bad_json: '报文格式错误',
  bad_cmd: '未知指令',
  cam_busy: '摄像头忙',
  not_allowed: '当前状态不允许',
};

function errorLabel(code: string): string {
  return ERROR_LABELS[code] ?? code;
}

type Timer = ReturnType<typeof setTimeout>;

/* ------------------------------------------------------------------ */
/* Context                                                            */
/* ------------------------------------------------------------------ */

const BotCarContext = createContext<BotCarContextValue | null>(null);

export function useBotCar(): BotCarContextValue {
  const value = useContext(BotCarContext);
  if (!value) {
    throw new Error('useBotCar 必须在 <BotCarProvider> 内使用');
  }
  return value;
}

/* ------------------------------------------------------------------ */
/* Provider                                                           */
/* ------------------------------------------------------------------ */

export function BotCarProvider({ children }: { children: React.ReactNode }) {
  /* ---------------- 状态 ---------------- */
  const [status, setStatus] = useState<LinkStatus>('idle');
  const [address, setAddress] = useState(DEFAULT_HOST);
  const [hello, setHello] = useState<HelloMessage | null>(null);
  const [telemetry, setTelemetry] = useState<StateMessage | null>(null);
  const [stale, setStale] = useState(false);
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<BotError | null>(null);
  const [toast, setToastState] = useState<ToastState | null>(null);
  const [showDebug, setShowDebugState] = useState(false);
  const [lastRaw, setLastRaw] = useState('');
  const [recent, setRecent] = useState<RecentDevice[]>([]);
  const [desiredMode, setDesiredModeState] = useState<Mode>('manual');
  const [desiredSpeed, setDesiredSpeedState] = useState(0.6);

  /* ---------------- 可变引用（供稳定回调读取） ---------------- */
  const wsRef = useRef<WebSocket | null>(null);
  const manualRef = useRef(true); // 未发起连接前，任何 close 都不该重连
  const targetRef = useRef(DEFAULT_HOST);
  const attemptRef = useRef(0);
  const statusRef = useRef<LinkStatus>('idle');
  const helloRef = useRef<HelloMessage | null>(null);
  const lastStateAtRef = useRef<number>(0);
  const desiredModeRef = useRef<Mode>('manual');
  const desiredSpeedRef = useRef(0.6);

  const holdingRef = useRef(false); // 摇杆是否按住（用于 100ms 保活）
  const lastDriveRef = useRef<{ l: number; r: number } | null>(null);
  const lastDriveAtRef = useRef(0);
  const pendingDriveRef = useRef<{ l: number; r: number } | null>(null);
  const driveTimerRef = useRef<Timer | null>(null);

  const lastSpeedAtRef = useRef(0);
  const pendingSpeedRef = useRef<number | null>(null);
  const speedTimerRef = useRef<Timer | null>(null);

  const pendingPingsRef = useRef<Map<number, number>>(new Map());
  const reconnectTimerRef = useRef<Timer | null>(null);
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const helloTimerRef = useRef<Timer | null>(null);
  const toastTimerRef = useRef<Timer | null>(null);
  const toastSeqRef = useRef(0);
  const offlineHintAtRef = useRef(0);
  const mountedRef = useRef(true);

  /* ---------------- 基础动作（全部稳定，只依赖 refs） ---------------- */

  const sendRaw = useCallback((msg: ClientMessage): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }, []);

  const clearToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastState(null);
  }, []);

  const pushToast = useCallback((text: string, tone: ToastTone = 'info') => {
    toastSeqRef.current += 1;
    const id = toastSeqRef.current;
    setToastState({ id, tone, text });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(
      () => {
        toastTimerRef.current = null;
        setToastState((current) => (current && current.id === id ? null : current));
      },
      tone === 'error' ? 5000 : 3500,
    );
  }, []);

  const closeSocket = useCallback(() => {
    const ws = wsRef.current;
    wsRef.current = null;
    if (!ws) return;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    try {
      ws.close();
    } catch {
      // 已经关了，忽略
    }
  }, []);

  const clearConnectTimers = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingTimerRef.current) {
      clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    if (helloTimerRef.current) {
      clearTimeout(helloTimerRef.current);
      helloTimerRef.current = null;
    }
    pendingPingsRef.current.clear();
  }, []);

  const startPing = useCallback(() => {
    if (pingTimerRef.current) clearInterval(pingTimerRef.current);
    const tick = () => {
      const t = Date.now();
      if (sendRaw({ type: 'ping', t })) {
        pendingPingsRef.current.set(t, t);
        for (const key of pendingPingsRef.current.keys()) {
          if (t - key > 60000) pendingPingsRef.current.delete(key);
        }
      }
    };
    tick();
    pingTimerRef.current = setInterval(tick, PING_INTERVAL_MS);
  }, [sendRaw]);

  const clearDriveState = useCallback(() => {
    holdingRef.current = false;
    lastDriveRef.current = null;
    pendingDriveRef.current = null;
    if (driveTimerRef.current) {
      clearTimeout(driveTimerRef.current);
      driveTimerRef.current = null;
    }
  }, []);

  const persistHello = useCallback(async (msg: HelloMessage) => {
    const ip = normalizeHost(msg.ip) || targetRef.current;
    const list = await upsertRecentDevice({
      mac: msg.mac,
      ip,
      ssid: msg.ap_ssid,
      fw: msg.fw,
      lastSeen: Date.now(),
    });
    if (mountedRef.current) setRecent(list);
  }, []);

  /* ---------------- 打开 WebSocket ---------------- */

  const openSocketRef = useRef<(host: string) => void>(() => {});

  const scheduleReconnect = useCallback(() => {
    if (manualRef.current) {
      statusRef.current = 'idle';
      setStatus('idle');
      return;
    }
    const currentAttempt = attemptRef.current;
    const delay = RECONNECT_DELAYS_MS[Math.min(currentAttempt, RECONNECT_DELAYS_MS.length - 1)] ?? 5000;
    attemptRef.current = currentAttempt + 1;
    setAttempt(currentAttempt + 1);
    statusRef.current = 'reconnecting';
    setStatus('reconnecting');
    setRttMs(null);
    setTelemetry(null);
    setStale(false);
    clearDriveState();

    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null;
      if (manualRef.current) return;
      openSocketRef.current(targetRef.current);
    }, delay);

    if (currentAttempt === 2) {
      pushToast('连不上小车：请确认已连接 BotCar-S3-XXXX 热点', 'warning');
    }
  }, [clearDriveState, pushToast]);

  const openSocket = useCallback(
    (rawHost: string) => {
      const host = normalizeHost(rawHost);
      if (!host) {
        pushToast('地址无效，例如 192.168.4.1', 'error');
        return;
      }
      closeSocket();
      clearConnectTimers();
      clearDriveState();
      targetRef.current = host;
      helloRef.current = null;
      setHello(null);
      setTelemetry(null);
      setRttMs(null);
      setStale(false);
      lastStateAtRef.current = 0;
      statusRef.current = attemptRef.current > 0 ? 'reconnecting' : 'connecting';
      setStatus(statusRef.current);

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl(host));
      } catch {
        pushToast('无法建立 WebSocket 连接', 'error');
        scheduleReconnect();
        return;
      }
      wsRef.current = ws;

      // 连上但迟迟不握手：关掉重连，避免永远停在“连接中”
      helloTimerRef.current = setTimeout(() => {
        helloTimerRef.current = null;
        if (wsRef.current !== ws || helloRef.current) return;
        pushToast('小车没有回应 hello，正在重试', 'warning');
        try {
          ws.close();
        } catch {
          // 忽略
        }
      }, HELLO_TIMEOUT_MS);

      ws.onopen = () => {
        // 协议要求：必须等小车的 hello，才算连接成功。
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws) return;
        const raw = typeof event.data === 'string' ? event.data : '';
        if (!raw) return;
        setLastRaw(raw.length > 1200 ? `${raw.slice(0, 1200)}…` : raw);
        const msg = parseServerMessage(raw);
        if (!msg) return;

        if (msg.type === 'hello') {
          if (helloTimerRef.current) {
            clearTimeout(helloTimerRef.current);
            helloTimerRef.current = null;
          }
          helloRef.current = msg;
          setHello(msg);
          statusRef.current = 'connected';
          setStatus('connected');
          attemptRef.current = 0;
          setAttempt(0);
          setError(null);
          setRttMs(null);
          setTelemetry(null);
          setStale(false);
          lastStateAtRef.current = Date.now();
          startPing();
          // 恢复订阅：客户端 hello + 上次的模式/速度
          sendRaw({ type: 'hello', client: 'botcar-app', ver: 1 });
          sendRaw({ type: 'mode', mode: desiredModeRef.current });
          sendRaw({ type: 'speed', value: desiredSpeedRef.current });
          void persistHello(msg);
          hapticSuccess();
          pushToast(`已连接 ${msg.ap_ssid || msg.ip || host}`, 'success');
          return;
        }

        if (msg.type === 'state') {
          lastStateAtRef.current = Date.now();
          setTelemetry(msg);
          setStale(false);
          return;
        }

        if (msg.type === 'pong') {
          const sentAt = pendingPingsRef.current.get(msg.t);
          if (sentAt !== undefined) {
            pendingPingsRef.current.delete(msg.t);
            const rtt = Date.now() - sentAt;
            if (rtt >= 0 && rtt < 5000) setRttMs(rtt);
          }
          return;
        }

        if (msg.type === 'error') {
          setError({ code: msg.code, msg: msg.msg, at: Date.now() });
          hapticError();
          pushToast(`${errorLabel(msg.code)}：${msg.msg}`, 'error');
        }
      };

      ws.onerror = () => {
        // RN 的 onerror 不带细节，统一在 onclose 里重连。
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        wsRef.current = null;
        clearConnectTimers();
        const wasConnected = helloRef.current !== null;
        helloRef.current = null;
        setHello(null);
        setTelemetry(null);
        setRttMs(null);
        setStale(false);
        clearDriveState();
        lastStateAtRef.current = 0;
        if (manualRef.current) {
          statusRef.current = 'idle';
          setStatus('idle');
          return;
        }
        if (wasConnected) {
          pushToast('连接断开，正在自动重连…', 'warning');
        }
        scheduleReconnect();
      };
    },
    [
      clearConnectTimers,
      clearDriveState,
      closeSocket,
      persistHello,
      pushToast,
      scheduleReconnect,
      sendRaw,
      startPing,
    ],
  );

  useEffect(() => {
    openSocketRef.current = openSocket;
  }, [openSocket]);

  /* ---------------- 对外动作 ---------------- */

  const connect = useCallback(
    (input: string) => {
      const host = normalizeHost(input);
      if (!host) {
        pushToast('地址无效，例如 192.168.4.1', 'error');
        return;
      }
      manualRef.current = false;
      attemptRef.current = 0;
      setAttempt(0);
      setAddress(host);
      void saveAddress(host);
      openSocket(host);
    },
    [openSocket, pushToast],
  );

  const disconnect = useCallback(() => {
    manualRef.current = true;
    clearConnectTimers();
    closeSocket();
    clearDriveState();
    attemptRef.current = 0;
    setAttempt(0);
    helloRef.current = null;
    setHello(null);
    setTelemetry(null);
    setRttMs(null);
    setStale(false);
    setError(null);
    lastStateAtRef.current = 0;
    statusRef.current = 'idle';
    setStatus('idle');
    pushToast('已断开连接', 'info');
  }, [clearConnectTimers, clearDriveState, closeSocket, pushToast]);

  const retry = useCallback(() => {
    manualRef.current = false;
    attemptRef.current = 0;
    setAttempt(0);
    openSocket(targetRef.current);
  }, [openSocket]);

  const sendDriveNow = useCallback(
    (l: number, r: number) => {
      if (sendRaw({ type: 'drive', l, r })) {
        lastDriveAtRef.current = Date.now();
      }
    },
    [sendRaw],
  );

  const sendDrive = useCallback(
    (l: number, r: number) => {
      const cl = clamp(l, -1, 1);
      const cr = clamp(r, -1, 1);
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      holdingRef.current = true;
      lastDriveRef.current = { l: cl, r: cr };
      const now = Date.now();
      const wait = DRIVE_MIN_INTERVAL_MS - (now - lastDriveAtRef.current);
      if (wait <= 0) {
        sendDriveNow(cl, cr);
        return;
      }
      pendingDriveRef.current = { l: cl, r: cr };
      if (driveTimerRef.current === null) {
        driveTimerRef.current = setTimeout(() => {
          driveTimerRef.current = null;
          const pending = pendingDriveRef.current;
          pendingDriveRef.current = null;
          if (pending && holdingRef.current) sendDriveNow(pending.l, pending.r);
        }, wait);
      }
    },
    [sendDriveNow],
  );

  const stop = useCallback(() => {
    clearDriveState();
    sendRaw({ type: 'stop' });
  }, [clearDriveState, sendRaw]);

  const setMode = useCallback(
    (mode: Mode) => {
      desiredModeRef.current = mode;
      setDesiredModeState(mode);
      const ok = sendRaw({ type: 'mode', mode });
      if (!ok && Date.now() - offlineHintAtRef.current > 4000) {
        offlineHintAtRef.current = Date.now();
        pushToast('未连接：模式已记下，连接后自动同步', 'info');
      }
    },
    [pushToast, sendRaw],
  );

  const sendSpeedNow = useCallback(
    (value: number) => {
      if (sendRaw({ type: 'speed', value })) lastSpeedAtRef.current = Date.now();
    },
    [sendRaw],
  );

  const setSpeed = useCallback(
    (value: number) => {
      const v = clamp01(value);
      desiredSpeedRef.current = v;
      setDesiredSpeedState(v);
      const now = Date.now();
      const wait = 100 - (now - lastSpeedAtRef.current);
      if (wait <= 0) {
        sendSpeedNow(v);
        return;
      }
      pendingSpeedRef.current = v;
      if (speedTimerRef.current === null) {
        speedTimerRef.current = setTimeout(() => {
          speedTimerRef.current = null;
          const pending = pendingSpeedRef.current;
          pendingSpeedRef.current = null;
          if (pending !== null) sendSpeedNow(pending);
        }, wait);
      }
    },
    [sendSpeedNow],
  );

  const setDefaultAddress = useCallback(
    (input: string): boolean => {
      const host = normalizeHost(input);
      if (!host) {
        pushToast('地址无效，例如 192.168.4.1', 'error');
        return false;
      }
      setAddress(host);
      void saveAddress(host);
      pushToast('默认地址已保存', 'success');
      return true;
    },
    [pushToast],
  );

  const changeShowDebug = useCallback((value: boolean) => {
    setShowDebugState(value);
    void saveShowDebug(value);
  }, []);

  const clearRecent = useCallback(() => {
    void clearRecentDevices().then(() => {
      if (mountedRef.current) setRecent([]);
      pushToast('已清除最近设备', 'success');
    });
  }, [pushToast]);

  const clearError = useCallback(() => setError(null), []);

  /* ---------------- 生命周期 ---------------- */

  // 读取本地设置（不自动连接：没有小车时也要完整可用）
  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    void loadSettings().then((settings) => {
      if (cancelled) return;
      setAddress(settings.address);
      setRecent(settings.recent);
      setShowDebugState(settings.showDebug);
      targetRef.current = settings.address;
    });
    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, []);

  // 卸载时收尾：停表、关连接
  useEffect(() => {
    return () => {
      manualRef.current = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) clearInterval(pingTimerRef.current);
      if (helloTimerRef.current) clearTimeout(helloTimerRef.current);
      if (driveTimerRef.current) clearTimeout(driveTimerRef.current);
      if (speedTimerRef.current) clearTimeout(speedTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {
          // 忽略
        }
      }
    };
  }, []);

  // state 看门狗：5 s 没消息就降级（但不断开 WS）
  useEffect(() => {
    const timer = setInterval(() => {
      if (statusRef.current !== 'connected') return;
      const last = lastStateAtRef.current;
      if (last > 0 && Date.now() - last > STATE_TIMEOUT_MS) setStale(true);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // 摇杆按住不动时的保活：只在最近 100 ms 没发过 drive 时补一条，
  // 与 20 Hz 节流共用 lastDriveAt，因此总频率不会超过 20 Hz。
  useEffect(() => {
    const timer = setInterval(() => {
      if (!holdingRef.current) return;
      const drive = lastDriveRef.current;
      if (!drive) return;
      if (Date.now() - lastDriveAtRef.current >= DRIVE_KEEPALIVE_MS) {
        sendDriveNow(drive.l, drive.r);
      }
    }, 60);
    return () => clearInterval(timer);
  }, [sendDriveNow]);

  // 切后台立即停车（固件 800 ms 失联保护之外的额外保险）
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') {
        clearDriveState();
        sendRaw({ type: 'stop' });
      }
    });
    return () => sub.remove();
  }, [clearDriveState, sendRaw]);

  /* ---------------- 暴露 ---------------- */

  const value = useMemo<BotCarContextValue>(
    () => ({
      status,
      address,
      hello,
      telemetry,
      stale,
      rttMs,
      attempt,
      error,
      toast,
      showDebug,
      lastRaw,
      recent,
      desiredMode,
      desiredSpeed,
      connect,
      disconnect,
      retry,
      sendDrive,
      stop,
      setMode,
      setSpeed,
      setDefaultAddress,
      setShowDebug: changeShowDebug,
      clearRecent,
      clearError,
      showToast: pushToast,
      clearToast,
    }),
    [
      address,
      attempt,
      changeShowDebug,
      clearError,
      clearRecent,
      clearToast,
      connect,
      disconnect,
      desiredMode,
      desiredSpeed,
      error,
      hello,
      lastRaw,
      pushToast,
      recent,
      retry,
      rttMs,
      sendDrive,
      setMode,
      setSpeed,
      setDefaultAddress,
      showDebug,
      stale,
      status,
      stop,
      telemetry,
      toast,
    ],
  );

  return <BotCarContext.Provider value={value}>{children}</BotCarContext.Provider>;
}
