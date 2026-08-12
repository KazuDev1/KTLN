/**
 * Thin HTTP helpers for Fineract REST API.
 *
 * Uses env vars: FINERACT_BASE_URL, FINERACT_USERNAME, FINERACT_PASSWORD, FINERACT_TENANT_ID
 * Never logs credentials.
 */

function required(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function baseUrl(): string {
  return required('FINERACT_BASE_URL').replace(/\/$/, '');
}

function tenantId(): string {
  return required('FINERACT_TENANT_ID');
}

function headers(): Record<string, string> {
  const credentials = Buffer.from(
    `${required('FINERACT_USERNAME')}:${required('FINERACT_PASSWORD')}`,
  ).toString('base64');
  return {
    Authorization: `Basic ${credentials}`,
    'Content-Type': 'application/json',
    'Fineract-Platform-TenantId': tenantId(),
  };
}

export async function fineractGet<T = unknown>(path: string): Promise<T> {
  const separator = path.includes('?') ? '&' : '?';
  const url = `${baseUrl()}${path}${separator}tenantIdentifier=${encodeURIComponent(tenantId())}`;
  const response = await fetch(url, { headers: headers() });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`GET ${path} failed (${response.status}): ${text}`);
  }
  return (await response.json()) as T;
}

export async function fineractPost<T = unknown>(
  path: string,
  body: Record<string, unknown>,
): Promise<T> {
  const separator = path.includes('?') ? '&' : '?';
  const url = `${baseUrl()}${path}${separator}tenantIdentifier=${encodeURIComponent(tenantId())}`;
  const response = await fetch(url, {
    body: JSON.stringify(body),
    headers: headers(),
    method: 'POST',
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`POST ${path} failed (${response.status}): ${text}`);
  }
  return (await response.json()) as T;
}

export async function fineractPut<T = unknown>(
  path: string,
  body: Record<string, unknown>,
): Promise<T> {
  const separator = path.includes('?') ? '&' : '?';
  const url = `${baseUrl()}${path}${separator}tenantIdentifier=${encodeURIComponent(tenantId())}`;
  const response = await fetch(url, {
    body: JSON.stringify(body),
    headers: headers(),
    method: 'PUT',
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`PUT ${path} failed (${response.status}): ${text}`);
  }
  return (await response.json()) as T;
}

/**
 * Verify Fineract connectivity by fetching /offices.
 * Returns the first office ID for reference.
 */
export async function verifyConnection(): Promise<number> {
  const offices = await fineractGet<Array<{ id: number; name: string }>>(
    '/offices',
  );
  if (!offices || offices.length === 0) {
    throw new Error('Fineract returned no offices. Is the server running?');
  }
  return offices[0].id;
}
