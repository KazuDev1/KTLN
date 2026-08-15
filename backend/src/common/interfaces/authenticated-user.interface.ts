export interface AuthenticatedUser {
  actorType: 'APP_USER' | 'STAFF';
  email?: string;
  id: string;
  permissions: string[];
  phoneNumber?: string;
  role?: string;
  roles: string[];
  status?: string;
}
