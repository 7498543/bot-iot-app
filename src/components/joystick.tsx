import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';

import { C, MONO } from '@/constants/theme';
import { hapticLight } from '@/lib/haptics';
import { driveFromStick } from '@/lib/protocol';

export interface JoystickProps {
  /** 摇杆底盘直径（px） */
  size: number;
  disabled?: boolean;
  /** 输出左右轮占空比 [-1,1] */
  onMove: (l: number, r: number) => void;
  /** 松手：调用方应发送 stop */
  onRelease: () => void;
  /** 按下（用于暂时禁用页面滚动） */
  onStart?: () => void;
}

const KNOB_RATIO = 0.32;

/**
 * 虚拟摇杆：PanResponder + Animated。
 * 屏幕坐标 → 归一化 → 12% 死区 + 径向归一化 → 差速 l/r（见 protocol.driveFromStick）。
 */
export function Joystick({ size, disabled, onMove, onRelease, onStart }: JoystickProps) {
  const knob = useMemo(() => new Animated.ValueXY({ x: 0, y: 0 }), []);
  const knobSize = Math.round(size * KNOB_RATIO);

  // 注意：父组件需要传稳定的回调（useCallback），否则拖动过程中 responder 会被重建
  const responder = useMemo(() => {
    const max = Math.max(1, (size - knobSize) / 2 - 10);

    const apply = (locationX: number, locationY: number) => {
      let dx = locationX - size / 2;
      let dy = locationY - size / 2;
      const dist = Math.hypot(dx, dy);
      if (dist > max) {
        dx = (dx / dist) * max;
        dy = (dy / dist) * max;
      }
      knob.setValue({ x: dx, y: dy });
      const { l, r } = driveFromStick(dx / max, dy / max);
      onMove(l, r);
    };

    const release = () => {
      Animated.spring(knob, {
        toValue: { x: 0, y: 0 },
        useNativeDriver: false,
        speed: 16,
        bounciness: 8,
      }).start();
      onRelease();
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onStartShouldSetPanResponderCapture: () => !disabled,
      onMoveShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponderCapture: () => !disabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        onStart?.();
        hapticLight();
        apply(event.nativeEvent.locationX, event.nativeEvent.locationY);
      },
      onPanResponderMove: (event) => {
        apply(event.nativeEvent.locationX, event.nativeEvent.locationY);
      },
      onPanResponderRelease: release,
      onPanResponderTerminate: release,
    });
  }, [disabled, knob, knobSize, onMove, onRelease, onStart, size]);

  return (
    <View
      {...responder.panHandlers}
      accessibilityRole="adjustable"
      accessibilityLabel="虚拟摇杆，拖动控制小车，松手停车"
      style={[
        styles.base,
        { width: size, height: size, borderRadius: size / 2 },
        disabled && styles.disabled,
      ]}
    >
      {/* 十字准线 */}
      <View pointerEvents="none" style={[styles.axisH, { width: size - 24 }]} />
      <View pointerEvents="none" style={[styles.axisV, { height: size - 24 }]} />

      {/* 死区提示圈 */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: size * 0.22,
          height: size * 0.22,
          borderRadius: size * 0.11,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: 'rgba(148, 163, 184, 0.35)',
        }}
      />

      {/* 方向提示 */}
      <Text pointerEvents="none" style={[styles.arrow, styles.arrowTop]}>
        ▲
      </Text>
      <Text pointerEvents="none" style={[styles.arrow, styles.arrowBottom]}>
        ▼
      </Text>
      <Text pointerEvents="none" style={[styles.arrow, styles.arrowLeft]}>
        ◀
      </Text>
      <Text pointerEvents="none" style={[styles.arrow, styles.arrowRight]}>
        ▶
      </Text>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.knob,
          {
            width: knobSize,
            height: knobSize,
            borderRadius: knobSize / 2,
            transform: knob.getTranslateTransform(),
          },
        ]}
      >
        <View style={styles.knobCore}>
          <Ionicons name="add" size={18} color="rgba(34, 211, 238, 0.9)" />
        </View>
      </Animated.View>

      <Text pointerEvents="none" style={styles.hint}>
        {disabled ? '未连接' : '拖动 · 松手停车'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.cardAlt,
    borderWidth: 1,
    borderColor: C.border,
  },
  disabled: {
    opacity: 0.45,
  },
  axisH: {
    position: 'absolute',
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(148, 163, 184, 0.16)',
  },
  axisV: {
    position: 'absolute',
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(148, 163, 184, 0.16)',
  },
  knob: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(34, 211, 238, 0.18)',
    borderWidth: 1.5,
    borderColor: C.primary,
    shadowColor: C.primary,
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  knobCore: {
    width: '58%',
    height: '58%',
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
  },
  arrow: {
    position: 'absolute',
    color: 'rgba(148, 163, 184, 0.45)',
    fontSize: 10,
    fontFamily: MONO,
  },
  arrowTop: { top: 8 },
  arrowBottom: { bottom: 8 },
  arrowLeft: { left: 8 },
  arrowRight: { right: 8 },
  hint: {
    position: 'absolute',
    bottom: 12,
    color: 'rgba(148, 163, 184, 0.65)',
    fontSize: 10,
    letterSpacing: 0.5,
  },
});
