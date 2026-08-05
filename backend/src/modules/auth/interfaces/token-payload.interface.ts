export interface TokenPayload {
  email?: string;
  permissions?: string[];
  phoneNumber?: string;
  role?: string;
  roles: string[];
  status?: string;
  sub: string;
  tokenType: 'access' | 'refresh' | 'p2p_access' | 'p2p_refresh';
}
