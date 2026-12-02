const listeners = new Set<() => void>();
let pending = 0;

export const getPendingOtaRequests = () => pending;

export const subscribeToOtaActivity = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Tracks in-flight authenticated requests so OTA prompts/reloads never interrupt them. */
export async function trackOtaOperation<T>(operation: () => Promise<T>): Promise<T> {
  pending += 1;
  listeners.forEach((listener) => listener());
  try {
    return await operation();
  } finally {
    pending = Math.max(0, pending - 1);
    listeners.forEach((listener) => listener());
  }
}
