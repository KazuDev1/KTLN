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
import { useTheme } from '@/hooks/use-theme';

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
  const theme = useTheme();

  const safeTotalPages = Math.max(1, totalPages || 1);
  const safeCurrentPage = Math.min(safeTotalPages, Math.max(1, currentPage || 1));

  // Variant Mobile Stepper Pill (To bản, dễ bấm bằng ngón cái, chuẩn Mobile)
  if (variant === 'stepper') {
    if (safeTotalPages <= 1) {
      if (totalItems !== undefined && totalItems > 0) {
        return (
          <View style={[styles.allShownWrap, style]}>
            <View style={[styles.allShownBadge, { backgroundColor: `${theme.border}40`, borderColor: `${theme.border}80` }]}>
              <CheckCircle2 color={theme.mutedForeground} size={13} />
              <AppText style={[styles.allShownText, { color: theme.mutedForeground }]}>
                Đã hiển thị tất cả {totalItems} {itemName}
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

    return (
      <View style={[styles.stepperWrapper, style]}>
        <View style={[styles.stepperCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {/* Nút lùi trang */}
          <TouchableOpacity
            activeOpacity={0.7}
            disabled={safeCurrentPage === 1}
            onPress={() => onPageChange(Math.max(1, safeCurrentPage - 1))}
            style={[
              styles.stepperActionBtn,
              safeCurrentPage === 1 && styles.stepperActionBtnDisabled,
            ]}
          >
            <ChevronLeft
              color={safeCurrentPage === 1 ? theme.mutedForeground : theme.primary}
              size={18}
            />
            <AppText
              style={[
                styles.stepperActionText,
                { color: safeCurrentPage === 1 ? theme.mutedForeground : theme.primary },
                safeCurrentPage !== 1 && { fontWeight: '700' },
              ]}
            >
              Trước
            </AppText>
          </TouchableOpacity>

          {/* Chỉ báo trang ở giữa */}
          <View
            style={[
              styles.stepperCenterInfo,
              { borderLeftColor: `${theme.border}70`, borderRightColor: `${theme.border}70` },
            ]}
          >
            <View style={[styles.stepperPillBadge, { backgroundColor: `${theme.primary}15` }]}>
              <AppText style={[styles.stepperPageCurrent, { color: theme.primary }]}>
                Trang {safeCurrentPage}
              </AppText>
              <AppText style={[styles.stepperPageTotal, { color: theme.mutedForeground }]}>
                /{safeTotalPages}
              </AppText>
            </View>
            {rangeText ? (
              <AppText numberOfLines={1} style={[styles.stepperRangeText, { color: theme.mutedForeground }]}>
                {rangeText}
              </AppText>
            ) : null}
          </View>

          {/* Nút tiến trang */}
          <TouchableOpacity
            activeOpacity={0.7}
            disabled={safeCurrentPage === safeTotalPages}
            onPress={() => onPageChange(Math.min(safeTotalPages, safeCurrentPage + 1))}
            style={[
              styles.stepperActionBtn,
              safeCurrentPage === safeTotalPages && styles.stepperActionBtnDisabled,
            ]}
          >
            <AppText
              style={[
                styles.stepperActionText,
                { color: safeCurrentPage === safeTotalPages ? theme.mutedForeground : theme.primary },
                safeCurrentPage !== safeTotalPages && { fontWeight: '700' },
              ]}
            >
              Sau
            </AppText>
            <ChevronRight
              color={safeCurrentPage === safeTotalPages ? theme.mutedForeground : theme.primary}
              size={18}
            />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // Variant Cũ: Các nút số 1 2 3 4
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
      {/* Nút lùi trang */}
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

      {/* Danh sách các số trang */}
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

      {/* Nút tiến trang */}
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
  /* Mobile Stepper Pill Styles */
  stepperWrapper: {
    paddingHorizontal: 8,
    paddingTop: 12,
    paddingBottom: 6,
    alignItems: 'center',
    width: '100%',
  },
  stepperCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 380,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
    overflow: 'hidden',
  },
  stepperActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 16,
    height: '100%',
    minWidth: 86,
  },
  stepperActionBtnDisabled: {
    opacity: 0.35,
  },
  stepperActionText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  stepperCenterInfo: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    height: '100%',
    gap: 2,
  },
  stepperPillBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 8,
    gap: 2,
  },
  stepperPageCurrent: {
    fontSize: 12,
    fontWeight: '800',
  },
  stepperPageTotal: {
    fontSize: 11,
    fontWeight: '600',
  },
  stepperRangeText: {
    fontSize: 9.5,
    fontWeight: '500',
  },

  /* All shown status */
  allShownWrap: {
    paddingVertical: 14,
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

  /* Number Buttons (Legacy) */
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
    width: 28,
    height: 28,
    borderRadius: 6,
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
    gap: 5,
  },
  pagePill: {
    minWidth: 28,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pagePillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  ellipsisBox: {
    width: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ellipsisText: {
    fontSize: 11,
    fontWeight: '600',
  },
});

