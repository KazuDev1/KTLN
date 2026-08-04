import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowRight, CheckCircle2, Fingerprint, ShieldCheck, Smartphone } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';

import { InfoCard } from '@/components/finance/finance-ui';
import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { LoadingIndicator } from '@/components/ui/loading-indicator';
import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { ekycService } from '@/features/ekyc/api/ekyc.api';
import {
  AiOcrPreviewCard,
  ConsentCheckbox,
  DocumentCaptureFrame,
  EkycProfileSummary,
  EkycStepLayout,
  EkycStepTimeline,
  QualityCheckItem,
  RealtimeFaceDetectionCamera,
  RejectionReasonCard,
  StepNavigationButtons,
  VerificationStatusCard,
} from '@/features/ekyc/components/ekyc-ui';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { EkycProfile, EkycStatus, EkycStep, isEkycComplete, maskCitizenId } from '@/features/ekyc/types/ekyc.types';
import { getEkycRoute, getStepRoute } from '@/features/ekyc/utils/ekyc-route';
import { useTheme } from '@/hooks/use-theme';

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
  return (
    <View style={styles.loading}>
      <LoadingIndicator label="Đang tải hồ sơ xác minh" />
    </View>
  );
}

function EkycRouteShell({ children }: { children: (profile: EkycProfile) => React.ReactNode }) {
  const profile = useEkycStore((state) => state.profile);
  if (!profile) return <EkycLoading />;
  return <>{children(profile)}</>;
}

export function EkycIndexScreen() {
  const router = useRouter();
  const profile = useEkycStore((state) => state.profile);
  useEffect(() => {
    router.replace(getEkycRoute(profile));
  }, [profile, router]);
  return <EkycLoading />;
}

export function EkycIntroductionScreen() {
  const { router, save } = useEkycContext();
  const theme = useTheme();

  return (
    <EkycRouteShell>
      {(profile) => (
        <EkycStepLayout
          step="introduction"
          subtitle="Nâng cấp giới hạn giao dịch lên 500 triệu/tháng"
          title="Xác thực danh tính"
        >
          {/* Card 1: Quy trình xác thực eKYC */}
          <View style={[styles.infoCard, { backgroundColor: theme.input, borderColor: theme.border }]}>
            <View style={styles.infoCardHeader}>
              <Fingerprint color={theme.primary} size={20} />
              <AppText variant="bodyStrong">Quy trình xác thực eKYC</AppText>
            </View>
            <AppText color="mutedForeground" style={styles.infoCardDesc} variant="body">
              Xác thực danh tính điện tử giúp bảo vệ tài khoản và nâng cấp hạn mức giao dịch. Chỉ mất khoảng{' '}
              <AppText color="primary" variant="bodyStrong">
                2 phút
              </AppText>
              .
            </AppText>
          </View>

          {/* Card 2: CÁC BƯỚC THỰC HIỆN */}
          <EkycStepTimeline
            backDone={Boolean(profile.backDocumentUri || profile.backRemoteAvailable)}
            backUri={profile.backDocumentUri}
            faceDone={Boolean(profile.selfieUri || profile.selfieRemoteAvailable)}
            faceUri={profile.selfieUri}
            frontDone={Boolean(profile.frontDocumentUri || profile.frontRemoteAvailable)}
            frontUri={profile.frontDocumentUri}
          />

          {/* CTA Button matching image */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={async () => {
              await save({ ...profile, status: 'in_progress' }, 'document-front');
              router.replace(getStepRoute('document-front'));
            }}
            style={styles.ctaWrapper}
          >
            <LinearGradient
              colors={[theme.primary, `${theme.primary}E0`]}
              end={{ x: 1, y: 0 }}
              start={{ x: 0, y: 0 }}
              style={styles.ctaGradient}
            >
              <Smartphone color="#FFFFFF" size={18} style={{ marginRight: 8 }} />
              <AppText style={styles.ctaText} variant="bodyStrong">
                Bắt đầu xác thực eKYC
              </AppText>
              <ArrowRight color="rgba(255,255,255,0.85)" size={16} style={{ marginLeft: 8 }} />
            </LinearGradient>
          </TouchableOpacity>

          {/* Security note matching image */}
          <View style={styles.securityNote}>
            <ShieldCheck color={theme.mutedForeground} size={16} />
            <AppText color="mutedForeground" style={styles.securityNoteText} variant="caption">
              Thông tin của bạn được mã hóa và bảo mật tuyệt đối theo tiêu chuẩn PCI DSS.
            </AppText>
          </View>
        </EkycStepLayout>
      )}
    </EkycRouteShell>
  );
}

export function EkycDocumentFrontScreen() {
  return <DocumentCaptureScreen nextStep="document-back" side="front" step="document-front" title="Mặt trước CCCD" />;
}

export function EkycDocumentBackScreen() {
  return <DocumentCaptureScreen nextStep="ocr-processing" side="back" step="document-back" title="Mặt sau CCCD" />;
}

function DocumentCaptureScreen({
  side,
  step,
  nextStep,
  title,
}: {
  side: 'front' | 'back';
  step: EkycStep;
  nextStep: EkycStep;
  title: string;
}) {
  const { router, save, setProfile } = useEkycContext();
  const [loading, setLoading] = useState(false);
  const [qualityReady, setQualityReady] = useState(false);
  const [error, setError] = useState<string | undefined>();

  return (
    <EkycRouteShell>
      {(profile) => {
        const uri = side === 'front' ? profile.frontDocumentUri : profile.backDocumentUri;
        const remoteAvailable = side === 'front' ? profile.frontRemoteAvailable : profile.backRemoteAvailable;
        const previous = side === 'front' ? 'introduction' : 'document-front';

        const capture = async (source: 'camera' | 'gallery' = 'camera') => {
          setLoading(true);
          setError(undefined);
          try {
            const captured =
              side === 'front'
                ? await ekycService.uploadDocumentFront(profile, source)
                : await ekycService.uploadDocumentBack(profile, source);
            setProfile(captured);
            setQualityReady(true);
          } catch (err: unknown) {
            if (err instanceof Error && err.message === 'EKYC_CAPTURE_CANCELLED') {
              return;
            }
            setError(
              err instanceof Error && err.message && !err.message.includes('_FAILED')
                ? err.message
                : 'Không thể xử lý ảnh giấy tờ. Vui lòng thử lại.',
            );
          } finally {
            setLoading(false);
          }
        };

        return (
          <EkycStepLayout
            onBack={() => router.replace(getStepRoute(previous))}
            step={step}
            subtitle="Bước 1/3: Chụp hoặc tải ảnh mặt trước CCCD"
            title={title}
          >
            <DocumentCaptureFrame
              loading={loading}
              onCapture={() => capture('camera')}
              onPickGallery={() => capture('gallery')}
              onRetake={() => capture('camera')}
              remoteAvailable={remoteAvailable}
              side={side}
              uri={uri}
            />

            <ErrorMessage message={error} />



            {profile.fullName || profile.citizenId ? (
              <AiOcrPreviewCard
                data={{
                  citizenId: profile.citizenId,
                  currentAddress: profile.currentAddress,
                  dateOfBirth: profile.dateOfBirth,
                  fullName: profile.fullName,
                  gender: profile.gender,
                  nationality: profile.nationality,
                  permanentAddress: profile.permanentAddress,
                }}
              />
            ) : null}

            <StepNavigationButtons
              continueLabel={side === 'back' ? 'Trích xuất thông tin AI' : 'Chụp mặt sau'}
              disabled={!uri || loading}
              onContinue={async () => {
                await save(profile, nextStep);
                router.replace(getStepRoute(nextStep));
              }}
            />
          </EkycStepLayout>
        );
      }}
    </EkycRouteShell>
  );
}

export function EkycOcrProcessingScreen() {
  const { profile, router, setProfile } = useEkycContext();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const extract = useCallback(
    async (current: EkycProfile) => {
      try {
        const extracted = await ekycService.extractDocumentData(current);
        setProfile(extracted);
        router.replace(getStepRoute('review'));
      } catch {
        setError('Không thể trích xuất thông tin từ CCCD. Vui lòng chụp lại ảnh rõ hơn.');
      }
    },
    [router, setProfile],
  );

  useEffect(() => {
    if (!profile || started.current) return;
    started.current = true;
    const timer = setTimeout(() => {
      void extract(profile);
    }, 0);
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
  return (
    <EkycStepLayout
      step="ocr-processing"
      subtitle="Hệ thống AI đang đọc dữ liệu từ hai mặt CCCD."
      title="Đang trích xuất thông tin AI"
    >
      <InfoCard>
        <ActivityIndicator size="large" />
        <AppText style={styles.center} variant="bodyStrong">
          Đang nhận diện AI OCR
        </AppText>
        <AppText color="mutedForeground" style={styles.center} variant="caption">
          Kiểm tra hình ảnh, trích xuất thông tin và đối chiếu định dạng tự động.
        </AppText>
        <ErrorMessage message={error ?? undefined} />
        {error ? <AppButton onPress={retryExtraction}>Thử lại</AppButton> : null}
      </InfoCard>
    </EkycStepLayout>
  );
}

export function EkycReviewScreen() {
  const { router, save } = useEkycContext();
  return (
    <EkycRouteShell>
      {(profile) => (
        <OcrReviewForm
          key={`${profile.id}-${profile.ocrCompleted}`}
          onBack={() => router.replace(getStepRoute('document-back'))}
          onContinue={async (next) => {
            await save(next, 'selfie-capture');
            router.replace(getStepRoute('selfie-capture'));
          }}
          profile={profile}
        />
      )}
    </EkycRouteShell>
  );
}

function OcrReviewForm({
  profile,
  onBack,
  onContinue,
}: {
  profile: EkycProfile;
  onBack: () => void;
  onContinue: (profile: EkycProfile) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [sameAsIdAddress, setSameAsIdAddress] = useState(profile.currentAddress === profile.permanentAddress);
  const [values, setValues] = useState(() => ({
    citizenId: profile.citizenId,
    citizenIdIssuedDate: profile.citizenIdIssuedDate,
    citizenIdIssuedPlace: profile.citizenIdIssuedPlace,
    currentAddress: profile.currentAddress,
    dateOfBirth: profile.dateOfBirth,
    fullName: profile.fullName,
    gender: profile.gender,
    nationality: profile.nationality,
    permanentAddress: profile.permanentAddress,
  }));
  const [saving, setSaving] = useState(false);

  const update = (key: keyof typeof values, value: string) => setValues((current) => ({ ...current, [key]: value }));
  const canContinue = Boolean(
    values.fullName.trim() &&
      values.citizenId.length === 12 &&
      values.permanentAddress.trim() &&
      (sameAsIdAddress || values.currentAddress.trim()),
  );

  const field = (label: string, key: keyof typeof values, props?: { multiline?: boolean; keyboardType?: 'number-pad' }) =>
    editing ? (
      <AppInput
        key={key}
        keyboardType={props?.keyboardType}
        label={label}
        multiline={props?.multiline}
        onChangeText={(value) => update(key, value)}
        value={values[key]}
      />
    ) : (
      <View key={key} style={styles.readRow}>
        <AppText color="mutedForeground" style={styles.readLabel} variant="caption">
          {label}
        </AppText>
        <AppText style={styles.readValue} variant="bodyStrong">
          {key === 'citizenId' ? maskCitizenId(values[key]) : values[key]}
        </AppText>
      </View>
    );

  return (
    <EkycStepLayout step="review" subtitle="Thông tin dưới đây được trích xuất tự động từ CCCD." title="Xác nhận thông tin" onBack={onBack}>
      <VerificationStatusCard
        message="Hãy kiểm tra kỹ. Chỉ sửa thông tin nếu dữ liệu OCR chưa chính xác."
        title="Đã trích xuất thông tin CCCD"
        tone="success"
      />
      <InfoCard>
        <View style={styles.fields}>
          {field('Họ và tên', 'fullName')}
          {field('Ngày sinh', 'dateOfBirth')}
          {field('Giới tính', 'gender')}
          {field('Quốc tịch', 'nationality')}
          {field('Số CCCD', 'citizenId', { keyboardType: 'number-pad' })}
          {field('Ngày cấp', 'citizenIdIssuedDate')}
          {field('Nơi cấp', 'citizenIdIssuedPlace')}
          {field('Địa chỉ thường trú trên CCCD', 'permanentAddress', { multiline: true })}
        </View>
        <Pressable accessibilityRole="button" onPress={() => setEditing((value) => !value)}>
          <AppText color="primary" variant="link">
            {editing ? 'Hoàn tất' : 'Thông tin OCR chưa đúng? Sửa thông tin'}
          </AppText>
        </Pressable>
      </InfoCard>
      <InfoCard>
        <AppText variant="bodyStrong">Địa chỉ hiện tại</AppText>
        <AppText color="mutedForeground" variant="caption">
          Chỉ cần nhập khi địa chỉ hiện tại khác địa chỉ trên CCCD.
        </AppText>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: sameAsIdAddress }} onPress={() => setSameAsIdAddress((value) => !value)}>
          <AppText color="primary" variant="link">
            {sameAsIdAddress ? '✓ ' : '○ '}Giống địa chỉ thường trú trên CCCD
          </AppText>
        </Pressable>
        {!sameAsIdAddress ? (
          <AppInput label="Địa chỉ hiện tại" multiline onChangeText={(value) => update('currentAddress', value)} value={values.currentAddress} />
        ) : null}
        <AppInput editable={false} label="Số điện thoại đã xác thực" value={profile.phone} />
      </InfoCard>
      <EkycProfileSummary profile={{ ...profile, ...values, currentAddress: sameAsIdAddress ? values.permanentAddress : values.currentAddress }} />
      <StepNavigationButtons
        continueLabel="Xác nhận và tiếp tục"
        disabled={!canContinue}
        loading={saving}
        onBack={onBack}
        onContinue={async () => {
          setSaving(true);
          try {
            await onContinue({
              ...profile,
              ...values,
              currentAddress: sameAsIdAddress ? values.permanentAddress : values.currentAddress,
              ocrCompleted: true,
            });
          } finally {
            setSaving(false);
          }
        }}
      />
    </EkycStepLayout>
  );
}

export function EkycSelfieCaptureScreen() {
  const { router, save, setProfile } = useEkycContext();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const handleLivenessCompleted = async (profile: EkycProfile, photoUri: string) => {
    setRunning(true);
    setError(undefined);
    try {
      const selfieProfile = await ekycService.submitSelfie({
        ...profile,
        selfieUri: photoUri,
      });
      setProfile({ ...selfieProfile, livenessCompleted: true });
      await save(selfieProfile, 'consent');
      router.replace(getStepRoute('consent'));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Xác thực khuôn mặt không thành công. Vui lòng thử lại.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <EkycRouteShell>
      {(profile) => (
        <EkycStepLayout
          onBack={() => router.replace(getStepRoute('review'))}
          step="selfie-capture"
          subtitle="Quét khuôn mặt liveness real-time để đối chiếu với ảnh CCCD."
          title="Xác thực khuôn mặt"
        >
          {profile.livenessCompleted ? (
            <InfoCard>
              <VerificationStatusCard
                message="Ảnh khuôn mặt đã được dịch vụ eKYC nội bộ đối chiếu thành công."
                title="Đã xác thực khuôn mặt"
                tone="success"
              />
              <StepNavigationButtons
                onBack={() => router.replace(getStepRoute('review'))}
                onContinue={async () => {
                  await save(profile, 'consent');
                  router.replace(getStepRoute('consent'));
                }}
              />
            </InfoCard>
          ) : (
            <RealtimeFaceDetectionCamera
              error={error}
              loading={running}
              onCompleted={(photoUri) => handleLivenessCompleted(profile, photoUri)}
            />
          )}
        </EkycStepLayout>
      )}
    </EkycRouteShell>
  );
}

export function EkycConsentScreen() {
  const { router, save } = useEkycContext();
  return (
    <EkycRouteShell>
      {(profile) => {
        const accepted = profile.termsAccepted && profile.dataProcessingAccepted && profile.truthfulDeclarationAccepted;
        const update = (key: 'termsAccepted' | 'dataProcessingAccepted' | 'truthfulDeclarationAccepted') =>
          save({ ...profile, [key]: !profile[key] }, 'consent');
        return (
          <EkycStepLayout onBack={() => router.replace(getStepRoute('selfie-capture'))} step="consent" subtitle="Xác nhận trước khi gửi hồ sơ." title="Đồng ý xác minh">
            <InfoCard>
              <AppText color="mutedForeground" variant="caption">
                Thông tin của bạn được sử dụng để xác minh danh tính, phòng chống gian lận và đáp ứng yêu cầu tuân thủ của nền tảng.
              </AppText>
              <ConsentCheckbox checked={profile.termsAccepted} label="Tôi đồng ý thực hiện xác minh danh tính." onPress={() => update('termsAccepted')} />
              <ConsentCheckbox checked={profile.dataProcessingAccepted} label="Tôi đồng ý để P2P Lending xử lý dữ liệu cá nhân cho mục đích xác minh." onPress={() => update('dataProcessingAccepted')} />
              <ConsentCheckbox checked={profile.truthfulDeclarationAccepted} label="Tôi xác nhận thông tin đã cung cấp là trung thực và chính xác." onPress={() => update('truthfulDeclarationAccepted')} />
            </InfoCard>
            <StepNavigationButtons
              continueLabel="Gửi hồ sơ xác minh"
              disabled={!accepted || !isEkycComplete(profile)}
              onBack={() => router.replace(getStepRoute('selfie-capture'))}
              onContinue={() => router.replace('/(ekyc)/submitting')}
            />
          </EkycStepLayout>
        );
      }}
    </EkycRouteShell>
  );
}

export function EkycSubmittingScreen() {
  const { profile, router, setProfile } = useEkycContext();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const submit = useCallback(
    async (current: EkycProfile) => {
      try {
        const submitted = await ekycService.submitEkyc(current);
        setProfile(submitted);
        router.replace('/(ekyc)/pending');
      } catch {
        setError('Không thể gửi hồ sơ lúc này. Vui lòng thử lại.');
      }
    },
    [router, setProfile],
  );

  useEffect(() => {
    if (!profile || started.current) return;
    started.current = true;
    const timer = setTimeout(() => {
      void submit(profile);
    }, 0);
    return () => clearTimeout(timer);
  }, [profile, submit]);

  if (!profile) return <EkycLoading />;

  async function retrySubmit() {
    const current = profile;
    if (!current) return;
    setError(null);
    try {
      const submitted = await ekycService.submitEkyc(current);
      setProfile(submitted);
      router.replace('/(ekyc)/pending');
    } catch {
      setError('Không thể gửi hồ sơ lúc này. Vui lòng thử lại.');
    }
  }

  return (
    <EkycStepLayout step="consent" subtitle="Vui lòng không đóng ứng dụng." title="Đang gửi hồ sơ xác minh">
      <InfoCard>
        <ActivityIndicator size="large" />
        <AppText style={styles.center} variant="bodyStrong">
          Đang xử lý hồ sơ
        </AppText>
        <AppText color="mutedForeground" style={styles.center} variant="caption">
          Tải giấy tờ
        </AppText>
        <AppText color="mutedForeground" style={styles.center} variant="caption">
          Kiểm tra dữ liệu
        </AppText>
        <AppText color="mutedForeground" style={styles.center} variant="caption">
          Gửi hồ sơ
        </AppText>
        <ErrorMessage message={error ?? undefined} />
        {error ? <AppButton onPress={retrySubmit}>Thử gửi lại</AppButton> : null}
      </InfoCard>
    </EkycStepLayout>
  );
}

export function EkycPendingScreen() {
  const { profile, router, setProfile } = useEkycContext();
  const [refreshing, setRefreshing] = useState(false);
  if (!profile) return <EkycLoading />;

  return (
    <EkycStepLayout step="consent" subtitle="Bạn sẽ nhận được thông báo khi có kết quả." title="Hồ sơ đang được xem xét">
      <VerificationStatusCard message="Hồ sơ của bạn đã được gửi. Thời gian xem xét phụ thuộc vào nhà cung cấp eKYC." title="Đang chờ duyệt" tone="warning" />
      <InfoCard>
        <AppText variant="bodyStrong">Mã hồ sơ: {profile.id.toUpperCase()}</AppText>
        <AppText color="mutedForeground" variant="caption">
          Gửi lúc: {profile.submittedAt ? new Date(profile.submittedAt).toLocaleString('vi-VN') : 'Đang cập nhật'}
        </AppText>
        <AppText color="mutedForeground" variant="caption">
          Trong thời gian chờ, các tính năng vay, đầu tư và ví sẽ bị khóa.
        </AppText>
      </InfoCard>
      <AppButton
        loading={refreshing}
        onPress={async () => {
          setRefreshing(true);
          try {
            const refreshed = await ekycService.refreshEkycStatus(profile);
            setProfile(refreshed);
            router.replace(getEkycRoute(refreshed));
          } finally {
            setRefreshing(false);
          }
        }}
      >
        Làm mới trạng thái
      </AppButton>
      <Pressable accessibilityRole="link" onPress={() => Linking.openURL('tel:19000000')}>
        <AppText color="primary" style={styles.center} variant="link">
          Liên hệ hỗ trợ: 1900 0000
        </AppText>
      </Pressable>
    </EkycStepLayout>
  );
}

export function EkycApprovedScreen() {
  const { profile, router, syncAuthStatus } = useEkycContext();
  if (!profile) return <EkycLoading />;
  return (
    <EkycStepLayout step="consent" title="Xác minh hoàn tất">
      <VerificationStatusCard message="Bạn đã có thể sử dụng các tính năng dành cho người vay và nhà đầu tư." title="Xác minh danh tính thành công" tone="success" />
      <InfoCard>
        <CheckCircle2 size={42} />
        <AppText variant="bodyStrong">{profile.fullName}</AppText>
        <AppText color="mutedForeground" variant="caption">
          Được duyệt lúc: {profile.reviewedAt ? new Date(profile.reviewedAt).toLocaleString('vi-VN') : 'Vừa xong'}
        </AppText>
      </InfoCard>
      <AppButton
        onPress={async () => {
          await syncAuthStatus('approved');
          router.replace('/home');
        }}
      >
        Tiếp tục đến trang chủ
      </AppButton>
    </EkycStepLayout>
  );
}

export function EkycRejectedScreen() {
  const { currentUser, profile, router, setProfile, syncAuthStatus } = useEkycContext();
  if (!profile || !currentUser) return <EkycLoading />;
  return (
    <EkycStepLayout step="consent" title="Xác minh danh tính chưa thành công">
      <RejectionReasonCard reason={profile.rejectionReason ?? 'Hồ sơ cần được bổ sung thông tin.'} />
      <AppButton
        onPress={async () => {
          const reset = await ekycService.resetEkycFlow(currentUser);
          setProfile(reset);
          await syncAuthStatus('in_progress');
          router.replace('/(ekyc)/introduction');
        }}
      >
        Thử xác minh lại
      </AppButton>
    </EkycStepLayout>
  );
}

export function EkycExpiredScreen() {
  const { currentUser, profile, router, setProfile, syncAuthStatus } = useEkycContext();
  if (!profile || !currentUser) return <EkycLoading />;
  return (
    <EkycStepLayout step="introduction" title="Cần xác minh lại">
      <VerificationStatusCard message="Thông tin xác minh trước đó đã hết hiệu lực." title="Yêu cầu xác minh lại" tone="warning" />
      <AppButton
        onPress={async () => {
          const reset = await ekycService.resetEkycFlow(currentUser);
          setProfile(reset);
          await syncAuthStatus('in_progress');
          router.replace('/(ekyc)/introduction');
        }}
      >
        Bắt đầu xác minh lại
      </AppButton>
    </EkycStepLayout>
  );
}

// Legacy deep links are retained but immediately enter the simplified document-first route.
export function EkycPersonalInformationScreen() {
  return <EkycDocumentFrontScreen />;
}
export function EkycDocumentTypeScreen() {
  return <EkycDocumentFrontScreen />;
}
export function EkycSelfieIntroductionScreen() {
  return <EkycSelfieCaptureScreen />;
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  ctaGradient: {
    alignItems: 'center',
    borderRadius: 14,
    flexDirection: 'row',
    height: 50,
    justifyContent: 'center',
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  ctaWrapper: {
    borderRadius: 14,
    marginVertical: 4,
    overflow: 'hidden',
  },
  fields: { gap: 10 },
  infoCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
    padding: 14,
  },
  infoCardDesc: {
    lineHeight: 19,
  },
  infoCardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  loading: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  readLabel: { textTransform: 'uppercase' },
  readRow: { gap: 2 },
  readValue: { minHeight: 22 },
  securityNote: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  securityNoteText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },
});
