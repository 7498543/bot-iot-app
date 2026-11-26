import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { C, GAP, MONO, R, cardShadow, tabular } from '@/constants/theme';
import type { ToastState, ToastTone } from '@/lib/use-botcar';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export type Tone = 'primary' | 'warning' | 'danger' | 'success' | 'text' | 'muted';

export const TONE_COLOR: Record<Tone, string> = {
  primary: C.primary,
  warning: C.warning,
  danger: C.danger,
  success: C.success,
  text: C.text,
  muted: C.muted,
};

/* ------------------------------------------------------------------ */

export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionHeader({
  icon,
  title,
  right,
}: {
  icon?: IconName;
  title: string;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionHeader}>
      {icon ? <Ionicons name={icon} size={15} color={C.primary} /> : null}
      <Text style={styles.sectionTitle}>{title}</Text>
      {right ? <View style={styles.sectionRight}>{right}</View> : null}
    </View>
  );
}

export function StatTile({
  label,
  value,
  tone = 'text',
  mono = true,
}: {
  label: string;
  value: string;
  tone?: Tone;
  mono?: boolean;
}) {
  return (
    <View style={styles.statTile}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text
        numberOfLines={1}
        style={[
          styles.statValue,
          mono && { fontFamily: MONO },
          { color: TONE_COLOR[tone] },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

export function Badge({
  text,
  tone = 'primary',
  icon,
}: {
  text: string;
  tone?: Tone;
  icon?: IconName;
}) {
  const color = TONE_COLOR[tone];
  return (
    <View style={[styles.badge, { borderColor: color, backgroundColor: `${color}1F` }]}>
      {icon ? <Ionicons name={icon} size={11} color={color} /> : null}
      <Text style={[styles.badgeText, { color }]}>{text}</Text>
    </View>
  );
}

/** 轻量提示条：绝对定位在页面顶部，自动消失 */
export function ToastBanner({ toast }: { toast: ToastState | null }) {
  if (!toast) return null;
  const tone = toast.tone as ToastTone;
  const color =
    tone === 'error'
      ? C.danger
      : tone === 'warning'
        ? C.warning
        : tone === 'success'
          ? C.success
          : C.primary;
  const icon: IconName =
    tone === 'error'
      ? 'alert-circle'
      : tone === 'warning'
        ? 'warning'
        : tone === 'success'
          ? 'checkmark-circle'
          : 'information-circle';
  return (
    <View pointerEvents="none" style={[styles.toast, { borderColor: color }]}>
      <Ionicons name={icon} size={16} color={color} />
      <Text style={styles.toastText}>{toast.text}</Text>
    </View>
  );
}

export function GhostButton({
  label,
  icon,
  onPress,
  disabled,
  tone = 'text',
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  disabled?: boolean;
  tone?: Tone;
}) {
  const color = disabled ? C.faint : TONE_COLOR[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.ghost,
        { borderColor: C.border },
        pressed && !disabled && styles.pressed,
      ]}
    >
      {icon ? <Ionicons name={icon} size={15} color={color} /> : null}
      <Text style={[styles.ghostText, { color }]}>{label}</Text>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  card: {
    backgroundColor: C.card,
    borderRadius: R,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    padding: 16,
    gap: GAP,
    ...cardShadow,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  sectionTitle: {
    color: C.text,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  sectionRight: {
    marginLeft: 'auto',
    alignItems: 'flex-end',
  },
  statTile: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 92,
    backgroundColor: C.cardAlt,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  statLabel: {
    color: C.muted,
    fontSize: 10,
    letterSpacing: 0.6,
  },
  statValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  toast: {
    position: 'absolute',
    top: 10,
    left: 16,
    right: 16,
    zIndex: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(9, 16, 28, 0.96)',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...cardShadow,
  },
  toastText: {
    flex: 1,
    color: C.text,
    fontSize: 13,
    lineHeight: 18,
  },
  ghost: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: C.cardAlt,
  },
  ghostText: {
    fontSize: 12,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.7,
  },
  mono: {
    fontFamily: MONO,
    fontVariant: ['tabular-nums'],
  },
  tabular,
});
