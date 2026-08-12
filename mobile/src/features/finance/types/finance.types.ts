export type VerificationStatus = 'verified' | 'pending' | 'rejected';
export type LoanStatus = 'funding' | 'active' | 'completed' | 'pending' | 'rejected';
export type TransactionStatus = 'completed' | 'pending' | 'failed';
export type TransactionType = 'deposit' | 'withdrawal' | 'investment' | 'repayment' | 'interest';

export type Loan = {
  id: string;
  borrowerName: string;
  purpose: string;
  amount: number;
  fundedAmount: number;
  interestRate: number;
  durationMonths: number;
  riskLevel: 'Thấp' | 'Trung bình' | 'Cân nhắc';
  riskScore: number;
  verification: VerificationStatus;
  monthlyPayment: number;
};

export type Investment = {
  id: string;
  loanId: string;
  borrowerName: string;
  amount: number;
  expectedReturn: number;
  interestRate: number;
  status: 'Đang hoạt động' | 'Hoàn tất';
  nextPayment: string;
};

export type Wallet = {
  availableBalance: number;
  pendingBalance: number;
  totalDeposited: number;
};

export type Transaction = {
  id: string;
  title: string;
  amount: number;
  type: TransactionType;
  status: TransactionStatus;
  date: string;
  description: string;
};

export type BankAccount = {
  id: string;
  bankCode: string;
  bankName: string;
  accountNoMasked: string;
  currency: string;
  status: string;
  availableBalance: number;
  simulated: boolean;
  isDefault: boolean;
};

export type AppNotification = {
  id: string;
  title: string;
  message: string;
  date: string;
  category: 'payment' | 'investment' | 'application' | 'system';
  read: boolean;
};

export type Repayment = {
  id: string;
  dueDate: string;
  principal: number;
  interest: number;
  status: 'Đã thanh toán' | 'Sắp đến hạn' | 'Chưa thanh toán';
};
