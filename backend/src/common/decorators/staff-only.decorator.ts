import { SetMetadata } from '@nestjs/common';

export const STAFF_ONLY_KEY = 'staffOnly';

/** Marks an endpoint as accessible only to a StaffUser-backed principal. */
export const StaffOnly = () => SetMetadata(STAFF_ONLY_KEY, true);
