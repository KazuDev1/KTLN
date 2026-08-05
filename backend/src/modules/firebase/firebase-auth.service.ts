import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  App,
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  ServiceAccount,
} from 'firebase-admin/app';
import { Auth, DecodedIdToken, getAuth } from 'firebase-admin/auth';
import { readFileSync } from 'fs';
import { normalizeVietnamesePhoneNumber } from '@common/utils/phone-number.util';

export type FirebasePhoneIdentity = {
  authTime: number;
  firebaseUid: string;
  phoneNumber: string;
  provider: string;
};

@Injectable()
export class FirebaseAuthService {
  private app?: App;

  constructor(private readonly config: ConfigService) {}

  async verifyFirebaseToken(idToken: string): Promise<FirebasePhoneIdentity> {
    try {
      const decoded = await this.auth.verifyIdToken(idToken, true);
      return this.toPhoneIdentity(decoded);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }

      const code = getFirebaseErrorCode(error);
      if (code.startsWith('app/') || code === 'auth/internal-error') {
        throw new ServiceUnavailableException({
          error: 'FIREBASE_UNAVAILABLE',
          message: 'Firebase Authentication is unavailable',
        });
      }

      throw new UnauthorizedException({
        error: 'FIREBASE_TOKEN_INVALID',
        message: 'Firebase ID token is invalid or expired',
      });
    }
  }

  private get auth(): Auth {
    if (!this.app) {
      this.app = this.initializeApp();
    }

    return getAuth(this.app);
  }

  private initializeApp(): App {
    const projectId = this.config.get<string>('firebase.projectId');
    const clientEmail = this.config.get<string>('firebase.clientEmail');
    const privateKey = this.config.get<string>('firebase.privateKey');
    const serviceAccountPath = this.config.get<string>(
      'firebase.serviceAccountPath',
    );

    if (!projectId) {
      throw new ServiceUnavailableException({
        error: 'FIREBASE_UNAVAILABLE',
        message: 'Firebase Authentication is not configured',
      });
    }

    if (Boolean(clientEmail) !== Boolean(privateKey)) {
      throw new ServiceUnavailableException({
        error: 'FIREBASE_UNAVAILABLE',
        message: 'Firebase service account configuration is incomplete',
      });
    }

    return (
      getApps()[0] ??
      initializeApp({
        credential: this.resolveCredential({
          clientEmail,
          privateKey,
          projectId,
          serviceAccountPath,
        }),
        projectId,
      })
    );
  }

  private resolveCredential(input: {
    clientEmail?: string;
    privateKey?: string;
    projectId: string;
    serviceAccountPath?: string;
  }) {
    if (input.clientEmail && input.privateKey) {
      return cert({
        clientEmail: input.clientEmail,
        privateKey: input.privateKey.replace(/\\n/g, '\n'),
        projectId: input.projectId,
      });
    }

    if (input.serviceAccountPath) {
      try {
        const serviceAccount = JSON.parse(
          readFileSync(input.serviceAccountPath, 'utf8'),
        ) as ServiceAccount;
        return cert(serviceAccount);
      } catch {
        throw new ServiceUnavailableException({
          error: 'FIREBASE_UNAVAILABLE',
          message: 'Firebase service account file cannot be loaded',
        });
      }
    }

    return applicationDefault();
  }

  private toPhoneIdentity(decoded: DecodedIdToken): FirebasePhoneIdentity {
    if (!decoded.phone_number) {
      throw new UnauthorizedException({
        error: 'FIREBASE_PHONE_REQUIRED',
        message: 'Firebase token does not contain a verified phone number',
      });
    }

    if (!/^\+[1-9]\d{7,14}$/.test(decoded.phone_number)) {
      throw new UnauthorizedException({
        error: 'FIREBASE_PHONE_REQUIRED',
        message: 'Firebase token contains an invalid phone number',
      });
    }

    if (decoded.firebase.sign_in_provider !== 'phone') {
      throw new UnauthorizedException({
        error: 'FIREBASE_PHONE_REQUIRED',
        message: 'Firebase token was not issued by phone authentication',
      });
    }

    return {
      authTime: decoded.auth_time,
      firebaseUid: decoded.uid,
      phoneNumber: normalizeVietnamesePhoneNumber(decoded.phone_number),
      provider: decoded.firebase.sign_in_provider,
    };
  }
}

function getFirebaseErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : '';
}
