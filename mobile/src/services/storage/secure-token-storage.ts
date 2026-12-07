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
let sessionRevision = 0;
let pendingWrite: Promise<unknown> = Promise.resolve();

function writeInOrder(operation: () => Promise<unknown>) {
  const result = pendingWrite.then(operation);
  pendingWrite = result.catch(() => undefined);
  return result;
}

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
  getSessionRevision() {
    return sessionRevision;
  },
  async saveRuntimeSession(payload: SessionPayload) {
    sessionRevision++;
    runtimeSession = payload;
    runtimeSessionIsPersisted = false;
    await this.clearPersistedSession();
  },
  async persistSession(payload: SessionPayload) {
    sessionRevision++;
    runtimeSession = payload;
    runtimeSessionIsPersisted = true;
    await writeInOrder(async () => {
      await Promise.all([
        setItem(ACCESS_TOKEN_KEY, payload.accessToken),
        setItem(REFRESH_TOKEN_KEY, payload.refreshToken),
        setItem(USER_KEY, payload.userJson),
      ]);
      await setItem(REMEMBER_ME_KEY, 'true');
    });
  },
  async getSession() {
    return runtimeSession;
  },
  async loadPersistedSession(): Promise<SessionPayload | null> {
    const revision = sessionRevision;
    await pendingWrite;
    if (revision !== sessionRevision) return null;
    const rememberMe = await getItem(REMEMBER_ME_KEY);
    if (revision !== sessionRevision) return null;
    if (rememberMe !== 'true') {
      await this.clearPersistedSession();
      return null;
    }

    const [accessToken, refreshToken, userJson] = await Promise.all([
      getItem(ACCESS_TOKEN_KEY),
      getItem(REFRESH_TOKEN_KEY),
      getItem(USER_KEY),
    ]);

    if (revision !== sessionRevision) return null;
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

    await writeInOrder(() => Promise.all([
      setItem(ACCESS_TOKEN_KEY, payload.accessToken),
      setItem(REFRESH_TOKEN_KEY, payload.refreshToken),
      setItem(USER_KEY, payload.userJson),
    ]));
  },
  async getRefreshToken() {
    return runtimeSession?.refreshToken ?? null;
  },
  async updateUserJson(userJson: string, revision: number) {
    if (revision !== sessionRevision || !runtimeSession) return false;
    runtimeSession = { ...runtimeSession, userJson };
    if (runtimeSessionIsPersisted) {
      await writeInOrder(() => setItem(USER_KEY, userJson));
    }
    return revision === sessionRevision;
  },
  async updateTokens(accessToken: string, refreshToken: string, revision: number) {
    if (revision !== sessionRevision || !runtimeSession) return false;
    runtimeSession = { ...runtimeSession, accessToken, refreshToken };
    if (runtimeSessionIsPersisted) {
      await writeInOrder(() => Promise.all([
        setItem(ACCESS_TOKEN_KEY, accessToken),
        setItem(REFRESH_TOKEN_KEY, refreshToken),
      ]));
    }
    return revision === sessionRevision;
  },
  async clearSession() {
    sessionRevision++;
    runtimeSession = null;
    runtimeSessionIsPersisted = false;
    await this.clearPersistedSession();
  },
  async clearPersistedSession() {
    await writeInOrder(() => Promise.all([
      deleteItem(ACCESS_TOKEN_KEY),
      deleteItem(REFRESH_TOKEN_KEY),
      deleteItem(USER_KEY),
      deleteItem(REMEMBER_ME_KEY),
    ]));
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
