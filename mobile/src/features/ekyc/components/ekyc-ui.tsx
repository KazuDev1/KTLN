import {
  ActivityIndicator,
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Barcode,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  Contact,
  FileImage,
  Fingerprint,
  Globe,
  Home,
  IdCard,
  Info,
  FileText,
  MapPin,
  RefreshCw,
  Scan,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react-native';
import { cloneElement, ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { EkycAuthImage } from '@/features/ekyc/components/ekyc-auth-image';
import { EkycProfile, EkycStep, EKYC_STEPS } from '@/features/ekyc/types/ekyc.types';
import { useTheme } from '@/hooks/use-theme';
import { maxFormWidth, radii, spacing } from '@/theme/tokens';

const stepLabels: Record<EkycStep, string> = {
  introduction: 'Giới thiệu',
  'document-front': 'Mặt trước',
  'document-back': 'Mặt sau',
  review: 'Xác nhận',
  'selfie-capture': 'Khuôn mặt',
  consent: 'Đồng ý',
};

export function EkycStepLayout({
  children,
  step,
  title = 'Xác thực danh tính',
  subtitle = 'Nâng cấp giới hạn giao dịch lên 500 triệu/tháng',
  onBack,
  scrollable = true,
}: {
  children: ReactNode;
  step: EkycStep;
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  scrollable?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.page, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      {/* Header exact match to image design extending to top edge */}
      <View style={styles.heroHeaderWrap}>
        <LinearGradient
          colors={[theme.primary, `${theme.primary}D8`]}
          end={{ x: 0, y: 1 }}
          start={{ x: 0, y: 0 }}
          style={[styles.heroGradient, { paddingTop: Math.max(insets.top, 12) + 6 }]}
        >
          <View style={styles.headerBar}>
            {onBack ? (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={onBack}
                style={styles.whiteBackBtn}
              >
                <ArrowLeft color={theme.primary} size={18} />
              </TouchableOpacity>
            ) : null}
            <View style={styles.headerTitleWrap}>
              <AppText style={styles.heroTitleText} variant="title">
                {title}
              </AppText>
              <AppText style={styles.heroSubtitleText} variant="caption">
                {subtitle}
              </AppText>
            </View>
          </View>
        </LinearGradient>
      </View>

        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.page}>
          {scrollable ? (
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.compactContent}>{children}</View>
            </ScrollView>
          ) : (
            <View style={styles.noScrollContent}>
              <View style={styles.compactContent}>{children}</View>
            </View>
          )}
        </KeyboardAvoidingView>
      </View>
  );
}

export function EkycStepTimeline({
  frontDone,
  backDone,
  faceDone,
  frontUri,
  backUri,
  faceUri,
}: {
  frontDone?: boolean;
  backDone?: boolean;
  faceDone?: boolean;
  frontUri?: string | null;
  backUri?: string | null;
  faceUri?: string | null;
}) {
  const theme = useTheme();
  const steps = [
    {
      done: Boolean(frontDone),
      icon: <Smartphone color={theme.primary} size={18} />,
      id: 1,
      subtitle: frontDone ? 'Đã tải lên ảnh mặt trước' : 'Chụp hoặc tải ảnh mặt trước thẻ CCCD',
      title: 'Mặt trước CCCD',
      uri: frontUri,
      remoteAvailable: Boolean(frontDone && !frontUri),
      side: 'front' as const,
    },
    {
      done: Boolean(backDone),
      icon: <Barcode color={theme.primary} size={18} />,
      id: 2,
      subtitle: backDone ? 'Đã tải lên ảnh mặt sau' : 'Chụp mặt sau có mã vạch / mã QR chip',
      title: 'Mặt sau CCCD',
      uri: backUri,
      remoteAvailable: Boolean(backDone && !backUri),
      side: 'back' as const,
    },
    {
      done: Boolean(faceDone),
      icon: <User color={theme.primary} size={18} />,
      id: 3,
      subtitle: faceDone ? 'Đã xác thực khuôn mặt' : 'Chụp selfie để đối chiếu với ảnh thẻ',
      title: 'Xác thực khuôn mặt',
      uri: faceUri,
      remoteAvailable: Boolean(faceDone && !faceUri),
      side: 'selfie' as const,
    },
  ];

  return (
    <View style={[styles.timelineCard, { backgroundColor: theme.input, borderColor: theme.border }]}>
      <AppText color="mutedForeground" style={styles.timelineCardTitle} variant="caption">
        CÁC BƯỚC THỰC HIỆN
      </AppText>
      {steps.map((step, idx) => (
        <View key={step.id} style={styles.timelineRow}>
          <View style={styles.timelineTrack}>
            <View style={[styles.stepCircleNumber, step.done && { backgroundColor: theme.success, borderColor: theme.success }]}>
              {step.done ? (
                <Check color="#FFF" size={12} />
              ) : (
                <AppText style={[styles.stepNumberText, { color: theme.primary }]} variant="caption">
                  {step.id}
                </AppText>
              )}
            </View>
            {idx < steps.length - 1 ? (
              <View style={[styles.timelineLine, step.done && { backgroundColor: theme.success }]} />
            ) : null}
          </View>

          {step.uri || step.remoteAvailable ? (
            <View style={styles.stepThumbWrapper}>
              <EkycAuthImage
                localUri={step.uri ?? null}
                remoteAvailable={step.remoteAvailable}
                side={step.side}
                style={styles.stepThumbImage}
              />
              <View style={[styles.stepThumbBadge, { backgroundColor: theme.success }]}>
                <Check color="#FFF" size={9} />
              </View>
            </View>
          ) : (
            <View style={[styles.stepIconBox, { backgroundColor: `${theme.primary}12` }]}>
              {step.icon}
            </View>
          )}

          <View style={styles.stepTextContent}>
            <AppText style={[styles.stepTitle, step.done && { color: theme.success }]} variant="bodyStrong">
              {step.title}
            </AppText>
            <AppText color="mutedForeground" style={styles.stepSubtitle} variant="caption">
              {step.subtitle}
            </AppText>
          </View>
        </View>
      ))}
    </View>
  );
}

export function DocumentCaptureFrame({
  side,
  uri,
  remoteAvailable,
  onSelectSource,
  loading,
  compact = false,
}: {
  side: 'front' | 'back';
  uri: string | null;
  remoteAvailable: boolean;
  onSelectSource: () => void;
  loading?: boolean;
  compact?: boolean;
}) {
  const theme = useTheme();
  const hasImage = Boolean(uri || remoteAvailable);
  const uploadConfirmed = remoteAvailable;

  return (
    <View style={styles.captureWrap}>
      <View
        style={[
          styles.uploadCard,
          compact && styles.uploadCardCompact,
          { backgroundColor: theme.input, borderColor: hasImage ? theme.success : theme.border },
        ]}
      >
        <View style={styles.uploadCardHeader}>
          <View style={[styles.stepBadge, { backgroundColor: `${theme.primary}15` }]}>
            <AppText style={[styles.stepBadgeText, { color: theme.primary }]} variant="caption">
              {side === 'front' ? '01' : '02'}
            </AppText>
          </View>
          <View style={styles.grow}>
            <AppText style={styles.captureTitleCompact} variant="bodyStrong">
              {side === 'front' ? 'Mặt trước CCCD' : 'Mặt sau CCCD'}
            </AppText>
            <AppText
              color="mutedForeground"
              numberOfLines={1}
              style={styles.captureSubtitleCompact}
              variant="caption"
            >
              CCCD gắn chip còn hạn
            </AppText>
          </View>
          {uploadConfirmed ? (
            <View style={[styles.successBadge, { backgroundColor: `${theme.success}18`, borderColor: theme.success }]}>
              <Check color={theme.success} size={12} />
              <AppText style={{ color: theme.success }} variant="caption">
                Hoàn tất
              </AppText>
            </View>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={loading ? undefined : onSelectSource}
          style={[
            styles.uploadZone,
            compact && styles.uploadZoneCompact,
            hasImage ? styles.uploadZoneActive : styles.uploadZoneEmpty,
            { borderColor: hasImage ? theme.success : theme.border },
          ]}
        >
          {hasImage ? (
            <View style={[styles.imageWrapper, compact && styles.imageWrapperCompact]}>
              <EkycAuthImage
                localUri={uri}
                remoteAvailable={remoteAvailable}
                side={side === 'front' ? 'front' : 'back'}
                style={styles.cardImage}
              />
              {loading ? (
                <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(255,255,255,0.7)', alignItems: 'center', justifyContent: 'center', zIndex: 10 }]}>
                  <ActivityIndicator color={theme.primary} size="large" />
                </View>
              ) : (
                <>
                  <LinearGradient colors={['transparent', 'rgba(15,23,42,0.7)']} style={styles.imageOverlay}>
                    <View style={styles.retakeRow}>
                      <View style={styles.retakeBtn}>
                        <RefreshCw color="#FFF" size={13} />
                        <AppText style={styles.retakeBtnText} variant="caption">
                          Chụp lại
                        </AppText>
                      </View>
                    </View>
                  </LinearGradient>
                  <View style={[styles.imageSuccessBadge, { backgroundColor: theme.background }]}>
                    <CheckCircle2 color={theme.success} size={18} />
                  </View>
                </>
              )}
            </View>
          ) : loading ? (
            <View style={[styles.processingOverlay, { backgroundColor: theme.background }]}>
              <View style={styles.skeletonCaptureIcon} />
              <View style={styles.skeletonCaptureCopy}>
                <View
                  style={[
                    styles.skeletonLine,
                    styles.skeletonTextLineMd,
                    { backgroundColor: 'rgba(148,163,184,0.22)' },
                  ]}
                />
                <View
                  style={[
                    styles.skeletonLine,
                    styles.skeletonTextLineSm,
                    { backgroundColor: 'rgba(148,163,184,0.16)' },
                  ]}
                />
              </View>
            </View>
          ) : (
            <View style={styles.placeholder}>
              <View style={[styles.placeholderIcon, { borderColor: `${theme.primary}40` }]}>
                <IdCard color={theme.primary} size={26} />
              </View>
              <AppText style={styles.center} variant="bodyStrong">
                Chạm để chọn nguồn ảnh
              </AppText>
              <AppText color="mutedForeground" style={styles.center} variant="caption">
                Ảnh rõ nét, không bị lóa sáng
              </AppText>

              {/* Corner Frame Guides */}
              <View style={styles.frameGuide}>
                <View style={[styles.corner, styles.cornerTL, { borderColor: theme.primary }]} />
                <View style={[styles.corner, styles.cornerTR, { borderColor: theme.primary }]} />
                <View style={[styles.corner, styles.cornerBL, { borderColor: theme.primary }]} />
                <View style={[styles.corner, styles.cornerBR, { borderColor: theme.primary }]} />
              </View>
            </View>
          )}
        </Pressable>
      </View>

    </View>
  );
}

export function DocumentCaptureSkeleton() {
  const theme = useTheme();
  const pulseAnim = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.55, duration: 900, useNativeDriver: true }),
      ]),
    );

    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  return (
    <View style={styles.captureWrap}>
      <View style={[styles.uploadCard, styles.uploadCardCompact, { backgroundColor: theme.input, borderColor: theme.border }]}>
        <View style={styles.uploadCardHeader}>
          <Animated.View
            style={[
              styles.skeletonBadge,
              { backgroundColor: 'rgba(148,163,184,0.22)', opacity: pulseAnim },
            ]}
          />
          <View style={styles.grow}>
            <Animated.View
              style={[
                styles.skeletonLine,
                styles.skeletonTextLineLg,
                { backgroundColor: 'rgba(148,163,184,0.18)', opacity: pulseAnim },
              ]}
            />
            <Animated.View
              style={[
                styles.skeletonLine,
                styles.skeletonTextLineSm,
                { backgroundColor: 'rgba(148,163,184,0.14)', opacity: pulseAnim },
              ]}
            />
          </View>
          <Animated.View
            style={[
              styles.skeletonChip,
              { backgroundColor: 'rgba(148,163,184,0.16)', opacity: pulseAnim },
            ]}
          />
        </View>

        <View style={[styles.skeletonCaptureZone, styles.skeletonCaptureZoneCompact, { borderColor: theme.border }]}>
          <Animated.View
            style={[
              styles.skeletonCaptureContent,
              { backgroundColor: 'rgba(148,163,184,0.10)', opacity: pulseAnim },
            ]}
          >
            <View style={styles.skeletonCaptureIcon} />
            <View style={styles.skeletonCaptureCopy}>
              <View style={[styles.skeletonLine, styles.skeletonTextLineMd]} />
              <View style={[styles.skeletonLine, styles.skeletonTextLineSm]} />
            </View>
            <View style={styles.skeletonCornerWrap}>
              <View style={[styles.corner, styles.cornerTL, { borderColor: 'rgba(148,163,184,0.32)' }]} />
              <View style={[styles.corner, styles.cornerTR, { borderColor: 'rgba(148,163,184,0.32)' }]} />
              <View style={[styles.corner, styles.cornerBL, { borderColor: 'rgba(148,163,184,0.32)' }]} />
              <View style={[styles.corner, styles.cornerBR, { borderColor: 'rgba(148,163,184,0.32)' }]} />
            </View>
          </Animated.View>
        </View>
      </View>

      <View style={[styles.skeletonOcrCard, { backgroundColor: theme.input, borderColor: theme.border }]}>
        <View style={styles.skeletonOcrHeader}>
          <Animated.View style={[styles.skeletonOcrIcon, { opacity: pulseAnim }]} />
          <View style={styles.grow}>
            <Animated.View style={[styles.skeletonLine, styles.skeletonTextLineLg, { opacity: pulseAnim }]} />
            <Animated.View style={[styles.skeletonLine, styles.skeletonTextLineSm, { opacity: pulseAnim }]} />
          </View>
        </View>
        {Array.from({ length: 7 }).map((_, index) => (
          <View key={index} style={styles.skeletonOcrRow}>
            <Animated.View style={[styles.skeletonOcrLabel, { opacity: pulseAnim }]} />
            <Animated.View style={[styles.skeletonOcrValue, { opacity: pulseAnim }]} />
          </View>
        ))}
      </View>

      <View style={styles.buttonActionGroup}>
        <Animated.View
          style={[
            styles.skeletonPrimaryButton,
            { backgroundColor: 'rgba(148,163,184,0.18)', opacity: pulseAnim },
          ]}
        />
      </View>
    </View>
  );
}

export function AiOcrPreviewCard({
  data,
  compact = false,
  side = 'front',
  title = 'Thông tin cá nhân',
  loading = false,
}: {
  data: {
    citizenId?: string | null;
    currentAddress?: string | null;
    dateOfBirth?: string | null;
    fullName?: string | null;
    gender?: string | null;
    nationality?: string | null;
    permanentAddress?: string | null;
    citizenIdIssuedDate?: string | null;
    citizenIdIssuedPlace?: string | null;
  };
  compact?: boolean;
  side?: 'front' | 'back';
  title?: string;
  loading?: boolean;
}) {
  const theme = useTheme();

  const rows = side === 'back'
    ? [
        {
          icon: <Calendar color="#6B7280" size={18} />,
          label: 'Ngày cấp',
          value: data.citizenIdIssuedDate || 'Chưa cập nhật',
        },
        {
          icon: <MapPin color="#6B7280" size={18} />,
          label: 'Nơi cấp',
          value: data.citizenIdIssuedPlace || 'Chưa cập nhật',
        },
      ]
    : [
        {
          icon: <Contact color="#6B7280" size={18} />,
          label: 'Tên',
          value: data.fullName || 'Chưa cập nhật',
        },
        {
          icon: <Users color="#6B7280" size={18} />,
          label: 'Giới tính',
          value: data.gender ? (data.gender === 'male' || data.gender === 'MALE' || data.gender === 'Nam' ? 'Nam' : 'Nữ') : 'Chưa cập nhật',
        },
        {
          icon: <Calendar color="#6B7280" size={18} />,
          label: 'Ngày sinh',
          value: data.dateOfBirth || 'Chưa cập nhật',
        },
        {
          icon: <IdCard color="#6B7280" size={18} />,
          label: 'CMND/CCCD',
          value: data.citizenId || 'Chưa cập nhật',
        },
        {
          icon: <Globe color="#6B7280" size={18} />,
          label: 'Quốc gia',
          value: data.nationality || 'Việt Nam',
        },
        {
          icon: <Home color="#6B7280" size={18} />,
          label: 'Địa chỉ cư trú',
          value: data.currentAddress || 'Chưa cập nhật',
        },
        {
          icon: <MapPin color="#6B7280" size={18} />,
          label: 'Địa chỉ thường trú',
          value: data.permanentAddress || 'Chưa cập nhật',
        },
      ];

  return (
    <View
      style={{
        backgroundColor: theme.input,
        borderColor: theme.border,
        borderRadius: 16,
        borderWidth: 1,
        padding: compact ? 12 : 16,
        width: '100%',
        marginTop: 2,
        marginBottom: 0,
      }}
    >
      {/* Header Row */}
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          marginBottom: compact ? 8 : 12,
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
          <View
            style={{
              backgroundColor: '#EFF6FF',
              borderRadius: 10,
              marginRight: compact ? 9 : 12,
              padding: compact ? 6 : 8,
            }}
          >
            <ShieldCheck color="#2563EB" size={compact ? 18 : 22} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
              {title}
            </AppText>
            <AppText color="mutedForeground" style={{ fontSize: compact ? 10 : 11 }} variant="caption">
              {side === 'back' ? 'Dữ liệu trích xuất từ mặt sau CCCD' : 'Xác thực giúp bảo vệ tài khoản'}
            </AppText>
          </View>
        </View>
      </View>

      {/* Solid separator below header */}
      <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 0 }} />

      {/* Rows */}
      {rows.map((row, index) => (
        <View key={index}>
          <View
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              paddingVertical: compact ? 7 : 12,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: compact ? 7 : 10 }}>
              {cloneElement(row.icon, { size: compact ? 15 : 18 })}
              <AppText color="mutedForeground" style={{ fontSize: compact ? 11 : 12.5 }} variant="body">
                {row.label}
              </AppText>
            </View>
            {loading ? (
              <View style={{ backgroundColor: theme.border, borderRadius: 4, height: 16, width: index % 2 === 0 ? '60%' : '80%', alignSelf: 'flex-end', marginLeft: 16 }} />
            ) : (
              <AppText
                style={{
                  color: row.value === 'Chưa cập nhật' ? '#9CA3AF' : theme.foreground,
                  fontSize: compact ? 11 : 12.5,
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
            )}
          </View>
          {index < rows.length - 1 ? (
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
  );
}

export function RealtimeFaceDetectionCamera({
  onCompleted,
  loading,
  error,
}: {
  onCompleted: (photoUri: string, allUris?: string[], allBase64?: string[]) => void;
  loading?: boolean;
  error?: string;
}) {
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [started, setStarted] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const capturedPhotosRef = useRef<string[]>([]);
  const capturedPhotosBase64Ref = useRef<string[]>([]);
  const isCapturingRef = useRef(false);
  const onCompletedRef = useRef(onCompleted);
  onCompletedRef.current = onCompleted;

  const steps = [
    { instruction: 'Nhìn thẳng vào camera' },
    { instruction: 'Quay mặt nhẹ sang trái' },
    { instruction: 'Quay mặt nhẹ sang phải' },
  ];

  useEffect(() => {
    if (started) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { duration: 900, toValue: 1.06, useNativeDriver: true }),
          Animated.timing(pulseAnim, { duration: 900, toValue: 1, useNativeDriver: true }),
        ]),
      ).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [started, pulseAnim]);

  const startVerification = useCallback(() => {
    capturedPhotosRef.current = [];
    capturedPhotosBase64Ref.current = [];
    isCapturingRef.current = false;
    setCameraReady(false);
    setCurrentStep(0);
    setStarted(true);
  }, []);

  useEffect(() => {
    if (!started || cameraReady) return;

    // Some Android CameraView builds render a preview without firing
    // onCameraReady. Arm the retry-safe sequence after the preview mounts.
    const fallback = setTimeout(() => {
      console.log('[ekyc.liveness] camera-ready fallback armed');
      setCameraReady(true);
    }, 1200);
    return () => clearTimeout(fallback);
  }, [started, cameraReady]);

  const handleManualCapture = useCallback(async () => {
    if (!cameraRef.current || loading) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ base64: true, quality: 0.6, skipProcessing: false });
      if (photo?.uri) {
        onCompleted(photo.uri, [photo.uri], photo.base64 ? [photo.base64] : undefined);
      }
    } catch {
      // ignore
    }
  }, [onCompleted, loading]);

  useEffect(() => {
    if (!started || loading) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = (delay: number) => {
      timer = setTimeout(() => void captureNext(), delay);
    };

    const captureNext = async () => {
      if (cancelled || isCapturingRef.current) return;
      const camera = cameraRef.current;
      if (!camera) {
        console.log('[ekyc.liveness] camera ref unavailable; retrying');
        schedule(700);
        return;
      }

      isCapturingRef.current = true;
      try {
        const photo = await camera.takePictureAsync({ base64: true, quality: 0.85, skipProcessing: false });
        if (!photo?.uri) throw new Error('CAMERA_EMPTY_PHOTO');

        capturedPhotosRef.current.push(photo.uri);
        if (photo.base64) capturedPhotosBase64Ref.current.push(photo.base64);
        const photoCount = capturedPhotosRef.current.length;
        console.log('[ekyc.liveness] capture step completed', { photoCount });

        if (photoCount < steps.length) {
          setCurrentStep(photoCount);
          schedule(1800);
          return;
        }

        const allPhotos = [...capturedPhotosRef.current];
        const allBase64 = [...capturedPhotosBase64Ref.current];
        console.log('[ekyc.liveness] capture completed', { photoCount: allPhotos.length });
        onCompletedRef.current(allPhotos[0], allPhotos, allBase64);
      } catch (captureError) {
        console.warn('[ekyc.liveness] auto capture failed; retrying current step', {
          reason: captureError instanceof Error ? captureError.message : 'UNKNOWN_ERROR',
        });
        schedule(700);
      } finally {
        isCapturingRef.current = false;
      }
    };

    // The first attempt is intentionally delayed for the native preview mount.
    schedule(1300);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [started, loading, steps.length]);

  if (!permission) {
    return (
      <View style={styles.centerContent}>
        <ActivityIndicator color={theme.primary} size="small" />
        <AppText color="mutedForeground" variant="caption">
          Đang chuẩn bị camera...
        </AppText>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.centerContent}>
        <Camera color={theme.mutedForeground} size={42} />
        <AppText style={styles.center} variant="bodyStrong">
          Cần cấp quyền truy cập Camera
        </AppText>
        <AppText color="mutedForeground" style={styles.center} variant="caption">
          Để xác thực khuôn mặt liveness real-time, ứng dụng cần quyền sử dụng camera trước.
        </AppText>
        <AppButton onPress={requestPermission}>Cấp quyền Camera</AppButton>
      </View>
    );
  }

  if (!started) {
    return (
      <View style={styles.startContainer}>
        <View style={[styles.circleOuter, { backgroundColor: `${theme.primary}08`, borderColor: `${theme.primary}20` }]}>
          <View style={[styles.circleInner, { backgroundColor: `${theme.primary}15`, borderColor: `${theme.primary}30` }]}>
            <Scan color={theme.primary} size={54} />
          </View>
        </View>

        <AppText style={styles.center} variant="title">
          Xác thực khuôn mặt
        </AppText>
        <View style={[styles.requirementList, { backgroundColor: theme.input, borderColor: theme.border }]}>
          <View style={styles.requirementItem}>
            <Sun color={theme.primary} size={14} />
            <AppText style={styles.grow} variant="caption">
              Đủ ánh sáng, không bị lóa sáng
            </AppText>
          </View>
          <View style={styles.requirementItem}>
            <User color={theme.primary} size={14} />
            <AppText style={styles.grow} variant="caption">
              Không đeo kính râm, mũ hay khẩu trang
            </AppText>
          </View>
          <View style={styles.requirementItem}>
            <Scan color={theme.primary} size={14} />
            <AppText style={styles.grow} variant="caption">
              Giữ điện thoại ổn định ngang tầm mắt
            </AppText>
          </View>
          <View style={styles.requirementItem}>
            <Scan color={theme.primary} size={14} />
            <AppText style={styles.grow} variant="caption">
              Đặt khuôn mặt nằm giữa khung hình
            </AppText>
          </View>
          <View style={styles.requirementItem}>
            <User color={theme.primary} size={14} />
            <AppText style={styles.grow} variant="caption">
              Nhìn thẳng vào camera
            </AppText>
          </View>
          <View style={styles.requirementItem}>
            <Sun color={theme.primary} size={14} />
            <AppText style={styles.grow} variant="caption">
              Thực hiện cử động chậm theo hướng dẫn
            </AppText>
          </View>
        </View>

        <View style={styles.startButtonWrap}>
          <AppButton style={styles.startButton} onPress={startVerification}>
            {error ? 'Bắt đầu chụp lại' : 'Bắt đầu'}
          </AppButton>
        </View>
      </View>
    );
  }

  // currentStep is the zero-based instruction index. While the third image is
  // uploading, loading represents the completed final capture.
  const progressPercent = Math.round(
    ((currentStep + (loading ? 1 : 0)) / steps.length) * 100,
  );

  return (
    <View style={styles.detectionContainer}>
      <View style={styles.progressSection}>
        <View style={styles.stepInfoRow}>
          <AppText variant="caption">
            Bước {currentStep + 1} / {steps.length}
          </AppText>
          <AppText style={{ color: theme.primary }} variant="caption">
            {progressPercent}%
          </AppText>
        </View>
        <View style={[styles.progressTrack, { backgroundColor: theme.input }]}>
          <View style={[styles.progressFill, { backgroundColor: theme.primary, width: `${progressPercent}%` }]} />
        </View>
        <AppText style={styles.instructionText} variant="title">
          {steps[currentStep]?.instruction}
        </AppText>
      </View>

      <View style={styles.cameraWrapper}>
        <Animated.View style={[styles.cameraCircle, { transform: [{ scale: pulseAnim }], borderColor: theme.primary }]}>
          <CameraView
            facing="front"
            onCameraReady={() => {
              console.log('[ekyc.liveness] camera ready; auto capture armed');
              setCameraReady(true);
            }}
            ref={cameraRef}
            style={styles.camera}
          />
          <View style={styles.cameraOverlay}>
            <View style={[styles.faceGuide, { borderColor: theme.primary }]} />
          </View>
        </Animated.View>
      </View>

      {error ? (
        <View style={[styles.toastBox, { backgroundColor: `${theme.destructive}15`, borderColor: theme.destructive }]}>
          <AlertTriangle color={theme.destructive} size={15} />
          <AppText color="destructive" style={styles.grow} variant="caption">
            {error}
          </AppText>
        </View>
      ) : loading ? (
        <View style={[styles.toastBox, { backgroundColor: `${theme.primary}15`, borderColor: theme.primary }]}>
          <ActivityIndicator color={theme.primary} size="small" />
          <AppText style={{ color: theme.primary }} variant="caption">
            Đang đối chiếu khuôn mặt với CCCD...
          </AppText>
        </View>
      ) : null}

      <View style={styles.startButtonWrap}>
        <AppButton
          disabled={loading}
          onPress={() => setStarted(false)}
        >
          Dừng lại
        </AppButton>
      </View>
    </View>
  );
}

export function DocumentPreview({ label, uri }: { label: string; uri: string | null }) {
  const theme = useTheme();
  return (
    <View style={[styles.preview, { backgroundColor: theme.input, borderColor: uri ? theme.success : theme.border }]}>
      {uri ? <Check color={theme.success} size={16} /> : <X color={theme.destructive} size={16} />}
      <View style={styles.grow}>
        <AppText variant="bodyStrong">{label}</AppText>
        <AppText color="mutedForeground" variant="caption">
          {uri ? 'Đã sẵn sàng để gửi' : 'Chưa hoàn thành'}
        </AppText>
      </View>
    </View>
  );
}

export function QualityCheckItem({ label, passed }: { label: string; passed: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.qualityItem}>
      {passed ? <Check color={theme.success} size={16} /> : <X color={theme.destructive} size={16} />}
      <AppText style={styles.grow} variant="body">
        {label}
      </AppText>
    </View>
  );
}

export function ConsentCheckbox({ checked, label, onPress }: { checked: boolean; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <AnimatedPressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onPress} style={styles.consentRow}>
      <View style={[styles.checkbox, { backgroundColor: checked ? theme.primary : theme.input, borderColor: checked ? theme.primary : theme.border }]}>
        {checked ? <Check color={theme.primaryForeground} size={12} /> : null}
      </View>
      <AppText color="mutedForeground" style={styles.grow} variant="caption">
        {label}
      </AppText>
    </AnimatedPressable>
  );
}

export function VerificationStatusCard({ title, message, tone }: { title: string; message: string; tone: 'success' | 'warning' | 'danger' }) {
  const theme = useTheme();
  const color = tone === 'success' ? theme.success : tone === 'warning' ? theme.warning : theme.destructive;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.status, { backgroundColor: theme.input, borderColor: color }]}>
      <ShieldCheck color={color} size={24} />
      <View style={styles.grow}>
        <AppText variant="bodyStrong">{title}</AppText>
        <AppText color="mutedForeground" variant="caption">
          {message}
        </AppText>
      </View>
    </View>
  );
}

export function RejectionReasonCard({ reason }: { reason: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.rejection, { backgroundColor: theme.input, borderColor: theme.destructive }]}>
      <X color={theme.destructive} size={18} />
      <View style={styles.grow}>
        <AppText color="destructive" variant="bodyStrong">
          Cần bổ sung
        </AppText>
        <AppText color="mutedForeground" variant="caption">
          {reason}
        </AppText>
      </View>
    </View>
  );
}

export function StepNavigationButtons({
  onBack,
  onContinue,
  continueLabel = 'Tiếp tục',
  backLabel = 'Quay lại',
  disabled,
  loading,
}: {
  onBack?: () => void;
  onContinue: () => void;
  continueLabel?: string;
  backLabel?: string;
  disabled?: boolean;
  loading?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.actionsRow}>
      {onBack ? (
        <View style={{ flex: 1 }}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={onBack}
            style={[
              styles.brightBackBtn,
              {
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 14,
                height: 48,
                justifyContent: 'center',
                paddingHorizontal: 4,
              },
            ]}
          >
            <ArrowLeft color={theme.foreground} size={14} />
            <AppText
              color="foreground"
              numberOfLines={1}
              style={{ flexShrink: 1, fontSize: 11, fontWeight: '600', textAlign: 'center' }}
              variant="caption"
            >
              {backLabel}
            </AppText>
          </TouchableOpacity>
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <AppButton
          disabled={disabled}
          loading={loading}
          onPress={onContinue}
          style={{ borderRadius: 14, height: 48, minHeight: 48, paddingHorizontal: 4 }}
          textStyle={{ fontSize: 11, fontWeight: '600', textAlign: 'center' }}
        >
          {continueLabel}
        </AppButton>
      </View>
    </View>
  );
}

export function EkycProfileSummary({ profile }: { profile: EkycProfile }) {
  return (
    <View style={styles.summary}>
      <DocumentPreview label="Mặt trước giấy tờ" uri={profile.frontDocumentUri} />
      <DocumentPreview label="Mặt sau giấy tờ" uri={profile.backDocumentUri} />
      <DocumentPreview label="Ảnh khuôn mặt" uri={profile.selfieUri} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 16,
  },
  noScrollContent: {
    flex: 1,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 16,
  },
  compactContent: {
    alignSelf: 'center',
    gap: 8, // Reduced gaps for compact "ít khoảng trắng" layout
    maxWidth: maxFormWidth,
    width: '100%',
  },
  heroHeaderWrap: {
    width: '100%',
  },
  heroGradient: {
    paddingBottom: 12,
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 8 : 12,
    width: '100%',
  },
  headerBar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  whiteBackBtn: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    elevation: 4,
    height: 36,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    width: 36,
  },
  headerTitleWrap: {
    flex: 1,
  },
  heroTitleText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 23,
  },
  heroSubtitleText: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 11,
    marginTop: 1,
  },
  timelineCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
    padding: 12,
  },
  timelineCardTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  timelineRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  timelineTrack: {
    alignItems: 'center',
    width: 20,
  },
  stepCircleNumber: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1.2,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },
  stepNumberText: {
    fontSize: 9,
    fontWeight: '700',
  },
  timelineLine: {
    backgroundColor: 'rgba(156,163,175,0.3)',
    flex: 1,
    marginVertical: 2,
    width: 1.5,
  },
  stepIconBox: {
    alignItems: 'center',
    borderRadius: 9,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  stepThumbWrapper: {
    borderRadius: 8,
    height: 34,
    overflow: 'hidden',
    position: 'relative',
    width: 42,
  },
  stepThumbImage: {
    height: '100%',
    resizeMode: 'cover',
    width: '100%',
  },
  stepThumbBadge: {
    alignItems: 'center',
    borderRadius: 6,
    bottom: 2,
    height: 12,
    justifyContent: 'center',
    position: 'absolute',
    right: 2,
    width: 12,
  },
  stepTextContent: {
    flex: 1,
  },
  stepTitle: {
    fontSize: 12.5,
  },
  stepSubtitle: {
    fontSize: 9.5,
    marginTop: 1,
  },
  grow: { flex: 1, gap: 2 },
  captureWrap: { gap: 12 },
  uploadCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
    padding: 14,
  },
  uploadCardCompact: {
    gap: 10,
    padding: 12,
  },
  uploadCardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  captureTitleCompact: {
    fontSize: 13,
  },
  captureSubtitleCompact: {
    fontSize: 10,
  },
  stepBadge: {
    alignItems: 'center',
    borderRadius: 6,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  stepBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  successBadge: {
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  uploadZone: {
    borderRadius: 14,
    height: 190,
    overflow: 'hidden',
    width: '100%',
  },
  uploadZoneCompact: {
    height: 165,
  },
  uploadZoneEmpty: {
    alignItems: 'center',
    borderStyle: 'dashed',
    borderWidth: 1.5,
    justifyContent: 'center',
    padding: 16,
  },
  uploadZoneActive: {
    borderStyle: 'solid',
    borderWidth: 1.5,
  },
  processingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    gap: 10,
    justifyContent: 'center',
    zIndex: 10,
  },
  imageWrapper: { height: 190, overflow: 'hidden', position: 'relative', width: '100%' },
  imageWrapperCompact: { height: 165 },
  cardImage: { height: '100%', resizeMode: 'cover', width: '100%' },
  imageOverlay: {
    bottom: 0,
    height: 48,
    justifyContent: 'flex-end',
    left: 0,
    paddingBottom: 8,
    paddingHorizontal: 12,
    position: 'absolute',
    right: 0,
  },
  retakeRow: { flexDirection: 'row', justifyContent: 'center' },
  retakeBtn: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderColor: 'rgba(255,255,255,0.4)',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  retakeBtnText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  imageSuccessBadge: {
    borderRadius: 12,
    padding: 2,
    position: 'absolute',
    right: 8,
    top: 8,
  },
  placeholder: {
    alignItems: 'center',
    gap: 4,
    paddingVertical: 12,
    position: 'relative',
    width: '100%',
  },
  placeholderIcon: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  frameGuide: {
    ...StyleSheet.absoluteFillObject,
    margin: 4,
  },
  corner: {
    height: 18,
    position: 'absolute',
    width: 18,
  },
  cornerTL: { borderLeftWidth: 2, borderTopLeftRadius: 5, borderTopWidth: 2, left: 0, top: 0 },
  cornerTR: { borderRightWidth: 2, borderTopRightRadius: 5, borderTopWidth: 2, right: 0, top: 0 },
  cornerBL: { borderBottomLeftRadius: 5, borderBottomWidth: 2, borderLeftWidth: 2, bottom: 0, left: 0 },
  cornerBR: { borderBottomRightRadius: 5, borderBottomWidth: 2, borderRightWidth: 2, bottom: 0, right: 0 },
  tipRow: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  buttonActionGroup: { gap: 10 },
  secondaryButton: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    height: 46,
    justifyContent: 'center',
  },
  skeletonBadge: {
    borderRadius: 6,
    height: 24,
    width: 24,
  },
  skeletonLine: {
    borderRadius: 999,
  },
  skeletonTextLineLg: {
    height: 12,
    width: '58%',
  },
  skeletonTextLineMd: {
    height: 14,
    width: '46%',
  },
  skeletonTextLineSm: {
    height: 10,
    marginTop: 8,
    width: '34%',
  },
  skeletonChip: {
    borderRadius: 999,
    height: 22,
    width: 56,
  },
  skeletonCaptureZone: {
    alignItems: 'center',
    borderRadius: 14,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    height: 190,
    justifyContent: 'center',
    overflow: 'hidden',
    padding: 16,
  },
  skeletonCaptureZoneCompact: {
    height: 165,
  },
  skeletonCaptureContent: {
    alignItems: 'center',
    borderRadius: 12,
    height: '100%',
    justifyContent: 'center',
    width: '100%',
  },
  skeletonCaptureIcon: {
    backgroundColor: 'rgba(148,163,184,0.24)',
    borderRadius: 14,
    height: 48,
    marginBottom: 10,
    width: 48,
  },
  skeletonCaptureCopy: {
    alignItems: 'center',
    width: '72%',
  },
  skeletonCornerWrap: {
    ...StyleSheet.absoluteFillObject,
    margin: 4,
  },
  skeletonPrimaryButton: {
    borderRadius: 12,
    height: 46,
    width: '100%',
  },
  skeletonOcrCard: {
    borderRadius: 16,
    borderWidth: 1,
    gap: 6,
    padding: 12,
  },
  skeletonOcrHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 9,
    marginBottom: 2,
  },
  skeletonOcrIcon: {
    backgroundColor: 'rgba(148,163,184,0.20)',
    borderRadius: 9,
    height: 30,
    width: 30,
  },
  skeletonOcrRow: {
    alignItems: 'center',
    borderTopColor: 'rgba(148,163,184,0.13)',
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  skeletonOcrLabel: {
    backgroundColor: 'rgba(148,163,184,0.15)',
    borderRadius: 999,
    height: 10,
    width: '28%',
  },
  skeletonOcrValue: {
    backgroundColor: 'rgba(148,163,184,0.20)',
    borderRadius: 999,
    height: 10,
    width: '40%',
  },
  dataCard: {
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
    padding: 12,
  },
  dataCardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  aiBadge: {
    alignItems: 'center',
    backgroundColor: 'rgba(168,85,247,0.15)',
    borderColor: 'rgba(168,85,247,0.3)',
    borderRadius: 6,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  aiBadgeText: { color: '#A855F7', fontSize: 10, fontWeight: '700' },
  dataRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  dataValue: { flex: 1, textAlign: 'right' },
  centerContent: {
    alignItems: 'center',
    flex: 1,
    gap: 12,
    justifyContent: 'center',
    padding: 20,
  },
  startContainer: {
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
    width: '100%',
  },
  startButton: {
    flex: 1,
  },
  startButtonWrap: {
    width: '100%',
  },
  circleOuter: {
    alignItems: 'center',
    borderRadius: 80,
    borderWidth: 1,
    height: 160,
    justifyContent: 'center',
    width: 160,
  },
  circleInner: {
    alignItems: 'center',
    borderRadius: 55,
    borderWidth: 2,
    height: 110,
    justifyContent: 'center',
    width: 110,
  },
  requirementList: {
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
    padding: 12,
    width: '100%',
  },
  requirementItem: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  detectionContainer: {
    gap: 14,
  },
  progressSection: {
    gap: 4,
  },
  stepInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  progressTrack: {
    borderRadius: 3,
    height: 5,
    overflow: 'hidden',
  },
  progressFill: {
    borderRadius: 3,
    height: '100%',
  },
  instructionText: {
    textAlign: 'center',
  },
  cameraWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraCircle: {
    backgroundColor: '#000',
    borderRadius: 120,
    borderWidth: 4,
    height: 240,
    overflow: 'hidden',
    width: 240,
  },
  camera: {
    flex: 1,
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceGuide: {
    borderRadius: 90,
    borderStyle: 'dashed',
    borderWidth: 2,
    height: 200,
    width: 170,
  },
  toastBox: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    padding: 10,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flex: 1,
    height: 46,
    justifyContent: 'center',
  },
  center: { textAlign: 'center' },
  preview: { alignItems: 'center', borderRadius: 10, borderWidth: 1, flexDirection: 'row', gap: 10, minHeight: 50, padding: 10 },
  qualityItem: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 28 },
  consentRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 8, minHeight: 38 },
  checkbox: { alignItems: 'center', borderRadius: 4, borderWidth: 1, height: 20, justifyContent: 'center', width: 20 },
  status: { alignItems: 'flex-start', borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 10, padding: 14 },
  rejection: { alignItems: 'flex-start', borderRadius: 10, borderWidth: 1, flexDirection: 'row', gap: 8, padding: 10 },
  actions: { gap: 10 },
  actionsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  brightBackBtn: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    height: 48,
    paddingHorizontal: 16,
  },
  summary: { gap: 8 },
});
