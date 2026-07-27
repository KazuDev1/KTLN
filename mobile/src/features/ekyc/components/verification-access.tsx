import { Href, useRouter } from 'expo-router';
import { ShieldCheck, X } from 'lucide-react-native';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { ReactNode } from 'react';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, InfoCard, StatusBadge } from '@/components/finance/finance-ui';
import { EkycProfile, EkycStatus } from '@/features/ekyc/types/ekyc.types';
import { getEkycRoute } from '@/features/ekyc/utils/ekyc-route';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';
import { FeaturePermissions, getFeaturePermissions } from '@/features/auth/utils/access-policy';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';

function verificationCopy(status: EkycStatus) {
  if (status === 'rejected') return { action: 'Xác minh lại', label: 'Cần xác minh lại', tone: 'danger' as const };
  if (status === 'expired') return { action: 'Xác minh lại', label: 'Xác minh đã hết hạn', tone: 'warning' as const };
  if (status === 'pending' || status === 'submitted') return { action: 'Xem trạng thái', label: 'Hồ sơ đang chờ duyệt', tone: 'warning' as const };
  if (status === 'in_progress') return { action: 'Tiếp tục xác minh', label: 'Xác minh chưa hoàn tất', tone: 'primary' as const };
  return { action: 'Xác minh ngay', label: 'Chưa xác minh danh tính', tone: 'primary' as const };
}

export function VerificationReminder({ onDismiss, profile }: { onDismiss: () => void; profile: EkycProfile }) {
  const router = useRouter();
  const copy = verificationCopy(profile.status);

  if (profile.status === 'approved') return null;

  return (
    <InfoCard style={styles.reminder}>
      <View style={styles.row}>
        <View style={styles.copy}>
          <View style={styles.titleRow}><ShieldCheck size={22} /><AppText variant="title">Xác minh danh tính</AppText></View>
          <AppText color="mutedForeground" variant="body">Hoàn tất eKYC để mở khóa vay vốn, đầu tư, ví, nạp rút tiền và tài khoản ngân hàng.</AppText>
        </View>
        <Pressable accessibilityLabel="Ẩn lời nhắc xác minh" hitSlop={10} onPress={onDismiss}><X size={20} /></Pressable>
      </View>
      <View style={styles.detail}><StatusBadge label={copy.label} tone={copy.tone} /><AppText color="mutedForeground" variant="caption">Thời gian ước tính: 3-5 phút</AppText></View>
      <AppButton onPress={() => router.push(getEkycRoute(profile))}>{copy.action}</AppButton>
    </InfoCard>
  );
}

export function VerificationRequiredModal({ onClose, profile, visible }: { onClose: () => void; profile: EkycProfile | null; visible: boolean }) {
  const router = useRouter();
  const theme = useTheme();

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <View style={styles.backdrop}>
        <View style={[styles.modal, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
          <View style={[styles.modalIcon, { backgroundColor: theme.input }]}><ShieldCheck color={theme.primary} size={28} /></View>
          <AppText style={styles.center} variant="title">Cần xác minh danh tính</AppText>
          <AppText color="mutedForeground" style={styles.center} variant="body">Hoàn tất eKYC trước khi sử dụng tính năng tài chính này. Thời gian ước tính 3-5 phút.</AppText>
          <AppButton onPress={() => { onClose(); router.push(profile ? getEkycRoute(profile) : '/(ekyc)/introduction' as Href); }}>Xác minh ngay</AppButton>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.later}><AppText color="primary" variant="link">Để sau</AppText></Pressable>
        </View>
      </View>
    </Modal>
  );
}

export function FinancialAccessGate({ children, permission }: { children: ReactNode; permission: keyof FeaturePermissions }) {
  const router = useRouter();
  const currentUser = useAuthStore((state) => state.currentUser);
  const profile = useEkycStore((state) => state.profile);
  const permissions = currentUser?.permissions ?? getFeaturePermissions(profile?.status ?? currentUser?.ekycStatus ?? 'not_started');

  if (permissions[permission]) return <>{children}</>;

  return <AppScreen title="Xác minh danh tính"><InfoCard style={styles.routeBlocked}><ShieldCheck size={32} /><AppText style={styles.center} variant="title">Cần xác minh danh tính</AppText><AppText color="mutedForeground" style={styles.center} variant="body">Tính năng tài chính này sẽ khả dụng sau khi eKYC được phê duyệt.</AppText><AppButton onPress={() => router.push(profile ? getEkycRoute(profile) : '/(ekyc)/introduction' as Href)}>Xác minh ngay</AppButton></InfoCard></AppScreen>;
}

const styles = StyleSheet.create({
  reminder: { gap: spacing.md },
  row: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm },
  copy: { flex: 1, gap: spacing.xs },
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  detail: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  backdrop: { alignItems: 'center', backgroundColor: 'rgba(0, 0, 0, 0.56)', flex: 1, justifyContent: 'center', padding: spacing.lg },
  modal: { borderRadius: radii.lg, borderWidth: 1, gap: spacing.md, maxWidth: 420, padding: spacing.xl, width: '100%' },
  modalIcon: { alignItems: 'center', alignSelf: 'center', borderRadius: 28, height: 56, justifyContent: 'center', width: 56 },
  center: { textAlign: 'center' },
  later: { alignItems: 'center', minHeight: 36, justifyContent: 'center' },
  routeBlocked: { alignItems: 'center', margin: spacing.lg, maxWidth: 420, padding: spacing.xl, alignSelf: 'center' },
});
