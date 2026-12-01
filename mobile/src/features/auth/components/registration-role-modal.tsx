import { modernBankingColors } from '@/theme/tokens';
import { useEffect, useState } from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import {
  Building2,
  HandCoins,
  Landmark,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import type { RegistrationRole } from '@/features/auth/types/auth.types';
import { useTheme } from '@/hooks/use-theme';

export type CustomerType = 'INDIVIDUAL' | 'BUSINESS';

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
    color: modernBankingColors.warning, // Cam hổ phách
  },
  {
    id: 'investor_individual',
    title: 'Nhà đầu tư cá nhân',
    role: 'INVESTOR',
    customerType: 'INDIVIDUAL',
    icon: TrendingUp,
    color: modernBankingColors.success, // Xanh ngọc
  },
  {
    id: 'borrower_business',
    title: 'Doanh nghiệp vay',
    role: 'BORROWER',
    customerType: 'BUSINESS',
    icon: Building2,
    color: modernBankingColors.primary, // Xanh dương
  },
  {
    id: 'investor_business',
    title: 'Doanh nghiệp đầu tư',
    role: 'INVESTOR',
    customerType: 'BUSINESS',
    icon: Landmark,
    color: modernBankingColors.primary, // Tím chàm
  },
];

type RegistrationRoleModalProps = {
  visible: boolean;
  showBusinessRoles?: boolean;
  onClose: () => void;
  onSelectRole: (role: RegistrationRole, customerType: CustomerType) => void;
};

export function RegistrationRoleModal({
  visible,
  showBusinessRoles = true,
  onClose,
  onSelectRole,
}: RegistrationRoleModalProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [scaleAnim] = useState(() => new Animated.Value(0.92));
  const [opacityAnim] = useState(() => new Animated.Value(0));
  const [contentOpacity] = useState(() => new Animated.Value(1));
  const [devRole, setDevRole] = useState<RoleOptionItem | null>(null);
  const [prevVisible, setPrevVisible] = useState(visible);

  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (!visible) {
      setDevRole(null);
    }
  }

  useEffect(() => {
    if (visible) {
      contentOpacity.setValue(1);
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
  }, [visible, scaleAnim, opacityAnim, contentOpacity]);

  if (!visible) return null;

  const handleRolePress = (item: RoleOptionItem) => {
    if (item.customerType === 'BUSINESS') {
      Animated.sequence([
        Animated.timing(contentOpacity, {
          toValue: 0,
          duration: 80,
          useNativeDriver: true,
        }),
        Animated.timing(contentOpacity, {
          toValue: 1,
          duration: 140,
          useNativeDriver: true,
        }),
      ]).start();
      setDevRole(item);
      return;
    }
    onSelectRole(item.role, item.customerType);
  };

  const handleBackToRoles = () => {
    Animated.sequence([
      Animated.timing(contentOpacity, {
        toValue: 0,
        duration: 80,
        useNativeDriver: true,
      }),
      Animated.timing(contentOpacity, {
        toValue: 1,
        duration: 140,
        useNativeDriver: true,
      }),
    ]).start();
    setDevRole(null);
  };

  const renderButton = (item: RoleOptionItem) => {
    const IconComponent = item.icon;
    return (
      <Pressable
        key={item.id}
        accessibilityRole="button"
        onPress={() => handleRolePress(item)}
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
          size={15}
          strokeWidth={2.4}
        />
        <AppText
          numberOfLines={2}
          style={styles.roleButtonText}
        >
          {item.title}
        </AppText>
      </Pressable>
    );
  };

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
        {/* Backdrop tap to close */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.backdropOverlay,
            { opacity: opacityAnim },
          ]}
        >
          <Pressable onPress={onClose} style={StyleSheet.absoluteFill} />
        </Animated.View>

        {/* Centered Modal Card */}
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: theme.surfaceElevated || modernBankingColors.surface,
              opacity: opacityAnim,
              transform: [{ scale: scaleAnim }],
            },
          ]}
        >
          {devRole ? (
            /* In-Development Feature Modal View */
            <Animated.View style={{ opacity: contentOpacity, width: '100%' }}>
              <View style={styles.headerRow}>
                <AppText style={styles.title}>Thông báo</AppText>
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

              <View style={styles.devBody}>
                <View
                  style={[
                    styles.devIconWrapper,
                    {
                      backgroundColor: `${devRole.color}15`,
                      borderColor: `${devRole.color}35`,
                    },
                  ]}
                >
                  <devRole.icon color={devRole.color} size={28} strokeWidth={2.2} />
                  <View style={styles.devSparkleBadge}>
                    <Sparkles color={modernBankingColors.warning} size={11} strokeWidth={2.5} />
                  </View>
                </View>

                <AppText style={styles.devTitle}>Tính năng đang phát triển</AppText>

                <View
                  style={[
                    styles.devRolePill,
                    {
                      backgroundColor: `${devRole.color}15`,
                      borderColor: `${devRole.color}35`,
                    },
                  ]}
                >
                  <View style={[styles.devRoleDot, { backgroundColor: devRole.color }]} />
                  <AppText style={[styles.devRolePillText, { color: devRole.color }]}>
                    {devRole.title}
                  </AppText>
                </View>

                <AppText style={styles.devDescription}>
                  Hình thức đăng ký dành cho Doanh nghiệp hiện đang trong quá trình phát triển và hoàn thiện.
                </AppText>
                <AppText style={styles.devSubDescription}>
                  Tính năng sẽ sớm khả dụng trong các bản cập nhật tiếp theo. Quý khách vui lòng quay lại sau!
                </AppText>
              </View>

              <View style={styles.devActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={onClose}
                  style={({ pressed }) => [
                    styles.devPrimaryButton,
                    {
                      backgroundColor: theme.primary,
                      opacity: pressed ? 0.88 : 1,
                    },
                  ]}
                >
                  <AppText style={styles.devPrimaryButtonText}>Đã hiểu</AppText>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={handleBackToRoles}
                  style={({ pressed }) => [
                    styles.devSecondaryButton,
                    {
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <AppText style={[styles.devSecondaryButtonText, { color: theme.mutedForeground }]}>
                    ← Chọn vai trò cá nhân khác
                  </AppText>
                </Pressable>
              </View>
            </Animated.View>
          ) : (
            /* Role Selection Grid View */
            <Animated.View style={{ opacity: contentOpacity, width: '100%' }}>
              <View style={styles.headerRow}>
                <AppText style={styles.title}>Chọn vai trò đăng ký</AppText>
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

              <View style={styles.optionsGrid}>
                <View style={styles.gridRow}>
                  {renderButton(ROLE_OPTIONS[0])}
                  {renderButton(ROLE_OPTIONS[1])}
                </View>
                {showBusinessRoles && (
                  <View style={styles.gridRow}>
                    {renderButton(ROLE_OPTIONS[2])}
                    {renderButton(ROLE_OPTIONS[3])}
                  </View>
                )}
              </View>
            </Animated.View>
          )}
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
    borderColor: modernBankingColors.border,
    maxWidth: 372,
    paddingHorizontal: 16,
    paddingVertical: 18,
    width: '93%',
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
    color: modernBankingColors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  closeButton: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  optionsGrid: {
    gap: 10,
    width: '100%',
  },
  gridRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  roleButton: {
    alignItems: 'center',
    borderRadius: 10,
    flex: 1,
    flexDirection: 'row',
    gap: 5,
    height: 48,
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 8,
  },
  roleButtonText: {
    color: modernBankingColors.white,
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 13,
    textAlign: 'center',
  },
  devBody: {
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  devIconWrapper: {
    alignItems: 'center',
    borderRadius: 28,
    borderWidth: 1.5,
    height: 56,
    justifyContent: 'center',
    marginBottom: 12,
    position: 'relative',
    width: 56,
  },
  devSparkleBadge: {
    backgroundColor: modernBankingColors.warningBackground,
    borderColor: modernBankingColors.border,
    borderRadius: 10,
    borderWidth: 1,
    padding: 2.5,
    position: 'absolute',
    right: -2,
    top: -2,
  },
  devTitle: {
    color: modernBankingColors.textPrimary,
    fontSize: 15.5,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  devRolePill: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 5,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  devRoleDot: {
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  devRolePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  devDescription: {
    color: modernBankingColors.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  devSubDescription: {
    color: modernBankingColors.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 4,
    textAlign: 'center',
  },
  devActions: {
    gap: 4,
    marginTop: 14,
    width: '100%',
  },
  devPrimaryButton: {
    alignItems: 'center',
    borderRadius: 10,
    height: 42,
    justifyContent: 'center',
    width: '100%',
  },
  devPrimaryButtonText: {
    color: modernBankingColors.white,
    fontSize: 13.5,
    fontWeight: '700',
  },
  devSecondaryButton: {
    alignItems: 'center',
    height: 32,
    justifyContent: 'center',
    width: '100%',
  },
  devSecondaryButtonText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
});
