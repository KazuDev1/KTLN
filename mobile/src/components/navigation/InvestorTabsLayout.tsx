import React from 'react';
import {
  Platform,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Tabs } from 'expo-router';
import {
  LayoutDashboard,
  SlidersHorizontal,
  TrendingUp,
  UserRound,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';

/**
 * Danh sách đúng 4 tab của Nhà đầu tư theo thứ tự yêu cầu
 */
const INVESTOR_TAB_NAMES = ['home', 'orders', 'marketplace', 'profile'] as const;

/**
 * InvestorTabButton — Nút tab đơn giản, tinh gọn, nhãn đậm khi active
 */
function InvestorTabButton({
  isFocused,
  onPress,
  onLongPress,
  label,
  icon,
}: {
  isFocused: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  label: string;
  icon: (props: { color: string; size: number }) => React.ReactNode;
}) {
  const theme = useTheme();
  const color = isFocused ? theme.primary : theme.mutedForeground;

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={onPress}
      onLongPress={onLongPress}
      style={styles.tabPressable}
    >
      <View style={styles.tabInner}>
        {icon({ color, size: 22 })}
        <AppText
          numberOfLines={1}
          style={[
            styles.tabLabel,
            {
              color,
              fontWeight: isFocused ? '700' : '500',
            },
          ]}
        >
          {label}
        </AppText>
      </View>
    </TouchableOpacity>
  );
}

/**
 * InvestorTabBar — Thanh TabBar phẳng, đơn giản, chỉ hiển thị đúng 4 tab của Nhà đầu tư
 */
function InvestorTabBar({ state, descriptors, navigation, insets }: any) {
  const theme = useTheme();
  const bottomInset = insets?.bottom > 0 ? insets.bottom : (Platform.OS === 'android' ? 10 : 8);
  const tabContentHeight = 54;
  const totalHeight = tabContentHeight + bottomInset;

  // Lọc chính xác và duy nhất 4 tab của Nhà đầu tư theo đúng thứ tự
  const visibleRoutes = INVESTOR_TAB_NAMES
    .map((name) => state.routes.find((r: any) => r.name === name))
    .filter(Boolean);

  return (
    <View
      style={[
        styles.tabBarContainer,
        {
          height: totalHeight,
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
        },
      ]}
    >
      <View style={{ flexDirection: 'row', height: tabContentHeight, alignItems: 'center' }}>
        {visibleRoutes.map((route: any) => {
          const { options } = descriptors[route.key];
          const isFocused = state.routes[state.index]?.key === route.key;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          const onLongPress = () => {
            navigation.emit({ type: 'tabLongPress', target: route.key });
          };

          const label =
            options.tabBarLabel !== undefined
              ? (options.tabBarLabel as string)
              : options.title !== undefined
                ? options.title
                : route.name;

          const icon =
            options.tabBarIcon ||
            (({ color, size }: any) => <LayoutDashboard color={color} size={size} />);

          return (
            <InvestorTabButton
              key={route.key}
              icon={icon}
              isFocused={isFocused}
              label={label}
              onLongPress={onLongPress}
              onPress={onPress}
            />
          );
        })}
      </View>
    </View>
  );
}

/**
 * InvestorTabsLayout — Layout độc quyền cho Nhà đầu tư gồm đúng 4 mục:
 * 1. Trang chủ (home)
 * 2. Đặt lệnh (orders)
 * 3. Đầu tư (marketplace)
 * 4. Tài khoản (profile)
 */
export function InvestorTabsLayout() {
  const { t } = useI18n();

  return (
    <Tabs
      tabBar={(props) => <InvestorTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        freezeOnBlur: true,
        lazy: true,
        tabBarHideOnKeyboard: true,
      }}
    >
      {/* 1. Trang chủ */}
      <Tabs.Screen
        name="home"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color, size }) => <LayoutDashboard color={color} size={size} />,
        }}
      />

      {/* 2. Đặt lệnh */}
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Đặt lệnh',
          tabBarIcon: ({ color, size }) => <SlidersHorizontal color={color} size={size} />,
        }}
      />

      {/* 3. Đầu tư */}
      <Tabs.Screen
        name="marketplace"
        options={{
          title: 'Đầu tư',
          tabBarIcon: ({ color, size }) => <TrendingUp color={color} size={size} />,
        }}
      />

      {/* 4. Tài khoản */}
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, size }) => <UserRound color={color} size={size} />,
        }}
      />

      {/* Ẩn triệt để tất cả các tab thừa của Người đi vay */}
      <Tabs.Screen name="credit-score" options={{ href: null }} />
      <Tabs.Screen name="loans" options={{ href: null }} />
      <Tabs.Screen name="transactions" options={{ href: null }} />
      <Tabs.Screen name="portfolio" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBarContainer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 4,
  },
  tabPressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 54,
  },
  tabInner: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabLabel: {
    fontSize: 11,
    textAlign: 'center',
  },
});
