export type StaffRole = "ADMIN" | "EMPLOYEE";
export type StaffStatus = "ACTIVE" | "DISABLED";

export interface StaffUser {
  createdAt: string;
  email: string;
  fullName: string;
  id: string;
  lastLoginAt: string | null;
  role: StaffRole;
  status: StaffStatus;
  updatedAt: string;
}

export interface StaffListResponse {
  items: StaffUser[];
  limit: number;
  page: number;
  total: number;
  totalPages: number;
}

export interface CreateStaffUserInput {
  email: string;
  fullName: string;
  initialPassword: string;
  role: StaffRole;
}
