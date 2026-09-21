import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import { AutoInvestActiveView } from '@/features/investor/components/AutoInvestActiveView';
import { AutoInvestNotConfigured } from '@/features/investor/components/AutoInvestNotConfigured';
import { useAppTheme } from '@/theme/theme-provider';
import { styles } from '@/styles/auto-invest-screen.styles';

export function AutoInvestScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode, theme } = useAppTheme();
  const isDark = mode === 'dark';

  // State chuyển đổi giữa 2 trạng thái để demo / xem thử
  const [isConfigured, setIsConfigured] = useState<boolean>(true);
  const [isPaused, setIsPaused] = useState<boolean>(false);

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

      {/* Thanh Toggle chuyển đổi xem thử giữa 2 trạng thái */}
      <View style={screenStyles.toggleContainer}>
        <View style={screenStyles.segmentedTrack}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setIsConfigured(false)}
            style={[
              screenStyles.segmentedTab,
              !isConfigured && screenStyles.segmentedTabActive,
            ]}
          >
            <AppText
              style={[
                screenStyles.segmentedText,
                !isConfigured && { color: theme.primary, fontWeight: '700' },
              ]}
            >
              Chưa thiết lập
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setIsConfigured(true)}
            style={[
              screenStyles.segmentedTab,
              isConfigured && screenStyles.segmentedTabActive,
            ]}
          >
            <AppText
              style={[
                screenStyles.segmentedText,
                isConfigured && { color: theme.primary, fontWeight: '700' },
              ]}
            >
              Đang hoạt động (Đã bật)
            </AppText>
          </TouchableOpacity>
        </View>
      </View>

      {/* Hiển thị component tương ứng theo trạng thái */}
      {isConfigured ? (
        <AutoInvestActiveView
          config={{
            budget: 10000000,
            investedAmount: 7500000,
            availableAmount: 2500000,
            matchedLoansCount: 15,
            isPaused,
            perLoan: 500000,
            minRate: 10,
            maxRate: 18,
            terms: '3, 6, 12 tháng',
            risks: 'A, B',
            perBorrower: 1000000,
          }}
          onEditPress={() => router.push('/investments/auto-invest-setup')}
          onHistoryPress={() => {
            // Chuyển đến lịch sử đầu tư hoặc thông báo
          }}
          onTogglePausePress={() => setIsPaused((prev) => !prev)}
        />
      ) : (
        <AutoInvestNotConfigured
          bottomInset={insets.bottom}
          foregroundColor={theme.foreground}
          mutedColor={theme.mutedForeground}
          onSetupPress={() => router.push('/investments/auto-invest-setup')}
          primaryColor={theme.primary}
          surfaceColor={theme.surfaceWarm}
        />
      )}
    </View>
  );
}

const screenStyles = StyleSheet.create({
  toggleContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  segmentedTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 3,
  },
  segmentedTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  segmentedTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentedText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  segmentedTextActive: {
    color: '#EA580C',
    fontWeight: '700',
  },
});

