import { Stack } from 'expo-router';

export default function AppLayout() {
  return <Stack screenOptions={{ animation: 'fade_from_bottom', animationDuration: 220, freezeOnBlur: true, gestureEnabled: true, headerShown: false }} />;
}
