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
  Image as ImageIcon,
  Info,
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
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';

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
  'ocr-processing': 'Trích xuất',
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
}: {
  children: ReactNode;
  step: EkycStep;
  title?: string;
  subtitle?: string;
  onBack?: () => void;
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
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.compactContent}>{children}</View>
          </ScrollView>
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
    },
    {
      done: Boolean(backDone),
      icon: <Barcode color={theme.primary} size={18} />,
      id: 2,
      subtitle: backDone ? 'Đã tải lên ảnh mặt sau' : 'Chụp mặt sau có mã vạch / mã QR chip',
      title: 'Mặt sau CCCD',
      uri: backUri,
    },
    {
      done: Boolean(faceDone),
      icon: <User color={theme.primary} size={18} />,
      id: 3,
      subtitle: faceDone ? 'Đã xác thực khuôn mặt' : 'Chụp selfie để đối chiếu với ảnh thẻ',
      title: 'Xác thực khuôn mặt',
      uri: faceUri,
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

          {step.uri ? (
            <View style={styles.stepThumbWrapper}>
              <Image source={{ uri: step.uri }} style={styles.stepThumbImage} />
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
  onCapture,
  loading,
  onRetake,
  onPickGallery,
}: {
  side: 'front' | 'back';
  uri: string | null;
  remoteAvailable: boolean;
  onCapture: () => void;
  loading?: boolean;
  onRetake?: () => void;
  onPickGallery?: () => void;
}) {
  const theme = useTheme();
  const hasImage = Boolean(uri || remoteAvailable);

  return (
    <View style={styles.captureWrap}>
      <View
        style={[
          styles.uploadCard,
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
            <AppText variant="bodyStrong">
              {side === 'front' ? 'Mặt trước CCCD' : 'Mặt sau CCCD'}
            </AppText>
            <AppText color="mutedForeground" numberOfLines={1} variant="caption">
              CCCD gắn chip còn hạn
            </AppText>
          </View>
          {hasImage ? (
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
          onPress={onCapture}
          style={[
            styles.uploadZone,
            hasImage ? styles.uploadZoneActive : styles.uploadZoneEmpty,
            { borderColor: hasImage ? theme.success : theme.border },
          ]}
        >
          {loading ? (
            <View style={[styles.processingOverlay, { backgroundColor: theme.background }]}>
              <ActivityIndicator color={theme.primary} size="large" />
              <AppText variant="bodyStrong">AI đang trích xuất thông tin...</AppText>
            </View>
          ) : null}

          {hasImage && !loading ? (
            <View style={styles.imageWrapper}>
              <EkycAuthImage
                localUri={uri}
                remoteAvailable={remoteAvailable}
                side={side === 'front' ? 'front' : 'back'}
                style={styles.cardImage}
              />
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
            </View>
          ) : !loading ? (
            <View style={styles.placeholder}>
              <View style={[styles.placeholderIcon, { borderColor: `${theme.primary}40` }]}>
                <IdCard color={theme.primary} size={26} />
              </View>
              <AppText style={styles.center} variant="bodyStrong">
                Bấm để chụp hoặc tải ảnh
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
          ) : null}
        </Pressable>
      </View>

      {!hasImage ? (
        <View style={styles.buttonActionGroup}>
          <AppButton loading={loading} onPress={onCapture}>
            {uri ? 'Chụp lại ảnh bằng camera' : 'Mở camera chụp ảnh'}
          </AppButton>

          {onPickGallery ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={onPickGallery}
              style={[styles.secondaryButton, { borderColor: theme.border, backgroundColor: theme.input }]}
            >
              <ImageIcon color={theme.primary} size={16} />
              <AppText color="primary" variant="bodyStrong">
                {uri ? 'Chọn lại từ thư viện' : 'Chọn ảnh từ thư viện'}
              </AppText>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function AiOcrPreviewCard({
  data,
}: {
  data: {
    citizenId?: string | null;
    currentAddress?: string | null;
    dateOfBirth?: string | null;
    fullName?: string | null;
    gender?: string | null;
    nationality?: string | null;
    permanentAddress?: string | null;
  };
}) {
  const theme = useTheme();
  if (!data.fullName && !data.citizenId) return null;

  const rows = [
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
        padding: 16,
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
          marginBottom: 12,
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
          <View
            style={{
              backgroundColor: '#EFF6FF',
              borderRadius: 10,
              marginRight: 12,
              padding: 8,
            }}
          >
            <ShieldCheck color="#2563EB" size={22} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
              Thông tin cá nhân
            </AppText>
            <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
              Xác thực giúp bảo vệ tài khoản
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
              paddingVertical: 12,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
              {row.icon}
              <AppText color="mutedForeground" style={{ fontSize: 14 }} variant="body">
                {row.label}
              </AppText>
            </View>
            <AppText
              style={{
                color: row.value === 'Chưa cập nhật' ? '#9CA3AF' : theme.foreground,
                fontSize: 14,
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
  onCompleted: (photoUri: string) => void;
  loading?: boolean;
  error?: string;
}) {
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [started, setStarted] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const steps = [
    { instruction: 'Nhìn thẳng vào camera' },
    { instruction: 'Quay mặt nhẹ sang trái' },
    { instruction: 'Quay mặt nhẹ sang phải' },
    { instruction: 'Chớp mắt một lần' },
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

  const handleCapture = useCallback(async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85 });
      if (photo?.uri) {
        onCompleted(photo.uri);
      }
    } catch {
      // ignore
    }
  }, [onCompleted]);

  useEffect(() => {
    if (!started) return;
    const interval = setInterval(() => {
      setCurrentStep((prev) => {
        if (prev < steps.length - 1) {
          return prev + 1;
        }
        clearInterval(interval);
        void handleCapture();
        return prev;
      });
    }, 1800);
    return () => clearInterval(interval);
  }, [started, steps.length, handleCapture]);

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
        <AppText color="mutedForeground" style={styles.center} variant="body">
          Hệ thống sẽ hướng dẫn bạn thực hiện các cử động nhẹ để xác thực liveness.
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
        </View>

        <AppButton onPress={() => setStarted(true)}>Tôi đã sẵn sàng</AppButton>
      </View>
    );
  }

  const progressPercent = Math.round(((currentStep + 1) / steps.length) * 100);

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
          <CameraView facing="front" ref={cameraRef} style={styles.camera} />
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

      <View style={styles.actionRow}>
        <Pressable accessibilityRole="button" onPress={() => setStarted(false)} style={[styles.cancelBtn, { borderColor: theme.border }]}>
          <AppText color="mutedForeground" variant="bodyStrong">
            Dừng lại
          </AppText>
        </Pressable>

        <AppButton loading={loading} onPress={handleCapture}>
          Chụp thủ công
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
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onBack}
          style={[styles.brightBackBtn, { backgroundColor: theme.input, borderColor: theme.border }]}
        >
          <ArrowLeft color={theme.foreground} size={16} />
          <AppText color="foreground" variant="bodyStrong">
            {backLabel}
          </AppText>
        </TouchableOpacity>
      ) : null}
      <View style={{ flex: 1 }}>
        <AppButton disabled={disabled} loading={loading} onPress={onContinue}>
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
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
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
    gap: 12,
    padding: 14,
  },
  timelineCardTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  timelineRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  timelineTrack: {
    alignItems: 'center',
    width: 22,
  },
  stepCircleNumber: {
    alignItems: 'center',
    borderRadius: 11,
    borderWidth: 1.2,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  stepNumberText: {
    fontSize: 10,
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
    borderRadius: 10,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  stepThumbWrapper: {
    borderRadius: 8,
    height: 36,
    overflow: 'hidden',
    position: 'relative',
    width: 44,
  },
  stepThumbImage: {
    height: '100%',
    resizeMode: 'cover',
    width: '100%',
  },
  stepThumbBadge: {
    alignItems: 'center',
    borderRadius: 7,
    bottom: 2,
    height: 14,
    justifyContent: 'center',
    position: 'absolute',
    right: 2,
    width: 14,
  },
  stepTextContent: {
    flex: 1,
  },
  stepTitle: {
    fontSize: 13,
  },
  stepSubtitle: {
    fontSize: 10.5,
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
  uploadCardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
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
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    height: 48,
    paddingHorizontal: 16,
  },
  summary: { gap: 8 },
});
