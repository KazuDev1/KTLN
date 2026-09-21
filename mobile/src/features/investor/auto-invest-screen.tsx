import React from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GradientHeader } from '@/components/navigation/app-header';
import { AutoInvestNotConfigured } from '@/features/investor/components/AutoInvestNotConfigured';
import { useAppTheme } from '@/theme/theme-provider';
import { styles } from '@/styles/auto-invest-screen.styles';

export function AutoInvestScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode, theme } = useAppTheme();
  const isDark = mode === 'dark';

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/home');
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={handleBack}
        subtitle="Cấu hình & Ủy quyền đầu tư"
        title="Đầu tư tự động"
      />

      <AutoInvestNotConfigured
        bottomInset={insets.bottom}
        foregroundColor={theme.foreground}
        mutedColor={theme.mutedForeground}
        onSetupPress={() => router.push('/investments/auto-invest-setup')}
        primaryColor={theme.primary}
        surfaceColor={theme.surfaceWarm}
      />
    </View>
  );
}

