import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useEffect, useState } from 'react';
import {
ActivityIndicator,
ScrollView,
StyleSheet,
TouchableOpacity,
View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Bell, Scale, X } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { financeApi, ApiNotification, apiErrorMessage } from '@/features/finance/api/finance.api';
import { classifyNotificationCategory, getNotificationMeta } from '@/features/finance/components/notifications-screen';

export function NotificationDetailScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const params = useLocalSearchParams<{ id?: string; itemJson?: string }>();
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.16)' : modernBankingColors.border;
  const [notification, setNotification] = useState<ApiNotification | null>(() => {
    if (params.itemJson) {
      try {
        return JSON.parse(params.itemJson) as ApiNotification;
      } catch {
        return null;
      }
    }
    return null;
  });

  const [loading, setLoading] = useState(!notification);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!notification && params.id) {
      financeApi
        .notifications()
        .then((list) => {
          const found = list.find((n) => String(n.id) === String(params.id));
          if (found) {
            setNotification(found);
            if (!found.readAt) {
              void financeApi.markNotificationRead(found.id);
            }
          } else {
            setError('Không tìm thấy thông báo này');
          }
        })
        .catch((err) => {
          setError(apiErrorMessage(err));
        })
        .finally(() => {
          setLoading(false);
        });
    } else if (notification && !notification.readAt) {
      void financeApi.markNotificationRead(notification.id);
    }
  }, [params.id, notification]);

  const formatDateTimeDisplay = (dateString?: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return '';
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${hours}:${minutes}:${seconds} • ${day}/${month}/${year}`;
  };

  const getCategoryLabel = (notif: ApiNotification) => {
    const cat = classifyNotificationCategory(notif);
    switch (cat) {
      case 'loan':
        return 'KHOẢN VAY';
      case 'transaction':
        return 'GIAO DỊCH';
      case 'security':
        return 'BẢO MẬT';
      case 'credit':
        return 'TÍN DỤNG';
      case 'alert':
        return 'CẢNH BÁO';
      default:
        return 'HỆ THỐNG';
    }
  };

  if (loading) {
    return (
      <View style={[styles.screenContainer, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader
          onRightPress={() => router.back()}
          rightIcon={X}
          title={t('notifications.details')}
        />
        <View style={styles.centerBox}>
          <ActivityIndicator color={theme.primary} size="large" />
          <AppText style={[styles.loadingText, { color: theme.mutedForeground }]}>
            Đang tải thông báo...
          </AppText>
        </View>
      </View>
    );
  }

  if (error || !notification) {
    return (
      <View style={[styles.screenContainer, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader
          onRightPress={() => router.back()}
          rightIcon={X}
          title={t('notifications.details')}
        />
        <View style={styles.centerBox}>
          <View style={[styles.errorIconWrap, { backgroundColor: `${theme.primary}15` }]}>
            <Bell color={theme.primary} size={36} />
          </View>
          <AppText style={[styles.errorTitle, { color: theme.foreground }]}>
            {error || 'Không tìm thấy thông báo'}
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: theme.primary }]}
          >
            <ArrowLeft color={modernBankingColors.white} size={16} />
            <AppText style={styles.backBtnText}>Quay lại danh sách</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const meta = notification ? getNotificationMeta(notification, theme, t) : null;
  const IconComponent = meta?.icon || Bell;

  return (
    <View style={[styles.screenContainer, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onRightPress={() => router.back()}
        rightIcon={X}
        title={t('notifications.details')}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets?.bottom || 0, 16) + 36 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Notification Detail Card */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          {/* Header trong card */}
          <View style={styles.cardHeaderRow}>
            <View
              style={[
                styles.iconSquare,
                {
                  backgroundColor: isDark
                    ? 'rgba(59, 130, 246, 0.15)'
                    : meta?.iconBg || modernBankingColors.primaryLight,
                },
              ]}
            >
              <IconComponent
                color={isDark ? '#60A5FA' : meta?.iconColor || modernBankingColors.primary}
                size={18}
              />
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={[styles.cardTitle, { color: theme.foreground }]} variant="bodyStrong">
                {notification.title}
              </AppText>
              <AppText color="mutedForeground" style={styles.cardSubtitle}>
                {formatDateTimeDisplay(notification.createdAt)}
              </AppText>
            </View>
          </View>

          {/* Đường phân cách dưới tiêu đề */}
          <View
            style={[
              styles.headerDivider,
              { backgroundColor: theme.border },
            ]}
          />

          {/* Bảng thông số chi tiết */}
          <View style={styles.infoTable}>
            <View style={[styles.infoRow, { alignItems: 'flex-start' }]}>
              <AppText style={[styles.infoLabel, { color: theme.mutedForeground, marginTop: 1 }]}>
                Nội dung chi tiết
              </AppText>
              <AppText
                style={[
                  styles.infoValue,
                  {
                    color: isDark ? 'rgba(255, 255, 255, 0.88)' : modernBankingColors.textPrimary,
                    flex: 1,
                    textAlign: 'right',
                    lineHeight: 19,
                  },
                ]}
              >
                {notification.body}
              </AppText>
            </View>

            <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

            <View style={styles.infoRow}>
              <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
                Loại thông báo
              </AppText>
              <View
                style={[
                  styles.categoryPill,
                  {
                    backgroundColor: isDark
                      ? 'rgba(59, 130, 246, 0.15)'
                      : `${theme.primary}15`,
                  },
                ]}
              >
                <AppText style={[styles.categoryTag, { color: theme.primary }]}>
                  {getCategoryLabel(notification)}
                </AppText>
              </View>
            </View>

            <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

            <View style={styles.infoRow}>
              <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
                Thời gian
              </AppText>
              <AppText style={[styles.infoValue, { color: theme.foreground }]}>
                {formatDateTimeDisplay(notification.createdAt)}
              </AppText>
            </View>

            <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

            <View style={styles.infoRow}>
              <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
                Trạng thái
              </AppText>
              <View style={styles.statusValueWrap}>
                <View style={styles.statusDot} />
                <AppText style={[styles.infoValue, { color: modernBankingColors.success, fontWeight: '600' }]}>
                  Đã xem
                </AppText>
              </View>
            </View>

            <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

            <View style={styles.infoRow}>
              <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
                Mã thông báo
              </AppText>
              <AppText
                ellipsizeMode="middle"
                numberOfLines={1}
                style={[styles.infoValue, { color: theme.foreground }]}
              >
                #{notification.id}
              </AppText>
            </View>

            <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

            <View style={styles.infoRow}>
              <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
                Kênh thông báo
              </AppText>
              <AppText style={[styles.infoValue, { color: theme.foreground }]}>
                PERA In-App
              </AppText>
            </View>
          </View>
        </View>

        {notification.data?.action === 'RESCHEDULE_VOTE' && notification.data.rescheduleRequestId ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.push(`/investments/reschedule-votes/${notification.data!.rescheduleRequestId}`)}
            style={[styles.voteButton, { backgroundColor: theme.primary }]}
          >
            <Scale color={modernBankingColors.white} size={17} />
            <AppText style={styles.voteButtonText}>Đến biểu quyết</AppText>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: cardLayout.gutter,
    paddingTop: 8,
  },
  card: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 520,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 12,
    width: '100%',
  },
  cardHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    marginBottom: 4,
  },
  iconSquare: {
    alignItems: 'center',
    borderRadius: 10,
    height: 36,
    justifyContent: 'center',
    marginRight: 10,
    width: 36,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  cardSubtitle: {
    fontSize: 12.5,
    marginTop: 1,
  },
  headerDivider: {
    height: StyleSheet.hairlineWidth,
    marginBottom: 4,
    marginTop: 8,
  },
  categoryPill: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  categoryTag: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  dashedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    marginVertical: 6,
  },
  infoTable: {
    marginTop: 2,
  },
  infoRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    minHeight: 34,
    paddingVertical: 4,
  },
  infoLabel: {
    fontSize: 13.5,
    fontWeight: '400',
    flexShrink: 0,
  },
  infoValue: {
    fontSize: 13.5,
    fontWeight: '500',
    flexShrink: 1,
    textAlign: 'right',
  },
  statusValueWrap: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  statusDot: {
    backgroundColor: modernBankingColors.success,
    borderRadius: 3.5,
    height: 7,
    width: 7,
  },
  centerBox: {
    alignItems: 'center',
    flex: 1,
    gap: 12,
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '500',
  },
  errorIconWrap: {
    alignItems: 'center',
    borderRadius: 16,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
  errorTitle: {
    fontSize: 15.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  backBtn: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backBtnText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '600',
  },
  voteButton: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    maxWidth: 520,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 12,
    width: '100%',
  },
  voteButtonText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '600',
  },
});
