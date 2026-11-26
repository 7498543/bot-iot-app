import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Badge, Card, SectionHeader, ToastBanner } from '@/components/ui';
import { C, GAP, MONO, PAGE_PAD, R } from '@/constants/theme';
import { hapticMedium } from '@/lib/haptics';
import { AP_PASSWORD, AP_SSID_PREFIX, DEFAULT_HOST } from '@/lib/protocol';
import { useBotCar, type LinkStatus } from '@/lib/use-botcar';

function timeAgo(timestamp: number): string {
  if (!timestamp) return '未知时间';
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return `${Math.floor(diff / 86_400_000)} 天前`;
}

function getStatusMeta(
  status: LinkStatus,
  stale: boolean,
  attempt: number,
): { text: string; color: string; hint: string } {
  if (status === 'connected') {
    return stale
      ? { text: '数据中断', color: C.warning, hint: 'WS 仍在线，但超过 5 s 没收到 state' }
      : { text: '已连接', color: C.success, hint: 'WS 在线 · 遥测 10 Hz' };
  }
  if (status === 'connecting') {
    return { text: '连接中…', color: C.primary, hint: 'TCP 已建立，等待小车 hello' };
  }
  if (status === 'reconnecting') {
    return {
      text: `重连中（第 ${Math.max(1, attempt)} 次）`,
      color: C.warning,
      hint: '退避 1 s → 2 s → 4 s → 5 s',
    };
  }
  return { text: '未连接', color: C.muted, hint: '先连上小车热点，再点下面的连接按钮' };
}

export default function ConnectScreen() {
  const router = useRouter();
  const {
    status,
    address,
    hello,
    recent,
    stale,
    attempt,
    error,
    toast,
    connect,
    disconnect,
    retry,
  } = useBotCar();

  // 输入框优先显示用户正在编辑的草稿；否则跟随 hook 里的地址（含存储回填）
  const [draft, setDraft] = useState<string | null>(null);
  const input = draft ?? address;
  const setInput = setDraft;
  const connected = status === 'connected';
  const busy = status === 'connecting' || status === 'reconnecting';

  // 握手成功后自动进入控制台；从控制台返回时不会再次强推
  const prevStatusRef = useRef<LinkStatus>(status);
  useEffect(() => {
    if (prevStatusRef.current !== 'connected' && status === 'connected') {
      prevStatusRef.current = status;
      const timer = setTimeout(() => router.push('/console'), 550);
      return () => clearTimeout(timer);
    }
    prevStatusRef.current = status;
    return undefined;
  }, [router, status]);

  const meta = getStatusMeta(status, stale, attempt);

  const handleConnect = () => {
    Keyboard.dismiss();
    hapticMedium();
    if (connected || busy) {
      disconnect();
      return;
    }
    connect(input);
  };

  const buttonLabel = connected ? '断开连接' : busy ? '取消连接' : '连接小车';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ToastBanner toast={toast} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Hero */}
          <View style={styles.hero}>
            <View style={styles.logo}>
              <Ionicons name="car-sport" size={26} color={C.primary} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.title}>BotCar 控制台</Text>
              <Text style={styles.subtitle}>ESP32-S3 · Wi-Fi 直连</Text>
            </View>
            <Badge text="协议 v1" tone="muted" />
          </View>

          {/* 连接状态 */}
          <Card>
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: meta.color, shadowColor: meta.color },
                ]}
              />
              <View style={styles.flex}>
                <Text style={[styles.statusText, { color: meta.color }]}>{meta.text}</Text>
                <Text style={styles.statusHint}>{meta.hint}</Text>
              </View>
              {connected ? <Badge text="WS 在线" tone="success" icon="pulse" /> : null}
            </View>

            {connected && hello ? (
              <View style={styles.deviceBox}>
                <DeviceRow label="固件" value={hello.fw || '未知'} />
                <DeviceRow label="地址" value={hello.ip || address} />
                <DeviceRow label="热点" value={hello.ap_ssid || '—'} />
                <DeviceRow label="MAC" value={hello.mac || '—'} />
                <View style={styles.badgeRow}>
                  <Badge
                    text={hello.camera ? '摄像头在线' : '无摄像头'}
                    tone={hello.camera ? 'success' : 'muted'}
                    icon="videocam"
                  />
                  {hello.sim ? <Badge text="模拟传感器" tone="warning" icon="flask" /> : null}
                  {hello.chip ? <Badge text={hello.chip} tone="muted" /> : null}
                </View>
              </View>
            ) : null}

            {error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={15} color={C.danger} />
                <Text style={styles.errorText}>
                  小车错误 {error.code}：{error.msg}
                </Text>
              </View>
            ) : null}
          </Card>

          {/* 地址 */}
          <Card>
            <SectionHeader
              icon="link"
              title="小车地址"
              right={<Text style={styles.smallMuted}>默认 {DEFAULT_HOST}</Text>}
            />
            <View style={styles.inputRow}>
              <Ionicons name="wifi" size={16} color={C.muted} />
              <TextInput
                value={input}
                onChangeText={setInput}
                placeholder={DEFAULT_HOST}
                placeholderTextColor={C.faint}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="go"
                onSubmitEditing={handleConnect}
                editable={!connected && !busy}
                selectionColor={C.primary}
                style={styles.input}
                accessibilityLabel="小车地址"
              />
            </View>
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                onPress={handleConnect}
                style={({ pressed }) => [
                  styles.primaryButton,
                  connected && styles.dangerButton,
                  busy && styles.busyButton,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name={connected ? 'power' : busy ? 'close' : 'flash'}
                  size={16}
                  color={connected ? C.danger : busy ? C.muted : '#04121A'}
                />
                <Text
                  style={[
                    styles.primaryButtonText,
                    connected && { color: C.danger },
                    busy && { color: C.muted },
                  ]}
                >
                  {buttonLabel}
                </Text>
              </Pressable>
              {busy ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={retry}
                  style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
                >
                  <Ionicons name="refresh" size={16} color={C.primary} />
                  <Text style={styles.retryText}>立即重试</Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={styles.help}>
              手机连小车热点时用 192.168.4.1；和小车在同一个路由器下时，填串口/状态页显示的 IP。
            </Text>
          </Card>

          {/* 最近设备 */}
          {recent.length > 0 ? (
            <Card>
              <SectionHeader
                icon="time-outline"
                title="最近设备"
                right={
                  <Pressable onPress={() => router.push('/settings')} hitSlop={8}>
                    <Text style={styles.linkText}>管理</Text>
                  </Pressable>
                }
              />
              {recent.map((device) => (
                <Pressable
                  key={`${device.mac}-${device.ip}`}
                  onPress={() => {
                    setInput(device.ip);
                    connect(device.ip);
                  }}
                  style={({ pressed }) => [styles.deviceRow, pressed && styles.pressed]}
                >
                  <View style={styles.flex}>
                    <Text style={styles.deviceName}>{device.ssid || device.ip}</Text>
                    <Text style={styles.deviceMeta} numberOfLines={1}>
                      {device.ip}
                      {device.fw ? ` · ${device.fw}` : ''} · {timeAgo(device.lastSeen)}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={C.faint} />
                </Pressable>
              ))}
            </Card>
          ) : null}

          {/* 热点说明 */}
          <Card>
            <SectionHeader icon="wifi" title="怎么连小车" />
            <GuideStep index={1} text="打开手机「设置 → WLAN」" />
            <GuideStep
              index={2}
              text={`连接热点 ${AP_SSID_PREFIX}XXXX（XXXX 是 MAC 末四位）`}
              mono={AP_SSID_PREFIX + 'XXXX'}
            />
            <GuideStep index={3} text="输入密码" mono={AP_PASSWORD} />
            <GuideStep index={4} text="回到这里点「连接小车」" />
            <View style={styles.tipBox}>
              <Ionicons name="alert-circle-outline" size={14} color={C.warning} />
              <Text style={styles.tipText}>
                系统提示“此 WLAN 无法访问互联网”时选「保持连接」—— 小车热点本来就不联网。
              </Text>
            </View>
          </Card>

          {/* 设置入口 */}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/settings')}
            style={({ pressed }) => [styles.settingsRow, pressed && styles.pressed]}
          >
            <Ionicons name="settings-outline" size={16} color={C.muted} />
            <Text style={styles.settingsText}>设置与调试</Text>
            <Text style={styles.smallMuted}>原始 JSON / 清除设备</Text>
            <Ionicons name="chevron-forward" size={16} color={C.faint} />
          </Pressable>

          <Text style={styles.footer}>无 BLE · 仅 Wi-Fi / WebSocket · 数据不上云</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function DeviceRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.deviceRowLine}>
      <Text style={styles.deviceLabel}>{label}</Text>
      <Text style={styles.deviceValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function GuideStep({ index, text, mono }: { index: number; text: string; mono?: string }) {
  return (
    <View style={styles.guideRow}>
      <View style={styles.guideIndex}>
        <Text style={styles.guideIndexText}>{index}</Text>
      </View>
      <Text style={styles.guideText}>
        {text}
        {mono ? <Text style={styles.mono}> {mono}</Text> : null}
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
  content: {
    padding: PAGE_PAD,
    paddingBottom: 36,
    gap: GAP,
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
  },
  logo: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.35)',
  },
  title: {
    color: C.text,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  subtitle: {
    color: C.muted,
    fontSize: 12,
    marginTop: 2,
    letterSpacing: 0.6,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  statusText: {
    fontSize: 16,
    fontWeight: '700',
  },
  statusHint: {
    color: C.muted,
    fontSize: 11,
    marginTop: 3,
  },
  deviceBox: {
    gap: 6,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.border,
  },
  deviceRowLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  deviceLabel: {
    color: C.faint,
    fontSize: 11,
    width: 36,
  },
  deviceValue: {
    color: C.text,
    fontSize: 12,
    flex: 1,
    fontFamily: MONO,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: C.dangerSoft,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  errorText: {
    flex: 1,
    color: C.danger,
    fontSize: 12,
    lineHeight: 17,
  },
  smallMuted: {
    color: C.faint,
    fontSize: 11,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: C.cardAlt,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 4,
  },
  input: {
    flex: 1,
    color: C.text,
    fontSize: 15,
    fontFamily: MONO,
    paddingVertical: 8,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: C.primary,
    borderRadius: 14,
    paddingVertical: 13,
  },
  primaryButtonText: {
    color: '#04121A',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  dangerButton: {
    backgroundColor: C.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.5)',
  },
  busyButton: {
    backgroundColor: C.cardAlt,
    borderWidth: 1,
    borderColor: C.border,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    backgroundColor: C.cardAlt,
  },
  retryText: {
    color: C.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.7,
  },
  help: {
    color: C.faint,
    fontSize: 11,
    lineHeight: 16,
  },
  deviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderRadius: R,
  },
  deviceName: {
    color: C.text,
    fontSize: 14,
    fontWeight: '600',
  },
  deviceMeta: {
    color: C.muted,
    fontSize: 11,
    marginTop: 3,
  },
  linkText: {
    color: C.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  guideIndex: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: C.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  guideIndexText: {
    color: C.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  guideText: {
    flex: 1,
    color: C.text,
    fontSize: 13,
    lineHeight: 20,
  },
  mono: {
    color: C.primary,
    fontFamily: MONO,
    fontSize: 13,
  },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 4,
    backgroundColor: C.warningSoft,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  tipText: {
    flex: 1,
    color: C.warning,
    fontSize: 11,
    lineHeight: 17,
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: R,
    backgroundColor: C.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  settingsText: {
    color: C.text,
    fontSize: 13,
    fontWeight: '600',
    marginRight: 'auto',
  },
  footer: {
    color: C.faint,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 4,
    letterSpacing: 0.4,
  },
});
