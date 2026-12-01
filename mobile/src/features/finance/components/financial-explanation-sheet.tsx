import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Calculator, Info, X } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useAppTheme } from '@/theme/theme-provider';

export type FinancialExplanationLine = {
  label: string;
  amount?: number | null;
  detail?: string | null;
};

type FinancialExplanationSheetProps = {
  title: string;
  formulaLines?: string[];
  lines?: FinancialExplanationLine[];
  buttonLabel?: string;
  locale?: 'en' | 'vi';
  renderTrigger?: (onPress: () => void) => React.ReactNode;
};

export function FinancialExplanationSheet({
  title,
  formulaLines = [],
  lines = [],
  buttonLabel = 'Cách tính',
  locale = 'vi',
  renderTrigger,
}: FinancialExplanationSheetProps) {
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const [visible, setVisible] = useState(false);

  return (
    <>
      {renderTrigger ? (
        renderTrigger(() => setVisible(true))
      ) : (
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.75}
          onPress={() => setVisible(true)}
          style={styles.trigger}
        >
          <Info color={theme.primary} size={14} />
          <AppText style={[styles.triggerText, { color: theme.primary }]}>{buttonLabel}</AppText>
        </TouchableOpacity>
      )}

      <Modal
        animationType="slide"
        onRequestClose={() => setVisible(false)}
        transparent
        visible={visible}
      >
        <View style={styles.backdrop}>
          <Pressable
            accessibilityLabel="Đóng giải thích"
            onPress={() => setVisible(false)}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                paddingBottom: 24,
              },
            ]}
          >
            <View style={styles.header}>
              <View style={[styles.icon, { backgroundColor: `${theme.primary}18` }]}>
                <Calculator color={theme.primary} size={18} />
              </View>
              <AppText style={[styles.title, { color: theme.foreground }]}>{title}</AppText>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Đóng"
                onPress={() => setVisible(false)}
                style={styles.closeButton}
              >
                <X color={theme.mutedForeground} size={20} />
              </TouchableOpacity>
            </View>

            <ScrollView bounces={false} contentContainerStyle={styles.content}>
              {formulaLines.length > 0 ? (
                <View style={styles.formula}>
                  {formulaLines.slice(0, 4).map((line, index) => (
                    <AppText key={`${index}-${line}`} style={[styles.formulaText, { color: theme.foreground }]}>
                      {line}
                    </AppText>
                  ))}
                </View>
              ) : null}

              {lines.length > 0 ? (
                <View style={[styles.lines, { borderColor: theme.border, backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)' }]}>
                  {lines.map((line, index) => (
                    <View key={`${line.label}-${index}`} style={styles.line}>
                      <View style={styles.lineText}>
                        <AppText style={[styles.lineLabel, { color: theme.mutedForeground }]}>
                          {line.label}
                        </AppText>
                        {line.detail ? (
                          <AppText style={[styles.lineDetail, { color: theme.mutedForeground }]}>
                            {line.detail}
                          </AppText>
                        ) : null}
                      </View>
                      {line.amount !== null && line.amount !== undefined ? (
                        <AppText style={[styles.lineAmount, { color: theme.foreground }]}>
                          {formatVnd(line.amount, locale)}
                        </AppText>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}

            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(0,0,0,0.48)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    maxHeight: '78%',
    paddingTop: 18,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  icon: {
    alignItems: 'center',
    borderRadius: 11,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
  },
  closeButton: {
    alignItems: 'center',
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  content: {
    gap: 13,
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  formula: {
    gap: 5,
    paddingVertical: 2,
  },
  formulaText: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  lines: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
  },
  line: {
    alignItems: 'center',
    borderBottomColor: 'rgba(127,127,127,0.16)',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    minHeight: 42,
    paddingVertical: 8,
  },
  lineText: {
    flex: 1,
  },
  lineLabel: {
    fontSize: 12,
    lineHeight: 17,
  },
  lineDetail: {
    fontSize: 10,
    lineHeight: 15,
  },
  lineAmount: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'right',
  },
  trigger: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: 4,
    minHeight: 26,
  },
  triggerText: {
    fontSize: 10,
    fontWeight: '700',
  },
});
