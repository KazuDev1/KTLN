import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

function loadModule(relative, imports, globals = {}) {
  const source = fs.readFileSync(new URL(relative, import.meta.url), 'utf8');
  const output = ts.transpileModule(source, {
    fileName: relative,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, require: (id) => {
    if (!(id in imports)) throw new Error(`Unexpected import: ${id}`);
    return imports[id];
  }, ...globals });
  return exports;
}

function resourceHarness() {
  let cursor = 0, timerId = 0;
  const slots = [], timers = new Map(), pending = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const react = {
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useState(initial) {
      const i = cursor++;
      slots[i] ??= { value: initial };
      return [slots[i].value, (value) => { slots[i].value = value; }];
    },
    useCallback(callback, deps) {
      const i = cursor++;
      if (!same(slots[i]?.deps, deps)) slots[i] = { value: callback, deps };
      return slots[i].value;
    },
    useEffect(effect, deps) {
      const i = cursor++;
      if (!same(slots[i]?.deps, deps)) pending.push(() => {
        slots[i]?.cleanup?.();
        slots[i] = { deps, cleanup: effect() };
      });
    },
  };
  const { useFinanceResource } = loadModule('../src/features/finance/api/finance.api.ts', {
    'expo-file-system': {},
    react,
    'react-native': {},
    '@/services/api/authenticated-request': {},
  }, {
    setTimeout(callback) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id) { timers.delete(id); },
  });
  return {
    render(load, options) { cursor = 0; return useFinanceResource(load, options); },
    effects() { while (pending.length) pending.shift()(); },
    tick() { const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach((fn) => fn()); },
    unmount() { slots.forEach((slot) => slot?.cleanup?.()); },
  };
}

test('native supporting document uploads send file bytes with the original name and MIME type', async () => {
  const fileBytes = new TextEncoder().encode('%PDF-1.4');
  class PickedFile {
    constructor(uri) { this.uri = uri; }
    get name() { return 'cached.pdf'; }
    get type() { return 'application/octet-stream'; }
    async bytes() { return fileBytes; }
  }
  class NativeFormData {
    parts = [];
    append(name, file) { this.parts.push([name, file]); }
    *entries() { yield* this.parts; }
  }
  const { convertFormDataAsync } = loadModule('../node_modules/expo/src/winter/fetch/convertFormData.ts', {
    '../../utils/blobUtils': {},
  }, { Blob, TextEncoder });
  const { financeApi } = loadModule('../src/features/finance/api/finance.api.ts', {
    'expo-file-system': { File: PickedFile },
    react: {},
    'react-native': { Platform: { OS: 'android' } },
    '@/services/api/authenticated-request': {
      async authenticatedRequest(path, init) {
        assert.equal(path, '/api/v1/borrower/loans/loan-test/supporting-documents');
        assert.equal(init.method, 'POST');
        const { body } = await convertFormDataAsync(init.body, 'test-boundary');
        const multipart = new TextDecoder().decode(body);
        assert.match(multipart, /name="file"; filename="Ch%E1%BB%A9ng%20t%E1%BB%AB\.pdf"/);
        assert.match(multipart, /content-type: application\/pdf/i);
        assert.match(multipart, /%PDF-1\.4/);
        return new Response(JSON.stringify({ data: { id: 'document-test' } }));
      },
    },
  }, { FormData: NativeFormData });
  const result = await financeApi.uploadSupportingDocument('loan-test', {
    uri: 'file:///cache/cached.pdf',
    name: 'Chứng từ.pdf',
    mimeType: 'application/pdf',
  });
  assert.equal(result.id, 'document-test');
});

test('latest manual refresh wins; an older cleanup cannot cancel it', async () => {
  const h = resourceHarness(), first = deferred(), second = deferred();
  const responses = [first, second];
  const load = () => responses.shift().promise;
  const resource = h.render(load);
  const cleanup = resource.reload();
  resource.reload();
  cleanup();
  second.resolve('latest'); await settle();
  first.resolve('stale'); await settle();
  assert.equal(h.render(load).data, 'latest');
  assert.equal(h.render(load).loading, false);
});

test('an older rejection cannot overwrite successful refreshed data', async () => {
  const h = resourceHarness(), first = deferred(), second = deferred();
  const responses = [first, second], load = () => responses.shift().promise;
  const resource = h.render(load);
  resource.reload(); resource.reload();
  second.resolve('latest'); await settle();
  first.reject(new Error('old failure')); await settle();
  const result = h.render(load);
  assert.equal(result.error, null);
  assert.equal(result.data, 'latest');
});

test('unmount invalidates manual refreshes as well as the initial request', async () => {
  const h = resourceHarness(), response = deferred(), load = () => response.promise;
  const resource = h.render(load); h.effects(); h.tick();
  resource.reload(); h.unmount();
  response.resolve('late'); await settle();
  assert.equal(h.render(load).data, null);
});

test('changing resource parameters invalidates pending results before the next dispatch', async () => {
  const h = resourceHarness(), old = deferred(), next = deferred();
  const oldLoad = () => old.promise, nextLoad = () => next.promise;
  h.render(oldLoad); h.effects(); h.tick();
  h.render(nextLoad); h.effects();
  old.resolve('old'); await settle();
  assert.equal(h.render(nextLoad).data, null);
  h.tick(); next.resolve('new'); await settle();
  assert.equal(h.render(nextLoad).data, 'new');
});

test('unmount before the initial timer prevents dispatch', () => {
  const h = resourceHarness(); let calls = 0;
  h.render(async () => { calls++; }); h.effects(); h.unmount(); h.tick();
  assert.equal(calls, 0);
});

test('focus-managed resources load once when mount and initial focus coincide', async () => {
  const h = resourceHarness();
  let calls = 0;
  const load = async () => ++calls;
  const resource = h.render(load, { autoLoad: false });
  h.effects();
  resource.reload();
  h.tick();
  await settle();
  assert.equal(calls, 1);
  assert.equal(h.render(load, { autoLoad: false }).data, 1);
});

test('foreground polling runs one check on resume and stops while backgrounded', () => {
  const timers = new Map();
  let listener, nextTimer = 0, checks = 0;
  const { startForegroundPolling } = loadModule('../src/services/foreground-polling.ts', {
    'react-native': { AppState: {
      currentState: 'active',
      addEventListener(_event, callback) {
        listener = callback;
        return { remove: () => { listener = undefined; } };
      },
    } },
  }, {
    setInterval(check) { timers.set(++nextTimer, check); return nextTimer; },
    clearInterval(id) { timers.delete(id); },
  });
  const stop = startForegroundPolling(() => { checks++; }, 5_000, true);
  assert.equal(timers.size, 1);
  assert.equal(checks, 1);
  listener('inactive');
  listener('background');
  assert.equal(timers.size, 0);
  assert.equal(checks, 1);
  listener('active');
  listener('active');
  assert.equal(timers.size, 1);
  assert.equal(checks, 2);
  for (const check of timers.values()) check();
  assert.equal(checks, 3);
  stop();
  assert.equal(timers.size, 0);
  assert.equal(listener, undefined);
});

test('font loading registers only the selected family or a single preview weight', async () => {
  const loads = [];
  const source = fs.readFileSync(new URL('../src/theme/fonts.ts', import.meta.url), 'utf8');
  const assets = [...source.matchAll(/require\('([^']+\.ttf)'\)/g)].map(([, path]) => [path, path]);
  const { loadFontFamily, loadFontPreview } = loadModule('../src/theme/fonts.ts', {
    ...Object.fromEntries(assets),
    'expo-font': { loadAsync: async (name) => { loads.push(name); } },
  });
  assert.equal(assets.length, 40);
  await loadFontFamily('lora');
  assert.deepEqual(loads, ['Lora_400Regular', 'Lora_500Medium', 'Lora_600SemiBold', 'Lora_700Bold']);
  await loadFontPreview('inter');
  assert.equal(loads.length, 5);
  assert.equal(loads.at(-1), 'Inter_500Medium');
});

test('same-user session replacement and logout advance the in-memory revision', () => {
  let state;
  const { useAuthStore } = loadModule('../src/features/auth/stores/auth.store.ts', {
    zustand: { create(initializer) {
      state = initializer((update) => { state = { ...state, ...(typeof update === 'function' ? update(state) : update) }; });
      return { getState: () => state };
    } },
  });
  const user = { id: 'customer' }, session = { user };
  state.setHydratedSession(session);
  const hydrated = state.sessionRevision;
  state.setAuthenticatedSession(session);
  assert.equal(state.sessionRevision, hydrated + 1);
  state.setCurrentUser({ ...user });
  assert.equal(state.sessionRevision, hydrated + 1);
  state.clearSession();
  assert.equal(useAuthStore.getState().sessionRevision, hydrated + 2);
  assert.equal(state.currentUser, null);
});

function authGateHarness() {
  const restored = deferred(), profile = deferred(), effects = [], writes = [];
  let auth = {
    currentUser: { id: 'customer' }, sessionRevision: 1, isHydrated: true, isAuthenticated: true,
    setHydratedSession: (value) => writes.push(['session', value]),
  };
  const ekyc = { isHydrated: true, profile: null,
    setHydratedProfile: (value) => writes.push(['profile', value]), clear: () => {},
  };
  const authStore = (select) => select(auth); authStore.getState = () => auth;
  const ekycStore = (select) => select(ekyc); ekycStore.getState = () => ekyc;
  const noop = () => {};
  const { AuthGate } = loadModule('../src/features/auth/components/auth-gate.tsx', {
    react: { useEffect: (effect) => effects.push(effect) },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'expo-splash-screen': { hideAsync: () => Promise.resolve() },
    'expo-router': { useRouter: () => ({ replace: noop }), useSegments: () => ['(app)', 'home'] },
    'react-native': { StyleSheet: { create: (styles) => styles }, View: 'View' },
    '@/components/ui/loading-indicator': {},
    '@/features/auth/services/auth.service': { authService: { restoreSession: () => restored.promise } },
    '@/features/auth/stores/auth.store': { useAuthStore: authStore },
    '@/features/ekyc/api/ekyc.api': { ekycService: { getEkycStatus: () => profile.promise } },
    '@/features/ekyc/components/ekyc-ui': {},
    '@/features/ekyc/stores/ekyc.store': { useEkycStore: ekycStore },
    '@/features/ekyc/utils/temporary-capture-files': { clearPreviousSessionCaptures: noop },
    '@/hooks/use-theme': { useTheme: () => ({}) },
    '@/i18n/i18n-provider': { useI18n: () => ({ t: (key) => key }) },
  });
  AuthGate({ children: 'screen' });
  const cleanups = effects.map((effect) => effect());
  return { replaceSession: () => { auth = { ...auth, sessionRevision: auth.sessionRevision + 1 }; }, restored, profile, writes, unmount: () => cleanups.forEach((cleanup) => cleanup?.()) };
}

test('late hydration cannot overwrite a replacement login session', async () => {
  const h = authGateHarness(); h.replaceSession();
  h.restored.resolve({ user: { id: 'old-customer' } }); await settle();
  assert.equal(h.writes.length, 0);
});

test('a late token refresh cannot update or retry against a replacement session', async () => {
  const refresh = deferred();
  const refreshStarted = deferred();
  let revision = 1;
  let cleared = false;
  let updated = false;
  const requests = [];
  const { authenticatedRequest } = loadModule('../src/services/api/authenticated-request.ts', {
    '@/features/auth/stores/auth.store': { useAuthStore: { getState: () => ({ clearSession: () => { cleared = true; } }) } },
    '@/services/api/api-base-url': { getApiBaseUrl: () => 'https://api.example.test' },
    '@/services/storage/secure-token-storage': { secureTokenStorage: {
      getSessionRevision: () => revision,
      getSession: async () => ({ accessToken: 'access', refreshToken: 'refresh' }),
      updateTokens: async (_access, _refresh, expectedRevision) => {
        if (revision !== expectedRevision) return false;
        updated = true;
        return true;
      },
      clearSession: async () => { cleared = true; },
    } },
    '@/services/updates/ota-activity': { trackOtaOperation: (operation) => operation() },
  }, {
    fetch: async (url) => {
      requests.push(url);
      if (url.endsWith('/refresh')) {
        refreshStarted.resolve();
        return refresh.promise;
      }
      return new Response(JSON.stringify({ error: { code: 'AUTH_TOKEN_INVALID' } }), { status: 401 });
    },
  });
  const rejected = assert.rejects(authenticatedRequest('/private'), /AUTH_SESSION_CHANGED/);
  await refreshStarted.promise;
  revision++;
  refresh.resolve(new Response(JSON.stringify({ accessToken: 'old-access', refreshToken: 'old-refresh' })));
  await rejected;
  assert.equal(updated, false);
  assert.equal(cleared, false);
  assert.equal(requests.length, 2);
});

test('eKYC response from the same user in an older session is ignored', async () => {
  const h = authGateHarness(); h.replaceSession();
  h.profile.resolve({ userId: 'customer' }); await settle();
  assert.equal(h.writes.length, 0);
});

test('unmount blocks both hydration and eKYC completion', async () => {
  const h = authGateHarness(); h.unmount();
  h.restored.resolve(null); h.profile.resolve({ userId: 'customer' }); await settle();
  assert.equal(h.writes.length, 0);
});
