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
import { financeApi, ApiNotification, apiErrorMessage } from '@/features/finance/api/finance.api';
import { GradientHeader } from '@/features/finance/components/account-screens';

type CategoryFilter = 'all' | 'unread' | 'loan' | 'transaction' | 'system';

interface NotificationMeta {
  typeLabel: string;
  icon: any;
  iconBg: string;
  iconColor: string;
  tone: 'primary' | 'success' | 'warning' | 'danger' | 'info';
  targetRoute?: string;
  targetLabel?: string;
}

/**
 * Phân tích thông minh loại thông báo dựa trên tiêu đề & nội dung
 */
function getNotificationMeta(notif: ApiNotification, theme: any): NotificationMeta {
  const text = `${notif.title || ''} ${notif.body || ''} ${notif.type || ''}`.toLowerCase();

  // 1. Khoản vay & Duyệt hồ sơ
  if (
    text.includes('khoản vay') ||
    text.includes('vay vốn') ||
    text.includes('giải ngân') ||
    text.includes('hồ sơ') ||
    text.includes('hợp đồng') ||
    text.includes('duyệt') ||
    text.includes('loan')
  ) {
    if (text.includes('từ chối') || text.includes('hủy') || text.includes('thất bại')) {
      return {
        typeLabel: 'Khoản vay',
        icon: AlertCircle,
        iconBg: '#FEE2E2',
        iconColor: '#EF4444',
        tone: 'danger',
        targetRoute: '/(app)/(tabs)/loans',
        targetLabel: 'Kiểm tra khoản vay',
      };
    }
    if (text.includes('thành công') || text.includes('đã duyệt') || text.includes('giải ngân')) {
      return {
        typeLabel: 'Khoản vay',
        icon: HandCoins,
        iconBg: '#D1FAE5',
        iconColor: '#10B981',
        tone: 'success',
        targetRoute: '/(app)/(tabs)/loans',
        targetLabel: 'Xem khoản vay',
      };
    }
    return {
      typeLabel: 'Khoản vay',
      icon: HandCoins,
      iconBg: '#EDE9FE',
      iconColor: theme.primary,
      tone: 'primary',
      targetRoute: '/(app)/(tabs)/loans',
      targetLabel: 'Xem khoản vay',
    };
  }

  // 2. Giao dịch & Thanh toán
  if (
    text.includes('thanh toán') ||
    text.includes('giao dịch') ||
    text.includes('chuyển tiền') ||
    text.includes('nạp tiền') ||
    text.includes('rút tiền') ||
    text.includes('trả nợ') ||
    text.includes('payment')
  ) {
    return {
      typeLabel: 'Giao dịch',
      icon: ReceiptText,
      iconBg: '#E0F2FE',
      iconColor: '#0284C7',
      tone: 'info',
      targetRoute: '/(app)/(tabs)/transactions',
      targetLabel: 'Xem lịch sử giao dịch',
    };
  }

  // 3. Bảo mật & eKYC & Tài khoản
  if (
    text.includes('ekyc') ||
    text.includes('bảo mật') ||
    text.includes('smart otp') ||
    text.includes('mật khẩu') ||
    text.includes('đăng nhập') ||
    text.includes('xác thực')
  ) {
    return {
      typeLabel: 'Bảo mật',
      icon: ShieldCheck,
      iconBg: '#FEF3C7',
      iconColor: '#D97706',
      tone: 'warning',
      targetRoute: '/(app)/(tabs)/profile',
      targetLabel: 'Cài đặt bảo mật',
    };
  }

  // 4. Điểm tín dụng
  if (text.includes('tín dụng') || text.includes('credit') || text.includes('điểm')) {
    return {
      typeLabel: 'Tín dụng',
      icon: Gauge,
      iconBg: '#EDE9FE',
      iconColor: theme.primary,
      tone: 'primary',
      targetRoute: '/(app)/(tabs)/credit-score',
      targetLabel: 'Xem điểm tín dụng',
    };
  }

  // 5. Cảnh báo quá hạn
  if (text.includes('quá hạn') || text.includes('cảnh báo') || text.includes('nhắc nhở')) {
    return {
      typeLabel: 'Cảnh báo',
      icon: AlertTriangle,
      iconBg: '#FEE2E2',
      iconColor: '#DC2626',
      tone: 'danger',
      targetRoute: '/(app)/(tabs)/loans',
      targetLabel: 'Thanh toán ngay',
    };
  }

  // 6. Mặc định
  return {
    typeLabel: 'Hệ thống',
    icon: Bell,
    iconBg: '#F1F5F9',
    iconColor: '#64748B',
    tone: 'primary',
  };
}

/**
 * Định dạng thời gian tương đối thông minh
 */
function formatRelativeTime(dateString: string): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Hôm qua';
  if (diffDay < 7) return `${diffDay} ngày trước`;
  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function NotificationsScreen({ showBack = true }: { showBack?: boolean } = {}) {
  const theme = useTheme();
  const router = useRouter();

  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<CategoryFilter>('all');
  const [selectedNotification, setSelectedNotification] = useState<ApiNotification | null>(null);

  // Tải danh sách thông báo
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

  // Đếm số thông báo chưa đọc
  const unreadCount = useMemo(() => {
    return notifications.filter((n) => !n.readAt).length;
  }, [notifications]);

  // Đánh dấu 1 thông báo là đã đọc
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

  // Đánh dấu tất cả là đã đọc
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

  // Lọc danh sách theo Tab Filter
  const filteredNotifications = useMemo(() => {
    return notifications.filter((notif) => {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'unread') return !notif.readAt;

      const text = `${notif.title || ''} ${notif.body || ''} ${notif.type || ''}`.toLowerCase();
      if (activeFilter === 'loan') {
        return (
          text.includes('khoản vay') ||
          text.includes('vay vốn') ||
          text.includes('giải ngân') ||
          text.includes('hồ sơ') ||
          text.includes('hợp đồng') ||
          text.includes('duyệt') ||
          text.includes('loan')
        );
      }
      if (activeFilter === 'transaction') {
        return (
          text.includes('thanh toán') ||
          text.includes('giao dịch') ||
          text.includes('chuyển tiền') ||
          text.includes('nạp tiền') ||
          text.includes('rút tiền') ||
          text.includes('trả nợ')
        );
      }
      if (activeFilter === 'system') {
        return (
          text.includes('ekyc') ||
          text.includes('bảo mật') ||
          text.includes('smart otp') ||
          text.includes('mật khẩu') ||
          text.includes('tín dụng') ||
          text.includes('cảnh báo') ||
          text.includes('đăng nhập')
        );
      }
      return true;
    });
  }, [notifications, activeFilter]);

  // Bộ lọc danh mục
  const filters: { key: CategoryFilter; label: string; count?: number }[] = [
    { key: 'all', label: 'Tất cả', count: notifications.length },
    { key: 'unread', label: 'Chưa đọc', count: unreadCount },
    { key: 'loan', label: 'Khoản vay' },
    { key: 'transaction', label: 'Giao dịch' },
    { key: 'system', label: 'Hệ thống' },
  ];

  // Render một Item thông báo
  const renderItem = ({ item }: { item: ApiNotification }) => {
    const meta = getNotificationMeta(item, theme);
    const IconComponent = meta.icon;
    const isUnread = !item.readAt;

    return (
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={() => handleMarkAsRead(item)}
        style={[
          styles.cardItem,
          {
            backgroundColor: isUnread ? `${theme.primary}08` : theme.surface,
            borderColor: isUnread ? `${theme.primary}35` : theme.border,
          },
        ]}
      >
        {/* Icon dạng tròn có background tone màu nổi bật */}
        <View style={[styles.itemIconWrap, { backgroundColor: meta.iconBg }]}>
          <IconComponent color={meta.iconColor} size={20} strokeWidth={2.2} />
        </View>

        {/* Nội dung thông báo */}
        <View style={styles.itemContent}>
          <View style={styles.itemTopRow}>
            <View style={styles.typeBadgeRow}>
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
              {isUnread && <View style={[styles.unreadDot, { backgroundColor: theme.primary }]} />}
            </View>

            <AppText style={[styles.itemTime, { color: theme.mutedForeground }]}>
              {formatRelativeTime(item.createdAt)}
            </AppText>
          </View>

          <AppText
            numberOfLines={1}
            style={[
              styles.itemTitle,
              { color: theme.foreground, fontWeight: isUnread ? '700' : '600' },
            ]}
          >
            {item.title}
          </AppText>

          <AppText
            numberOfLines={2}
            style={[styles.itemBody, { color: theme.mutedForeground }]}
          >
            {item.body}
          </AppText>
        </View>

        <ChevronRight color={theme.mutedForeground} size={16} style={{ marginLeft: 4 }} />
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.screenContainer, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      {/* 1. Header chuẩn đồng bộ với toàn bộ màn hình khác trong ứng dụng */}
      <GradientHeader
        onBack={showBack ? () => router.back() : undefined}
        onRightPress={unreadCount > 0 ? handleMarkAllAsRead : undefined}
        rightIcon={unreadCount > 0 ? CheckCheck : undefined}
        subtitle={
          unreadCount > 0
            ? `Bạn có ${unreadCount} thông báo mới chưa đọc`
            : 'Xem biến động số dư, khoản vay & hệ thống'
        }
        title="Thông báo"
      />

      {/* 2. Thanh lọc danh mục (Filter Chips chuẩn Surface Theme) */}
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
                  style={[
                    styles.filterPillText,
                    { color: isActive ? '#FFFFFF' : theme.mutedForeground },
                    isActive && { fontWeight: '700' },
                  ]}
                >
                  {filter.label}
                </AppText>
                {filter.count !== undefined && filter.count > 0 && (
                  <View
                    style={[
                      styles.filterBadge,
                      {
                        backgroundColor: isActive
                          ? 'rgba(255, 255, 255, 0.25)'
                          : filter.key === 'unread'
                            ? '#EF4444'
                            : theme.border,
                      },
                    ]}
                  >
                    <AppText
                      style={[
                        styles.filterBadgeText,
                        { color: '#FFFFFF' },
                      ]}
                    >
                      {filter.count}
                    </AppText>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* 3. Danh sách thông báo */}
      {loading && !refreshing ? (
        <View style={styles.centerBox}>
          <IosSpokesSpinner color={theme.primary} size={36} />
          <AppText style={[styles.loadingText, { color: theme.mutedForeground }]}>
            Đang tải thông báo...
          </AppText>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <AlertCircle color="#EF4444" size={48} />
          <AppText style={[styles.errorTitle, { color: theme.foreground }]}>
            Không thể tải thông báo
          </AppText>
          <AppText style={[styles.errorSubtitle, { color: theme.mutedForeground }]}>
            {error}
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => fetchNotifications(true)}
            style={[styles.retryButton, { backgroundColor: theme.primary }]}
          >
            <AppText style={styles.retryButtonText}>Thử lại</AppText>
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
                {activeFilter === 'unread'
                  ? 'Tuyệt vời! Không có thông báo chưa đọc'
                  : 'Hộp thư thông báo trống'}
              </AppText>
              <AppText style={[styles.emptySubtitle, { color: theme.mutedForeground }]}>
                {activeFilter === 'unread'
                  ? 'Bạn đã xem toàn bộ thông báo trong hệ thống.'
                  : 'Các thông báo về khoản vay, giao dịch và hệ thống sẽ xuất hiện tại đây.'}
              </AppText>
            </View>
          }
        />
      )}

      {/* 4. Modal xem chi tiết thông báo */}
      <NotificationDetailModal
        isVisible={!!selectedNotification}
        notification={selectedNotification}
        onClose={() => setSelectedNotification(null)}
        theme={theme}
      />
    </View>
  );
}

/**
 * Modal hiển thị chi tiết nội dung thông báo & Hành động điều hướng thông minh
 */
function NotificationDetailModal({
  isVisible,
  notification,
  onClose,
  theme,
}: {
  isVisible: boolean;
  notification: ApiNotification | null;
  onClose: () => void;
  theme: any;
}) {
  const router = useRouter();

  if (!notification) return null;

  const meta = getNotificationMeta(notification, theme);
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
          {/* Header Modal */}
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

          {/* Badge phân loại & Thời gian */}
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
                {new Date(notification.createdAt).toLocaleString('vi-VN')}
              </AppText>
            </View>
          </View>

          {/* Tiêu đề & Nội dung */}
          <AppText style={[styles.modalTitle, { color: theme.foreground }]}>
            {notification.title}
          </AppText>

          <ScrollView style={styles.modalBodyScroll}>
            <AppText style={[styles.modalBodyText, { color: theme.foreground }]}>
              {notification.body}
            </AppText>
          </ScrollView>

          {/* Các nút hành động */}
          <View style={styles.modalActionRow}>
            {meta.targetRoute && (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleAction}
                style={[styles.modalPrimaryBtn, { backgroundColor: theme.primary }]}
              >
                <AppText style={styles.modalPrimaryBtnText}>
                  {meta.targetLabel || 'Xem chi tiết'}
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
                Đóng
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

  /* Filter Bar */
  filterBarWrap: {
    borderBottomWidth: 1,
    paddingVertical: 8,
  },
  filterScrollContent: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    gap: 6,
  },
  filterPillText: {
    fontSize: 12,
  },
  filterBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
  },
  filterBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },

  /* List & Cards */
  listContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 30,
    gap: 10,
  },
  cardItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  itemIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  itemContent: {
    flex: 1,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  typeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
    fontSize: 13.5,
    marginBottom: 3,
  },
  itemBody: {
    fontSize: 11.5,
    lineHeight: 16,
  },

  /* Center Box (Loading / Error / Empty) */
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

  /* Modal Detail Styles */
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
