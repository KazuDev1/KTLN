import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { LogOut } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';

type LogoutConfirmModalProps = {
  visible: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  loading?: boolean;
  title?: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
};

export function LogoutConfirmModal({
  visible,
  onClose,
  onConfirm,
  loading = false,
  title = 'Đăng xuất',
  message = 'Bạn có chắc muốn đăng xuất khỏi tài khoản không? Mọi phiên hiện tại sẽ bị kết thúc.',
  confirmLabel = 'Đăng xuất',
  cancelLabel = 'Hủy',
}: LogoutConfirmModalProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [scaleAnim] = useState(() => new Animated.Value(0.88));
  const [opacityAnim] = useState(() => new Animated.Value(0));
  const [backdropAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 8,
          tension: 65,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      scaleAnim.setValue(0.88);
      opacityAnim.setValue(0);
      backdropAnim.setValue(0);
    }
  }, [visible, scaleAnim, opacityAnim, backdropAnim]);

  if (!visible) return null;

  const DANGER_COLOR = '#EF4444';
  const DANGER_SOFT = '#DC2626';

  return (
    <Modal
      animationType="none"
      navigationBarTranslucent
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
        <BlurView intensity={18} tint="dark" style={StyleSheet.absoluteFill} />
        <Pressable style={StyleSheet.absoluteFill} onPress={loading ? undefined : onClose} />
      </Animated.View>

      <View style={styles.centeredContainer}>
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
              opacity: opacityAnim,
              transform: [{ scale: scaleAnim }],
              marginBottom: Math.max(insets.bottom + 16, 20),
              shadowColor: DANGER_COLOR,
            },
          ]}
        >
          {/* Icon zone */}
          <View style={styles.iconZone}>
            <LinearGradient
              colors={[`${DANGER_COLOR}28`, `${DANGER_COLOR}08`, 'transparent']}
              style={styles.halo}
            />
            <LinearGradient
              colors={[DANGER_COLOR, DANGER_SOFT]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.iconCircle}
            >
              <LogOut color="#FFFFFF" size={26} strokeWidth={2.2} />
            </LinearGradient>
          </View>

          {/* Title */}
          <AppText style={styles.title} variant="title">
            {title}
          </AppText>

          {/* Message */}
          <AppText color="mutedForeground" style={styles.message} variant="body">
            {message}
          </AppText>

          {/* Separator */}
          <View style={[styles.separator, { backgroundColor: theme.border }]} />

          {/* Actions */}
          <View style={styles.actionsRow}>
            <Pressable
              disabled={loading}
              onPress={onClose}
              style={({ pressed }) => [
                styles.btn,
                styles.btnCancel,
                {
                  backgroundColor: pressed ? theme.border : theme.input,
                  borderColor: theme.mutedForeground,
                },
              ]}
            >
              <AppText style={{ fontSize: 13, fontWeight: '700' }} color="foreground" variant="body">
                {cancelLabel}
              </AppText>
            </Pressable>

            <Pressable
              disabled={loading}
              onPress={() => void onConfirm()}
              style={({ pressed }) => [
                styles.btn,
                styles.btnDanger,
                {
                  backgroundColor: pressed ? DANGER_SOFT : DANGER_COLOR,
                  opacity: loading ? 0.75 : 1,
                },
              ]}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <LogOut color="#FFFFFF" size={15} strokeWidth={2.2} />
                  <AppText
                    style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700', letterSpacing: 0.2 }}
                    variant="body"
                  >
                    {confirmLabel}
                  </AppText>
                </>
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
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  centeredContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    // Pointer events fall through to the backdrop underneath
    pointerEvents: 'box-none',
  },
  card: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 22,
    paddingBottom: 16,
    alignItems: 'center',
    elevation: 24,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
  },
  iconZone: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    position: 'relative',
  },
  halo: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 36,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
  },
  dangerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 12,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  title: {
    textAlign: 'center',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    marginBottom: 6,
  },
  message: {
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 14,
    paddingHorizontal: 4,
  },
  separator: {
    width: '100%',
    height: StyleSheet.hairlineWidth,
    marginBottom: 12,
  },
  actionsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  btn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  btnDanger: {
    elevation: 4,
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 6,
  },
  btnCancel: {
    borderWidth: 1.5,
  },
});
