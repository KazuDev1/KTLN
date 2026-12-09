import Constants from 'expo-constants';
import * as Updates from 'expo-updates';

export function requiresHttpsApi(): boolean {
  return Updates.channel === 'production' || Constants.expoConfig?.extra?.requireHttpsApi === true;
}

export function getApiBaseUrl(): string {
  const value = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (!value) throw new Error('API_BASE_URL_MISSING');

  const url = new URL(value);
  if (
    (url.protocol !== 'https:' && (url.protocol !== 'http:' || requiresHttpsApi())) ||
    url.username || url.password || url.search || url.hash
  ) {
    throw new Error('API_BASE_URL_INVALID');
  }
  return value.replace(/\/+$/, '');
}
