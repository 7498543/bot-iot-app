import React, { useMemo, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import { C } from '@/constants/theme';
import { hapticSelect } from '@/lib/haptics';
import { clamp } from '@/lib/protocol';

export interface SpeedSliderProps {
  /** 0..1 */
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  /** 拖动开始/结束（用于暂时禁用页面滚动） */
  onInteractionChange?: (active: boolean) => void;
}

const THUMB = 22;
const TRACK_HEIGHT = 10;

/** 自绘速度滑杆：没有额外依赖，PanResponder + 原生 setter 事件 */
export function SpeedSlider({
  value,
  onChange,
  disabled,
  onInteractionChange,
}: SpeedSliderProps) {
  const [width, setWidth] = useState(0);

  // 注意：父组件需要传稳定的回调（useCallback），否则拖动过程中 responder 会被重建
  const responder = useMemo(() => {
    const apply = (locationX: number) => {
      if (!width) return;
      const next = clamp(locationX / width, 0, 1);
      onChange(Math.round(next * 100) / 100);
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onStartShouldSetPanResponderCapture: () => !disabled,
      onMoveShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponderCapture: () => !disabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        hapticSelect();
        onInteractionChange?.(true);
        apply(event.nativeEvent.locationX);
      },
      onPanResponderMove: (event) => apply(event.nativeEvent.locationX),
      onPanResponderRelease: () => onInteractionChange?.(false),
      onPanResponderTerminate: () => onInteractionChange?.(false),
    });
  }, [disabled, onChange, onInteractionChange, width]);

  const ratio = clamp(value, 0, 1);
  const thumbLeft = width > 0 ? clamp(ratio * width - THUMB / 2, 0, width - THUMB) : 0;

  return (
    <View
      {...responder.panHandlers}
      accessibilityRole="adjustable"
      accessibilityLabel="速度滑杆"
      style={[styles.wrap, disabled && styles.disabled]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <View style={styles.track} pointerEvents="none">
        <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
        {[0.25, 0.5, 0.75].map((tick) => (
          <View key={tick} style={[styles.tick, { left: `${tick * 100}%` }]} />
        ))}
      </View>
      {width > 0 ? (
        <View pointerEvents="none" style={[styles.thumb, { left: thumbLeft }]}>
          <View style={styles.thumbCore} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    height: 38,
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.45,
  },
  track: {
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    backgroundColor: C.cardAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: TRACK_HEIGHT / 2,
    backgroundColor: C.primary,
  },
  tick: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(7, 13, 24, 0.55)',
  },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: C.card,
    borderWidth: 2,
    borderColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: C.primary,
    shadowOpacity: 0.45,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 5,
  },
  thumbCore: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: C.primary,
  },
});
