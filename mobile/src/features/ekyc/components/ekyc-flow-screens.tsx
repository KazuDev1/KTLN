import { modernBankingColors } from '@/theme/tokens';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Camera, CheckCircle2, Fingerprint, ShieldCheck } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Image, StyleSheet, TouchableOpacity, View } from 'react-native';

import { InfoCard } from '@/components/finance/finance-ui';
import { AppActionSheet } from '@/components/ui/app-action-sheet';
import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { IosSpokesSpinner } from '@/components/ui/smooth-refresh-header';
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
import { useAppTheme } from '@/theme/theme-provider';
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
      scrollable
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
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { t } = useI18n();

  return (
    <EkycRouteShell>
      {(profile) => (
        <EkycStepLayout
          onBack={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/(app)/(tabs)/profile');
            }
          }}
          scrollable
          step="introduction"
          subtitle={t('ui.auth.verificationLimitSubtitle')}
          title={t('ui.auth.identityVerification')}
        >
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
                  <Fingerprint color={isDark ? '#60A5FA' : modernBankingColors.primary} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                    {t('ui.ekyc.process')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
                    {t('ui.auth.verificationLimitSubtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 8 }} />

            <AppText color="mutedForeground" style={{ fontSize: 13, lineHeight: 19 }} variant="body">
              {t('ui.ekyc.identityEkycDescription', { minutes: 2 })}
            </AppText>
          </View>

          <EkycStepTimeline
            backDone={profile.backRemoteAvailable}
            backUri={profile.backDocumentUri}
            faceDone={profile.livenessCompleted}
            faceUri={profile.livenessCompleted ? profile.selfieUri : null}
            frontDone={profile.frontRemoteAvailable}
            frontUri={profile.frontDocumentUri}
          />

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
                {t('ui.ekyc.startEkycVerification')}
              </AppText>
            </LinearGradient>
          </TouchableOpacity>

          <View style={styles.securityNote}>
            <ShieldCheck color={theme.mutedForeground} size={16} />
            <AppText color="mutedForeground" style={styles.securityNoteText} variant="caption">
              {t('ui.ekyc.pciDssNote')}
            </AppText>
          </View>
        </EkycStepLayout>
      )}
    </EkycRouteShell>
  );
}

export function EkycDocumentFrontScreen() {
  const { t } = useI18n();
  return <DocumentCaptureScreen nextStep="document-back" side="front" step="document-front" title={t('ui.auth.documentFront')} />;
}

export function EkycDocumentBackScreen() {
  const { t } = useI18n();
  return <DocumentCaptureScreen nextStep="selfie-capture" side="back" step="document-back" title={t('ui.auth.documentBack')} />;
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
  const { t } = useI18n();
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
        subtitle={side === 'front' ? t('ui.ekyc.preparingFront') : t('ui.ekyc.preparingBack')}
        title={title}
      />
    );
  }

  return (
    <EkycRouteShell
      loadingFallback={
        <DocumentFrontLoadingScreen
          step={step}
          subtitle={side === 'front' ? t('ui.ekyc.preparingFront') : t('ui.ekyc.preparingBack')}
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
            : t('ui.ekyc.documentProcessError'),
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
              scrollable
              step={step}
        subtitle={side === 'front' ? t('ui.ekyc.documentStepFront') : t('ui.ekyc.documentStepBack')}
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
        title={side === 'front' ? t('ui.ekyc.documentInfoFront') : t('ui.ekyc.documentInfoBack')}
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
        continueLabel={side === 'back' ? t('ui.ekyc.verifyIdentity') : t('ui.auth.documentBack')}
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
  const { t } = useI18n();

  const extract = useCallback(
    async (current: EkycProfile) => {
      try {
        const extracted = await ekycService.extractDocumentData(current);
        setProfile(extracted);
        router.replace(getStepRoute('review'));
      } catch {
        setError(t('ui.ekyc.documentExtractionError'));
      }
    },
    [router, setProfile, t],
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
      setError(t('ui.ekyc.documentExtractionError'));
    }
  }

  if (!profile) return <EkycLoading />;
  return (
    <EkycStepLayout
      onBack={() => router.replace(getStepRoute('document-back'))}
      step="review"
      subtitle="Hệ thống AI đang đọc dữ liệu từ hai mặt CCCD."
      title="Đang trích xuất thông tin AI"
    >
      <View style={{ width: '100%', alignItems: 'center', paddingVertical: 24, gap: 12 }}>
        <IosSpokesSpinner size={40} />
        <AppText style={styles.center} variant="bodyStrong">
          Đang nhận diện AI OCR
        </AppText>
        <AppText color="mutedForeground" style={[styles.center, { fontSize: 13, maxWidth: 320 }]} variant="caption">
          Kiểm tra hình ảnh, trích xuất thông tin và đối chiếu định dạng tự động.
        </AppText>
        <ErrorMessage message={error ?? undefined} />
        {error ? <AppButton onPress={retryExtraction}>{t('ui.common.retry')}</AppButton> : null}
      </View>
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
  const { setProfile } = useEkycContext();
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const sessionRevision = useAuthStore((state) => state.sessionRevision);
  const extractionGeneration = useRef(0);
  const extractionScope = JSON.stringify([
    profile.id,
    profile.userId,
    profile.documentType,
    profile.frontDocumentUri,
    profile.backDocumentUri,
    profile.frontRemoteAvailable,
    profile.backRemoteAvailable,
    sessionRevision,
  ]);
  const [extractionState, setExtractionState] = useState({
    scope: extractionScope,
    active: false,
  });
  // Reset when scope changes, including A -> B -> A before B dispatches.
  if (extractionState.scope !== extractionScope) {
    setExtractionState({ scope: extractionScope, active: false });
  }
  const extracting = extractionState.scope === extractionScope && extractionState.active;

  // Keep request ownership separate: extracting itself reruns the recovery effect.
  useEffect(() => {
    extractionGeneration.current += 1;
    return () => {
      extractionGeneration.current += 1;
    };
  }, [extractionScope]);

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
      const timeout = setTimeout(() => {
        const generation = extractionGeneration.current;
        const snapshot = JSON.stringify(profile);
        const ownsRequest = () => {
          const auth = useAuthStore.getState();
          return (
            generation === extractionGeneration.current &&
            auth.sessionRevision === sessionRevision &&
            auth.currentUser?.id === profile.userId
          );
        };
        if (!ownsRequest()) return;
        setExtractionState({ scope: extractionScope, active: true });
        setExtractError(null);
        void ekycService
          .extractDocumentData(profile)
          .then((updated) => {
            // Equivalent store updates are safe; newer profile edits must win.
            if (
              ownsRequest() &&
              JSON.stringify(useEkycStore.getState().profile) === snapshot
            ) {
              setProfile(updated);
            }
          })
          .catch(() => {
            if (ownsRequest()) console.warn("Automatic document extraction failed");
          })
          .finally(() => {
            if (ownsRequest()) setExtractionState({ scope: extractionScope, active: false });
          });
      }, 0);
      return () => clearTimeout(timeout);
    }
  }, [canContinue, extracting, extractionScope, profile, sessionRevision, setProfile]);

  const formatGender = (g?: string | null) => {
    if (!g) return null;
    if (g === 'male' || g === 'MALE' || g === 'Nam') return 'Nam';
    if (g === 'female' || g === 'FEMALE' || g === 'Nữ') return 'Nữ';
    return g;
  };

  const fields: { label: string; value?: string | null }[] = [
    { label: t('ui.auth.fullName'), value: profile.fullName === 'Người dùng kiểm thử' ? null : profile.fullName },
    { label: t('ui.auth.dateOfBirth'), value: profile.dateOfBirth },
    { label: t('ui.ekyc.gender'), value: formatGender(profile.gender) },
    { label: t('ui.ekyc.nationality'), value: profile.nationality || t('ui.ekyc.vietnam') },
    { label: t('ui.ekyc.citizenIdShort'), value: cleanId || profile.citizenId },
    { label: t('ui.ekyc.issueDate'), value: profile.citizenIdIssuedDate },
    { label: t('ui.ekyc.issuePlace'), value: profile.citizenIdIssuedPlace },
    { label: t('ui.auth.permanentAddress'), value: profile.permanentAddress },
  ];

  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const dashedBorderColor = isDark ? '#4B5563' : '#9CA3AF';

  return (
    <EkycStepLayout
      step="review"
      subtitle={t('ui.ekyc.reviewSubtitle')}
      title={t('ui.ekyc.reviewTitle')}
      onBack={onBack}
    >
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
                {t('ui.ekyc.reviewTitle')}
              </AppText>
              <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
                {t('ui.ekyc.reviewSubtitle')}
              </AppText>
            </View>
          </View>
        </View>

        <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

        {fields.map((field, idx) => (
          <View key={field.label}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 32,
                paddingVertical: 5.5,
              }}
            >
              <AppText color="mutedForeground" style={{ fontSize: 13 }} variant="body">
                {field.label}
              </AppText>
              <AppText
                style={{
                  color: field.value ? theme.foreground : modernBankingColors.textMuted,
                  fontSize: 13,
                  fontWeight: '600',
                  flex: 1,
                  textAlign: 'right',
                  marginLeft: 16,
                }}
                numberOfLines={2}
                variant="bodyStrong"
              >
                {field.value || 'Chưa nhận diện'}
              </AppText>
            </View>
            {idx < fields.length - 1 ? (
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

      <ErrorMessage message={extractError ?? undefined} />

      <StepNavigationButtons
        backLabel="Quay lại"
        continueLabel="Tiếp tục"
        disabled={!canContinue}
        loading={saving}
        onBack={onBack}
        onContinue={async () => {
          setSaving(true);
          try {
            await onContinue(profile);
          } finally {
            setSaving(false);
          }
        }}
      />
    </EkycStepLayout>
  );
}

export function EkycSelfieCaptureScreen() {
  const { profile, router, save } = useEkycContext();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { t } = useI18n();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [verifiedProfile, setVerifiedProfile] = useState<{
    passed: boolean;
    score: number | null;
    message?: string;
    uris: string[];
  } | null>(null);

  const handleLivenessCompleted = async (
    currentProfile: EkycProfile,
    primaryUri: string,
    allUris?: string[],
    allBase64?: string[],
  ) => {
    setRunning(true);
    setError(undefined);
    try {
      const selfieUris = allUris && allUris.length > 0 ? allUris : [primaryUri];
      const res = await ekycService.submitSelfie(
        {
          ...currentProfile,
          selfieUri: primaryUri,
          selfieUris,
        },
        allBase64,
      );
      const passed = isLivenessVerified(res.result);
      const score = res.result.faceMatchScore ?? null;
      setVerifiedProfile({
        passed,
        score,
        uris: selfieUris,
        message: passed ? undefined : t('ui.ekyc.photoUnclear') || 'Ảnh chụp chưa đạt yêu cầu',
      });
      if (passed) {
        await save(res.profile, 'selfie-capture');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Lỗi xác thực khuôn mặt');
    } finally {
      setRunning(false);
    }
  };

  return (
    <EkycRouteShell>
      {(currentProfile) => (
        <EkycStepLayout
          onBack={() => router.replace(getStepRoute('document-back'))}
          scrollable={true}
          step="selfie-capture"
          subtitle="Vui lòng thực hiện các cử động theo hướng dẫn trên màn hình"
          title="Xác thực khuôn mặt"
        >
          {verifiedProfile ? (
            <FaceLivenessPreview
              failureTitle="Ảnh chụp chưa đạt yêu cầu"
              message={verifiedProfile.message}
              onContinue={async () => {
                router.replace(getStepRoute('review'));
              }}
              onRetry={() => {
                setVerifiedProfile(null);
              }}
              passed={verifiedProfile.passed}
              score={verifiedProfile.score}
              uris={verifiedProfile.uris}
            />
          ) : currentProfile.livenessCompleted ? (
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
                    <Camera color={isDark ? '#60A5FA' : modernBankingColors.primary} size={16} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                      {t('ui.ekyc.verifiedFacePhoto')}
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
                      Ảnh chụp chân dung 3 góc độ đã ghi nhận
                    </AppText>
                  </View>
                </View>
              </View>

              <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 10 }} />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                {['Chính diện', 'Nghiêng trái', 'Nghiêng phải'].map((label, idx) => {
                  const localUri = currentProfile.selfieUris?.[idx] || (idx === 0 ? currentProfile.selfieUri : null);
                  const hasPhoto = Boolean(localUri || currentProfile.selfieRemoteAvailable);
                  return (
                    <View key={label} style={{ flex: 1, borderRadius: 10, borderWidth: 1, borderColor: theme.border, overflow: 'hidden', backgroundColor: theme.input, padding: 3 }}>
                      {hasPhoto ? (
                        <EkycAuthImage
                          localUri={localUri}
                          remoteAvailable={currentProfile.selfieRemoteAvailable}
                          side="selfie"
                          style={{ width: '100%', height: 90, borderRadius: 8 }}
                        />
                      ) : (
                        <View style={{ width: '100%', height: 90, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(148,163,184,0.1)', borderRadius: 8 }}>
                          <AppText color="placeholder" style={{ fontSize: 13 }} variant="caption">{t('ui.ekyc.noImage')}</AppText>
                        </View>
                      )}
                      <AppText color="mutedForeground" style={{ fontSize: 13, textAlign: 'center', paddingVertical: 4, fontWeight: '600' }} variant="caption">
                        {label}
                      </AppText>
                    </View>
                  );
                })}
              </View>

              <View style={{ marginTop: 16 }}>
                <StepNavigationButtons
                  onBack={() => router.replace(getStepRoute('document-back'))}
                  onContinue={async () => {
                    await save(currentProfile, 'review');
                    router.replace(getStepRoute('review'));
                  }}
                />
              </View>
            </View>
          ) : (
            <RealtimeFaceDetectionCamera
              error={error}
              loading={running}
              onCompleted={(photoUri, allUris, allBase64) => handleLivenessCompleted(currentProfile, photoUri, allUris, allBase64)}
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
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const scoreText = score === null ? 'Không xác định' : `${Math.round(score)}%`;

  return (
    <View style={{ gap: 14 }}>
      {/* Flat status header matching profile style */}
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          marginBottom: 2,
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: passed
                ? (isDark ? 'rgba(34, 197, 94, 0.15)' : '#DCFCE7')
                : (isDark ? 'rgba(239, 68, 68, 0.15)' : modernBankingColors.errorBackground),
              borderRadius: 8,
              height: 32,
              justifyContent: 'center',
              marginRight: 9,
              width: 32,
            }}
          >
            <CheckCircle2 color={passed ? (isDark ? '#4ADE80' : '#16A34A') : (isDark ? '#F87171' : modernBankingColors.error)} size={16} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText style={{ color: passed ? theme.success : theme.destructive, fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
              {passed ? 'Xác thực thành công' : failureTitle ?? 'Ảnh chụp chưa đạt yêu cầu'}
            </AppText>
            <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
              {message ?? `Độ khớp khuôn mặt: ${scoreText}`}
            </AppText>
          </View>
        </View>
      </View>

      <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 8 }} />

      <AppText style={{ fontSize: 14, fontWeight: '600', marginBottom: 6 }} variant="bodyStrong">
        Ảnh chụp chân dung 3 góc độ
      </AppText>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {uris.slice(0, 3).map((uri, index) => (
          <View key={`${uri}-${index}`} style={{ flex: 1, borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: theme.border, backgroundColor: theme.input }}>
            <Image source={{ uri }} style={{ height: 100, width: '100%' }} />
            <AppText color="mutedForeground" style={{ fontSize: 13, paddingVertical: 4, textAlign: 'center', fontWeight: '500' }} variant="caption">
              {['Chính diện', 'Nghiêng trái', 'Nghiêng phải'][index]}
            </AppText>
          </View>
        ))}
      </View>

      <View style={{ marginTop: 12 }}>
        {passed ? (
          <AppButton onPress={onContinue}>Tiếp tục</AppButton>
        ) : (
          <AppButton onPress={onRetry}>Chụp lại</AppButton>
        )}
      </View>
    </View>
  );
}

export function EkycConsentScreen() {
  const { router, save, setProfile, syncAuthStatus } = useEkycContext();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { t } = useI18n();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();

  return (
    <EkycRouteShell>
      {(profile) => {
        const accepted = profile.termsAccepted && profile.dataProcessingAccepted && profile.truthfulDeclarationAccepted;
        const update = (key: 'termsAccepted' | 'dataProcessingAccepted' | 'truthfulDeclarationAccepted') =>
          save({ ...profile, [key]: !profile[key] }, 'consent');

        const handleCompleteVerification = async () => {
          setSubmitting(true);
          setError(undefined);
          try {
            const verified = await ekycService.submitEkyc(profile);
            setProfile(verified);
            await syncAuthStatus(verified.status);
            if (verified.status === 'approved') {
              router.replace('/(ekyc)/approved');
            } else {
              router.replace('/(ekyc)/rejected');
            }
          } catch {
            setError(t('ui.ekyc.verificationCompleteError'));
          } finally {
            setSubmitting(false);
          }
        };

        return (
          <EkycStepLayout onBack={() => router.replace(getStepRoute('review'))} step="consent" subtitle={t('ui.ekyc.consentSubtitle')} title={t('ui.ekyc.consentTitle')}>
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
                      Điều khoản & Cam kết
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
                      Xác thực thông tin định danh và bảo mật
                    </AppText>
                  </View>
                </View>
              </View>

              <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 8 }} />

              <AppText color="mutedForeground" style={{ fontSize: 13, lineHeight: 19, marginBottom: 12 }} variant="caption">
                {t('ui.ekyc.consentDescription')}
              </AppText>

              <View style={{ gap: 8 }}>
                <ConsentCheckbox checked={profile.termsAccepted} label={t('ui.ekyc.consentIdentity')} onPress={() => update('termsAccepted')} />
                <ConsentCheckbox checked={profile.dataProcessingAccepted} label={t('ui.ekyc.consentProcessing')} onPress={() => update('dataProcessingAccepted')} />
                <ConsentCheckbox checked={profile.truthfulDeclarationAccepted} label={t('ui.ekyc.consentTruthful')} onPress={() => update('truthfulDeclarationAccepted')} />
              </View>
            </View>
            <ErrorMessage message={error} />
            <StepNavigationButtons
              backLabel={t('ui.ekyc.backToMain')}
              continueLabel={t('ui.ekyc.finishVerification')}
              disabled={!accepted || !isEkycComplete(profile)}
              loading={submitting}
              onBack={() => router.replace(getStepRoute('introduction'))}
              onContinue={handleCompleteVerification}
            />
          </EkycStepLayout>
        );
      }}
    </EkycRouteShell>
  );
}

export function EkycApprovedScreen() {
  const { profile, router, syncAuthStatus } = useEkycContext();
  const theme = useTheme();
  const { locale, t } = useI18n();
  if (!profile) return <EkycLoading />;
  return (
    <EkycStepLayout
      onBack={() => router.replace('/home')}
      step="consent"
      title={t('ui.ekyc.verificationComplete')}
    >
      <VerificationStatusCard message={t('ui.ekyc.investBorrowAvailable')} title={t('ui.ekyc.verificationSuccessTitle')} tone="success" />
      <View style={{ width: '100%', alignItems: 'center', paddingVertical: 18, gap: 8 }}>
        <CheckCircle2 color={theme.success} size={48} />
        <AppText style={{ fontSize: 16, fontWeight: '700' }} variant="bodyStrong">{profile.fullName}</AppText>
        <AppText color="mutedForeground" style={{ fontSize: 13 }} variant="caption">
          {t('ui.ekyc.approvedAt')} {formatRelativeTime(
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
      </View>
      <AppButton
        onPress={async () => {
          await syncAuthStatus('approved');
          router.replace('/home');
        }}
      >
        {t('ui.auth.goHome')}
      </AppButton>
    </EkycStepLayout>
  );
}

export function EkycRejectedScreen() {
  const { currentUser, profile, router, setProfile, syncAuthStatus } = useEkycContext();
  const { t } = useI18n();
  if (!profile || !currentUser) return <EkycLoading />;
  return (
    <EkycStepLayout
      onBack={() => {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/(app)/(tabs)/profile');
        }
      }}
      step="consent"
      title={t('ui.ekyc.verificationRejectedTitle')}
    >
      <RejectionReasonCard reason={profile.rejectionReason ?? t('ui.ekyc.verificationRejectedDefault')} />
      <AppButton
        onPress={async () => {
          const reset = await ekycService.resetEkycFlow(currentUser);
          setProfile(reset);
          await syncAuthStatus('in_progress');
          router.replace(getStepRoute('introduction'));
        }}
      >
        {t('ui.ekyc.retryVerification')}
      </AppButton>
    </EkycStepLayout>
  );
}

export function EkycExpiredScreen() {
  const { currentUser, profile, router, setProfile, syncAuthStatus } = useEkycContext();
  const { t } = useI18n();
  if (!profile || !currentUser) return <EkycLoading />;
  return (
    <EkycStepLayout
      onBack={() => {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/(app)/(tabs)/profile');
        }
      }}
      step="introduction"
      title={t('ui.ekyc.verificationExpiredTitle')}
    >
      <VerificationStatusCard message={t('ui.ekyc.verificationExpiredMessage')} title={t('ui.ekyc.needsVerificationAgain')} tone="warning" />
      <AppButton
        onPress={async () => {
          const reset = await ekycService.resetEkycFlow(currentUser);
          setProfile(reset);
          await syncAuthStatus('in_progress');
          router.replace(getStepRoute('introduction'));
        }}
      >
        {t('ui.ekyc.startAgain')}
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
    fontSize: 13,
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
    fontSize: 13,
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
    color: modernBankingColors.white,
    fontSize: 13,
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
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
    padding: 12,
  },
  infoCardDesc: {
    lineHeight: 19,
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
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flex: 1,
    overflow: 'hidden',
    padding: 3,
  },
  livenessPhotoGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  livenessPhotoLabel: {
    fontSize: 13,
    paddingVertical: 6,
    textAlign: 'center',
  },
  livenessPreview: {
    gap: 14,
  },
  livenessResultCard: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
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
    fontSize: 13,
    lineHeight: 19,
  },
});
