const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const NO_REPLAY_SEGMENT_PATTERN =
  /(^|\/)(invest|investments|repay|payoff|withdraw|deposit|disburse|settlement|smart-ca|sign|signing|confirm-application|transfer|exit)($|\/)/i;

export function isMutatingMethod(method?: string): boolean {
  if (!method) return false;
  return MUTATING_METHODS.has(method.toUpperCase());
}

export function isNoReplayPath(path: string): boolean {
  const normalized = path.split('?')[0];
  return NO_REPLAY_SEGMENT_PATTERN.test(normalized);
}

export function buildRequestKey(method: string | undefined, path: string, body?: unknown): string {
  const normalizedMethod = (method || 'GET').toUpperCase();
  const normalizedPath = path.trim();
  let serializedBody = '';

  if (typeof body === 'string') {
    serializedBody = body;
  } else if (body != null && typeof body === 'object') {
    const candidate = body as { getParts?: unknown; _parts?: unknown };
    if (typeof candidate.getParts === 'function' || Array.isArray(candidate._parts)) {
      serializedBody = '[form-data]';
    } else {
      try {
        serializedBody = JSON.stringify(body);
      } catch {
        serializedBody = '[unserializable]';
      }
    }
  }

  return `${normalizedMethod}:${normalizedPath}:${serializedBody}`;
}

export function createInFlightGuard() {
  const inFlightKeys = new Set<string>();

  return {
    isInFlight(key: string): boolean {
      return inFlightKeys.has(key);
    },
    async run<T>(key: string, task: () => Promise<T>): Promise<T> {
      if (inFlightKeys.has(key)) {
        throw new Error('DUPLICATE_REQUEST_IN_FLIGHT');
      }
      inFlightKeys.add(key);
      try {
        return await task();
      } finally {
        inFlightKeys.delete(key);
      }
    },
  };
}
