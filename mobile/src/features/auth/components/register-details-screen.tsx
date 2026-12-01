import { StyleSheet, View } from 'react-native';

import { AppLogo } from '@/components/common/app-logo';
import { KeyboardAvoidingContainer } from '@/components/layouts/keyboard-avoiding-container';
import { ScreenContainer } from '@/components/layouts/screen-container';
import { AppText } from '@/components/ui/app-text';
import { RegisterForm } from '@/features/auth/components/register-form';
import { useTheme } from '@/hooks/use-theme';
import { maxFormWidth, spacing } from '@/theme/tokens';

export function RegisterDetailsScreen() {
  const theme = useTheme();
  return <ScreenContainer><View style={[styles.background, { backgroundColor: theme.background }]}><KeyboardAvoidingContainer contentContainerStyle={styles.scrollContent}><View style={styles.page}><View style={styles.header}><AppLogo /><AppText color="mutedForeground" variant="body">Bước cuối cùng để tạo tài khoản của bạn.</AppText></View><View style={styles.formWrap}><RegisterForm role="BORROWER" /></View></View></KeyboardAvoidingContainer></View></ScreenContainer>;
}

const styles = StyleSheet.create({ background: { flex: 1 }, page: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 0, paddingVertical: spacing.xl }, scrollContent: { flexGrow: 1 }, header: { gap: spacing.componentGap, marginBottom: spacing.xl }, formWrap: { alignSelf: 'center', maxWidth: maxFormWidth, width: '100%' } });
