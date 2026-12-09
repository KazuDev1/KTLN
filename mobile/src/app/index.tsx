import { Redirect } from 'expo-router';

import { useAuthStore } from '@/features/auth/stores/auth.store';

export default function IndexScreen() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  return <Redirect href={isAuthenticated ? '/home' : '/welcome'} />;
}
