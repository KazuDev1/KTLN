import { Tabs } from 'expo-router';
import { AccountTabBar } from './account-tab-bar';
import { FilledTabIcon } from './filled-tab-icon';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

export function InvestorTabsLayout() {
  const { t } = useI18n();
  const { theme } = useAppTheme();

  return (
    <Tabs
      tabBar={(props) => <AccountTabBar {...props} investor />}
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
        name="orders"
        options={{
          title: t('tabs.orders'),
          tabBarIcon: ({ color, size }) => <FilledTabIcon backgroundColor={theme.surface} color={color} name="wallet" size={size} />,
        }}
      />

      <Tabs.Screen
        name="marketplace"
        options={{
          title: t('tabs.marketplace'),
          tabBarIcon: ({ color, size }) => <FilledTabIcon backgroundColor={theme.surface} color={color} name="chart" size={size} />,
        }}
      />

      <Tabs.Screen
        name="contracts"
        options={{
          title: t('tabs.contracts'),
          tabBarIcon: ({ color, size }) => <FilledTabIcon backgroundColor={theme.surface} color={color} name="contracts" size={size} />,
        }}
      />

      <Tabs.Screen name="transactions" options={{ href: null }} />
      <Tabs.Screen name="profile" options={{ href: null }} />
      <Tabs.Screen name="credit-score" options={{ href: null }} />
      <Tabs.Screen name="loans" options={{ href: null }} />
      <Tabs.Screen name="portfolio" options={{ href: null }} />
    </Tabs>
  );
}
