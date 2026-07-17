import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet } from 'react-native';
import { z } from 'zod';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { InfoCard } from '@/components/finance/finance-ui';
import { spacing } from '@/theme/tokens';

type AmountFormValues = { amount: string };

export function AmountActionForm({ buttonLabel, helper, label = 'Số tiền', onSubmit }: { buttonLabel: string; helper?: string; label?: string; onSubmit: (amount: number) => void }) {
  const schema = useMemo(() => z.object({ amount: z.string().min(1, 'Vui lòng nhập số tiền.').refine((value) => Number(value.replace(/[^0-9]/g, '')) > 0, 'Số tiền phải lớn hơn 0.') }), []);
  const form = useForm<AmountFormValues>({ defaultValues: { amount: '' }, mode: 'onTouched', resolver: zodResolver(schema) });
  function submit(values: AmountFormValues) { onSubmit(Number(values.amount.replace(/[^0-9]/g, ''))); }
  return <InfoCard><Controller control={form.control} name="amount" render={({ field, fieldState }) => <AppInput error={fieldState.error?.message} inputMode="numeric" keyboardType="numeric" label={label} onBlur={field.onBlur} onChangeText={field.onChange} placeholder="Ví dụ: 5.000.000" value={field.value} />}/>{helper ? <AppText color="mutedForeground" variant="caption">{helper}</AppText> : null}<AppButton onPress={form.handleSubmit(submit)}>{buttonLabel}</AppButton></InfoCard>;
}

type MessageFormValues = { message: string };
export function MessageActionForm({ buttonLabel, label, placeholder, onSubmit }: { buttonLabel: string; label: string; placeholder: string; onSubmit: (message: string) => void }) {
  const schema = useMemo(() => z.object({ message: z.string().min(10, 'Vui lòng nhập ít nhất 10 ký tự.') }), []);
  const form = useForm<MessageFormValues>({ defaultValues: { message: '' }, mode: 'onTouched', resolver: zodResolver(schema) });
  return <InfoCard><Controller control={form.control} name="message" render={({ field, fieldState }) => <AppInput error={fieldState.error?.message} label={label} multiline numberOfLines={4} onBlur={field.onBlur} onChangeText={field.onChange} placeholder={placeholder} style={styles.multiline} value={field.value} />}/><AppButton onPress={form.handleSubmit((values) => onSubmit(values.message))}>{buttonLabel}</AppButton></InfoCard>;
}

const styles = StyleSheet.create({ multiline: { minHeight: 96, paddingVertical: spacing.sm, textAlignVertical: 'top' } });
