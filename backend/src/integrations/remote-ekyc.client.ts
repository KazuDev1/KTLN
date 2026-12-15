import { Injectable } from '@nestjs/common';
import { createLogger } from '@common/logger';
import { ConfigService } from '@nestjs/config';
import { EkycProviderClient, ExtractedEkycData } from './integration.types';
import { ObjectStorageService } from './object-storage.service';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

interface PythonOcrPayload {
  result?: Record<string, unknown> & {
    data?: Record<string, unknown>;
    success?: boolean;
  };
}

interface PythonLivenessPayload {
  results?: {
    error?: string;
    face_matching?:
      boolean | { match_count?: number; matched?: boolean; total?: number };
    liveness?: boolean | { is_live?: boolean };
    success?: boolean;
  };
}

@Injectable()
export class RemoteEkycProviderClient implements EkycProviderClient {
  private readonly logger = createLogger(RemoteEkycProviderClient);

  constructor(
    _config: ConfigService,
    private readonly storage: ObjectStorageService,
  ) {}

  async extractFrontDocumentData(input: {
    frontDocumentReference: string;
    providerSessionId: string;
  }): Promise<Partial<ExtractedEkycData>> {
    const front = await this.storage.readPrivateObject(
      input.frontDocumentReference,
    );
    const frontResponse = await this.requestMultipart<PythonOcrPayload>(
      '/ekyc/frontID',
      'frontID',
      front,
    );
    const frontData = this.extractOcrData(frontResponse);

    const extracted: Partial<ExtractedEkycData> = {
      citizenId: this.optionalText(frontData, ['id_number', 'idNumber']),
      dateOfBirth: this.parseOptionalDate(
        this.optionalText(frontData, ['date_of_birth', 'dob']),
      ),
      fullName: this.optionalText(frontData, ['full_name', 'fullName']),
      gender: this.optionalText(frontData, ['gender']),
      nationality: this.optionalText(frontData, ['nationality']),
      permanentAddress: this.optionalText(frontData, [
        'place_of_residence',
        'address',
      ]),
    };
    return extracted;
  }

  async extractBackDocumentData(input: {
    backDocumentReference: string;
    providerSessionId: string;
  }): Promise<Partial<ExtractedEkycData>> {
    const back = await this.storage.readPrivateObject(
      input.backDocumentReference,
    );
    const backResponse = await this.requestMultipart<PythonOcrPayload>(
      '/ekyc/backID',
      'backID',
      back,
    );
    const backData = this.extractOcrData(backResponse);

    const extracted: Partial<ExtractedEkycData> = {
      expiryDate: this.documentExpiry(
        this.optionalText(backData, [
          'expiry_date',
          'date_of_expiry',
          'expiryDate',
        ]),
      ),
      issueDate: this.parseOptionalDate(
        this.optionalText(backData, ['issue_date', 'init_date']),
      ),
      issuePlace:
        this.optionalText(backData, [
          'issuing_authority',
          'issuer',
          'place_of_birth',
          'place',
        ]) || 'Cục Cảnh sát QLHC về TTXH',
    };
    return extracted;
  }

  async extractDocumentData(input: {
    backDocumentReference: string;
    frontDocumentReference: string;
    providerSessionId: string;
  }): Promise<ExtractedEkycData> {
    const [front, back] = await Promise.all([
      this.storage.readPrivateObject(input.frontDocumentReference),
      this.storage.readPrivateObject(input.backDocumentReference),
    ]);
    const [frontResponse, backResponse] = await Promise.all([
      this.requestMultipart<PythonOcrPayload>(
        '/ekyc/frontID',
        'frontID',
        front,
      ),
      this.requestMultipart<PythonOcrPayload>('/ekyc/backID', 'backID', back),
    ]);
    const frontData = this.extractOcrData(frontResponse);
    const backData = this.extractOcrData(backResponse);
    const extracted = {
      // Current Python eKYC returns a flat camelCase object for frontID and
      // { success, data } for backID.  Keep accepting the standard snake_case
      // shape too, so the adapter remains forward-compatible with a later
      // normalized Python response.
      citizenId: this.optionalText(frontData, ['id_number', 'idNumber']),
      dateOfBirth: this.parseOptionalDate(
        this.optionalText(frontData, ['date_of_birth', 'dob']),
      ),
      fullName: this.optionalText(frontData, ['full_name', 'fullName']),
      gender: this.optionalText(frontData, ['gender']),
      expiryDate: this.documentExpiry(
        this.optionalText(backData, [
          'expiry_date',
          'date_of_expiry',
          'expiryDate',
        ]),
      ),
      issueDate: this.parseOptionalDate(
        this.optionalText(backData, ['issue_date', 'init_date']),
      ),
      issuePlace:
        this.optionalText(backData, [
          'issuing_authority',
          'issuer',
          'place_of_birth',
          'place',
        ]) || 'Cục Cảnh sát QLHC về TTXH',
      nationality: this.optionalText(frontData, ['nationality']),
      permanentAddress: this.optionalText(frontData, [
        'place_of_residence',
        'address',
      ]),
    };
    return extracted;
  }

  async submitLiveness(input: {
    frontDocumentReference: string;
    providerSessionId: string;
    selfieReference: string;
    selfieReferences?: string[];
  }): Promise<{
    faceMatchScore: number;
    faceMatched: boolean;
    failureReason?: string;
    livenessPassed: boolean;
    passed: boolean;
  }> {
    const refs = input.selfieReferences?.length
      ? input.selfieReferences
      : [input.selfieReference];

    const [front, ...selfies] = await Promise.all([
      this.storage.readPrivateObject(input.frontDocumentReference),
      ...refs.map((ref) => this.storage.readPrivateObject(ref)),
    ]);
    const result = await this.requestLiveness(front, selfies);
    const matching = result.results?.face_matching;
    const liveness = result.results?.liveness;
    if (matching === undefined || liveness === undefined) {
      this.logger.error('Operational failure');
      this.rejected();
    }
    const matchingPassed =
      typeof matching === 'boolean' ? matching : matching.matched === true;
    const livenessPassed =
      typeof liveness === 'boolean' ? liveness : liveness.is_live === true;
    const total = typeof matching === 'boolean' ? 1 : (matching.total ?? 0);
    const matchCount =
      typeof matching === 'boolean'
        ? matching
          ? 1
          : 0
        : (matching.match_count ?? 0);
    const failureReason = !livenessPassed
      ? (result.results?.error ??
        'Không xác thực được tính sống động của khuôn mặt.')
      : !matchingPassed
        ? (result.results?.error ?? 'Khuôn mặt chưa khớp với ảnh trên CCCD.')
        : undefined;
    return {
      faceMatchScore:
        total > 0 ? (matchCount / total) * 100 : matchingPassed ? 100 : 0,
      faceMatched: matchingPassed,
      failureReason,
      livenessPassed,
      passed: matchingPassed && livenessPassed,
    };
  }

  private async requestMultipart<T>(
    path: string,
    field: string,
    file: { body: Uint8Array; contentType: string },
  ): Promise<T> {
    return this.request<T>(path, () => {
      const form = new FormData();
      form.append(
        field,
        new Blob([Buffer.from(file.body)], { type: file.contentType }),
        `${field}.jpg`,
      );
      return form;
    });
  }

  private async requestLiveness(
    front: { body: Uint8Array; contentType: string },
    selfies: Array<{ body: Uint8Array; contentType: string }>,
  ): Promise<PythonLivenessPayload> {
    return this.request<PythonLivenessPayload>('/ekyc/liveness', () => {
      const form = new FormData();
      form.append(
        'frontID',
        new Blob([Buffer.from(front.body)], { type: front.contentType }),
        'front.jpg',
      );
      selfies.forEach((s, idx) => {
        form.append(
          'portraitImages',
          new Blob([Buffer.from(s.body)], { type: s.contentType }),
          `selfie_${idx + 1}.jpg`,
        );
      });
      return form;
    });
  }

  private async request<T>(path: string, body: () => FormData): Promise<T> {
    const timeout = Number(process.env.EKYC_REQUEST_TIMEOUT_MS ?? 90_000);
    const url = `${this.required('EKYC_BASE_URL').replace(/\/$/, '')}${path}`;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const response = await fetch(url, {
          body: body(),
          headers: { 'X-EKYC-API-Key': this.required('EKYC_INTERNAL_API_KEY') },
          method: 'POST',
          signal: controller.signal,
        });
        if (response.ok) return (await response.json()) as T;
        this.logger.error(
          '[RemoteEkycProvider] API request failed with HTTP [redacted]',
        );
        if (response.status < 500) this.rejected();
      } catch (err) {
        if (err instanceof AppException) throw err;
        this.logger.error(
          '[RemoteEkycProvider] Network/fetch error (attempt [redacted]/2)',
        );
        if (attempt === 2) throw this.unavailable();
      } finally {
        clearTimeout(timer);
      }
    }
    throw this.unavailable();
  }

  private extractOcrData(payload: PythonOcrPayload): Record<string, unknown> {
    const result = payload.result;
    if (!result) this.rejected();
    if (result.success === false) this.rejected();

    if (this.isRecord(result.data)) return result.data;

    // Legacy/current frontID response: { result: { idNumber, fullName, ... } }
    // A success=true response without data is malformed and must not be treated
    // as a flat document result.
    if (result.success === true) this.rejected();
    return result;
  }

  private optionalText(
    data: Record<string, unknown>,
    keys: string[],
  ): string | null {
    for (const key of keys) {
      const value = data[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
  }

  private documentExpiry(value: string | null): Date | null {
    const text = value?.trim() ?? '';
    const iso = text.replace(/^(\d{2})[./-](\d{2})[./-](\d{4})$/, '$3-$2-$1');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const date = new Date(iso);
    return Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso
      ? date
      : null;
  }

  private parseOptionalDate(value: string | null): Date | null {
    if (!value) return null;
    const normalized = /^\d{2}\/\d{2}\/\d{4}$/.test(value)
      ? `${value.slice(6, 10)}-${value.slice(3, 5)}-${value.slice(0, 2)}`
      : value;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  private rejected(): never {
    throw new AppException(ErrorCode.EKYC_PROVIDER_REJECTED);
  }

  private unavailable(): AppException {
    return new AppException(ErrorCode.EKYC_PROVIDER_UNAVAILABLE);
  }

  private required(key: string): string {
    const value = process.env[key];
    if (!value) {
      throw new AppException(ErrorCode.EKYC_PROVIDER_UNAVAILABLE, {
        message: `Thiếu cấu hình ${key}`,
      });
    }
    return value;
  }
}
