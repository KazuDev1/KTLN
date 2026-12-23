import { ArrowLeftRight, ArrowUpDown, Check, ChevronDown, Layers } from 'lucide-react-native';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { useI18n } from '@/i18n';
import { useAppTheme } from '@/theme/theme-provider';

export type QuickLoanStatusKey = 'ALL' | 'PROCESSING' | 'COMPLETED' | 'STOPPED';
export type FundingFilterKey = 'ALL' | 'INVESTED' | 'NOT_INVESTED';
export type LoanSortOption = 'NEWEST' | 'AMOUNT_DESC' | 'AMOUNT_ASC' | 'RATE_DESC';
export type QuickFilterMenuKey = 'status' | 'funding' | 'sort' | null;

export interface LoanStatusGroupOption {
  key: string;
  label: string;
  count: number;
}

export interface LoanQuickFilterPanelProps {
  horizontalPadding: number;
  activeQuickStatus: QuickLoanStatusKey;
  statusCounts: Record<QuickLoanStatusKey, number>;
  onSelectQuickStatus: (status: QuickLoanStatusKey) => void;
  quickFilterMenu: QuickFilterMenuKey;
  onToggleFilterMenu: (menu: Exclude<QuickFilterMenuKey, null>) => void;
  selectedStatusGroup: string;
  statusGroupOptions: readonly LoanStatusGroupOption[];
  onSelectStatusGroup: (group: string) => void;
  fundingFilter: FundingFilterKey;
  onSelectFundingFilter: (funding: FundingFilterKey) => void;
  sortOption: LoanSortOption;
  onSelectSortOption: (sort: LoanSortOption) => void;
}

interface FilterOptionEntry {
  key: string;
  label: string;
  detail?: string;
}

function QuickFilterButton({
  icon: Icon,
  label,
  active,
  expanded,
  onPress,
}: {
  icon: typeof Layers;
  label: string;
  active: boolean;
  expanded: boolean;
  onPress: () => void;
}) {
  const { theme } = useAppTheme();

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      activeOpacity={0.75}
      onPress={onPress}
      style={[
        styles.quickFilterButton,
        {
          backgroundColor: theme.surface,
          borderColor: active ? theme.primary : theme.border,
        },
      ]}
    >
      <Icon color={active ? theme.primary : theme.mutedForeground} size={14} strokeWidth={2} />
      <AppText numberOfLines={1} style={[styles.quickFilterButtonText, { color: theme.foreground }]}>
        {label}
      </AppText>
      <ChevronDown color={theme.mutedForeground} size={13} strokeWidth={2} />
    </TouchableOpacity>
  );
}

function QuickFilterDropdown({
  options,
  selectedKey,
  onSelect,
}: {
  options: readonly FilterOptionEntry[];
  selectedKey: string;
  onSelect: (key: string) => void;
}) {
  const { theme } = useAppTheme();

  return (
    <View style={[styles.quickDropdown, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      {options.map(({ key, label, detail }, index) => {
        const isLast = index === options.length - 1;
        return (
          <TouchableOpacity
            activeOpacity={0.72}
            key={key}
            onPress={() => onSelect(key)}
            style={[
              styles.quickDropdownOption,
              !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
            ]}
          >
            {detail ? (
              <View style={styles.quickDropdownOptionCopy}>
                <AppText style={[styles.quickDropdownOptionText, { color: theme.foreground }]}>
                  {label}
                </AppText>
                <AppText numberOfLines={1} style={[styles.quickDropdownOptionDetail, { color: theme.mutedForeground }]}>
                  {detail}
                </AppText>
              </View>
            ) : (
              <AppText style={[styles.quickDropdownOptionText, { color: theme.foreground }]}>
                {label}
              </AppText>
            )}
            {selectedKey === key ? <Check color={theme.primary} size={17} strokeWidth={2.3} /> : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function LoanQuickFilterPanel({
  horizontalPadding,
  activeQuickStatus,
  statusCounts,
  onSelectQuickStatus,
  quickFilterMenu,
  onToggleFilterMenu,
  selectedStatusGroup,
  statusGroupOptions,
  onSelectStatusGroup,
  fundingFilter,
  onSelectFundingFilter,
  sortOption,
  onSelectSortOption,
}: LoanQuickFilterPanelProps) {
  const { theme } = useAppTheme();
  const { locale, t } = useI18n();
  const countLocale = locale === 'en' ? 'en-US' : 'vi-VN';

  const statusChips: readonly { key: QuickLoanStatusKey; label: string }[] = [
    { key: 'ALL', label: locale === 'en' ? 'All' : 'Tất cả' },
    { key: 'PROCESSING', label: locale === 'en' ? 'Active' : 'Đang xử lý' },
    { key: 'COMPLETED', label: locale === 'en' ? 'Completed' : 'Hoàn tất' },
    { key: 'STOPPED', label: locale === 'en' ? 'Stopped' : 'Đã dừng' },
  ];

  const selectedStatusLabel =
    selectedStatusGroup === 'ALL'
      ? locale === 'en'
        ? 'Status'
        : 'Trạng thái'
      : statusGroupOptions.find((opt) => opt.key === selectedStatusGroup)?.label ??
        (locale === 'en' ? 'Status' : 'Trạng thái');

  const fundingLabel =
    fundingFilter === 'INVESTED'
      ? t('ui.loan.filterInvested')
      : fundingFilter === 'NOT_INVESTED'
        ? t('ui.loan.filterNotInvested')
        : locale === 'en'
          ? 'Funding'
          : 'Nguồn vốn';

  const shortSortLabels: Record<LoanSortOption, string> = {
    NEWEST: locale === 'en' ? 'Newest' : 'Mới nhất',
    AMOUNT_DESC: locale === 'en' ? 'Highest' : 'Tiền cao',
    AMOUNT_ASC: locale === 'en' ? 'Lowest' : 'Tiền thấp',
    RATE_DESC: locale === 'en' ? 'Top rate' : 'Lãi suất',
  };

  let dropdownConfig: {
    options: FilterOptionEntry[];
    selectedKey: string;
    onSelect: (key: string) => void;
  } | null = null;

  if (quickFilterMenu === 'status') {
    dropdownConfig = {
      selectedKey: selectedStatusGroup,
      onSelect: onSelectStatusGroup,
      options: [
        { key: 'ALL', label: locale === 'en' ? 'All statuses' : 'Tất cả trạng thái' },
        ...statusGroupOptions.map((opt) => ({
          key: opt.key,
          label: opt.label,
          detail: locale === 'en' ? `${opt.count} loans` : `${opt.count} khoản vay`,
        })),
      ],
    };
  } else if (quickFilterMenu === 'funding') {
    dropdownConfig = {
      selectedKey: fundingFilter,
      onSelect: (key) => onSelectFundingFilter(key as FundingFilterKey),
      options: [
        { key: 'ALL', label: locale === 'en' ? 'All funding' : 'Tất cả nguồn vốn' },
        { key: 'INVESTED', label: t('ui.loan.filterInvested') },
        { key: 'NOT_INVESTED', label: t('ui.loan.filterNotInvested') },
      ],
    };
  } else if (quickFilterMenu === 'sort') {
    dropdownConfig = {
      selectedKey: sortOption,
      onSelect: (key) => onSelectSortOption(key as LoanSortOption),
      options: [
        {
          key: 'NEWEST',
          label: t('ui.loan.sortNewest'),
          detail: locale === 'en' ? 'Most recently submitted loans' : 'Hồ sơ vừa tạo gần đây nhất',
        },
        {
          key: 'AMOUNT_DESC',
          label: t('ui.loan.sortAmountDesc'),
          detail: locale === 'en' ? 'Loan principal high to low' : 'Số tiền vay từ cao đến thấp',
        },
        {
          key: 'AMOUNT_ASC',
          label: t('ui.loan.sortAmountAsc'),
          detail: locale === 'en' ? 'Loan principal low to high' : 'Số tiền vay từ thấp đến cao',
        },
        {
          key: 'RATE_DESC',
          label: t('ui.loan.sortRateDesc'),
          detail: locale === 'en' ? 'Monthly interest rate high to low' : 'Lãi suất hàng tháng từ cao đến thấp',
        },
      ],
    };
  }

  return (
    <View style={[styles.quickFilterPanel, { backgroundColor: theme.background, paddingHorizontal: horizontalPadding }]}>
      <View style={styles.quickStatusRow}>
        {statusChips.map(({ key, label }) => {
          const isActive = activeQuickStatus === key;
          const textColor = isActive ? '#FFFFFF' : theme.mutedForeground;
          return (
            <TouchableOpacity
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              activeOpacity={0.78}
              key={key}
              onPress={() => onSelectQuickStatus(key)}
              style={[
                styles.quickStatusChip,
                { backgroundColor: isActive ? theme.primary : theme.surfaceSecondary },
              ]}
            >
              <AppText
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                numberOfLines={1}
                style={[styles.quickStatusLabel, { color: textColor }]}
              >
                {label}
              </AppText>
              <AppText style={[styles.quickStatusCount, { color: textColor }]}>
                {statusCounts[key].toLocaleString(countLocale)}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.quickFilterRow}>
        <QuickFilterButton
          active={selectedStatusGroup !== 'ALL'}
          expanded={quickFilterMenu === 'status'}
          icon={Layers}
          label={selectedStatusLabel}
          onPress={() => onToggleFilterMenu('status')}
        />
        <QuickFilterButton
          active={fundingFilter !== 'ALL'}
          expanded={quickFilterMenu === 'funding'}
          icon={ArrowLeftRight}
          label={fundingLabel}
          onPress={() => onToggleFilterMenu('funding')}
        />
        <QuickFilterButton
          active={sortOption !== 'NEWEST'}
          expanded={quickFilterMenu === 'sort'}
          icon={ArrowUpDown}
          label={shortSortLabels[sortOption]}
          onPress={() => onToggleFilterMenu('sort')}
        />
      </View>

      {dropdownConfig ? (
        <QuickFilterDropdown
          onSelect={dropdownConfig.onSelect}
          options={dropdownConfig.options}
          selectedKey={dropdownConfig.selectedKey}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  quickFilterPanel: {
    paddingTop: 4,
    paddingBottom: 0,
  },
  quickStatusRow: {
    flexDirection: 'row',
    gap: 6,
  },
  quickStatusChip: {
    flex: 1,
    minWidth: 0,
    height: 43,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderRadius: 9,
  },
  quickStatusLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    width: '100%',
    flexShrink: 1,
    textAlign: 'center',
  },
  quickStatusCount: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  quickFilterRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
  },
  quickFilterButton: {
    flex: 1,
    minWidth: 0,
    height: 39,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderRadius: 9,
  },
  quickFilterButtonText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },
  quickDropdown: {
    marginTop: 7,
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  quickDropdownOption: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  quickDropdownOptionCopy: {
    flex: 1,
    gap: 2,
    marginRight: 8,
  },
  quickDropdownOptionText: {
    fontSize: 13,
    fontWeight: '500',
  },
  quickDropdownOptionDetail: {
    fontSize: 11,
  },
});
