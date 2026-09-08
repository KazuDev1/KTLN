import React, { useEffect, useState } from 'react';
import {
  Animated,
  Dimensions,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Tabs } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import {
  Bell,
  BriefcaseBusiness,
  LayoutDashboard,
  TrendingUp,
  UserRound,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';

/**
 * RegularTabButton — Nút tab nhà đầu tư với hiệu ứng chạm nảy nhẹ và vòng halo active
 */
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
  const theme = useTheme();
  const [pressAnim] = useState(() => new Animated.Value(0));
  const [activeOpacity] = useState(() => new Animated.Value(isFocused ? 1 : 0));
  const [activeScaleAnim] = useState(() => new Animated.Value(isFocused ? 1.04 : 1.0));

  useEffect(() => {
    Animated.parallel([
      Animated.timing(activeOpacity, {
        toValue: isFocused ? 1 : 0,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.spring(activeScaleAnim, {
        toValue: isFocused ? 1.04 : 1.0,
        friction: 7,
        tension: 120,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isFocused, activeOpacity, activeScaleAnim]);

  const handlePressIn = () => {
    Animated.timing(pressAnim, { toValue: 1, duration: 100, useNativeDriver: true }).start();
  };
  const handlePressOut = () => {
    Animated.timing(pressAnim, { toValue: 0, duration: 140, useNativeDriver: true }).start();
  };

  const pressScale = pressAnim.interpolate({ inputRange: [0, 1], outputRange: [1.0, 0.94] });
  const haloOpacity = pressAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 0.55] });
  const haloScale = pressAnim.interpolate({ inputRange: [0, 1], outputRange: [1.0, 1.18] });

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
          pointerEvents="none"
          style={[
            styles.circularHalo,
            {
              backgroundColor: `${theme.primary}25`,
              opacity: haloOpacity,
              transform: [{ scale: haloScale }],
            },
          ]}
        />
        <Animated.View
          style={[
            styles.childrenWrap,
            { transform: [{ scale: Animated.multiply(pressScale, activeScaleAnim) }] },
          ]}
        >
          {icon({ color: iconColor, size: 22 })}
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

/**
 * ElevatedCenterTabButton — Nút "Đầu tư" DUY NHẤT ở vị trí chính giữa cho nhà đầu tư:
 * - Vỏ nút tròn nhô cao và chữ "Đầu tư" đứng yên hoàn toàn.
 * - Icon TrendingUp bên trong chuyển động hiệu ứng Lắc lư nhẹ & Nhịp đập tim kép.
 */
function ElevatedCenterTabButton({
  onPress,
  onLongPress,
  isSelected,
  label,
}: {
  onPress: () => void;
  onLongPress?: () => void;
  isSelected: boolean;
  label: string;
}) {
  const theme = useTheme();
  const [pressAnim] = useState(() => new Animated.Value(0));
  const [pulseAnim] = useState(() => new Animated.Value(0));
  const [tiltAnim] = useState(() => new Animated.Value(0));
  const [heartbeatAnim] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0, duration: 1100, useNativeDriver: true }),
        Animated.delay(600),
      ]),
    );

    const wiggleAndHeartbeat = Animated.loop(
      Animated.sequence([
        Animated.timing(tiltAnim, { toValue: -1, duration: 110, useNativeDriver: true }),
        Animated.timing(tiltAnim, { toValue: 1, duration: 130, useNativeDriver: true }),
        Animated.timing(tiltAnim, { toValue: -0.6, duration: 110, useNativeDriver: true }),
        Animated.timing(tiltAnim, { toValue: 0.6, duration: 110, useNativeDriver: true }),
        Animated.timing(tiltAnim, { toValue: 0, duration: 130, useNativeDriver: true }),
        Animated.timing(heartbeatAnim, { toValue: 1.18, duration: 150, useNativeDriver: true }),
        Animated.timing(heartbeatAnim, { toValue: 1.06, duration: 120, useNativeDriver: true }),
        Animated.timing(heartbeatAnim, { toValue: 1.2, duration: 150, useNativeDriver: true }),
        Animated.timing(heartbeatAnim, { toValue: 1.0, duration: 180, useNativeDriver: true }),
        Animated.delay(2200),
      ]),
    );

    pulse.start();
    wiggleAndHeartbeat.start();

    return () => {
      pulse.stop();
      wiggleAndHeartbeat.stop();
    };
  }, [pulseAnim, tiltAnim, heartbeatAnim]);

  const handlePressIn = () => {
    Animated.spring(pressAnim, { toValue: 1, friction: 6, tension: 200, useNativeDriver: true }).start();
  };
  const handlePressOut = () => {
    Animated.spring(pressAnim, { toValue: 0, friction: 5, tension: 150, useNativeDriver: true }).start();
  };

  const pressScale = pressAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] });
  const pulseScale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] });
  const pulseOpacity = pulseAnim.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.4, 0] });
  const tiltRotate = tiltAnim.interpolate({ inputRange: [-1, 0, 1], outputRange: ['-14deg', '0deg', '14deg'] });

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.centerTabPressable}
      android_ripple={null}
    >
      <View style={styles.centerTabContainer}>
        <View style={styles.centerIconWrapper}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.centerHaloPulse,
              {
                backgroundColor: theme.primary,
                opacity: pulseOpacity,
                transform: [{ scale: pulseScale }],
              },
            ]}
          />

          <Animated.View
            style={[
              styles.centerIconCircle,
              {
                borderColor: isSelected ? theme.primaryLight || '#E0F2FE' : theme.surface,
                backgroundColor: theme.surface,
                shadowColor: theme.primary,
                transform: [{ scale: pressScale }],
              },
              isSelected && styles.centerIconCircleActive,
            ]}
          >
            <LinearGradient
              colors={
                isSelected
                  ? ['#9061F9', '#7C3AED', '#5B21B6']
                  : ['#8B5CF6', '#7C3AED', '#6D28D9']
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.centerIconGradient}
            >
              <Animated.View
                style={{
                  transform: [
                    { rotate: tiltRotate },
                    { scale: heartbeatAnim },
                  ],
                }}
              >
                <TrendingUp color="#FFFFFF" size={24} strokeWidth={2.4} />
              </Animated.View>
            </LinearGradient>
          </Animated.View>
        </View>

        <AppText
          numberOfLines={1}
          style={[
            styles.centerTabLabel,
            { color: isSelected ? theme.primary : theme.mutedForeground },
            isSelected && styles.centerTabLabelActive,
          ]}
        >
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

/**
 * InvestorCurvedTabBar — Toàn bộ thanh TabBar đáy cho nhà đầu tư với đường viền SVG uốn cong ôm trọn nút Đầu tư
 */
function InvestorCurvedTabBar({ state, descriptors, navigation, insets }: any) {
  const theme = useTheme();
  const width = Dimensions.get('window').width;
  const bottomInset = insets?.bottom > 0 ? insets.bottom : (Platform.OS === 'android' ? 10 : 8);
  const tabContentHeight = 54;
  const totalHeight = tabContentHeight + bottomInset;

  // Lọc chính xác và duy nhất 5 tab của Nhà đầu tư theo đúng thứ tự
  const INVESTOR_TAB_NAMES = ['home', 'orders', 'marketplace', 'transactions', 'profile'] as const;
  const visibleRoutes = INVESTOR_TAB_NAMES
    .map((name) => state.routes.find((r: any) => r.name === name))
    .filter(Boolean);

  const cx = width / 2;
  const curveRadius = 38;
  const curveHeight = 26;
  const svgH = curveHeight + totalHeight;

  const pathD = [
    `M 0 ${curveHeight}`,
    `L ${cx - curveRadius} ${curveHeight}`,
    `C ${cx - 26} ${curveHeight} ${cx - 26} 0 ${cx} 0`,
    `C ${cx + 26} 0 ${cx + 26} ${curveHeight} ${cx + curveRadius} ${curveHeight}`,
    `L ${width} ${curveHeight}`,
    `L ${width} ${svgH}`,
    `L 0 ${svgH}`,
    'Z',
  ].join(' ');

  const borderD = [
    `M 0 ${curveHeight}`,
    `L ${cx - curveRadius} ${curveHeight}`,
    `C ${cx - 26} ${curveHeight} ${cx - 26} 0 ${cx} 0`,
    `C ${cx + 26} 0 ${cx + 26} ${curveHeight} ${cx + curveRadius} ${curveHeight}`,
    `L ${width} ${curveHeight}`,
  ].join(' ');

  return (
    <View style={{ height: totalHeight, overflow: 'visible', backgroundColor: 'transparent' }}>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: -curveHeight,
          left: 0,
          width,
          height: svgH,
        }}
      >
        <Svg height={svgH} width={width}>
          <Path d={pathD} fill={theme.surface} />
          <Path d={borderD} fill="none" stroke={theme.border} strokeWidth={1.2} />
        </Svg>
      </View>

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

          if (route.name === 'marketplace') {
            return (
              <ElevatedCenterTabButton
                key={route.key}
                isSelected={isFocused}
                label={label}
                onLongPress={onLongPress}
                onPress={onPress}
              />
            );
          }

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

/**
 * InvestorTabsLayout — Layout 5 tab đồng bộ cho Nhà đầu tư:
 * 1. Trang chủ (home)
 * 2. Đặt lệnh (orders) - thay thế vị trí Tín dụng
 * 3. Đầu tư (marketplace) - Nút Hero nhô cao ở chính giữa
 * 4. Giao dịch (transactions)
 * 5. Tài khoản (profile)
 */
export function InvestorTabsLayout() {
  const { t } = useI18n();

  return (
    <Tabs
      tabBar={(props) => <InvestorCurvedTabBar {...props} />}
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

      {/* 2. Khoản đầu tư */}
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Khoản đầu tư',
          tabBarIcon: ({ color, size }) => <BriefcaseBusiness color={color} size={size} />,
        }}
      />

      {/* 3. Đầu tư (Nút Hero nhô cao ở chính giữa) */}
      <Tabs.Screen
        name="marketplace"
        options={{
          title: 'Đầu tư',
          tabBarIcon: ({ color, size }) => <TrendingUp color={color} size={size} />,
        }}
      />

      {/* 4. Thông báo */}
      <Tabs.Screen
        name="transactions"
        options={{
          title: 'Thông báo',
          tabBarIcon: ({ color, size }) => <Bell color={color} size={size} />,
        }}
      />

      {/* 5. Tài khoản */}
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, size }) => <UserRound color={color} size={size} />,
        }}
      />

      {/* Ẩn các màn hình dành riêng cho Người đi vay / route phụ */}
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
    height: 54,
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
    gap: 2,
    width: '100%',
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
    width: '100%',
  },
  circularHalo: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
    alignSelf: 'center',
  },

  /* Elevated Center Tab Button (HDCap CenterHero style) */
  centerTabPressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginTop: -30,
    zIndex: 20,
  },
  centerTabContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 70,
    overflow: 'visible',
  },
  centerIconWrapper: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  centerHaloPulse: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: 24,
    zIndex: -1,
  },
  centerIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 3,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 7,
    elevation: 8,
    overflow: 'hidden',
  },
  centerIconCircleActive: {
    borderColor: '#E0F2FE',
    shadowOpacity: 0.65,
  },
  centerIconGradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerTabLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    marginTop: 3,
    textAlign: 'center',
    minWidth: 70,
  },
  centerTabLabelActive: {
    fontWeight: '800',
  },
});
