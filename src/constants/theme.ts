import { Platform, type TextStyle } from 'react-native';

/**
 * BotCar 深色科技风设计令牌。
 * 只放颜色 / 尺寸这类“无状态”常量，页面里不要再硬编码色值。
 */
export const C = {
  /** 页面背景 */
  bg: '#070D18',
  /** 卡片背景 */
  card: '#111A2B',
  /** 卡片内部次级背景（输入框、按钮底） */
  cardAlt: '#0C1523',
  /** 描边 */
  border: '#1E2A3F',
  /** 主色（青） */
  primary: '#22D3EE',
  /** 主色低透明度填充 */
  primarySoft: 'rgba(34, 211, 238, 0.14)',
  /** 警示橙 */
  warning: '#F59E0B',
  /** 警示橙低透明度填充 */
  warningSoft: 'rgba(245, 158, 11, 0.14)',
  /** 危险红 */
  danger: '#EF4444',
  /** 危险红低透明度填充 */
  dangerSoft: 'rgba(239, 68, 68, 0.14)',
  /** 成功绿 */
  success: '#34D399',
  /** 正文 */
  text: '#E5E7EB',
  /** 次要文字 */
  muted: '#94A3B8',
  /** 更弱的辅助文字 */
  faint: '#5B6B82',
  black: '#000000',
  white: '#FFFFFF',
} as const;

/** 圆角（卡片统一 20） */
export const R = 20;
/** 卡片间距 */
export const GAP = 12;
/** 页面左右留白 */
export const PAGE_PAD = 16;

/** 等宽字体：数字要有“仪表盘”的感觉 */
export const MONO = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
}) as string;

/** 数字统一等宽，避免遥测跳动时布局抖动 */
export const tabular: TextStyle = {
  fontVariant: ['tabular-nums'],
};

/** 卡片通用阴影（Android 用 elevation） */
export const cardShadow = {
  shadowColor: '#000000',
  shadowOpacity: 0.35,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 8 },
  elevation: 6,
} as const;
