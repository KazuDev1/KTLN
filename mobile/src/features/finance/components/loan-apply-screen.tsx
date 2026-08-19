import {
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  FileText,
  Info,
  Landmark,
  Plus,
  Sparkles,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, PanResponder, ScrollView, StyleSheet, TouchableOpacity, View, TextInput } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/finance/finance-ui';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  apiErrorMessage,
  financeApi,
  type LocalLoanSupportingDocument,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n';
import { typography, spacing } from '@/theme/tokens';

const ELIGIBILITY_REASON_MAP: Record<string, string> = {
  TRANSACTION_PIN_NOT_CONFIGURED: 'Chưa thiết lập mã PIN giao dịch (Smart OTP)',
  RISK_DATA_UNAVAILABLE: 'Dữ liệu đánh giá rủi ro tín dụng chưa khả dụng',
  CREDIT_SCORE_UNAVAILABLE: 'Chưa có điểm đánh giá tín dụng AI',
  CREDIT_SCORE_TOO_LOW: 'Điểm tín dụng AI chưa đạt mức yêu cầu tối thiểu',
  EKYC_NOT_VERIFIED: 'Chưa hoàn tất xác minh danh tính eKYC',
  EKYC_REQUIRED: 'Yêu cầu thực hiện xác minh danh tính eKYC chính chủ',
  EKYC_NOT_APPROVED: 'Hồ sơ eKYC chưa được phê duyệt',
  ACCOUNT_NOT_ACTIVE: 'Tài khoản cá nhân chưa được kích hoạt',
  OVERDUE_LOAN_EXISTS: 'Đang có khoản vay quá hạn chưa hoàn tất',
  ACTIVE_LOAN_EXISTS: 'Đang có khoản vay hiện hữu chưa thanh toán hết',
  BORROWER_PROFILE_INCOMPLETE: 'Thông tin hồ sơ người vay chưa cập nhật đầy đủ',
};

const MAX_SUPPORTING_DOCUMENTS = 5;
const SUPPORTING_DOCUMENT_GRID_SLOTS = 6;
// Keep the document picker grid at exactly three columns and two rows.
const SUPPORTING_DOCUMENT_GRID_COLUMNS = 3;
const SUPPORTING_DOCUMENT_GRID_GAP = 8;
const MAX_SUPPORTING_DOCUMENT_SIZE = 10 * 1024 * 1024;
const SUPPORTED_DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

function inferDocumentMime(name: string, mimeType?: string | null) {
  if (mimeType && SUPPORTED_DOCUMENT_TYPES.includes(mimeType)) return mimeType;
  const extension = name.split('.').pop()?.toLowerCase();
  if (extension === 'pdf') return 'application/pdf';
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  return null;
}

function FormInput({ label, value, onChangeText, placeholder, suffix, trailing, ...props }: any) {
  const theme = useTheme();
  const [isFocused, setFocused] = useState(false);
  return (
    <View style={{ gap: spacing.xs }}>
      <AppText style={{ color: theme.foreground, fontSize: 13, fontWeight: '700', marginBottom: 2 }}>{label}</AppText>
      <View
        style={{
          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          backgroundColor: theme.input, borderColor: isFocused ? theme.focusRing : theme.border, borderWidth: 1,
          borderRadius: 8, minHeight: 42, paddingHorizontal: 12
        }}
      >
        <TextInput
          {...props}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholderTextColor={theme.placeholder}
          selectionColor={theme.focusRing}
          style={{ flex: 1, fontSize: 12, fontWeight: '400', minHeight: 40, paddingVertical: 0, color: theme.inputForeground }}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
        />
        {suffix ? <AppText style={{ fontSize: 12, color: theme.mutedForeground, fontWeight: '400', marginLeft: 8 }}>{suffix}</AppText> : null}
        {trailing ? trailing : null}
      </View>
      {props.helperText ? <AppText color="mutedForeground" style={{ fontSize: 10.5, marginTop: 0 }}>{props.helperText}</AppText> : null}
    </View>
  );
}

function RangeSlider({
  hint,
  min,
  max,
  step,
  value,
  onChange,
  formatValue,
}: {
  hint: string;
  min: number;
  max: number;
  step: number;
  value: string;
  onChange: (value: number) => void;
  formatValue: (value: number) => string;
}) {
  const theme = useTheme();
  const trackWidthRef = useRef(0);
  const onChangeRef = useRef(onChange);
  const [dragPercentage, setDragPercentage] = useState<number | null>(null);
  onChangeRef.current = onChange;
  const safeStep = Math.max(step, 0.000001);
  const numericValue = Number(value);
  const clampedValue = Number.isFinite(numericValue)
    ? Math.min(max, Math.max(min, numericValue))
    : min;
  const steppedValue = Math.min(
    max,
    Math.max(min, Number((min + Math.round((clampedValue - min) / safeStep) * safeStep).toFixed(6))),
  );
  const valuePercentage = max > min ? ((steppedValue - min) / (max - min)) * 100 : 0;
  const percentage = dragPercentage ?? valuePercentage;
  const updateFromTouch = useCallback((locationX: number) => {
    const width = trackWidthRef.current;
    if (width <= 0 || max <= min) return;
    const ratio = Math.min(1, Math.max(0, locationX / width));
    setDragPercentage(ratio * 100);
    const next = min + ratio * (max - min);
    onChangeRef.current(Math.min(max, Math.max(min, Number((min + Math.round((next - min) / safeStep) * safeStep).toFixed(6)))));
  }, [max, min, safeStep]);
  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => max > min,
    onMoveShouldSetPanResponder: () => max > min,
    onPanResponderGrant: (event) => updateFromTouch(event.nativeEvent.locationX),
    onPanResponderMove: (event) => updateFromTouch(event.nativeEvent.locationX),
    onPanResponderRelease: () => setDragPercentage(null),
    onPanResponderTerminate: () => setDragPercentage(null),
  }), [max, min, updateFromTouch]);

  return (
    <View style={{ gap: 2 }}>
      <View
        {...panResponder.panHandlers}
        onLayout={(event) => {
          const width = event.nativeEvent.layout.width;
          trackWidthRef.current = width;
        }}
        style={{ height: 30, justifyContent: 'center' }}
      >
        <View style={{ backgroundColor: theme.border, borderRadius: 4, height: 4, overflow: 'hidden', width: '100%' }}>
          <View style={{ backgroundColor: theme.primary, height: '100%', width: `${percentage}%` }} />
        </View>
        <View style={{ backgroundColor: theme.primary, borderColor: theme.background, borderRadius: 10, borderWidth: 2, height: 16, left: `${percentage}%`, position: 'absolute', transform: [{ translateX: -8 }], width: 16 }} />
      </View>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText color="mutedForeground" style={{ fontSize: 10 }}>{formatValue(min)}</AppText>
        <AppText color="mutedForeground" style={{ fontSize: 10 }}>{hint}</AppText>
        <AppText color="mutedForeground" style={{ fontSize: 10 }}>{formatValue(max)}</AppText>
      </View>
    </View>
  );
}

function formatDocumentSize(size: number) {
  if (!size) return '';
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function getAmountSliderStep(min: number, max: number) {
  const range = Math.max(0, max - min);
  if (range >= 5_000_000) return 10_000;
  if (range >= 500_000) return 5_000;
  if (range >= 100_000) return 1_000;
  return Math.max(1, Math.round(range / 100));
}

function getInterestSliderStep(min: number, max: number) {
  return max > min ? 0.01 : 0.1;
}

type SupportingDocumentGridItem =
  | { kind: 'add' }
  | { kind: 'document'; document: LocalLoanSupportingDocument }
  | { kind: 'empty'; index: number };

function LoanSupportingDocumentGrid({
  documents,
  maxFiles,
  onAdd,
  onRemove,
}: {
  documents: LocalLoanSupportingDocument[];
  maxFiles: number;
  onAdd: () => void;
  onRemove: (localId: string) => void;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const canAdd = documents.length < maxFiles;
  const [gridWidth, setGridWidth] = useState(0);
  const gridSlotSize = gridWidth > 0
    ? (gridWidth - SUPPORTING_DOCUMENT_GRID_GAP * (SUPPORTING_DOCUMENT_GRID_COLUMNS - 1)) / SUPPORTING_DOCUMENT_GRID_COLUMNS
    : 0;
  const slotDimensions = gridSlotSize > 0
    ? { height: gridSlotSize, width: gridSlotSize }
    : { aspectRatio: 1, width: '31%' as const };
  const emptySlotCount = Math.max(
    0,
    SUPPORTING_DOCUMENT_GRID_SLOTS - documents.length - (canAdd ? 1 : 0),
  );
  const gridItems: SupportingDocumentGridItem[] = [
    ...(canAdd ? [{ kind: 'add' as const }] : []),
    ...documents.map((document) => ({ kind: 'document' as const, document })),
    ...Array.from({ length: emptySlotCount }, (_, index) => ({ kind: 'empty' as const, index })),
  ];
  const gridRows = [
    gridItems.slice(0, SUPPORTING_DOCUMENT_GRID_COLUMNS),
    gridItems.slice(SUPPORTING_DOCUMENT_GRID_COLUMNS, SUPPORTING_DOCUMENT_GRID_SLOTS),
  ];

  const renderGridItem = (item: SupportingDocumentGridItem) => {
    if (item.kind === 'add') {
      return (
        <TouchableOpacity
          key="add-supporting-document"
          accessibilityRole="button"
          accessibilityLabel={t('finance.loanApply.form.supportingDocumentsAdd' as any)}
          activeOpacity={0.8}
          onPress={onAdd}
          style={{
            alignItems: 'center',
            backgroundColor: `${theme.primary}08`,
            borderColor: theme.primary,
            borderRadius: 12,
            borderStyle: 'dashed',
            borderWidth: 1.5,
            justifyContent: 'center',
            padding: 8,
            ...slotDimensions,
          }}
        >
          <Plus color={theme.primary} size={30} strokeWidth={1.8} />
          <AppText style={{ color: theme.primary, fontSize: 11, fontWeight: '600', marginTop: 4, textAlign: 'center' }}>
            {t('finance.loanApply.form.supportingDocumentsAdd' as any)}
          </AppText>
        </TouchableOpacity>
      );
    }

    if (item.kind === 'empty') {
      return (
        <View
          key={`empty-supporting-document-slot-${item.index}`}
          style={{
            alignItems: 'center',
            backgroundColor: `${theme.primary}08`,
            borderColor: `${theme.primary}99`,
            borderRadius: 12,
            borderStyle: 'dashed',
            borderWidth: 1.5,
            justifyContent: 'center',
            ...slotDimensions,
          }}
        >
          <AppText style={{ color: theme.mutedForeground, fontSize: 13, fontWeight: '600' }}>
            {t('finance.loanApply.form.supportingDocumentsSlot' as any)} {item.index + 1}
          </AppText>
        </View>
      );
    }

    const { document } = item;
    const isImage = document.mimeType.startsWith('image/');
    const isUploading = document.status === 'UPLOADING';
    const isFailed = document.status === 'FAILED';
    return (
      <View
        key={document.localId}
        style={{
          backgroundColor: theme.input,
          borderColor: isFailed ? theme.destructive : theme.border,
          borderRadius: 12,
          borderWidth: 1,
          overflow: 'hidden',
          position: 'relative',
          ...slotDimensions,
        }}
      >
        <View style={{ flex: 1, justifyContent: 'center', minHeight: 0 }}>
          {isImage ? (
            <Image resizeMode="cover" source={{ uri: document.uri }} style={{ flex: 1, height: '100%', width: '100%' }} />
          ) : (
            <View style={{ alignItems: 'center', gap: 3, justifyContent: 'center' }}>
              <FileText color={theme.primary} size={32} strokeWidth={1.6} />
              <AppText style={{ color: theme.primary, fontSize: 10, fontWeight: '700' }}>PDF</AppText>
            </View>
          )}
          {isUploading ? (
            <View style={{ ...StyleSheet.absoluteFillObject, alignItems: 'center', backgroundColor: '#00000035', justifyContent: 'center' }}>
              <ActivityIndicator color="#FFFFFF" />
            </View>
          ) : null}
        </View>
        <View style={{ backgroundColor: `${theme.input}F2`, gap: 1, paddingHorizontal: 7, paddingVertical: 5 }}>
          <AppText color="foreground" numberOfLines={1} style={{ fontSize: 10.5, fontWeight: '600' }}>
            {document.name}
          </AppText>
          {document.size ? (
            <AppText color="mutedForeground" numberOfLines={1} style={{ fontSize: 9.5 }}>
              {formatDocumentSize(document.size)}
            </AppText>
          ) : null}
        </View>
        <TouchableOpacity
          accessibilityLabel={t('finance.loanApply.form.supportingDocumentsRemove' as any)}
          hitSlop={6}
          onPress={() => onRemove(document.localId)}
          style={{ alignItems: 'center', backgroundColor: theme.destructive, borderRadius: 12, height: 24, justifyContent: 'center', position: 'absolute', right: 6, top: 6, width: 24 }}
        >
          <XCircle color="#FFFFFF" size={16} />
        </TouchableOpacity>
        {isFailed ? (
          <View style={{ backgroundColor: `${theme.destructive}E6`, bottom: 0, left: 0, paddingHorizontal: 6, paddingVertical: 3, position: 'absolute', right: 0 }}>
            <AppText color="background" numberOfLines={1} style={{ fontSize: 9, textAlign: 'center' }}>
              {t('finance.loanApply.form.supportingDocumentsFailed' as any)}
            </AppText>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={{ gap: 8 }}>
      <AppText style={{ color: theme.foreground, fontSize: 13, fontWeight: '700' }}>
        {t('finance.loanApply.form.supportingDocumentsTitle' as any)}
      </AppText>
      <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
        {t('finance.loanApply.form.supportingDocumentsSubtitle' as any)}
      </AppText>

      <View onLayout={({ nativeEvent }) => setGridWidth(nativeEvent.layout.width)} style={{ gap: SUPPORTING_DOCUMENT_GRID_GAP }}>
        {gridRows.map((row, rowIndex) => (
          <View key={`supporting-document-row-${rowIndex}`} style={{ flexDirection: 'row', gap: SUPPORTING_DOCUMENT_GRID_GAP }}>
            {row.map(renderGridItem)}
          </View>
        ))}
      </View>

      <AppText color="mutedForeground" style={{ fontSize: 10.5 }} variant="caption">
        {t('finance.loanApply.form.supportingDocumentsFormats' as any)}
      </AppText>
    </View>
  );
}

function formatEligibilityReason(reason: string): string {
  if (ELIGIBILITY_REASON_MAP[reason]) {
    return ELIGIBILITY_REASON_MAP[reason];
  }
  return reason
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function LoanApplyScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();

  const eligibilityResource = useFinanceResource(
    useCallback(() => financeApi.checkEligibility(), []),
  );
  const productResource = useFinanceResource(
    useCallback(() => financeApi.loanProducts(), []),
  );

  useFocusEffect(
    useCallback(() => {
      // Reload resource silently (or with loading state) to get fresh status
      eligibilityResource.reload();
      productResource.reload();
    }, [eligibilityResource.reload, productResource.reload])
  );

  const [selectedProductId, setSelectedProductId] = useState<number>();
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState('');
  const [termMonths, setTermMonths] = useState('');
  const [requestedInterestRate, setRequestedInterestRate] = useState('');
  const [supportingDocuments, setSupportingDocuments] = useState<LocalLoanSupportingDocument[]>([]);
  const [error, setError] = useState<string>();

  const selectedProduct = productResource.data?.find((p) => p.id === selectedProductId);

  const canonicalLoanIntent = selectedProduct?.loanIntent ?? selectedProduct?.purposeCategory ?? null;
  const purposeCategoryLabel = canonicalLoanIntent
    ? t(`finance.loanApply.form.intentOptions.${canonicalLoanIntent}` as any)
    : '';

  const generatePurposeSuggestion = () => {
    if (!canonicalLoanIntent || !purposeCategoryLabel) return;
    const template = t('finance.loanApply.form.purposeSuggestionTemplate' as any);
    setPurpose(template.replace('{{category}}', purposeCategoryLabel));
    setError(undefined);
  };

  const pickSupportingDocuments = async () => {
    const remaining = MAX_SUPPORTING_DOCUMENTS - supportingDocuments.length;
    if (remaining <= 0) {
      setError(t('finance.loanApply.form.supportingDocumentsMax' as any));
      return;
    }
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: true,
      type: SUPPORTED_DOCUMENT_TYPES,
    });
    if (result.canceled) return;
    const picked = result.assets.slice(0, remaining);
    const invalid = picked.find((asset) => {
      const size = asset.size ?? 0;
      return !inferDocumentMime(asset.name, asset.mimeType) || size > MAX_SUPPORTING_DOCUMENT_SIZE;
    });
    if (invalid) {
      setError(t('finance.loanApply.form.supportingDocumentsInvalid' as any));
      return;
    }
    setSupportingDocuments((current) => [
      ...current,
      ...picked.map((asset, index) => ({
        localId: `${Date.now()}-${index}-${asset.name}`,
        mimeType: inferDocumentMime(asset.name, asset.mimeType) as string,
        name: asset.name,
        size: asset.size ?? 0,
        status: 'PENDING' as const,
        uri: asset.uri,
      })),
    ]);
    setError(undefined);
  };

  // Loading State
  if (eligibilityResource.loading || productResource.loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle="Kiểm tra điều kiện và tạo hồ sơ vay"
          title="Đăng ký vay vốn"
        />
        <LoadingState />
      </View>
    );
  }

  // Eligibility Error State
  if (eligibilityResource.error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle="Kiểm tra điều kiện vay vốn"
          title="Đăng ký vay vốn"
        />
        <ErrorState
          message={apiErrorMessage(eligibilityResource.error)}
          onRetry={eligibilityResource.reload}
        />
      </View>
    );
  }

  // NOT ELIGIBLE STATE (Redesigned Loan Eligibility Screen)
  if (eligibilityResource.data && !eligibilityResource.data.eligible) {
    const reasons = eligibilityResource.data.reasons || ['Chưa đáp ứng đủ tiêu chí vay vốn'];

    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle="Kết quả kiểm tra điều kiện vay vốn P2P"
          title="Điều kiện vay vốn"
        />

        <ScrollView
          contentContainerStyle={{
            padding: 16,
            paddingBottom: (insets?.bottom || 0) + 40,
            gap: 12,
            alignItems: 'center',
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
            {/* Top Warning Banner */}
            <View
              style={{
                alignItems: 'center',
                backgroundColor: `${theme.destructive}15`,
                borderColor: `${theme.destructive}40`,
                borderRadius: 16,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 12,
                padding: 14,
                width: '100%',
              }}
            >
              <ShieldAlert color={theme.destructive} size={28} />
              <View style={{ flex: 1 }}>
                <AppText style={{ color: theme.destructive, fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                  Chưa đủ điều kiện đăng ký vay
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 12, marginTop: 2 }} variant="caption">
                  Tài khoản của bạn tạm thời chưa đáp ứng đủ điều kiện theo quy định P2P.
                </AppText>
              </View>
            </View>

            {/* Card 1: Tiêu chí chưa đạt */}
            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingTop: 14,
                paddingBottom: 6,
                width: '100%',
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                <View style={{ backgroundColor: '#FEE2E2', borderRadius: 10, padding: 6 }}>
                  <XCircle color={theme.destructive} size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    Chi tiết tiêu chí chưa đạt
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Vui lòng bổ sung để tiếp tục tạo khoản vay
                  </AppText>
                </View>
              </View>

              <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

              {reasons.map((reason, index) => {
                const isPinMissing = reason === 'TRANSACTION_PIN_NOT_CONFIGURED';
                const isEkycMissing =
                  reason === 'EKYC_NOT_VERIFIED' ||
                  reason === 'EKYC_REQUIRED' ||
                  reason === 'EKYC_NOT_APPROVED';

                return (
                  <View key={index}>
                    <View style={{ paddingVertical: 10 }}>
                      <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: 10 }}>
                        <XCircle color={theme.destructive} size={18} style={{ marginTop: 2 }} />
                        <View style={{ flex: 1 }}>
                          <AppText style={{ fontSize: 13, fontWeight: '600', color: theme.foreground }} variant="body">
                            {formatEligibilityReason(reason)}
                          </AppText>

                          {isPinMissing ? (
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={() => router.push('/settings/transaction-pin')}
                              style={{
                                alignSelf: 'flex-start',
                                backgroundColor: '#EFF6FF',
                                borderColor: '#BFDBFE',
                                borderRadius: 20,
                                borderWidth: 1,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                marginTop: 6,
                              }}
                            >
                              <AppText style={{ color: '#2563EB', fontSize: 12, fontWeight: '700' }} variant="caption">
                                Thiết lập ngay
                              </AppText>
                              <ChevronRight color="#2563EB" size={14} />
                            </TouchableOpacity>
                          ) : null}

                          {isEkycMissing ? (
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={() => router.push('/(app)/ekyc')}
                              style={{
                                alignSelf: 'flex-start',
                                backgroundColor: '#EFF6FF',
                                borderColor: '#BFDBFE',
                                borderRadius: 20,
                                borderWidth: 1,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                marginTop: 6,
                              }}
                            >
                              <AppText style={{ color: '#2563EB', fontSize: 12, fontWeight: '700' }} variant="caption">
                                Xác minh ngay
                              </AppText>
                              <ChevronRight color="#2563EB" size={14} />
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      </View>
                    </View>
                    {index < reasons.length - 1 ? (
                      <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} />
                    ) : null}
                  </View>
                );
              })}
            </View>

            {/* Card 2: Hướng dẫn khắc phục */}
            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingTop: 14,
                paddingBottom: 14,
                width: '100%',
                gap: 10,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, padding: 6 }}>
                  <Info color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    Các bước cần thực hiện
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Hướng dẫn để nhanh chóng đủ điều kiện vay
                  </AppText>
                </View>
              </View>

              <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

              <View style={{ gap: 10, marginTop: 4 }}>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <ShieldCheck color="#2563EB" size={18} />
                  <AppText style={{ fontSize: 12.5, flex: 1 }} variant="body">
                    Hoàn tất xác minh danh tính eKYC (CCCD & khuôn mặt).
                  </AppText>
                </View>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <CheckCircle2 color="#10B981" size={18} />
                  <AppText style={{ fontSize: 12.5, flex: 1 }} variant="body">
                    Đảm bảo không có khoản nợ quá hạn trên nền tảng.
                  </AppText>
                </View>
              </View>
            </View>


          </View>
        </ScrollView>
      </View>
    );
  }

  if (productResource.error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle="Tải danh sách gói vay"
          title="Đăng ký vay vốn"
        />
        <ErrorState
          message={apiErrorMessage(productResource.error)}
          onRetry={productResource.reload}
        />
      </View>
    );
  }

  if (!productResource.data || productResource.data.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle={t('finance.loanApply.chooseProductSubtitle' as any)}
          title={t('finance.loanApply.headerTitle' as any)}
        />
        <EmptyState
          message={t('finance.loanApply.noProductsMessage' as any)}
          title={t('finance.loanApply.noProductsTitle' as any)}
        />
      </View>
    );
  }



  function openPreview() {
    if (!selectedProduct) return;
    const numericAmount = Number(amount);
    const numericTerm = Number(termMonths);
    const numericInterest = Number(requestedInterestRate);
    if (!canonicalLoanIntent) {
      setError(t('finance.loanApply.form.purposeCategoryUnavailable' as any));
      return;
    }
    if (!Number.isFinite(numericAmount) || !Number.isInteger(numericTerm) || !Number.isFinite(numericInterest)) {
      setError(t('finance.loanApply.form.invalidInput' as any));
      return;
    }

    setError(undefined);
    router.push({
      pathname: '/loans/preview',
      params: {
        amount: String(numericAmount),
        loanProductId: String(selectedProduct.id),
        loanIntent: canonicalLoanIntent,
        purpose: purpose.trim(),
        requestedInterestRate: String(numericInterest),
        supportingDocuments: JSON.stringify(supportingDocuments),
        termMonths: String(numericTerm),
      },
    });
  }

  // PRODUCT SELECTION STATE
  if (!selectedProduct) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle={t('finance.loanApply.chooseProductSubtitle' as any)}
          title={t('finance.loanApply.chooseProductHeader' as any)}
        />

        <ScrollView
          contentContainerStyle={{
            alignItems: 'center',
            paddingBottom: (insets?.bottom || 0) + 40,
            paddingHorizontal: 12,
            paddingTop: 10,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
            {productResource.data.map((p) => {
              const nameKey = `finance.loanProducts.${p.shortName}.name` as any;
              const descKey = `finance.loanProducts.${p.shortName}.description` as any;
              const localizedName = t(nameKey) === nameKey ? p.name : t(nameKey);
              const localizedDesc = t(descKey) === descKey ? (p.description || p.shortName) : t(descKey);
              
              const freq = (p.interestFrequencyType === 'Months' || p.interestFrequencyType === 'MONTHS' || p.interestFrequencyType === 'Per month') ? 'month' : (p.interestFrequencyType?.toLowerCase() || 'month');
              const termFreq = (p.termFrequencyType === 'Months' || p.termFrequencyType === 'MONTHS' || p.termFrequencyType === 'Per month') ? 'months' : (p.termFrequencyType?.toLowerCase() || 'months');

              return (
              <View
                key={p.id}
                style={{
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  borderRadius: 16,
                  borderWidth: 1,
                  padding: 14,
                  gap: 12,
                  width: '100%',
                }}
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                  <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, padding: 8 }}>
                    <CircleDollarSign color="#2563EB" size={22} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: 15, fontWeight: '700' }} variant="bodyStrong">
                      {localizedName}
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                      {localizedDesc}
                    </AppText>
                  </View>
                </View>

                <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

                <View style={{ flexDirection: 'column', gap: 12 }}>
                  <View>
                    <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                      {t('finance.loanApply.limit' as any)}
                    </AppText>
                    <AppText style={{ fontSize: 13, fontWeight: '600', marginTop: 2 }}>
                      {p.eligibleForProduct
                        ? `${formatVnd(p.effectiveMinPrincipal)} - ${formatVnd(p.effectiveMaxPrincipal)}`
                        : `${formatVnd(p.principal.min ?? p.effectiveMinPrincipal)} - ${formatVnd(p.principal.max ?? p.effectiveMaxPrincipal)}`}
                    </AppText>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <View style={{ flexBasis: '45%' }}>
                      <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                        {t('finance.loanApply.interestRate' as any)}
                      </AppText>
                      <AppText style={{ fontSize: 13, fontWeight: '600', marginTop: 2 }}>
                        {p.interest.min}% - {p.interest.max}% / {t(`finance.loanApply.frequency.${freq}` as any)}
                      </AppText>
                    </View>
                    <View style={{ flexBasis: '45%' }}>
                      <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                        {t('finance.loanApply.term' as any)}
                      </AppText>
                      <AppText style={{ fontSize: 13, fontWeight: '600', marginTop: 2 }}>
                        {p.term.min} - {p.term.max} {t(`finance.loanApply.frequency.${termFreq}` as any)}
                      </AppText>
                    </View>
                  </View>
                </View>

                <AppButton
                  disabled={!p.eligibleForProduct}
                  onPress={() => {
                    if (!p.eligibleForProduct) return;
                    setSelectedProductId(p.id);
                    setAmount(String(p.effectiveMinPrincipal));
                    setTermMonths(String(p.term.default || p.term.min || ''));
                    setRequestedInterestRate(String(p.interest.default || p.interest.min || ''));
                  }}
                  style={{ width: '100%' }}
                  textStyle={{ fontSize: 13, fontWeight: '600' }}
                >
                  {p.eligibleForProduct
                    ? t('finance.loanApply.chooseThisProduct' as any)
                    : t('finance.loanApply.unavailableProduct' as any)}
                </AppButton>
              </View>
            )})}
          </View>
        </ScrollView>
      </View>
    );
  }

  // FORM INPUT STATE
  const selNameKey = `finance.loanProducts.${selectedProduct.shortName}.name` as any;
  const selLocalizedName = t(selNameKey) === selNameKey ? selectedProduct.name : t(selNameKey);

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader
        onBack={() => setSelectedProductId(undefined)}
        subtitle={`${t('finance.loanApply.productSubtitlePrefix' as any)} ${selLocalizedName}`}
        title={t('finance.loanApply.headerTitle' as any)}
      />

      <ScrollView
        contentContainerStyle={{
          alignItems: 'center',
          paddingBottom: (insets?.bottom || 0) + 40,
          paddingHorizontal: 12,
          paddingTop: 10,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              padding: 12,
              gap: 10,
              width: '100%',
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
              <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, padding: 6 }}>
                <Landmark color="#2563EB" size={20} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                  Điền thông tin yêu cầu vay
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 11.5 }} variant="caption">
                  Vui lòng điền chính xác thông tin khoản vay
                </AppText>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            <FormInput
              label={t('finance.loanApply.form.intent' as any)}
              editable={false}
              placeholder={t('finance.loanApply.form.intentPlaceholder' as any)}
              value={purposeCategoryLabel}
            />
            {!canonicalLoanIntent ? (
              <AppText color="destructive" style={{ fontSize: 12 }} variant="caption">
                {t('finance.loanApply.form.purposeCategoryUnavailable' as any)}
              </AppText>
            ) : null}
            <FormInput
              label={t('finance.loanApply.form.purpose' as any)}
              onChangeText={setPurpose}
              placeholder={t('finance.loanApply.form.purposePlaceholder' as any)}
              trailing={(
                <TouchableOpacity
                  accessibilityLabel={t('finance.loanApply.form.purposeGenerate' as any)}
                  accessibilityRole="button"
                  disabled={!canonicalLoanIntent}
                  hitSlop={8}
                  onPress={generatePurposeSuggestion}
                  style={{ alignItems: 'center', justifyContent: 'center', marginLeft: 8, opacity: canonicalLoanIntent ? 1 : 0.35 }}
                >
                  <Sparkles color={canonicalLoanIntent ? theme.primary : theme.mutedForeground} size={18} strokeWidth={2} />
                </TouchableOpacity>
              )}
              value={purpose}
            />
            <FormInput
              helperText={`${t('finance.loanApply.form.limitHelper' as any)}: ${formatVnd(selectedProduct.effectiveMinPrincipal)} \u2013 ${formatVnd(selectedProduct.effectiveMaxPrincipal)}`}
              keyboardType="numeric"
              label={t('finance.loanApply.form.amount' as any)}
              onChangeText={(t: string) => setAmount(t.replace(/[^0-9]/g, ''))}
              placeholder="Nhập số tiền cần vay"
              value={amount ? amount.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : ''}
              suffix="đ"
            />
            <RangeSlider
              formatValue={formatVnd}
              hint={t('finance.loanApply.form.quickSelectHint' as any)}
              max={selectedProduct.effectiveMaxPrincipal}
              min={selectedProduct.effectiveMinPrincipal}
              onChange={(value) => setAmount(String(Math.round(value)))}
              step={getAmountSliderStep(selectedProduct.effectiveMinPrincipal, selectedProduct.effectiveMaxPrincipal)}
              value={amount}
            />
            <FormInput
              helperText={`${t('finance.loanApply.form.termHelper' as any)}: ${selectedProduct.term.min} \u2013 ${selectedProduct.term.max} ${t(`finance.loanApply.frequency.${selectedProduct.termFrequencyType === 'Months' || selectedProduct.termFrequencyType === 'MONTHS' || selectedProduct.termFrequencyType === 'Per month' ? 'months' : (selectedProduct.termFrequencyType?.toLowerCase() || 'months')}` as any)}`}
              keyboardType="numeric"
              label={t('finance.loanApply.form.term' as any)}
              onChangeText={(t: string) => setTermMonths(t.replace(/[^0-9]/g, ''))}
              placeholder="Nhập kỳ hạn"
              value={termMonths}
              suffix={t(`finance.loanApply.frequency.${selectedProduct.termFrequencyType === 'Months' || selectedProduct.termFrequencyType === 'MONTHS' || selectedProduct.termFrequencyType === 'Per month' ? 'months' : (selectedProduct.termFrequencyType?.toLowerCase() || 'months')}` as any)}
            />
            <RangeSlider
              formatValue={(value) => `${Math.round(value)} ${t(`finance.loanApply.frequency.${selectedProduct.termFrequencyType === 'Months' || selectedProduct.termFrequencyType === 'MONTHS' || selectedProduct.termFrequencyType === 'Per month' ? 'months' : (selectedProduct.termFrequencyType?.toLowerCase() || 'months')}` as any)}`}
              hint={t('finance.loanApply.form.quickSelectHint' as any)}
              max={selectedProduct.term.max ?? selectedProduct.term.default}
              min={selectedProduct.term.min ?? selectedProduct.term.default}
              onChange={(value) => setTermMonths(String(Math.round(value)))}
              step={1}
              value={termMonths}
            />
            <FormInput
              helperText={`${t('finance.loanApply.form.interestHelper' as any)}: ${selectedProduct.interest.min}% \u2013 ${selectedProduct.interest.max}% / ${t(`finance.loanApply.frequency.${selectedProduct.interestFrequencyType === 'Months' || selectedProduct.interestFrequencyType === 'MONTHS' || selectedProduct.interestFrequencyType === 'Per month' ? 'month' : (selectedProduct.interestFrequencyType?.toLowerCase() || 'month')}` as any)}`}
              keyboardType="numeric"
              label={t('finance.loanApply.form.interest' as any)}
              onChangeText={(t: string) => setRequestedInterestRate(t.replace(/[^0-9.]/g, ''))}
              placeholder="Nhập lãi suất"
              value={requestedInterestRate}
              suffix={`% / ${t(`finance.loanApply.frequency.${selectedProduct.interestFrequencyType === 'Months' || selectedProduct.interestFrequencyType === 'MONTHS' || selectedProduct.interestFrequencyType === 'Per month' ? 'month' : (selectedProduct.interestFrequencyType?.toLowerCase() || 'month')}` as any)}`}
            />
            <RangeSlider
              formatValue={(value) => `${Number(value.toFixed(2))}%`}
              hint={t('finance.loanApply.form.quickSelectHint' as any)}
              max={selectedProduct.interest.max ?? selectedProduct.interest.default}
              min={selectedProduct.interest.min ?? selectedProduct.interest.default}
              onChange={(value) => setRequestedInterestRate(String(Number(value.toFixed(2))))}
              step={getInterestSliderStep(selectedProduct.interest.min ?? selectedProduct.interest.default, selectedProduct.interest.max ?? selectedProduct.interest.default)}
              value={requestedInterestRate}
            />
            {error ? (
              <AppText color="destructive" style={{ fontSize: 12 }} variant="caption">
                {error}
              </AppText>
            ) : null}

            <LoanSupportingDocumentGrid
              documents={supportingDocuments}
              maxFiles={MAX_SUPPORTING_DOCUMENTS}
              onAdd={() => void pickSupportingDocuments()}
              onRemove={(localId) => setSupportingDocuments((current) => current.filter((item) => item.localId !== localId))}
            />

            <AppButton
              disabled={!canonicalLoanIntent}
              onPress={openPreview}
              style={{ marginTop: 8 }}
              textStyle={{ fontSize: 13 }}
            >
              {t('finance.loanApply.form.preview' as any)}
            </AppButton>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
