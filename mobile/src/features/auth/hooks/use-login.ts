import { useMutation } from '@tanstack/react-query';

import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { LoginInput } from '@/features/auth/types/auth.types';

export function useLogin() {
  const setAuthenticatedSession = useAuthStore((state) => state.setAuthenticatedSession);

  return useMutation({
    mutationFn: (input: LoginInput) => authService.login(input),
    onSuccess: (session) => {
      setAuthenticatedSession(session);
    },
  });
}
