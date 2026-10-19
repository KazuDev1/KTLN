import { Permission as P } from '@common/constants/permission.constant';

// Only actions that exist in staff controllers are exposed. Shared keys deliberately
// stay shared: changing one cell also changes every cell backed by the same key.
export const STAFF_PERMISSION_MATRIX = [
  {
    id: 'dashboard',
    group: 'Tổng quan',
    label: 'Tổng quan',
    actions: { VIEW: P.FINANCIAL_DATA_READ },
  },
  {
    id: 'borrowers',
    group: 'Khách hàng',
    label: 'Người vay',
    actions: { VIEW: P.USER_READ },
  },
  {
    id: 'investors',
    group: 'Khách hàng',
    label: 'Nhà đầu tư',
    actions: { VIEW: P.USER_READ },
  },
  {
    id: 'ekyc',
    group: 'Khách hàng',
    label: 'Hồ sơ eKYC',
    actions: { VIEW: P.USER_READ },
  },
  {
    id: 'loans',
    group: 'Tài chính',
    label: 'Khoản vay / thẩm định',
    actions: { VIEW: P.FINANCIAL_DATA_READ },
  },
  {
    id: 'contracts',
    group: 'Tài chính',
    label: 'Hợp đồng',
    actions: { VIEW: P.FINANCIAL_DATA_READ },
  },
  {
    id: 'investments',
    group: 'Tài chính',
    label: 'Đầu tư / chuyển nhượng / tất toán',
    actions: { VIEW: P.FINANCIAL_DATA_READ },
  },
  {
    id: 'payments',
    group: 'Tài chính',
    label: 'Giao dịch / tài khoản tiết kiệm',
    actions: { VIEW: P.FINANCIAL_DATA_READ },
  },
  {
    id: 'reports',
    group: 'Tài chính',
    label: 'Báo cáo & phân tích',
    actions: { VIEW: P.FINANCIAL_DATA_READ },
  },
  {
    id: 'fineract',
    group: 'Tài chính',
    label: 'Danh mục Fineract',
    actions: { VIEW: P.FINANCIAL_DATA_READ },
  },
  {
    id: 'blockchain',
    group: 'Tài chính',
    label: 'Tra cứu Blockchain',
    actions: { VIEW: P.FINANCIAL_DATA_READ },
  },
  {
    id: 'support',
    group: 'Vận hành',
    label: 'Hỗ trợ',
    actions: {
      VIEW: P.SUPPORT_MANAGE,
      CREATE: P.SUPPORT_MANAGE,
      UPDATE: P.SUPPORT_MANAGE,
    },
  },
  {
    id: 'notifications',
    group: 'Vận hành',
    label: 'Thông báo',
    actions: { VIEW: P.FINANCIAL_DATA_READ },
  },
  {
    id: 'documents',
    group: 'Hệ thống',
    label: 'Tài liệu',
    actions: {
      VIEW: P.SYSTEM_CONFIG_MANAGE,
      CREATE: P.SYSTEM_CONFIG_MANAGE,
      UPDATE: P.SYSTEM_CONFIG_MANAGE,
    },
  },
  {
    id: 'settings',
    group: 'Hệ thống',
    label: 'Cấu hình / lịch sử chính sách / lưu trữ',
    actions: { VIEW: P.SYSTEM_CONFIG_MANAGE, UPDATE: P.SYSTEM_CONFIG_MANAGE },
  },
  {
    id: 'monitoring',
    group: 'Hệ thống',
    label: 'Tác vụ / lệch đồng bộ / nhật ký',
    actions: { VIEW: P.SYSTEM_CONFIG_MANAGE },
  },
  {
    id: 'staff',
    group: 'Quản trị nhân viên',
    label: 'Tài khoản nhân viên',
    roles: ['ADMIN'],
    actions: {
      VIEW: P.USER_READ,
      CREATE: P.USER_CREATE,
      UPDATE: P.USER_UPDATE,
    },
  },
  {
    id: 'roles',
    group: 'Quản trị nhân viên',
    label: 'Vai trò & phân quyền',
    roles: ['ADMIN'],
    actions: { VIEW: P.USER_MANAGE, UPDATE: P.USER_MANAGE },
  },
];
