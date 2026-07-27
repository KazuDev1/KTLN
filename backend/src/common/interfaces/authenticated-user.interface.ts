export interface AuthenticatedUser {
  email?: string;
  id: string;
  permissions: string[];
  phoneNumber?: string;
  role?: string;
  roles: string[];
  status?: string;
}
