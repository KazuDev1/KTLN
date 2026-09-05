import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Modal, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Fingerprint, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';

type BiometricPromptModalProps = {
  visible: boolean;
  onClose: () => void;
  onConfirm: () => void;
  loading?: boolean;
  title?: string;
  subtitle?: string;
  confirmLabel?: string;
  cancelLabel?: string;
};

export function BiometricPromptModal({
  visible,
  onClose,
  onConfirm,
  loading = false,
  title = 'Bật Vân tay / Face ID',
  subtitle = 'Đăng nhập ứng dụng nhanh chóng và an toàn hơn.',
  confirmLabel = 'Kích hoạt ngay',
  cancelLabel = 'Để sau',
}: BiometricPromptModalProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [scaleAnim] = useState(() => new Animated.Value(0.92));
  const [opacityAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 9,
          tension: 70,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      scaleAnim.setValue(0.92);
      opacityAnim.setValue(0);
    }
  }, [visible, scaleAnim, opacityAnim]);

  if (!visible) return null;

  return (
    <Modal
      animationType="none"
      transparent
      visible={visible}
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={[styles.backdrop, { backgroundColor: 'rgba(0,0,0,0.55)' }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
              opacity: opacityAnim,
              transform: [{ scale: scaleAnim }],
              marginBottom: Math.max(insets.bottom + 12, 16),
            },
          ]}
        >
          {/* Close Icon */}
          <Pressable
            accessibilityLabel="Đóng"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onClose}
            style={[
              styles.closeBtn,
              {
                backgroundColor: theme.input,
                borderColor: theme.border,
              },
            ]}
          >
            <X color={theme.mutedForeground} size={16} strokeWidth={2.4} />
          </Pressable>

          {/* Hero Icon */}
          <View style={styles.iconContainer}>
            <LinearGradient
              colors={[`${theme.primary}20`, `${theme.primary}04`]}
              style={styles.iconGradientHalo}
            />
            <LinearGradient
              colors={[theme.primary, `${theme.primary}D5`]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.iconGradient}
            >
              <Fingerprint color="#FFFFFF" size={30} strokeWidth={2.2} />
            </LinearGradient>
          </View>

          {/* Title & Subtitle */}
          <AppText style={styles.title} variant="title">
            {title}
          </AppText>

          <AppText color="mutedForeground" style={styles.subtitle} variant="body">
            {subtitle}
          </AppText>

          {/* Actions */}
          <View style={styles.actionsRow}>
            <Pressable
              disabled={loading}
              onPress={onClose}
              style={[styles.btn, { backgroundColor: theme.input, borderColor: theme.border }]}
            >
              <AppText color="mutedForeground" style={{ fontSize: 13, fontWeight: '600' }} variant="body">
                {cancelLabel}
              </AppText>
            </Pressable>

            <Pressable
              disabled={loading}
              onPress={onConfirm}
              style={[styles.btn, { backgroundColor: theme.primary, borderColor: theme.primary }]}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <AppText color="primaryForeground" style={{ fontSize: 13, fontWeight: '700' }} variant="body">
                  {confirmLabel}
                </AppText>
              )}
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 330,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 16,
    alignItems: 'center',
    position: 'relative',
    elevation: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
  },
  closeBtn: {
    position: 'absolute',
    right: 12,
    top: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    position: 'relative',
  },
  iconGradientHalo: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 38,
  },
  iconGradient: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
  },
  title: {
    textAlign: 'center',
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
  },
  subtitle: {
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 18,
    fontSize: 13,
    lineHeight: 18,
  },
  actionsRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  btn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
