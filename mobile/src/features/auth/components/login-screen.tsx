import { AuthScaffold } from '@/features/auth/components/auth-ui';
import { LoginForm } from '@/features/auth/components/login-form';

export function LoginScreen() {
  return (
    <AuthScaffold>
      <LoginForm />
    </AuthScaffold>
  );
}
