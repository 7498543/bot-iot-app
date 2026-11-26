import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * 触感反馈的统一封装：
 * - Web 上直接跳过（Vibration API 在桌面浏览器里常常不可用，避免控制台噪音）；
 * - 所有调用都 catch，触感永远不该影响控制逻辑。
 */

function swallow(promise: Promise<void>): void {
  promise.catch(() => {
    // 触感失败无关紧要
  });
}

export function hapticLight(): void {
  if (Platform.OS === 'web') return;
  swallow(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

export function hapticMedium(): void {
  if (Platform.OS === 'web') return;
  swallow(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
}

export function hapticHeavy(): void {
  if (Platform.OS === 'web') return;
  swallow(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy));
}

export function hapticSelect(): void {
  if (Platform.OS === 'web') return;
  swallow(Haptics.selectionAsync());
}

export function hapticError(): void {
  if (Platform.OS === 'web') return;
  swallow(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
}

export function hapticSuccess(): void {
  if (Platform.OS === 'web') return;
  swallow(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}
