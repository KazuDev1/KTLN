import React, { useRef, useEffect } from 'react';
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
  BriefcaseBusiness,
  Compass,
  Gauge,
  HandCoins,
  LayoutDashboard,
  ReceiptText,
  UserRound,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';

/**
 * RegularTabButton — Nút tab thông thường với hiệu ứng chạm nảy nhẹ và vòng halo active (chuẩn HDCap)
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
  const pressAnim = useRef(new Animated.Value(0)).current;
  const activeOpacity = useRef(new Animated.Value(isFocused ? 1 : 0)).current;
  const activeScaleAnim = useRef(new Animated.Value(isFocused ? 1.04 : 1.0)).current;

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
 * ElevatedCenterTabButton — Nút "Khoản vay" DUY NHẤT ở vị trí chính giữa:
 * - Vỏ nút tròn và chữ "Khoản vay" đứng yên hoàn toàn.
 * - Icon Banknote bên trong chuyển động hiệu ứng Lắc lư nhẹ (Gentle Wiggle) & Nhịp đập tim kép (Heartbeat Bounce).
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
  const pressAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const tiltAnim = useRef(new Animated.Value(0)).current;
  const heartbeatAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // 1. Hào quang mờ nhấp nháy nhẹ phía sau
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0, duration: 1100, useNativeDriver: true }),
        Animated.delay(600),
      ]),
    );

    // 2. Hiệu ứng Lắc lư tinh tế (Wiggle / Wave) + Nhịp đập tim đôi (Heartbeat)
    const wiggleAndHeartbeat = Animated.loop(
      Animated.sequence([
        // Lắc lư nghiêng nhẹ
        Animated.timing(tiltAnim, { toValue: -1, duration: 110, useNativeDriver: true }),
        Animated.timing(tiltAnim, { toValue: 1, duration: 130, useNativeDriver: true }),
        Animated.timing(tiltAnim, { toValue: -0.6, duration: 110, useNativeDriver: true }),
        Animated.timing(tiltAnim, { toValue: 0.6, duration: 110, useNativeDriver: true }),
        Animated.timing(tiltAnim, { toValue: 0, duration: 130, useNativeDriver: true }),
        // Nhịp nảy đôi (Heartbeat)
        Animated.timing(heartbeatAnim, { toValue: 1.18, duration: 150, useNativeDriver: true }),
        Animated.timing(heartbeatAnim, { toValue: 1.06, duration: 120, useNativeDriver: true }),
        Animated.timing(heartbeatAnim, { toValue: 1.20, duration: 150, useNativeDriver: true }),
        Animated.timing(heartbeatAnim, { toValue: 1.0, duration: 180, useNativeDriver: true }),
        Animated.delay(2200), // Nghỉ 2.2 giây giữa mỗi chu kỳ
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
      {/* Vị trí khung và chữ đứng yên hoàn toàn */}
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

          {/* Vỏ nút tròn đứng yên, chỉ scale nhẹ khi ngón tay chạm vào */}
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
              {/* CHỈ CÓ ICON BÊN TRONG CHUYỂN ĐỘNG LIÊN TỤC (Lắc lư nghiêng nhẹ + Nhịp tim đôi) */}
              <Animated.View
                style={{
                  transform: [
                    { rotate: tiltRotate },
                    { scale: heartbeatAnim },
                  ],
                }}
              >
                <HandCoins color="#FFFFFF" size={24} strokeWidth={2.3} />
              </Animated.View>
            </LinearGradient>
          </Animated.View>
        </View>

        {/* Chữ "Khoản vay" ĐỨNG YÊN HOÀN TOÀN */}
        <AppText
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
 * CustomCurvedTabBar — Toàn bộ thanh TabBar đáy với đường viền SVG mép trên uốn cong ôm trọn DUY NHẤT nút Khoản vay (Chuẩn HDCap)
 */
export const CustomCurvedTabBar: React.FC<any> = ({ state, descriptors, navigation, insets }) => {
  const theme = useTheme();
  const role = useAuthStore((state) => state.currentUser?.role);
  const isInvestor = role === 'investor';

  const width = Dimensions.get('window').width;
  const bottomInset = insets?.bottom > 0 ? insets.bottom : (Platform.OS === 'android' ? 10 : 8);
  const tabContentHeight = 54;
  const totalHeight = tabContentHeight + bottomInset;

  // Lọc chính xác 5 tabs cho User/Borrower và 7 tabs cho Investor
  const visibleRoutes = state.routes.filter((route: any) => {
    if (!isInvestor && (route.name === 'marketplace' || route.name === 'portfolio')) {
      return false;
    }
    const { options } = descriptors[route.key];
    if (options.href === null) return false;
    return true;
  });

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

          // DUY NHẤT nút Khoản vay (loans) là nút Hero nhô cao ở chính giữa vòm cong
          if (route.name === 'loans') {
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

          // Các tab thông thường (Trang chủ, Tín dụng, Giao dịch, Tài khoản)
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
};

export default function AppTabsLayout() {
  const { t } = useI18n();
  const role = useAuthStore((state) => state.currentUser?.role);
  const isInvestor = role === 'investor';

  return (
    <Tabs
      tabBar={(props) => <CustomCurvedTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        freezeOnBlur: true,
        lazy: true,
        tabBarHideOnKeyboard: true,
      }}>
      {/* 1. Trang chủ */}
      <Tabs.Screen
        name="home"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color, size }) => <LayoutDashboard color={color} size={size} />,
        }}
      />

      {/* Investor-only Tabs (Ẩn khi là borrower) */}
      <Tabs.Screen
        name="marketplace"
        options={{
          href: isInvestor ? '/marketplace' : null,
          title: 'Khám phá',
          tabBarIcon: ({ color, size }) => <Compass color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="portfolio"
        options={{
          href: isInvestor ? '/portfolio' : null,
          title: 'Danh mục',
          tabBarIcon: ({ color, size }) => <BriefcaseBusiness color={color} size={size} />,
        }}
      />

      {/* 2. Tín dụng (Tab bình thường) */}
      <Tabs.Screen
        name="credit-score"
        options={{
          title: 'Tín dụng',
          tabBarIcon: ({ color, size }) => <Gauge color={color} size={size} />,
        }}
      />

      {/* 3. Khoản vay (Nút Hero nhô cao DUY NHẤT ở chính giữa) */}
      <Tabs.Screen
        name="loans"
        options={{
          title: t('tabs.loans'),
          tabBarIcon: ({ color, size }) => <HandCoins color={color} size={size} />,
        }}
      />

      {/* 4. Giao dịch (Tab bình thường) */}
      <Tabs.Screen
        name="transactions"
        options={{
          title: t('tabs.transactions'),
          tabBarIcon: ({ color, size }) => <ReceiptText color={color} size={size} />,
        }}
      />

      {/* 5. Tài khoản (Tab bình thường) */}
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, size }) => <UserRound color={color} size={size} />,
        }}
      />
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
  },
  tabLabel: {
    fontSize: 10.5,
    fontWeight: '600',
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
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
    textAlign: 'center',
  },
  centerTabLabelActive: {
    fontWeight: '800',
  },
});
