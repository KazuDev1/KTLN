import { SetMetadata } from '@nestjs/common';

export const REQUIRE_APPROVED_EKYC_KEY = 'requireApprovedEkyc';

// Apply this to every financial command controller as those APIs are introduced.
export const RequireApprovedEkyc = () =>
  SetMetadata(REQUIRE_APPROVED_EKYC_KEY, true);
