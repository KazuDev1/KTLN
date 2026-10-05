import { useLocalSearchParams } from 'expo-router';

import { ActiveRepaymentSchedulesScreen } from '@/features/finance/components/active-repayment-schedules-screen';
import { RepaymentScheduleScreen } from '@/features/finance/components/repayment-schedule-screen';

export default function RepaymentScheduleRoute() {
  const params = useLocalSearchParams<{ loanId?: string | string[]; id?: string | string[] }>();
  const rawLoanId = params.loanId || params.id;
  const loanId = Array.isArray(rawLoanId) ? rawLoanId[0] : rawLoanId;

  return loanId ? <RepaymentScheduleScreen /> : <ActiveRepaymentSchedulesScreen />;
}
