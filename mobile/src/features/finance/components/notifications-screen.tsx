import { modernBankingColors } from '@/theme/tokens';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { notificationSigningRoute } from '@/features/finance/utils/contract-signing';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BellOff,
  CheckCheck,
  Gauge,
  HandCoins,
  ReceiptText,
  ShieldCheck,
  X,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { IosSpokesSpinner, SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
import { useI18n } from '@/i18n/i18n-provider';
import type { Locale, TranslationKey } from '@/i18n/types';
import { financeApi, ApiNotification, apiErrorMessage } from '@/features/finance/api/finance.api';
import { GradientHeader } from '@/components/navigation/app-header';
import { formatLocaleDate } from '@/features/finance/utils/formatters';
import { settlementNotificationRoute } from '@/features/investor/investor-settlement-actions';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';
import {
  NotificationIllustration,
  getNotificationBadgeColor,
  getNotificationIllustrationKind,
} from './notification-illustration';

type CategoryFilter = 'all' | 'unread' | 'loan' | 'transaction' | 'system';
export type NotificationCategory = 'loan' | 'transaction' | 'security' | 'credit' | 'alert' | 'system';
export type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

export interface NotificationMeta {
  category: NotificationCategory;
  typeLabel: string;
  icon: any;
  iconBg: string;
  iconColor: string;
  tone: 'primary' | 'success' | 'warning' | 'danger' | 'info';
  targetRoute?: string;
  targetLabel?: string;
}

export function classifyNotificationCategory(notif: ApiNotification): NotificationCategory {
  const type = (notif.type || '').toLowerCase();
  if (type.includes('loan') || type.includes('borrow') || type.includes('disbursement') || type.includes('contract')) {
    return 'loan';
  }
  if (type.includes('payment') || type.includes('transaction') || type.includes('transfer')) {
    return 'transaction';
  }
  if (type.includes('security') || type.includes('auth') || type.includes('otp') || type.includes('ekyc')) {
    return 'security';
  }
  if (type.includes('credit') || type.includes('score')) {
    return 'credit';
  }
  if (type.includes('alert') || type.includes('overdue') || type.includes('reminder')) {
    return 'alert';
  }

  const text = `${notif.title || ''} ${notif.body || ''}`.toLowerCase();
  if (
    text.includes('khoản vay') ||
    text.includes('vay vốn') ||
    text.includes('giải ngân') ||
    text.includes('hồ sơ') ||
    text.includes('hợp đồng') ||
    text.includes('duyệt') ||
    text.includes('loan')
  ) {
    return 'loan';
  }
  if (
    text.includes('thanh toán') ||
    text.includes('giao dịch') ||
    text.includes('chuyển tiền') ||
    text.includes('nạp tiền') ||
    text.includes('rút tiền') ||
    text.includes('trả nợ') ||
    text.includes('payment')
  ) {
    return 'transaction';
  }
  if (
    text.includes('ekyc') ||
    text.includes('bảo mật') ||
    text.includes('smart otp') ||
    text.includes('mật khẩu') ||
    text.includes('đăng nhập') ||
    text.includes('xác thực')
  ) {
    return 'security';
  }
  if (text.includes('tín dụng') || text.includes('credit') || text.includes('điểm')) {
    return 'credit';
  }
  if (text.includes('quá hạn') || text.includes('cảnh báo') || text.includes('nhắc nhở')) {
    return 'alert';
  }
  return 'system';
}

export function getNotificationMeta(notif: ApiNotification, theme: any, t: Translate): NotificationMeta {
  const category = classifyNotificationCategory(notif);
  const text = `${notif.title || ''} ${notif.body || ''}`.toLowerCase();

  if (category === 'loan') {
    if (text.includes('từ chối') || text.includes('hủy') || text.includes('thất bại')) {
      return {
        category,
        typeLabel: t('notifications.categoryLoan'),
        icon: AlertCircle,
        iconBg: modernBankingColors.errorBackground,
        iconColor: modernBankingColors.error,
        tone: 'danger',
        targetRoute: '/(app)/(tabs)/loans',
        targetLabel: t('notifications.reviewLoan'),
      };
    }
    if (text.includes('thành công') || text.includes('đã duyệt') || text.includes('giải ngân')) {
      return {
        category,
        typeLabel: t('notifications.categoryLoan'),
        icon: HandCoins,
        iconBg: modernBankingColors.successBackground,
        iconColor: modernBankingColors.success,
        tone: 'success',
        targetRoute: '/(app)/(tabs)/loans',
        targetLabel: t('notifications.viewLoan'),
      };
    }
    return {
      category,
      typeLabel: t('notifications.categoryLoan'),
      icon: HandCoins,
      iconBg: '#EDE9FE',
      iconColor: theme.primary,
      tone: 'primary',
      targetRoute: '/(app)/(tabs)/loans',
      targetLabel: t('notifications.viewLoan'),
    };
  }

  if (category === 'transaction') {
    return {
      category,
      typeLabel: t('notifications.categoryTransaction'),
      icon: ReceiptText,
      iconBg: modernBankingColors.primaryLight,
      iconColor: modernBankingColors.primary,
      tone: 'info',
      targetRoute: '/(app)/(tabs)/transactions',
      targetLabel: t('notifications.viewTransactions'),
    };
  }

  if (category === 'security') {
    return {
      category,
      typeLabel: t('notifications.categorySecurity'),
      icon: ShieldCheck,
      iconBg: modernBankingColors.warningBackground,
      iconColor: modernBankingColors.warning,
      tone: 'warning',
      targetRoute: '/(app)/profile',
      targetLabel: t('notifications.securitySettings'),
    };
  }

  if (category === 'credit') {
    return {
      category,
      typeLabel: t('notifications.categoryCredit'),
      icon: Gauge,
      iconBg: '#EDE9FE',
      iconColor: theme.primary,
      tone: 'primary',
      targetRoute: '/(app)/(tabs)/credit-score',
      targetLabel: t('notifications.viewCreditScore'),
    };
  }

  if (category === 'alert') {
    return {
      category,
      typeLabel: t('notifications.categoryAlert'),
      icon: AlertTriangle,
      iconBg: modernBankingColors.errorBackground,
      iconColor: modernBankingColors.error,
      tone: 'danger',
      targetRoute: '/(app)/(tabs)/loans',
      targetLabel: t('notifications.payNow'),
    };
  }

  return {
    category,
    typeLabel: t('notifications.categorySystem'),
    icon: Bell,
    iconBg: modernBankingColors.surfaceSecondary,
    iconColor: modernBankingColors.textSecondary,
    tone: 'primary',
  };
}

function formatRelativeTime(dateString: string, locale: Locale, t: Translate): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '—';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return t('notifications.justNow');
  if (diffMin < 60) return t('notifications.minutesAgo', { count: diffMin });
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return t('notifications.hoursAgo', { count: diffHr });
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return t('notifications.yesterday');
  if (diffDay < 7) return t('notifications.daysAgo', { count: diffDay });
  return formatLocaleDate(date, locale);
}

function formatNotificationTitle(title?: string): string {
  if (!title) return '';
  const trimmed = title.trim();
  if (
    trimmed === 'Khoản vay đã được tự động phê duyệt' ||
    trimmed === 'Khoản vay của bạn đã tự động được phê duyệt' ||
    trimmed === 'Khoản vay đã tự động được phê duyệt'
  ) {
    return 'Khoản vay tự động duyệt';
  }
  return trimmed;
}

function NotificationItemSeparator() {
  return <View style={styles.itemSeparator} />;
}

export function NotificationsScreen({ showBack = true }: { showBack?: boolean } = {}) {
  const { theme, isDark } = useAppTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { locale, t } = useI18n();
  const { contentMaxWidth, horizontalPadding } = useResponsive();
  const currentRole = useAuthStore((state) => state.currentUser?.role);

  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<CategoryFilter>('all');
  const hasLoadedRef = useRef(false);

  const fetchNotifications = useCallback(
    async (fetchMode: 'initial' | 'refresh' | 'silent' = 'initial') => {
      if (fetchMode === 'refresh') setRefreshing(true);
      else if (fetchMode === 'initial') setLoading(true);
      setError(null);

      try {
        const data = await financeApi.notifications();
        setNotifications(data || []);
        hasLoadedRef.current = true;
      } catch (err) {
        if (fetchMode !== 'silent' || !hasLoadedRef.current) {
          setError(apiErrorMessage(err));
        }
      } finally {
        if (fetchMode !== 'silent') {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      void fetchNotifications(hasLoadedRef.current ? 'silent' : 'initial');
    }, [fetchNotifications]),
  );

  const unreadCount = useMemo(() => {
    return notifications.filter((n) => !n.readAt).length;
  }, [notifications]);

  const handlePressNotification = async (notif: ApiNotification) => {
    if (!notif.readAt) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, readAt: new Date().toISOString() } : n)),
      );
      try {
        await financeApi.markNotificationRead(notif.id);
      } catch {
        console.warn('Notification read acknowledgement failed');
      }
    }
    const agreement = notificationSigningRoute(notif);
    if (agreement) return router.push(agreement);
    const settlementRoute = settlementNotificationRoute(notif.type, notif.data, currentRole);
    if (settlementRoute?.requestId) {
      router.push({
        pathname:
          settlementRoute.kind === 'borrower'
            ? ('/(app)/investor-settlements/borrower/[id]' as any)
            : ('/(app)/investor-settlements/requests/[id]' as any),
        params: { id: settlementRoute.requestId },
      });
      return;
    }
    router.push({
      pathname: '/(app)/notifications/[id]',
      params: {
        id: String(notif.id),
        itemJson: JSON.stringify(notif),
      },
    });
  };

  const handleMarkAllAsRead = async () => {
    if (unreadCount === 0) return;
    const nowIso = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || nowIso })));

    try {
      await financeApi.markAllNotificationsRead();
    } catch {
      console.warn('Notification read acknowledgement failed');
    }
  };

  const filteredNotifications = useMemo(() => {
    return notifications.filter((notif) => {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'unread') return !notif.readAt;

      const category = classifyNotificationCategory(notif);
      if (activeFilter === 'loan') return category === 'loan';
      if (activeFilter === 'transaction') return category === 'transaction';
      if (activeFilter === 'system') {
        return category === 'security' || category === 'credit' || category === 'alert' || category === 'system';
      }
      return true;
    });
  }, [notifications, activeFilter]);

  const filters: { key: CategoryFilter; label: string }[] = [
    { key: 'all', label: t('notifications.filterAll') },
    {
      key: 'unread',
      label: unreadCount > 0 ? `${t('notifications.filterUnread')} (${unreadCount})` : t('notifications.filterUnread'),
    },
    { key: 'loan', label: t('notifications.filterLoan') },
    { key: 'transaction', label: t('notifications.filterTransaction') },
    { key: 'system', label: t('notifications.filterSystem') },
  ];

  const renderItem = ({ item }: { item: ApiNotification }) => {
    const meta = getNotificationMeta(item, theme, t);
    const badgeBg = getNotificationBadgeColor(meta.category, meta.tone, isDark);
    const illustrationKind = getNotificationIllustrationKind(meta.category, meta.tone);
    const isUnread = !item.readAt;
    const hasActionRequired = Boolean(
      settlementNotificationRoute(item.type, item.data, currentRole)?.requestId,
    );

    return (
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={() => handlePressNotification(item)}
        style={[
          styles.notificationItem,
          {
            backgroundColor: isUnread
              ? isDark
                ? 'rgba(59, 130, 246, 0.12)'
                : '#EFF6FF'
              : theme.surface,
            borderColor: isUnread
              ? isDark
                ? 'rgba(96, 165, 250, 0.35)'
                : '#BFDBFE'
              : theme.border,
          },
        ]}
      >
        <View style={[styles.iconContainer, { backgroundColor: badgeBg }]}>
          <NotificationIllustration badgeMarkColor={badgeBg} kind={illustrationKind} />
        </View>

        <View style={styles.contentContainer}>
          <View style={styles.itemHeader}>
            <AppText
              numberOfLines={1}
              style={[
                styles.itemTitle,
                { color: theme.foreground, fontWeight: isUnread ? '700' : '600' },
              ]}
            >
              {formatNotificationTitle(item.title)}
            </AppText>
            <AppText style={[styles.itemTime, { color: theme.mutedForeground }]}>
              {formatRelativeTime(item.createdAt, locale, t)}
            </AppText>
          </View>

          <AppText numberOfLines={2} style={[styles.itemMessage, { color: theme.mutedForeground }]}>
            {item.body}
          </AppText>

          {hasActionRequired ? (
            <View
              style={[
                styles.actionBadge,
                {
                  backgroundColor: isDark ? 'rgba(239, 68, 68, 0.14)' : '#FEF2F2',
                  borderColor: isDark ? 'rgba(239, 68, 68, 0.28)' : '#FECACA',
                },
              ]}
            >
              <AppText style={[styles.actionBadgeText, { color: isDark ? '#F87171' : '#DC2626' }]}>
                {locale === 'vi' ? 'Cần xử lý' : 'Action required'}
              </AppText>
            </View>
          ) : null}
        </View>

        {isUnread ? <View style={[styles.unreadDot, { backgroundColor: theme.primary }]} /> : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.screenContainer, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        rightAction={
          <View style={styles.headerActions}>
            <TouchableOpacity
              accessibilityLabel={
                locale === 'en' ? 'Mark all as read' : 'Đánh dấu tất cả đã đọc'
              }
              accessibilityRole="button"
              activeOpacity={0.75}
              disabled={unreadCount === 0}
              onPress={() => void handleMarkAllAsRead()}
              style={[
                styles.headerActionBtn,
                {
                  backgroundColor: theme.surfaceSecondary,
                  borderColor: theme.border,
                  opacity: unreadCount === 0 ? 0.45 : 1,
                },
              ]}
            >
              <CheckCheck color={theme.foreground} size={18} strokeWidth={1.8} />
            </TouchableOpacity>

            {showBack ? (
              <TouchableOpacity
                accessibilityLabel={locale === 'en' ? 'Close' : 'Đóng'}
                accessibilityRole="button"
                activeOpacity={0.75}
                onPress={() => router.back()}
                style={[
                  styles.headerActionBtn,
                  {
                    backgroundColor: theme.surfaceSecondary,
                    borderColor: theme.border,
                  },
                ]}
              >
                <X color={theme.foreground} size={19} strokeWidth={1.9} />
              </TouchableOpacity>
            ) : null}
          </View>
        }
        title={locale === 'en' ? 'Notifications & Updates' : 'Thông báo & Cập nhật'}
      />

      <View style={[styles.tabsContainer, { backgroundColor: theme.background }]}>
        <FlatList
          contentContainerStyle={[
            styles.tabsContent,
            { paddingHorizontal: horizontalPadding },
          ]}
          data={filters}
          horizontal
          keyExtractor={(item) => item.key}
          renderItem={({ item }) => {
            const isActive = activeFilter === item.key;
            return (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setActiveFilter(item.key)}
                style={[
                  styles.tab,
                  {
                    backgroundColor: isActive ? theme.primary : theme.surface,
                    borderColor: isActive ? theme.primary : theme.border,
                  },
                ]}
              >
                <AppText
                  numberOfLines={1}
                  style={[
                    styles.tabLabel,
                    { color: isActive ? '#FFFFFF' : theme.mutedForeground },
                    isActive && styles.activeTabLabel,
                  ]}
                >
                  {item.label}
                </AppText>
              </TouchableOpacity>
            );
          }}
          showsHorizontalScrollIndicator={false}
        />
      </View>

      <View style={[styles.mainContainer, { paddingHorizontal: horizontalPadding }]}>
        <View style={[styles.compactContent, { maxWidth: contentMaxWidth }]}>
          {loading && !refreshing ? (
            <View style={styles.centerBox}>
              <IosSpokesSpinner color={theme.primary} size={36} />
              <AppText style={[styles.loadingText, { color: theme.mutedForeground }]}>
                {t('notifications.loading')}
              </AppText>
            </View>
          ) : error ? (
            <View style={styles.centerBox}>
              <AlertCircle color={isDark ? '#F87171' : modernBankingColors.error} size={44} />
              <AppText style={[styles.errorTitle, { color: theme.foreground }]}>
                {t('notifications.loadError')}
              </AppText>
              <AppText style={[styles.errorSubtitle, { color: theme.mutedForeground }]}>
                {error}
              </AppText>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => void fetchNotifications('refresh')}
                style={[styles.retryButton, { backgroundColor: theme.primary }]}
              >
                <AppText style={styles.retryButtonText}>{t('ui.common.retry')}</AppText>
              </TouchableOpacity>
            </View>
          ) : (
            <FlatList
              {...SMOOTH_SCROLL_PROPS}
              ItemSeparatorComponent={NotificationItemSeparator}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <BellOff color={theme.mutedForeground} size={44} strokeWidth={1.6} />
                  <AppText style={[styles.emptyTitle, { color: theme.foreground }]}>
                    {t('notifications.emptyTitle')}
                  </AppText>
                  <AppText style={[styles.emptySubtitle, { color: theme.mutedForeground }]}>
                    {t('notifications.emptyMessage')}
                  </AppText>
                </View>
              }
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: showBack ? Math.max(insets.bottom + 8, 12) : 8 },
                filteredNotifications.length === 0 && styles.emptyListContent,
              ]}
              data={filteredNotifications}
              keyExtractor={(item) => item.id.toString()}
              refreshControl={
                <RefreshControl
                  colors={[theme.primary]}
                  onRefresh={() => void fetchNotifications('refresh')}
                  progressBackgroundColor={theme.surface}
                  refreshing={refreshing}
                  tintColor={theme.primary}
                />
              }
              renderItem={renderItem}
              scrollEnabled={filteredNotifications.length > 0}
              showsVerticalScrollIndicator={false}
            />
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabsContainer: {
    paddingTop: 4,
    paddingBottom: 8,
  },
  tabsContent: {
    gap: 6,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tabLabel: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  activeTabLabel: {
    fontWeight: '700',
  },
  mainContainer: {
    flex: 1,
    paddingTop: 0,
  },
  compactContent: {
    flex: 1,
    width: '100%',
    alignSelf: 'center',
  },
  listContent: {
    paddingBottom: 8,
  },
  emptyListContent: {
    flexGrow: 1,
  },
  notificationItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  itemSeparator: {
    height: 8,
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    marginTop: 2,
    flexShrink: 0,
  },
  contentContainer: {
    flex: 1,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  itemTitle: {
    flex: 1,
    fontSize: 13.5,
    marginRight: 6,
  },
  itemTime: {
    fontSize: 11,
    flexShrink: 0,
  },
  itemMessage: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  actionBadge: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  actionBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginLeft: 8,
    marginTop: 6,
    flexShrink: 0,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  loadingText: {
    fontSize: 13.5,
    marginTop: 10,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: 12,
    textAlign: 'center',
  },
  errorSubtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  retryButton: {
    marginTop: 14,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 72,
    paddingHorizontal: 30,
  },
  emptyTitle: {
    marginTop: 12,
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySubtitle: {
    marginTop: 4,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});
