import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { BriefcaseBusiness, Compass, Home, ListChecks, ShieldCheck, UserRound, Gauge } from 'lucide-react-native';

import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';

/**
 * ZaloTabButton — Press feedback kiểu Zalo cho Bottom Navigation:
 * - Không có hình vuông/chữ nhật xám phủ cell.
 * - Xuất hiện vòng halo bo tròn mềm mại (oval/pill) chính giữa Icon khi chạm.
 * - Icon scale nhẹ (1.0 -> 0.96 -> 1.0) khi pressIn/pressOut.
 * - Tốc độ animation: 100ms fade-in, 140ms fade-out.
 */
function ZaloTabButton({ ref, style, children, onPress, onLongPress, ...props }: any) {
  const theme = useTheme();
  const pressAnim = useRef(new Animated.Value(0)).current;
  const isSelected = props.accessibilityState?.selected === true;

  const activeScaleAnim = useRef(new Animated.Value(isSelected ? 1.04 : 1.0)).current;

  React.useEffect(() => {
    Animated.spring(activeScaleAnim, {
      toValue: isSelected ? 1.04 : 1.0,
      friction: 7,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [isSelected, activeScaleAnim]);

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

  const haloOpacity = pressAnim;
  const haloScale = pressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 1.0],
  });

  const pressScale = pressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1.0, 0.93],
  });

  const haloBgColor = `${theme.primary}18`;

  return (
    <Pressable
      {...props}
      android_ripple={null}
      onLongPress={onLongPress}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[style, styles.tabPressable]}
    >
      <View style={styles.tabContentWrap}>
        {/* Soft Circular / Oval Halo behind Icon only */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.circularHalo,
            {
              backgroundColor: haloBgColor,
              opacity: haloOpacity,
              transform: [{ scale: haloScale }],
            },
          ]}
        />

        {/* Tab Icon + Label with smooth press scale (1 -> 0.93) & active scale (1.04) */}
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
      <Tabs.Screen
        name="home"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color, size }) => <Home color={color} size={size} />,
        }}
      />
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
      <Tabs.Screen
        name="transactions"
        options={{
          title: t('tabs.transactions'),
          tabBarIcon: ({ color, size }) => <ListChecks color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="credit-score"
        options={{
          title: 'Tín dụng',
          tabBarIcon: ({ color, size }) => <Gauge color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="ekyc"
        options={{
          title: t('tabs.ekyc'),
          tabBarIcon: ({ color, size }) => <ShieldCheck color={color} size={size} />,
        }}
      />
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
    overflow: 'visible',
  },
  tabContentWrap: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    overflow: 'visible',
    position: 'relative',
    width: '100%',
  },
  circularHalo: {
    alignSelf: 'center',
    borderRadius: 999,
    height: 42,
    position: 'absolute',
    top: 1,
    width: 76,
  },
  childrenWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
});
