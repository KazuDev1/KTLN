import { Injectable } from '@nestjs/common';
import { SystemSettingsService } from '@modules/system-settings/system-settings.service';
import {
  DEFAULT_PLATFORM_FEE_POLICY,
  PlatformFeePolicy,
  PlatformFeeSnapshot,
  quotePlatformFee,
} from './platform-fee-policy';

@Injectable()
export class PlatformFeePolicyService {
  constructor(private readonly settings: SystemSettingsService) {}

  async getPolicy(): Promise<PlatformFeePolicy> {
    const section = await this.settings.getSection('platform-fee-policy');
    const value = section.value as unknown as PlatformFeePolicy;
    return {
      policyVersion: Number(
        value?.policyVersion ?? DEFAULT_PLATFORM_FEE_POLICY.policyVersion,
      ),
      tiers: Array.isArray(value?.tiers)
        ? value.tiers
        : DEFAULT_PLATFORM_FEE_POLICY.tiers,
    };
  }

  async quote(principal: number): Promise<PlatformFeeSnapshot> {
    return quotePlatformFee(principal, await this.getPolicy());
  }
}
