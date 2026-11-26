import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { C } from '@/constants/theme';
import { BotCarProvider } from '@/lib/use-botcar';

const BotCarTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: C.primary,
    background: C.bg,
    card: C.card,
    text: C.text,
    border: C.border,
    notification: C.warning,
  },
};

export default function RootLayout() {
  return (
    <ThemeProvider value={BotCarTheme}>
      <SafeAreaProvider>
        <BotCarProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: C.bg },
              animation: 'fade',
            }}
          />
        </BotCarProvider>
      </SafeAreaProvider>
    </ThemeProvider>
  );
}
