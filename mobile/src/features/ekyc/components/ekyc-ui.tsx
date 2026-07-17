import { Check, ChevronLeft, FileImage, ScanFace, ShieldCheck, X } from 'lucide-react-native';
import { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { ScreenContainer } from '@/components/layouts/screen-container';
import { useTheme } from '@/hooks/use-theme';
import { EkycProfile, EkycStep, EKYC_STEPS } from '@/features/ekyc/types/ekyc.types';
import { maxFormWidth, radii, spacing } from '@/theme/tokens';

const stepLabels: Record<EkycStep, string> = {
  introduction: 'Giới thiệu',
  'document-front': 'Mặt trước',
  'document-back': 'Mặt sau',
  'ocr-processing': 'Trích xuất',
  review: 'Xác nhận',
  'selfie-capture': 'Khuôn mặt',
  consent: 'Đồng ý',
};

export function EkycProgressHeader({ step }: { step: EkycStep }) {
  const theme = useTheme();
  const current = EKYC_STEPS.indexOf(step) + 1;
  const progress = `${(current / EKYC_STEPS.length) * 100}%` as `${number}%`;

  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ max: EKYC_STEPS.length, min: 1, now: current }} style={styles.progressWrap}>
      <View style={styles.progressCopy}>
        <AppText color="mutedForeground" variant="caption">Bước {current}/{EKYC_STEPS.length}</AppText>
        <AppText variant="caption">{stepLabels[step]}</AppText>
      </View>
      <View style={[styles.progressTrack, { backgroundColor: theme.input }]}>
        <View style={[styles.progressFill, { backgroundColor: theme.primary, width: progress }]} />
      </View>
    </View>
  );
}

export function EkycStepLayout({ children, step, title, subtitle, onBack }: { children: ReactNode; step: EkycStep; title: string; subtitle?: string; onBack?: () => void }) {
  const theme = useTheme();
  return (
    <ScreenContainer>
      <View style={[styles.page, { backgroundColor: theme.background }]}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.page}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <EkycProgressHeader step={step} />
          <View style={styles.heading}>
            {onBack ? <AnimatedPressable accessibilityLabel="Quay lại" accessibilityRole="button" onPress={onBack} scaleTo={0.92} style={[styles.back, { backgroundColor: theme.input, borderColor: theme.border }]}><ChevronLeft color={theme.foreground} size={20} /></AnimatedPressable> : null}
            <View style={styles.grow}><AppText variant="title">{title}</AppText>{subtitle ? <AppText color="mutedForeground" variant="body">{subtitle}</AppText> : null}</View>
          </View>
          {children}
        </View>
        </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </ScreenContainer>
  );
}

export function SecureDataNotice() {
  const theme = useTheme();
  return <View style={[styles.notice, { backgroundColor: theme.input, borderColor: theme.border }]}><ShieldCheck color={theme.success} size={18} /><AppText color="mutedForeground" style={styles.grow} variant="caption">Thông tin được dùng để xác minh danh tính và phòng chống gian lận. Trong bản thử nghiệm, dữ liệu giấy tờ chỉ là mô phỏng cục bộ.</AppText></View>;
}

export function DocumentCaptureFrame({ side, uri, onCapture, loading, onRetake }: { side: 'front' | 'back'; uri: string | null; onCapture: () => void; loading?: boolean; onRetake?: () => void }) {
  const theme = useTheme();
  const label = side === 'front' ? 'mặt trước' : 'mặt sau';
  return <View style={styles.captureWrap}>
    <View style={[styles.frame, { backgroundColor: theme.input, borderColor: uri ? theme.success : theme.border }]}>
      {uri ? <FileImage color={theme.success} size={42} /> : <FileImage color={theme.primary} size={42} />}
      <AppText style={styles.center} variant="bodyStrong">{uri ? `Đã có ảnh ${label}` : `Đặt ${label} giấy tờ trong khung`}</AppText>
      <AppText color="mutedForeground" style={styles.center} variant="caption">Chụp đủ bốn góc, tránh lóa sáng và không che thông tin.</AppText>
    </View>
    <AppButton loading={loading} onPress={onCapture}>{uri ? 'Chụp lại ảnh mô phỏng' : 'Tạo ảnh mô phỏng'}</AppButton>
    {uri && onRetake ? <Pressable accessibilityRole="button" onPress={onRetake}><AppText color="primary" style={styles.center} variant="link">Chụp lại</AppText></Pressable> : null}
  </View>;
}

export function DocumentPreview({ label, uri }: { label: string; uri: string | null }) {
  const theme = useTheme();
  return <View style={[styles.preview, { backgroundColor: theme.input, borderColor: uri ? theme.success : theme.border }]}>{uri ? <Check color={theme.success} size={18} /> : <X color={theme.destructive} size={18} />}<View style={styles.grow}><AppText variant="bodyStrong">{label}</AppText><AppText color="mutedForeground" variant="caption">{uri ? 'Đã sẵn sàng để gửi' : 'Chưa hoàn thành'}</AppText></View></View>;
}

export function QualityCheckItem({ label, passed }: { label: string; passed: boolean }) {
  const theme = useTheme();
  return <View style={styles.qualityItem}>{passed ? <Check color={theme.success} size={18} /> : <X color={theme.destructive} size={18} />}<AppText style={styles.grow} variant="body">{label}</AppText></View>;
}

export function SelfieGuide({ instruction, completed }: { instruction: string; completed: boolean }) {
  const theme = useTheme();
  return <View style={[styles.selfie, { backgroundColor: theme.input, borderColor: completed ? theme.success : theme.primary }]}><View style={[styles.faceOval, { borderColor: theme.primary }]}><ScanFace color={completed ? theme.success : theme.primary} size={46} /></View><AppText style={styles.center} variant="bodyStrong">{instruction}</AppText><AppText color="mutedForeground" style={styles.center} variant="caption">Đây là mô phỏng giao diện liveness, không dùng camera thật.</AppText></View>;
}

export function ConsentCheckbox({ checked, label, onPress }: { checked: boolean; label: string; onPress: () => void }) {
  const theme = useTheme();
  return <AnimatedPressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onPress} style={styles.consentRow}><View style={[styles.checkbox, { backgroundColor: checked ? theme.primary : theme.input, borderColor: checked ? theme.primary : theme.border }]}>{checked ? <Check color={theme.primaryForeground} size={14} /> : null}</View><AppText color="mutedForeground" style={styles.grow} variant="caption">{label}</AppText></AnimatedPressable>;
}

export function VerificationStatusCard({ title, message, tone }: { title: string; message: string; tone: 'success' | 'warning' | 'danger' }) {
  const theme = useTheme();
  const color = tone === 'success' ? theme.success : tone === 'warning' ? theme.warning : theme.destructive;
  return <View accessibilityLiveRegion="polite" style={[styles.status, { backgroundColor: theme.input, borderColor: color }]}><ShieldCheck color={color} size={28} /><View style={styles.grow}><AppText variant="bodyStrong">{title}</AppText><AppText color="mutedForeground" variant="caption">{message}</AppText></View></View>;
}

export function RejectionReasonCard({ reason }: { reason: string }) {
  const theme = useTheme();
  return <View style={[styles.rejection, { backgroundColor: theme.input, borderColor: theme.destructive }]}><X color={theme.destructive} size={20} /><View style={styles.grow}><AppText color="destructive" variant="bodyStrong">Cần bổ sung</AppText><AppText color="mutedForeground" variant="caption">{reason}</AppText></View></View>;
}

export function StepNavigationButtons({ onBack, onContinue, continueLabel = 'Tiếp tục', disabled, loading }: { onBack?: () => void; onContinue: () => void; continueLabel?: string; disabled?: boolean; loading?: boolean }) {
  return <View style={styles.actions}>{onBack ? <Pressable accessibilityRole="button" onPress={onBack}><AppText color="primary" style={styles.center} variant="link">Quay lại</AppText></Pressable> : null}<AppButton disabled={disabled} loading={loading} onPress={onContinue}>{continueLabel}</AppButton></View>;
}

export function EkycProfileSummary({ profile }: { profile: EkycProfile }) {
  return <View style={styles.summary}><DocumentPreview label="Mặt trước giấy tờ" uri={profile.frontDocumentUri} /><DocumentPreview label="Mặt sau giấy tờ" uri={profile.backDocumentUri} /><DocumentPreview label="Ảnh khuôn mặt" uri={profile.selfieUri} /></View>;
}

const styles = StyleSheet.create({
  page: { flex: 1 }, scroll: { flexGrow: 1 }, content: { alignSelf: 'center', flexGrow: 1, gap: spacing.lg, maxWidth: maxFormWidth, padding: spacing.lg, paddingBottom: spacing.xxxl, width: '100%' }, progressWrap: { gap: spacing.xs }, progressCopy: { flexDirection: 'row', justifyContent: 'space-between' }, progressTrack: { borderRadius: 8, height: 6, overflow: 'hidden' }, progressFill: { borderRadius: 8, height: '100%' }, heading: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm }, back: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, height: 40, justifyContent: 'center', width: 40 }, grow: { flex: 1, gap: spacing.xxs }, notice: { alignItems: 'flex-start', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, padding: spacing.md }, captureWrap: { gap: spacing.md }, frame: { alignItems: 'center', borderRadius: radii.lg, borderStyle: 'dashed', borderWidth: 2, gap: spacing.sm, minHeight: 250, justifyContent: 'center', padding: spacing.xl }, center: { textAlign: 'center' }, preview: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, minHeight: 58, padding: spacing.sm }, qualityItem: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, minHeight: 32 }, selfie: { alignItems: 'center', borderRadius: radii.lg, borderWidth: 1, gap: spacing.md, minHeight: 280, justifyContent: 'center', padding: spacing.xl }, faceOval: { alignItems: 'center', borderRadius: 100, borderWidth: 2, height: 170, justifyContent: 'center', width: 120 }, consentRow: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm, minHeight: 44 }, checkbox: { alignItems: 'center', borderRadius: radii.sm, borderWidth: 1, height: 22, justifyContent: 'center', width: 22 }, status: { alignItems: 'flex-start', borderRadius: radii.lg, borderWidth: 1, flexDirection: 'row', gap: spacing.md, padding: spacing.lg }, rejection: { alignItems: 'flex-start', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, padding: spacing.md }, actions: { gap: spacing.md }, summary: { gap: spacing.sm },
});
