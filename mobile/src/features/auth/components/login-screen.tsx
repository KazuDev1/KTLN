import { LoginForm } from '@/features/auth/components/login-form';
import { AuthFormScreen } from './auth-form-screen';

export function LoginScreen() {
  return (
    <AuthFormScreen>
      <LoginForm />
    </AuthFormScreen>
  );
}
