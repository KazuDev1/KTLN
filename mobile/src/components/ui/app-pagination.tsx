import React from 'react';
import {
  StyleProp,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';

export interface AppPaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  style?: StyleProp<ViewStyle>;
  maxVisiblePages?: number;
}

export function AppPagination({
  currentPage,
  totalPages,
  onPageChange,
  style,
  maxVisiblePages = 5,
}: AppPaginationProps) {
  const theme = useTheme();

  const safeTotalPages = Math.max(1, totalPages || 1);
  const safeCurrentPage = Math.min(safeTotalPages, Math.max(1, currentPage || 1));

  // Tính toán danh sách số trang hiển thị gọn gàng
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
