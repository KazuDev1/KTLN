import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Camera, CheckCircle2, Fingerprint, ShieldCheck } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';

import { InfoCard } from '@/components/finance/finance-ui';
import { AppActionSheet } from '@/components/ui/app-action-sheet';
import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { ekycService, isLivenessVerified } from '@/features/ekyc/api/ekyc.api';
import { EkycAuthImage } from '@/features/ekyc/components/ekyc-auth-image';
import {
  AiOcrPreviewCard,
  ConsentCheckbox,
  DocumentCaptureFrame,
  DocumentCaptureSkeleton,
  EkycStepLayout,
  EkycStepTimeline,
  RealtimeFaceDetectionCamera,
  RejectionReasonCard,
  StepNavigationButtons,
  VerificationStatusCard,
} from '@/features/ekyc/components/ekyc-ui';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { EkycProfile, EkycStatus, EkycStep, isEkycComplete } from '@/features/ekyc/types/ekyc.types';
import { getEkycRoute, getStepRoute } from '@/features/ekyc/utils/ekyc-route';
import { formatRelativeTime } from '@/features/ekyc/utils/format-relative-time';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';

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
  return <DocumentCaptureSkeleton />;
}

function DocumentFrontLoadingScreen({ step, subtitle, title }: { step: EkycStep; subtitle: string; title: string }) {
  return (
    <EkycStepLayout
      scrollable={false}
      step={step}
      subtitle={subtitle}
      title={title}
    >
      <DocumentCaptureSkeleton />
    </EkycStepLayout>
  );
}

function EkycRouteShell({
  children,
  loadingFallback,
}: {
  children: (profile: EkycProfile) => ReactNode;
  loadingFallback?: ReactNode;
}) {
  const profile = useEkycStore((state) => state.profile);
  const currentUser = useAuthStore((state) => state.currentUser);
  if (!profile || profile.userId !== currentUser?.id) return <>{loadingFallback ?? <EkycLoading />}</>;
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
          onBack={() => router.back()}
          scrollable={false}
          step="introduction"
          subtitle="Nâng cấp giới hạn giao dịch lên 500 triệu/tháng"
          title="Xác thực danh tính"
        >
          {/* Card 1: Quy trình xác thực eKYC */}
          <View style={[styles.infoCard, { backgroundColor: theme.input, borderColor: theme.border }]}>
            <View style={styles.infoCardHeader}>
              <Fingerprint color={theme.primary} size={18} />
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
            backDone={profile.backRemoteAvailable}
            backUri={profile.backDocumentUri}
            faceDone={profile.livenessCompleted}
            faceUri={profile.livenessCompleted ? profile.selfieUri : null}
            frontDone={profile.frontRemoteAvailable}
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
              <AppText style={styles.ctaText} variant="bodyStrong">
                Bắt đầu xác thực eKYC
              </AppText>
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
  return <DocumentCaptureScreen nextStep="selfie-capture" side="back" step="document-back" title="Mặt sau CCCD" />;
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
  const storedProfile = useEkycStore((state) => state.profile);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [showInitialSkeleton, setShowInitialSkeleton] = useState(true);
  const [captureSourceSheetVisible, setCaptureSourceSheetVisible] = useState(false);
  const legacyOcrRefreshStarted = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setShowInitialSkeleton(false), 650);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (
      side !== 'front' ||
      legacyOcrRefreshStarted.current ||
      !storedProfile?.citizenId.includes('*') ||
      !storedProfile.frontRemoteAvailable ||
      !storedProfile.backRemoteAvailable
    ) {
      return;
    }

    legacyOcrRefreshStarted.current = true;
    void ekycService
      .extractDocumentData(storedProfile)
      .then(setProfile)
      .catch(() => undefined);
  }, [setProfile, side, storedProfile]);

  if (showInitialSkeleton) {
    return (
      <DocumentFrontLoadingScreen
        step={step}
        subtitle={side === 'front' ? 'Đang chuẩn bị màn hình chụp CCCD mặt trước' : 'Đang chuẩn bị màn hình chụp CCCD mặt sau'}
        title={title}
      />
    );
  }

  return (
    <EkycRouteShell
      loadingFallback={
        <DocumentFrontLoadingScreen
          step={step}
          subtitle={side === 'front' ? 'Đang chuẩn bị màn hình chụp CCCD mặt trước' : 'Đang chuẩn bị màn hình chụp CCCD mặt sau'}
          title={title}
        />
      }
    >
      {(profile) => {
        const uri = side === 'front' ? profile.frontDocumentUri : profile.backDocumentUri;
        const remoteAvailable = side === 'front' ? profile.frontRemoteAvailable : profile.backRemoteAvailable;
        // A file:// URI is only a local preview. The user may continue only
        // after the backend confirms the document was stored successfully.
        const documentAvailable = remoteAvailable;
        const previous = side === 'front' ? 'introduction' : 'document-front';

        const capture = async (source: 'camera' | 'gallery' = 'camera') => {
          setLoading(true);
          setError(undefined);
          try {
            let captured =
              side === 'front'
                ? await ekycService.uploadDocumentFront(profile, source)
                : await ekycService.uploadDocumentBack(profile, source);

            setProfile(captured);

            if (side === 'front') {
              captured = await ekycService.extractFrontOcr(captured);
            } else {
              captured = await ekycService.extractBackOcr(captured);
            }

            setProfile(captured);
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

        const chooseCaptureSource = () => {
          setCaptureSourceSheetVisible(true);
        };

        return (
          <>
            <EkycStepLayout
              onBack={() => router.replace(getStepRoute(previous))}
              scrollable={false}
              step={step}
              subtitle={side === 'front' ? 'Bước 1/3: Chụp hoặc tải ảnh mặt trước CCCD' : 'Bước 2/3: Chụp hoặc tải ảnh mặt sau CCCD'}
              title={title}
            >
              <DocumentCaptureFrame
                loading={loading}
                onSelectSource={chooseCaptureSource}
                compact={Boolean(profile.fullName || profile.citizenId)}
                remoteAvailable={remoteAvailable}
                side={side}
                uri={uri}
              />

              <ErrorMessage message={error} />



              <AiOcrPreviewCard
                compact
                side={side}
                loading={loading || (side === 'front' ? profile.frontRemoteAvailable && !profile.fullName : profile.backRemoteAvailable && !profile.citizenIdIssuedDate)}
                title={side === 'front' ? 'Thông tin mặt trước' : 'Thông tin mặt sau'}
                data={{
                  citizenIdIssuedDate: profile.citizenIdIssuedDate,
                  citizenIdIssuedPlace: profile.citizenIdIssuedPlace,
                  citizenId: profile.citizenId,
                  currentAddress: profile.currentAddress,
                  dateOfBirth: profile.dateOfBirth,
                  fullName: profile.fullName === 'Người dùng kiểm thử' ? null : profile.fullName,
                  gender: profile.gender,
                  nationality: profile.nationality,
                  permanentAddress: profile.permanentAddress,
                }}
              />

              <StepNavigationButtons
                continueLabel={side === 'back' ? 'Xác thực khuôn mặt' : 'Chụp mặt sau'}
                disabled={!documentAvailable || loading}
                onContinue={async () => {
                  await save(profile, nextStep);
                  router.replace(getStepRoute(nextStep));
                }}
              />
            </EkycStepLayout>
            <AppActionSheet
              actions={[
                {
                  badge: 'Từ thư viện',
                  description: 'Chọn ảnh trong máy',
                  id: 'gallery',
                  illustration: require('@/assets/illustrations/upload_gallery.png'),
                  label: 'Thư viện ảnh',
                  onPress: () => void capture('gallery'),
                  tone: 'warning',
                },
                {
                  badge: 'Nhanh & tiện',
                  description: 'Chụp bằng camera',
                  id: 'camera',
                  illustration: require('@/assets/illustrations/upload_camera.png'),
                  label: 'Camera máy',
                  onPress: () => void capture('camera'),
                },
              ]}
              description="Tải ảnh CCCD an toàn"
              onClose={() => setCaptureSourceSheetVisible(false)}
              securityNotice={{
                description: 'Ảnh được mã hóa an toàn.',
                title: 'Bảo mật thông tin',
              }}
              title="Chọn nguồn ảnh"
              visible={captureSourceSheetVisible}
            />
          </>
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
      step="review"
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
          onBack={() => router.replace(getStepRoute('selfie-capture'))}
          onContinue={async (next) => {
            await save(next, 'consent');
            router.replace(getStepRoute('consent'));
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
  onBack?: () => void;
  onContinue: (profile: EkycProfile) => Promise<void>;
}) {
  const theme = useTheme();
  const { router, setProfile } = useEkycContext();
  const [saving, setSaving] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const cleanId = (profile.citizenId ?? '').replace(/\s+/g, '');
  const canContinue = Boolean(
    profile.fullName?.trim() &&
    cleanId.length === 12 &&
    profile.permanentAddress?.trim(),
  );

  // Auto-recovery: If user arrives with incomplete OCR info but documents are present, re-extract automatically
  useEffect(() => {
    if (
      !canContinue &&
      (profile.frontRemoteAvailable || profile.frontDocumentUri) &&
      !extracting
    ) {
      setExtracting(true);
      setExtractError(null);
      ekycService
        .extractDocumentData(profile)
        .then((updated) => {
          setProfile(updated);
        })
        .catch((err) => {
          console.warn('[ekyc.review] auto extract failed:', err);
        })
        .finally(() => setExtracting(false));
    }
  }, []);

  const handleRetryOcr = async () => {
    setExtracting(true);
    setExtractError(null);
    try {
      const updated = await ekycService.extractDocumentData(profile);
      setProfile(updated);
    } catch {
      setExtractError('Không thể trích xuất lại tự động. Vui lòng chụp lại ảnh CCCD rõ nét hơn.');
    } finally {
      setExtracting(false);
    }
  };

  const currentAddress = profile.currentAddress || profile.permanentAddress;

  const formatGender = (g?: string | null) => {
    if (!g) return null;
    if (g === 'male' || g === 'MALE' || g === 'Nam') return 'Nam';
    if (g === 'female' || g === 'FEMALE' || g === 'Nữ') return 'Nữ';
    return g;
  };

  const fields: { label: string; value?: string | null }[] = [
    { label: 'Họ và tên', value: profile.fullName === 'Người dùng kiểm thử' ? null : profile.fullName },
    { label: 'Ngày sinh', value: profile.dateOfBirth },
    { label: 'Giới tính', value: formatGender(profile.gender) },
    { label: 'Quốc tịch', value: profile.nationality || 'Việt Nam' },
    { label: 'Số CCCD', value: cleanId || profile.citizenId },
    { label: 'Ngày cấp', value: profile.citizenIdIssuedDate },
    { label: 'Nơi cấp', value: profile.citizenIdIssuedPlace },
    { label: 'Địa chỉ thường trú', value: profile.permanentAddress },
  ];

  return (
    <EkycStepLayout
      step="review"
      subtitle="Kiểm tra lại thông tin đã xác thực."
      title="Xác nhận thông tin"
      onBack={onBack}
    >
      <InfoCard>
        <View style={styles.cardHeaderRow}>
          <ShieldCheck color={theme.primary} size={18} />
          <View style={{ flex: 1 }}>
            <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
              Thông tin trích xuất eKYC
            </AppText>
            <AppText color="mutedForeground" style={{ fontSize: 10.5 }} variant="caption">
              Dữ liệu được xác minh tự động, không thể chỉnh sửa
            </AppText>
          </View>
        </View>

        <View style={styles.compactFieldsList}>
          {fields.map((f, index) => {
            const hasValue = Boolean(f.value && f.value.trim());
            const displayValue = hasValue ? f.value!.trim() : 'Chưa cập nhật';
            const isLast = index === fields.length - 1;

            return (
              <View key={f.label}>
                <View style={styles.compactRow}>
                  <AppText color="mutedForeground" style={styles.compactLabel} variant="caption">
                    {f.label}
                  </AppText>
                  <AppText
                    style={[
                      styles.compactValue,
                      { color: hasValue ? theme.foreground : theme.placeholder },
                    ]}
                    numberOfLines={2}
                    variant="bodyStrong"
                  >
                    {displayValue}
                  </AppText>
                </View>
                {!isLast ? (
                  <View style={[styles.dashedDivider, { borderColor: theme.border }]} />
                ) : null}
              </View>
            );
          })}
        </View>
      </InfoCard>

      <InfoCard>
        <View style={styles.cardHeaderRow}>
          <Camera color={theme.primary} size={18} />
          <View style={{ flex: 1 }}>
            <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
              Hình ảnh đã thu thập (5 ảnh)
            </AppText>
            <AppText color="mutedForeground" style={{ fontSize: 10.5 }} variant="caption">
              2 mặt CCCD và 3 góc chụp khuôn mặt
            </AppText>
          </View>
        </View>

        <AppText color="mutedForeground" style={{ fontSize: 10, fontWeight: '700', marginTop: 4, marginBottom: 4, letterSpacing: 0.5 }} variant="caption">
          GIẤY TỜ CCCD
        </AppText>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1, borderRadius: 10, borderWidth: 1, borderColor: theme.border, overflow: 'hidden', backgroundColor: theme.input, padding: 3 }}>
            {profile.frontDocumentUri || profile.frontRemoteAvailable ? (
              <EkycAuthImage
                localUri={profile.frontDocumentUri}
                remoteAvailable={profile.frontRemoteAvailable}
                side="front"
                style={{ width: '100%', height: 75, borderRadius: 8 }}
              />
            ) : (
              <View style={{ width: '100%', height: 75, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(148,163,184,0.1)', borderRadius: 8 }}>
                <AppText color="placeholder" style={{ fontSize: 10 }} variant="caption">Chưa có ảnh</AppText>
              </View>
            )}
            <AppText color="mutedForeground" style={{ fontSize: 10, textAlign: 'center', paddingVertical: 4, fontWeight: '600' }} variant="caption">
              Mặt trước
            </AppText>
          </View>

          <View style={{ flex: 1, borderRadius: 10, borderWidth: 1, borderColor: theme.border, overflow: 'hidden', backgroundColor: theme.input, padding: 3 }}>
            {profile.backDocumentUri || profile.backRemoteAvailable ? (
              <EkycAuthImage
                localUri={profile.backDocumentUri}
                remoteAvailable={profile.backRemoteAvailable}
                side="back"
                style={{ width: '100%', height: 75, borderRadius: 8 }}
              />
            ) : (
              <View style={{ width: '100%', height: 75, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(148,163,184,0.1)', borderRadius: 8 }}>
                <AppText color="placeholder" style={{ fontSize: 10 }} variant="caption">Chưa có ảnh</AppText>
              </View>
            )}
            <AppText color="mutedForeground" style={{ fontSize: 10, textAlign: 'center', paddingVertical: 4, fontWeight: '600' }} variant="caption">
              Mặt sau
            </AppText>
          </View>
        </View>

        <AppText color="mutedForeground" style={{ fontSize: 10, fontWeight: '700', marginTop: 10, marginBottom: 4, letterSpacing: 0.5 }} variant="caption">
          XÁC THỰC KHUÔN MẶT (LIVENESS)
        </AppText>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {['Chính diện', 'Nghiêng trái', 'Nghiêng phải'].map((label, idx) => {
            const localUri = profile.selfieUris?.[idx] || (idx === 0 ? profile.selfieUri : null);
            const hasPhoto = Boolean(localUri || profile.selfieRemoteAvailable);
            return (
              <View key={label} style={{ flex: 1, borderRadius: 10, borderWidth: 1, borderColor: theme.border, overflow: 'hidden', backgroundColor: theme.input, padding: 3 }}>
                {hasPhoto ? (
                  <Image
                    source={{ uri: localUri ?? undefined }}
                    style={{ width: '100%', height: 70, borderRadius: 8 }}
                  />
                ) : (
                  <View style={{ width: '100%', height: 70, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(148,163,184,0.1)', borderRadius: 8 }}>
                    <AppText color="placeholder" style={{ fontSize: 10 }} variant="caption">Chưa có ảnh</AppText>
                  </View>
                )}
                <AppText color="mutedForeground" style={{ fontSize: 10, textAlign: 'center', paddingVertical: 4, fontWeight: '600' }} variant="caption">
                  {label}
                </AppText>
              </View>
            );
          })}
        </View>
      </InfoCard>

      {extracting ? (
        <View style={{ marginVertical: 12, padding: 14, borderRadius: 10, backgroundColor: 'rgba(59,130,246,0.1)', flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <ActivityIndicator size="small" color={theme.primary} />
          <AppText color="primary" style={{ fontSize: 12, fontWeight: '600', flex: 1 }} variant="caption">
            Đang nhận diện lại dữ liệu từ ảnh CCCD...
          </AppText>
        </View>
      ) : null}

      {!canContinue && !extracting ? (
        <View style={{ marginVertical: 12, padding: 12, borderRadius: 10, backgroundColor: 'rgba(239,68,68,0.08)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.25)' }}>
          <AppText color="destructive" style={{ fontSize: 12, fontWeight: '700', marginBottom: 4 }} variant="caption">
            Thông tin CCCD chưa đầy đủ
          </AppText>
          <AppText color="mutedForeground" style={{ fontSize: 11, marginBottom: 10 }} variant="caption">
            {extractError || 'Hệ thống cần đầy đủ Họ tên, Số CCCD (12 số) và Địa chỉ để tiếp tục.'}
          </AppText>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              onPress={handleRetryOcr}
              style={{ flex: 1, backgroundColor: theme.primary, paddingVertical: 9, borderRadius: 8, alignItems: 'center' }}
            >
              <AppText style={{ color: '#fff', fontSize: 12, fontWeight: '700' }} variant="caption">
                Nhận diện lại OCR
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.replace(getStepRoute('document-front'))}
              style={{ flex: 1, borderWidth: 1, borderColor: theme.border, paddingVertical: 9, borderRadius: 8, alignItems: 'center', backgroundColor: theme.surface }}
            >
              <AppText color="foreground" style={{ fontSize: 12, fontWeight: '700' }} variant="caption">
                Chụp lại CCCD
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      <StepNavigationButtons
        continueLabel="Xác nhận và tiếp tục"
        disabled={!canContinue || extracting}
        loading={saving}
        onContinue={async () => {
          setSaving(true);
          try {
            await onContinue({
              ...profile,
              currentAddress,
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
  const theme = useTheme();
  const { router, save, setProfile } = useEkycContext();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [preview, setPreview] = useState<{ failureTitle?: string; passed: boolean; score: number | null; message?: string; uris: string[] } | null>(null);
  const [verifiedProfile, setVerifiedProfile] = useState<EkycProfile | null>(null);

  const handleLivenessCompleted = async (
    profile: EkycProfile,
    photoUri: string,
    allUris?: string[],
    allBase64?: string[],
  ) => {
    const capturedUris = allUris?.length ? allUris : [photoUri];
    console.log('[ekyc.liveness] capture completed', { photoCount: capturedUris.length });
    // Retaking a selfie invalidates an old result until this attempt is verified.
    setProfile({ ...profile, livenessCompleted: false });
    setRunning(true);
    setError(undefined);
    setVerifiedProfile(null);
    try {
      const submission = await ekycService.submitSelfie(
        { ...profile, selfieUri: photoUri, selfieUris: capturedUris },
        allBase64,
      );
      const passed = isLivenessVerified(submission.result);
      const nextProfile = { ...submission.profile, livenessCompleted: passed };
      setProfile(nextProfile);
      console.log(`[ekyc.liveness] liveness ${submission.result.livenessPassed === true ? 'passed' : 'failed'}`);
      console.log(`[ekyc.liveness] face matching ${submission.result.faceMatched === true ? 'passed' : 'failed'}`);
      console.log(`[ekyc.liveness] verification completed status=${passed ? 'success' : 'failed'}`);
      if (passed) setVerifiedProfile(nextProfile);
      setPreview({
        failureTitle: passed ? undefined : 'Ảnh chưa đạt yêu cầu',
        passed,
        score: submission.result.faceMatchScore,
        message: passed
          ? undefined
          : submission.result.failureReasons?.[0] ?? `Ảnh chưa đạt yêu cầu: ${(submission.result.failedImageIndices ?? []).map((index) => ['Chính diện', 'Nghiêng trái', 'Nghiêng phải'][index] ?? `Ảnh ${index + 1}`).join(', ') || 'vui lòng chụp lại cả 3 ảnh'}.`,
        uris: capturedUris,
      });
    } catch (err: unknown) {
      setProfile({ ...profile, livenessCompleted: false });
      console.warn('[ekyc.liveness] upload failed', {
        reason: err instanceof Error ? err.message : 'UNKNOWN_ERROR',
      });
      setPreview({
        failureTitle: 'Không thể đối chiếu',
        message: 'Không thể kết nối máy chủ để đối chiếu. Vui lòng kiểm tra mạng và chụp lại.',
        passed: false,
        score: null,
        uris: capturedUris,
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <EkycRouteShell>
      {(profile) => (
        <EkycStepLayout
          onBack={() => {
            if (!profile.livenessCompleted) setProfile({ ...profile, livenessCompleted: false });
            router.replace(getStepRoute('document-back'));
          }}
          step="selfie-capture"
          subtitle="Bước 3/3: Đưa khuôn mặt vào khung để xác thực."
          title="Xác thực khuôn mặt"
        >
          {preview ? (
            <FaceLivenessPreview
              message={preview.message}
              failureTitle={preview.failureTitle}
              passed={preview.passed}
              score={preview.score}
              uris={preview.uris}
              onContinue={async () => {
                if (!verifiedProfile?.livenessCompleted) return;
                await save(verifiedProfile, 'review');
                router.replace(getStepRoute('review'));
              }}
              onRetry={() => {
                setError(undefined);
                setPreview(null);
                setVerifiedProfile(null);
              }}
            />
          ) : profile.livenessCompleted ? (
            <InfoCard>
              <View style={styles.cardHeaderRow}>
                <Camera color={theme.primary} size={18} />
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Ảnh khuôn mặt vừa xác thực
                  </AppText>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                {['Chính diện', 'Nghiêng trái', 'Nghiêng phải'].map((label, idx) => {
                  const localUri = profile.selfieUris?.[idx] || (idx === 0 ? profile.selfieUri : null);
                  const hasPhoto = Boolean(localUri || profile.selfieRemoteAvailable);
                  return (
                    <View key={label} style={{ flex: 1, borderRadius: 10, borderWidth: 1, borderColor: theme.border, overflow: 'hidden', backgroundColor: theme.input, padding: 3 }}>
                      {hasPhoto ? (
                        <EkycAuthImage
                          localUri={localUri}
                          remoteAvailable={profile.selfieRemoteAvailable}
                          side="selfie"
                          style={{ width: '100%', height: 90, borderRadius: 8 }}
                        />
                      ) : (
                        <View style={{ width: '100%', height: 90, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(148,163,184,0.1)', borderRadius: 8 }}>
                          <AppText color="placeholder" style={{ fontSize: 10 }} variant="caption">Chưa có ảnh</AppText>
                        </View>
                      )}
                      <AppText color="mutedForeground" style={{ fontSize: 10, textAlign: 'center', paddingVertical: 4, fontWeight: '600' }} variant="caption">
                        {label}
                      </AppText>
                    </View>
                  );
                })}
              </View>
              <View style={{ marginTop: 8 }}>
                <StepNavigationButtons
                  onBack={() => router.replace(getStepRoute('document-back'))}
                  onContinue={async () => {
                    await save(profile, 'review');
                    router.replace(getStepRoute('review'));
                  }}
                />
              </View>
            </InfoCard>
          ) : (
            <RealtimeFaceDetectionCamera
              error={error}
              loading={running}
              onCompleted={(photoUri, allUris, allBase64) => handleLivenessCompleted(profile, photoUri, allUris, allBase64)}
            />
          )}
        </EkycStepLayout>
      )}
    </EkycRouteShell>
  );
}

function FaceLivenessPreview({
  failureTitle,
  passed,
  score,
  message,
  uris,
  onContinue,
  onRetry,
}: {
  failureTitle?: string;
  passed: boolean;
  score: number | null;
  message?: string;
  uris: string[];
  onContinue: () => void;
  onRetry: () => void;
}) {
  const theme = useTheme();
  const scoreText = score === null ? 'Chưa có kết quả' : `${Math.round(score)}%`;

  return (
    <View style={styles.livenessPreview}>
      <View style={[styles.livenessResultCard, { backgroundColor: passed ? `${theme.success}12` : `${theme.destructive}12`, borderColor: passed ? theme.success : theme.destructive }]}>
        <CheckCircle2 color={passed ? theme.success : theme.destructive} size={28} />
        <View style={styles.livenessResultCopy}>
          <AppText style={{ color: passed ? theme.success : theme.destructive }} variant="bodyStrong">
            {passed ? 'Xác thực thành công' : failureTitle ?? 'Ảnh không rõ'}
          </AppText>
          <AppText color="mutedForeground" variant="caption">
            {message ?? `Độ khớp khuôn mặt với CCCD: ${scoreText}`}
          </AppText>
        </View>
      </View>

      <AppText variant="bodyStrong">3 ảnh khuôn mặt đã chụp</AppText>
      <View style={styles.livenessPhotoGrid}>
        {uris.slice(0, 3).map((uri, index) => (
          <View key={`${uri}-${index}`} style={[styles.livenessPhotoCard, { borderColor: theme.border }]}>
            <Image source={{ uri }} style={styles.livenessPhoto} />
            <AppText color="mutedForeground" style={styles.livenessPhotoLabel} variant="caption">
              {['Chính diện', 'Nghiêng trái', 'Nghiêng phải'][index]}
            </AppText>
          </View>
        ))}
      </View>

      {passed ? (
        <AppButton onPress={onContinue}>Tiếp tục</AppButton>
      ) : (
        <AppButton onPress={onRetry}>Chụp lại</AppButton>
      )}
    </View>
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
              backLabel="Quay lại màn hình chính"
              continueLabel="Gửi hồ sơ xác minh"
              disabled={!accepted || !isEkycComplete(profile)}
              onBack={() => router.replace(getStepRoute('introduction'))}
              onContinue={() => router.replace('/(ekyc)/submitting')}
            />
          </EkycStepLayout>
        );
      }}
    </EkycRouteShell>
  );
}

export function EkycSubmittingScreen() {
  const { profile, router, setProfile, syncAuthStatus } = useEkycContext();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const submit = useCallback(
    async (current: EkycProfile) => {
      try {
        const submitted = await ekycService.submitEkyc(current);
        setProfile(submitted);
        await syncAuthStatus(submitted.status);
        router.replace('/home');
      } catch {
        setError('Không thể gửi hồ sơ lúc này. Vui lòng thử lại.');
      }
    },
    [router, setProfile, syncAuthStatus],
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
      await syncAuthStatus(submitted.status);
      router.replace('/home');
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
  const { locale, t } = useI18n();
  if (!profile) return <EkycLoading />;
  return (
    <EkycStepLayout step="consent" title="Xác minh hoàn tất">
      <VerificationStatusCard message="Bạn đã có thể sử dụng các tính năng dành cho người vay và nhà đầu tư." title="Xác minh danh tính thành công" tone="success" />
      <InfoCard>
        <CheckCircle2 size={42} />
        <AppText variant="bodyStrong">{profile.fullName}</AppText>
        <AppText color="mutedForeground" variant="caption">
          Được duyệt lúc: {formatRelativeTime(
            profile.approvedAt,
            {
              hoursAgo: t('ekycDates.hoursAgo'),
              justNow: t('ekycDates.justNow'),
              minutesAgo: t('ekycDates.minutesAgo'),
              unknown: t('ekycDates.unknown'),
            },
            locale,
          )}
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
          router.replace(getStepRoute('introduction'));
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
          router.replace(getStepRoute('introduction'));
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
  cardHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginBottom: 4,
  },
  center: { textAlign: 'center' },
  compactFieldsList: {
    marginTop: 2,
  },
  compactLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  compactRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  compactValue: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    marginLeft: 12,
    textAlign: 'right',
  },
  ctaGradient: {
    alignItems: 'center',
    borderRadius: 13,
    flexDirection: 'row',
    height: 46,
    justifyContent: 'center',
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  ctaWrapper: {
    borderRadius: 13,
    marginVertical: 2,
    overflow: 'hidden',
  },
  dashedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
  },
  fields: { gap: 10 },
  infoCard: {
    borderRadius: 15,
    borderWidth: 1,
    gap: 6,
    padding: 12,
  },
  infoCardDesc: {
    lineHeight: 18,
  },
  infoCardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  livenessPhoto: {
    borderRadius: 10,
    height: 118,
    width: '100%',
  },
  livenessPhotoCard: {
    borderRadius: 11,
    borderWidth: 1,
    flex: 1,
    overflow: 'hidden',
    padding: 3,
  },
  livenessPhotoGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  livenessPhotoLabel: {
    fontSize: 10,
    paddingVertical: 6,
    textAlign: 'center',
  },
  livenessPreview: {
    gap: 14,
  },
  livenessResultCard: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    padding: 14,
  },
  livenessResultCopy: {
    flex: 1,
    gap: 3,
  },
  loading: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  readLabel: { textTransform: 'uppercase' },
  readRow: { gap: 2 },
  readValue: { minHeight: 22 },
  securityNote: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 8,
    marginTop: 0,
  },
  securityNoteText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
  },
});
