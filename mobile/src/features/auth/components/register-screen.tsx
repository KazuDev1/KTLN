import { AuthScaffold } from '@/features/auth/components/auth-ui';
import { RegisterForm } from '@/features/auth/components/register-form';
import type { RegistrationRole } from '@/features/auth/types/auth.types';

export function RegisterScreen({ role }: { role: RegistrationRole }) {
  return (
    <AuthScaffold footer={false}>
      <RegisterForm role={role} />
    </AuthScaffold>
  );
}
