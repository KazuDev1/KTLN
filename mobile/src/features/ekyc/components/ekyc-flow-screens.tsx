import { CheckCircle2, ShieldCheck } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';

import { InfoCard } from '@/components/finance/finance-ui';
import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { LoadingIndicator } from '@/components/ui/loading-indicator';
import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { ekycService } from '@/features/ekyc/api/ekyc.api';
import { ConsentCheckbox, DocumentCaptureFrame, EkycProfileSummary, EkycStepLayout, QualityCheckItem, RejectionReasonCard, SecureDataNotice, SelfieGuide, StepNavigationButtons, VerificationStatusCard } from '@/features/ekyc/components/ekyc-ui';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { EkycProfile, EkycStatus, EkycStep, isEkycComplete, maskCitizenId } from '@/features/ekyc/types/ekyc.types';
import { getEkycRoute, getStepRoute } from '@/features/ekyc/utils/ekyc-route';
import { spacing } from '@/theme/tokens';

function useEkycContext() {
  const profile = useEkycStore((state) => state.profile);
  const setProfile = useEkycStore((state) => state.setProfile);
  const currentUser = useAuthStore((state) => state.currentUser);
  const setCurrentUser = useAuthStore((state) => state.setCurrentUser);
  const router = useRouter();

  async function save(next: EkycProfile, step?: EkycStep) {
    const saved = await ekycService.saveEkycDraft(next, step);
    setProfile(saved);
    return saved;
  }

  async function syncAuthStatus(status: EkycStatus) {
    const session = await authService.updateEkycStatus(status);
    setCurrentUser(session.user);
  }

  return { currentUser, profile, router, save, setProfile, syncAuthStatus };
}

function EkycLoading() {
  return <View style={styles.loading}><LoadingIndicator label="Đang tải hồ sơ xác minh" /></View>;
}

function EkycRouteShell({ children }: { children: (profile: EkycProfile) => React.ReactNode }) {
  const profile = useEkycStore((state) => state.profile);
  if (!profile) return <EkycLoading />;
  return <>{children(profile)}</>;
}

export function EkycIndexScreen() {
  const router = useRouter();
  const profile = useEkycStore((state) => state.profile);
  useEffect(() => { router.replace(getEkycRoute(profile)); }, [profile, router]);
  return <EkycLoading />;
}

export function EkycIntroductionScreen() {
  const { router, save } = useEkycContext();
  return <EkycRouteShell>{(profile) => <EkycStepLayout step="introduction" title="Xác minh danh tính" subtitle="Bạn chỉ cần chụp CCCD, hệ thống sẽ trích xuất thông tin tự động."><InfoCard><ShieldCheck size={34} /><AppText variant="body">Để bảo vệ hoạt động vay và đầu tư, hãy xác minh bằng CCCD. Hệ thống sẽ đọc thông tin trên giấy tờ, sau đó bạn chỉ cần kiểm tra lại.</AppText><View style={styles.list}><AppText variant="bodyStrong">• Chụp rõ mặt trước và mặt sau CCCD</AppText><AppText variant="bodyStrong">• Xác nhận dữ liệu đã trích xuất</AppText><AppText variant="bodyStrong">• Xác thực khuôn mặt trong khoảng 3-5 phút</AppText></View></InfoCard><SecureDataNotice /><StepNavigationButtons continueLabel="Chụp mặt trước CCCD" onContinue={async () => { await save({ ...profile, status: 'in_progress' }, 'document-front'); router.replace(getStepRoute('document-front')); }} /></EkycStepLayout>}</EkycRouteShell>;
}

export function EkycDocumentFrontScreen() { return <DocumentCaptureScreen side="front" step="document-front" nextStep="document-back" title="Mặt trước CCCD" />; }
export function EkycDocumentBackScreen() { return <DocumentCaptureScreen side="back" step="document-back" nextStep="ocr-processing" title="Mặt sau CCCD" />; }

function DocumentCaptureScreen({ side, step, nextStep, title }: { side: 'front' | 'back'; step: EkycStep; nextStep: EkycStep; title: string }) {
  const { router, save, setProfile } = useEkycContext();
  const [loading, setLoading] = useState(false);
  const [qualityReady, setQualityReady] = useState(false);
  const [error, setError] = useState<string | undefined>();
  return <EkycRouteShell>{(profile) => {
    const uri = side === 'front' ? profile.frontDocumentUri : profile.backDocumentUri;
    const previous = side === 'front' ? 'introduction' : 'document-front';
    const capture = async () => {
      setLoading(true);
      setError(undefined);
      try {
        const captured = side === 'front' ? await ekycService.uploadDocumentFront(profile) : await ekycService.uploadDocumentBack(profile);
        setProfile(captured);
        await ekycService.runDocumentQualityCheck();
        setQualityReady(true);
      } catch {
        setError('Không thể xử lý ảnh giấy tờ. Vui lòng thử lại.');
      } finally {
        setLoading(false);
      }
    };
    return <EkycStepLayout step={step} title={title} subtitle="Đặt giấy tờ nằm gọn trong khung, đủ bốn góc và không bị lóa." onBack={() => router.replace(getStepRoute(previous))}><InfoCard><DocumentCaptureFrame loading={loading} onCapture={capture} onRetake={capture} side={side} uri={uri} /><AppText color="mutedForeground" style={styles.center} variant="caption">Camera chưa được tích hợp trong bản này. Nút chụp tạo ảnh mô phỏng an toàn để kiểm thử luồng.</AppText><ErrorMessage message={error} /></InfoCard>{qualityReady ? <InfoCard><AppText variant="bodyStrong">Kiểm tra chất lượng hoàn tất</AppText><QualityCheckItem label="Đã phát hiện CCCD" passed /><QualityCheckItem label="Hiển thị đủ bốn góc" passed /><QualityCheckItem label="Ảnh rõ, không lóa" passed /><QualityCheckItem label="Văn bản có thể đọc" passed /></InfoCard> : <SecureDataNotice />}<StepNavigationButtons disabled={!uri || !qualityReady} onBack={() => router.replace(getStepRoute(previous))} onContinue={async () => { await save(profile, nextStep); router.replace(getStepRoute(nextStep)); }} continueLabel={side === 'back' ? 'Trích xuất thông tin' : 'Tiếp tục'} /></EkycStepLayout>;
  }}</EkycRouteShell>;
}

export function EkycOcrProcessingScreen() {
  const { profile, router, setProfile } = useEkycContext();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const extract = useCallback(async (current: EkycProfile) => {
    try {
      const extracted = await ekycService.extractDocumentData(current);
      setProfile(extracted);
      router.replace(getStepRoute('review'));
    } catch {
      setError('Không thể trích xuất thông tin từ CCCD. Vui lòng chụp lại ảnh rõ hơn.');
    }
  }, [router, setProfile]);

  useEffect(() => {
    if (!profile || started.current) return;
    started.current = true;
    const timer = setTimeout(() => { void extract(profile); }, 0);
    return () => clearTimeout(timer);
  }, [extract, profile]);

  async function retryExtraction() {
    if (!profile) return;
    setError(null);
    try {
      const extracted = await ekycService.extractDocumentData(profile);
      setProfile(extracted);
      router.replace(getStepRoute('review'));
    } catch {
      setError('Không thể trích xuất thông tin từ CCCD. Vui lòng chụp lại ảnh rõ hơn.');
    }
  }

  if (!profile) return <EkycLoading />;
  return <EkycStepLayout step="ocr-processing" title="Đang trích xuất thông tin" subtitle="Hệ thống đang đọc dữ liệu từ hai mặt CCCD."><InfoCard><ActivityIndicator /><AppText variant="bodyStrong">Đang nhận diện CCCD</AppText><AppText color="mutedForeground" variant="caption">Kiểm tra hình ảnh, trích xuất thông tin và đối chiếu định dạng.</AppText><ErrorMessage message={error ?? undefined} />{error ? <AppButton onPress={retryExtraction}>Thử lại</AppButton> : null}</InfoCard></EkycStepLayout>;
}

export function EkycReviewScreen() {
  const { router, save } = useEkycContext();
  return <EkycRouteShell>{(profile) => <OcrReviewForm key={`${profile.id}-${profile.ocrCompleted}`} profile={profile} onBack={() => router.replace(getStepRoute('document-back'))} onContinue={async (next) => { await save(next, 'selfie-capture'); router.replace(getStepRoute('selfie-capture')); }} />}</EkycRouteShell>;
}

function OcrReviewForm({ profile, onBack, onContinue }: { profile: EkycProfile; onBack: () => void; onContinue: (profile: EkycProfile) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [sameAsIdAddress, setSameAsIdAddress] = useState(profile.currentAddress === profile.permanentAddress);
  const [values, setValues] = useState(() => ({ fullName: profile.fullName, dateOfBirth: profile.dateOfBirth, gender: profile.gender, nationality: profile.nationality, citizenId: profile.citizenId, citizenIdIssuedDate: profile.citizenIdIssuedDate, citizenIdIssuedPlace: profile.citizenIdIssuedPlace, permanentAddress: profile.permanentAddress, currentAddress: profile.currentAddress }));
  const [saving, setSaving] = useState(false);
  const update = (key: keyof typeof values, value: string) => setValues((current) => ({ ...current, [key]: value }));
  const canContinue = Boolean(values.fullName.trim() && values.citizenId.length === 12 && values.permanentAddress.trim() && (sameAsIdAddress || values.currentAddress.trim()));
  const field = (label: string, key: keyof typeof values, props?: { multiline?: boolean; keyboardType?: 'number-pad' }) => editing ? <AppInput key={key} keyboardType={props?.keyboardType} label={label} multiline={props?.multiline} onChangeText={(value) => update(key, value)} value={values[key]} /> : <View key={key} style={styles.readRow}><AppText color="mutedForeground" style={styles.readLabel} variant="caption">{label}</AppText><AppText style={styles.readValue} variant="bodyStrong">{key === 'citizenId' ? maskCitizenId(values[key]) : values[key]}</AppText></View>;
  return <EkycStepLayout step="review" title="Xác nhận thông tin" subtitle="Thông tin dưới đây được trích xuất tự động từ CCCD." onBack={onBack}><VerificationStatusCard message="Hãy kiểm tra kỹ. Chỉ chọn chỉnh sửa nếu dữ liệu OCR chưa chính xác." title="Đã trích xuất thông tin CCCD" tone="success" /><InfoCard><View style={styles.fields}>{field('Họ và tên', 'fullName')}{field('Ngày sinh', 'dateOfBirth')}{field('Giới tính', 'gender')}{field('Quốc tịch', 'nationality')}{field('Số CCCD', 'citizenId', { keyboardType: 'number-pad' })}{field('Ngày cấp', 'citizenIdIssuedDate')}{field('Nơi cấp', 'citizenIdIssuedPlace')}{field('Địa chỉ thường trú trên CCCD', 'permanentAddress', { multiline: true })}</View><Pressable accessibilityRole="button" onPress={() => setEditing((value) => !value)}><AppText color="primary" variant="link">{editing ? 'Hoàn tất chỉnh sửa' : 'Thông tin OCR chưa đúng? Chỉnh sửa'}</AppText></Pressable></InfoCard><InfoCard><AppText variant="bodyStrong">Địa chỉ hiện tại</AppText><AppText color="mutedForeground" variant="caption">Chỉ cần nhập khi địa chỉ hiện tại khác địa chỉ trên CCCD.</AppText><Pressable accessibilityRole="checkbox" accessibilityState={{ checked: sameAsIdAddress }} onPress={() => setSameAsIdAddress((value) => !value)}><AppText color="primary" variant="link">{sameAsIdAddress ? '✓ ' : '○ '}Giống địa chỉ thường trú trên CCCD</AppText></Pressable>{!sameAsIdAddress ? <AppInput label="Địa chỉ hiện tại" multiline onChangeText={(value) => update('currentAddress', value)} value={values.currentAddress} /> : null}<AppInput editable={false} label="Số điện thoại đã xác thực" value={profile.phone} /></InfoCard><EkycProfileSummary profile={{ ...profile, ...values, currentAddress: sameAsIdAddress ? values.permanentAddress : values.currentAddress }} /><StepNavigationButtons disabled={!canContinue} loading={saving} onBack={onBack} onContinue={async () => { setSaving(true); try { await onContinue({ ...profile, ...values, currentAddress: sameAsIdAddress ? values.permanentAddress : values.currentAddress, ocrCompleted: true }); } finally { setSaving(false); } }} continueLabel="Xác nhận và tiếp tục" /></EkycStepLayout>;
}

export function EkycSelfieCaptureScreen() {
  const { router, save, setProfile } = useEkycContext();
  const [stage, setStage] = useState(0);
  const [running, setRunning] = useState(false);
  const instructions = ['Đưa khuôn mặt vào giữa khung', 'Nhìn thẳng vào màn hình', 'Xoay đầu nhẹ sang trái', 'Xoay đầu nhẹ sang phải', 'Chớp mắt một lần', 'Xác minh hoàn tất'];
  async function start(profile: EkycProfile) { setRunning(true); try { for (let index = 0; index < instructions.length - 1; index += 1) { setStage(index); await new Promise<void>((resolve) => setTimeout(resolve, 450)); } const selfie = await ekycService.submitSelfie(profile); await ekycService.runLivenessCheck(); setProfile({ ...selfie, livenessCompleted: true }); setStage(instructions.length - 1); } finally { setRunning(false); } }
  return <EkycRouteShell>{(profile) => <EkycStepLayout step="selfie-capture" title="Xác thực khuôn mặt" subtitle={__DEV__ ? 'Chế độ phát triển mô phỏng liveness, không dùng camera thật.' : 'Làm theo hướng dẫn trên màn hình.'} onBack={() => router.replace(getStepRoute('review'))}><InfoCard><SelfieGuide completed={profile.livenessCompleted} instruction={instructions[stage]} />{!profile.livenessCompleted ? <AppButton loading={running} onPress={() => start(profile)}>{running ? 'Đang kiểm tra...' : 'Bắt đầu mô phỏng'}</AppButton> : <VerificationStatusCard message="Ảnh khuôn mặt và kiểm tra sống động đã hoàn tất." title="Đã xác thực khuôn mặt" tone="success" />}</InfoCard><StepNavigationButtons disabled={!profile.livenessCompleted} onBack={() => router.replace(getStepRoute('review'))} onContinue={async () => { await save(profile, 'consent'); router.replace(getStepRoute('consent')); }} /></EkycStepLayout>}</EkycRouteShell>;
}

export function EkycConsentScreen() {
  const { router, save } = useEkycContext();
  return <EkycRouteShell>{(profile) => { const accepted = profile.termsAccepted && profile.dataProcessingAccepted && profile.truthfulDeclarationAccepted; const update = (key: 'termsAccepted' | 'dataProcessingAccepted' | 'truthfulDeclarationAccepted') => save({ ...profile, [key]: !profile[key] }, 'consent'); return <EkycStepLayout step="consent" title="Đồng ý xác minh" subtitle="Xác nhận trước khi gửi hồ sơ." onBack={() => router.replace(getStepRoute('selfie-capture'))}><InfoCard><AppText color="mutedForeground" variant="caption">Thông tin của bạn được sử dụng để xác minh danh tính, phòng chống gian lận và đáp ứng yêu cầu tuân thủ của nền tảng.</AppText><ConsentCheckbox checked={profile.termsAccepted} label="Tôi đồng ý thực hiện xác minh danh tính." onPress={() => update('termsAccepted')} /><ConsentCheckbox checked={profile.dataProcessingAccepted} label="Tôi đồng ý để P2P Lending xử lý dữ liệu cá nhân cho mục đích xác minh." onPress={() => update('dataProcessingAccepted')} /><ConsentCheckbox checked={profile.truthfulDeclarationAccepted} label="Tôi xác nhận thông tin đã cung cấp là trung thực và chính xác." onPress={() => update('truthfulDeclarationAccepted')} /></InfoCard><SecureDataNotice /><StepNavigationButtons disabled={!accepted || !isEkycComplete(profile)} onBack={() => router.replace(getStepRoute('selfie-capture'))} onContinue={() => router.replace('/(ekyc)/submitting')} continueLabel="Gửi hồ sơ xác minh" /></EkycStepLayout>; }}</EkycRouteShell>;
}

export function EkycSubmittingScreen() {
  const { profile, router, setProfile } = useEkycContext();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const submit = useCallback(async (current: EkycProfile) => { try { const submitted = await ekycService.submitEkyc(current); setProfile(submitted); router.replace('/(ekyc)/pending'); } catch { setError('Không thể gửi hồ sơ lúc này. Vui lòng thử lại.'); } }, [router, setProfile]);
  useEffect(() => { if (!profile || started.current) return; started.current = true; const timer = setTimeout(() => { void submit(profile); }, 0); return () => clearTimeout(timer); }, [profile, submit]);
  if (!profile) return <EkycLoading />;
  async function retrySubmit() { const current = profile; if (!current) return; setError(null); try { const submitted = await ekycService.submitEkyc(current); setProfile(submitted); router.replace('/(ekyc)/pending'); } catch { setError('Không thể gửi hồ sơ lúc này. Vui lòng thử lại.'); } }
  return <EkycStepLayout step="consent" title="Đang gửi hồ sơ xác minh" subtitle="Vui lòng không đóng ứng dụng."><InfoCard><ActivityIndicator /><AppText variant="bodyStrong">Đang xử lý hồ sơ</AppText><AppText color="mutedForeground" variant="caption">Tải giấy tờ</AppText><AppText color="mutedForeground" variant="caption">Kiểm tra dữ liệu</AppText><AppText color="mutedForeground" variant="caption">Gửi hồ sơ</AppText><ErrorMessage message={error ?? undefined} />{error ? <AppButton onPress={retrySubmit}>Thử gửi lại</AppButton> : null}</InfoCard></EkycStepLayout>;
}

export function EkycPendingScreen() {
  const { profile, router, setProfile, syncAuthStatus } = useEkycContext();
  const [refreshing, setRefreshing] = useState(false);
  if (!profile) return <EkycLoading />;
  const simulate = async (status: Extract<EkycStatus, 'approved' | 'rejected' | 'pending'>) => { const next = await ekycService.setDevelopmentStatus(profile, status); setProfile(next); await syncAuthStatus(next.status); router.replace(getEkycRoute(next)); };
  return <EkycStepLayout step="consent" title="Hồ sơ đang được xem xét" subtitle="Bạn sẽ nhận được thông báo khi có kết quả."><VerificationStatusCard message="Hồ sơ của bạn đã được gửi. Thời gian xem xét dự kiến trong vòng 24 giờ." title="Đang chờ duyệt" tone="warning" /><InfoCard><AppText variant="bodyStrong">Mã hồ sơ: {profile.id.toUpperCase()}</AppText><AppText color="mutedForeground" variant="caption">Gửi lúc: {profile.submittedAt ? new Date(profile.submittedAt).toLocaleString('vi-VN') : 'Đang cập nhật'}</AppText><AppText color="mutedForeground" variant="caption">Trong thời gian chờ, các tính năng vay, đầu tư và ví sẽ bị khóa.</AppText></InfoCard><AppButton loading={refreshing} onPress={async () => { setRefreshing(true); try { const refreshed = await ekycService.refreshEkycStatus(profile); setProfile(refreshed); router.replace(getEkycRoute(refreshed)); } finally { setRefreshing(false); } }}>Làm mới trạng thái</AppButton><Pressable accessibilityRole="link" onPress={() => Linking.openURL('tel:19000000')}><AppText color="primary" style={styles.center} variant="link">Liên hệ hỗ trợ: 1900 0000</AppText></Pressable>{__DEV__ ? <InfoCard><AppText variant="caption">Điều khiển mô phỏng phát triển</AppText><View style={styles.simulation}><Pressable onPress={() => simulate('approved')}><AppText color="success" variant="link">Duyệt</AppText></Pressable><Pressable onPress={() => simulate('rejected')}><AppText color="destructive" variant="link">Từ chối</AppText></Pressable><Pressable onPress={() => simulate('pending')}><AppText color="primary" variant="link">Chờ duyệt</AppText></Pressable></View></InfoCard> : null}</EkycStepLayout>;
}

export function EkycApprovedScreen() { const { profile, router, syncAuthStatus } = useEkycContext(); if (!profile) return <EkycLoading />; return <EkycStepLayout step="consent" title="Xác minh hoàn tất"><VerificationStatusCard message="Bạn đã có thể sử dụng các tính năng dành cho người vay và nhà đầu tư." title="Xác minh danh tính thành công" tone="success" /><InfoCard><CheckCircle2 size={42} /><AppText variant="bodyStrong">{profile.fullName}</AppText><AppText color="mutedForeground" variant="caption">Được duyệt lúc: {profile.reviewedAt ? new Date(profile.reviewedAt).toLocaleString('vi-VN') : 'Vừa xong'}</AppText></InfoCard><AppButton onPress={async () => { await syncAuthStatus('approved'); router.replace('/home'); }}>Tiếp tục đến trang chủ</AppButton></EkycStepLayout>; }
export function EkycRejectedScreen() { const { currentUser, profile, router, setProfile, syncAuthStatus } = useEkycContext(); if (!profile || !currentUser) return <EkycLoading />; return <EkycStepLayout step="consent" title="Xác minh danh tính chưa thành công"><RejectionReasonCard reason={profile.rejectionReason ?? 'Hồ sơ cần được bổ sung thông tin.'} /><AppButton onPress={async () => { const reset = await ekycService.resetEkycFlow(currentUser); setProfile(reset); await syncAuthStatus('in_progress'); router.replace('/(ekyc)/introduction'); }}>Thử xác minh lại</AppButton></EkycStepLayout>; }
export function EkycExpiredScreen() { const { currentUser, profile, router, setProfile, syncAuthStatus } = useEkycContext(); if (!profile || !currentUser) return <EkycLoading />; return <EkycStepLayout step="introduction" title="Cần xác minh lại"><VerificationStatusCard message="Thông tin xác minh trước đó đã hết hiệu lực." title="Yêu cầu xác minh lại" tone="warning" /><AppButton onPress={async () => { const reset = await ekycService.resetEkycFlow(currentUser); setProfile(reset); await syncAuthStatus('in_progress'); router.replace('/(ekyc)/introduction'); }}>Bắt đầu xác minh lại</AppButton></EkycStepLayout>; }

// Legacy deep links are retained but immediately enter the simplified document-first route.
export function EkycPersonalInformationScreen() { return <EkycDocumentFrontScreen />; }
export function EkycDocumentTypeScreen() { return <EkycDocumentFrontScreen />; }
export function EkycSelfieIntroductionScreen() { return <EkycSelfieCaptureScreen />; }

const styles = StyleSheet.create({ loading: { alignItems: 'center', flex: 1, justifyContent: 'center' }, list: { gap: spacing.xs }, fields: { gap: spacing.sm }, readRow: { gap: spacing.xxs }, readLabel: { textTransform: 'uppercase' }, readValue: { minHeight: 22 }, center: { textAlign: 'center' }, simulation: { flexDirection: 'row', justifyContent: 'space-between' }, });
