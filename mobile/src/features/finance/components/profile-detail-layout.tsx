import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GradientHeader } from '@/components/navigation/app-header';
import { useTheme } from '@/hooks/use-theme';

export function ProfileDetailLayout({ title, children }: { title: string; children: ReactNode }) {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <GradientHeader title={title} onBack={() => router.canGoBack() ? router.back() : router.replace('/profile')} />
      <ScrollView bounces={false} contentContainerStyle={{ alignItems: 'center', padding: 16, paddingBottom: insets.bottom + 20 }}>
        <View style={{ width: '100%', maxWidth: 440, paddingHorizontal: 16, backgroundColor: theme.surface, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border }}>
          {children}
        </View>
      </ScrollView>
    </View>
  );
}
