import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { streamUrl } from '@/lib/protocol';
import { VideoPlaceholder } from './video-placeholder';

export interface VideoViewProps {
  host: string;
  /** 来自 state.cam.ok */
  camOk: boolean;
  onRetry: () => void;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Android WebView 直接打开 multipart/x-mixed-replace 的 /stream 并不可靠，
 * 这里用一段内嵌 HTML，让 <img> 自己去拉 MJPEG —— WebView 对 img 的流式解码更稳。
 */
function buildMjpegHtml(url: string): string {
  const src = escapeAttr(url);
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>
  html, body { margin: 0; padding: 0; height: 100%; background: #05080F; overflow: hidden; }
  #wrap { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; }
  #v { width: 100%; height: 100%; object-fit: contain; display: block; }
  #err {
    position: absolute; color: #94A3B8; text-align: center; padding: 16px;
    font: 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height: 1.6;
  }
</style>
</head>
<body>
  <div id="wrap">
    <img id="v" src="${src}" alt="" />
    <div id="err" hidden>视频流连接失败<br /><span style="font-size:11px;color:#5B6B82">检查摄像头 / 点“重试”</span></div>
  </div>
  <script>
    (function () {
      var img = document.getElementById('v');
      var err = document.getElementById('err');
      img.onerror = function () { err.hidden = false; img.style.display = 'none'; };
      img.onload = function () { err.hidden = true; img.style.display = 'block'; };
    })();
  </script>
</body>
</html>`;
}

export function VideoView({ host, camOk, onRetry }: VideoViewProps) {
  const html = useMemo(() => buildMjpegHtml(streamUrl(host)), [host]);

  if (!camOk) {
    return (
      <VideoPlaceholder
        title="摄像头未就绪"
        subtitle="cam.ok = false。检查摄像头排线、供电，或稍后重试。"
        onRetry={onRetry}
      />
    );
  }

  return (
    <View style={styles.fill}>
      <WebView
        originWhitelist={['*']}
        source={{ html }}
        style={styles.fill}
        scrollEnabled={false}
        bounces={false}
        javaScriptEnabled
        domStorageEnabled={false}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mixedContentMode="always"
        overScrollMode="never"
        setSupportMultipleWindows={false}
        onError={() => onRetry()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: '#05080F',
  },
});
