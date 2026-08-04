import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, ShieldCheck, X } from 'lucide-react-native';
import { ReactNode, useEffect, useRef } from 'react';
import { Animated, Image, ImageSourcePropType, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

type ActionTone = 'primary' | 'warning';

export type AppActionSheetAction = {
  id: string;
  label: string;
  description: string;
  illustration: ImageSourcePropType;
  badge?: string;
  tone?: ActionTone;
  onPress: () => void;
  disabled?: boolean;
};

type AppActionSheetProps = {
  visible: boolean;
  title: string;
  description?: string;
  actions: AppActionSheetAction[];
  onClose: () => void;
  cancelLabel?: string;
  securityNotice?: { title: string; description: string };
  headerAccessory?: ReactNode;
};

/** Reusable fintech-style action sheet with illustration-led choices. */
export function AppActionSheet({
  visible,
  title,
  description,
  actions,
  onClose,
  cancelLabel = 'Hủy',
  securityNotice,
  headerAccessory,
}: AppActionSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(520)).current;

  useEffect(() => {
    if (!visible) return;
    translateY.setValue(520);
    Animated.spring(translateY, {
      damping: 22,
      mass: 0.82,
      stiffness: 220,
      toValue: 0,
      useNativeDriver: true,
    }).start();
  }, [translateY, visible]);

  return (
    <Modal animationType="fade" onRequestClose={onClose} statusBarTranslucent transparent visible={visible}>
      <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
        <Pressable accessibilityRole="button" onPress={onClose} style={StyleSheet.absoluteFill} />
        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surfaceElevated,
              paddingBottom: Math.max(insets.bottom, spacing.sm),
              transform: [{ translateY }],
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <AppText style={styles.title} variant="title">
                {title}
              </AppText>
              {description ? (
              <AppText color="mutedForeground" numberOfLines={1} style={styles.description} variant="body">
                  {description}
                </AppText>
              ) : null}
            </View>
            {headerAccessory}
            <Pressable
              accessibilityLabel="Đóng"
              accessibilityRole="button"
              onPress={onClose}
              style={[styles.closeButton, { backgroundColor: theme.primaryLight, borderColor: `${theme.primary}24` }]}
            >
              <X color={theme.primary} size={22} strokeWidth={2.5} />
            </Pressable>
          </View>

          <View style={styles.actions}>
            {actions.map((action) => {
              const tone = action.tone ?? 'primary';
              const accent = tone === 'warning' ? theme.warning : theme.primary;
              const gradient = tone === 'warning'
                ? [theme.input, `${theme.warning}12`] as const
                : [theme.input, `${theme.primary}12`] as const;

              return (
                <AnimatedPressable
                  accessibilityLabel={action.label}
                  accessibilityRole="button"
                  android_ripple={{ color: `${accent}16` }}
                  disabled={action.disabled}
                  key={action.id}
                  onPress={() => {
                    onClose();
                    action.onPress();
                  }}
                  pressedOpacity={0.96}
                  scaleTo={0.98}
                  style={[styles.action, { borderColor: `${accent}38`, opacity: action.disabled ? 0.5 : 1 }]}
                >
                  <LinearGradient colors={gradient} end={{ x: 1, y: 1 }} start={{ x: 0, y: 0 }} style={styles.actionGradient}>
                    <View style={styles.actionCopy}>
                      <AppText style={styles.actionLabel} variant="bodyStrong">
                        {action.label}
                      </AppText>
                      <AppText color="mutedForeground" numberOfLines={1} style={styles.actionDescription} variant="body">
                        {action.description}
                      </AppText>
                      {action.badge ? (
                        <View style={[styles.badge, { backgroundColor: `${accent}12` }]}>
                          <AppText numberOfLines={1} style={{ color: accent, fontSize: 11 }} variant="caption">
                            {action.badge}
                          </AppText>
                        </View>
                      ) : null}
                    </View>
                    <Image accessibilityIgnoresInvertColors source={action.illustration} style={styles.illustration} />
                    <View style={[styles.chevron, { backgroundColor: theme.surfaceElevated, borderColor: `${accent}20` }]}>
                      <ChevronRight color={accent} size={21} strokeWidth={2.6} />
                    </View>
                  </LinearGradient>
                </AnimatedPressable>
              );
            })}
          </View>

          {securityNotice ? (
            <View style={[styles.securityNotice, { backgroundColor: `${theme.primary}0C`, borderColor: `${theme.primary}22` }]}>
              <View style={[styles.securityIcon, { backgroundColor: `${theme.primary}16` }]}>
                <ShieldCheck color={theme.primary} size={23} strokeWidth={2.2} />
              </View>
              <View style={styles.securityCopy}>
                <AppText style={[styles.securityTitle, { color: theme.primary }]} variant="bodyStrong">
                  {securityNotice.title}
                </AppText>
                <AppText color="mutedForeground" numberOfLines={1} style={styles.securityDescription} variant="caption">
                  {securityNotice.description}
                </AppText>
              </View>
            </View>
          ) : null}

          <Pressable accessibilityRole="button" onPress={onClose} style={[styles.cancel, { borderColor: theme.border }]}>
            <AppText color="primary" style={styles.cancelLabel} variant="bodyStrong">
              {cancelLabel}
            </AppText>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    gap: spacing.md,
    maxWidth: 620,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    width: '100%',
  },
  handle: { alignSelf: 'center', borderRadius: 999, height: 5, width: 48 },
  header: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.xs },
  headerCopy: { flex: 1, gap: 4, paddingTop: 4 },
  title: { fontSize: 22, letterSpacing: -0.4 },
  description: { fontSize: 13, lineHeight: 18 },
  closeButton: { alignItems: 'center', borderRadius: 22, borderWidth: 1, height: 44, justifyContent: 'center', width: 44 },
  actions: { gap: spacing.sm },
  action: { borderRadius: radii.lg, borderWidth: 1, overflow: 'hidden' },
  actionGradient: { alignItems: 'center', flexDirection: 'row', height: 110, overflow: 'hidden', paddingLeft: spacing.md },
  actionCopy: { flex: 1, gap: 4, maxWidth: '56%', zIndex: 1 },
  actionLabel: { fontSize: 16, letterSpacing: -0.2 },
  actionDescription: { fontSize: 12, lineHeight: 17 },
  badge: { alignSelf: 'flex-start', borderRadius: 999, marginTop: 3, paddingHorizontal: 9, paddingVertical: 3 },
  illustration: { height: 106, marginRight: -12, resizeMode: 'contain', width: 132 },
  chevron: { alignItems: 'center', borderRadius: 22, borderWidth: 1, height: 44, justifyContent: 'center', marginRight: spacing.sm, width: 44, zIndex: 2 },
  securityNotice: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, padding: spacing.sm },
  securityIcon: { alignItems: 'center', borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
  securityCopy: { flex: 1, gap: 2 },
  securityTitle: { fontSize: 14 },
  securityDescription: { fontSize: 11, lineHeight: 16 },
  cancel: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, minHeight: 50, justifyContent: 'center' },
  cancelLabel: { fontSize: 16 },
});
