import { radii, spacing, modernBankingColors } from '@/theme/tokens';
import Constants from 'expo-constants';
import { StatusBar } from 'expo-status-bar';
import { Eye, EyeOff, LockKeyhole, Phone, ShieldCheck } from 'lucide-react-native';
import {
  forwardRef,
  ReactNode,
  useState,
} from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
import { formatPhoneInputDisplay, sanitizePhoneInput } from '@/features/auth/utils/normalize-phone-number';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';

export function AuthScaffold({
  children,
  footer = true,
}: {
  children: ReactNode;
  footer?: boolean;
}) {
  const theme = useTheme();
  const { isDark } = useAppTheme();
  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView
          bounces={false}
          contentContainerStyle={styles.scrollContent}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.content}>
            {children}
            {footer ? (
              <View style={styles.footer}>
                <AppText color="mutedForeground" style={styles.footerText} variant="caption">
                  Phiên bản {version}
                </AppText>
                <AppText color="mutedForeground" style={styles.footerText} variant="caption">
                  © 2026 P2P Lending. All rights reserved.
                </AppText>
              </View>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function AuthBrand() {
  const theme = useTheme();

  return (
    <View style={styles.brand}>
      <View style={[styles.brandMark, { backgroundColor: theme.primary }]}>
        <ShieldCheck color={theme.primaryForeground} size={24} strokeWidth={2.4} />
      </View>
      <View>
        <AppText style={styles.brandName} variant="bodyStrong">P2P Lending</AppText>
        <AppText color="mutedForeground" variant="caption">Nền tảng vay ngang hàng an toàn</AppText>
      </View>
    </View>
  );
}

export function AuthLoginBrand() {
  return (
    <View style={styles.loginBrand}>
      <View style={styles.loginBrandCopy}>
        <AppText style={styles.loginBrandTitle} variant="bodyStrong">P2P LENDING</AppText>
        <AppText color="mutedForeground" style={styles.loginBrandSubtitle} variant="caption">
          Kết nối nhu cầu — Gia tăng giá trị
        </AppText>
      </View>
    </View>
  );
}

export function AuthCard({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surfaceElevated,
          borderColor: theme.border,
          shadowColor: theme.shadow,
        },
        style,
      ]}>
      {children}
    </View>
  );
}

export function AuthHeader({
  align = 'center',
  title,
  subtitle,
  subtitleNumberOfLines,
}: {
  align?: 'center' | 'left';
  title: string;
  subtitle?: string;
  subtitleNumberOfLines?: number;
}) {
  return (
    <View style={[styles.header, align === 'left' ? styles.headerLeft : styles.headerCenter]}>
      <AppText style={[styles.title, align === 'left' ? styles.titleLeft : null]} variant="display">
        {title}
      </AppText>
      {subtitle ? (
        <AppText
          color="mutedForeground"
          numberOfLines={subtitleNumberOfLines}
          style={[styles.subtitle, align === 'left' ? styles.subtitleLeft : null]}
          variant="body">
          {subtitle}
        </AppText>
      ) : null}
    </View>
  );
}

export type AuthInputProps = TextInputProps & {
  error?: string;
  icon?: ReactNode;
  label: string;
  rightAccessory?: ReactNode;
};

export const AuthInput = forwardRef<TextInput, AuthInputProps>(function AuthInput(
  { editable = true, error, icon, label, onBlur, onFocus, rightAccessory, style, ...props },
  ref,
) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.field}>
      <AppText style={styles.fieldLabel} variant="label">{label}</AppText>
      <View
        style={[
          styles.inputShell,
          {
            backgroundColor: theme.input,
            borderColor: error ? theme.destructive : focused ? theme.primary : theme.border,
            opacity: editable ? 1 : 0.62,
          },
        ]}>
        {icon}
        <TextInput
          {...props}
          ref={ref}
          editable={editable}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          placeholderTextColor={theme.placeholder}
          selectionColor={theme.focusRing}
          style={[styles.input, { color: theme.inputForeground }, style]}
        />
        {rightAccessory}
      </View>
      {error ? <AppText color="destructive" numberOfLines={1} style={styles.error} variant="caption">{error}</AppText> : null}
    </View>
  );
});

export const AuthPhoneInput = forwardRef<TextInput, Omit<AuthInputProps, 'icon'>>(
  function AuthPhoneInput({ onChangeText, ...props }, ref) {
    const theme = useTheme();
    const displayValue = typeof props.value === 'string'
      ? formatPhoneInputDisplay(props.value)
      : props.value;

    return (
      <AuthInput
        {...props}
        value={displayValue}
        ref={ref}
        autoComplete="tel"
        icon={
          <View style={styles.phonePrefix}>
            <Phone color={theme.mutedForeground} size={18} />
            <AppText style={{ fontSize: 14 }} variant="bodyStrong">+84</AppText>
            <View style={[styles.prefixDivider, { backgroundColor: theme.border }]} />
          </View>
        }
        inputMode="tel"
        keyboardType="phone-pad"
        onChangeText={(value) => onChangeText?.(sanitizePhoneInput(value))}
        textContentType="telephoneNumber"
      />
    );
  },
);

export const AuthPasswordInput = forwardRef<TextInput, Omit<AuthInputProps, 'icon' | 'rightAccessory'>>(
  function AuthPasswordInput(props, ref) {
    const theme = useTheme();
    const [visible, setVisible] = useState(false);

    return (
      <AuthInput
        {...props}
        ref={ref}
        autoComplete="password"
        icon={<LockKeyhole color={theme.mutedForeground} size={18} />}
        rightAccessory={
          <Pressable
            accessibilityLabel={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => setVisible((value) => !value)}
            style={styles.eyeButton}>
            {visible
              ? <EyeOff color={theme.mutedForeground} size={20} />
              : <Eye color={theme.mutedForeground} size={20} />}
          </Pressable>
        }
        secureTextEntry={!visible}
        textContentType="password"
      />
    );
  },
);

export function AuthPrimaryButton({
  children,
  disabled,
  loading,
  onPress,
}: {
  children: ReactNode;
  disabled?: boolean;
  loading?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const [pressed, setPressed] = useState(false);
  const isDisabled = Boolean(disabled);
  const isBusy = isDisabled || Boolean(loading);
  const backgroundColor = isDisabled
    ? theme.disabled
    : pressed
      ? theme.primaryPressed
      : theme.primaryButton;
  const textColor = isDisabled ? theme.disabledForeground : theme.primaryForeground;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      disabled={isBusy}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      scaleTo={isBusy ? 1 : 0.98}
      style={{ width: '100%' }}
    >
      <View
        style={[
          styles.primaryButtonGradient,
          {
            backgroundColor,
          },
        ]}
      >
        {loading ? <ActivityIndicator color={textColor} style={{ marginRight: 8 }} /> : null}
        <AppText style={[styles.buttonTextGradient, { color: textColor }]}>{children}</AppText>
      </View>
    </AnimatedPressable>
  );
}

export function AuthCheckbox({
  checked,
  label,
  onPress,
}: {
  checked: boolean;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      hitSlop={8}
      onPress={onPress}
      style={styles.checkboxRow}>
      <View
        style={[
          styles.checkbox,
          {
            backgroundColor: checked ? theme.primary : theme.input,
            borderColor: checked ? theme.primary : theme.border,
          },
        ]}>
        {checked ? <AppText color="primaryForeground" style={styles.checkmark} variant="caption">✓</AppText> : null}
      </View>
      <AppText color="mutedForeground" style={styles.checkboxLabel} variant="caption">{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.screenHorizontal, paddingVertical: spacing.sectionGap },
  content: { alignSelf: 'center', maxWidth: 430, width: '100%' },
  brand: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg, paddingHorizontal: 4 },
  brandMark: { alignItems: 'center', borderRadius: radii.md, height: 44, justifyContent: 'center', width: 44 },
  brandName: { fontSize: 16 },
  card: {
    borderColor: modernBankingColors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing.componentGap,
    padding: spacing.cardPadding,
  },
  header: { alignItems: 'center', gap: spacing.xs },
  headerCenter: { alignItems: 'center' },
  headerLeft: { alignItems: 'flex-start' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '600' },
  titleLeft: { textAlign: 'left' },
  subtitle: { maxWidth: 320, textAlign: 'center' },
  subtitleLeft: { maxWidth: '100%', textAlign: 'left' },
  field: { gap: spacing.componentGap },
  fieldLabel: { fontSize: 13, letterSpacing: 0.1 },
  inputShell: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 52,
    paddingHorizontal: spacing.screenHorizontal,
  },
  input: { flex: 1, fontSize: 14, fontWeight: '400', minHeight: 48, paddingVertical: 0 },
  error: { lineHeight: 16 },
  phonePrefix: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  prefixDivider: { height: 24, marginHorizontal: 2, width: 1 },
  eyeButton: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 40, marginRight: -6 },
  primaryButtonGradient: {
    alignItems: 'center',
    borderRadius: radii.md,
    flexDirection: 'row',
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: spacing.screenHorizontal,
    width: '100%',
  },
  buttonTextGradient: {
    fontSize: 15,
    fontWeight: '600',
  },
  checkboxRow: { alignItems: 'center', flexDirection: 'row', gap: 9, minHeight: 44 },
  checkbox: { alignItems: 'center', borderRadius: 7, borderWidth: 1.5, height: 20, justifyContent: 'center', width: 20 },
  checkmark: { fontSize: 12, fontWeight: '900', lineHeight: 14 },
  checkboxLabel: { flexShrink: 1, fontSize: 13 },
  footer: { alignItems: 'center', gap: 2, paddingTop: spacing.lg },
  footerText: { fontSize: 11, opacity: 0.72, textAlign: 'center' },
  loginBrand: {
    alignItems: 'center',
    alignSelf: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
    width: '100%',
  },
  loginBrandCopy: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginBrandTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  loginBrandSubtitle: {
    marginTop: 2,
    textAlign: 'center',
  },
});
