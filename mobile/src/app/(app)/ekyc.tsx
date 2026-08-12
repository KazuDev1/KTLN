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
import { GradientHeader } from '@/features/finance/components/account-screens';
import { EkycAuthImage } from '@/features/ekyc/components/ekyc-auth-image';
import { EkycIntroductionScreen } from '@/features/ekyc/components/ekyc-flow-screens';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { getEkycRoute } from '@/features/ekyc/utils/ekyc-route';
import { formatRelativeTime } from '@/features/ekyc/utils/format-relative-time';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { iconSizes, typography } from '@/theme/tokens';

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
  const { locale, t } = useI18n();
  const profile = useEkycStore((state) => state.profile);
  const currentUser = useAuthStore((state) => state.currentUser);

  const status = profile?.status ?? currentUser?.ekycStatus ?? 'not_started';

  const handleStartVerification = () => {
    if (status === 'submitted' || status === 'pending' || status === 'under_review') {
      router.push('/(ekyc)/pending');
    } else if (status === 'rejected') {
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
            icon: <Contact color="#6B7280" size={iconSizes.lg} />,
            label: 'Họ và tên',
            value: profile?.fullName || currentUser?.fullName || 'Chưa cập nhật',
          },
          {
            icon: <IdCard color="#6B7280" size={iconSizes.lg} />,
            label: 'Số CCCD',
            value: profile?.citizenId || 'Chưa cập nhật',
          },
          {
            icon: <Calendar color="#6B7280" size={iconSizes.lg} />,
            label: 'Ngày sinh',
            value: formatDob(profile?.dateOfBirth),
          },
          {
            icon: <Users color="#6B7280" size={iconSizes.lg} />,
            label: 'Giới tính',
            value: formatGender(profile?.gender),
          },
          {
            icon: <Home color="#6B7280" size={iconSizes.lg} />,
            label: 'Địa chỉ thường trú',
            value: profile?.permanentAddress || 'Chưa cập nhật',
          },
          {
            icon: <Clock color="#6B7280" size={iconSizes.lg} />,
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
          <View style={styles.cardContainer}>
            {/* Top Success Banner */}
            <View
              style={{
                alignItems: 'center',
                backgroundColor: `${theme.success}15`,
                borderColor: `${theme.success}40`,
                borderRadius: 14,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 12,
                padding: 12,
                marginBottom: 4,
              }}
            >
              <CheckCircle2 color={theme.success} size={24} />
              <View style={{ flex: 1 }}>
                <AppText style={{ color: theme.success, fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                  Xác minh thành công
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 11.5, marginTop: 1 }} variant="caption">
                  Tài khoản của bạn đã được xác minh danh tính thành công.
                </AppText>
              </View>
            </View>

            {/* Main Info Card */}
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
                    <ShieldCheck color="#2563EB" size={20} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                      Thông tin định danh eKYC
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                      Dữ liệu xác thực định danh cá nhân
                    </AppText>
                  </View>
                </View>
                <View
                  style={{
                    backgroundColor: `${theme.success}18`,
                    borderColor: theme.success,
                    borderRadius: 12,
                    borderWidth: 1,
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                  }}
                >
                  <AppText style={{ color: theme.success, fontSize: typography.fontSize.xs, fontWeight: '600' }} variant="caption">
                    Đã xác thực
                  </AppText>
                </View>
              </View>

              {/* Solid separator */}
              <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

              {/* Rows */}
              {approvedRows.map((row, index) => (
                <View key={index}>
                  <View
                    style={{
                      alignItems: 'center',
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      paddingVertical: 10,
                    }}
                  >
                    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                      {row.icon}
                      <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="body">
                        {row.label}
                      </AppText>
                    </View>
                    <AppText
                      style={{
                        color: row.value === 'Chưa cập nhật' ? '#9CA3AF' : theme.foreground,
                        fontSize: typography.fontSize.sm,
                        fontWeight: '600',
                        flex: 1,
                        textAlign: 'right',
                        marginLeft: 16,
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
                        borderBottomWidth: 1,
                        borderBottomColor: theme.border,
                        borderStyle: 'dashed',
                      }}
                    />
                  ) : null}
                </View>
              ))}
            </View>

            {/* CCCD Documents Photos Card */}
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
                marginTop: 4,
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
                    <IdCard color="#2563EB" size={20} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                      Hình ảnh giấy tờ xác minh (CCCD)
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                      Ảnh chụp mặt trước và mặt sau đã lưu
                    </AppText>
                  </View>
                </View>
              </View>

              {/* Solid separator */}
              <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

              {/* Photos Stack */}
              <View style={{ gap: 12 }}>
                {/* Front Image */}
                <View style={{ gap: 6 }}>
                  <AppText color="mutedForeground" style={{ fontSize: 12, fontWeight: '600' }} variant="caption">
                    Mặt trước CCCD
                  </AppText>
                  <View
                    style={{
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: theme.border,
                      overflow: 'hidden',
                      height: 180,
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

                {/* Back Image */}
                <View style={{ gap: 6 }}>
                  <AppText color="mutedForeground" style={{ fontSize: 12, fontWeight: '600' }} variant="caption">
                    Mặt sau CCCD
                  </AppText>
                  <View
                    style={{
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: theme.border,
                      overflow: 'hidden',
                      height: 180,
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

      case 'pending':
      case 'submitted':
      case 'under_review': {
        const pendingRows = [
          {
            icon: <Contact color="#6B7280" size={iconSizes.lg} />,
            label: 'Họ và tên',
            value: profile?.fullName || currentUser?.fullName || 'Chưa cập nhật',
          },
          {
            icon: <IdCard color="#6B7280" size={iconSizes.lg} />,
            label: 'Số CCCD',
            value: profile?.citizenId || 'Chưa cập nhật',
          },
          {
            icon: <Clock color="#6B7280" size={iconSizes.lg} />,
            label: 'Thời gian gửi',
            value: profile?.submittedAt
              ? new Date(profile.submittedAt).toLocaleString('vi-VN')
              : t('ekycDates.unknown'),
          },
        ];

        return (
          <View style={styles.cardContainer}>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: `${theme.warning}15`,
                borderColor: `${theme.warning}40`,
                borderRadius: 14,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 12,
                padding: 12,
                marginBottom: 4,
              }}
            >
              <Clock color={theme.warning} size={24} />
              <View style={{ flex: 1 }}>
                <AppText style={{ color: theme.warning, fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                  Hồ sơ đang chờ duyệt
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 11.5, marginTop: 1 }} variant="caption">
                  Hệ thống đang kiểm tra thông tin và đối chiếu khuôn mặt.
                </AppText>
              </View>
            </View>

            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingTop: 12,
                paddingBottom: 12,
                width: '100%',
                gap: 12,
              }}
            >
              <View
                style={{
                  alignItems: 'center',
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                }}
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                  <View
                    style={{
                      backgroundColor: '#FEF3C7',
                      borderRadius: 10,
                      marginRight: 12,
                      padding: 6,
                    }}
                  >
                    <ShieldCheck color="#D97706" size={20} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                      Thông tin đăng ký xác minh
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                      Hồ sơ đã gửi thành công
                    </AppText>
                  </View>
                </View>
                <View
                  style={{
                    backgroundColor: `${theme.warning}18`,
                    borderColor: theme.warning,
                    borderRadius: 12,
                    borderWidth: 1,
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                  }}
                >
                  <AppText style={{ color: theme.warning, fontSize: typography.fontSize.xs, fontWeight: '600' }} variant="caption">
                    Đang chờ duyệt
                  </AppText>
                </View>
              </View>

              <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

              {pendingRows.map((row, index) => (
                <View key={index}>
                  <View
                    style={{
                      alignItems: 'center',
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      paddingVertical: 8,
                    }}
                  >
                    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                      {row.icon}
                      <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="body">
                        {row.label}
                      </AppText>
                    </View>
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
                      {row.value}
                    </AppText>
                  </View>
                  {index < pendingRows.length - 1 ? (
                    <View
                      style={{
                        borderBottomWidth: 1,
                        borderBottomColor: theme.border,
                        borderStyle: 'dashed',
                      }}
                    />
                  ) : null}
                </View>
              ))}

              <AppButton onPress={handleStartVerification}>Kiểm tra chi tiết</AppButton>
            </View>
          </View>
        );
      }

      case 'rejected':
        return (
          <View style={styles.cardContainer}>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: `${theme.destructive}15`,
                borderColor: `${theme.destructive}40`,
                borderRadius: 14,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 12,
                padding: 12,
                marginBottom: 4,
              }}
            >
              <XCircle color={theme.destructive} size={24} />
              <View style={{ flex: 1 }}>
                <AppText style={{ color: theme.destructive, fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                  Xác minh danh tính thất bại
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 11.5, marginTop: 1 }} variant="caption">
                  {profile?.rejectionReason || 'Hình ảnh hoặc thông tin chưa hợp lệ. Vui lòng thử lại.'}
                </AppText>
              </View>
            </View>

            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingTop: 12,
                paddingBottom: 12,
                width: '100%',
                gap: 12,
              }}
            >
              <AppText color="mutedForeground" style={{ fontSize: 13, textAlign: 'center' }} variant="body">
                Vui lòng chuẩn bị giấy tờ CCCD rõ nét, không mờ nhòe hay lóa sáng để chụp lại.
              </AppText>
              <AppButton onPress={handleStartVerification}>Thực hiện xác minh lại</AppButton>
            </View>
          </View>
        );

      case 'expired':
        return (
          <View style={styles.cardContainer}>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: `${theme.warning}15`,
                borderColor: `${theme.warning}40`,
                borderRadius: 14,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 12,
                padding: 12,
                marginBottom: 4,
              }}
            >
              <ShieldAlert color={theme.warning} size={24} />
              <View style={{ flex: 1 }}>
                <AppText style={{ color: theme.warning, fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                  Dữ liệu xác minh hết hạn
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 11.5, marginTop: 1 }} variant="caption">
                  Vui lòng cập nhật hình ảnh CCCD và sinh trắc học mới.
                </AppText>
              </View>
            </View>

            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingTop: 12,
                paddingBottom: 12,
                width: '100%',
                gap: 12,
              }}
            >
              <AppButton onPress={handleStartVerification}>Bắt đầu xác minh lại</AppButton>
            </View>
          </View>
        );

      default:
        // 'not_started', 'in_progress', 'needs_update'
        return <EkycIntroductionScreen />;
    }
  };

  if (status === 'not_started' || status === 'in_progress' || status === 'needs_update') {
    return (
      <TabScreenTransition>
        {renderContent()}
      </TabScreenTransition>
    );
  }

  return (
    <TabScreenTransition style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => router.back()}
        subtitle="Quản lý thông tin định danh cá nhân và eKYC"
        title="Xác minh danh tính"
      />

      <ScrollView
        contentContainerStyle={{
          alignItems: 'center',
          paddingBottom: 24,
          paddingHorizontal: 12,
          paddingTop: 10,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          {renderContent()}
        </View>
      </ScrollView>
    </TabScreenTransition>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    gap: 10,
    width: '100%',
  },
});
