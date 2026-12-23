import { RegisterForm } from '@/features/auth/components/register-form';
import type { RegistrationRole } from '@/features/auth/types/auth.types';
import { AuthFormScreen } from './auth-form-screen';

export function RegisterScreen({ role }: { role: RegistrationRole }) {
  return (
    <AuthFormScreen dismissOnDrag>
      <RegisterForm role={role} />
    </AuthFormScreen>
  );
}
