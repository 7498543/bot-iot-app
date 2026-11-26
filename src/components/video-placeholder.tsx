import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { C } from '@/constants/theme';
import type { IconName } from './ui';

export function VideoPlaceholder({
  title,
  subtitle,
  onRetry,
  icon = 'videocam-off',
}: {
  title: string;
  subtitle: string;
  onRetry?: () => void;
  icon?: IconName;
}) {
  return (
    <View style={styles.wrap}>
      <View style={styles.iconCircle}>
        <Ionicons name={icon} size={26} color={C.faint} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          style={({ pressed }) => [styles.retry, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="refresh" size={14} color={C.primary} />
          <Text style={styles.retryText}>重试</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 24,
    backgroundColor: '#05080F',
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.cardAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    marginBottom: 2,
  },
  title: {
    color: C.text,
    fontSize: 14,
    fontWeight: '600',
  },
  subtitle: {
    color: C.muted,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    maxWidth: 240,
  },
  retry: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.primary,
    backgroundColor: 'rgba(34, 211, 238, 0.10)',
  },
  retryText: {
    color: C.primary,
    fontSize: 12,
    fontWeight: '600',
  },
});
