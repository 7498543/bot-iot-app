import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_HOST, normalizeHost } from './protocol';

/**
 * 本地持久化：最近使用的地址、最近设备（来自 hello.mac 去重）、调试开关。
 * 所有读写都吞掉异常 —— 存储坏了也不该让控制台崩溃。
 */

const KEY_ADDRESS = 'botcar.v1.address';
const KEY_RECENT = 'botcar.v1.recentDevices';
const KEY_DEBUG = 'botcar.v1.showDebug';

export interface RecentDevice {
  /** 来自 hello.mac，用于去重 */
  mac: string;
  ip: string;
  ssid: string;
  fw: string;
  /** 最近一次收到 hello 的时间戳 */
  lastSeen: number;
}

export interface StoredSettings {
  address: string;
  showDebug: boolean;
  recent: RecentDevice[];
}

const MAX_RECENT = 5;

export async function loadSettings(): Promise<StoredSettings> {
  try {
    const [rawAddress, rawRecent, rawDebug] = await AsyncStorage.multiGet([
      KEY_ADDRESS,
      KEY_RECENT,
      KEY_DEBUG,
    ]);
    const address = normalizeHost(rawAddress[1] ?? '') || DEFAULT_HOST;
    const recent = parseRecent(rawRecent[1]);
    return {
      address,
      showDebug: rawDebug[1] === '1',
      recent,
    };
  } catch {
    return { address: DEFAULT_HOST, showDebug: false, recent: [] };
  }
}

function parseRecent(raw: string | null | undefined): RecentDevice[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const list: RecentDevice[] = [];
    for (const item of parsed) {
      if (typeof item !== 'object' || item === null) continue;
      const rec = item as Record<string, unknown>;
      const ip = typeof rec.ip === 'string' ? rec.ip : '';
      if (!normalizeHost(ip)) continue;
      list.push({
        mac: typeof rec.mac === 'string' ? rec.mac : '',
        ip: normalizeHost(ip),
        ssid: typeof rec.ssid === 'string' ? rec.ssid : '',
        fw: typeof rec.fw === 'string' ? rec.fw : '',
        lastSeen: typeof rec.lastSeen === 'number' ? rec.lastSeen : 0,
      });
    }
    return list.slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export async function saveAddress(address: string): Promise<void> {
  const host = normalizeHost(address);
  if (!host) return;
  try {
    await AsyncStorage.setItem(KEY_ADDRESS, host);
  } catch {
    // 忽略：下次启动只是回到默认地址
  }
}

export async function saveShowDebug(value: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_DEBUG, value ? '1' : '0');
  } catch {
    // 忽略
  }
}

/** 插入/更新最近设备（按 mac 去重），返回最新列表（新→旧） */
export async function upsertRecentDevice(device: RecentDevice): Promise<RecentDevice[]> {
  let list: RecentDevice[] = [];
  try {
    const raw = await AsyncStorage.getItem(KEY_RECENT);
    list = parseRecent(raw);
  } catch {
    list = [];
  }
  const key = device.mac || device.ip;
  const filtered = list.filter((item) => (item.mac || item.ip) !== key);
  const next = [device, ...filtered].slice(0, MAX_RECENT);
  try {
    await AsyncStorage.setItem(KEY_RECENT, JSON.stringify(next));
  } catch {
    // 忽略
  }
  return next;
}

export async function readRecentDevices(): Promise<RecentDevice[]> {
  try {
    return parseRecent(await AsyncStorage.getItem(KEY_RECENT));
  } catch {
    return [];
  }
}

export async function clearRecentDevices(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY_RECENT);
  } catch {
    // 忽略
  }
}
