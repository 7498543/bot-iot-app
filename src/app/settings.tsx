import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Badge, Card, SectionHeader, ToastBanner } from '@/components/ui';
import { C, GAP, MONO, PAGE_PAD } from '@/constants/theme';
import { hapticSelect } from '@/lib/haptics';
import { DEFAULT_HOST, normalizeHost } from '@/lib/protocol';
import { useBotCar } from '@/lib/use-botcar';

function timeAgo(timestamp: number): string {
  if (!timestamp) return '未知';
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return `${Math.floor(diff / 86_400_000)} 天前`;
}

export default function SettingsScreen() {
  const router = useRouter();
  const {
    address,
    showDebug,
    recent,
    toast,
    setDefaultAddress,
    setShowDebug,
    clearRecent,
    showToast,
  } = useBotCar();

  const [draft, setDraft] = useState(address);
  const [error, setError] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);

  const dirty = normalizeHost(draft) !== normalizeHost(address);
  const canSave = dirty && normalizeHost(draft).length > 0;

  const handleSave = useCallback(() => {
    Keyboard.dismiss();
    const ok = setDefaultAddress(draft);
    if (!ok) {
      setError('地址格式不对。示例：192.168.4.1 或 botcar.local:8080');
      hapticSelect();
      return;
    }
    setError(null);
    setDraft(normalizeHost(draft));
    hapticSelect();
    showToast('默认地址已保存', 'success');
  }, [draft, setDefaultAddress, showToast]);

  const handleClear = useCallback(() => {
    if (!confirmingClear) {
      setConfirmingClear(true);
      hapticSelect();
      return;
    }
    clearRecent();
    setConfirmingClear(false);
    hapticSelect();
    showToast('已清除最近设备', 'info');
  }, [clearRecent, confirmingClear, showToast]);

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';
  const sdkVersion = Constants.expoConfig?.sdkVersion ?? '58';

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
          accessibilityLabel="返回"
          onPress={goBack}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={20} color={C.text} />
        </Pressable>
        <View style={styles.flex}>
          <Text style={styles.headerTitle}>设置</Text>
          <Text style={styles.headerSub}>地址 · 调试 · 设备记忆</Text>
        </View>
        <Badge text="本地存储" tone="muted" />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* 默认地址 */}
        <Card>
          <SectionHeader
            icon="link"
            title="默认地址"
            right={<Text style={styles.smallMuted}>默认 {DEFAULT_HOST}</Text>}
          />
          <View style={styles.inputRow}>
            <Ionicons name="wifi" size={16} color={C.muted} />
            <TextInput
              value={draft}
              onChangeText={(text) => {
                setDraft(text);
                if (error) setError(null);
              }}
              placeholder={DEFAULT_HOST}
              placeholderTextColor={C.faint}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="done"
              onSubmitEditing={handleSave}
              selectionColor={C.primary}
              style={styles.input}
              accessibilityLabel="默认小车地址"
            />
            {draft.length > 0 ? (
              <Pressable onPress={() => setDraft('')} hitSlop={8} accessibilityLabel="清空地址">
                <Ionicons name="close-circle" size={16} color={C.faint} />
              </Pressable>
            ) : null}
          </View>
          {error ? (
            <View style={styles.errorRow}>
              <Ionicons name="alert-circle" size={13} color={C.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={!canSave}
            onPress={handleSave}
            style={({ pressed }) => [
              styles.saveButton,
              !canSave && styles.saveButtonDisabled,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="save-outline" size={15} color={canSave ? '#04121A' : C.faint} />
            <Text style={[styles.saveText, !canSave && { color: C.faint }]}>保存默认地址</Text>
          </Pressable>
          <Text style={styles.help}>
            只影响下次连接页的初始值，不会改当前连接。手机连小车热点时通常是 192.168.4.1。
          </Text>
        </Card>

        {/* 调试 */}
        <Card>
          <SectionHeader icon="code-slash" title="调试" />
          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>显示原始 JSON</Text>
              <Text style={styles.rowHint}>在控制台底部显示小车最近一条原始报文</Text>
            </View>
            <Switch
              value={showDebug}
              onValueChange={(value) => {
                hapticSelect();
                setShowDebug(value);
              }}
              trackColor={{ false: C.border, true: 'rgba(34, 211, 238, 0.5)' }}
              thumbColor={showDebug ? C.primary : C.faint}
              ios_backgroundColor={C.border}
              accessibilityLabel="显示原始 JSON"
            />
          </View>
        </Card>

        {/* 最近设备 */}
        <Card>
          <SectionHeader
            icon="time-outline"
            title="最近设备"
            right={<Text style={styles.smallMuted}>{recent.length} / 5</Text>}
          />
          {recent.length === 0 ? (
            <Text style={styles.help}>还没有设备记录。连上小车后会自动记住它。</Text>
          ) : (
            <View style={styles.deviceList}>
              {recent.map((device) => (
                <View key={`${device.mac}-${device.ip}`} style={styles.deviceRow}>
                  <View style={styles.flex}>
                    <Text style={styles.deviceName} numberOfLines={1}>
                      {device.ssid || device.ip}
                    </Text>
                    <Text style={styles.deviceMeta} numberOfLines={1}>
                      {device.ip}
                      {device.fw ? ` · ${device.fw}` : ''} · {timeAgo(device.lastSeen)}
                    </Text>
                    {device.mac ? (
                      <Text style={styles.deviceMac} numberOfLines={1}>
                        {device.mac}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={recent.length === 0}
            onPress={handleClear}
            onBlur={() => setConfirmingClear(false)}
            style={({ pressed }) => [
              styles.clearButton,
              recent.length === 0 && styles.clearButtonDisabled,
              confirmingClear && styles.clearButtonConfirm,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name={confirmingClear ? 'warning' : 'trash-outline'}
              size={15}
              color={recent.length === 0 ? C.faint : confirmingClear ? '#FFFFFF' : C.danger}
            />
            <Text
              style={[
                styles.clearText,
                recent.length === 0 && { color: C.faint },
                confirmingClear && { color: '#FFFFFF' },
              ]}
            >
              {confirmingClear ? '再点一次确认清除' : '清除最近设备'}
            </Text>
          </Pressable>
        </Card>

        {/* 关于 */}
        <Card>
          <SectionHeader icon="information-circle" title="关于" />
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>应用</Text>
            <Text style={styles.aboutValue}>BotCar 控制台 v{appVersion}</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>运行环境</Text>
            <Text style={styles.aboutValue}>Expo SDK {sdkVersion} · Expo Go</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>通信</Text>
            <Text style={styles.aboutValue}>WebSocket + MJPEG · 协议 v1</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>蓝牙</Text>
            <Text style={styles.aboutValue}>本版本不支持（仅 Wi-Fi）</Text>
          </View>
          <View style={styles.tipBox}>
            <Ionicons name="information-circle-outline" size={14} color={C.primary} />
            <Text style={styles.tipText}>
              Expo Go 只能使用它内置的原生模块；本应用没有自定义原生代码，可直接扫码运行。
            </Text>
          </View>
        </Card>

        <Text style={styles.footer}>数据只保存在本机 · 不上传云端</Text>
      </ScrollView>
    </SafeAreaView>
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
  },
  content: {
    padding: PAGE_PAD,
    paddingTop: 0,
    paddingBottom: 40,
    gap: GAP,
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
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  errorText: {
    flex: 1,
    color: C.danger,
    fontSize: 11,
    lineHeight: 16,
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: C.primary,
    borderRadius: 14,
    paddingVertical: 12,
  },
  saveButtonDisabled: {
    backgroundColor: C.cardAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  saveText: {
    color: '#04121A',
    fontSize: 13,
    fontWeight: '700',
  },
  help: {
    color: C.faint,
    fontSize: 11,
    lineHeight: 16,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowTitle: {
    color: C.text,
    fontSize: 13,
    fontWeight: '600',
  },
  rowHint: {
    color: C.muted,
    fontSize: 11,
    marginTop: 3,
  },
  deviceList: {
    gap: 2,
  },
  deviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  deviceName: {
    color: C.text,
    fontSize: 13,
    fontWeight: '600',
  },
  deviceMeta: {
    color: C.muted,
    fontSize: 11,
    marginTop: 2,
  },
  deviceMac: {
    color: C.faint,
    fontSize: 10,
    marginTop: 2,
    fontFamily: MONO,
  },
  clearButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(239, 68, 68, 0.45)',
    backgroundColor: C.dangerSoft,
    paddingVertical: 11,
  },
  clearButtonDisabled: {
    borderColor: C.border,
    backgroundColor: C.cardAlt,
  },
  clearButtonConfirm: {
    backgroundColor: C.danger,
    borderColor: C.danger,
  },
  clearText: {
    color: C.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  aboutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 6,
  },
  aboutLabel: {
    color: C.faint,
    fontSize: 11,
  },
  aboutValue: {
    color: C.text,
    fontSize: 12,
    flexShrink: 1,
    textAlign: 'right',
  },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 4,
    backgroundColor: C.primarySoft,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  tipText: {
    flex: 1,
    color: C.primary,
    fontSize: 11,
    lineHeight: 17,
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
