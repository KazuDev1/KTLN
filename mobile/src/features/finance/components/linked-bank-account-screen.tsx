import { modernBankingColors } from '@/theme/tokens';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Animated, Image, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CreditCard,
  Eye,
  EyeOff,
  Landmark,
  ShieldCheck,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { ErrorState, LoadingState } from '@/components/finance/finance-ui';
import { GradientHeader } from '@/components/navigation/app-header';
import { apiErrorMessage, financeApi, useFinanceResource, type ApiBankAccount } from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';

function getMaskedAccountNo(account: ApiBankAccount): string {
  const raw = account.accountNoMasked || '';
  return raw || '—';
}

export function LinkedBankAccountScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale, t } = useI18n();
  const insets = useSafeAreaInsets();

  const accounts = useFinanceResource(useCallback(() => financeApi.bankAccounts(), []));
  const banks = useFinanceResource(useCallback(() => financeApi.supportedBanks(), []));

  const [linking, setLinking] = useState(false);
  const [showBalance, setShowBalance] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const linkedAccounts = accounts.data?.accounts ?? [];
  const bank = banks.data?.find((item) => item.available);

  const [pulseAnim] = useState(() => new Animated.Value(0.3));

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.3, duration: 600, useNativeDriver: true }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim]);


  const submitLink = () => {
    if (!bank || linking) return;
    setLinking(true);
    setError(null);
    void financeApi.linkBankAccount(bank.code)
      .then(() => accounts.reload())
      .catch(setError)
      .finally(() => setLinking(false));
  };

  const confirmLink = () => {
    if (!bank || linking) return;
    Alert.alert(
      t('banking.linkConfirmTitle'),
      t('banking.linkConfirmMessage'),
      [
        { text: t('banking.cancel'), style: 'cancel' },
        { text: t('banking.confirmLink'), onPress: submitLink },
      ],
    );
  };

  const hasError = accounts.error || banks.error || error;
  const isDataLoading = accounts.loading || banks.loading;

  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
        subtitle={t('banking.subtitle')}
        title={t('banking.title')}
      />

      <ScrollView
        contentContainerStyle={[
          styles.contentWrap,
          { paddingBottom: Math.max(insets.bottom + 16, 32) },
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            colors={[theme.primary]}
            onRefresh={accounts.reload}
            refreshing={accounts.loading && !isDataLoading}
            tintColor={theme.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {hasError ? (
          <ErrorState message={apiErrorMessage(accounts.error ?? banks.error ?? error)} onRetry={accounts.reload} />
        ) : null}

        {isDataLoading && !hasError ? <LoadingState /> : null}

        {/* ==================== TRƯỜNG HỢP 1: ĐÃ CÓ TÀI KHOẢN LIÊN KẾT ==================== */}
        {!isDataLoading &&
          !hasError &&
          linkedAccounts.map((account) => {
            const isAccountActive = account.status.toUpperCase() === 'ACTIVE';
            const statusConfig = {
              bg: isAccountActive
                ? isDark ? 'rgba(16, 185, 129, 0.12)' : modernBankingColors.successBackground
                : isDark ? 'rgba(245, 158, 11, 0.12)' : modernBankingColors.warningBackground,
              border: isAccountActive
                ? isDark ? 'rgba(16, 185, 129, 0.3)' : modernBankingColors.border
                : isDark ? 'rgba(245, 158, 11, 0.3)' : modernBankingColors.border,
              color: isAccountActive ? modernBankingColors.success : modernBankingColors.warning,
              label: isAccountActive ? t('banking.active') : account.status,
            };
            const accountDisplayNo = getMaskedAccountNo(account);

            return (
              <View key={account.id}>
                {/* 1. HERO OVERVIEW BANNER (CARD VÀNG AMBER ĐẶC TRƯNG CỦA APP) */}
                <View
                  style={[
                    styles.heroBanner,
                    {
                      backgroundColor: isDark ? 'rgba(240, 167, 56, 0.10)' : modernBankingColors.warningBackground,
                      borderColor: isDark ? 'rgba(240, 167, 56, 0.28)' : modernBankingColors.border,
                    },
                  ]}
                >
                  <View style={styles.heroTopRow}>
                    <View style={styles.heroHeaderLeft}>
                      <View
                        style={[
                          styles.bankLogoWrap,
                          {
                            borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : modernBankingColors.border,
                          },
                        ]}
                      >
                        <Image
                          accessibilityLabel={`${account.bankName} logo`}
                          resizeMode="contain"
                          source={require('../../../../assets/logos/hdbank-logo.png')}
                          style={styles.bankLogoImg}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                          TÀI KHOẢN THANH TOÁN LIÊN KẾT
                        </AppText>
                        <AppText numberOfLines={1} style={[styles.heroSub, { color: theme.foreground }]}>
                          {account.bankName} (HDBank)
                        </AppText>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor: statusConfig.bg,
                          borderColor: statusConfig.border,
                        },
                      ]}
                    >
                      <AppText style={[styles.statusBadgeText, { color: statusConfig.color }]}>
                        {statusConfig.label}
                      </AppText>
                    </View>
                  </View>

                  {/* Big Amount (Số dư khả dụng kèm toggle ẩn/hiện) */}
                  <View style={styles.amountDisplaySection}>
                    <View style={styles.amountRow}>
                      {accounts.loading ? (
                        <Animated.View
                          style={{
                            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)',
                            borderRadius: 6,
                            height: 32,
                            opacity: pulseAnim,
                            width: 170,
                          }}
                        />
                      ) : (
                        <AppText style={[styles.bigAmountText, { color: theme.primary }]}>
                          {showBalance ? formatVnd(account.availableBalance, locale) : '•••••• ₫'}
                        </AppText>
                      )}

                      <TouchableOpacity
                        accessibilityLabel={showBalance ? t('banking.hideBalance') : t('banking.showBalance')}
                        activeOpacity={0.7}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        onPress={() => setShowBalance((v) => !v)}
                        style={[
                          styles.eyeButton,
                          {
                            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)',
                          },
                        ]}
                      >
                        {showBalance ? (
                          <Eye color={theme.foreground} size={16} />
                        ) : (
                          <EyeOff color={theme.mutedForeground} size={16} />
                        )}
                      </TouchableOpacity>
                    </View>

                    <View style={styles.coreTagRow}>
                      <ShieldCheck color={modernBankingColors.success} size={11} />
                      <AppText style={styles.coreTagText}>
                        Số dư khả dụng đồng bộ Fineract Core Banking
                      </AppText>
                    </View>
                  </View>

                  {/* Mini KPI metrics strip */}
                  <View
                    style={[
                      styles.metricsStrip,
                      {
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.65)',
                        borderColor: dividerColor,
                      },
                    ]}
                  >
                    <View style={styles.metricCol}>
                      <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                        SỐ TÀI KHOẢN
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.metricVal, { color: theme.foreground }]}>
                        {accountDisplayNo}
                      </AppText>
                    </View>

                    <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

                    <View style={[styles.metricCol, { alignItems: 'center' }]}>
                      <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                        TIỀN TỆ
                      </AppText>
                      <AppText style={[styles.metricVal, { color: modernBankingColors.success }]}>
                        {account.currency || 'VND'}
                      </AppText>
                    </View>

                    <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

                    <View style={[styles.metricCol, { alignItems: 'flex-end' }]}>
                      <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                        MẶC ĐỊNH
                      </AppText>
                      <AppText style={[styles.metricVal, { color: account.isDefault ? theme.primary : theme.mutedForeground }]}>
                        {account.isDefault ? 'Có' : 'Không'}
                      </AppText>
                    </View>
                  </View>
                </View>

                {/* 2. CHI TIẾT ĐỊNH DANH TÀI KHOẢN */}
                <View style={styles.sectionBlock}>
                  <View style={styles.sectionHeader}>
                    <View style={styles.sectionHeaderLeft}>
                      <View
                        style={[
                          styles.iconSquare,
                          {
                            backgroundColor: isDark
                              ? 'rgba(59, 130, 246, 0.12)'
                              : 'rgba(37, 99, 235, 0.10)',
                          },
                        ]}
                      >
                        <CreditCard color={isDark ? '#60A5FA' : modernBankingColors.primary} size={13} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                          Thông tin tài khoản ngân hàng
                        </AppText>
                        <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                          Chi tiết định danh và thiết lập giao dịch
                        </AppText>
                      </View>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.cardBox,
                      {
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.02)' : modernBankingColors.surface,
                        borderColor: dividerColor,
                      },
                    ]}
                  >
                    <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                        Ngân hàng:
                      </AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                        {account.bankName} (HDBank)
                      </AppText>
                    </View>
                    <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

                    <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                        Loại tài khoản:
                      </AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                        Tài khoản thanh toán
                      </AppText>
                    </View>
                    <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

                    <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                        Số tài khoản:
                      </AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                        {accountDisplayNo}
                      </AppText>
                    </View>
                    <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

                    <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                        Tiền tệ:
                      </AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                        {account.currency || 'VND'} (Việt Nam Đồng)
                      </AppText>
                    </View>
                    <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

                    <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                        Trạng thái liên kết:
                      </AppText>
                      <View
                        style={[
                          styles.statusBadge,
                          {
                            backgroundColor: statusConfig.bg,
                            borderColor: statusConfig.border,
                            paddingHorizontal: 6,
                            paddingVertical: 1.5,
                          },
                        ]}
                      >
                        <AppText style={[styles.statusBadgeText, { color: statusConfig.color, fontSize: 10.5 }]}>
                          {statusConfig.label}
                        </AppText>
                      </View>
                    </View>
                    <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

                    <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                        Tài khoản mặc định:
                      </AppText>
                      <AppText style={[styles.detailVal, { color: account.isDefault ? theme.primary : theme.mutedForeground }]}>
                        {account.isDefault ? 'Có (Ưu tiên giải ngân & nạp rút)' : 'Không'}
                      </AppText>
                    </View>
                    <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

                    <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                        Hệ thống kết nối:
                      </AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                        Fineract Core Banking v1
                      </AppText>
                    </View>
                  </View>
                </View>

                {/* 3. CARD BẢO MẬT & MÔ PHỎNG CORE BANKING (XANH DƯƠNG) */}
                <View
                  style={[
                    styles.securityNote,
                    {
                      backgroundColor: isDark ? 'rgba(37, 99, 235, 0.08)' : 'rgba(37, 99, 235, 0.05)',
                      borderColor: isDark ? 'rgba(37, 99, 235, 0.25)' : 'rgba(37, 99, 235, 0.20)',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.iconSquare,
                      {
                        backgroundColor: isDark ? 'rgba(37, 99, 235, 0.20)' : 'rgba(37, 99, 235, 0.12)',
                        height: 24,
                        width: 24,
                      },
                    ]}
                  >
                    <ShieldCheck color={isDark ? '#60A5FA' : modernBankingColors.primary} size={13} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText
                      style={[
                        styles.securityTitle,
                        { color: isDark ? '#93C5FD' : modernBankingColors.primary },
                      ]}
                    >
                      {t('banking.simulatedAccount')}
                    </AppText>
                    <AppText
                      style={[
                        styles.securityText,
                        { color: isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary },
                      ]}
                    >
                      {t('banking.simulationDisclaimer')}
                    </AppText>
                  </View>
                </View>

              </View>
            );
          })}

        {/* ==================== TRƯỜNG HỢP 2: CHƯA LIÊN KẾT TÀI KHOẢN ==================== */}
        {!isDataLoading && !hasError && linkedAccounts.length === 0 ? (
          <View>
            {/* HERO OVERVIEW BANNER */}
            <View
              style={[
                styles.heroBanner,
                {
                  backgroundColor: isDark ? 'rgba(240, 167, 56, 0.10)' : modernBankingColors.warningBackground,
                  borderColor: isDark ? 'rgba(240, 167, 56, 0.28)' : modernBankingColors.border,
                },
              ]}
            >
              <View style={styles.heroTopRow}>
                <View style={styles.heroHeaderLeft}>
                  <View
                    style={[
                      styles.bankLogoWrap,
                      {
                        borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : modernBankingColors.border,
                      },
                    ]}
                  >
                    <Image
                      accessibilityLabel="HD Bank"
                      resizeMode="contain"
                      source={require('../../../../assets/logos/hdbank-logo.png')}
                      style={styles.bankLogoImg}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                      LIÊN KẾT TÀI KHOẢN NGÂN HÀNG
                    </AppText>
                    <AppText numberOfLines={1} style={[styles.heroSub, { color: theme.foreground }]}>
                      HD Bank (HDBank)
                    </AppText>
                  </View>
                </View>

                <View
                  style={[
                    styles.statusBadge,
                    {
                      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : modernBankingColors.warningBackground,
                      borderColor: isDark ? 'rgba(245, 158, 11, 0.3)' : modernBankingColors.border,
                    },
                  ]}
                >
                  <AppText style={[styles.statusBadgeText, { color: modernBankingColors.warning }]}>
                    Chưa liên kết
                  </AppText>
                </View>
              </View>

              <View style={styles.amountDisplaySection}>
                <AppText style={[styles.unlinkedTitle, { color: theme.foreground }]}>
                  {t('banking.unlinkedTitle')}
                </AppText>
                <AppText style={[styles.unlinkedDesc, { color: theme.mutedForeground }]}>
                  {t('banking.unlinkedDescription')}
                </AppText>
              </View>
            </View>

            {/* CHI TIẾT NGÂN HÀNG HỖ TRỢ */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionHeaderLeft}>
                  <View
                    style={[
                      styles.iconSquare,
                      {
                        backgroundColor: isDark
                          ? 'rgba(59, 130, 246, 0.12)'
                          : 'rgba(37, 99, 235, 0.10)',
                      },
                    ]}
                  >
                    <Landmark color={isDark ? '#60A5FA' : modernBankingColors.primary} size={13} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                      Ngân hàng liên kết đối tác
                    </AppText>
                    <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                      Kênh thanh toán phục vụ giải ngân & nạp rút
                    </AppText>
                  </View>
                </View>
              </View>

              <View
                style={[
                  styles.cardBox,
                  {
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.02)' : modernBankingColors.surface,
                    borderColor: dividerColor,
                  },
                ]}
              >
                <View style={styles.detailRow}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                    Ngân hàng đối tác:
                  </AppText>
                  <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                    HD Bank (Phát triển TP.HCM)
                  </AppText>
                </View>
                <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

                <View style={styles.detailRow}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                    Loại tài khoản:
                  </AppText>
                  <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                    Tài khoản thanh toán cá nhân
                  </AppText>
                </View>
                <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

                <View style={styles.detailRow}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                    Trạng thái kết nối:
                  </AppText>
                  <AppText style={[styles.detailVal, { color: modernBankingColors.success }]}>
                    Sẵn sàng kết nối
                  </AppText>
                </View>
                <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

                <View style={styles.detailRow}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                    Chi phí liên kết:
                  </AppText>
                  <AppText style={[styles.detailVal, { color: modernBankingColors.success }]}>
                    Miễn phí 100%
                  </AppText>
                </View>
              </View>
            </View>

            {/* BẢO MẬT & MÔ PHỎNG CORE BANKING */}
            <View
              style={[
                styles.securityNote,
                {
                  backgroundColor: isDark ? 'rgba(37, 99, 235, 0.08)' : 'rgba(37, 99, 235, 0.05)',
                  borderColor: isDark ? 'rgba(37, 99, 235, 0.25)' : 'rgba(37, 99, 235, 0.20)',
                },
              ]}
            >
              <View
                style={[
                  styles.iconSquare,
                  {
                    backgroundColor: isDark ? 'rgba(37, 99, 235, 0.20)' : 'rgba(37, 99, 235, 0.12)',
                    height: 24,
                    width: 24,
                  },
                ]}
              >
                <ShieldCheck color={isDark ? '#60A5FA' : modernBankingColors.primary} size={13} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText
                  style={[
                    styles.securityTitle,
                    { color: isDark ? '#93C5FD' : modernBankingColors.primary },
                  ]}
                >
                  {t('banking.simulatedAccount')}
                </AppText>
                <AppText
                  style={[
                    styles.securityText,
                    { color: isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary },
                  ]}
                >
                  {t('banking.simulationDisclaimer')}
                </AppText>
              </View>
            </View>

            {/* NÚT LIÊN KẾT NGÂN HÀNG */}
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={linking || !bank}
              onPress={confirmLink}
              style={[
                styles.confirmButton,
                {
                  backgroundColor: theme.primary,
                  opacity: linking || !bank ? 0.6 : 1,
                },
              ]}
            >
              <CreditCard color={modernBankingColors.white} size={15} />
              <AppText style={styles.confirmButtonText}>
                {linking ? t('banking.linking') : t('banking.linkBank')}
              </AppText>
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentWrap: {
    paddingHorizontal: 12,
    paddingTop: 8,
  },

  // Hero Banner (Khối card vàng hổ phách chuẩn PERA)
  heroBanner: {
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
    padding: 12,
  },
  heroTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  heroHeaderLeft: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 8,
  },
  bankLogoWrap: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.surface,
    borderRadius: 7,
    borderWidth: 1,
    height: 28,
    justifyContent: 'center',
    paddingHorizontal: 4,
    width: 38,
  },
  bankLogoImg: {
    height: 18,
    width: 32,
  },
  heroSub: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 1,
  },
  iconSquare: {
    alignItems: 'center',
    borderRadius: 7,
    height: 26,
    justifyContent: 'center',
    width: 26,
  },
  microLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  statusBadge: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  amountDisplaySection: {
    marginVertical: 6,
  },
  amountRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  bigAmountText: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  eyeButton: {
    alignItems: 'center',
    borderRadius: 8,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  coreTagRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 3,
  },
  coreTagText: {
    color: modernBankingColors.success,
    fontSize: 11.5,
    fontWeight: '600',
  },

  // KPI Metrics Strip
  metricsStrip: {
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  metricCol: {
    flex: 1,
  },
  metricVal: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 2,
  },
  metricDivider: {
    marginHorizontal: 8,
    width: 1,
  },

  // Sections
  sectionBlock: {
    marginBottom: 10,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionHeaderLeft: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },

  // Card Box (Bảng dữ liệu chuẩn)
  cardBox: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  detailRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 28,
    paddingVertical: 3.5,
  },
  dashedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
  },
  detailKey: {
    fontSize: 11.5,
  },
  detailVal: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'right',
  },

  // Security Note Card (Xanh dương Fineract)
  securityNote: {
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
    padding: 10,
  },
  securityTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  securityText: {
    fontSize: 11,
    lineHeight: 15,
  },

  // Confirm / Action Button
  confirmButton: {
    alignItems: 'center',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 6,
    height: 48,
    justifyContent: 'center',
    width: '100%',
  },
  confirmButtonText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '700',
  },

  // Unlinked state text
  unlinkedTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 4,
  },
  unlinkedDesc: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 3,
  },
});
