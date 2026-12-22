import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { Redirect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { CheckCircle2, Fingerprint, ShieldCheck } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

import { AppActionSheet } from '@/components/ui/app-action-sheet';
import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { useToast } from '@/components/ui/toast';
import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { ekycService, isLivenessVerified } from '@/features/ekyc/api/ekyc.api';
import { EkycAuthImage } from '@/features/ekyc/components/ekyc-auth-image';
import {
DocumentCaptureFrame,
DocumentCaptureSkeleton,
EkycStepLayout,
EkycStepTimeline,
RealtimeFaceDetectionCamera,
RejectionReasonCard,
StepNavigationButtons,
VerificationStatusCard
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
  const sessionRevision = useAuthStore((state) => state.sessionRevision);
  const setCurrentUser = useAuthStore((state) => state.setCurrentUser);
  const router = useRouter();

  async function save(next: EkycProfile, step?: EkycStep) {
    const saved = await ekycService.saveEkycDraft(next, step);
    setProfile(saved);
    return saved;
  }

  async function syncAuthStatus(status: EkycStatus) {
    const isCurrent = () => useAuthStore.getState().sessionRevision === sessionRevision;
    if (!currentUser || !isCurrent()) throw new Error('AUTH_SESSION_CHANGED');
    const user = await authService.updateEkycStatus(status, currentUser.id);
    if (!isCurrent()) throw new Error('AUTH_SESSION_CHANGED');
    setCurrentUser(user);
  }

  return { currentUser, profile, router, save, setProfile, syncAuthStatus };
}

function EkycLoading() {
  return <DocumentCaptureSkeleton />;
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
  const { router, save, setProfile } = useEkycContext();
  const [sourceSide, setSourceSide] = useState<'front' | 'back' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [capturingFace, setCapturingFace] = useState(false);
  const [verifiedProfile, setVerifiedProfile] = useState<EkycProfile | null>(null);
  const lock = useRef(false);

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (cause) {
      if (!(cause instanceof Error && cause.message === 'EKYC_CAPTURE_CANCELLED')) {
        setError(cause instanceof Error ? cause.message : 'Không thể xác thực. Vui lòng thử lại.');
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <EkycRouteShell>
      {(profile) => {
        const imagesReady = profile.frontRemoteAvailable && profile.backRemoteAvailable;
        const documentsVerified = imagesReady && verifiedProfile === profile;
        const capture = (source: 'camera' | 'gallery') => {
          const side = sourceSide;
          setSourceSide(null);
          if (!side) return;
          void run(async () => {
            const updated = side === 'front'
              ? await ekycService.uploadDocumentFront(profile, source)
              : await ekycService.uploadDocumentBack(profile, source);
            setVerifiedProfile(null);
            setProfile({ ...updated, ocrCompleted: false, livenessCompleted: false });
          });
        };

        return (
          <EkycStepLayout
            onBack={() => {
              if (lock.current) return;
              if (capturingFace) setCapturingFace(false);
              else router.replace(getStepRoute('introduction'));
            }}
            step="document-front"
            title="Xác thực CCCD"
            subtitle={capturingFace ? 'Xác thực khuôn mặt' : ''}
          >
            {capturingFace ? (
              <RealtimeFaceDetectionCamera
                error={error}
                loading={busy}
                onCompleted={(uri, uris, base64) => run(async () => {
                  const result = await ekycService.submitSelfie({ ...profile, selfieUri: uri, selfieUris: uris?.length ? uris : [uri] }, base64);
                  if (!isLivenessVerified(result.result)) {
                    throw new Error('Xác thực khuôn mặt chưa thành công. Vui lòng thử lại.');
                  }
                  await save(result.profile, 'review');
                  router.replace(getStepRoute('review'));
                })}
              />
            ) : (
              <>
                {(['front', 'back'] as const).map((side) => (
                  <DocumentCaptureFrame
                    key={side}
                    side={side}
                    uri={side === 'front' ? profile.frontDocumentUri : profile.backDocumentUri}
                    remoteAvailable={side === 'front' ? profile.frontRemoteAvailable : profile.backRemoteAvailable}
                    verified={documentsVerified}
                    loading={busy}
                    onSelectSource={() => { if (!lock.current) setSourceSide(side); }}
                  />
                ))}
                <ErrorMessage message={error} />
                <StepNavigationButtons
                  continueLabel={documentsVerified ? 'Xác thực khuôn mặt' : 'Xác thực CCCD'}
                  disabled={!imagesReady || busy}
                  loading={busy}
                  onContinue={() => {
                    if (!imagesReady || lock.current) return;
                    if (documentsVerified) {
                      setError(undefined);
                      setCapturingFace(true);
                      return;
                    }
                    return run(async () => {
                      const verified = await ekycService.extractDocumentData(profile, { requireFreshIdentity: true });
                      setVerifiedProfile(await save(verified, 'document-front'));
                    });
                  }}
                />
                <AppActionSheet
                  actions={[
                    { id: 'camera', label: 'Camera máy', description: 'Chụp bằng camera', illustration: require('@/assets/illustrations/upload_camera.png'), onPress: () => capture('camera') },
                    { id: 'gallery', label: 'Thư viện ảnh', description: 'Chọn ảnh trong máy', illustration: require('@/assets/illustrations/upload_gallery.png'), onPress: () => capture('gallery') },
                  ]}
                  title="Chọn nguồn ảnh"
                  description="Tải ảnh CCCD an toàn"
                  onClose={() => setSourceSide(null)}
                  visible={sourceSide !== null}
                />
              </>
            )}
          </EkycStepLayout>
        );
      }}
    </EkycRouteShell>
  );
}

export function EkycDocumentBackScreen() {
  return <Redirect href={getStepRoute('document-front')} />;
}


export function EkycReviewScreen() {
  const { router } = useEkycContext();
  return (
    <EkycRouteShell>
      {(profile) => !profile.livenessCompleted ? (
        <Redirect href={getStepRoute('document-front')} />
      ) : (
        <OcrReviewForm
          key={`${profile.id}-${profile.ocrCompleted}`}
          onBack={() => router.replace(getStepRoute('document-front'))}
          profile={profile}
        />
      )}
    </EkycRouteShell>
  );
}

function OcrReviewForm({
  profile,
  onBack,
}: {
  profile: EkycProfile;
  onBack?: () => void;
}) {
  const theme = useTheme();
  const { setProfile } = useEkycContext();
  const { t } = useI18n();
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
    { label: 'Địa chỉ cư trú', value: profile.currentAddress },
  ];

  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const dashedBorderColor = isDark ? '#4B5563' : '#9CA3AF';

  return (
    <EkycStepLayout
      step="review"
      subtitle=""
      title="Thông tin CCCD"
      onBack={onBack}
    >
      <View
        style={{
          backgroundColor: theme.surface,
          borderColor: theme.border,
          borderRadius: 12,
          borderWidth: 1,
          paddingHorizontal: 14,
          paddingVertical: 12,
          width: '100%',
        }}
      >
        <View
          style={{
            alignItems: 'center',
            flexDirection: 'row',
            marginBottom: 10,
          }}
        >
          <View
            style={{
              alignItems: 'center',
              backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
              borderRadius: 8,
              height: 32,
              justifyContent: 'center',
              marginRight: 10,
              width: 32,
            }}
          >
            <ShieldCheck color={isDark ? '#60A5FA' : modernBankingColors.primary} size={16} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText style={{ fontSize: 14.5, fontWeight: '700' }} variant="bodyStrong">
              {t('ui.ekyc.reviewTitle')}
            </AppText>
            <AppText color="mutedForeground" style={{ fontSize: 12.5, marginTop: 1 }} variant="caption">
              {t('ui.ekyc.reviewSubtitle')}
            </AppText>
          </View>
        </View>

        <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

        {fields
          .filter((field) => !(field.label === 'Địa chỉ cư trú' && !field.value))
          .map((field, idx, visibleFields) => (
            <View key={field.label}>
              <View
                style={{
                  alignItems: 'center',
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  paddingVertical: 7,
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
                  {field.value || '—'}
                </AppText>
              </View>
              {idx < visibleFields.length - 1 ? (
                <View
                  style={{
                    borderBottomColor: theme.border,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                  }}
                />
              ) : null}
            </View>
          ))}
      </View>

      <ErrorMessage message={extractError ?? undefined} />

      <View
        style={{
          backgroundColor: theme.surface,
          borderColor: theme.border,
          borderRadius: 12,
          borderWidth: 1,
          gap: 10,
          padding: 12,
          width: '100%',
        }}
      >
        <AppText style={{ fontSize: 13.5, fontWeight: '700' }} variant="bodyStrong">
          Ảnh xác thực
        </AppText>
        <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
          {(['front', 'back', 'selfie'] as const).map((side) => (
            <View key={side} style={{ flex: 1, gap: 4 }}>
              <EkycAuthImage
                side={side}
                localUri={side === 'front' ? profile.frontDocumentUri : side === 'back' ? profile.backDocumentUri : profile.selfieUri}
                remoteAvailable={side === 'front' ? profile.frontRemoteAvailable : side === 'back' ? profile.backRemoteAvailable : profile.selfieRemoteAvailable}
                style={{ width: '100%', height: 86, borderRadius: 8 }}
              />
              <AppText color="mutedForeground" style={{ fontSize: 12, textAlign: 'center' }} variant="caption">
                {side === 'front' ? 'Mặt trước' : side === 'back' ? 'Mặt sau' : 'Khuôn mặt'}
              </AppText>
            </View>
          ))}
        </View>
      </View>
      <EkycConsentForm identityReady={canContinue} />
    </EkycStepLayout>
  );
}

export function EkycSelfieCaptureScreen() {
  return <Redirect href={getStepRoute('document-front')} />;
}

export function EkycConsentScreen() {
  return <Redirect href={getStepRoute('review')} />;
}

function EkycConsentForm({ identityReady }: { identityReady: boolean }) {
  const toast = useToast();
  const { router, setProfile, syncAuthStatus } = useEkycContext();
  const { t } = useI18n();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>();

  return (
    <EkycRouteShell>
      {(profile) => {
        const profileWithConsent = {
          ...profile,
          termsAccepted: true,
          dataProcessingAccepted: true,
          truthfulDeclarationAccepted: true,
        };

        const handleCompleteVerification = async () => {
          setSubmitting(true);
          setError(undefined);
          try {
            const verified = await ekycService.submitEkyc(profileWithConsent);
            setProfile(verified);
            await syncAuthStatus(verified.status);
            if (verified.status === 'pending_review') {
              router.replace('/home');
              toast.showSuccess({ message: t('ui.auth.ekycPendingReview') });
              return;
            }
            router.replace(getEkycRoute(verified));
          } catch {
            setError(t('ui.ekyc.verificationCompleteError'));
          } finally {
            setSubmitting(false);
          }
        };

        return (
          <>
            <ErrorMessage message={error} />
            <StepNavigationButtons
              continueLabel={t('ui.ekyc.finishVerification')}
              disabled={!identityReady || !isEkycComplete(profileWithConsent)}
              loading={submitting}
              onContinue={handleCompleteVerification}
            />
          </>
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
  if (profile.status === 'pending_review') return <Redirect href={getEkycRoute(profile)} />;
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
    borderRadius: cardLayout.radius,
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
    borderRadius: cardLayout.radius,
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
    borderRadius: cardLayout.radius,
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
