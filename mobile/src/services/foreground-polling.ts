import { AppState, type AppStateStatus } from 'react-native';

export function startForegroundPolling(
  check: () => void,
  intervalMs: number,
  checkOnStart = false,
): () => void {
  let interval: ReturnType<typeof setInterval> | undefined;

  const stop = () => {
    clearInterval(interval);
    interval = undefined;
  };

  const sync = (state: AppStateStatus, checkNow: boolean) => {
    if (state !== 'active') {
      stop();
      return;
    }
    if (interval !== undefined) return;
    interval = setInterval(check, intervalMs);
    if (checkNow) check();
  };

  const subscription = AppState.addEventListener('change', (state) => sync(state, true));
  sync(AppState.currentState, checkOnStart);
  return () => {
    subscription.remove();
    stop();
  };
}
