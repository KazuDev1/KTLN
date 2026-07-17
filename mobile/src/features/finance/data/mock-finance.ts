import { AppNotification, BankAccount, Investment, Loan, Repayment, Transaction, Wallet } from '@/features/finance/types/finance.types';

export const mockWallet: Wallet = {
  availableBalance: 24_750_000,
  pendingBalance: 2_500_000,
  totalDeposited: 65_000_000,
};

export const mockLoans: Loan[] = [
  {
    id: 'LN-2026-0184',
    borrowerName: 'Nguyễn Minh Anh',
    purpose: 'Mở rộng cửa hàng thực phẩm sạch',
    amount: 80_000_000,
    fundedAmount: 56_000_000,
    interestRate: 14.5,
    durationMonths: 18,
    riskLevel: 'Trung bình',
    riskScore: 742,
    verification: 'verified',
    monthlyPayment: 5_184_000,
  },
  {
    id: 'LN-2026-0191',
    borrowerName: 'Trần Quốc Bảo',
    purpose: 'Bổ sung vốn lưu động kinh doanh',
    amount: 120_000_000,
    fundedAmount: 102_000_000,
    interestRate: 12.8,
    durationMonths: 24,
    riskLevel: 'Thấp',
    riskScore: 801,
    verification: 'verified',
    monthlyPayment: 5_810_000,
  },
  {
    id: 'LN-2026-0202',
    borrowerName: 'Lê Hoàng Nam',
    purpose: 'Nâng cấp thiết bị sản xuất',
    amount: 60_000_000,
    fundedAmount: 18_000_000,
    interestRate: 16.2,
    durationMonths: 12,
    riskLevel: 'Cân nhắc',
    riskScore: 665,
    verification: 'pending',
    monthlyPayment: 5_610_000,
  },
];

export const mockInvestments: Investment[] = [
  {
    id: 'INV-9051',
    loanId: 'LN-2026-0148',
    borrowerName: 'Vũ Thanh Hương',
    amount: 15_000_000,
    expectedReturn: 1_750_000,
    interestRate: 13.2,
    status: 'Đang hoạt động',
    nextPayment: '20/07/2026',
  },
  {
    id: 'INV-9118',
    loanId: 'LN-2026-0155',
    borrowerName: 'Phạm Đức Long',
    amount: 8_000_000,
    expectedReturn: 920_000,
    interestRate: 11.8,
    status: 'Đang hoạt động',
    nextPayment: '02/08/2026',
  },
];

export const mockTransactions: Transaction[] = [
  { id: 'TX-24071', title: 'Lợi tức khoản đầu tư', amount: 346_000, type: 'interest', status: 'completed', date: '14/07/2026', description: 'INV-9051 · Vũ Thanh Hương' },
  { id: 'TX-24049', title: 'Đầu tư vào khoản vay', amount: -5_000_000, type: 'investment', status: 'completed', date: '08/07/2026', description: 'LN-2026-0155 · Phạm Đức Long' },
  { id: 'TX-24018', title: 'Nạp tiền qua ngân hàng', amount: 10_000_000, type: 'deposit', status: 'completed', date: '01/07/2026', description: 'Vietcombank · **** 4821' },
  { id: 'TX-23966', title: 'Rút tiền về tài khoản', amount: -2_000_000, type: 'withdrawal', status: 'pending', date: '29/06/2026', description: 'Đang được ngân hàng xử lý' },
];

export const mockBankAccounts: BankAccount[] = [
  { id: 'bank-1', bankName: 'Vietcombank', accountNumber: '**** 4821', accountHolder: 'NGUYEN MINH KHANG', isDefault: true },
  { id: 'bank-2', bankName: 'Techcombank', accountNumber: '**** 9076', accountHolder: 'NGUYEN MINH KHANG', isDefault: false },
];

export const mockNotifications: AppNotification[] = [
  { id: 'NT-1', title: 'Kỳ thanh toán sắp tới', message: 'Khoản đầu tư INV-9051 sẽ thanh toán lợi tức vào ngày 20/07/2026.', date: 'Hôm nay', category: 'payment', read: false },
  { id: 'NT-2', title: 'Cơ hội đầu tư mới', message: 'Khoản vay LN-2026-0191 đã đạt 85% mục tiêu huy động.', date: 'Hôm qua', category: 'investment', read: false },
  { id: 'NT-3', title: 'Xác minh danh tính', message: 'Hồ sơ eKYC của bạn đã được xác minh thành công.', date: '12/07/2026', category: 'application', read: true },
];

export const mockRepayments: Repayment[] = [
  { id: 'RP-01', dueDate: '15/06/2026', principal: 4_500_000, interest: 684_000, status: 'Đã thanh toán' },
  { id: 'RP-02', dueDate: '15/07/2026', principal: 4_580_000, interest: 604_000, status: 'Sắp đến hạn' },
  { id: 'RP-03', dueDate: '15/08/2026', principal: 4_640_000, interest: 544_000, status: 'Chưa thanh toán' },
];
