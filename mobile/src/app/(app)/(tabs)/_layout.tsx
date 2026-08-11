import { Tabs } from 'expo-router';
import { BriefcaseBusiness, Compass, Home, ListChecks, ShieldCheck, UserRound, Gauge } from 'lucide-react-native';

import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';

export default function AppTabsLayout() {
  const theme = useTheme();
  const { t } = useI18n();
  const role = useAuthStore((state) => state.currentUser?.role);
  const isInvestor = role === 'investor';
  const isBorrower = role === 'borrower';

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
          href: isBorrower ? '/credit-score' : null,
          title: t('tabs.creditScore' as any) || 'Điểm tín dụng',
          tabBarLabel: 'Tín dụng',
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
