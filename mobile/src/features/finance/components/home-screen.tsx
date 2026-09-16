import { useEffect, useState } from 'react';

import { BiometricPromptModal } from '@/components/ui/biometric-prompt-modal';
import { biometricAuth } from '@/features/auth/services/biometric-auth';
import { useAuthStore } from '@/features/auth/stores/auth.store';

import { BorrowerDashboardScreen } from './borrower-dashboard-screen';
import { InvestorDashboardScreen } from './investor-dashboard-screen';

export { BorrowerDashboardScreen } from './borrower-dashboard-screen';
export { InvestorDashboardScreen } from './investor-dashboard-screen';
export { PortfolioScreen } from '@/features/investor/components/portfolio-screen';

export function HomeScreen() {
  const currentUser = useAuthStore((state) => state.currentUser);
  const [biometricModalVisible, setBiometricModalVisible] = useState(false);
  const [biometricEnrolling, setBiometricEnrolling] = useState(false);

  useEffect(() => {
    let active = true;
    biometricAuth
      .getStatus()
      .then((status) => {
        if (active && status.available && !status.enabled) {
          setBiometricModalVisible(true);
        }
      })
      .catch(() => {
        if (active) setBiometricModalVisible(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleConfirmBiometricEnroll = async () => {
    setBiometricEnrolling(true);
    try {
      await biometricAuth.enroll();
    } catch {
      // Enrollment is optional
    } finally {
      setBiometricEnrolling(false);
      setBiometricModalVisible(false);
    }
  };

  return (
    <>
      {currentUser?.role === 'investor' ? <InvestorDashboardScreen /> : <BorrowerDashboardScreen />}
      <BiometricPromptModal
        loading={biometricEnrolling}
        onClose={() => setBiometricModalVisible(false)}
        onConfirm={handleConfirmBiometricEnroll}
        visible={biometricModalVisible}
      />
    </>
  );
}

export const HomeDashboardScreen = HomeScreen;
