/**
 * BotCar 通信协议 v1 —— 与 `D:/codebase/bots/PROTOCOL.md` 一一对应。
 *
 * 这里只做两件事：
 *  1) 用 TypeScript 类型描述协议字段；
 *  2) 把网络上收到的 JSON 做“防御式”解析（字段缺失 / 类型不对时给安全默认值），
 *     绝不让一条脏报文把 App 打崩。
 *
 * 协议有任何改动，必须同时改 PROTOCOL.md、这里、以及 use-botcar.ts。
 */

/* ------------------------------------------------------------------ */
/* 常量                                                               */
/* ------------------------------------------------------------------ */

/** AP 直连默认地址 */
export const DEFAULT_HOST = '192.168.4.1';
/** 小车热点名后缀说明（真实 SSID 由 MAC 末四位决定，如 BotCar-S3-6968） */
export const AP_SSID_PREFIX = 'BotCar-S3-';
/** 热点密码 */
export const AP_PASSWORD = 'botcar123';
/** WebSocket 路径 */
export const WS_PATH = '/ws';
/** MJPEG 流路径 */
export const STREAM_PATH = '/stream';
/** ping 周期：每 5 s 一次 */
export const PING_INTERVAL_MS = 5000;
/** 5 s 没收到 state 判定为“数据中断”（但仍保持 WS） */
export const STATE_TIMEOUT_MS = 5000;
/** drive 最小发送间隔：20 Hz */
export const DRIVE_MIN_INTERVAL_MS = 50;
/** 摇杆按住不动时的保活重发间隔（远小于固件 800 ms 失联保护） */
export const DRIVE_KEEPALIVE_MS = 100;
/** 固件失联保护：800 ms 没收到 drive/stop 就自动停车 */
export const FIRMWARE_FAILSAFE_MS = 800;
/** 超声波无回波 */
export const DIST_NO_ECHO = 65535;

/** 断线重连退避：1 s → 2 s → 4 s → 5 s（封顶） */
export const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 5000] as const;

/** 收到 hello 之前的超时（超过就关掉重连，避免“连上了但没握手”卡死） */
export const HELLO_TIMEOUT_MS = 6000;

/* ------------------------------------------------------------------ */
/* 基础类型                                                           */
/* ------------------------------------------------------------------ */

export type Mode = 'manual' | 'track' | 'avoid';

export const MODE_ITEMS: readonly { value: Mode; label: string; hint: string }[] = [
  { value: 'manual', label: '手动', hint: '摇杆直驱' },
  { value: 'track', label: '循迹', hint: '跟随黑线' },
  { value: 'avoid', label: '避障', hint: '超声波避障' },
];

export function isMode(value: unknown): value is Mode {
  return value === 'manual' || value === 'track' || value === 'avoid';
}

export function modeLabel(mode: Mode | string | null | undefined): string {
  switch (mode) {
    case 'manual':
      return '手动';
    case 'track':
      return '循迹';
    case 'avoid':
      return '避障';
    default:
      return '未知';
  }
}

/** 小车 hello 报文（连接成功的唯一判据） */
export interface HelloMessage {
  type: 'hello';
  fw: string;
  chip: string;
  mac: string;
  ap_ssid: string;
  ip: string;
  camera: boolean;
  sim: boolean;
}

/** 摄像头状态 */
export interface CamState {
  ok: boolean;
  w: number;
  h: number;
  fps: number;
}

/** state 报文里的遥测字段（10 Hz） */
export interface BotState {
  mode: Mode;
  l: number;
  r: number;
  speed: number;
  sim: boolean;
  dist_mm: number;
  line: [number, number, number];
  batt_mv: number;
  rssi: number;
  uptime_ms: number;
  cam: CamState;
  heap: number;
  psram: number;
  ap_clients: number;
}

export interface StateMessage extends BotState {
  type: 'state';
}

export interface PongMessage {
  type: 'pong';
  t: number;
}

export interface AckMessage {
  type: 'ack';
  seq?: number;
}

export interface ErrorMessage {
  type: 'error';
  code: string;
  msg: string;
}

export type ServerMessage = HelloMessage | StateMessage | PongMessage | AckMessage | ErrorMessage;

/** App → 小车 */
export type ClientMessage =
  | { type: 'hello'; client: 'botcar-app'; ver: 1 }
  | { type: 'drive'; l: number; r: number }
  | { type: 'stop' }
  | { type: 'mode'; mode: Mode }
  | { type: 'speed'; value: number }
  | { type: 'ping'; t: number };

/* ------------------------------------------------------------------ */
/* 地址工具                                                           */
/* ------------------------------------------------------------------ */

/**
 * 把用户输入的地址整理成 `host[:port]`：
 * - 去掉 `http://` / `ws://` 前缀与路径
 * - 去掉空白
 * - 只接受 IPv4 / 主机名 / 可选的端口（本版不支持 IPv6 字面量）
 */
export function normalizeHost(input: string): string {
  let s = (input ?? '').trim();
  if (!s) return '';
  s = s.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
  s = s.replace(/[/?#].*$/, '');
  s = s.replace(/\s+/g, '');
  if (!s) return '';
  if (!/^[A-Za-z0-9][A-Za-z0-9.-]*(:\d{1,5})?$/.test(s)) return '';
  return s.toLowerCase();
}

export function isValidHost(input: string): boolean {
  return normalizeHost(input).length > 0;
}

export function wsUrl(host: string): string {
  return `ws://${host}${WS_PATH}`;
}

export function httpBaseUrl(host: string): string {
  return `http://${host}`;
}

export function streamUrl(host: string): string {
  return `http://${host}${STREAM_PATH}`;
}

/* ------------------------------------------------------------------ */
/* 数值工具                                                           */
/* ------------------------------------------------------------------ */

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * 摇杆归一化坐标 → 左右轮占空比（差速：右转时左轮快、右轮慢）。
 * x ∈ [-1,1] 向右为正，y ∈ [-1,1] 向下为正（屏幕坐标）。
 * 带 12% 径向死区，死区内输出 0；死区外重新映射到 0..1，避免起手突跳。
 */
export const STICK_DEADZONE = 0.12;

export function driveFromStick(x: number, y: number): { l: number; r: number } {
  const mag = Math.min(1, Math.hypot(x, y));
  if (!Number.isFinite(mag) || mag <= STICK_DEADZONE) {
    return { l: 0, r: 0 };
  }
  const scaled = (mag - STICK_DEADZONE) / (1 - STICK_DEADZONE);
  // 单位方向 × 重新映射后的幅度
  const nx = (x / mag) * scaled;
  const ny = (y / mag) * scaled;
  const forward = -ny; // 屏幕向上 = 前进
  const turn = nx; // 向右 = 右转
  return {
    l: round3(clamp(forward + turn, -1, 1)),
    r: round3(clamp(forward - turn, -1, 1)),
  };
}

/* ------------------------------------------------------------------ */
/* 展示格式化                                                         */
/* ------------------------------------------------------------------ */

/** batt_mv → "4.98 V"；0 视为无效读数 */
export function formatVoltage(mv: number): string {
  if (!Number.isFinite(mv) || mv <= 0) return '—';
  return `${(mv / 1000).toFixed(2)} V`;
}

/**
 * 电量百分比：按单节锂电（1S）3.2 V–4.2 V 粗略估算。
 * 协议没有给出电池串数，所以 UI 上必须标注“1S 估算”，
 * 真实车型如果是 2S/3S，请只把电压当权威值。
 */
export function estimateBatteryPercent1S(mv: number): number | null {
  if (!Number.isFinite(mv) || mv <= 0) return null;
  const percent = ((mv - 3200) / (4200 - 3200)) * 100;
  return Math.round(clamp(percent, 0, 100));
}

export function formatUptime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '--:--';
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** 距离：65535 表示无回波 */
export function formatDistanceCm(distMm: number): string {
  if (!Number.isFinite(distMm) || distMm === DIST_NO_ECHO || distMm < 0) return '—';
  return (distMm / 10).toFixed(1);
}

/** RSSI → 0..4 格信号；未连接路由器时固件给 0 */
export function rssiBars(rssi: number): number {
  if (!Number.isFinite(rssi) || rssi === 0) return 0;
  if (rssi >= -55) return 4;
  if (rssi >= -65) return 3;
  if (rssi >= -75) return 2;
  if (rssi >= -88) return 1;
  return 0;
}

/* ------------------------------------------------------------------ */
/* 防御式解析                                                         */
/* ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function int(value: unknown, fallback: number): number {
  const n = num(value, fallback);
  return Math.round(n);
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

/**
 * 解析一条服务端报文。无法识别（非 JSON / 未知 type）时返回 null，
 * 调用方应忽略而不是抛错。
 */
export function parseServerMessage(raw: string): ServerMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data) || typeof data.type !== 'string') return null;

  switch (data.type) {
    case 'hello':
      return {
        type: 'hello',
        fw: str(data.fw, '未知固件'),
        chip: str(data.chip, ''),
        mac: str(data.mac, ''),
        ap_ssid: str(data.ap_ssid, ''),
        ip: str(data.ip, ''),
        camera: bool(data.camera, false),
        sim: bool(data.sim, false),
      };

    case 'state': {
      const camRaw = isRecord(data.cam) ? data.cam : {};
      const lineRaw = Array.isArray(data.line) ? data.line : [];
      const modeRaw = data.mode;
      return {
        type: 'state',
        // 固件以后新增模式时，App 不崩溃，按手动展示（原始值见调试面板）
        mode: isMode(modeRaw) ? modeRaw : 'manual',
        l: clamp(num(data.l, 0), -1, 1),
        r: clamp(num(data.r, 0), -1, 1),
        speed: clamp01(num(data.speed, 0)),
        sim: bool(data.sim, false),
        dist_mm: int(data.dist_mm, DIST_NO_ECHO),
        line: [int(lineRaw[0], 0), int(lineRaw[1], 0), int(lineRaw[2], 0)],
        batt_mv: int(data.batt_mv, 0),
        rssi: int(data.rssi, 0),
        uptime_ms: int(data.uptime_ms, 0),
        cam: {
          ok: bool(camRaw.ok, false),
          w: int(camRaw.w, 0),
          h: int(camRaw.h, 0),
          fps: num(camRaw.fps, 0),
        },
        heap: int(data.heap, 0),
        psram: int(data.psram, 0),
        ap_clients: int(data.ap_clients, 0),
      };
    }

    case 'pong':
      return { type: 'pong', t: num(data.t, 0) };

    case 'ack':
      return { type: 'ack', seq: typeof data.seq === 'number' ? data.seq : undefined };

    case 'error':
      return {
        type: 'error',
        code: str(data.code, 'unknown'),
        msg: str(data.msg, '未知错误'),
      };

    default:
      return null;
  }
}
