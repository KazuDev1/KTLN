import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react-native';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

function ErrorFallbackView({ onRetry, onGoHome }: { onRetry: () => void; onGoHome: () => void }) {
  const { theme, isDark } = useAppTheme();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.surface }]} edges={['top', 'right', 'bottom', 'left']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScrollView
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        style={styles.scrollView}
      >
        <View style={styles.content}>
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: isDark ? 'rgba(239, 68, 68, 0.14)' : '#FEF2F2' },
            ]}
          >
            <AlertTriangle color={theme.destructive} size={32} strokeWidth={2} />
          </View>

          <AppText accessibilityRole="header" style={[styles.title, { color: theme.foreground }]}>
            {isEn ? 'Something went wrong' : 'Đã xảy ra sự cố hiển thị'}
          </AppText>

          <AppText color="mutedForeground" style={styles.subtitle}>
            {isEn
              ? 'An unexpected display error occurred. You can retry or return to the home screen.'
              : 'Ứng dụng gặp lỗi ngoài ý muốn. Bạn có thể thử tải lại hoặc quay về trang chủ.'}
          </AppText>

          <View style={styles.actions}>
            <Pressable
              accessibilityLabel={isEn ? 'Try again' : 'Thử lại'}
              accessibilityRole="button"
              onPress={onRetry}
              style={({ pressed }) => [
                styles.primaryButton,
                {
                  backgroundColor: theme.primaryButton,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <RotateCcw color={theme.primaryForeground} size={18} strokeWidth={2} />
              <AppText style={[styles.primaryButtonText, { color: theme.primaryForeground }]}>
                {isEn ? 'Try again' : 'Thử lại'}
              </AppText>
            </Pressable>

            <Pressable
              accessibilityLabel={isEn ? 'Go home' : 'Về trang chủ'}
              accessibilityRole="button"
              onPress={onGoHome}
              style={({ pressed }) => [
                styles.secondaryButton,
                {
                  backgroundColor: theme.surfaceSecondary,
                  borderColor: theme.border,
                  opacity: pressed ? 0.82 : 1,
                },
              ]}
            >
              <Home color={theme.foreground} size={18} strokeWidth={2} />
              <AppText style={[styles.secondaryButtonText, { color: theme.foreground }]}>
                {isEn ? 'Go home' : 'Về trang chủ'}
              </AppText>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  private mounted = false;

  public componentDidMount(): void {
    this.mounted = true;
  }

  public componentWillUnmount(): void {
    this.mounted = false;
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[ErrorBoundary]', error.message, errorInfo.componentStack);
  }

  private handleRetry = (): void => {
    if (this.mounted) {
      this.setState({ hasError: false, error: null });
    }
  };

  private handleGoHome = (): void => {
    try {
      router.replace('/home');
    } catch {
      // Navigation reset is best-effort during error recovery.
    }
    if (this.mounted) {
      this.setState({ hasError: false, error: null });
    }
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return this.props.fallback ?? <ErrorFallbackView onGoHome={this.handleGoHome} onRetry={this.handleRetry} />;
  }
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  content: {
    alignItems: 'center',
    maxWidth: 400,
    width: '100%',
  },
  iconCircle: {
    alignItems: 'center',
    borderRadius: 36,
    height: 72,
    justifyContent: 'center',
    marginBottom: 18,
    width: 72,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 24,
    textAlign: 'center',
  },
  actions: {
    gap: 10,
    width: '100%',
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 10,
    flexDirection: 'row',
    gap: 8,
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    width: '100%',
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryButton: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    width: '100%',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
