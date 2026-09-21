import React from 'react';
import { Pressable, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { ChevronLeft, CircleHelp } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { AutoInvestNotConfigured } from '@/features/investor/components/AutoInvestNotConfigured';
import { useAppTheme } from '@/theme/theme-provider';
import { styles } from '@/styles/auto-invest-screen.styles';

export function AutoInvestScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/home');
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.primary }]}> 
      <StatusBar style="light" />

      <View
        style={[
          styles.navigationBar,
          { backgroundColor: theme.primary, paddingTop: insets.top, height: 48 + insets.top },
        ]}
      >
        <Pressable
          onPress={handleBack}
          style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
        >
          <ChevronLeft color="#FFFFFF" size={22} strokeWidth={2} />
        </Pressable>

        <AppText style={styles.navigationTitle}>Đầu tư tự động</AppText>

        <View style={styles.headerAction}>
          <CircleHelp color="#FFFFFF" size={20} strokeWidth={2} />
        </View>
      </View>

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
