import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Animated, Image, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
CreditCard,
Eye,
EyeOff,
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
          styles.scrollContent,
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
        <View style={styles.contentWrap}>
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
                <View key={account.id} style={styles.accountGroup}>
                  {/* 1. TỔNG QUAN TÀI KHOẢN */}
                  <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    <View style={styles.heroTopRow}>
                      <View style={styles.heroHeaderLeft}>
                        <View
                          style={[
                            styles.bankLogoWrap,
                            {
                              borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : dividerColor,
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
                        <View style={styles.heroTitleCol}>
                          <AppText numberOfLines={1} style={[styles.heroSub, { color: theme.foreground }]}>
                            {account.bankName}
                          </AppText>
                          <AppText numberOfLines={1} style={[styles.heroMeta, { color: theme.mutedForeground }]}>
                            {accountDisplayNo}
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
                        <AppText numberOfLines={1} style={[styles.statusBadgeText, { color: statusConfig.color }]}>
                          {statusConfig.label}
                        </AppText>
                      </View>
                    </View>

                    {/* Số dư khả dụng kèm toggle ẩn/hiện */}
                    <View style={[styles.amountDisplaySection, { borderTopColor: dividerColor }]}>
                      <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                        Số dư khả dụng
                      </AppText>
                      <View style={styles.amountRow}>
                        {accounts.loading ? (
                          <Animated.View
                            style={{
                              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)',
                              borderRadius: 6,
                              height: 28,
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
                    </View>
                  </View>

                  {/* 2. THÔNG TIN TÀI KHOẢN */}
                  <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    <View style={styles.sectionHeader}>
                      <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                        Thông tin tài khoản
                      </AppText>
                    </View>

                    <View style={[styles.detailRow, { borderBottomColor: dividerColor, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                        Loại tài khoản
                      </AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                        Tài khoản thanh toán
                      </AppText>
                    </View>

                    <View style={[styles.detailRow, { borderBottomColor: dividerColor, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                        Số tài khoản
                      </AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                        {accountDisplayNo}
                      </AppText>
                    </View>

                    <View style={[styles.detailRow, { borderBottomColor: dividerColor, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                        Tiền tệ
                      </AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                        {account.currency || 'VND'}
                      </AppText>
                    </View>

                    <View style={[styles.detailRow, { borderBottomColor: dividerColor, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                        Tài khoản mặc định
                      </AppText>
                      <AppText style={[styles.detailVal, { color: account.isDefault ? theme.primary : theme.mutedForeground }]}>
                        {account.isDefault ? 'Có · Ưu tiên giải ngân & nạp rút' : 'Không'}
                      </AppText>
                    </View>

                    <View style={[styles.detailRow, { paddingBottom: 0 }]}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                        Hệ thống kết nối
                      </AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                        Fineract Core Banking
                      </AppText>
                    </View>
                  </View>

                  {/* 3. GHI CHÚ MÔ PHỎNG */}
                  <View
                    style={[
                      styles.securityNote,
                      {
                        backgroundColor: isDark ? 'rgba(37, 99, 235, 0.08)' : 'rgba(37, 99, 235, 0.05)',
                        borderColor: isDark ? 'rgba(37, 99, 235, 0.25)' : 'rgba(37, 99, 235, 0.20)',
                      },
                    ]}
                  >
                    <View style={styles.securityHeaderRow}>
                      <ShieldCheck color={isDark ? '#60A5FA' : modernBankingColors.primary} size={14} />
                      <AppText
                        style={[
                          styles.securityTitle,
                          { color: isDark ? '#93C5FD' : modernBankingColors.primary },
                        ]}
                      >
                        {t('banking.simulatedAccount')}
                      </AppText>
                    </View>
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
              );
            })}

          {/* ==================== TRƯỜNG HỢP 2: CHƯA LIÊN KẾT TÀI KHOẢN ==================== */}
          {!isDataLoading && !hasError && linkedAccounts.length === 0 ? (
            <View style={styles.accountGroup}>
              {/* TỔNG QUAN LIÊN KẾT */}
              <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={styles.heroTopRow}>
                  <View style={styles.heroHeaderLeft}>
                    <View
                      style={[
                        styles.bankLogoWrap,
                        {
                          borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : dividerColor,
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
                    <View style={styles.heroTitleCol}>
                      <AppText numberOfLines={1} style={[styles.heroSub, { color: theme.foreground }]}>
                        HD Bank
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
                    <AppText numberOfLines={1} style={[styles.statusBadgeText, { color: modernBankingColors.warning }]}>
                      Chưa liên kết
                    </AppText>
                  </View>
                </View>

                <View style={[styles.amountDisplaySection, { borderTopColor: dividerColor }]}>
                  <AppText style={[styles.unlinkedTitle, { color: theme.foreground }]}>
                    {t('banking.unlinkedTitle')}
                  </AppText>
                  <AppText style={[styles.unlinkedDesc, { color: theme.mutedForeground }]}>
                    {t('banking.unlinkedDescription')}
                  </AppText>
                </View>
              </View>

              {/* CHI TIẾT NGÂN HÀNG HỖ TRỢ */}
              <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={styles.sectionHeader}>
                  <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                    Ngân hàng liên kết đối tác
                  </AppText>
                </View>

                <View style={[styles.detailRow, { borderBottomColor: dividerColor, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                    Ngân hàng đối tác
                  </AppText>
                  <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                    HD Bank (Phát triển TP.HCM)
                  </AppText>
                </View>

                <View style={[styles.detailRow, { borderBottomColor: dividerColor, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                    Loại tài khoản
                  </AppText>
                  <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                    Tài khoản thanh toán cá nhân
                  </AppText>
                </View>

                <View style={[styles.detailRow, { borderBottomColor: dividerColor, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                    Trạng thái kết nối
                  </AppText>
                  <AppText style={[styles.detailVal, { color: modernBankingColors.success }]}>
                    Sẵn sàng kết nối
                  </AppText>
                </View>

                <View style={[styles.detailRow, { paddingBottom: 0 }]}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                    Chi phí liên kết
                  </AppText>
                  <AppText style={[styles.detailVal, { color: modernBankingColors.success }]}>
                    Miễn phí 100%
                  </AppText>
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
                <View style={styles.securityHeaderRow}>
                  <ShieldCheck color={isDark ? '#60A5FA' : modernBankingColors.primary} size={14} />
                  <AppText
                    style={[
                      styles.securityTitle,
                      { color: isDark ? '#93C5FD' : modernBankingColors.primary },
                    ]}
                  >
                    {t('banking.simulatedAccount')}
                  </AppText>
                </View>
                <AppText
                  style={[
                    styles.securityText,
                    { color: isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary },
                  ]}
                >
                  {t('banking.simulationDisclaimer')}
                </AppText>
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
                <AppText
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  numberOfLines={1}
                  style={styles.confirmButtonText}
                >
                  {linking ? t('banking.linking') : t('banking.linkBank')}
                </AppText>
              </TouchableOpacity>
            </View>
          ) : null}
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
    paddingHorizontal: cardLayout.gutter,
    paddingTop: 8,
  },
  contentWrap: {
    alignSelf: 'center',
    gap: 8,
    maxWidth: 520,
    width: '100%',
  },
  accountGroup: {
    gap: 8,
    width: '100%',
  },
  sectionBlock: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
    width: '100%',
  },

  heroTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    marginBottom: 9,
  },
  heroHeaderLeft: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    minWidth: 0,
  },
  heroTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  bankLogoWrap: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.surface,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    height: 38,
    justifyContent: 'center',
    paddingHorizontal: 4,
    width: 56,
  },
  bankLogoImg: {
    height: 28,
    width: 48,
  },
  heroSub: {
    fontSize: 15,
    fontWeight: '700',
  },
  heroMeta: {
    fontSize: 12.5,
    marginTop: 1,
  },
  microLabel: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 2,
  },
  statusBadge: {
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    flexShrink: 0,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  statusBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  amountDisplaySection: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 9,
  },
  amountRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
  },
  bigAmountText: {
    flex: 1,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    minWidth: 0,
  },
  eyeButton: {
    alignItems: 'center',
    borderRadius: 7,
    flexShrink: 0,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },

  sectionHeader: {
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
  },

  detailRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    minHeight: 30,
    paddingVertical: 5,
  },
  detailKey: {
    flexShrink: 0,
    fontSize: 13,
  },
  detailVal: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    minWidth: 0,
    textAlign: 'right',
  },

  securityNote: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  securityHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    marginBottom: 3,
  },
  securityTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  securityText: {
    fontSize: 12,
    lineHeight: 17,
  },

  confirmButton: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 16,
    paddingVertical: 10,
    width: '100%',
  },
  confirmButtonText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '700',
    includeFontPadding: false,
  },

  unlinkedTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  unlinkedDesc: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 3,
  },
});
