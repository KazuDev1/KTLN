/** Sequential polling with cancellation, bounded backoff and a terminal-state stop. */
export function startBoundedPoll<T>(options: {
  fetch: () => Promise<T>;
  running: (value: T) => boolean;
  onValue: (value: T) => void;
  onError: (error: unknown) => void;
  onTimeout: () => void;
  maxAttempts?: number;
  schedule?: (callback: () => void, delay: number) => () => void;
}) {
  let cancelled = false;
  let attempts = 0;
  let clear: (() => void) | undefined;
  const schedule = options.schedule ?? ((callback, delay) => {
    const timer = setTimeout(callback, delay);
    return () => clearTimeout(timer);
  });
  const poll = async () => {
    try {
      const value = await options.fetch();
      if (cancelled) return;
      options.onValue(value);
      if (!options.running(value)) return;
      if (++attempts >= (options.maxAttempts ?? 40)) { options.onTimeout(); return; }
      clear = schedule(() => { void poll(); }, Math.min(1500 * 1.2 ** attempts, 10000));
    } catch (error) { if (!cancelled) options.onError(error); }
  };
  clear = schedule(() => { void poll(); }, 1500);
  return () => { cancelled = true; clear?.(); };
}
