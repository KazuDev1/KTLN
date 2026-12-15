import {
Platform,
StyleSheet,
View,
} from 'react-native';
import { Tabs } from 'expo-router';
import { RegularTabButton } from './regular-tab-button';
import { FilledTabIcon } from './filled-tab-icon';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

function BorrowerTabBar({ state, descriptors, navigation, insets }: any) {
  const { theme } = useAppTheme();
  const { isShortHeight, tabBarMaxWidth } = useResponsive();
  const bottomInset = insets?.bottom > 0 ? insets.bottom : (Platform.OS === 'android' ? 10 : 8);
  const tabContentHeight = isShortHeight ? 58 : 70;
  const totalHeight = tabContentHeight + bottomInset;

  const BORROWER_TAB_NAMES = ['home', 'credit-score', 'loans', 'transactions', 'profile'] as const;
  const visibleRoutes = BORROWER_TAB_NAMES
    .map((name) => state.routes.find((r: any) => r.name === name))
    .filter(Boolean);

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
            (({ color, size }: any) => <FilledTabIcon backgroundColor={theme.surface} color={color} name="home" size={size} />);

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

export function BorrowerTabsLayout() {
  const { t } = useI18n();
  const { theme } = useAppTheme();

  return (
    <Tabs
      tabBar={(props) => <BorrowerTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        lazy: true,
        sceneStyle: { backgroundColor: theme.background },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color, size }) => <FilledTabIcon backgroundColor={theme.surface} color={color} name="home" size={size + 3} />,
        }}
      />

      <Tabs.Screen
        name="credit-score"
        options={{
          title: t('tabs.creditScore'),
          tabBarIcon: ({ color, size }) => <FilledTabIcon backgroundColor={theme.surface} color={color} name="credit" size={size} />,
        }}
      />

      <Tabs.Screen
        name="loans"
        options={{
          title: t('tabs.loans'),
          tabBarIcon: ({ color, size }) => <FilledTabIcon backgroundColor={theme.surface} color={color} name="loans" size={size} />,
        }}
      />

      <Tabs.Screen
        name="transactions"
        options={{
          title: t('tabs.notifications'),
          tabBarIcon: ({ color, size }) => <FilledTabIcon backgroundColor={theme.surface} color={color} name="notifications" size={size} />,
        }}
      />

      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, size }) => <FilledTabIcon backgroundColor={theme.surface} color={color} name="account" size={size} />,
        }}
      />

      <Tabs.Screen name="orders" options={{ href: null }} />
      <Tabs.Screen name="marketplace" options={{ href: null }} />
      <Tabs.Screen name="portfolio" options={{ href: null }} />
    </Tabs>
  );
}
