import { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { type Edge, SafeAreaView } from 'react-native-safe-area-context';

import { useResponsive } from '@/hooks/use-responsive';
import { useTheme } from '@/hooks/use-theme';

export function ScreenContainer({
  children,
  style,
  maxWidth,
  edges,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  maxWidth?: number;
  edges?: Edge[];
}) {
  const theme = useTheme();
  const { horizontalPadding } = useResponsive();

  return (
    <SafeAreaView edges={edges} style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.content,
          { paddingHorizontal: horizontalPadding },
          maxWidth ? { alignSelf: 'center', maxWidth, width: '100%' } : null,
          style,
        ]}
      >
        {children}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
});
