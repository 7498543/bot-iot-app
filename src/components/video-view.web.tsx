import React from 'react';

import { VideoPlaceholder } from './video-placeholder';

export interface VideoViewProps {
  host: string;
  camOk: boolean;
  onRetry: () => void;
}

/**
 * Web 平台变体：react-native-webview 在 Web 上不可靠，
 * 直接显示占位（Metro 在 web 打包时会选这个文件，不解析 native 实现）。
 */
export function VideoView({ onRetry }: VideoViewProps) {
  return (
    <VideoPlaceholder
      title="Web 端不支持 MJPEG 预览"
      subtitle="请在 Expo Go（Android 真机）中打开本应用查看视频流。"
      icon="globe-outline"
      onRetry={onRetry}
    />
  );
}
