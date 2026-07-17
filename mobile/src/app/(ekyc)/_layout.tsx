import { Stack } from 'expo-router';

export default function EkycLayout() {
  return <Stack screenOptions={{ animation: 'fade_from_bottom', animationDuration: 220, gestureEnabled: false, headerShown: false }} />;
}
