import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { Check, Info } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { AutoInvestStepIndicator } from '@/features/investor/components/AutoInvestStepIndicator';
import { styles } from '@/styles/auto-invest-setup-content.styles';

const TERMS = [3, 6, 12, 24] as const;
const RISKS = [
  { id: 'A', label: 'A - Thấp', description: 'An toàn, rủi ro thấp', color: '#F97316', background: '#FFF3E8' },
  { id: 'B', label: 'B - Trung bình', description: 'Rủi ro vừa phải', color: '#F59E0B', background: '#FFF8E5' },
  { id: 'C', label: 'C - Cao', description: 'Rủi ro cao', color: '#EC4899', background: '#FFF0F6' },
] as const;

type AutoInvestSetupProps = {
  bottomInset: number;
  primaryColor: string;
};

type FieldProps = {
  helper: string;
  label: string;
  onChangeText: (value: string) => void;
  value: string;
};

function MoneyField({ helper, label, onChangeText, value }: FieldProps) {
  return (
    <View style={styles.fieldBlock}>
      <View style={styles.labelRow}>
        <AppText style={styles.fieldLabel}>{label}</AppText>
        <Info color="#64748B" size={13} />
      </View>
      <View style={styles.inputShell}>
        <TextInput
          keyboardType="number-pad"
          onChangeText={onChangeText}
          style={styles.moneyInput}
          value={value}
        />
        <AppText style={styles.currency}>VND</AppText>
      </View>
      <AppText style={styles.helper}>{helper}</AppText>
    </View>
  );
}

function Checkbox({
  checked,
  label,
  onPress,
  primaryColor,
}: {
  checked: boolean;
  label: string;
  onPress: () => void;
  primaryColor: string;
}) {
  return (
    <Pressable onPress={onPress} style={styles.checkboxRow}>
      <View style={[styles.checkbox, checked && { backgroundColor: primaryColor, borderColor: primaryColor }]}> 
        {checked && <Check color="#FFFFFF" size={11} strokeWidth={3} />}
      </View>
      <AppText style={styles.checkboxLabel}>{label}</AppText>
    </Pressable>
  );
}

function SectionTitle({ number, primaryColor, title }: { number: number; primaryColor: string; title: string }) {
  return (
    <View style={styles.sectionTitleRow}>
      <View style={[styles.sectionNumber, { backgroundColor: primaryColor }]}> 
        <AppText style={styles.sectionNumberText}>{number}</AppText>
      </View>
      <AppText style={styles.sectionTitle}>{title}</AppText>
    </View>
  );
}

export function AutoInvestSetup({ bottomInset, primaryColor }: AutoInvestSetupProps) {
  const [budget, setBudget] = useState('10.000.000');
  const [perLoan, setPerLoan] = useState('500.000');
  const [perBorrower, setPerBorrower] = useState('1.000.000');
  const [minimumRate, setMinimumRate] = useState(10);
  const [maximumRate, setMaximumRate] = useState(18);
  const [terms, setTerms] = useState<number[]>([3, 6, 12]);
  const [risks, setRisks] = useState<string[]>(['A', 'B']);
  const [selectedProducts, setSelectedProducts] = useState<number[]>([]);
  const [autoReinvest, setAutoReinvest] = useState(true);
  const loadProducts = useCallback(() => financeApi.investorLoanProducts(), []);
  const { data: products, error, loading, reload } = useFinanceResource(loadProducts);

  const rateMarks = useMemo(() => [5, 10, 15, 20], []);
  const minimumPosition = `${((minimumRate - 5) / 15) * 100}%` as `${number}%`;
  const maximumPosition = `${((maximumRate - 5) / 15) * 100}%` as `${number}%`;

  const toggleValue = <T,>(value: T, values: T[], setter: React.Dispatch<React.SetStateAction<T[]>>) => {
    setter(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);
  };

  const selectRate = (rate: number) => {
    if (Math.abs(rate - minimumRate) <= Math.abs(rate - maximumRate)) {
      setMinimumRate(Math.min(rate, maximumRate));
    } else {
      setMaximumRate(Math.max(rate, minimumRate));
    }
  };

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(bottomInset, 16) + 16 }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <AutoInvestStepIndicator currentStep={1} primaryColor={primaryColor} />

      <SectionTitle number={1} primaryColor={primaryColor} title="Ngân sách và số tiền đầu tư" />
      <MoneyField
        helper="Số tiền tối đa hệ thống được phép phân bổ."
        label="Tổng ngân sách dành cho Auto Invest"
        onChangeText={setBudget}
        value={budget}
      />
      <MoneyField
        helper="Số tiền sẽ dùng để đầu tư cho mỗi khoản vay phù hợp."
        label="Số tiền đầu tư mỗi khoản"
        onChangeText={setPerLoan}
        value={perLoan}
      />
      <MoneyField
        helper="Giới hạn tổng số tiền đầu tư vào cùng một người vay."
        label="Số tiền tối đa cho một người vay"
        onChangeText={setPerBorrower}
        value={perBorrower}
      />

      <SectionTitle number={2} primaryColor={primaryColor} title="Tiêu chí lựa chọn khoản vay" />
      <View style={styles.labelRow}>
        <AppText style={styles.fieldLabel}>Lãi suất mong muốn (%/năm)</AppText>
        <Info color="#64748B" size={13} />
      </View>
      <View style={styles.rateRow}>
        <View style={styles.rateValueBox}><AppText style={styles.rateValue}>{minimumRate}</AppText></View>
        <View style={styles.sliderArea}>
          <View style={styles.sliderTrack} />
          <View style={[styles.sliderSelected, { backgroundColor: primaryColor, left: minimumPosition, right: `${100 - Number.parseFloat(maximumPosition)}%` }]} />
          <View style={[styles.sliderThumb, { backgroundColor: primaryColor, left: minimumPosition }]} />
          <View style={[styles.sliderThumb, { backgroundColor: primaryColor, left: maximumPosition }]} />
        </View>
        <View style={styles.rateValueBox}><AppText style={styles.rateValue}>{maximumRate}</AppText></View>
      </View>
      <View style={styles.rateMarks}>
        {rateMarks.map((rate) => (
          <Pressable key={rate} onPress={() => selectRate(rate)}>
            <AppText style={styles.rateMark}>{rate}%</AppText>
          </Pressable>
        ))}
      </View>

      <AppText style={styles.groupLabel}>Kỳ hạn khoản vay</AppText>
      <View style={styles.optionsWrap}>
        {TERMS.map((term) => (
          <Checkbox
            checked={terms.includes(term)}
            key={term}
            label={`${term} tháng`}
            onPress={() => toggleValue(term, terms, setTerms)}
            primaryColor={primaryColor}
          />
        ))}
      </View>

      <View style={styles.labelRow}>
        <AppText style={styles.groupLabel}>Mức độ rủi ro</AppText>
        <Info color="#64748B" size={13} />
      </View>
      <View style={styles.riskRow}>
        {RISKS.map((risk) => {
          const selected = risks.includes(risk.id);
          return (
            <Pressable
              key={risk.id}
              onPress={() => toggleValue(risk.id, risks, setRisks)}
              style={[styles.riskCard, { backgroundColor: risk.background, borderColor: selected ? risk.color : '#E2E8F0' }]}
            >
              <View style={styles.riskTitleRow}>
                <View style={[styles.checkbox, selected && { backgroundColor: risk.color, borderColor: risk.color }]}> 
                  {selected && <Check color="#FFFFFF" size={10} strokeWidth={3} />}
                </View>
                <AppText style={[styles.riskTitle, { color: risk.color }]}>{risk.label}</AppText>
              </View>
              <AppText style={styles.riskDescription}>{risk.description}</AppText>
            </Pressable>
          );
        })}
      </View>

      <AppText style={styles.groupLabel}>Loại khoản vay</AppText>
      {loading && <ActivityIndicator color={primaryColor} style={styles.loading} />}
      {Boolean(error) && (
        <Pressable onPress={reload} style={styles.errorBox}>
          <AppText style={styles.errorText}>Không thể tải loại khoản vay. Chạm để thử lại.</AppText>
        </Pressable>
      )}
      {!!products?.length && (
        <View style={styles.optionsWrap}>
          {products.map((product) => (
            <Checkbox
              checked={selectedProducts.includes(product.id)}
              key={product.id}
              label={product.name}
              onPress={() => toggleValue(product.id, selectedProducts, setSelectedProducts)}
              primaryColor={primaryColor}
            />
          ))}
        </View>
      )}

      <SectionTitle number={3} primaryColor={primaryColor} title="Tùy chọn nâng cao" />
      <View style={styles.toggleRow}>
        <AppText style={styles.toggleLabel}>Cho phép tái đầu tư tự động tiền gốc trả về</AppText>
        <Switch
          onValueChange={setAutoReinvest}
          thumbColor="#FFFFFF"
          trackColor={{ false: '#CBD5E1', true: primaryColor }}
          value={autoReinvest}
        />
      </View>

      <Pressable
        style={({ pressed }) => [styles.continueButton, { backgroundColor: primaryColor }, pressed && styles.pressed]}
      >
        <AppText style={styles.continueText}>Tiếp tục</AppText>
      </Pressable>
    </ScrollView>
  );
}
