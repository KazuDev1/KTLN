import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  BellOff,
  CheckCheck,
  ChevronRight,
  Clock,
  Gauge,
  HandCoins,
  ReceiptText,
  ShieldCheck,
  X,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import {
  IosSpokesSpinner,
  SmoothRefreshHeader,
  SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import type { Locale, TranslationKey } from '@/i18n/types';
import { financeApi, ApiNotification, apiErrorMessage } from '@/features/finance/api/finance.api';
import { GradientHeader } from '@/components/navigation/app-header';
import { formatLocaleDate, formatLocaleDateTime } from '@/features/finance/utils/formatters';

type CategoryFilter = 'all' | 'unread' | 'loan' | 'transaction' | 'system';
type NotificationCategory = 'loan' | 'transaction' | 'security' | 'credit' | 'alert' | 'system';
type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

interface NotificationMeta {
  category: NotificationCategory;
  typeLabel: string;
  icon: any;
  iconBg: string;
  iconColor: string;
  tone: 'primary' | 'success' | 'warning' | 'danger' | 'info';
  targetRoute?: string;
  targetLabel?: string;
}

function classifyNotificationCategory(notif: ApiNotification): NotificationCategory {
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

function getNotificationMeta(notif: ApiNotification, theme: any, t: Translate): NotificationMeta {
  const category = classifyNotificationCategory(notif);
  const text = `${notif.title || ''} ${notif.body || ''}`.toLowerCase();

  if (category === 'loan') {
    if (text.includes('từ chối') || text.includes('hủy') || text.includes('thất bại')) {
      return {
        category,
        typeLabel: t('notifications.categoryLoan'),
        icon: AlertCircle,
        iconBg: '#FEE2E2',
        iconColor: '#EF4444',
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
        iconBg: '#D1FAE5',
        iconColor: '#10B981',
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
      iconBg: '#E0F2FE',
      iconColor: '#0284C7',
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
      iconBg: '#FEF3C7',
      iconColor: '#D97706',
      tone: 'warning',
      targetRoute: '/(app)/(tabs)/profile',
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
      iconBg: '#FEE2E2',
      iconColor: '#DC2626',
      tone: 'danger',
      targetRoute: '/(app)/(tabs)/loans',
      targetLabel: t('notifications.payNow'),
    };
  }

  return {
    category,
    typeLabel: t('notifications.categorySystem'),
    icon: Bell,
    iconBg: '#F1F5F9',
    iconColor: '#64748B',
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

export function NotificationsScreen({ showBack = true }: { showBack?: boolean } = {}) {
  const theme = useTheme();
  const router = useRouter();
  const { locale, t } = useI18n();

  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<CategoryFilter>('all');
  const [selectedNotification, setSelectedNotification] = useState<ApiNotification | null>(null);

  const fetchNotifications = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const data = await financeApi.notifications();
      setNotifications(data || []);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void fetchNotifications();
    }, 0);
    return () => clearTimeout(timeout);
  }, [fetchNotifications]);

  const unreadCount = useMemo(() => {
    return notifications.filter((n) => !n.readAt).length;
  }, [notifications]);

  const handleMarkAsRead = async (notif: ApiNotification) => {
    if (!notif.readAt) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, readAt: new Date().toISOString() } : n)),
      );
      try {
        await financeApi.markNotificationRead(notif.id);
      } catch (e) {
        console.warn('Failed to mark read on server:', e);
      }
    }
    setSelectedNotification(notif);
  };

  const handleMarkAllAsRead = async () => {
    if (unreadCount === 0) return;
    const nowIso = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || nowIso })));

    try {
      await financeApi.markAllNotificationsRead();
    } catch (e) {
      console.warn('Failed to mark all read:', e);
    }
  };

  const filteredNotifications = useMemo(() => {
    return notifications.filter((notif) => {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'unread') return !notif.readAt;

      const category = classifyNotificationCategory(notif);
      if (activeFilter === 'loan') {
        return category === 'loan';
      }
      if (activeFilter === 'transaction') {
        return category === 'transaction';
      }
      if (activeFilter === 'system') {
        return category === 'security' || category === 'credit' || category === 'alert' || category === 'system';
      }
      return true;
    });
  }, [notifications, activeFilter]);

  const categoryCounts = useMemo(() => {
    let loan = 0;
    let transaction = 0;
    let system = 0;
    for (const notif of notifications) {
      const category = classifyNotificationCategory(notif);
      if (category === 'loan') {
        loan++;
      } else if (category === 'transaction') {
        transaction++;
      } else {
        system++;
      }
    }
    return { loan, transaction, system };
  }, [notifications]);

  const filters: { key: CategoryFilter; label: string; count: number }[] = [
    { key: 'all', label: t('notifications.filterAll'), count: notifications.length },
    { key: 'unread', label: t('notifications.filterUnread'), count: unreadCount },
    { key: 'loan', label: t('notifications.filterLoan'), count: categoryCounts.loan },
    { key: 'transaction', label: t('notifications.filterTransaction'), count: categoryCounts.transaction },
    { key: 'system', label: t('notifications.filterSystem'), count: categoryCounts.system },
  ];

  const renderItem = ({ item, index }: { item: ApiNotification; index: number }) => {
    const meta = getNotificationMeta(item, theme, t);
    const IconComponent = meta.icon;
    const isUnread = !item.readAt;
    const isLast = index === filteredNotifications.length - 1;

    return (
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={() => handleMarkAsRead(item)}
        style={[
          styles.rowItem,
          { backgroundColor: isUnread ? `${theme.primary}06` : theme.surface },
        ]}
      >
        {isUnread && (
          <View style={[styles.unreadStripe, { backgroundColor: theme.primary }]} />
        )}

        <View style={[styles.itemIconWrap, { backgroundColor: meta.iconBg }]}>
          <IconComponent color={meta.iconColor} size={19} strokeWidth={2.2} />
        </View>

        <View style={[styles.itemRight, !isLast && { borderBottomWidth: 1, borderBottomColor: theme.border }]}>
          <View style={styles.itemContent}>
            <View style={styles.itemTopRow}>
              <View style={styles.titleRow}>
                <AppText
                  numberOfLines={1}
                  style={[
                    styles.itemTitle,
                    { color: theme.foreground, fontWeight: isUnread ? '700' : '600' },
                  ]}
                >
                  {item.title}
                </AppText>
                {isUnread && (
                  <View
                    style={[
                      styles.unreadDot,
                      { backgroundColor: theme.primary, marginLeft: 6, flexShrink: 0 },
                    ]}
                  />
                )}
              </View>

              <AppText style={[styles.itemTime, { color: theme.mutedForeground, flexShrink: 0 }]}>
                {formatRelativeTime(item.createdAt, locale, t)}
              </AppText>
            </View>

            <AppText
              numberOfLines={2}
              style={[styles.itemBody, { color: theme.mutedForeground }]}
            >
              {item.body}
            </AppText>
          </View>

          <ChevronRight color={theme.mutedForeground} size={15} />
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.screenContainer, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={showBack ? () => router.back() : undefined}
        onRightPress={unreadCount > 0 ? handleMarkAllAsRead : undefined}
        rightIcon={unreadCount > 0 ? CheckCheck : undefined}
        subtitle={
          unreadCount > 0
            ? t('notifications.unreadSubtitle', { count: unreadCount })
            : t('notifications.emptySubtitle')
        }
        title={t('notifications.title')}
      />

      <View
        style={[
          styles.filterBarWrap,
          { backgroundColor: theme.surface, borderBottomColor: theme.border },
        ]}
      >
        <ScrollView
          contentContainerStyle={styles.filterScrollContent}
          horizontal
          showsHorizontalScrollIndicator={false}
        >
          {filters.map((filter) => {
            const isActive = activeFilter === filter.key;
            return (
              <TouchableOpacity
                activeOpacity={0.7}
                key={filter.key}
                onPress={() => setActiveFilter(filter.key)}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: isActive ? theme.primary : theme.input,
                    borderColor: isActive ? theme.primary : theme.border,
                  },
                ]}
              >
                <AppText
                  numberOfLines={1}
                  style={[
                    styles.filterPillText,
                    { color: isActive ? '#FFFFFF' : theme.foreground },
                    isActive && { fontWeight: '700' },
                  ]}
                >
                  {filter.label}{' '}
                  <AppText
                    style={{
                      color: isActive ? 'rgba(255,255,255,0.9)' : theme.mutedForeground,
                      fontWeight: isActive ? '700' : '500',
                      fontSize: 10.5,
                    }}
                  >
                    ({filter.count})
                  </AppText>
                </AppText>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading && !refreshing ? (
        <View style={styles.centerBox}>
          <IosSpokesSpinner color={theme.primary} size={36} />
          <AppText style={[styles.loadingText, { color: theme.mutedForeground }]}>
            {t('notifications.loading')}
          </AppText>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <AlertCircle color="#EF4444" size={48} />
          <AppText style={[styles.errorTitle, { color: theme.foreground }]}>
            {t('notifications.loadError')}
          </AppText>
          <AppText style={[styles.errorSubtitle, { color: theme.mutedForeground }]}>
            {error}
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => fetchNotifications(true)}
            style={[styles.retryButton, { backgroundColor: theme.primary }]}
          >
            <AppText style={styles.retryButtonText}>{t('ui.common.retry')}</AppText>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          {...SMOOTH_SCROLL_PROPS}
          contentContainerStyle={[
            styles.listContainer,
            filteredNotifications.length === 0 && { flex: 1 },
          ]}
          data={filteredNotifications}
          keyExtractor={(item) => item.id.toString()}
          ListHeaderComponent={<SmoothRefreshHeader refreshing={refreshing} />}
          refreshControl={
            <RefreshControl
              colors={['transparent']}
              onRefresh={() => fetchNotifications(true)}
              progressBackgroundColor="transparent"
              progressViewOffset={-1000}
              refreshing={refreshing}
              tintColor="transparent"
            />
          }
          renderItem={renderItem}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <View style={[styles.emptyIconCircle, { backgroundColor: `${theme.primary}12` }]}>
                <BellOff color={theme.primary} size={40} strokeWidth={1.8} />
              </View>
              <AppText style={[styles.emptyTitle, { color: theme.foreground }]}>
                {t('notifications.emptyTitle')}
              </AppText>
              <AppText style={[styles.emptySubtitle, { color: theme.mutedForeground }]}>
                {t('notifications.emptyMessage')}
              </AppText>
            </View>
          }
        />
      )}

      <NotificationDetailModal
        isVisible={!!selectedNotification}
        notification={selectedNotification}
        onClose={() => setSelectedNotification(null)}
        theme={theme}
        locale={locale}
        t={t}
      />
    </View>
  );
}

function NotificationDetailModal({
  isVisible,
  notification,
  onClose,
  theme,
  locale,
  t,
}: {
  isVisible: boolean;
  notification: ApiNotification | null;
  onClose: () => void;
  theme: any;
  locale: Locale;
  t: Translate;
}) {
  const router = useRouter();

  if (!notification) return null;

  const meta = getNotificationMeta(notification, theme, t);
  const IconComponent = meta.icon;

  const handleAction = () => {
    onClose();
    if (meta.targetRoute) {
      router.push(meta.targetRoute as any);
    }
  };

  return (
    <Modal
      animationType="fade"
      onRequestClose={onClose}
      transparent
      visible={isVisible}
    >
      <View style={styles.modalOverlay}>
        <Pressable onPress={onClose} style={styles.modalBackdrop} />

        <View style={[styles.modalCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.modalHeader}>
            <View style={[styles.modalIconCircle, { backgroundColor: meta.iconBg }]}>
              <IconComponent color={meta.iconColor} size={26} strokeWidth={2.3} />
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={onClose}
              style={[styles.modalCloseBtn, { backgroundColor: theme.background }]}
            >
              <X color={theme.foreground} size={18} />
            </TouchableOpacity>
          </View>

          <View style={styles.modalMetaRow}>
            <View
              style={[
                styles.typeBadge,
                {
                  backgroundColor:
                    meta.tone === 'danger'
                      ? '#FEE2E2'
                      : meta.tone === 'warning'
                        ? '#FEF3C7'
                        : meta.tone === 'success'
                          ? '#D1FAE5'
                          : '#EDE9FE',
                },
              ]}
            >
              <AppText
                style={[
                  styles.typeBadgeText,
                  {
                    color:
                      meta.tone === 'danger'
                        ? '#DC2626'
                        : meta.tone === 'warning'
                          ? '#D97706'
                          : meta.tone === 'success'
                            ? '#059669'
                            : theme.primary,
                  },
                ]}
              >
                {meta.typeLabel}
              </AppText>
            </View>

            <View style={styles.modalTimeBox}>
              <Clock color={theme.mutedForeground} size={12} />
              <AppText style={[styles.modalTimeText, { color: theme.mutedForeground }]}>
                {formatLocaleDateTime(notification.createdAt, locale)}
              </AppText>
            </View>
          </View>

          <AppText style={[styles.modalTitle, { color: theme.foreground }]}>
            {notification.title}
          </AppText>

          <ScrollView style={styles.modalBodyScroll}>
            <AppText style={[styles.modalBodyText, { color: theme.foreground }]}>
              {notification.body}
            </AppText>
          </ScrollView>

          <View style={styles.modalActionRow}>
            {meta.targetRoute && (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleAction}
                style={[styles.modalPrimaryBtn, { backgroundColor: theme.primary }]}
              >
                <AppText style={styles.modalPrimaryBtnText}>
                  {meta.targetLabel || t('notifications.viewNow')}
                </AppText>
                <ArrowRight color="#FFFFFF" size={16} strokeWidth={2.2} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={onClose}
              style={[
                styles.modalSecondaryBtn,
                { backgroundColor: theme.background, borderColor: theme.border },
              ]}
            >
              <AppText style={[styles.modalSecondaryBtnText, { color: theme.foreground }]}>
                {t('notifications.close')}
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
  },

  filterBarWrap: {
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  filterScrollContent: {
    paddingHorizontal: 16,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5.5,
    borderRadius: 16,
    borderWidth: 1,
    flexShrink: 0,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '500',
  },

  listContainer: {
    paddingTop: 0,
    paddingBottom: 0,
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 0,
    minHeight: 80,
  },
  unreadStripe: {
    width: 3,
    alignSelf: 'stretch',
  },
  itemIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 14,
    marginRight: 12,
    flexShrink: 0,
  },
  itemRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 14,
    paddingVertical: 14,
  },
  itemContent: {
    flex: 1,
    marginRight: 8,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 3.5,
  },
  titleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 8,
  },
  typeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  itemTime: {
    fontSize: 10.5,
  },
  itemTitle: {
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  itemBody: {
    fontSize: 11.5,
    lineHeight: 16,
  },

  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  loadingText: {
    fontSize: 13,
    marginTop: 12,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 14,
  },
  errorSubtitle: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  retryButton: {
    marginTop: 18,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    paddingHorizontal: 30,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  modalBackdrop: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  modalTimeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  modalTimeText: {
    fontSize: 11,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
    marginBottom: 10,
  },
  modalBodyScroll: {
    maxHeight: 220,
    marginBottom: 18,
  },
  modalBodyText: {
    fontSize: 13,
    lineHeight: 20,
  },
  modalActionRow: {
    gap: 8,
  },
  modalPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 14,
    gap: 6,
  },
  modalPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  modalSecondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  modalSecondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
