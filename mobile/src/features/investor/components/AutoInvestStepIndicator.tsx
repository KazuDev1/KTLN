import React from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { styles } from '@/styles/auto-invest-step-indicator.styles';

const STEPS = ['Thiết lập', 'Xác nhận', 'Hoàn tất'] as const;

type AutoInvestStepIndicatorProps = {
  currentStep: 1 | 2 | 3;
  primaryColor: string;
};

export function AutoInvestStepIndicator({ currentStep, primaryColor }: AutoInvestStepIndicatorProps) {
  return (
    <View style={styles.container}>
      {STEPS.map((label, index) => {
        const step = (index + 1) as 1 | 2 | 3;
        const active = step === currentStep;

        return (
          <React.Fragment key={label}>
            {index > 0 && <View style={[styles.line, active && { backgroundColor: primaryColor }]} />}
            <View style={styles.step}>
              <View style={[styles.circle, active && { backgroundColor: primaryColor }]}>
                <AppText style={[styles.number, active && styles.activeNumber]}>{step}</AppText>
              </View>
              <AppText style={[styles.label, active && styles.activeLabel, active && { color: primaryColor }]}>
                {label}
              </AppText>
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}
