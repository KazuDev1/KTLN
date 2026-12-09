import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { secureTokenStorage } from '@/services/storage/secure-token-storage';

const capturedFiles = new Map<string, number>();

function removeCapture(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // The platform can remove cache files before this cleanup runs.
  }
}

export function trackTemporaryCapture(uri: string, revision: number) {
  const isCurrent = secureTokenStorage.getSessionRevision() === revision;
  if (Platform.OS !== 'web' && uri.startsWith(`${Paths.cache.uri.replace(/\/$/, '')}/`)) {
    if (isCurrent) capturedFiles.set(uri, revision);
    else removeCapture(uri);
  }
  return isCurrent;
}

export function clearPreviousSessionCaptures() {
  const currentRevision = secureTokenStorage.getSessionRevision();
  for (const [uri, revision] of capturedFiles) {
    if (revision === currentRevision) continue;
    removeCapture(uri);
    capturedFiles.delete(uri);
  }
}
