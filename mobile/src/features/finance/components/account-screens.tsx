import { modernBankingColors, radii, spacing, typography } from '@/theme/tokens';
import { ArrowLeftRight, ChevronRight, CircleAlert, CircleDollarSign, Globe, LockKeyhole, MonitorCog, Moon, ShieldCheck, Sun, WalletCards } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState, StatusBadge } from '@/components/finance/finance-ui';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatLocaleDateTime, formatSignedVnd } from '@/features/finance/utils/formatters';
import { useAppTheme, type ThemeMode } from '@/theme/theme-provider';
import { useTheme } from '@/hooks/use-theme';
import { FontPicker } from '@/components/ui/font-picker';
import { useI18n } from '@/i18n/i18n-provider';
import { LinkedBankAccountScreen } from '@/features/finance/components/linked-bank-account-screen';

export { NotificationsScreen } from './notifications-screen';

function UnsupportedFeature({ title, message }: { title: string; message: string }) {
  return <AppScreen title={title}><EmptyState message={message} title="Chức năng chưa khả dụng" /></AppScreen>;
}

export function WalletOverviewScreen() {
  return <LinkedBankAccountScreen />;
}

export function TransactionsScreen() {
  const { locale } = useI18n();
  const resource = useFinanceResource(useCallback(() => financeApi.payments(), []));
  return <AppScreen title="Giao dịch" subtitle="Các yêu cầu thanh toán được tải từ API.">{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : resource.data?.length ? resource.data.map((payment) => <InfoCard key={payment.id}><ListRow icon={CircleDollarSign} subtitle={formatLocaleDateTime(payment.createdAt, locale)} title={payment.type} tone={payment.status === 'COMPLETED' ? 'success' : 'primary'} value={formatSignedVnd(-Number(payment.amount), locale)} /><StatusBadge label={payment.status} tone={payment.status === 'COMPLETED' ? 'success' : 'warning'} /></InfoCard>) : <EmptyState message="Bạn chưa có giao dịch nào." title="Chưa có giao dịch" />}</AppScreen>;
}

export function SettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const currentUser = useAuthStore((state) => state.currentUser);
  const { mode, setMode } = useAppTheme();
  const { locale: language, setLocale: setLanguage, t } = useI18n();
  const isDark = mode === 'dark';
  const dashedBorderColor = isDark ? '#4B5563' : '#9CA3AF';

  const themeOptions: { label: string; mode: ThemeMode; Icon: typeof Sun }[] = [
    { label: t('settings.theme.light'), mode: 'light', Icon: Sun },
    { label: t('settings.theme.dark'), mode: 'dark', Icon: Moon },
    { label: t('settings.theme.system'), mode: 'system', Icon: MonitorCog },
  ];

  const securityRows = [
    ...(currentUser?.role === 'investor' ? [{
      icon: <ArrowLeftRight color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: 'Đầu tư tự động',
      onPress: () => router.push('/(app)/investments/auto-invest'),
    }] : []),
    {
      icon: <LockKeyhole color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: t('settings.securityAndAccount.items.securityAndPassword'),
      onPress: () => router.push('/settings/security'),
    },
    {
      icon: <WalletCards color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: t('settings.securityAndAccount.items.walletAndBank'),
      onPress: () => router.push('/wallet'),
    },
    {
      icon: <ShieldCheck color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: t('settings.securityAndAccount.items.ekyc'),
      onPress: () => router.push('/(app)/ekyc'),
    },
  ];

  const supportRows = [
    {
      icon: <CircleAlert color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: t('settings.infoAndSupport.items.terms'),
      onPress: () => router.push('/settings/terms'),
    },
    {
      icon: <Globe color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: t('settings.infoAndSupport.items.privacy'),
      onPress: () => router.push('/settings/privacy'),
    },
    {
      icon: <ShieldCheck color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: t('settings.infoAndSupport.items.risk'),
      onPress: () => router.push('/settings/risk-disclosure'),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
        subtitle={t('settings.subtitle')}
        title={t('settings.title')}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 14,
          paddingBottom: 32,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 520 }}>
          {/* Section 1: Giao diện hiển thị */}
          <View style={{ width: '100%' }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.15)' : modernBankingColors.warningBackground,
                    borderRadius: 8,
                    height: 32,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 32,
                  }}
                >
                  <Sun color={isDark ? '#FBBF24' : modernBankingColors.warning} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.theme.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 10, marginTop: 1 }} variant="caption">
                    {t('settings.theme.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 8 }} />

            <View style={{ flexDirection: 'row', gap: 8 }}>
              {themeOptions.map(({ Icon, label, mode: optionMode }) => {
                const selected = mode === optionMode;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    key={optionMode}
                    onPress={() => setMode(optionMode)}
                    style={({ pressed }) => [
                      {
                        alignItems: 'center',
                        backgroundColor: selected ? `${theme.primary}12` : theme.input,
                        borderColor: selected ? theme.primary : theme.border,
                        borderRadius: 10,
                        borderWidth: 1,
                        flex: 1,
                        flexDirection: 'row',
                        gap: 6,
                        justifyContent: 'center',
                        minHeight: 38,
                        opacity: pressed ? 0.8 : 1,
                        paddingHorizontal: 8,
                      },
                    ]}
                  >
                    <Icon color={selected ? theme.primary : theme.mutedForeground} size={14} />
                    <AppText
                      style={{
                        color: selected ? theme.primary : theme.foreground,
                        fontSize: 11,
                        fontWeight: selected ? '700' : '500',
                      }}
                    >
                      {label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <FontPicker />

          {/* Section 2: Ngôn ngữ ứng dụng */}
          <View style={{ marginTop: 14, width: '100%' }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
                    borderRadius: 8,
                    height: 32,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 32,
                  }}
                >
                  <Globe color={isDark ? '#60A5FA' : modernBankingColors.primary} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.language.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 10, marginTop: 1 }} variant="caption">
                    {t('settings.language.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 8 }} />

            <View style={{ flexDirection: 'row', gap: 8 }}>
              {([
                { label: t('settings.language.vi'), code: 'vi', flag: '🇻🇳' },
                { label: t('settings.language.en'), code: 'en', flag: '🇬🇧' },
              ] as const).map(({ label, code, flag }) => {
                const selected = language === code;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    key={code}
                    onPress={() => setLanguage(code)}
                    style={({ pressed }) => [
                      {
                        alignItems: 'center',
                        backgroundColor: selected ? `${theme.primary}12` : theme.input,
                        borderColor: selected ? theme.primary : theme.border,
                        borderRadius: 10,
                        borderWidth: 1,
                        flex: 1,
                        flexDirection: 'row',
                        gap: 6,
                        justifyContent: 'center',
                        minHeight: 38,
                        opacity: pressed ? 0.8 : 1,
                        paddingHorizontal: 8,
                      },
                    ]}
                  >
                    <AppText style={{ fontSize: 13 }}>{flag}</AppText>
                    <AppText
                      style={{
                        color: selected ? theme.primary : theme.foreground,
                        fontSize: 11,
                        fontWeight: selected ? '700' : '500',
                      }}
                    >
                      {label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Section 3: Bảo mật & Tài khoản */}
          <View style={{ marginTop: 14, width: '100%' }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(13, 148, 136, 0.15)' : '#CCFBF1',
                    borderRadius: 8,
                    height: 32,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 32,
                  }}
                >
                  <LockKeyhole color={isDark ? '#2DD4BF' : '#0D9488'} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.securityAndAccount.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 10, marginTop: 1 }} variant="caption">
                    {t('settings.securityAndAccount.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

            {securityRows.map((row, index) => (
              <View key={index}>
                <Pressable
                  accessibilityRole="button"
                  onPress={row.onPress}
                  style={({ pressed }) => ({
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    minHeight: 32,
                    paddingVertical: 5.5,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                    {row.icon}
                    <AppText color="foreground" style={{ fontSize: 11 }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color={modernBankingColors.textMuted} size={13} />
                </Pressable>
                {index < securityRows.length - 1 ? (
                  <View
                    style={{
                      borderBottomColor: dashedBorderColor,
                      borderBottomWidth: 1,
                      borderStyle: 'dashed',
                    }}
                  />
                ) : null}
              </View>
            ))}
          </View>

          {/* Section 4: Thông tin & Hỗ trợ */}
          <View style={{ marginTop: 14, width: '100%' }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(99, 102, 241, 0.15)' : '#EEF2FF',
                    borderRadius: 8,
                    height: 32,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 32,
                  }}
                >
                  <CircleAlert color={isDark ? '#818CF8' : '#4F46E5'} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.infoAndSupport.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 10, marginTop: 1 }} variant="caption">
                    {t('settings.infoAndSupport.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

            {supportRows.map((row, index) => (
              <View key={index}>
                <Pressable
                  accessibilityRole="button"
                  onPress={row.onPress}
                  style={({ pressed }) => ({
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    minHeight: 32,
                    paddingVertical: 5.5,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                    {row.icon}
                    <AppText color="foreground" style={{ fontSize: 11 }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color={modernBankingColors.textMuted} size={13} />
                </Pressable>
                {index < supportRows.length - 1 ? (
                  <View
                    style={{
                      borderBottomColor: dashedBorderColor,
                      borderBottomWidth: 1,
                      borderStyle: 'dashed',
                    }}
                  />
                ) : null}
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export function SupportScreen() {
  const { t } = useI18n();
  return <UnsupportedFeature message={t('settings.placeholders.supportMsg')} title={t('settings.placeholders.supportTitle')} />;
}

export function BankAccountsScreen() {
  return <LinkedBankAccountScreen />;
}

export function LegalScreen({ title, kind }: { title: string; kind: 'privacy' | 'terms' }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const termsContent = [
    {
      title: '1. Giới thiệu',
      content: 'Chào mừng bạn đến với P2P Lending. Bằng việc đăng ký và sử dụng ứng dụng, bạn đồng ý tuân thủ và bị ràng buộc bởi các Điều khoản Sử dụng này.',
    },
    {
      title: '2. Tài khoản & Bảo mật',
      content: 'Bạn có trách nhiệm bảo mật thông tin tài khoản, mật khẩu và mã PIN giao dịch. Nền tảng sẽ không chịu trách nhiệm cho bất kỳ tổn thất nào phát sinh do việc bạn để lộ thông tin đăng nhập.',
    },
    {
      title: '3. Quyền và Trách nhiệm',
      content: 'P2P Lending hoạt động như một nền tảng công nghệ trung gian kết nối Người Vay và Nhà Đầu Tư. Chúng tôi không đảm bảo hoàn toàn về rủi ro vỡ nợ, mà chỉ cung cấp công cụ thẩm định và nhắc nhở thu hồi nợ.',
    },
    {
      title: '4. Giải quyết tranh chấp',
      content: 'Mọi tranh chấp phát sinh từ việc sử dụng ứng dụng hoặc các giao dịch vay vốn sẽ được ưu tiên giải quyết thông qua thương lượng hòa giải. Nếu không thành công, sự việc sẽ được đưa ra Tòa án nhân dân có thẩm quyền.',
    },
    {
      title: '5. Sửa đổi điều khoản',
      content: 'Chúng tôi có quyền sửa đổi Điều khoản Sử dụng này bất cứ lúc nào. Việc bạn tiếp tục sử dụng ứng dụng sau khi có thay đổi đồng nghĩa với việc bạn chấp nhận các điều khoản mới.',
    },
  ];

  const privacyContent = [
    {
      title: '1. Thu thập dữ liệu',
      content: 'Chúng tôi thu thập các thông tin cá nhân của bạn như CCCD, khuôn mặt (qua quá trình eKYC), số điện thoại và thông tin tài chính để thực hiện thẩm định rủi ro tín dụng.',
    },
    {
      title: '2. Mục đích sử dụng',
      content: 'Dữ liệu của bạn được sử dụng để xác minh danh tính, đánh giá điểm tín dụng, phòng chống gian lận và hỗ trợ kết nối với Nhà Đầu Tư phù hợp.',
    },
    {
      title: '3. Bảo mật thông tin',
      content: 'Chúng tôi cam kết bảo vệ dữ liệu cá nhân của bạn bằng các tiêu chuẩn mã hóa bảo mật cao nhất, và tuyệt đối không bán hoặc chia sẻ dữ liệu cho bên thứ ba vì mục đích tiếp thị.',
    },
    {
      title: '4. Quyền của người dùng',
      content: 'Bạn có quyền yêu cầu trích xuất dữ liệu, sửa đổi thông tin sai sót hoặc xóa vĩnh viễn tài khoản và dữ liệu cá nhân khỏi hệ thống của chúng tôi bất cứ lúc nào.',
    },
  ];

  const content = kind === 'terms' ? termsContent : privacyContent;
  const lastUpdated = kind === 'terms' ? '01/08/2026' : '05/08/2026';

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => router.back()}
        title={title}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.lg,
          paddingBottom: insets.bottom + spacing.xxxl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            backgroundColor: `${theme.primary}15`,
            borderRadius: radii.lg,
            padding: spacing.md,
            marginBottom: spacing.xl,
            borderLeftWidth: 4,
            borderLeftColor: theme.primary,
          }}
        >
          <AppText color="primary" style={{ fontSize: typography.fontSize.sm }} variant="bodyStrong">
            Vui lòng đọc kỹ các điều khoản dưới đây trước khi sử dụng dịch vụ của chúng tôi.
          </AppText>
          <AppText color="mutedForeground" style={{ fontSize: 12, marginTop: spacing.xs }}>Cập nhật lần cuối: {lastUpdated}</AppText>
        </View>

        <View style={{ gap: spacing.xl }}>
          {content.map((section, index) => (
            <View key={index} style={{ gap: spacing.xs }}>
              <AppText style={{ fontSize: 15, fontWeight: '700' }} variant="bodyStrong">
                {section.title}
              </AppText>
              <AppText color="mutedForeground" style={{ fontSize: 12, lineHeight: 22, textAlign: 'justify' }} variant="body">
                {section.content}
              </AppText>
            </View>
          ))}
        </View>

        <View style={{ marginTop: spacing.xxxl, alignItems: 'center', opacity: 0.5 }}>
          <ShieldCheck color={theme.foreground} size={32} />
          <AppText style={{ marginTop: spacing.sm, textAlign: 'center' }} variant="caption">
            © 2026 P2P Lending.{'\n'}Bảo mật & An toàn tuyệt đối.
          </AppText>
        </View>
      </ScrollView>
    </View>
  );
}

export function LanguageScreen() {
  const { t } = useI18n();
  return <UnsupportedFeature message={t('settings.placeholders.languageMsg')} title={t('settings.placeholders.languageTitle')} />;
}

export function FaqScreen() {
  const { t } = useI18n();
  return <UnsupportedFeature message={t('settings.placeholders.faqMsg')} title={t('settings.placeholders.faqTitle')} />;
}

export function ContactSupportScreen() {
  const { t } = useI18n();
  return <UnsupportedFeature message={t('settings.placeholders.contactMsg')} title={t('settings.placeholders.contactTitle')} />;
}
