import { modernBankingColors } from '@/theme/tokens';
import React,{ useState } from 'react';
import {
Modal,
Image,
ImageSourcePropType,
Pressable,
ScrollView,
StyleSheet,
TouchableOpacity,
View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import {
ChevronRight,
LucideIcon,
X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';

const HOME_FEATURE_IMAGES: Record<string, ImageSourcePropType> = {
  apply_loan: require('../../../../assets/home-icons/loan-application_v2.png'),
  my_loans: require('../../../../assets/home-icons/my-loans_v2.png'),
  repayment_schedule: require('../../../../assets/home-icons/repayment-schedule_v2.png'),
  payoff: require('../../../../assets/home-icons/loan-payoff_v2.png'),
  wallet: require('../../../../assets/home-icons/wallet_v2.png'),
  transactions: require('../../../../assets/home-icons/transactions_v2.png'),
  financial_profile: require('../../../../assets/home-icons/financial-profile_v2.png'),
  credit_score: require('../../../../assets/home-icons/credit-score_v2.png'),
  notifications: require('../../../../assets/home-icons/notifications.png'),
};

export interface QuickFeatureItem {
  id: string;
  label: string;
  icon: LucideIcon;
  color: string;
  bgColorLight: string;
  bgColorDark: string;
  badgeIcon?: LucideIcon;
  badgeColor?: string;
  badgeBgColor?: string;
  onPress: () => void;
  category?: string;
  description?: string;
}

export interface QuickFeaturesCategory {
  title: string;
  items: QuickFeatureItem[];
}

interface QuickFeaturesGridProps {
  title?: string;
  seeAllLabel?: string;
  items: QuickFeatureItem[];
  allCategories?: QuickFeaturesCategory[];
  onSeeAllPress?: () => void;
}

export function QuickFeaturesGrid({
  title = 'Tính năng thường dùng',
  seeAllLabel = 'Xem tất cả',
  items,
  allCategories,
  onSeeAllPress,
}: QuickFeaturesGridProps) {
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const insets = useSafeAreaInsets();
  const { height: viewportHeight, horizontalPadding, isCompact, sheetMaxWidth } = useResponsive();
  const [modalVisible, setModalVisible] = useState(false);

  const row1 = items.slice(0, 4);
  const row2 = items.slice(4, 8);

  const handleSeeAll = () => {
    if (onSeeAllPress) {
      onSeeAllPress();
    } else if (allCategories && allCategories.length > 0) {
      setModalVisible(true);
    }
  };

  const renderCard = (item: QuickFeatureItem) => {
    const IconComponent = item.icon;
    const BadgeIconComponent = item.badgeIcon;
    const featureImage = HOME_FEATURE_IMAGES[item.id];

    return (
      <TouchableOpacity
        key={item.id}
        activeOpacity={0.72}
        onPress={item.onPress}
        style={[
          styles.featureCard,
          {
            backgroundColor: isDark ? theme.surface : modernBankingColors.surface,
            borderColor: theme.border,
            minHeight: isCompact ? 82 : 94,
          },
        ]}
      >
        <View style={[styles.iconBox, isCompact && { height: 40, width: 40 }]}>
          {featureImage ? (
            <Image
              resizeMode="contain"
              source={featureImage}
              style={[styles.featureImage, isCompact && { height: 38, width: 38 }]}
            />
          ) : (
            <IconComponent color={item.color} size={20} strokeWidth={2.2} />
          )}

          {BadgeIconComponent && (
            <View
              style={[
                styles.badgeBox,
                {
                  backgroundColor: item.badgeBgColor || item.badgeColor || item.color,
                  borderColor: isDark ? theme.surface : '#FFFFFF',
                },
              ]}
            >
              <BadgeIconComponent color={modernBankingColors.white} size={8} strokeWidth={2.8} />
            </View>
          )}
        </View>

        {/* 2-line title */}
        <AppText
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          numberOfLines={2}
          style={[
            styles.featureLabel,
            isCompact && { fontSize: 10.5, lineHeight: 14 },
            { color: isDark ? '#F8FAFC' : modernBankingColors.textPrimary },
          ]}
        >
          {item.label}
        </AppText>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { paddingHorizontal: horizontalPadding }]}>
      {/* Header: Title on the left, "Xem tất cả >" on the right */}
      <View style={styles.headerRow}>
        <AppText style={[styles.headerTitle, { color: theme.foreground }]}>
          {title}
        </AppText>

        <TouchableOpacity
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          onPress={handleSeeAll}
          style={styles.seeAllButton}
        >
          <AppText style={[styles.seeAllText, { color: theme.foreground }]}>
            {seeAllLabel}
          </AppText>
        </TouchableOpacity>
      </View>

      {/* 4x2 Grid of Feature Cards */}
      <View style={styles.gridContainer}>
        {/* Row 1 */}
        <View style={styles.row}>
          {row1.map(renderCard)}
        </View>

        {/* Row 2 */}
        {row2.length > 0 && (
          <View style={[styles.row, { marginTop: 8 }]}>
            {row2.map(renderCard)}
          </View>
        )}
      </View>

      {/* "Xem tất cả" Modal */}
      {allCategories && allCategories.length > 0 && (
        <Modal
          animationType="slide"
          navigationBarTranslucent
          onRequestClose={() => setModalVisible(false)}
          statusBarTranslucent
          transparent
          visible={modalVisible}
        >
          <View style={styles.modalBackdrop}>
            <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setModalVisible(false)} />

            <View
              style={[
                styles.modalContent,
                {
                  alignSelf: 'center',
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  maxHeight: Math.round(viewportHeight * 0.84),
                  maxWidth: sheetMaxWidth,
                  paddingBottom: Math.max(insets.bottom, 16) + 12,
                  width: '100%',
                },
              ]}
            >
              {/* Modal Drag Handle */}
              <View style={styles.dragHandleWrap}>
                <View style={[styles.dragHandle, { backgroundColor: theme.border }]} />
              </View>

              {/* Modal Header */}
              <View style={styles.modalHeader}>
                <View>
                  <AppText style={[styles.modalTitle, { color: isDark ? '#F8FAFC' : modernBankingColors.textPrimary }]}>
                    Tất cả tính năng
                  </AppText>
                  <AppText style={[styles.modalSubtitle, { color: isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary }]}>
                    Truy cập nhanh mọi tiện ích hệ thống
                  </AppText>
                </View>

                <TouchableOpacity
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() => setModalVisible(false)}
                  style={[
                    styles.closeButton,
                    { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.surfaceSecondary },
                  ]}
                >
                  <X color={theme.mutedForeground} size={18} />
                </TouchableOpacity>
              </View>

              {/* Categorized Feature List */}
              <ScrollView
                bounces={false}
                contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}
                showsVerticalScrollIndicator={false}
              >
                {allCategories.map((category, catIndex) => (
                  <View key={catIndex} style={{ marginTop: catIndex === 0 ? 8 : 18 }}>
                    <AppText
                      style={[
                        styles.categoryTitle,
                        { color: theme.mutedForeground },
                      ]}
                    >
                      {category.title.toUpperCase()}
                    </AppText>

                    <View
                      style={[
                        styles.categoryCard,
                        {
                          backgroundColor: isDark ? theme.surface : theme.surfaceSecondary,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      {category.items.map((item, itemIndex) => {
                        const Icon = item.icon;
                        const isLast = itemIndex === category.items.length - 1;

                        return (
                          <React.Fragment key={item.id}>
                            <TouchableOpacity
                              activeOpacity={0.72}
                              onPress={() => {
                                setModalVisible(false);
                                setTimeout(() => {
                                  item.onPress();
                                }, 150);
                              }}
                              style={styles.modalItemRow}
                            >
                              <View style={styles.modalItemIconBox}>
                                {HOME_FEATURE_IMAGES[item.id] ? (
                                  <Image resizeMode="contain" source={HOME_FEATURE_IMAGES[item.id]} style={styles.modalFeatureImage} />
                                ) : (
                                  <Icon color={item.color} size={20} strokeWidth={2.2} />
                                )}
                              </View>

                              <View style={styles.modalItemTextWrap}>
                                <AppText
                                  style={[
                                    styles.modalItemLabel,
                                    { color: isDark ? '#F8FAFC' : modernBankingColors.textPrimary },
                                  ]}
                                >
                                  {item.label.replace('\n', ' ')}
                                </AppText>
                                {item.description && (
                                  <AppText
                                    numberOfLines={1}
                                    style={[
                                      styles.modalItemDesc,
                                      { color: isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary },
                                    ]}
                                  >
                                    {item.description}
                                  </AppText>
                                )}
                              </View>

                              <ChevronRight color={isDark ? modernBankingColors.textSecondary : modernBankingColors.textMuted} size={18} />
                            </TouchableOpacity>

                            {!isLast && (
                              <View
                                style={[
                                  styles.modalDivider,
                                  { backgroundColor: theme.border },
                                ]}
                              />
                            )}
                          </React.Fragment>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 8,
    marginTop: 0,
    paddingHorizontal: 12,
  },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 4,
    paddingHorizontal: 4,
  },
  headerTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  seeAllButton: {
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  seeAllText: {
    fontSize: 13,
    fontWeight: '600',
  },
  gridContainer: {
    width: '100%',
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  featureCard: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flex: 1,
    justifyContent: 'center',
    minHeight: 94,
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  iconBox: {
    alignItems: 'center',
    height: 48,
    justifyContent: 'center',
    marginBottom: 4,
    position: 'relative',
    width: 48,
  },
  featureImage: {
    height: 46,
    width: 46,
  },
  modalFeatureImage: {
    height: 34,
    width: 34,
  },
  badgeBox: {
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1.5,
    bottom: -3,
    height: 14,
    justifyContent: 'center',
    position: 'absolute',
    right: -3,
    width: 14,
  },
  featureLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 15,
    textAlign: 'center',
  },
  modalBackdrop: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    maxHeight: '80%',
  },
  dragHandleWrap: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  dragHandle: {
    borderRadius: 2,
    height: 4,
    width: 36,
  },
  modalHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 10,
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  modalSubtitle: {
    fontSize: 12.5,
    marginTop: 2,
  },
  closeButton: {
    alignItems: 'center',
    borderRadius: 16,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  categoryTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  categoryCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modalItemRow: {
    alignItems: 'center',
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  modalItemIconBox: {
    alignItems: 'center',
    height: 36,
    justifyContent: 'center',
    marginRight: 12,
    width: 36,
  },
  modalItemTextWrap: {
    flex: 1,
  },
  modalItemLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  modalItemDesc: {
    fontSize: 12,
    marginTop: 1,
  },
  modalDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 60,
  },
});
