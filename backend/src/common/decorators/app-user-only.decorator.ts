import { SetMetadata } from '@nestjs/common';

export const APP_USER_ONLY_KEY = 'appUserOnly';

/** Marks an endpoint as accessible only to the borrower/investor app principal. */
export const AppUserOnly = () => SetMetadata(APP_USER_ONLY_KEY, true);
