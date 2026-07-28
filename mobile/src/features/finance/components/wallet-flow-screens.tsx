import { AppScreen, EmptyState } from '@/components/finance/finance-ui';

function Unavailable({ title }: { title: string }) {
  return <AppScreen title={title}><EmptyState message="Chức năng này chưa có API backend nên không tạo dữ liệu giao dịch giả." title="Chức năng chưa khả dụng" /></AppScreen>;
}

export function DepositScreen() { return <Unavailable title="Nạp tiền" />; }
export function WithdrawScreen() { return <Unavailable title="Rút tiền" />; }
export function AddBankAccountScreen() { return <Unavailable title="Thêm tài khoản ngân hàng" />; }
