import { trackTemporaryCapture } from '@/features/ekyc/utils/temporary-capture-files';
import { secureTokenStorage } from '@/services/storage/secure-token-storage';
import { cardLayout, maxFormWidth, modernBankingColors } from '@/theme/tokens';
import {
ActivityIndicator,
Animated,
BackHandler,
KeyboardAvoidingView,
Platform,
Pressable,
ScrollView,
StyleSheet,
TouchableOpacity,
View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { AlertTriangle, ArrowLeft, Barcode, Calendar, Camera, Check, Contact, Globe, Home, IdCard, MapPin, RefreshCw, Scan, ShieldCheck, Smartphone, Sun, User, Users, X } from 'lucide-react-native';
import { cloneElement, ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { StatusBar } from 'expo-status-bar';
import { GradientHeader } from '@/components/navigation/app-header';
import { useAppTheme } from '@/theme/theme-provider';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { EkycAuthImage } from '@/features/ekyc/components/ekyc-auth-image';
import { EkycProfile, EkycStep } from '@/features/ekyc/types/ekyc.types';
import { useResponsive } from '@/hooks/use-responsive';
import { useTheme } from '@/hooks/use-theme';
import { getDocumentFrameHeight, getFaceCameraMetrics, getSafeKeyboardBehavior } from '@/theme/responsive';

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
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { formMaxWidth, horizontalPadding, isShortHeight } = useResponsive();

  useEffect(() => {
    if (!onBack) return;
    const backAction = () => {
      onBack();
      return true;
    };
    const subscription = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => subscription.remove();
  }, [onBack]);

  return (
    <View style={[styles.page, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={onBack}
        subtitle={subtitle}
        title={title}
      />

      <KeyboardAvoidingView behavior={getSafeKeyboardBehavior(Platform.OS)} style={styles.page}>
        {scrollable || isShortHeight ? (
          <ScrollView
            contentContainerStyle={[styles.scrollContent, { paddingHorizontal: horizontalPadding }]}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.compactContent, { maxWidth: formMaxWidth }]}>{children}</View>
          </ScrollView>
        ) : (
          <View style={[styles.noScrollContent, { paddingHorizontal: horizontalPadding }]}>
            <View style={[styles.compactContent, { maxWidth: formMaxWidth }]}>{children}</View>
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
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const dashedBorderColor = isDark ? '#4B5563' : '#9CA3AF';

  const steps = [
    {
      done: Boolean(frontDone),
      icon: <Smartphone color={isDark ? '#60A5FA' : modernBankingColors.primary} size={14} />,
      id: 1,
      subtitle: frontDone ? 'Đã tải lên ảnh mặt trước' : 'Chụp hoặc tải ảnh mặt trước thẻ CCCD',
      title: 'Mặt trước CCCD',
      uri: frontUri,
      remoteAvailable: Boolean(frontDone && !frontUri),
      side: 'front' as const,
    },
    {
      done: Boolean(backDone),
      icon: <Barcode color={isDark ? '#60A5FA' : modernBankingColors.primary} size={14} />,
      id: 2,
      subtitle: backDone ? 'Đã tải lên ảnh mặt sau' : 'Chụp mặt sau có mã vạch / mã QR chip',
      title: 'Mặt sau CCCD',
      uri: backUri,
      remoteAvailable: Boolean(backDone && !backUri),
      side: 'back' as const,
    },
    {
      done: Boolean(faceDone),
      icon: <User color={isDark ? '#60A5FA' : modernBankingColors.primary} size={14} />,
      id: 3,
      subtitle: faceDone ? 'Đã xác thực khuôn mặt' : 'Chụp selfie để đối chiếu với ảnh thẻ',
      title: 'Xác thực khuôn mặt',
      uri: faceUri,
      remoteAvailable: Boolean(faceDone && !faceUri),
      side: 'selfie' as const,
    },
  ];

  return (
    <View style={{ width: '100%', backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 12 }}>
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
              Các bước thực hiện
            </AppText>
            <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
              Quy trình định danh cá nhân an toàn
            </AppText>
          </View>
        </View>
      </View>

      <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

      {steps.map((step, idx) => (
        <View key={step.id}>
          <View
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              minHeight: 44,
              paddingVertical: 8,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, flex: 1 }}>
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  backgroundColor: step.done ? theme.success : isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.surfaceSecondary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {step.done ? (
                  <Check color={modernBankingColors.white} size={14} />
                ) : (
                  <AppText style={{ fontSize: 13, fontWeight: '700', color: theme.primary }}>{step.id}</AppText>
                )}
              </View>

              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 13, fontWeight: '700', color: step.done ? theme.success : theme.foreground }} variant="bodyStrong">
                  {step.title}
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
                  {step.subtitle}
                </AppText>
              </View>
            </View>

            {step.uri || step.remoteAvailable ? (
              <View style={{ width: 36, height: 36, borderRadius: 6, overflow: 'hidden', borderWidth: 1, borderColor: theme.border }}>
                <EkycAuthImage localUri={step.uri ?? null} remoteAvailable={step.remoteAvailable} side={step.side} style={{ width: '100%', height: '100%' }} />
              </View>
            ) : null}
          </View>

          {idx < steps.length - 1 ? (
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
  );
}

export function DocumentCaptureFrame({
  side,
  uri,
  remoteAvailable,
  onSelectSource,
  loading,
  verified = false,
  compact = false,
}: {
  side: 'front' | 'back';
  uri: string | null;
  remoteAvailable: boolean;
  onSelectSource: () => void;
  loading?: boolean;
  verified?: boolean;
  compact?: boolean;
}) {
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { height: viewportHeight, isShortHeight } = useResponsive();
  const frameHeight = getDocumentFrameHeight(viewportHeight, compact || isShortHeight);
  const hasImage = Boolean(uri || remoteAvailable);
  const uploadConfirmed = remoteAvailable;

  return (
    <View style={{ width: '100%', backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 12 }}>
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
            <IdCard color={isDark ? '#60A5FA' : modernBankingColors.primary} size={16} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
              {side === 'front' ? 'Mặt trước CCCD' : 'Mặt sau CCCD'}
            </AppText>
          </View>
        </View>

        <View
          style={{
            backgroundColor: hasImage ? (isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground) : (isDark ? 'rgba(156, 163, 175, 0.15)' : modernBankingColors.surfaceSecondary),
            borderColor: hasImage ? modernBankingColors.success : isDark ? '#4B5563' : '#9CA3AF',
            borderRadius: 12,
            borderWidth: 1,
            paddingHorizontal: 8,
            paddingVertical: 2.5,
          }}
        >
          <AppText style={{ color: hasImage ? modernBankingColors.success : isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary, fontSize: 13, fontWeight: '600' }} variant="caption">
            {verified ? 'Đã xác thực' : hasImage ? (uploadConfirmed ? 'Đã lưu' : 'Đã chụp') : 'Chưa chụp'}
          </AppText>
        </View>
      </View>

      <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 10 }} />

      <Pressable
        accessibilityLabel={`Chụp lại ${side === 'front' ? 'mặt trước' : 'mặt sau'}`}
        accessibilityRole="button"
        onPress={onSelectSource}
        style={{
          borderRadius: 10,
          borderWidth: 1,
          borderColor: hasImage ? theme.success : theme.border,
          overflow: 'hidden',
          backgroundColor: theme.input,
          height: frameHeight,
          width: '100%',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        {loading ? (
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={theme.primary} size="large" />
            <AppText style={{ fontSize: 13, fontWeight: '600', marginTop: 8 }} variant="caption">
              Đang phân tích hình ảnh...
            </AppText>
          </View>
        ) : hasImage ? (
          <View style={{ width: '100%', height: '100%' }}>
            <EkycAuthImage
              localUri={uri}
              remoteAvailable={remoteAvailable}
              side={side}
              style={{ width: '100%', height: '100%' }}
            />
            <View style={{ position: 'absolute', bottom: 10, right: 10 }}>
              <View style={{ alignItems: 'center', backgroundColor: 'rgba(15, 23, 42, 0.72)', borderRadius: 6, flexDirection: 'row', gap: 4, paddingHorizontal: 8, paddingVertical: 4 }}>
                <RefreshCw color="#FFF" size={11} />
                <AppText style={{ color: '#FFF', fontSize: 13, fontWeight: '600' }} variant="caption">
                  Chạm để chụp lại
                </AppText>
              </View>
            </View>
          </View>
        ) : (
          <View style={{ alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <View style={{ alignItems: 'center', backgroundColor: 'rgba(59, 130, 246, 0.12)', borderRadius: 20, height: 40, justifyContent: 'center', marginBottom: 8, width: 40 }}>
              <Camera color={theme.primary} size={22} />
            </View>
            <AppText style={{ fontSize: 14, fontWeight: '600', textAlign: 'center' }} variant="bodyStrong">
              Chạm để chụp {side === 'front' ? 'mặt trước' : 'mặt sau'} CCCD
            </AppText>
            <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 4, textAlign: 'center' }} variant="caption">
              Đặt vừa khít trong khung hình chữ nhật, đủ ánh sáng và không chói
            </AppText>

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
  );
}

export function DocumentCaptureSkeleton() {
  const theme = useTheme();
  const [pulseAnim] = useState(() => new Animated.Value(0.55));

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
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const dashedBorderColor = isDark ? '#4B5563' : '#9CA3AF';

  const rows = side === 'back'
    ? [
        {
          icon: <Calendar color={modernBankingColors.textSecondary} size={14} />,
          label: 'Ngày cấp',
          value: data.citizenIdIssuedDate || 'Chưa cập nhật',
        },
        {
          icon: <MapPin color={modernBankingColors.textSecondary} size={14} />,
          label: 'Nơi cấp',
          value: data.citizenIdIssuedPlace || 'Chưa cập nhật',
        },
      ]
    : [
        {
          icon: <Contact color={modernBankingColors.textSecondary} size={14} />,
          label: 'Tên',
          value: data.fullName || 'Chưa cập nhật',
        },
        {
          icon: <Users color={modernBankingColors.textSecondary} size={14} />,
          label: 'Giới tính',
          value: data.gender ? (data.gender === 'male' || data.gender === 'MALE' || data.gender === 'Nam' ? 'Nam' : 'Nữ') : 'Chưa cập nhật',
        },
        {
          icon: <Calendar color={modernBankingColors.textSecondary} size={14} />,
          label: 'Ngày sinh',
          value: data.dateOfBirth || 'Chưa cập nhật',
        },
        {
          icon: <IdCard color={modernBankingColors.textSecondary} size={14} />,
          label: 'CMND/CCCD',
          value: data.citizenId || 'Chưa cập nhật',
        },
        {
          icon: <Globe color={modernBankingColors.textSecondary} size={14} />,
          label: 'Quốc gia',
          value: data.nationality || 'Việt Nam',
        },
        {
          icon: <Home color={modernBankingColors.textSecondary} size={14} />,
          label: 'Địa chỉ cư trú',
          value: data.currentAddress || 'Chưa cập nhật',
        },
        {
          icon: <MapPin color={modernBankingColors.textSecondary} size={14} />,
          label: 'Địa chỉ thường trú',
          value: data.permanentAddress || 'Chưa cập nhật',
        },
      ];

  return (
    <View style={{ width: '100%', backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 12 }}>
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
              {title}
            </AppText>
            <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
              {side === 'back' ? 'Dữ liệu trích xuất từ mặt sau CCCD' : 'Xác thực giúp bảo vệ tài khoản'}
            </AppText>
          </View>
        </View>
      </View>

      <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

      {rows.map((row, index) => (
        <View key={index}>
          <View
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              minHeight: 32,
              paddingVertical: 5.5,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
              {cloneElement(row.icon, { size: 14, color: isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary })}
              <AppText color="mutedForeground" style={{ fontSize: 13 }} variant="body">
                {row.label}
              </AppText>
            </View>
            {loading ? (
              <View style={{ backgroundColor: theme.border, borderRadius: 4, height: 16, width: index % 2 === 0 ? '60%' : '80%', alignSelf: 'flex-end', marginLeft: 16 }} />
            ) : (
              <AppText
                style={{
                  color: row.value === 'Chưa cập nhật' ? modernBankingColors.textMuted : theme.foreground,
                  fontSize: 13,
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
                borderBottomColor: dashedBorderColor,
                borderBottomWidth: 1,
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
  const responsive = useResponsive();
  const {
    cameraDiameter,
    circleInnerSize,
    circleOuterSize,
    faceGuideHeight,
    faceGuideWidth,
  } = getFaceCameraMetrics(responsive);
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [started, setStarted] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [pulseAnim] = useState(() => new Animated.Value(1));
  const capturedPhotosRef = useRef<string[]>([]);
  const capturedPhotosBase64Ref = useRef<string[]>([]);
  const isCapturingRef = useRef(false);
  const onCompletedRef = useRef(onCompleted);
  useEffect(() => {
    onCompletedRef.current = onCompleted;
  }, [onCompleted]);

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
      setCameraReady(true);
    }, 1200);
    return () => clearTimeout(fallback);
  }, [started, cameraReady]);

  useEffect(() => {
    if (!started || loading) return;

    let cancelled = false;
    const revision = secureTokenStorage.getSessionRevision();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = (delay: number) => {
      timer = setTimeout(() => void captureNext(), delay);
    };

    const captureNext = async () => {
      if (cancelled || isCapturingRef.current) return;
      const camera = cameraRef.current;
      if (!camera) {
        schedule(700);
        return;
      }

      isCapturingRef.current = true;
      try {
        const photo = await camera.takePictureAsync({ base64: true, quality: 0.85, skipProcessing: false });
        if (!photo?.uri) throw new Error('CAMERA_EMPTY_PHOTO');
        const isCurrent = trackTemporaryCapture(photo.uri, revision);
        if (cancelled || !isCurrent) return;

        capturedPhotosRef.current.push(photo.uri);
        if (photo.base64) capturedPhotosBase64Ref.current.push(photo.base64);
        const photoCount = capturedPhotosRef.current.length;

        if (photoCount < steps.length) {
          setCurrentStep(photoCount);
          schedule(1800);
          return;
        }

        const allPhotos = [...capturedPhotosRef.current];
        const allBase64 = [...capturedPhotosBase64Ref.current];
        onCompletedRef.current(allPhotos[0], allPhotos, allBase64);
      } catch {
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
        <View
          style={[
            styles.circleOuter,
            {
              backgroundColor: `${theme.primary}08`,
              borderColor: `${theme.primary}20`,
              borderRadius: circleOuterSize / 2,
              height: circleOuterSize,
              width: circleOuterSize,
            },
          ]}
        >
          <View
            style={[
              styles.circleInner,
              {
                backgroundColor: `${theme.primary}15`,
                borderColor: `${theme.primary}30`,
                borderRadius: circleInnerSize / 2,
                height: circleInnerSize,
                width: circleInnerSize,
              },
            ]}
          >
            <Scan color={theme.primary} size={Math.round(circleInnerSize * 0.49)} />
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
        <Animated.View
          style={[
            styles.cameraCircle,
            {
              borderColor: theme.primary,
              borderRadius: cameraDiameter / 2,
              height: cameraDiameter,
              transform: [{ scale: pulseAnim }],
              width: cameraDiameter,
            },
          ]}
        >
          <CameraView
            facing="front"
            onCameraReady={() => {
              setCameraReady(true);
            }}
            ref={cameraRef}
            style={styles.camera}
          />
          <View style={styles.cameraOverlay}>
            <View
              style={[
                styles.faceGuide,
                {
                  borderColor: theme.primary,
                  borderRadius: Math.round(faceGuideWidth * 0.53),
                  height: faceGuideHeight,
                  width: faceGuideWidth,
                },
              ]}
            />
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
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const color = tone === 'success' ? theme.success : tone === 'warning' ? theme.warning : theme.destructive;
  const bg = tone === 'success'
    ? isDark ? 'rgba(16, 185, 129, 0.12)' : 'rgba(16, 185, 129, 0.08)'
    : tone === 'warning'
      ? isDark ? 'rgba(245, 158, 11, 0.12)' : 'rgba(245, 158, 11, 0.08)'
      : isDark ? 'rgba(239, 68, 68, 0.12)' : 'rgba(239, 68, 68, 0.08)';

  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        alignItems: 'center',
        backgroundColor: bg,
        borderRadius: 10,
        flexDirection: 'row',
        gap: 10,
        paddingHorizontal: 12,
        paddingVertical: 9,
        width: '100%',
        marginBottom: 8,
      }}
    >
      <ShieldCheck color={color} size={18} />
      <View style={{ flex: 1 }}>
        <AppText style={{ color, fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
          {title}
        </AppText>
        <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
          {message}
        </AppText>
      </View>
    </View>
  );
}

export function RejectionReasonCard({ reason }: { reason: string }) {
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';

  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: isDark ? 'rgba(239, 68, 68, 0.12)' : 'rgba(239, 68, 68, 0.08)',
        borderRadius: 10,
        flexDirection: 'row',
        gap: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        width: '100%',
        marginBottom: 8,
      }}
    >
      <X color={theme.destructive} size={18} />
      <View style={{ flex: 1 }}>
        <AppText style={{ color: theme.destructive, fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
          Cần bổ sung / Xác minh lại
        </AppText>
        <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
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
              style={{ flexShrink: 1, fontSize: 13, fontWeight: '600', textAlign: 'center' }}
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
          textStyle={{ fontSize: 13, fontWeight: '600', textAlign: 'center' }}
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
    paddingHorizontal: cardLayout.gutter,
    paddingTop: 8,
    paddingBottom: 16,
  },
  noScrollContent: {
    flex: 1,
    overflow: 'hidden',
    paddingHorizontal: 12,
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
    backgroundColor: modernBankingColors.surface,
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
    color: modernBankingColors.white,
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 23,
  },
  heroSubtitleText: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 13,
    marginTop: 1,
  },
  timelineCard: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
    padding: 12,
  },
  timelineCardTitle: {
    fontSize: 13,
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
    fontSize: 13,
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
    fontSize: 14,
  },
  stepSubtitle: {
    fontSize: 13,
    marginTop: 1,
  },
  grow: { flex: 1, gap: 2 },
  captureWrap: { gap: 12 },
  uploadCard: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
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
    fontSize: 14,
  },
  captureSubtitleCompact: {
    fontSize: 13,
  },
  stepBadge: {
    alignItems: 'center',
    borderRadius: 6,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  stepBadgeText: {
    fontSize: 13,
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
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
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
    paddingHorizontal: 12,
    paddingVertical: 3,
  },
  retakeBtnText: { color: modernBankingColors.white, fontSize: 13, fontWeight: '600' },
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
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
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
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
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
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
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
  aiBadgeText: { color: '#A855F7', fontSize: 13, fontWeight: '700' },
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
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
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
