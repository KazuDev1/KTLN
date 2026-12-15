import { modernBankingColors } from '@/theme/tokens';
import { useRouter } from 'expo-router';
import {
Calendar,
CheckCircle2,
Clock,
Contact,
Home,
IdCard,
ShieldAlert,
ShieldCheck,
Users,
XCircle,
} from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';
import { GradientHeader } from '@/components/navigation/app-header';
import { EkycAuthImage } from '@/features/ekyc/components/ekyc-auth-image';
import { EkycIntroductionScreen } from '@/features/ekyc/components/ekyc-flow-screens';
import { VerificationStatusCard } from '@/features/ekyc/components/ekyc-ui';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { getEkycRoute } from '@/features/ekyc/utils/ekyc-route';
import { formatRelativeTime } from '@/features/ekyc/utils/format-relative-time';
import { useTheme } from '@/hooks/use-theme';
import { useResponsive } from '@/hooks/use-responsive';
import { getDocumentFrameHeight } from '@/theme/responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

function formatDob(dateStr?: string | null): string {
  if (!dateStr) return 'Chưa cập nhật';
  const trimmed = dateStr.trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) return trimmed;
  const matchIso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (matchIso) {
    const [, yyyy, mm, dd] = matchIso;
    return `${dd}/${mm}/${yyyy}`;
  }
  const d = new Date(trimmed);
  if (!isNaN(d.getTime())) {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return trimmed;
}

function formatGender(g?: string | null) {
  if (!g) return 'Chưa cập nhật';
  if (g === 'male' || g === 'MALE' || g === 'Nam') return 'Nam';
  if (g === 'female' || g === 'FEMALE' || g === 'Nữ') return 'Nữ';
  return g;
}

export default function EkycNestedRoute() {
  const router = useRouter();
  const theme = useTheme();
  const { contentMaxWidth, height: viewportHeight, horizontalPadding, isShortHeight, isTablet } = useResponsive();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const dashedBorderColor = isDark ? '#4B5563' : '#9CA3AF';
  const { locale, t } = useI18n();
  const profile = useEkycStore((state) => state.profile);
  const currentUser = useAuthStore((state) => state.currentUser);

  const status = profile?.status ?? currentUser?.ekycStatus ?? 'not_started';

  const handleStartVerification = () => {
    if (status === 'rejected') {
      router.push('/(ekyc)/rejected');
    } else if (status === 'expired') {
      router.push('/(ekyc)/expired');
    } else if (status === 'approved') {
      router.push('/(ekyc)/approved');
    } else {
      router.push(profile ? getEkycRoute(profile) : '/(app)/ekyc');
    }
  };

  const renderContent = () => {
    switch (status) {
      case 'approved': {
        const approvedRows = [
          {
            icon: <Contact color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
            label: 'Họ và tên',
            value: profile?.fullName || currentUser?.fullName || 'Chưa cập nhật',
          },
          {
            icon: <IdCard color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
            label: 'Số CCCD',
            value: profile?.citizenId || 'Chưa cập nhật',
          },
          {
            icon: <Calendar color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
            label: 'Ngày sinh',
            value: formatDob(profile?.dateOfBirth),
          },
          {
            icon: <Users color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
            label: 'Giới tính',
            value: formatGender(profile?.gender),
          },
          {
            icon: <Home color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
            label: 'Địa chỉ thường trú',
            value: profile?.permanentAddress || 'Chưa cập nhật',
          },
          {
            icon: <Clock color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
            label: 'Ngày phê duyệt',
            value: formatRelativeTime(
              profile?.approvedAt,
              {
                hoursAgo: t('ekycDates.hoursAgo'),
                justNow: t('ekycDates.justNow'),
                minutesAgo: t('ekycDates.minutesAgo'),
                unknown: t('ekycDates.unknown'),
              },
              locale,
            ),
          },
        ];

        return (
          <View style={{ width: '100%' }}>
            {/* Banner trạng thái xác minh */}
            <View
              style={{
                alignItems: 'center',
                backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : 'rgba(16, 185, 129, 0.08)',
                borderRadius: 10,
                flexDirection: 'row',
                gap: 10,
                paddingHorizontal: 12,
                paddingVertical: 9,
                marginBottom: 14,
                width: '100%',
              }}
            >
              <CheckCircle2 color={modernBankingColors.success} size={18} />
              <View style={{ flex: 1 }}>
                <AppText style={{ color: modernBankingColors.success, fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                  Xác minh thành công
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
                  Tài khoản của bạn đã được xác thực danh tính cá nhân.
                </AppText>
              </View>
            </View>

            {/* Section 1: Thông tin định danh eKYC (Flat không dùng Card) */}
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
                      backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
                      borderRadius: 8,
                      height: 32,
                      justifyContent: 'center',
                      marginRight: 9,
                      width: 32,
                    }}
                  >
                    <ShieldCheck color={isDark ? '#60A5FA' : modernBankingColors.primary} size={16} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                      Thông tin định danh eKYC
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
                      Dữ liệu xác thực định danh cá nhân
                    </AppText>
                  </View>
                </View>

                <View
                  style={{
                    backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground,
                    borderColor: modernBankingColors.success,
                    borderRadius: 12,
                    borderWidth: 1,
                    paddingHorizontal: 8,
                    paddingVertical: 2.5,
                  }}
                >
                  <AppText style={{ color: modernBankingColors.success, fontSize: 13, fontWeight: '600' }} variant="caption">
                    Đã xác thực
                  </AppText>
                </View>
              </View>

              <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

              {approvedRows.map((row, index) => (
                <View key={index}>
                  <View
                    style={{
                      alignItems: 'center',
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      minHeight: 32,
                      paddingVertical: 5.5,
                    }}
                  >
                    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, flexShrink: 0 }}>
                      {row.icon}
                      <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                        {row.label}
                      </AppText>
                    </View>
                    <AppText
                      style={{
                        color: row.value === 'Chưa cập nhật' ? modernBankingColors.textMuted : theme.foreground,
                        flex: 1,
                        fontSize: 13,
                        fontWeight: '600',
                        marginLeft: 12,
                        textAlign: 'right',
                      }}
                      numberOfLines={2}
                      variant="bodyStrong"
                    >
                      {row.value}
                    </AppText>
                  </View>
                  {index < approvedRows.length - 1 ? (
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

            {/* Section 2: Hình ảnh giấy tờ xác minh (CCCD) (Flat không dùng Card) */}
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
                    <IdCard color={isDark ? '#60A5FA' : modernBankingColors.primary} size={16} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                      Hình ảnh giấy tờ xác minh (CCCD)
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
                      Ảnh chụp mặt trước và mặt sau đã lưu
                    </AppText>
                  </View>
                </View>
              </View>

              <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 10 }} />

              <View style={{ flexDirection: isTablet ? 'row' : 'column', gap: 10 }}>
                <View style={{ flex: isTablet ? 1 : undefined, gap: 4 }}>
                  <AppText color="mutedForeground" style={{ fontSize: 13, fontWeight: '600' }} variant="caption">
                    Mặt trước CCCD
                  </AppText>
                  <View
                    style={{
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: theme.border,
                      overflow: 'hidden',
                      height: getDocumentFrameHeight(viewportHeight, isShortHeight),
                      backgroundColor: theme.input,
                    }}
                  >
                    <EkycAuthImage
                      localUri={profile?.frontDocumentUri ?? null}
                      remoteAvailable={profile?.frontRemoteAvailable ?? true}
                      side="front"
                      style={{ width: '100%', height: '100%' }}
                    />
                  </View>
                </View>

                <View style={{ flex: isTablet ? 1 : undefined, gap: 4 }}>
                  <AppText color="mutedForeground" style={{ fontSize: 13, fontWeight: '600' }} variant="caption">
                    Mặt sau CCCD
                  </AppText>
                  <View
                    style={{
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: theme.border,
                      overflow: 'hidden',
                      height: getDocumentFrameHeight(viewportHeight, isShortHeight),
                      backgroundColor: theme.input,
                    }}
                  >
                    <EkycAuthImage
                      localUri={profile?.backDocumentUri ?? null}
                      remoteAvailable={profile?.backRemoteAvailable ?? true}
                      side="back"
                      style={{ width: '100%', height: '100%' }}
                    />
                  </View>
                </View>
              </View>
            </View>
          </View>
        );
      }

      case 'rejected':
        return (
          <View style={{ width: '100%', gap: 12 }}>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: isDark ? 'rgba(239, 68, 68, 0.12)' : 'rgba(239, 68, 68, 0.08)',
                borderRadius: 10,
                flexDirection: 'row',
                gap: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                width: '100%',
              }}
            >
              <XCircle color={theme.destructive} size={20} />
              <View style={{ flex: 1 }}>
                <AppText style={{ color: theme.destructive, fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                  Xác minh danh tính thất bại
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
                  {profile?.rejectionReason || 'Hình ảnh hoặc thông tin chưa hợp lệ. Vui lòng thử lại.'}
                </AppText>
              </View>
            </View>

            <AppText color="mutedForeground" style={{ fontSize: 13, textAlign: 'center', paddingHorizontal: 8 }} variant="body">
              Vui lòng chuẩn bị giấy tờ CCCD rõ nét, không mờ nhòe hay lóa sáng để chụp lại.
            </AppText>
            <AppButton onPress={handleStartVerification}>Thực hiện xác minh lại</AppButton>
          </View>
        );

      case 'expired':
        return (
          <View style={{ width: '100%', gap: 12 }}>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : 'rgba(245, 158, 11, 0.08)',
                borderRadius: 10,
                flexDirection: 'row',
                gap: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                width: '100%',
              }}
            >
              <ShieldAlert color={theme.warning} size={20} />
              <View style={{ flex: 1 }}>
                <AppText style={{ color: theme.warning, fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                  Dữ liệu xác minh hết hạn
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
                  Vui lòng cập nhật hình ảnh CCCD và sinh trắc học mới.
                </AppText>
              </View>
            </View>

            <AppButton onPress={handleStartVerification}>Bắt đầu xác minh lại</AppButton>
          </View>
        );

      case 'pending_review':
        return <VerificationStatusCard title="Hồ sơ đang chờ duyệt" message="Bạn đã gửi hồ sơ xác thực. Vui lòng chờ kết quả từ hệ thống." tone="warning" />;
      default:
        return <EkycIntroductionScreen />;
    }
  };

  if (status === 'not_started' || status === 'in_progress') {
    return (
      <TabScreenTransition>
        {renderContent()}
      </TabScreenTransition>
    );
  }

  return (
    <TabScreenTransition style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => router.back()}
        subtitle="Quản lý thông tin định danh cá nhân và eKYC"
        title="Xác minh danh tính"
      />

      <ScrollView
        contentContainerStyle={{
          alignItems: 'center',
          paddingBottom: 32,
          paddingHorizontal: horizontalPadding,
          paddingTop: 8,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: contentMaxWidth, backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 0.5, borderRadius: 8, padding: 12 }}>
          {renderContent()}
        </View>
      </ScrollView>
    </TabScreenTransition>
  );
}
