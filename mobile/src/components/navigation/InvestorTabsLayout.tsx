import React, { useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Tabs } from 'expo-router';
import {
  Bell,
  BriefcaseBusiness,
  LayoutDashboard,
  TrendingUp,
  UserRound,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

function RegularTabButton({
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
  const { isDark, theme } = useAppTheme();
  const [pressAnim] = useState(() => new Animated.Value(0));

  const handlePressIn = () => {
    Animated.timing(pressAnim, { toValue: 1, duration: 100, useNativeDriver: true }).start();
  };
  const handlePressOut = () => {
    Animated.timing(pressAnim, { toValue: 0, duration: 140, useNativeDriver: true }).start();
  };

  const pressScale = pressAnim.interpolate({ inputRange: [0, 1], outputRange: [1.0, 0.94] });
  const iconColor = isFocused ? theme.primary : theme.mutedForeground;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.tabPressable}
      android_ripple={null}
    >
      <View style={styles.tabInner}>
        <Animated.View
          style={[
            styles.childrenWrap,
            { transform: [{ scale: pressScale }] },
          ]}
        >
          <View style={styles.iconWrap}>
            {isFocused ? (
              <View
                style={[
                  styles.activeCircle,
                  {
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#F3F4F6',
                  },
                ]}
              />
            ) : null}
            {icon({ color: iconColor, size: 20 })}
          </View>
          <AppText
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            numberOfLines={1}
            style={[
              styles.tabLabel,
              { color: isFocused ? theme.primary : theme.mutedForeground },
              isFocused && { fontWeight: '700' },
            ]}
          >
            {label}
          </AppText>
        </Animated.View>
      </View>
    </Pressable>
  );
}

function InvestorTabBar({ state, descriptors, navigation, insets }: any) {
  const { isDark, theme } = useAppTheme();
  const bottomInset = insets?.bottom > 0 ? insets.bottom : (Platform.OS === 'android' ? 10 : 8);
  const tabContentHeight = 61;
  const totalHeight = tabContentHeight + bottomInset;

  const INVESTOR_TAB_NAMES = ['home', 'orders', 'marketplace', 'transactions', 'profile'] as const;
  const visibleRoutes = INVESTOR_TAB_NAMES
    .map((name) => state.routes.find((r: any) => r.name === name))
    .filter(Boolean);

  return (
    <View
      style={{
        backgroundColor: theme.surface,
        borderTopColor: isDark ? '#374151' : '#CBD5E1',
        borderTopWidth: 1,
        height: totalHeight,
        paddingBottom: bottomInset,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', height: tabContentHeight }}>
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
            <RegularTabButton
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
      <Tabs.Screen
        name="home"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color, size }) => <LayoutDashboard color={color} size={size} />,
        }}
      />

      <Tabs.Screen
        name="orders"
        options={{
          title: t('tabs.orders'),
          tabBarIcon: ({ color, size }) => <BriefcaseBusiness color={color} size={size} />,
        }}
      />

      <Tabs.Screen
        name="marketplace"
        options={{
          title: t('tabs.marketplace'),
          tabBarIcon: ({ color, size }) => <TrendingUp color={color} size={size} />,
        }}
      />

      <Tabs.Screen
        name="transactions"
        options={{
          title: t('tabs.notifications'),
          tabBarIcon: ({ color, size }) => <Bell color={color} size={size} />,
        }}
      />

      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, size }) => <UserRound color={color} size={size} />,
        }}
      />

      <Tabs.Screen name="credit-score" options={{ href: null }} />
      <Tabs.Screen name="loans" options={{ href: null }} />
      <Tabs.Screen name="portfolio" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabPressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
  },
  tabInner: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    width: '100%',
    flex: 1,
  },
  childrenWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    width: '100%',
  },
  iconWrap: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeCircle: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
    width: '100%',
  },
});
