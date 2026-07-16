import { Redirect } from 'expo-router';

export default function IndexScreen() {
  // AuthGate redirects authenticated users to Home; new users always start at Login.
  return <Redirect href="/login" />;
}
