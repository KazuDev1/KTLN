import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getAuth } from 'firebase-admin/auth';
import { FirebaseAuthService } from './firebase-auth.service';
import { AppException } from '@common/exceptions/app.exception';

jest.mock('firebase-admin/app', () => ({
  applicationDefault: jest.fn(() => ({ type: 'application-default' })),
  cert: jest.fn((value: unknown) => value),
  getApps: jest.fn(() => []),
  initializeApp: jest.fn(() => ({ name: 'firebase-test' })),
}));

jest.mock('firebase-admin/auth', () => ({
  getAuth: jest.fn(),
}));

describe('FirebaseAuthService', () => {
  const verifyIdToken = jest.fn();
  const config = {
    get: jest.fn(
      (key: string) =>
        ({
          'firebase.clientEmail': 'firebase-admin@example.test',
          'firebase.privateKey': 'private-key',
          'firebase.projectId': 'firebase-project',
          'firebase.serviceAccountPath': undefined,
        })[key],
    ),
  } as unknown as ConfigService;

  beforeEach(() => {
    jest.clearAllMocks();
    (getAuth as jest.Mock).mockReturnValue({ verifyIdToken });
  });

  it('accepts a valid, non-revoked phone token and extracts trusted claims', async () => {
    verifyIdToken.mockResolvedValue({
      auth_time: 1_700_000_000,
      firebase: { sign_in_provider: 'phone' },
      phone_number: '+84399614016',
      uid: 'firebase-user-1',
    });

    const service = new FirebaseAuthService(config);

    await expect(service.verifyFirebaseToken('id-token')).resolves.toEqual({
      authTime: 1_700_000_000,
      firebaseUid: 'firebase-user-1',
      phoneNumber: '+84399614016',
      provider: 'phone',
    });
    expect(verifyIdToken).toHaveBeenCalledWith('id-token', true);
  });

  it('rejects a token with no phone claim', async () => {
    verifyIdToken.mockResolvedValue({
      firebase: { sign_in_provider: 'phone' },
      uid: 'firebase-user-1',
    });
    const service = new FirebaseAuthService(config);

    await expect(
      service.verifyFirebaseToken('id-token'),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('rejects a token issued by a provider other than phone', async () => {
    verifyIdToken.mockResolvedValue({
      firebase: { sign_in_provider: 'google.com' },
      phone_number: '+84399614016',
      uid: 'firebase-user-1',
    });
    const service = new FirebaseAuthService(config);

    await expect(
      service.verifyFirebaseToken('id-token'),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('rejects invalid and revoked tokens', async () => {
    verifyIdToken.mockRejectedValue({ code: 'auth/id-token-revoked' });
    const service = new FirebaseAuthService(config);

    await expect(
      service.verifyFirebaseToken('revoked-token'),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('reports unavailable Firebase Admin credentials without exposing details', async () => {
    verifyIdToken.mockRejectedValue({ code: 'app/invalid-credential' });
    const service = new FirebaseAuthService(config);

    await expect(
      service.verifyFirebaseToken('id-token'),
    ).rejects.toBeInstanceOf(AppException);
  });
});
