import { modernBankingColors } from '@/theme/tokens';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Animated,
  Dimensions,
  Platform,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Compass, BriefcaseBusiness, LayoutDashboard, Banknote, ListChecks, UserRound } from 'lucide-react-native';

export interface TabTheme {
  icon: any;
  activeColor: string;
  activeHalo: string;
}

export const TAB_PALETTES: Record<string, TabTheme> = {
  home: {
    icon: LayoutDashboard,
    activeColor: modernBankingColors.primary,
    activeHalo: modernBankingColors.primaryLight,
  },
  marketplace: {
    icon: Compass,
    activeColor: modernBankingColors.primary,
    activeHalo: modernBankingColors.primaryLight,
  },
  portfolio: {
    icon: BriefcaseBusiness,
    activeColor: modernBankingColors.primary,
    activeHalo: modernBankingColors.primaryLight,
  },
  loans: {
    icon: Banknote,
    activeColor: modernBankingColors.primary,
    activeHalo: modernBankingColors.primaryLight,
  },
  transactions: {
    icon: ListChecks,
    activeColor: modernBankingColors.primary,
    activeHalo: modernBankingColors.primaryLight,
  },
  profile: {
    icon: UserRound,
    activeColor: modernBankingColors.primary,
    activeHalo: modernBankingColors.primaryLight,
  },
};

export function RegularTabButton({
  route,
  isFocused,
  onPress,
  onLongPress,
  label,
}: {
  route: any;
  isFocused: boolean;
  onPress: () => void;
  onLongPress: () => void;
  label: string;
}) {
  const [pressAnim] = React.useState(() => new Animated.Value(0));
  const [activeOpacity] = React.useState(() => new Animated.Value(isFocused ? 1 : 0));
  const [activeScaleAnim] = React.useState(() => new Animated.Value(isFocused ? 1.04 : 1.0));

  const palette = TAB_PALETTES[route.name] || {
    icon: Compass,
    activeColor: modernBankingColors.primary,
    activeHalo: modernBankingColors.primaryLight,
  };

  const IconComponent = palette.icon;

  React.useEffect(() => {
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

  const iconColor = isFocused ? palette.activeColor : modernBankingColors.textSecondary;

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
              backgroundColor: palette.activeHalo,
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
          {IconComponent && <IconComponent color={iconColor} size={22} />}
          <Text
            style={[
              styles.tabLabel,
              isFocused && { color: palette.activeColor, fontWeight: '700' },
            ]}
          >
            {label}
          </Text>
        </Animated.View>
      </View>
    </Pressable>
  );
}

export function CenterHeroTabButton({
  onPress,
  onLongPress,
  isSelected,
  label = 'Sản phẩm',
}: {
  onPress: () => void;
  onLongPress: () => void;
  isSelected: boolean;
  label?: string;
}) {
  const [pressAnim] = React.useState(() => new Animated.Value(0));
  const [pulseAnim] = React.useState(() => new Animated.Value(0));
  const [floatAnim] = React.useState(() => new Animated.Value(0));
  const [spinAnim] = React.useState(() => new Animated.Value(0));
  const [heartAnim] = React.useState(() => new Animated.Value(0));

  React.useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0, duration: 1100, useNativeDriver: true }),
        Animated.delay(600),
      ]),
    );

    const float = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: 1, duration: 1200, useNativeDriver: true }),
        Animated.timing(floatAnim, { toValue: 0, duration: 1200, useNativeDriver: true }),
        Animated.delay(100),
      ]),
    );

    const spin = Animated.loop(
      Animated.sequence([
        Animated.timing(spinAnim, { toValue: 1, duration: 3000, useNativeDriver: true }),
        Animated.delay(2000),
        Animated.timing(spinAnim, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );

    const heart = Animated.loop(
      Animated.sequence([
        Animated.timing(heartAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.timing(heartAnim, { toValue: 0.5, duration: 120, useNativeDriver: true }),
        Animated.timing(heartAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.timing(heartAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
        Animated.delay(2400),
      ]),
    );

    pulse.start();
    float.start();
    spin.start();
    heart.start();

    return () => {
      pulse.stop();
      float.stop();
      spin.stop();
      heart.stop();
    };
  }, [pulseAnim, floatAnim, spinAnim, heartAnim]);

  const handlePressIn = () => {
    Animated.spring(pressAnim, { toValue: 1, friction: 6, tension: 200, useNativeDriver: true }).start();
  };
  const handlePressOut = () => {
    Animated.spring(pressAnim, { toValue: 0, friction: 5, tension: 150, useNativeDriver: true }).start();
  };

  const pressScale = pressAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] });
  const pulseScale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] });
  const pulseOpacity = pulseAnim.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.45, 0] });
  const floatY = floatAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });
  const spinRotate = spinAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const heartScale = heartAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.centerTabPressable}
      android_ripple={null}
    >
      <Animated.View
        style={[
          styles.centerTabContainer,
          { transform: [{ scale: pressScale }, { translateY: floatY }] },
        ]}
      >
        <View style={styles.centerIconWrapper}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.centerHaloPulse,
              { opacity: pulseOpacity, transform: [{ scale: pulseScale }] },
            ]}
          />

          <Animated.View
            style={[
              styles.centerIconCircle,
              isSelected && styles.centerIconCircleActive,
              { transform: [{ scale: heartScale }] },
            ]}
          >
            <View
              style={[
                styles.centerIconGradient,
                { backgroundColor: isSelected ? modernBankingColors.primary : modernBankingColors.textSecondary },
              ]}
            >
              <Animated.View style={{ transform: [{ rotate: spinRotate }] }}>
                <Compass color={modernBankingColors.white} size={24} />
              </Animated.View>
            </View>
          </Animated.View>
        </View>

        <Text style={[styles.centerTabLabel, isSelected && styles.centerTabLabelActive]}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

export const CustomCurvedTabBar: React.FC<any> = ({ state, descriptors, navigation, insets }) => {
  const width = Dimensions.get('window').width;
  const bottomInset = insets?.bottom > 0 ? insets.bottom : (Platform.OS === 'android' ? 10 : 8);
  const tabContentHeight = 54;
  const totalHeight = tabContentHeight + bottomInset;

  const cx = width / 2;
  const curveRadius = 36;
  const curveHeight = 26;
  const svgH = curveHeight + totalHeight;

  const centerIndex = Math.floor(state.routes.length / 2);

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
          <Path d={pathD} fill={modernBankingColors.white} />
          <Path d={borderD} fill="none" stroke={modernBankingColors.border} strokeWidth={1.2} />
        </Svg>
      </View>

      <View style={{ flexDirection: 'row', height: tabContentHeight, alignItems: 'center' }}>
        {state.routes.map((route: any, index: number) => {
          const { options } = descriptors[route.key];
          const isFocused = state.index === index;

          if (options.href === null) {
            return null;
          }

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

          if (index === centerIndex) {
            return (
              <CenterHeroTabButton
                isSelected={isFocused}
                key={route.key}
                label={label}
                onLongPress={onLongPress}
                onPress={onPress}
              />
            );
          }

          return (
            <RegularTabButton
              isFocused={isFocused}
              key={route.key}
              label={label}
              onLongPress={onLongPress}
              onPress={onPress}
              route={route}
            />
          );
        })}
      </View>
    </View>
  );
};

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
    color: modernBankingColors.textSecondary,
  },
  circularHalo: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
    alignSelf: 'center',
  },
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
    backgroundColor: modernBankingColors.primaryLight,
    zIndex: -1,
  },
  centerIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: modernBankingColors.primary,
    shadowColor: modernBankingColors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 7,
    elevation: 8,
    overflow: 'hidden',
  },
  centerIconCircleActive: {
    borderColor: modernBankingColors.primaryLight,
    shadowColor: modernBankingColors.primary,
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
    color: modernBankingColors.textSecondary,
    marginTop: 2,
  },
  centerTabLabelActive: {
    color: modernBankingColors.primary,
    fontWeight: '800',
  },
});
