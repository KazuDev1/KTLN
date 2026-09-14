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
import { useI18n } from '@/i18n/i18n-provider';
import type { TranslationKey } from '@/i18n/types';

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

function verificationCopy(status: EkycStatus, t: Translate) {
  if (status === 'rejected') return { action: t('ui.auth.verifyAgain'), label: t('ui.auth.needsVerificationAgain'), tone: 'danger' as const };
  if (status === 'expired') return { action: t('ui.auth.verifyAgain'), label: t('ui.auth.verificationExpired'), tone: 'warning' as const };
  if (status === 'in_progress') return { action: t('ui.auth.continueVerification'), label: t('ui.auth.verificationIncomplete'), tone: 'primary' as const };
  return { action: t('ui.ekyc.verifyNow'), label: t('ui.auth.notVerifiedIdentity'), tone: 'primary' as const };
}

export function VerificationReminder({ onDismiss, profile }: { onDismiss: () => void; profile: EkycProfile }) {
  const router = useRouter();
  const { t } = useI18n();
  const copy = verificationCopy(profile.status, t);

  if (profile.status === 'approved') return null;

  return (
    <InfoCard style={styles.reminder}>
      <View style={styles.row}>
        <View style={styles.copy}>
          <View style={styles.titleRow}><ShieldCheck size={22} /><AppText variant="title">{t('ui.auth.identityVerification')}</AppText></View>
          <AppText color="mutedForeground" variant="body">{t('ui.ekyc.unlockDescription')}</AppText>
        </View>
        <Pressable accessibilityLabel={t('ui.auth.hideVerificationReminder')} hitSlop={10} onPress={onDismiss}><X size={20} /></Pressable>
      </View>
      <View style={styles.detail}><StatusBadge label={copy.label} tone={copy.tone} /><AppText color="mutedForeground" variant="caption">{t('ui.ekyc.estimatedTime')}</AppText></View>
      <AppButton onPress={() => router.push(getEkycRoute(profile))}>{copy.action}</AppButton>
    </InfoCard>
  );
}

export function VerificationRequiredModal({ onClose, profile, visible }: { onClose: () => void; profile: EkycProfile | null; visible: boolean }) {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
        <View style={[styles.modal, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
          <View style={[styles.modalIcon, { backgroundColor: theme.input }]}><ShieldCheck color={theme.primary} size={28} /></View>
          <AppText style={styles.center} variant="title">{t('ui.ekyc.requiredTitle')}</AppText>
          <AppText color="mutedForeground" style={styles.center} variant="body">{t('ui.ekyc.requiredDescription')}</AppText>
          <AppButton onPress={() => { onClose(); router.push(profile ? getEkycRoute(profile) : '/(app)/ekyc' as Href); }}>{t('ui.ekyc.verifyNow')}</AppButton>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.later}><AppText color="primary" variant="link">{t('ui.ekyc.later')}</AppText></Pressable>
        </View>
      </View>
    </Modal>
  );
}

export function FinancialAccessGate({ children, permission }: { children: ReactNode; permission: keyof FeaturePermissions }) {
  const router = useRouter();
  const { t } = useI18n();
  const currentUser = useAuthStore((state) => state.currentUser);
  const profile = useEkycStore((state) => state.profile);
  const permissions = currentUser?.permissions ?? getFeaturePermissions(profile?.status ?? currentUser?.ekycStatus ?? 'not_started');

  if (permissions[permission]) return <>{children}</>;

  return <AppScreen title={t('ui.auth.identityVerification')}><InfoCard style={styles.routeBlocked}><ShieldCheck size={32} /><AppText style={styles.center} variant="title">{t('ui.ekyc.requiredTitle')}</AppText><AppText color="mutedForeground" style={styles.center} variant="body">{t('ui.auth.financeAvailableAfterEkyc')}</AppText><AppButton onPress={() => router.push(profile ? getEkycRoute(profile) : '/(app)/ekyc' as Href)}>{t('ui.ekyc.verifyNow')}</AppButton></InfoCard></AppScreen>;
}

const styles = StyleSheet.create({
  reminder: { gap: spacing.md },
  row: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm },
  copy: { flex: 1, gap: spacing.xs },
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  detail: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  backdrop: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: spacing.lg },
  modal: { borderRadius: radii.lg, borderWidth: 1, gap: spacing.md, maxWidth: 420, padding: spacing.xl, width: '100%' },
  modalIcon: { alignItems: 'center', alignSelf: 'center', borderRadius: 28, height: 56, justifyContent: 'center', width: 56 },
  center: { textAlign: 'center' },
  later: { alignItems: 'center', minHeight: 36, justifyContent: 'center' },
  routeBlocked: { alignItems: 'center', margin: spacing.lg, maxWidth: 420, padding: spacing.xl, alignSelf: 'center' },
});
