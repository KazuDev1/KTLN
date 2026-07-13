export const Permission = {
  USER_CREATE: 'USER_CREATE',
  USER_READ: 'USER_READ',
  USER_UPDATE: 'USER_UPDATE',
  USER_MANAGE: 'USER_MANAGE',
  SYSTEM_CONFIG_MANAGE: 'SYSTEM_CONFIG_MANAGE',
} as const;

export type Permission = (typeof Permission)[keyof typeof Permission];
