import React from 'react';
import {
  StyleProp,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { CheckCircle2, ChevronLeft, ChevronRight } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useAppTheme } from '@/theme/theme-provider';

export interface AppPaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  style?: StyleProp<ViewStyle>;
  maxVisiblePages?: number;
  variant?: 'stepper' | 'numbers';
  totalItems?: number;
  pageSize?: number;
  itemName?: string;
}

export function AppPagination({
  currentPage,
  totalPages,
  onPageChange,
  style,
  maxVisiblePages = 5,
  variant = 'stepper',
  totalItems,
  pageSize = 5,
  itemName = 'mục',
}: AppPaginationProps) {
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';

  const safeTotalPages = Math.max(1, totalPages || 1);
  const safeCurrentPage = Math.min(safeTotalPages, Math.max(1, currentPage || 1));

  if (variant === 'stepper') {
    if (safeTotalPages <= 1) {
      if (totalItems !== undefined && totalItems > 0) {
        return (
          <View style={[styles.allShownWrap, style]}>
            <View
              style={[
                styles.allShownBadge,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : `${theme.border}30`,
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : `${theme.border}80`,
                },
              ]}
            >
              <CheckCircle2 color={theme.primary} size={12} strokeWidth={2.4} />
              <AppText style={[styles.allShownText, { color: theme.mutedForeground }]}>
                Đã hiển thị tất cả{' '}
                <AppText style={{ color: isDark ? '#F1F5F9' : theme.foreground, fontWeight: '700' }}>
                  {totalItems}
                </AppText>{' '}
                {itemName}
              </AppText>
            </View>
          </View>
        );
      }
      return null;
    }

    const startIdx = (safeCurrentPage - 1) * pageSize + 1;
    const endIdx = totalItems !== undefined ? Math.min(totalItems, safeCurrentPage * pageSize) : safeCurrentPage * pageSize;
    const rangeText = totalItems !== undefined ? `${startIdx}-${endIdx} / ${totalItems} ${itemName}` : undefined;

    const isFirstPage = safeCurrentPage === 1;
    const isLastPage = safeCurrentPage === safeTotalPages;

    return (
      <View style={[styles.stepperWrapper, style]}>
        <View
          style={[
            styles.stepperCapsule,
            {
              backgroundColor: isDark ? 'rgba(30, 41, 59, 0.72)' : theme.surface,
              borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : `${theme.border}90`,
            },
          ]}
        >
          <TouchableOpacity
            activeOpacity={0.7}
            disabled={isFirstPage}
            onPress={() => onPageChange(Math.max(1, safeCurrentPage - 1))}
            style={[
              styles.navPillBtn,
              isFirstPage
                ? styles.navPillBtnDisabled
                : [
                    styles.navPillBtnActive,
                    {
                      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}12`,
                      borderColor: isDark ? 'rgba(245, 158, 11, 0.28)' : `${theme.primary}30`,
                    },
                  ],
            ]}
          >
            <ChevronLeft
              color={isFirstPage ? theme.mutedForeground : theme.primary}
              size={15}
              strokeWidth={2.4}
            />
            <AppText
              style={[
                styles.navPillText,
                { color: isFirstPage ? theme.mutedForeground : theme.primary },
                !isFirstPage && { fontWeight: '700' },
              ]}
            >
              Trước
            </AppText>
          </TouchableOpacity>

          <View style={styles.centerInfoBlock}>
            <View style={styles.pageNumberRow}>
              <AppText style={[styles.pageLabelText, { color: theme.mutedForeground }]}>
                Trang{' '}
              </AppText>
              <AppText style={[styles.pageCurrentText, { color: theme.primary }]}>
                {safeCurrentPage}
              </AppText>
              <AppText style={[styles.pageTotalText, { color: theme.mutedForeground }]}>
                /{safeTotalPages}
              </AppText>
            </View>
            {rangeText ? (
              <AppText numberOfLines={1} style={[styles.rangeSubText, { color: theme.mutedForeground }]}>
                {rangeText}
              </AppText>
            ) : null}
          </View>

          <TouchableOpacity
            activeOpacity={0.7}
            disabled={isLastPage}
            onPress={() => onPageChange(Math.min(safeTotalPages, safeCurrentPage + 1))}
            style={[
              styles.navPillBtn,
              isLastPage
                ? styles.navPillBtnDisabled
                : [
                    styles.navPillBtnActive,
                    {
                      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}12`,
                      borderColor: isDark ? 'rgba(245, 158, 11, 0.28)' : `${theme.primary}30`,
                    },
                  ],
            ]}
          >
            <AppText
              style={[
                styles.navPillText,
                { color: isLastPage ? theme.mutedForeground : theme.primary },
                !isLastPage && { fontWeight: '700' },
              ]}
            >
              Sau
            </AppText>
            <ChevronRight
              color={isLastPage ? theme.mutedForeground : theme.primary}
              size={15}
              strokeWidth={2.4}
            />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const getPageNumbers = () => {
    if (safeTotalPages <= maxVisiblePages) {
      return Array.from({ length: safeTotalPages }, (_, i) => i + 1);
    }

    const pages: (number | '...')[] = [];
    const half = Math.floor(maxVisiblePages / 2);
    let start = Math.max(1, safeCurrentPage - half);
    let end = Math.min(safeTotalPages, start + maxVisiblePages - 1);

    if (end - start + 1 < maxVisiblePages) {
      start = Math.max(1, end - maxVisiblePages + 1);
    }

    if (start > 1) {
      pages.push(1);
      if (start > 2) pages.push('...');
    }

    for (let i = start; i <= end; i++) {
      if (!pages.includes(i)) pages.push(i);
    }

    if (end < safeTotalPages) {
      if (end < safeTotalPages - 1) pages.push('...');
      pages.push(safeTotalPages);
    }

    return pages;
  };

  const pages = getPageNumbers();

  return (
    <View style={[styles.container, { borderTopColor: `${theme.border}30` }, style]}>
      <TouchableOpacity
        activeOpacity={0.7}
        disabled={safeCurrentPage === 1}
        onPress={() => onPageChange(Math.max(1, safeCurrentPage - 1))}
        style={[
          styles.navBtn,
          { borderColor: theme.border, backgroundColor: theme.surface },
          safeCurrentPage === 1 && styles.navBtnDisabled,
        ]}
      >
        <ChevronLeft color={safeCurrentPage === 1 ? theme.mutedForeground : theme.foreground} size={14} />
      </TouchableOpacity>

      <View style={styles.numbersRow}>
        {pages.map((item, index) => {
          if (item === '...') {
            return (
              <View key={`ellipsis-${index}`} style={styles.ellipsisBox}>
                <AppText style={[styles.ellipsisText, { color: theme.mutedForeground }]}>...</AppText>
              </View>
            );
          }

          const pageNum = item as number;
          const isActive = safeCurrentPage === pageNum;

          return (
            <TouchableOpacity
              key={`page-${pageNum}`}
              activeOpacity={0.7}
              onPress={() => onPageChange(pageNum)}
              style={[
                styles.pagePill,
                { borderColor: theme.border, backgroundColor: theme.surface },
                isActive && { backgroundColor: theme.primary, borderColor: theme.primary },
              ]}
            >
              <AppText
                style={[
                  styles.pagePillText,
                  { color: isActive ? '#FFFFFF' : theme.foreground },
                  isActive && { fontWeight: '700' },
                ]}
              >
                {pageNum}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </View>

      <TouchableOpacity
        activeOpacity={0.7}
        disabled={safeCurrentPage === safeTotalPages}
        onPress={() => onPageChange(Math.min(safeTotalPages, safeCurrentPage + 1))}
        style={[
          styles.navBtn,
          { borderColor: theme.border, backgroundColor: theme.surface },
          safeCurrentPage === safeTotalPages && styles.navBtnDisabled,
        ]}
      >
        <ChevronRight color={safeCurrentPage === safeTotalPages ? theme.mutedForeground : theme.foreground} size={14} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  stepperWrapper: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 2,
    alignItems: 'center',
    width: '100%',
  },
  stepperCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 360,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 5,
    elevation: 3,
  },
  navPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
  },
  navPillBtnActive: {
    borderWidth: 1,
  },
  navPillBtnDisabled: {
    opacity: 0.3,
  },
  navPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  centerInfoBlock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  pageNumberRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
  },
  pageLabelText: {
    fontSize: 12,
    fontWeight: '500',
  },
  pageCurrentText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  pageTotalText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  rangeSubText: {
    fontSize: 9.5,
    fontWeight: '500',
    marginTop: 1,
    letterSpacing: 0.2,
  },

  allShownWrap: {
    paddingTop: 10,
    paddingBottom: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allShownBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  allShownText: {
    fontSize: 11,
    fontWeight: '500',
  },

  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  navBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnDisabled: {
    opacity: 0.35,
  },
  numbersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pagePill: {
    minWidth: 32,
    height: 32,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pagePillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  ellipsisBox: {
    width: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ellipsisText: {
    fontSize: 12,
    fontWeight: '600',
  },
});

