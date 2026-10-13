import { config } from 'dotenv';
import { resolve } from 'node:path';

/** Scripts always load backend/.env; existing process variables take precedence. */
export const backendEnvPath = resolve(__dirname, '..', '..', '.env');
export function loadBackendEnvironment(): void {
  config({ path: backendEnvPath, quiet: true });
}
