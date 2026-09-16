import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { AppText } from '@/components/ui/app-text';
import { AppHeader } from '@/components/navigation/app-header';
import { useAppTheme } from '@/theme/theme-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useI18n } from '@/i18n/i18n-provider';

export function BorrowerDashboardScreen() {
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { t } = useI18n();
  const currentUser = useAuthStore((state) => state.currentUser);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <AppHeader
        subtitle={
          currentUser?.fullName
            ? t('home.greeting', { name: currentUser.fullName })
            : t('home.borrowerSubtitle')
        }
        title={t('home.borrowerTitle')}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.centerContainer}>
          <AppText style={[styles.placeholderTitle, { color: theme.foreground }]}>
            Màn hình Người vay (Borrower Dashboard)
          </AppText>
          <AppText style={[styles.placeholderSubtitle, { color: theme.mutedForeground }]}>
            Sẵn sàng để thiết kế giao diện mới
          </AppText>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 16,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 8,
  },
  placeholderTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  placeholderSubtitle: {
    fontSize: 13,
    textAlign: 'center',
  },
});
