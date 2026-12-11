import { useEffect, useState } from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { HandCoins, TrendingUp, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import type { RegistrationRole } from '@/features/auth/types/auth.types';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { modernBankingColors } from '@/theme/tokens';

export type CustomerType = 'INDIVIDUAL';

export type RoleOptionItem = {
  id: string;
  title: string;
  role: RegistrationRole;
  customerType: CustomerType;
  icon: React.ComponentType<{ color: string; size: number; strokeWidth?: number }>;
  color: string;
};

const ROLE_OPTIONS: RoleOptionItem[] = [
  {
    id: 'borrower_individual',
    title: 'Người vay cá nhân',
    role: 'BORROWER',
    customerType: 'INDIVIDUAL',
    icon: HandCoins,
    color: modernBankingColors.warning,
  },
  {
    id: 'investor_individual',
    title: 'Nhà đầu tư cá nhân',
    role: 'INVESTOR',
    customerType: 'INDIVIDUAL',
    icon: TrendingUp,
    color: modernBankingColors.success,
  },
];

type RegistrationRoleModalProps = {
  visible: boolean;
  onClose: () => void;
  onSelectRole: (role: RegistrationRole, customerType: CustomerType) => void;
};

export function RegistrationRoleModal({
  visible,
  onClose,
  onSelectRole,
}: RegistrationRoleModalProps) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { isCompact, modalMaxWidth } = useResponsive();

  const [scaleAnim] = useState(() => new Animated.Value(0.92));
  const [opacityAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 8,
          tension: 80,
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
      navigationBarTranslucent
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <View
        style={[
          styles.backdrop,
          {
            paddingTop: insets.top + 16,
            paddingBottom: insets.bottom + 16,
            paddingLeft: insets.left + 16,
            paddingRight: insets.right + 16,
          },
        ]}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.backdropOverlay,
            { opacity: opacityAnim },
          ]}
        >
          <Pressable onPress={onClose} style={StyleSheet.absoluteFill} />
        </Animated.View>

        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: theme.surfaceElevated || modernBankingColors.surface,
              borderColor: theme.border,
              maxWidth: modalMaxWidth,
              opacity: opacityAnim,
              transform: [{ scale: scaleAnim }],
            },
          ]}
        >
          <View style={styles.headerRow}>
            <AppText style={[styles.title, { color: theme.foreground }]}>
              Chọn vai trò đăng ký
            </AppText>
            <Pressable
              accessibilityLabel="Đóng"
              accessibilityRole="button"
              hitSlop={8}
              onPress={onClose}
              style={[
                styles.closeButton,
                {
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                },
              ]}
            >
              <X color={theme.mutedForeground} size={15} strokeWidth={2.4} />
            </Pressable>
          </View>

          <View style={[styles.gridRow, isCompact && { flexDirection: 'column' }]}>
            {ROLE_OPTIONS.map((item) => {
              const IconComponent = item.icon;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => onSelectRole(item.role, item.customerType)}
                  style={({ pressed }) => [
                    styles.roleButton,
                    {
                      backgroundColor: item.color,
                      opacity: pressed ? 0.86 : 1,
                      transform: [{ scale: pressed ? 0.97 : 1 }],
                    },
                  ]}
                >
                  <IconComponent
                    color={modernBankingColors.white}
                    size={14}
                    strokeWidth={2.3}
                  />
                  <AppText numberOfLines={1} style={styles.roleButtonText}>
                    {item.title}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  backdropOverlay: {
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    maxWidth: 400,
    paddingHorizontal: 14,
    paddingVertical: 18,
    width: '100%',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: '#000000',
          shadowOffset: { height: 6, width: 0 },
          shadowOpacity: 0.18,
          shadowRadius: 16,
        }
      : {
          elevation: 12,
        }),
  },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: {
    flex: 1,
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  closeButton: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  roleButton: {
    alignItems: 'center',
    borderRadius: 10,
    flex: 1,
    flexDirection: 'row',
    gap: 4,
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 0,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  roleButtonText: {
    color: modernBankingColors.white,
    flexShrink: 1,
    fontSize: 10.5,
    fontWeight: '700',
    lineHeight: 15,
    textAlign: 'center',
  },
});
