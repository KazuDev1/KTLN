export interface TokenPayload {
  actorType: 'APP_USER' | 'STAFF';
  email?: string;
  permissions?: string[];
  phoneNumber?: string;
  role?: string;
  roles: string[];
  status?: string;
  sub: string;
  tokenType:
    | 'access'
    | 'refresh'
    | 'p2p_access'
    | 'p2p_refresh'
    | 'staff_access'
    | 'staff_refresh';
}
