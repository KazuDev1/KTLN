import { StatusBar } from 'expo-status-bar';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ReactNode } from 'react';
import { useResponsive } from '@/hooks/use-responsive';
import { getSafeKeyboardBehavior } from '@/theme/responsive';
import { useAppTheme } from '@/theme/theme-provider';

export function AuthFormScreen({ children, dismissOnDrag = false }: { children: ReactNode; dismissOnDrag?: boolean }) {
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useAppTheme();
  const { formMaxWidth, horizontalPadding, isTablet } = useResponsive();

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <KeyboardAvoidingView
        behavior={getSafeKeyboardBehavior(Platform.OS)}
        style={styles.flex}
      >
        <ScrollView
          bounces={false}
          contentContainerStyle={[
            styles.scrollContent,
            {
              justifyContent: isTablet ? 'center' : 'flex-start',
              paddingHorizontal: Math.max(16, horizontalPadding, insets.left + 12, insets.right + 12),
              paddingTop: Math.max(insets.top, 8) + 6,
              paddingBottom: Math.max(insets.bottom, 12) + 12,
            },
          ]}
          keyboardDismissMode={dismissOnDrag ? "on-drag" : "none"}
          keyboardShouldPersistTaps="handled"
          overScrollMode="never"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.content, { maxWidth: formMaxWidth }]}>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  content: {
    alignSelf: 'center',
    width: '100%',
  },
});
