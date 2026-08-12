import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { BriefcaseBusiness, Compass, Home, ListChecks, UserRound, Gauge, HandCoins } from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';

/**
 * ZaloTabButton — Press feedback kiểu Zalo cho Bottom Navigation:
 * - Không có hình vuông/chữ nhật xám phủ cell.
 * - Xuất hiện vòng halo bo tròn mềm mại (oval/pill) chính giữa Icon khi chạm.
 * - Icon scale nhẹ (1.0 -> 0.93) khi pressIn/pressOut.
 * - Tốc độ animation: 100ms fade-in, 140ms fade-out.
 */
function ZaloTabButton({ ref, style, children, onPress, onLongPress, ...props }: any) {
  const theme = useTheme();
  const pressAnim = useRef(new Animated.Value(0)).current;
  const isSelected = props.accessibilityState?.selected === true;

  const activeOpacityAnim = useRef(new Animated.Value(isSelected ? 1 : 0)).current;
  const activeScaleAnim = useRef(new Animated.Value(isSelected ? 1.04 : 1.0)).current;

  React.useEffect(() => {
    Animated.parallel([
      Animated.timing(activeOpacityAnim, {
        toValue: isSelected ? 1 : 0,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.spring(activeScaleAnim, {
        toValue: isSelected ? 1.04 : 1.0,
        friction: 7,
        tension: 120,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isSelected, activeOpacityAnim, activeScaleAnim]);

  const handlePressIn = (e: any) => {
    props.onPressIn?.(e);
    Animated.timing(pressAnim, {
      toValue: 1,
      duration: 100,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = (e: any) => {
    props.onPressOut?.(e);
    Animated.timing(pressAnim, {
      toValue: 0,
      duration: 140,
      useNativeDriver: true,
    }).start();
  };

  const haloOpacity = Animated.add(
    activeOpacityAnim,
    pressAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0, 0.6],
    }),
  ).interpolate({
    inputRange: [0, 1, 1.6],
    outputRange: [0, 1, 1],
  });

  const haloScale = pressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1.0, 1.08],
  });

  const pressScale = pressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1.0, 0.94],
  });

  const haloBgColor = `${theme.primary}38`;

  return (
    <Pressable
      {...props}
      android_ripple={null}
      onLongPress={onLongPress}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[
        style,
        styles.tabPressable,
        { paddingTop: 0, paddingBottom: 0, marginTop: 0, marginBottom: 0 },
      ]}
    >
      <View style={styles.tabContentWrap}>
        {/* Soft Dome / Bubble Halo behind Icon + Label - Flat Top y=0, Deep Curved Dome Bottom */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.circularHalo,
            {
              opacity: haloOpacity,
              transform: [{ scale: haloScale }],
            },
          ]}
        >
          <Svg height="100%" preserveAspectRatio="none" viewBox="0 0 100 60" width="100%">
            <Path
              d="M 0,0 L 100,0 L 100,20 C 100,52 75,60 50,60 C 25,60 0,52 0,20 Z"
              fill={haloBgColor}
            />
          </Svg>
        </Animated.View>

        {/* Tab Icon + Label with smooth press scale (1 -> 0.94) & active scale (1.04) */}
        <Animated.View
          style={[
            styles.childrenWrap,
            {
              transform: [{ scale: Animated.multiply(pressScale, activeScaleAnim) }],
            },
          ]}
        >
          {children}
        </Animated.View>
      </View>
    </Pressable>
  );
}

export default function AppTabsLayout() {
  const theme = useTheme();
  const { t } = useI18n();
  const role = useAuthStore((state) => state.currentUser?.role);
  const isInvestor = role === 'investor';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        freezeOnBlur: true,
        lazy: true,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.mutedForeground,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
        },
        tabBarButton: (props) => <ZaloTabButton {...props} />,
      }}>
      {/* 1. Trang chủ */}
      <Tabs.Screen
        name="home"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color, size }) => <Home color={color} size={size} />,
        }}
      />

      {/* Investor-only Tabs */}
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

      {/* 2. Khoản vay */}
      <Tabs.Screen
        name="loans"
        options={{
          title: t('tabs.loans'),
          tabBarIcon: ({ color, size }) => <HandCoins color={color} size={size} />,
        }}
      />

      {/* 3. Tín dụng */}
      <Tabs.Screen
        name="credit-score"
        options={{
          title: 'Tín dụng',
          tabBarIcon: ({ color, size }) => <Gauge color={color} size={size} />,
        }}
      />

      {/* 4. Giao dịch */}
      <Tabs.Screen
        name="transactions"
        options={{
          title: t('tabs.transactions'),
          tabBarIcon: ({ color, size }) => <ListChecks color={color} size={size} />,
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
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabPressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    paddingTop: 0,
    paddingBottom: 0,
    marginTop: 0,
    marginBottom: 0,
  },
  tabContentWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    width: '100%',
    height: '100%',
    paddingTop: 0,
    paddingBottom: 0,
    overflow: 'hidden',
  },
  circularHalo: {
    position: 'absolute',
    top: -10,
    bottom: 0,
    left: '2%',
    right: '2%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  childrenWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
});
