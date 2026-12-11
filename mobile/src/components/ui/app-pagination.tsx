import { modernBankingColors } from '@/theme/tokens';
import {
StyleProp,
StyleSheet,
TouchableOpacity,
View,
ViewStyle,
} from 'react-native';
import { CheckCircle2, ChevronLeft, ChevronRight } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
import { getPaginationControlConfig } from '@/theme/responsive';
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
  variant = 'numbers',
  totalItems,
  pageSize = 5,
  itemName = 'mục',
}: AppPaginationProps) {
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const responsive = useResponsive();
  const { buttonSize, gap, preferStepper } = getPaginationControlConfig(responsive);

  const safeTotalPages = Math.max(1, totalPages || 1);
  const safeCurrentPage = Math.min(safeTotalPages, Math.max(1, currentPage || 1));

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
  const rangeText = totalItems !== undefined ? `${startIdx}–${endIdx} trong ${totalItems} ${itemName}` : undefined;

  const isFirstPage = safeCurrentPage === 1;
  const isLastPage = safeCurrentPage === safeTotalPages;

  // Stepper variant (or auto-compact fallback on narrow screens with many pages)
  if (variant === 'stepper' || (preferStepper && safeTotalPages > 4)) {
    return (
      <View style={[styles.stepperWrapper, style]}>
        <View style={styles.stepperRow}>
          <TouchableOpacity
            activeOpacity={0.7}
            disabled={isFirstPage}
            onPress={() => onPageChange(Math.max(1, safeCurrentPage - 1))}
            style={[
              styles.stepperArrowBtn,
              {
                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : theme.surface,
                borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
              },
              isFirstPage && styles.btnDisabled,
            ]}
          >
            <ChevronLeft
              color={isFirstPage ? (isDark ? modernBankingColors.textSecondary : modernBankingColors.textMuted) : theme.foreground}
              size={16}
              strokeWidth={2.4}
            />
          </TouchableOpacity>

          <View style={styles.stepperCenter}>
            <AppText style={[styles.stepperPageText, { color: theme.foreground }]}>
              Trang <AppText style={{ color: theme.primary, fontWeight: '800' }}>{safeCurrentPage}</AppText> / {safeTotalPages}
            </AppText>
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
              styles.stepperArrowBtn,
              {
                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : theme.surface,
                borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
              },
              isLastPage && styles.btnDisabled,
            ]}
          >
            <ChevronRight
              color={isLastPage ? (isDark ? modernBankingColors.textSecondary : modernBankingColors.textMuted) : theme.foreground}
              size={16}
              strokeWidth={2.4}
            />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // Numbers variant (Default, beautiful modern design)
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
    <View style={[styles.numbersWrapper, style]}>
      <View style={[styles.numbersControlRow, { gap }]}>
        {/* Nút Trước */}
        <TouchableOpacity
          activeOpacity={0.7}
          disabled={isFirstPage}
          onPress={() => onPageChange(Math.max(1, safeCurrentPage - 1))}
          style={[
            styles.navSquareBtn,
            {
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : theme.surface,
              borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
              height: buttonSize,
              width: buttonSize,
            },
            isFirstPage && styles.btnDisabled,
          ]}
        >
          <ChevronLeft
            color={isFirstPage ? (isDark ? modernBankingColors.textSecondary : modernBankingColors.textMuted) : theme.foreground}
            size={16}
            strokeWidth={2.4}
          />
        </TouchableOpacity>

        {/* Các số trang */}
        <View style={[styles.numbersRow, { gap }]}>
          {pages.map((item, index) => {
            if (item === '...') {
              return (
                <View key={`ellipsis-${index}`} style={styles.ellipsisBox}>
                  <AppText style={[styles.ellipsisText, { color: theme.mutedForeground }]}>···</AppText>
                </View>
              );
            }

            const pageNum = item as number;
            const isActive = safeCurrentPage === pageNum;

            return (
              <TouchableOpacity
                key={`page-${pageNum}`}
                activeOpacity={0.75}
                onPress={() => onPageChange(pageNum)}
                style={[
                  styles.pageSquarePill,
                  {
                    backgroundColor: isActive
                      ? theme.primary
                      : (isDark ? 'rgba(255, 255, 255, 0.04)' : theme.surface),
                    borderColor: isActive
                      ? theme.primary
                      : (isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border),
                    height: buttonSize,
                    minWidth: buttonSize,
                  },
                  isActive && styles.activePillGlow,
                ]}
              >
                <AppText
                  style={[
                    styles.pagePillText,
                    {
                      color: isActive ? modernBankingColors.white : theme.foreground,
                      fontWeight: isActive ? '800' : '600',
                    },
                  ]}
                >
                  {pageNum}
                </AppText>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Nút Sau */}
        <TouchableOpacity
          activeOpacity={0.7}
          disabled={isLastPage}
          onPress={() => onPageChange(Math.min(safeTotalPages, safeCurrentPage + 1))}
          style={[
            styles.navSquareBtn,
            {
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : theme.surface,
              borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
              height: buttonSize,
              width: buttonSize,
            },
            isLastPage && styles.btnDisabled,
          ]}
        >
          <ChevronRight
            color={isLastPage ? (isDark ? modernBankingColors.textSecondary : modernBankingColors.textMuted) : theme.foreground}
            size={16}
            strokeWidth={2.4}
          />
        </TouchableOpacity>
      </View>

      {/* Dòng tóm tắt mục */}
      {rangeText ? (
        <AppText style={[styles.rangeSummaryText, { color: theme.mutedForeground }]}>
          {rangeText}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  numbersWrapper: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 12,
    paddingBottom: 6,
    gap: 6,
  },
  numbersControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  navSquareBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.3,
  },
  numbersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pageSquarePill: {
    minWidth: 36,
    height: 36,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activePillGlow: {
    shadowColor: modernBankingColors.warning,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 3,
  },
  pagePillText: {
    fontSize: 13,
  },
  ellipsisBox: {
    width: 22,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ellipsisText: {
    fontSize: 13,
    letterSpacing: 1,
    fontWeight: '700',
  },
  rangeSummaryText: {
    fontSize: 10.5,
    fontWeight: '500',
    letterSpacing: 0.2,
  },

  stepperWrapper: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 12,
    paddingBottom: 6,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  stepperArrowBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 110,
  },
  stepperPageText: {
    fontSize: 13,
    fontWeight: '600',
  },
  rangeSubText: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
    letterSpacing: 0.15,
  },

  allShownWrap: {
    paddingTop: 10,
    paddingBottom: 8,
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
});
