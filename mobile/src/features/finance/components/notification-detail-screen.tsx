import React, { useEffect, useState } from 'react';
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
import { classifyNotificationCategory } from '@/features/finance/components/notifications-screen';

export function NotificationDetailScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const params = useLocalSearchParams<{ id?: string; itemJson?: string }>();
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.16)' : '#CBD5E1';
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
            <ArrowLeft color="#FFFFFF" size={16} />
            <AppText style={styles.backBtnText}>Quay lại danh sách</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.screenContainer, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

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
        {/* Tiêu đề thông báo lớn & uy lực */}
        <AppText style={[styles.flatTitle, { color: theme.foreground }]}>
          {notification.title}
        </AppText>

        <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

        {/* Bảng thông số tóm tắt dạng phẳng (Flat Metadata) */}
        <View style={styles.infoTable}>
          <View style={[styles.infoRow, { alignItems: 'flex-start' }]}>
            <AppText style={[styles.infoLabel, { color: theme.mutedForeground, marginTop: 1 }]}>
              Nội dung chi tiết
            </AppText>
            <AppText
              style={[
                styles.infoValue,
                {
                  color: isDark ? 'rgba(255, 255, 255, 0.88)' : '#334155',
                  flex: 1,
                  textAlign: 'right',
                  lineHeight: 18,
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
            <View style={[styles.categoryPill, { backgroundColor: `${theme.primary}18` }]}>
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
              <AppText style={[styles.infoValue, { color: '#10B981', fontWeight: '600' }]}>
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
              LendMate In-App
            </AppText>
          </View>
        </View>
        {notification.data?.action === 'RESCHEDULE_VOTE' && notification.data.rescheduleRequestId ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.push(`/investments/reschedule-votes/${notification.data!.rescheduleRequestId}`)}
            style={[styles.voteButton, { backgroundColor: theme.primary }]}
          >
            <Scale color="#FFFFFF" size={17} />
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
    paddingHorizontal: 20,
    paddingTop: 22,
  },
  categoryPill: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  categoryTag: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  flatTitle: {
    fontSize: 16.5,
    fontWeight: '600',
    letterSpacing: -0.2,
    lineHeight: 23,
    marginBottom: 4,
    marginTop: 0,
  },
  dashedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    marginHorizontal: -20,
    marginVertical: 12,
  },
  infoTable: {
    marginTop: 0,
  },
  infoRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '400',
    flexShrink: 0,
  },
  infoValue: {
    fontSize: 12,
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
    backgroundColor: '#10B981',
    borderRadius: 3.5,
    height: 7,
    width: 7,
  },
  centerBox: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '500',
  },
  errorIconWrap: {
    alignItems: 'center',
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    width: 64,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  backBtn: {
    alignItems: 'center',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  backBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  voteButton: {
    alignItems: 'center',
    borderRadius: 11,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 22,
    paddingVertical: 12,
  },
  voteButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
