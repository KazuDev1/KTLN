import { LinearGradient } from 'expo-linear-gradient';
import { ShieldCheck, X } from 'lucide-react-native';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Animated, Image, ImageSourcePropType, Modal, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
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
  const { height: viewportHeight, horizontalPadding, isCompact, sheetMaxWidth } = useResponsive();
  const [translateY] = useState(() => new Animated.Value(640));
  const sheetCloseOffset = Math.max(Math.round(viewportHeight * 0.72), 520);

  useEffect(() => {
    if (!visible) return;
    translateY.setValue(sheetCloseOffset);
    Animated.spring(translateY, {
      damping: 22,
      mass: 0.82,
      stiffness: 220,
      toValue: 0,
      useNativeDriver: true,
    }).start();
  }, [sheetCloseOffset, translateY, visible]);

  const panResponder = useMemo(
    () => PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return gestureState.dy > 10 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx);
      },
      onMoveShouldSetPanResponderCapture: (_, gestureState) => {
        return gestureState.dy > 10 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx);
      },
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dy > 0) {
          translateY.setValue(gestureState.dy);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 150 || gestureState.vy > 1.2) {
          Animated.timing(translateY, {
            toValue: sheetCloseOffset,
            duration: 250,
            useNativeDriver: true,
          }).start(() => {
            onClose();
          });
        } else {
          Animated.spring(translateY, {
            damping: 22,
            mass: 0.82,
            stiffness: 220,
            toValue: 0,
            useNativeDriver: true,
          }).start();
        }
      },
    }),
    [onClose, sheetCloseOffset, translateY],
  );

  return (
    <Modal animationType="fade" navigationBarTranslucent onRequestClose={onClose} statusBarTranslucent transparent visible={visible}>
      <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
        <Pressable accessibilityRole="button" onPress={onClose} style={StyleSheet.absoluteFill} />
        <Animated.View
          {...panResponder.panHandlers}
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surfaceElevated,
              maxHeight: Math.round(viewportHeight * 0.88),
              maxWidth: sheetMaxWidth,
              paddingBottom: Math.max(insets.bottom, spacing.sm),
              paddingHorizontal: Math.max(horizontalPadding + 4, insets.left + 8, insets.right + 8),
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
                <AppText color="mutedForeground" numberOfLines={2} style={styles.description} variant="body">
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
              <X color={theme.primary} size={18} strokeWidth={2.5} />
            </Pressable>
          </View>

          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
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
                      <AppText color="mutedForeground" numberOfLines={2} style={styles.actionDescription} variant="body">
                        {action.description}
                      </AppText>
                      {action.badge ? (
                        <View style={[styles.badge, { backgroundColor: `${accent}12` }]}>
                          <AppText style={{ color: accent, fontSize: 11, lineHeight: 15 }} variant="caption">
                            {action.badge}
                          </AppText>
                        </View>
                      ) : null}
                    </View>
                    <Image
                      accessibilityIgnoresInvertColors
                      source={action.illustration}
                      style={[styles.illustration, isCompact && { height: 74, width: 92 }]}
                    />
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
                <AppText color="mutedForeground" numberOfLines={2} style={styles.securityDescription} variant="caption">
                  {securityNotice.description}
                </AppText>
              </View>
            </View>
          ) : null}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { alignItems: 'center', flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    maxWidth: 620,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    width: '100%',
  },
  handle: { alignSelf: 'center', borderRadius: 999, height: 5, width: 48, marginBottom: 8 },
  header: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.xs, marginBottom: 12 },
  headerCopy: { flex: 1, gap: 4, minWidth: 0 },
  title: { fontSize: 18, letterSpacing: -0.4, lineHeight: 24 },
  description: { fontSize: 13, lineHeight: 18 },
  closeButton: { alignItems: 'center', borderRadius: 16, borderWidth: 1, height: 32, justifyContent: 'center', width: 32 },
  actions: { gap: 8, marginBottom: 8 },
  action: { borderRadius: radii.md, borderWidth: 1, overflow: 'hidden' },
  actionGradient: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 100, overflow: 'hidden', paddingLeft: 16, paddingVertical: 12 },
  actionCopy: { flex: 1, gap: 4, minWidth: 0, paddingRight: 8, zIndex: 1 },
  actionLabel: { fontSize: 16, letterSpacing: -0.2, lineHeight: 22 },
  actionDescription: { fontSize: 12, lineHeight: 17 },
  badge: { alignSelf: 'flex-start', borderRadius: 999, marginTop: 3, paddingHorizontal: 9, paddingVertical: 3 },
  illustration: { height: 92, marginRight: -8, resizeMode: 'contain', width: 114 },
  securityNotice: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, padding: spacing.sm },
  securityIcon: { alignItems: 'center', borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
  securityCopy: { flex: 1, gap: 2, minWidth: 0 },
  securityTitle: { fontSize: 14, lineHeight: 20 },
  securityDescription: { fontSize: 11, lineHeight: 16 },
});
