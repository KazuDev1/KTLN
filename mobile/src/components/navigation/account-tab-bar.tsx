import { Platform, StyleSheet, View } from 'react-native';
import type { Tabs } from 'expo-router';
import { RegularTabButton } from './regular-tab-button';
import { FilledTabIcon } from './filled-tab-icon';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';
import type { ComponentProps } from 'react';

type BarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

export function AccountTabBar({ state, descriptors, navigation, insets, investor = false }: BarProps & { investor?: boolean }) {
  const { theme } = useAppTheme();
  const { isShortHeight, tabBarMaxWidth } = useResponsive();
  const bottomInset = insets?.bottom > 0 ? insets.bottom : (Platform.OS === 'android' ? 12 : 10);
  const tabContentHeight = isShortHeight ? 62 : 68;
  const totalHeight = tabContentHeight + bottomInset;

  const tabNames = investor
    ? ['home', 'orders', 'marketplace', 'contracts']
    : ['home', 'credit-score', 'loans', 'contracts'];
  const visibleRoutes = tabNames
    .map((name) => state.routes.find(r => r.name === name))
    .filter(route => route !== undefined);

  return (
    <View
      style={{
        backgroundColor: theme.surface,
        borderTopColor: theme.border,
        borderTopWidth: StyleSheet.hairlineWidth,
        height: totalHeight,
        paddingBottom: bottomInset,
        paddingLeft: insets?.left ?? 0,
        paddingRight: insets?.right ?? 0,
      }}
    >
      <View
        style={{
          alignItems: 'center',
          alignSelf: 'center',
          flexDirection: 'row',
          height: tabContentHeight,
          maxWidth: tabBarMaxWidth,
          width: '100%',
        }}
      >
        {visibleRoutes.map((route) => {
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
            (({ color, size }: { color: string; size: number }) => <FilledTabIcon backgroundColor={theme.surface} color={color} name="home" size={size} />);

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
