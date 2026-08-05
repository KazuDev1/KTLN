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
import Svg, { Circle, Defs, Path, Pattern, Rect } from 'react-native-svg';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
import { formatPhoneInputDisplay, sanitizePhoneInput } from '@/features/auth/utils/normalize-phone-number';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

export function AuthScaffold({
  children,
  footer = true,
}: {
  children: ReactNode;
  footer?: boolean;
}) {
  const theme = useTheme();
  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
        <View style={[styles.glow, styles.topGlow, { backgroundColor: theme.primary }]} />
        <View style={[styles.glow, styles.bottomGlow, { backgroundColor: theme.focusRing }]} />
        <Svg height="100%" style={StyleSheet.absoluteFillObject} width="100%">
          <Defs>
            <Pattern height="20" id="authDots" patternUnits="userSpaceOnUse" width="20">
              <Circle cx="2" cy="2" fill={theme.mutedForeground} opacity={0.22} r="1.15" />
            </Pattern>
          </Defs>
          <Rect fill="url(#authDots)" height="150" opacity={0.42} width="150" x="20" y="72" />
          <Circle cx="395" cy="195" fill="none" opacity={0.32} r="158" stroke={theme.border} />
          <Circle cx="-20" cy="690" fill="none" opacity={0.26} r="180" stroke={theme.border} />
          <Path
            d="M-50 270 C 80 205, 176 340, 302 278 S 470 224, 540 310"
            fill="none"
            opacity={0.16}
            stroke={theme.focusRing}
            strokeWidth="1.2"
          />
        </Svg>
      </View>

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
  const theme = useTheme();

  return (
    <View style={styles.loginBrand}>
      <View style={[styles.loginBrandMark, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
        <Svg height="60" viewBox="0 0 60 60" width="60">
          <Defs>
            <Path
              d="M14 50C14 33 14 16 14 16C14 16 18 10 24 10C30 10 33 15 33 19C33 26 30 31 28 37L24 50H14Z"
              fill={theme.primary}
              id="leftStroke"
            />
          </Defs>
          <Circle cx="18" cy="17" fill={theme.primary} opacity={0.88} r="5.4" />
          <Circle cx="41" cy="17" fill={theme.primary} opacity={0.88} r="5.4" />
          <Path
            d="M14 48L20 24C21 20 24 16 28 16C32 16 36 20 38 25L46 48"
            fill="none"
            stroke={theme.primary}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="10"
          />
        </Svg>
      </View>
      <View style={styles.loginBrandCopy}>
        <AppText style={styles.loginBrandTitle} variant="bodyStrong">P2P LENDING</AppText>
        <AppText color="mutedForeground" style={styles.loginBrandSubtitle} variant="caption">
          Kết nối nhu cầu - Gia tăng giá trị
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
      {error ? <AppText color="destructive" style={styles.error} variant="caption">{error}</AppText> : null}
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
            <AppText variant="bodyStrong">+84</AppText>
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
  const isDisabled = disabled || loading;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      disabled={isDisabled}
      onPress={onPress}
      scaleTo={isDisabled ? 1 : 0.975}
      style={[
        styles.primaryButton,
        {
          backgroundColor: theme.primary,
          opacity: isDisabled ? 0.55 : 1,
          shadowColor: theme.primary,
        },
      ]}>
      {loading ? <ActivityIndicator color={theme.primaryForeground} /> : null}
      <AppText color="primaryForeground" style={styles.buttonText} variant="bodyStrong">{children}</AppText>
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
  scrollContent: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 18, paddingVertical: spacing.xl },
  content: { alignSelf: 'center', maxWidth: 430, width: '100%' },
  glow: { borderRadius: 999, opacity: 0.1, position: 'absolute' },
  topGlow: { height: 330, right: -140, top: -130, width: 330 },
  bottomGlow: { bottom: -150, height: 380, left: -165, opacity: 0.07, width: 380 },
  brand: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg, paddingHorizontal: 4 },
  brandMark: { alignItems: 'center', borderRadius: 16, height: 50, justifyContent: 'center', width: 50 },
  brandName: { fontSize: 16 },
  card: {
    borderRadius: 30,
    borderWidth: 1,
    elevation: 12,
    gap: spacing.lg,
    paddingHorizontal: 22,
    paddingVertical: 24,
    shadowOffset: { height: 14, width: 0 },
    shadowOpacity: 0.28,
    shadowRadius: 28,
  },
  header: { alignItems: 'center', gap: spacing.xs },
  headerCenter: { alignItems: 'center' },
  headerLeft: { alignItems: 'flex-start' },
  title: { fontSize: 28, lineHeight: 34, textAlign: 'center' },
  titleLeft: { textAlign: 'left' },
  subtitle: { maxWidth: 320, textAlign: 'center' },
  subtitleLeft: { maxWidth: '100%', textAlign: 'left' },
  field: { gap: spacing.xs },
  fieldLabel: { fontSize: 12, letterSpacing: 0.15 },
  inputShell: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 52,
    paddingHorizontal: 14,
  },
  input: { flex: 1, fontSize: 15, fontWeight: '600', minHeight: 50, paddingVertical: 0 },
  error: { lineHeight: 16 },
  phonePrefix: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  prefixDivider: { height: 24, marginHorizontal: 2, width: 1 },
  eyeButton: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 40 },
  primaryButton: {
    alignItems: 'center',
    borderRadius: radii.md,
    elevation: 8,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    shadowOffset: { height: 8, width: 0 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
    width: '100%',
  },
  buttonText: { fontSize: 15 },
  checkboxRow: { alignItems: 'center', flexDirection: 'row', gap: 9, minHeight: 44 },
  checkbox: { alignItems: 'center', borderRadius: 7, borderWidth: 1.5, height: 20, justifyContent: 'center', width: 20 },
  checkmark: { fontSize: 12, fontWeight: '900', lineHeight: 14 },
  checkboxLabel: { flexShrink: 1, fontSize: 13 },
  footer: { alignItems: 'center', gap: 2, paddingTop: spacing.lg },
  footerText: { fontSize: 10, opacity: 0.72, textAlign: 'center' },
  loginBrand: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  loginBrandMark: {
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    height: 64,
    justifyContent: 'center',
    overflow: 'hidden',
    width: 64,
  },
  loginBrandCopy: {
    justifyContent: 'center',
  },
  loginBrandTitle: {
    fontSize: 17,
    letterSpacing: 0.4,
  },
  loginBrandSubtitle: {
    marginTop: 2,
  },
});
