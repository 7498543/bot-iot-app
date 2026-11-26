import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Joystick } from '@/components/joystick';
import { SpeedSlider } from '@/components/speed-slider';
import {
  Badge,
  Card,
  GhostButton,
  SectionHeader,
  StatTile,
  ToastBanner,
  TONE_COLOR,
  type Tone,
} from '@/components/ui';
import { VideoView } from '@/components/video-view';
import { C, GAP, MONO, PAGE_PAD, R, tabular } from '@/constants/theme';
import { hapticHeavy, hapticSelect } from '@/lib/haptics';
import {
  MODE_ITEMS,
  estimateBatteryPercent1S,
  formatDistanceCm,
  formatUptime,
  formatVoltage,
  modeLabel,
  rssiBars,
  type Mode,
} from '@/lib/protocol';
import { useBotCar } from '@/lib/use-botcar';

const MODE_HINTS: Record<Mode, string> = {
  manual: '摇杆直驱 · 松手自动停车 · 800 ms 失联保护由固件兜底',
  track: '三路循迹 · 500 ms 全未压黑线自动停车',
  avoid: '超声避障 · < 25 cm 停车 / < 50 cm 减速',
};

function connectionMeta(
  status: 'idle' | 'connecting' | 'connected' | 'reconnecting',
  stale: boolean,
): { text: string; tone: Tone } {
  if (status === 'connected') {
    return stale ? { text: '数据中断', tone: 'warning' } : { text: '在线', tone: 'success' };
  }
  if (status === 'connecting') return { text: '连接中', tone: 'primary' };
  if (status === 'reconnecting') return { text: '重连中', tone: 'warning' };
  return { text: '离线', tone: 'muted' };
}

export default function ConsoleScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const {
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
    desiredMode,
    desiredSpeed,
    retry,
    stop,
    sendDrive,
    setMode,
    setSpeed,
    setShowDebug,
    clearError,
    showToast,
  } = useBotCar();

  const [interacting, setInteracting] = useState(false);

  const connected = status === 'connected';
  const linkDown = !connected || stale;
  const mode = telemetry?.mode ?? desiredMode;
  const camOk = connected && (telemetry?.cam.ok ?? hello?.camera ?? false);
  const camFps = telemetry?.cam.fps ?? 0;
  const line = telemetry?.line ?? ([0, 0, 0] as const);
  const battMv = telemetry?.batt_mv ?? 0;
  const battPercent = telemetry ? estimateBatteryPercent1S(battMv) : null;
  const battTone: Tone =
    battMv <= 0 ? 'muted' : (battPercent ?? 100) >= 50 ? 'success' : (battPercent ?? 100) >= 20 ? 'warning' : 'danger';
  const bars = telemetry ? rssiBars(telemetry.rssi) : 0;
  const rssiTone: Tone = bars >= 3 ? 'success' : bars === 2 ? 'warning' : bars > 0 ? 'danger' : 'muted';
  const conn = connectionMeta(status, stale);
  const joystickSize = Math.min(248, Math.max(196, width - PAGE_PAD * 2 - 72));

  const handleStop = useCallback(() => {
    stop();
    hapticHeavy();
    showToast(connected ? '已发送急停 STOP' : '未连接：已在本地停止摇杆', connected ? 'warning' : 'info');
  }, [connected, showToast, stop]);

  const handleMode = useCallback(
    (next: Mode) => {
      hapticSelect();
      setMode(next);
    },
    [setMode],
  );

  // Joystick / SpeedSlider 内部用 useMemo 创建 PanResponder，回调必须稳定
  const handleJoystickStart = useCallback(() => setInteracting(true), []);
  const handleJoystickMove = useCallback(
    (l: number, r: number) => {
      sendDrive(l, r);
    },
    [sendDrive],
  );
  const handleJoystickRelease = useCallback(() => {
    setInteracting(false);
    stop();
  }, [stop]);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ToastBanner toast={toast} />

      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="返回连接页"
          onPress={goBack}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={20} color={C.text} />
        </Pressable>
        <View style={styles.flex}>
          <Text style={styles.headerTitle}>控制台</Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {hello ? `${hello.ap_ssid || address} · ${hello.fw || '固件未知'}` : address}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="设置"
          onPress={() => router.push('/settings')}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Ionicons name="settings-outline" size={19} color={C.muted} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!interacting}
      >
        {/* 状态条 */}
        <Card>
          <View style={styles.statusGrid}>
            <StatTile label="连接" value={conn.text} tone={conn.tone} mono={false} />
            <StatTile label="模式" value={modeLabel(mode)} tone="primary" mono={false} />
            <StatTile label="电池" value={formatVoltage(battMv)} tone={battTone} />
            <StatTile
              label="帧率"
              value={camFps > 0 ? `${camFps} fps` : '—'}
              tone={camFps > 0 ? 'success' : 'muted'}
            />
            <StatTile
              label="上行 RTT"
              value={rttMs != null ? `${rttMs} ms` : '—'}
              tone={rttMs == null ? 'muted' : rttMs < 120 ? 'success' : 'warning'}
            />
            <StatTile label="WiFi" value={telemetry ? `${bars}/4` : '—'} tone={rssiTone} />
          </View>
        </Card>

        {/* 断线与错误提示 */}
        {stale ? (
          <View style={styles.alertWarning}>
            <Ionicons name="cloud-offline" size={16} color={C.warning} />
            <Text style={styles.alertText}>
              数据中断：超过 5 s 没收到 state，连接保持中。摇杆已自动禁用，请检查热点信号。
            </Text>
            <GhostButton label="重连" icon="refresh" onPress={retry} tone="warning" />
          </View>
        ) : null}

        {status === 'reconnecting' ? (
          <View style={styles.alertWarning}>
            <Ionicons name="sync" size={16} color={C.warning} />
            <Text style={styles.alertText}>
              连接断开，正在进行第 {Math.max(1, attempt)} 次重连（退避至 5 s）。
            </Text>
            <GhostButton label="立即重试" icon="refresh" onPress={retry} tone="warning" />
          </View>
        ) : null}

        {error ? (
          <View style={styles.alertDanger}>
            <Ionicons name="alert-circle" size={16} color={C.danger} />
            <Text style={styles.alertDangerText} numberOfLines={2}>
              {error.code}：{error.msg}
            </Text>
            <Pressable onPress={clearError} hitSlop={8} accessibilityLabel="忽略错误">
              <Ionicons name="close" size={16} color={C.danger} />
            </Pressable>
          </View>
        ) : null}

        {/* 视频 */}
        <View style={styles.videoCard}>
          <VideoView host={hello?.ip || address} camOk={camOk} onRetry={retry} />
          <View style={styles.videoOverlay} pointerEvents="none">
            <Badge
              text={camFps > 0 ? `${camFps} fps` : 'MJPEG'}
              tone={camFps > 0 ? 'success' : 'muted'}
              icon="videocam"
            />
          </View>
        </View>

        {/* 模式 */}
        <Card>
          <SectionHeader
            icon="options"
            title="运动模式"
            right={
              telemetry ? <Badge text={`车上：${modeLabel(telemetry.mode)}`} tone="muted" /> : undefined
            }
          />
          <View style={styles.segment}>
            {MODE_ITEMS.map((item) => {
              const active = desiredMode === item.value;
              return (
                <Pressable
                  key={item.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => handleMode(item.value)}
                  style={[styles.segmentItem, active && styles.segmentItemActive]}
                >
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.modeHint}>{MODE_HINTS[desiredMode]}</Text>
        </Card>

        {/* 摇杆 + 速度 */}
        <Card style={styles.driveCard}>
          <SectionHeader
            icon="game-controller"
            title="手动驾驶"
            right={
              !linked(connected, stale) ? (
                <Badge text="未连接" tone="muted" />
              ) : desiredMode !== 'manual' ? (
                <Badge text="仅手动模式" tone="warning" />
              ) : (
                <Badge text="拖动摇杆" tone="primary" />
              )
            }
          />
          <View style={styles.joystickWrap}>
            <Joystick
              size={joystickSize}
              disabled={linkDown || desiredMode !== 'manual'}
              onStart={handleJoystickStart}
              onMove={handleJoystickMove}
              onRelease={handleJoystickRelease}
            />
          </View>
          <View style={styles.speedRow}>
            <Text style={styles.speedLabel}>速度</Text>
            <View style={styles.flex}>
              <SpeedSlider
                value={desiredSpeed}
                onChange={setSpeed}
                disabled={linkDown}
                onInteractionChange={setInteracting}
              />
            </View>
            <Text style={[styles.speedValue, tabular]}>{Math.round(desiredSpeed * 100)}%</Text>
          </View>
          <Text style={styles.controlHint}>
            drive 报文 20 Hz 节流发送；松手立即发 stop。摇杆与滑杆拖动时页面不滚动。
          </Text>
        </Card>

        {/* 急停 */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="急停"
          onPress={handleStop}
          style={({ pressed }) => [styles.stopButton, pressed && styles.stopPressed]}
        >
          <View style={styles.stopIcon}>
            <Ionicons name="hand-left" size={26} color="#FFFFFF" />
          </View>
          <View style={styles.flex}>
            <Text style={styles.stopTitle}>急停 STOP</Text>
            <Text style={styles.stopSub}>立即发送 stop 并清零摇杆状态</Text>
          </View>
          <Ionicons name="alert-circle" size={22} color="rgba(255,255,255,0.85)" />
        </Pressable>

        {/* 遥测 */}
        <Card>
          <SectionHeader
            icon="analytics"
            title="遥测"
            right={telemetry?.sim ? <Badge text="SIM 模拟数据" tone="warning" /> : undefined}
          />
          <View style={styles.telemetryTop}>
            <View style={styles.telemetryCell}>
              <Text style={styles.cellLabel}>距离</Text>
              <Text style={[styles.cellValue, tabular]}>
                {formatDistanceCm(telemetry?.dist_mm ?? 0)}
                <Text style={styles.cellUnit}> cm</Text>
              </Text>
            </View>
            <View style={styles.telemetryCell}>
              <Text style={styles.cellLabel}>电压</Text>
              <Text style={[styles.cellValue, tabular, { color: TONE_COLOR[battTone] }]}>
                {formatVoltage(battMv)}
              </Text>
              <Text style={styles.cellHint}>
                1S 估算 {battPercent != null ? `${battPercent}%` : '—'}
              </Text>
            </View>
            <View style={styles.telemetryCell}>
              <Text style={styles.cellLabel}>运行时长</Text>
              <Text style={[styles.cellValue, tabular]}>
                {formatUptime(telemetry?.uptime_ms ?? 0)}
              </Text>
            </View>
          </View>

          <View style={styles.lineRow}>
            <Text style={styles.cellLabel}>循迹</Text>
            {(['左', '中', '右'] as const).map((label, index) => {
              const active = (line[index] ?? 0) === 1;
              return (
                <View key={label} style={[styles.linePill, active && styles.linePillActive]}>
                  <View style={[styles.lineDot, active && styles.lineDotActive]} />
                  <Text style={[styles.lineText, active && styles.lineTextActive]}>{label}</Text>
                </View>
              );
            })}
            <Text style={styles.lineHint}>1 = 压黑线</Text>
          </View>

          <View style={styles.miniRow}>
            <MiniStat label="HEAP" value={telemetry ? `${Math.round(telemetry.heap / 1024)} KB` : '—'} />
            <MiniStat
              label="PSRAM"
              value={telemetry ? `${Math.round(telemetry.psram / 1024)} KB` : '—'}
            />
            <MiniStat label="客户端" value={telemetry ? String(telemetry.ap_clients) : '—'} />
            <MiniStat label="RSSI" value={telemetry ? `${telemetry.rssi} dBm` : '—'} />
          </View>

          {!telemetry ? (
            <Text style={styles.emptyText}>还没有收到 state 报文（10 Hz），先连接小车。</Text>
          ) : null}
        </Card>

        {/* 调试 */}
        {showDebug ? (
          <Card>
            <SectionHeader
              icon="code-slash"
              title="原始 JSON"
              right={
                <GhostButton label="隐藏" icon="eye-off" onPress={() => setShowDebug(false)} />
              }
            />
            <View style={styles.rawBox}>
              <Text style={styles.rawText} numberOfLines={8}>
                {lastRaw || '暂无数据'}
              </Text>
            </View>
            <Text style={styles.controlHint}>在「设置」中可随时开启原始报文显示。</Text>
          </Card>
        ) : null}

        <Text style={styles.footer}>
          {hello?.mac ? `MAC ${hello.mac} · ` : ''}
          {formatUptime(telemetry?.uptime_ms ?? 0)} · 协议 v1
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function linked(connected: boolean, stale: boolean): boolean {
  return connected && !stale;
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.miniStat}>
      <Text style={styles.miniLabel}>{label}</Text>
      <Text style={[styles.miniValue, tabular]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: C.bg,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: PAGE_PAD,
    paddingTop: 6,
    paddingBottom: 8,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  headerTitle: {
    color: C.text,
    fontSize: 18,
    fontWeight: '700',
  },
  headerSub: {
    color: C.muted,
    fontSize: 11,
    marginTop: 2,
    fontFamily: MONO,
  },
  content: {
    padding: PAGE_PAD,
    paddingTop: 0,
    paddingBottom: 40,
    gap: GAP,
  },
  statusGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  alertWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: C.warningSoft,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  alertText: {
    flex: 1,
    color: C.warning,
    fontSize: 11,
    lineHeight: 16,
  },
  alertDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: C.dangerSoft,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(239, 68, 68, 0.45)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  alertDangerText: {
    flex: 1,
    color: C.danger,
    fontSize: 11,
    lineHeight: 16,
    fontFamily: MONO,
  },
  videoCard: {
    aspectRatio: 16 / 9,
    borderRadius: R,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    backgroundColor: '#05080F',
  },
  videoOverlay: {
    position: 'absolute',
    right: 10,
    top: 10,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: C.cardAlt,
    borderRadius: 14,
    padding: 4,
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentItemActive: {
    backgroundColor: C.primarySoft,
    borderWidth: 1,
    borderColor: C.primary,
  },
  segmentText: {
    color: C.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: C.primary,
    fontWeight: '700',
  },
  modeHint: {
    color: C.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  driveCard: {
    alignItems: 'stretch',
  },
  joystickWrap: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  speedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  speedLabel: {
    color: C.muted,
    fontSize: 12,
    width: 28,
  },
  speedValue: {
    color: C.primary,
    fontSize: 13,
    fontWeight: '700',
    width: 42,
    textAlign: 'right',
  },
  controlHint: {
    color: C.faint,
    fontSize: 10,
    lineHeight: 15,
  },
  stopButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: C.danger,
    borderRadius: R,
    paddingHorizontal: 16,
    paddingVertical: 16,
    shadowColor: C.danger,
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  stopPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.99 }],
  },
  stopIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.18)',
  },
  stopTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  stopSub: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 11,
    marginTop: 3,
  },
  telemetryTop: {
    flexDirection: 'row',
    gap: 10,
  },
  telemetryCell: {
    flex: 1,
    backgroundColor: C.cardAlt,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  cellLabel: {
    color: C.faint,
    fontSize: 10,
  },
  cellValue: {
    color: C.text,
    fontSize: 18,
    fontWeight: '700',
  },
  cellUnit: {
    color: C.muted,
    fontSize: 11,
    fontWeight: '500',
  },
  cellHint: {
    color: C.faint,
    fontSize: 9,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 4,
  },
  linePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: C.cardAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  linePillActive: {
    backgroundColor: C.primarySoft,
    borderColor: C.primary,
  },
  lineDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: C.faint,
  },
  lineDotActive: {
    backgroundColor: C.primary,
  },
  lineText: {
    color: C.faint,
    fontSize: 11,
  },
  lineTextActive: {
    color: C.primary,
    fontWeight: '600',
  },
  lineHint: {
    color: C.faint,
    fontSize: 9,
    marginLeft: 'auto',
  },
  miniRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 2,
  },
  miniStat: {
    flex: 1,
    gap: 2,
  },
  miniLabel: {
    color: C.faint,
    fontSize: 9,
    letterSpacing: 0.4,
  },
  miniValue: {
    color: C.muted,
    fontSize: 11,
    fontFamily: MONO,
  },
  emptyText: {
    color: C.faint,
    fontSize: 11,
  },
  rawBox: {
    backgroundColor: '#05080F',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    padding: 10,
    maxHeight: 200,
  },
  rawText: {
    color: C.primary,
    fontSize: 10,
    lineHeight: 15,
    fontFamily: MONO,
  },
  footer: {
    color: C.faint,
    fontSize: 10,
    textAlign: 'center',
    letterSpacing: 0.4,
  },
  pressed: {
    opacity: 0.7,
  },
});
