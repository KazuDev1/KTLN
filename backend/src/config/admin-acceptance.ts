export type AcceptanceMode = 'off' | 'read-only' | 'test-metadata';
export function acceptanceMongoOptions(
  mode: AcceptanceMode,
  environment: string,
) {
  return {
    autoIndex: mode === 'off' && environment !== 'production',
    ...(mode !== 'off' ? { autoCreate: false } : {}),
  };
}
export function acceptanceMode(
  env: Record<string, unknown> = process.env,
): AcceptanceMode {
  const mode = env.ADMIN_ACCEPTANCE_MODE ?? 'off';
  if (
    typeof mode !== 'string' ||
    !['off', 'read-only', 'test-metadata'].includes(mode)
  )
    throw new Error('Invalid ADMIN_ACCEPTANCE_MODE');
  if (mode !== 'off' && env.NODE_ENV === 'production')
    throw new Error('Admin acceptance mode is forbidden in production');
  if (
    mode === 'test-metadata' &&
    (typeof env.MONGODB_DB_NAME !== 'string' ||
      !/^kltn_admin_acceptance_test_[a-zA-Z0-9_]+$/.test(env.MONGODB_DB_NAME))
  )
    throw new Error(
      'test-metadata requires an isolated kltn_admin_acceptance_test_* database',
    );
  return mode as AcceptanceMode;
}
export function acceptanceRequestAllowed(
  mode: AcceptanceMode,
  method: string,
  path: string,
): boolean {
  if (mode === 'off') return true;
  if (method === 'OPTIONS') return true;
  if (
    method === 'POST' &&
    /^\/api\/v1\/staff\/auth\/(login|refresh|logout)\/?$/.test(path)
  )
    return true;
  if (['GET', 'HEAD'].includes(method))
    return (
      /^\/api\/v1\/staff(?:\/|$)/.test(path) ||
      /^\/api\/v1\/health\/?$/.test(path)
    );
  if (mode !== 'test-metadata') return false;
  return (
    (method === 'POST' &&
      /^\/api\/v1\/staff\/workspace\/(support|documents|notifications\/[^/]+\/read)\/?$/.test(
        path,
      )) ||
    (method === 'PATCH' &&
      /^\/api\/v1\/staff\/workspace\/(support|documents)\/[^/]+\/?$/.test(path))
  );
}
