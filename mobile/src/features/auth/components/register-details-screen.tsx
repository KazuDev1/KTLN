import { RegisterForm } from '@/features/auth/components/register-form';
import { AuthFormScreen } from './auth-form-screen';

export function RegisterDetailsScreen() {
  return (
    <AuthFormScreen>
      <RegisterForm role="BORROWER" />
    </AuthFormScreen>
  );
}
