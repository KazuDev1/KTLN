import { modernBankingColors } from '@/theme/tokens';
import React, { useMemo, useState } from 'react';
import { Platform, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { CalendarDays, ChevronDown } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import type { ApiRescheduleEligibility, ReschedulePreviewInput } from '@/features/finance/api/finance.api';
import { formatLocaleDate } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

export type RestructuringRequestFormProps = {
  eligibility: ApiRescheduleEligibility;
  defaultFirstDueDate: string;
  maxAdditionalPeriods: number;
  loading?: boolean;
  serverError?: string | null;
  onPreview: (values: ReschedulePreviewInput) => void | Promise<void>;
};

function parseDateOnly(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function formatDateOnly(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function RestructuringRequestForm({
  eligibility, defaultFirstDueDate, maxAdditionalPeriods, loading = false, serverError, onPreview,
}: RestructuringRequestFormProps) {
  const { theme, mode } = useAppTheme();
  const { locale } = useI18n();
  const isDark = mode === 'dark';
  const minimumDate = useMemo(() => parseDateOnly(eligibility.earliestAllowedDate.slice(0, 10)), [eligibility.earliestAllowedDate]);
  const [requestedFirstDueDate, setRequestedFirstDueDate] = useState(() => parseDateOnly(defaultFirstDueDate.slice(0, 10)));
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [additionalPeriods, setAdditionalPeriods] = useState(0);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const borderColor = isDark ? 'rgba(255,255,255,0.1)' : theme.border;
  const reasonError = reason.trim().length < 10 ? 'Lý do cần có ít nhất 10 ký tự.' : null;
  const canSubmit = eligibility.eligible && !reasonError && !loading;
  const choices = useMemo(
    () => [0, 1, 2, 3].filter((value) => value <= maxAdditionalPeriods),
    [maxAdditionalPeriods],
  );

  const submit = () => {
    setTouched(true);
    if (!canSubmit) return;
    void onPreview({ requestedFirstDueDate: formatDateOnly(requestedFirstDueDate), additionalPeriods, reason: reason.trim() });
  };

  const onDateChange = (event: DateTimePickerEvent, value?: Date) => {
    if (Platform.OS === 'android') setShowDatePicker(false);
    if (event.type === 'set' && value) setRequestedFirstDueDate(value);
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.field}>
        <AppText style={styles.label}>Ngày thanh toán mới của kỳ đầu</AppText>
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.75}
          onPress={() => setShowDatePicker(true)}
          style={[styles.dateButton, { backgroundColor: theme.input, borderColor }]}
        >
          <CalendarDays color={theme.primary} size={18} />
          <AppText style={styles.dateButtonText}>{formatLocaleDate(requestedFirstDueDate, locale)}</AppText>
          <ChevronDown color={theme.mutedForeground} size={17} />
        </TouchableOpacity>
        {showDatePicker ? <View style={Platform.OS === 'ios' ? styles.iosPicker : undefined}>
          <DateTimePicker
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            minimumDate={minimumDate}
            mode="date"
            onChange={onDateChange}
            value={requestedFirstDueDate}
          />
          {Platform.OS === 'ios' ? <TouchableOpacity onPress={() => setShowDatePicker(false)} style={[styles.doneButton, { backgroundColor: theme.primary }]}>
            <AppText style={styles.doneText}>Xong</AppText>
          </TouchableOpacity> : null}
        </View> : null}
      </View>
      <View style={[styles.dateHint, { backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : modernBankingColors.primaryLight }]}>
        <CalendarDays color={modernBankingColors.primary} size={15} />
        <AppText style={styles.dateHintText}>
          Ngày sớm nhất: {formatLocaleDate(eligibility.earliestAllowedDate, locale)}
        </AppText>
      </View>

      <View style={styles.field}>
        <AppText style={styles.label}>Số kỳ bổ sung</AppText>
        <View style={styles.periodRow}>
          {choices.map((value) => {
            const active = value === additionalPeriods;
            return (
              <TouchableOpacity
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                key={value}
                onPress={() => setAdditionalPeriods(value)}
                style={[
                  styles.periodChoice,
                  { backgroundColor: active ? theme.primary : theme.input, borderColor: active ? theme.primary : borderColor },
                ]}
              >
                <AppText style={[styles.periodChoiceText, active && styles.activeChoiceText]}>{value}</AppText>
              </TouchableOpacity>
            );
          })}
        </View>
        <AppText color="mutedForeground" style={styles.helperText}>
          Mặc định 0 kỳ; khoản vay sau cơ cấu không vượt quá 24 tháng.
        </AppText>
      </View>

      <View style={styles.field}>
        <AppText style={styles.label}>Lý do chi tiết</AppText>
        <TextInput
          maxLength={2000}
          multiline
          onBlur={() => setTouched(true)}
          onChangeText={setReason}
          placeholder="Mô tả nguyên nhân và kế hoạch trả nợ dự kiến..."
          placeholderTextColor={theme.mutedForeground}
          style={[styles.reasonInput, { backgroundColor: theme.input, borderColor, color: theme.foreground }]}
          textAlignVertical="top"
          value={reason}
        />
        <AppText color={touched && reasonError ? 'destructive' : 'mutedForeground'} style={styles.helperText}>
          {touched && reasonError ? reasonError : `${reason.length}/2000 ký tự`}
        </AppText>
      </View>

      {serverError ? (
        <View style={[styles.serverError, { backgroundColor: isDark ? 'rgba(239,68,68,0.12)' : modernBankingColors.errorBackground }]}>
          <AppText style={styles.serverErrorText}>{serverError}</AppText>
        </View>
      ) : null}

      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.8}
        disabled={!canSubmit}
        onPress={submit}
        style={[styles.submitButton, { backgroundColor: theme.primary, opacity: canSubmit ? 1 : 0.5 }]}
      >
        <AppText style={styles.submitText}>{loading ? 'Đang lập phương án...' : 'Xem phương án dự kiến'}</AppText>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 14 },
  field: { gap: 7 },
  label: { fontSize: 12, fontWeight: '600' },
  dateButton: { alignItems: 'center', borderRadius: 10, borderWidth: 1, flexDirection: 'row', gap: 9, minHeight: 48, paddingHorizontal: 12 },
  dateButtonText: { flex: 1, fontSize: 13, fontWeight: '600' },
  iosPicker: { gap: 6 },
  doneButton: { alignItems: 'center', alignSelf: 'flex-end', borderRadius: 8, paddingHorizontal: 18, paddingVertical: 8 },
  doneText: { color: modernBankingColors.white, fontSize: 12, fontWeight: '700' },
  dateHint: { alignItems: 'center', borderRadius: 8, flexDirection: 'row', gap: 7, marginTop: -7, padding: 9 },
  dateHintText: { color: modernBankingColors.primary, fontSize: 10.5, fontWeight: '600' },
  periodRow: { flexDirection: 'row', gap: 8 },
  periodChoice: { alignItems: 'center', borderRadius: 9, borderWidth: 1, flex: 1, paddingVertical: 10 },
  periodChoiceText: { fontSize: 12, fontWeight: '700' },
  activeChoiceText: { color: modernBankingColors.white },
  helperText: { fontSize: 10, lineHeight: 14 },
  reasonInput: { borderRadius: 10, borderWidth: 1, fontSize: 13, minHeight: 110, padding: 11 },
  serverError: { borderRadius: 9, padding: 10 },
  serverErrorText: { color: modernBankingColors.error, fontSize: 10.5, lineHeight: 15 },
  submitButton: { alignItems: 'center', borderRadius: 10, paddingVertical: 13 },
  submitText: { color: modernBankingColors.white, fontSize: 13, fontWeight: '700' },
});
