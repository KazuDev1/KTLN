import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Animated, Image, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { CreditCard, Eye, EyeOff, Info, ShieldCheck } from 'lucide-react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { ErrorState, LoadingState } from '@/components/finance/finance-ui';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { apiErrorMessage, financeApi, useFinanceResource, type ApiBankAccount } from '@/features/finance/api/finance.api';
import { useI18n } from '@/i18n/i18n-provider';
import { useTheme } from '@/hooks/use-theme';
import { iconSizes, typography } from '@/theme/tokens';

const SKELETON_ACCOUNT: ApiBankAccount = {
  id: 'skeleton',
  bankCode: 'HDBANK',
  bankName: 'HDBank',
  accountNo: '00000018',
  accountNoMasked: '00000018',
  currency: 'VND',
  status: 'ACTIVE',
  isDefault: true,
  availableBalance: 0,
  simulated: true,
};

function accountStatusLabel(status: string, activeLabel: string) {
  return status.toUpperCase() === 'ACTIVE' ? activeLabel : status;
}

function formatAvailableBalance(value: number) {
  return `${new Intl.NumberFormat('vi-VN').format(Math.abs(value))} ₫`;
}

function AccountRow({
  label,
  value,
  isLast,
  isLoading,
  pulseAnim,
}: {
  label: string;
  value: string;
  isLast?: boolean;
  isLoading?: boolean;
  pulseAnim?: Animated.Value;
}) {
  const theme = useTheme();
  const isAccountNoRow = label.toLowerCase().includes('tài khoản') || label.toLowerCase().includes('account');
  return (
    <View>
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          paddingVertical: 10,
        }}
      >
        <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="body">
          {label}
        </AppText>
        {isLoading && isAccountNoRow ? (
          <Animated.View
            style={{
              backgroundColor: theme.border,
              borderRadius: 6,
              height: 16,
              marginLeft: 16,
              opacity: pulseAnim,
              width: 120,
            }}
          />
        ) : (
          <AppText
            style={{
              color: theme.foreground,
              fontSize: typography.fontSize.sm,
              fontWeight: '600',
              flex: 1,
              textAlign: 'right',
              marginLeft: 16,
            }}
            numberOfLines={1}
            variant="bodyStrong"
          >
            {value}
          </AppText>
        )}
      </View>
      {!isLast ? (
        <View
          style={{
            borderBottomWidth: 1,
            borderBottomColor: theme.border,
            borderStyle: 'dashed',
          }}
        />
      ) : null}
    </View>
  );
}

function getUnmaskedAccountNo(account: ApiBankAccount): string {
  const raw = account.accountNo || account.accountNoMasked || '';
  const cleaned = raw.replace(/^[•*\s]+/, '').trim();
  if (cleaned.length > 0) {
    return cleaned.length < 8 && !cleaned.startsWith('DEV-') ? cleaned.padStart(8, '0') : cleaned;
  }
  return raw || '00000018';
}

function LinkedAccountCard({
  account,
  showBalance,
  onToggleBalance,
  isLoading,
  pulseAnim,
}: {
  account: ApiBankAccount;
  showBalance: boolean;
  onToggleBalance: () => void;
  isLoading?: boolean;
  pulseAnim?: Animated.Value;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const statusLabel = accountStatusLabel(account.status, t('banking.active'));
  const isAccountActive = account.status.toUpperCase() === 'ACTIVE';
  const accountDisplayNo = getUnmaskedAccountNo(account);

  const rows = [
    { label: t('banking.bank'), value: account.bankName },
    { label: t('banking.accountType'), value: t('banking.paymentAccount') },
    { label: t('banking.accountNumber'), value: accountDisplayNo },
    { label: t('banking.currency'), value: account.currency },
    { label: t('banking.status'), value: statusLabel },
    { label: t('banking.defaultAccount'), value: account.isDefault ? t('banking.yes') : t('banking.no') },
  ];

  return (
    <View style={{ width: '100%', gap: 12 }}>
      {/* Card 1: Thẻ ngân hàng liên kết & Số dư */}
      <View
        style={{
          backgroundColor: theme.input,
          borderColor: theme.border,
          borderRadius: 16,
          borderWidth: 1,
          paddingHorizontal: 12,
          paddingTop: 12,
          paddingBottom: 14,
          width: '100%',
        }}
      >
        {/* Card Header Row */}
        <View
          style={{
            alignItems: 'center',
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, minWidth: 0, gap: 12 }}>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: '#FFFFFF',
                borderColor: theme.border,
                borderRadius: 14,
                borderWidth: 1,
                height: 48,
                justifyContent: 'center',
                overflow: 'hidden',
                paddingHorizontal: 4,
                paddingVertical: 4,
                width: 48,
              }}
            >
              <Image
                accessibilityLabel={`${account.bankName} logo`}
                resizeMode="contain"
                source={require('../../../../assets/images/hdbank-logo.png')}
                style={{ height: 32, width: 40 }}
              />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                {account.bankName}
              </AppText>
              <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs, marginTop: 1 }} variant="caption">
                {t('banking.paymentAccount')}
              </AppText>
            </View>
          </View>

          {/* Badge: Trạng thái */}
          {isLoading ? (
            <Animated.View
              style={{
                backgroundColor: theme.border,
                borderRadius: 12,
                height: 22,
                opacity: pulseAnim,
                width: 72,
              }}
            />
          ) : (
            <View
              style={{
                alignItems: 'center',
                backgroundColor: isAccountActive ? `${theme.success}14` : `${theme.warning}14`,
                borderColor: isAccountActive ? `${theme.success}35` : `${theme.warning}35`,
                borderRadius: 20,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 5,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <View
                style={{
                  backgroundColor: isAccountActive ? theme.success : theme.warning,
                  borderRadius: 999,
                  height: 6,
                  width: 6,
                }}
              />
              <AppText
                style={{
                  color: isAccountActive ? theme.success : theme.warning,
                  fontSize: typography.fontSize.xs,
                  fontWeight: '600',
                }}
                variant="caption"
              >
                {statusLabel}
              </AppText>
            </View>
          )}
        </View>

        {/* Solid Separator */}
        <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

        {/* Available Balance Box */}
        <View
          style={{
            backgroundColor: `${theme.primary}0D`,
            borderColor: `${theme.primary}25`,
            borderRadius: 14,
            borderWidth: 1,
            padding: 12,
            gap: 4,
            marginBottom: 12,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs, fontWeight: '600' }} variant="caption">
              {t('banking.availableBalance')}
            </AppText>
            <Pressable
              accessibilityLabel={showBalance ? t('banking.hideBalance') : t('banking.showBalance')}
              hitSlop={8}
              onPress={onToggleBalance}
            >
              {showBalance ? <Eye color={theme.mutedForeground} size={18} /> : <EyeOff color={theme.mutedForeground} size={18} />}
            </Pressable>
          </View>
          {isLoading ? (
            <Animated.View
              style={{
                backgroundColor: theme.border,
                borderRadius: 8,
                height: 30,
                marginVertical: 4,
                opacity: pulseAnim,
                width: 170,
              }}
            />
          ) : (
            <AppText style={{ color: theme.primary, fontSize: 26, fontWeight: '800' }}>
              {showBalance ? formatAvailableBalance(account.availableBalance) : '•••••• ₫'}
            </AppText>
          )}
        </View>

        {/* Account Quick Specs */}
        <View style={{ gap: 8 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
              {t('banking.accountNumber')}
            </AppText>
            {isLoading ? (
              <Animated.View
                style={{
                  backgroundColor: theme.border,
                  borderRadius: 6,
                  height: 18,
                  opacity: pulseAnim,
                  width: 130,
                }}
              />
            ) : (
              <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700', letterSpacing: 0.8 }}>
                {accountDisplayNo}
              </AppText>
            )}
          </View>

          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
              {t('banking.currency')}
            </AppText>
            <AppText style={{ fontSize: typography.fontSize.sm, fontWeight: '600' }} variant="bodyStrong">
              {account.currency}
            </AppText>
          </View>
        </View>
      </View>

      {/* Card 2: Thông tin chi tiết tài khoản */}
      <View
        style={{
          backgroundColor: theme.input,
          borderColor: theme.border,
          borderRadius: 16,
          borderWidth: 1,
          paddingHorizontal: 12,
          paddingTop: 12,
          paddingBottom: 4,
          width: '100%',
        }}
      >
        {/* Header Row */}
        <View
          style={{
            alignItems: 'center',
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginBottom: 12,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
            <View
              style={{
                backgroundColor: '#EFF6FF',
                borderRadius: 10,
                marginRight: 12,
                padding: 6,
              }}
            >
              <CreditCard color="#2563EB" size={20} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                {t('banking.accountInformation')}
              </AppText>
              <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                Thông tin định danh ngân hàng đã liên kết
              </AppText>
            </View>
          </View>
        </View>

        {/* Solid Separator */}
        <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 4 }} />

        {/* Data Table Rows */}
        {rows.map((row, index) => (
          <AccountRow
            isLoading={isLoading}
            isLast={index === rows.length - 1}
            key={index}
            label={row.label}
            pulseAnim={pulseAnim}
            value={row.value}
          />
        ))}
      </View>
    </View>
  );
}

export function LinkedBankAccountScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();
  const accounts = useFinanceResource(useCallback(() => financeApi.bankAccounts(), []));
  const banks = useFinanceResource(useCallback(() => financeApi.supportedBanks(), []));
  const [linking, setLinking] = useState(false);
  const [showBalance, setShowBalance] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const linkedAccounts = accounts.data?.accounts ?? [];
  const bank = banks.data?.find((item) => item.available);

  const pulseAnim = useRef(new Animated.Value(0.3)).current;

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

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      {/* Gradient Header - Matching Hồ sơ cá nhân Header */}
      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
        subtitle={t('banking.subtitle')}
        title={t('banking.title')}
      />

      <View
        style={{
          alignItems: 'center',
          flex: 1,
          paddingBottom: 16,
          paddingHorizontal: 8,
          paddingTop: 10,
        }}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          {hasError ? <ErrorState message={apiErrorMessage(accounts.error ?? banks.error ?? error)} onRetry={accounts.reload} /> : null}

          {/* Skeleton State when loading */}
          {isDataLoading && !hasError ? (
            <LinkedAccountCard
              account={SKELETON_ACCOUNT}
              isLoading={true}
              onToggleBalance={() => setShowBalance((value) => !value)}
              pulseAnim={pulseAnim}
              showBalance={showBalance}
            />
          ) : null}

          {/* Empty State Card */}
          {!isDataLoading && !hasError && linkedAccounts.length === 0 ? (
            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 16,
                paddingVertical: 20,
                alignItems: 'center',
                gap: 12,
                width: '100%',
              }}
            >
              <View style={{ alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 20, height: 104, justifyContent: 'center', width: 104 }}>
                <Image
                  accessibilityLabel="HD Bank"
                  resizeMode="contain"
                  source={require('../../../../assets/images/hdbank-logo.png')}
                  style={{ height: 82, width: 94 }}
                />
              </View>

              <View style={{ alignItems: 'center', gap: 4 }}>
                <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700', textAlign: 'center' }} variant="bodyStrong">
                  {t('banking.unlinkedTitle')}
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm, textAlign: 'center' }} variant="caption">
                  {t('banking.unlinkedDescription')}
                </AppText>
              </View>

              <AppButton
                disabled={linking || !bank}
                loading={linking}
                onPress={confirmLink}
                style={{ borderRadius: 14, height: 46, marginTop: 4, width: '100%' }}
                textStyle={{ fontSize: typography.fontSize.sm, fontWeight: '600' }}
              >
                {t('banking.linkBank')}
              </AppButton>
            </View>
          ) : null}

          {/* Linked Bank Cards */}
          {!isDataLoading &&
            !hasError &&
            linkedAccounts.map((account) => (
              <LinkedAccountCard
                account={account}
                key={account.id}
                onToggleBalance={() => setShowBalance((value) => !value)}
                showBalance={showBalance}
              />
            ))}

          {/* Information / Disclaimer Card */}
          {!hasError && (linkedAccounts.length > 0 || (!accounts.loading && !banks.loading)) ? (
            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingVertical: 12,
                width: '100%',
              }}
            >
              <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: 10 }}>
                <View style={{ backgroundColor: '#EFF6FF', borderRadius: 8, padding: 4, marginTop: 2 }}>
                  <Info color="#2563EB" size={16} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText style={{ fontSize: typography.fontSize.sm, fontWeight: '700' }} variant="bodyStrong">
                    {t('banking.simulatedAccount')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs }} variant="caption">
                    {t('banking.simulationDisclaimer')}
                  </AppText>
                </View>
              </View>
            </View>
          ) : null}

          {linking ? <LoadingState label={t('banking.linking')} /> : null}
        </View>
      </View>
    </View>
  );
}
