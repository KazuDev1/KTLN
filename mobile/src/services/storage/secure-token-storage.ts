import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const ACCESS_TOKEN_KEY = 'p2p_access_token';
const REFRESH_TOKEN_KEY = 'p2p_refresh_token';
const USER_KEY = 'p2p_current_user';
const EKYC_PROFILE_PREFIX = 'p2p_ekyc_profile_';

type SessionPayload = {
  accessToken: string;
  refreshToken: string;
  userJson: string;
};

const webMemoryStore = new Map<string, string>();

async function setItem(key: string, value: string) {
  if (Platform.OS === 'web') {
    webMemoryStore.set(key, value);
    return;
  }

  await SecureStore.setItemAsync(key, value);
}

async function getItem(key: string) {
  if (Platform.OS === 'web') {
    return webMemoryStore.get(key) ?? null;
  }

  return SecureStore.getItemAsync(key);
}

async function deleteItem(key: string) {
  if (Platform.OS === 'web') {
    webMemoryStore.delete(key);
    return;
  }

  await SecureStore.deleteItemAsync(key);
}

export const secureTokenStorage = {
  async saveSession(payload: SessionPayload) {
    await Promise.all([
      setItem(ACCESS_TOKEN_KEY, payload.accessToken),
      setItem(REFRESH_TOKEN_KEY, payload.refreshToken),
      setItem(USER_KEY, payload.userJson),
    ]);
  },
  async getAccessToken() {
    return getItem(ACCESS_TOKEN_KEY);
  },
  async getRefreshToken() {
    return getItem(REFRESH_TOKEN_KEY);
  },
  async getUserJson() {
    return getItem(USER_KEY);
  },
  async updateTokens(accessToken: string, refreshToken: string) {
    await Promise.all([
      setItem(ACCESS_TOKEN_KEY, accessToken),
      setItem(REFRESH_TOKEN_KEY, refreshToken),
    ]);
  },
  async clearSession() {
    await Promise.all([deleteItem(ACCESS_TOKEN_KEY), deleteItem(REFRESH_TOKEN_KEY), deleteItem(USER_KEY)]);
  },
  async saveEkycProfile(userId: string, profileJson: string) {
    await setItem(`${EKYC_PROFILE_PREFIX}${userId}`, profileJson);
  },
  async getEkycProfile(userId: string) {
    return getItem(`${EKYC_PROFILE_PREFIX}${userId}`);
  },
  async clearEkycProfile(userId: string) {
    await deleteItem(`${EKYC_PROFILE_PREFIX}${userId}`);
  },
};
