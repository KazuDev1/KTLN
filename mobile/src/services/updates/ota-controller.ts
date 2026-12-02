export type OtaStatus = 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'error';
export type OtaSnapshot = { status: OtaStatus; error: 'check' | 'download' | 'reload' | null };
export const OTA_CHECK_INTERVAL_MS = 15 * 60 * 1000;
export const OTA_SAFE_IDLE_MS = 1500;

const SAFE_OTA_TABS = new Set([
  'home',
  'loans',
  'marketplace',
  'portfolio',
  'orders',
  'transactions',
  'credit-score',
  'profile',
]);

interface OtaDependencies {
  supported: () => boolean;
  isActive: () => boolean;
  isSafe: () => boolean;
  check: () => Promise<{ isAvailable: boolean; reason?: string }>;
  fetch: () => Promise<{ isNew: boolean }>;
  reload: () => Promise<void>;
  now?: () => number;
}

/** Session-scoped OTA state machine. Checking never downloads; only accept() can fetch. */
export function createOtaController(deps: OtaDependencies) {
  let snapshot: OtaSnapshot = { status: 'idle', error: null };
  let lastCheck = -Infinity;
  let deferred = false;
  let downloaded = false;
  let reloading = false;
  const listeners = new Set<() => void>();

  const publish = (status: OtaStatus, error: OtaSnapshot['error'] = null) => {
    snapshot = { status, error };
    listeners.forEach((listener) => listener());
  };

  const canAct = () => !deferred && deps.supported() && deps.isSafe();

  const reloadWhenSafe = async () => {
    if (!downloaded || snapshot.status !== 'ready' || reloading || !canAct()) return;
    reloading = true;
    try {
      // No await between this live safety check and the native reload call.
      if (!canAct()) {
        reloading = false;
        return;
      }
      await deps.reload();
    } catch {
      reloading = false;
      publish('error', 'reload');
    }
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async check() {
      if (
        deferred ||
        !deps.supported() ||
        !deps.isActive() ||
        downloaded ||
        !(snapshot.status === 'idle' || (snapshot.status === 'error' && snapshot.error === 'check'))
      ) {
        return;
      }
      const now = (deps.now ?? Date.now)();
      if (now - lastCheck < OTA_CHECK_INTERVAL_MS) return;
      lastCheck = now;
      publish('checking');
      try {
        const result = await deps.check();
        publish(result.isAvailable ? 'available' : 'idle');
      } catch {
        publish('error', 'check');
      }
    },
    defer() {
      // A download already accepted cannot be cancelled by expo-updates.
      if (snapshot.status === 'downloading' || reloading) return;
      deferred = true;
      publish('idle');
    },
    async accept() {
      if (!canAct() || reloading) return;
      if (downloaded && snapshot.error === 'reload') {
        publish('ready');
        return;
      }
      if (snapshot.status !== 'available' && !(snapshot.status === 'error' && snapshot.error === 'download')) {
        return;
      }
      publish('downloading');
      try {
        const result = await deps.fetch();
        if (!result.isNew) {
          publish('error', 'download');
          return;
        }
        downloaded = true;
        publish('ready');
      } catch {
        publish('error', 'download');
      }
    },
    reloadWhenSafe,
  };
}

/** Fail closed: only allow OTA prompts on top-level main tabs inside `(app)/(tabs)`. */
export function isOtaSafeRoute(segments: readonly string[]): boolean {
  return (
    segments[0] === '(app)' &&
    segments[1] === '(tabs)' &&
    segments.length <= 3 &&
    (segments.length === 2 || SAFE_OTA_TABS.has(segments[2]))
  );
}

interface OtaNavigationState {
  index?: number;
  routes: readonly { name: string; state?: OtaNavigationState }[];
}

/** Verify the live React Navigation state is settled on one of the top-level tab screens. */
export function isOtaSafeNavigation(state: OtaNavigationState | undefined): boolean {
  if (!state?.routes.length) return false;
  const route = state.routes[state.index ?? 0];
  if (!route) return false;
  if (route.name === '__root' || route.name === '(app)' || route.name === '(tabs)') {
    return route.state ? isOtaSafeNavigation(route.state) : false;
  }
  if (!SAFE_OTA_TABS.has(route.name)) return false;
  return route.state ? isOtaSafeNavigation(route.state) : true;
}
