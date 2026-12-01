import { Injectable } from '@nestjs/common';
import {
  SmartCaHttpClient,
  SmartCaHttpError,
} from '@integrations/smart-ca-http.client';
import { mapSmartCaProviderError } from '@integrations/smart-ca-response.mapper';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { SmartCaOAuthService } from './smart-ca-oauth.service';

type SmartCaEnvelope<T> = {
  code?: number;
  codeDesc?: string | null;
  message?: string | null;
  content?: T;
};

export interface SmartCaUserInfo {
  accType?: number;
  accTypeDesc?: string;
  uidPre?: string;
  uid?: string;
  username?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  status?: number;
  statusDesc?: string;
}

export async function fetchSmartCaUserInfo(
  http: SmartCaHttpClient,
  token: string,
): Promise<SmartCaUserInfo> {
  try {
    const response = await http.postJson<
      SmartCaEnvelope<SmartCaUserInfo> | SmartCaUserInfo
    >('/identityapi/userinfo/info', {}, token);
    return unwrapSmartCaResponse(response);
  } catch (error) {
    throw mapSmartCaProviderError(error);
  }
}

function unwrapSmartCaResponse<T>(response: SmartCaEnvelope<T> | T): T {
  if (!response || typeof response !== 'object') {
    throw new SmartCaHttpError('INVALID_RESPONSE');
  }
  const envelope = response as SmartCaEnvelope<T>;
  if ('code' in envelope) {
    if (envelope.code !== 0 || envelope.content === undefined) {
      throw new SmartCaHttpError(
        'HTTP',
        400,
        envelope.code,
        envelope.codeDesc ?? undefined,
      );
    }
    return envelope.content;
  }
  return response as T;
}

export interface SmartCaCredentialInfo {
  key?: { status?: string; alg?: string[]; len?: number };
  cert?: {
    status?: string;
    serialNumber?: string;
    subjectDN?: string;
    issuerDN?: string;
    certificates?: string[];
    validFrom?: string;
    validTo?: string;
  };
  authMode?: string;
  scal?: string;
  multisign?: number;
  status?: string;
  signType?: number;
  defaultServicePackId?: string;
  servicePacks?: Array<{ servicePackId?: string; status?: number }>;
}

@Injectable()
export class SmartCaAccountService {
  constructor(
    private readonly oauth: SmartCaOAuthService,
    private readonly http: SmartCaHttpClient,
  ) {}

  async getUserInfo(userId: string): Promise<SmartCaUserInfo> {
    const token = await this.oauth.getAccessToken(userId);
    return fetchSmartCaUserInfo(this.http, token);
  }

  async listCredentialIds(userId: string): Promise<string[]> {
    const token = await this.oauth.getAccessToken(userId);
    try {
      const response = await this.http.postJson<SmartCaEnvelope<string[]>>(
        '/csc/credentials/list',
        {},
        token,
      );
      const ids = this.unwrap(response);
      if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
        throw new SmartCaHttpError('INVALID_RESPONSE');
      }
      return [...new Set(ids.filter(Boolean))];
    } catch (error) {
      throw mapSmartCaProviderError(error);
    }
  }

  async getCredentialInfo(
    userId: string,
    credentialId: string,
  ): Promise<SmartCaCredentialInfo> {
    const token = await this.oauth.getAccessToken(userId);
    return this.getCredentialInfoWithToken(token, credentialId);
  }

  async getPublicCredentialInfo(userId: string, credentialId: string) {
    const info = await this.getCredentialInfo(userId, credentialId);
    return this.toPublicCredential(credentialId, info);
  }

  async listValidCredentials(userId: string) {
    const token = await this.oauth.getAccessToken(userId);
    let ids: string[];
    try {
      const response = await this.http.postJson<SmartCaEnvelope<string[]>>(
        '/csc/credentials/list',
        {},
        token,
      );
      ids = this.unwrap(response);
      if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
        throw new SmartCaHttpError('INVALID_RESPONSE');
      }
    } catch (error) {
      throw mapSmartCaProviderError(error);
    }
    const credentials = await Promise.all(
      ids.map(async (credentialId) => ({
        credentialId,
        info: await this.getCredentialInfoWithToken(token, credentialId),
      })),
    );
    return credentials
      .filter(({ info }) => this.isValidCredential(info))
      .map(({ credentialId, info }) =>
        this.toPublicCredential(credentialId, info),
      );
  }

  async selectCredential(userId: string, credentialId?: string) {
    const valid = await this.listValidCredentials(userId);
    if (credentialId) {
      const selected = valid.find((item) => item.credentialId === credentialId);
      if (!selected)
        throw new AppException(ErrorCode.SMART_CA_CREDENTIAL_INVALID);
      return selected;
    }
    if (valid.length !== 1) {
      throw new AppException(ErrorCode.SMART_CA_CREDENTIAL_SELECTION_REQUIRED);
    }
    return valid[0];
  }

  private async getCredentialInfoWithToken(
    token: string,
    credentialId: string,
  ): Promise<SmartCaCredentialInfo> {
    try {
      const response = await this.http.postJson<
        SmartCaEnvelope<SmartCaCredentialInfo> | SmartCaCredentialInfo
      >(
        '/csc/credentials/info',
        { authInfo: true, certInfo: true, certificates: 'chain', credentialId },
        token,
      );
      return this.unwrap(response);
    } catch (error) {
      throw mapSmartCaProviderError(error);
    }
  }

  private isValidCredential(info: SmartCaCredentialInfo): boolean {
    if (info.key?.status !== 'ENABLED' || info.cert?.status !== 'VALID') {
      return false;
    }
    const validTo = this.parseCertificateTime(info.cert.validTo);
    const servicePackValid =
      !info.servicePacks?.length ||
      info.servicePacks.some(
        (pack) =>
          pack.status === 0 &&
          (!info.defaultServicePackId ||
            pack.servicePackId === info.defaultServicePackId),
      );
    return (
      validTo !== null && validTo.getTime() > Date.now() && servicePackValid
    );
  }

  private toPublicCredential(
    credentialId: string,
    info: SmartCaCredentialInfo,
  ) {
    return {
      authMode: info.authMode ?? null,
      certificate: {
        issuer: info.cert?.issuerDN ?? null,
        serialNumber: info.cert?.serialNumber ?? null,
        status: info.cert?.status ?? null,
        subject: info.cert?.subjectDN ?? null,
        validFrom: info.cert?.validFrom ?? null,
        validTo: info.cert?.validTo ?? null,
      },
      credentialId,
      key: {
        algorithms: info.key?.alg ?? [],
        length: info.key?.len ?? null,
        status: info.key?.status ?? null,
      },
      scal: info.scal ?? null,
      status: info.status ?? null,
    };
  }

  private unwrap<T>(response: SmartCaEnvelope<T> | T): T {
    return unwrapSmartCaResponse(response);
  }

  private parseCertificateTime(value?: string): Date | null {
    if (!value) return null;
    const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(value);
    if (!match) return null;
    const [, year, month, day, hour, minute, second] = match;
    const parsed = new Date(
      `${year}-${month}-${day}T${hour}:${minute}:${second}Z`,
    );
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
}
