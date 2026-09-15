import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const ACCESS_TOKEN_KEY = 'p2p_access_token';
const REFRESH_TOKEN_KEY = 'p2p_refresh_token';
const USER_KEY = 'p2p_current_user';
const REMEMBER_ME_KEY = 'p2p_remember_me';
const EKYC_PROFILE_PREFIX = 'p2p_ekyc_profile_';

type SessionPayload = {
  accessToken: string;
  refreshToken: string;
  userJson: string;
};

const webMemoryStore = new Map<string, string>();
let runtimeSession: SessionPayload | null = null;
let runtimeSessionIsPersisted = false;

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
  async saveRuntimeSession(payload: SessionPayload) {
    runtimeSession = payload;
    runtimeSessionIsPersisted = false;
    await this.clearPersistedSession();
  },
  async persistSession(payload: SessionPayload) {
    runtimeSession = payload;
    runtimeSessionIsPersisted = true;
    await Promise.all([
      setItem(ACCESS_TOKEN_KEY, payload.accessToken),
      setItem(REFRESH_TOKEN_KEY, payload.refreshToken),
      setItem(USER_KEY, payload.userJson),
    ]);
    await setItem(REMEMBER_ME_KEY, 'true');
  },
  async getSession() {
    return runtimeSession;
  },
  async loadPersistedSession(): Promise<SessionPayload | null> {
    const rememberMe = await getItem(REMEMBER_ME_KEY);
    if (rememberMe !== 'true') {
      await this.clearPersistedSession();
      return null;
    }

    const [accessToken, refreshToken, userJson] = await Promise.all([
      getItem(ACCESS_TOKEN_KEY),
      getItem(REFRESH_TOKEN_KEY),
      getItem(USER_KEY),
    ]);

    if (!accessToken || !refreshToken || !userJson) {
      await this.clearPersistedSession();
      return null;
    }

    runtimeSession = { accessToken, refreshToken, userJson };
    runtimeSessionIsPersisted = true;
    return runtimeSession;
  },
  async updateSession(payload: SessionPayload) {
    runtimeSession = payload;
    if (!runtimeSessionIsPersisted) return;

    await Promise.all([
      setItem(ACCESS_TOKEN_KEY, payload.accessToken),
      setItem(REFRESH_TOKEN_KEY, payload.refreshToken),
      setItem(USER_KEY, payload.userJson),
    ]);
  },
  async getAccessToken() {
    return runtimeSession?.accessToken ?? null;
  },
  async getRefreshToken() {
    return runtimeSession?.refreshToken ?? null;
  },
  async getUserJson() {
    return runtimeSession?.userJson ?? null;
  },
  async updateTokens(accessToken: string, refreshToken: string) {
    if (runtimeSession) {
      runtimeSession = { ...runtimeSession, accessToken, refreshToken };
    }
    if (!runtimeSessionIsPersisted) return;

    await Promise.all([
      setItem(ACCESS_TOKEN_KEY, accessToken),
      setItem(REFRESH_TOKEN_KEY, refreshToken),
    ]);
  },
  async clearSession() {
    runtimeSession = null;
    runtimeSessionIsPersisted = false;
    await this.clearPersistedSession();
  },
  async clearPersistedSession() {
    await Promise.all([
      deleteItem(ACCESS_TOKEN_KEY),
      deleteItem(REFRESH_TOKEN_KEY),
      deleteItem(USER_KEY),
      deleteItem(REMEMBER_ME_KEY),
    ]);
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
