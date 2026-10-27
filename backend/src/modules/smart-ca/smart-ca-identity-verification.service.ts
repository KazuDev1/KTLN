import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'crypto';
import type { Model } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { SmartCaHttpClient } from '@integrations/smart-ca-http.client';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { fetchSmartCaUserInfo } from './smart-ca-account.service';

export type SmartCaIdentityMismatchReason =
  | 'UNSUPPORTED_ACCOUNT_TYPE'
  | 'UNSUPPORTED_IDENTITY_TYPE'
  | 'SMART_CA_IDENTITY_INCOMPLETE'
  | 'EKYC_IDENTITY_INCOMPLETE'
  | 'CITIZEN_ID_MISMATCH'
  | 'FULL_NAME_MISMATCH';

export class SmartCaIdentityMismatchError extends AppException {
  constructor(readonly reason: SmartCaIdentityMismatchReason) {
    super(ErrorCode.SMART_CA_IDENTITY_NOT_MATCHED);
  }
}

@Injectable()
export class SmartCaIdentityVerificationService {
  constructor(
    @InjectModel(EkycProfile.name)
    private readonly ekycProfiles: Model<EkycProfile>,
    private readonly http: SmartCaHttpClient,
  ) {}

  async verify(userId: string, accessToken: string): Promise<void> {
    const identity = await fetchSmartCaUserInfo(this.http, accessToken);
    if (identity.accType !== 0) {
      throw new SmartCaIdentityMismatchError('UNSUPPORTED_ACCOUNT_TYPE');
    }
    if (identity.uidPre?.trim().toUpperCase() !== 'CCCD') {
      throw new SmartCaIdentityMismatchError('UNSUPPORTED_IDENTITY_TYPE');
    }

    const citizenId = identity.uid?.trim();
    const fullName = identity.fullName?.trim();
    if (!citizenId || !/^\d{12}$/.test(citizenId) || !fullName) {
      throw new SmartCaIdentityMismatchError('SMART_CA_IDENTITY_INCOMPLETE');
    }

    const profile = await this.ekycProfiles
      .findOne({ userId, status: 'APPROVED' })
      .select('+citizenIdHash')
      .exec();
    if (!profile?.citizenIdHash || !profile.fullName) {
      throw new SmartCaIdentityMismatchError('EKYC_IDENTITY_INCOMPLETE');
    }

    const citizenIdHash = createHash('sha256').update(citizenId).digest('hex');
    if (citizenIdHash !== profile.citizenIdHash) {
      throw new SmartCaIdentityMismatchError('CITIZEN_ID_MISMATCH');
    }
    if (this.normalizeName(fullName) !== this.normalizeName(profile.fullName)) {
      throw new SmartCaIdentityMismatchError('FULL_NAME_MISMATCH');
    }
  }

  private normalizeName(value: string): string {
    return value
      .normalize('NFC')
      .trim()
      .replace(/\s+/g, ' ')
      .toLocaleUpperCase('vi-VN');
  }
}
