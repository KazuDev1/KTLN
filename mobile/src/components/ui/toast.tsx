import { createContext, ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle2 } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

type ToastOptions = {
  message: string;
};

type ToastContextValue = {
  showSuccess: (options: ToastOptions) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { formMaxWidth, horizontalPadding } = useResponsive();
  const [message, setMessage] = useState<string | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showSuccess = useCallback(
    ({ message: nextMessage }: ToastOptions) => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      setMessage(nextMessage);
      Animated.timing(opacity, {
        duration: 180,
        toValue: 1,
        useNativeDriver: true,
      }).start();

      timeoutRef.current = setTimeout(() => {
        Animated.timing(opacity, {
          duration: 180,
          toValue: 0,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) {
            setMessage(null);
          }
        });
      }, 3200);
    },
    [opacity],
  );

  const value = useMemo(() => ({ showSuccess }), [showSuccess]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {message ? (
        <View
          pointerEvents="none"
          style={[
            styles.portal,
            {
              left: Math.max(horizontalPadding, insets.left),
              right: Math.max(horizontalPadding, insets.right),
              top: Math.max(insets.top, spacing.md) + spacing.xs,
            },
          ]}
        >
          <Animated.View
            accessibilityRole="alert"
            style={[
              styles.toast,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                maxWidth: formMaxWidth,
                opacity,
                shadowColor: theme.shadow,
                transform: [
                  {
                    translateY: opacity.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-8, 0],
                    }),
                  },
                ],
              },
            ]}>
            <CheckCircle2 color={theme.success} size={18} />
            <AppText variant="bodyStrong" style={styles.message}>
              {message}
            </AppText>
          </Animated.View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error('useToast must be used within ToastProvider');
  }

  return context;
}

const styles = StyleSheet.create({
  portal: {
    left: spacing.lg,
    position: 'absolute',
    right: spacing.lg,
    top: spacing.xl,
    zIndex: 100,
  },
  toast: {
    alignItems: 'center',
    alignSelf: 'center',
    borderRadius: radii.lg,
    borderWidth: 1,
    elevation: 12,
    flexDirection: 'row',
    gap: spacing.sm,
    maxWidth: 440,
    minHeight: 52,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    shadowOffset: { height: 12, width: 0 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    width: '100%',
  },
  message: {
    flex: 1,
  },
});
