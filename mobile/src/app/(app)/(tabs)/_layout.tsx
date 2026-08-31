import React from 'react';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { BorrowerTabsLayout } from '@/components/navigation/BorrowerTabsLayout';
import { InvestorTabsLayout } from '@/components/navigation/InvestorTabsLayout';

/**
 * AppTabsLayout — Điều phối layout điều hướng đáy theo vai trò người dùng
 */
export default function AppTabsLayout() {
  const role = useAuthStore((state) => state.currentUser?.role);
  const isInvestor = role === 'investor';

  if (isInvestor) {
    return <InvestorTabsLayout />;
  }

  return <BorrowerTabsLayout />;
}
