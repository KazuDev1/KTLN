import { useRouter } from 'expo-router';
import { ShieldCheck, CheckCircle2, CircleAlert, Fingerprint } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { AppScreen, InfoCard } from '@/components/finance/finance-ui';
import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { VerificationStatusCard, RejectionReasonCard } from '@/features/ekyc/components/ekyc-ui';
import { EkycIntroductionScreen } from '@/features/ekyc/components/ekyc-flow-screens';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { getEkycRoute } from '@/features/ekyc/utils/ekyc-route';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';
import { maskCitizenId } from '@/features/ekyc/types/ekyc.types';

export default function EkycTabRoute() {
  const router = useRouter();
  const theme = useTheme();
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
      router.push(profile ? getEkycRoute(profile) : '/(ekyc)/introduction');
    }
  };

  const renderContent = () => {
    switch (status) {
      case 'approved':
        return (
          <View style={styles.container}>
            <VerificationStatusCard
              title="Xác minh thành công"
              message="Tài khoản của bạn đã được xác minh danh tính thành công."
              tone="success"
            />
            <InfoCard style={styles.card}>
              <View style={styles.iconWrapSuccess}>
                <CheckCircle2 color={theme.success} size={48} />
              </View>
              <View style={[styles.detailRow, { borderBottomColor: theme.divider }]}>
                <AppText color="mutedForeground" variant="caption">Họ và tên</AppText>
                <AppText variant="bodyStrong">{profile?.fullName || currentUser?.fullName || 'N/A'}</AppText>
              </View>
              {profile?.citizenId ? (
                <View style={[styles.detailRow, { borderBottomColor: theme.divider }]}>
                  <AppText color="mutedForeground" variant="caption">Số CCCD</AppText>
                  <AppText variant="bodyStrong">{maskCitizenId(profile.citizenId)}</AppText>
                </View>
              ) : null}
              {profile?.reviewedAt ? (
                <View style={[styles.detailRow, { borderBottomColor: theme.divider }]}>
                  <AppText color="mutedForeground" variant="caption">Ngày duyệt</AppText>
                  <AppText variant="bodyStrong">{new Date(profile.reviewedAt).toLocaleDateString('vi-VN')}</AppText>
                </View>
              ) : null}
            </InfoCard>
          </View>
        );

      case 'pending':
      case 'submitted':
      case 'under_review':
        return (
          <View style={styles.container}>
            <VerificationStatusCard
              title="Đang chờ duyệt"
              message="Hồ sơ xác minh của bạn đang được xem xét."
              tone="warning"
            />
            <InfoCard style={styles.card}>
              <View style={styles.iconWrapPending}>
                <CircleAlert color={theme.warning} size={48} />
              </View>
              <AppText style={styles.center} variant="bodyStrong">Hồ sơ đã được gửi thành công</AppText>
              <AppText color="mutedForeground" style={styles.center} variant="body">
                Hệ thống đang đối chiếu hình ảnh khuôn mặt và thông tin CCCD. Kết quả thường có trong vài phút.
              </AppText>
              <AppButton onPress={handleStartVerification}>Kiểm tra chi tiết</AppButton>
            </InfoCard>
          </View>
        );

      case 'rejected':
        return (
          <View style={styles.container}>
            <VerificationStatusCard
              title="Xác minh thất bại"
              message="Yêu cầu xác minh bị từ chối."
              tone="danger"
            />
            {profile?.rejectionReason ? (
              <RejectionReasonCard reason={profile.rejectionReason} />
            ) : null}
            <InfoCard style={styles.card}>
              <AppText color="mutedForeground" style={styles.center} variant="body">
                Vui lòng chuẩn bị giấy tờ CCCD rõ nét, không bị lóa sáng và chụp lại hình ảnh chân dung trùng khớp.
              </AppText>
              <AppButton onPress={handleStartVerification}>Xác minh lại</AppButton>
            </InfoCard>
          </View>
        );

      case 'expired':
        return (
          <View style={styles.container}>
            <VerificationStatusCard
              title="Xác minh hết hạn"
              message="Dữ liệu xác minh trước đó của bạn đã hết hiệu lực."
              tone="warning"
            />
            <InfoCard style={styles.card}>
              <AppText color="mutedForeground" style={styles.center} variant="body">
                Vui lòng cập nhật hình ảnh chân dung và giấy tờ CCCD mới nhất để tiếp tục sử dụng dịch vụ.
              </AppText>
              <AppButton onPress={handleStartVerification}>Bắt đầu xác minh lại</AppButton>
            </InfoCard>
          </View>
        );

      default:
        // 'not_started', 'in_progress', 'needs_update'
        return <EkycIntroductionScreen />;
    }
  };

  if (status === 'not_started' || status === 'in_progress' || status === 'needs_update') {
    return renderContent();
  }

  return (
    <AppScreen title="Xác minh danh tính" subtitle="Quản lý thông tin định danh cá nhân">
      {renderContent()}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
    width: '100%',
    alignSelf: 'center',
  },
  card: {
    padding: spacing.xl,
    gap: spacing.lg,
    alignItems: 'center',
  },
  center: {
    textAlign: 'center',
  },
  iconWrapSuccess: {
    padding: spacing.md,
    borderRadius: radii.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapPending: {
    padding: spacing.md,
    borderRadius: radii.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapStart: {
    padding: spacing.md,
    borderRadius: radii.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  benefits: {
    alignSelf: 'stretch',
    backgroundColor: 'transparent',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  detailRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingBottom: spacing.sm,
  },
});
