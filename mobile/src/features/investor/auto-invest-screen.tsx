import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { ChevronLeft, CircleHelp } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { AutoInvestNotConfigured } from '@/features/investor/components/AutoInvestNotConfigured';
import { AutoInvestSetup } from '@/features/investor/components/AutoInvestSetup';
import { useAppTheme } from '@/theme/theme-provider';
import { styles } from '@/styles/auto-invest-screen.styles';

export function AutoInvestScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const [isSettingUp, setIsSettingUp] = useState(false);

  const handleBack = () => {
    if (isSettingUp) {
      setIsSettingUp(false);
      return;
    }

    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/home');
  };

  return (
    <View style={[styles.container, { backgroundColor: isSettingUp ? '#FFFFFF' : theme.primary }]}> 
      <StatusBar style={isSettingUp ? 'dark' : 'light'} />

      <View
        style={[
          styles.navigationBar,
          { backgroundColor: isSettingUp ? '#FFFFFF' : theme.primary, paddingTop: insets.top, height: 48 + insets.top },
        ]}
      >
        <Pressable
          onPress={handleBack}
          style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
        >
          <ChevronLeft color={isSettingUp ? '#172033' : '#FFFFFF'} size={22} strokeWidth={2} />
        </Pressable>

        <AppText style={[styles.navigationTitle, isSettingUp && styles.setupNavigationTitle]}>
          {isSettingUp ? 'Thiết lập đầu tư tự động' : 'Đầu tư tự động'}
        </AppText>

        <View style={styles.headerAction}>
          {!isSettingUp && <CircleHelp color="#FFFFFF" size={20} strokeWidth={2} />}
        </View>
      </View>

      {isSettingUp ? (
        <AutoInvestSetup bottomInset={insets.bottom} primaryColor={theme.primary} />
      ) : (
        <AutoInvestNotConfigured
          bottomInset={insets.bottom}
          foregroundColor={theme.foreground}
          mutedColor={theme.mutedForeground}
          onSetupPress={() => setIsSettingUp(true)}
          primaryColor={theme.primary}
          surfaceColor={theme.surfaceWarm}
        />
      )}
    </View>
  );
}
