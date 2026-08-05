import { useMutation } from '@tanstack/react-query';

import { authService } from '@/features/auth/services/auth.service';
import { RegisterInput } from '@/features/auth/types/auth.types';

export function useRegister() {
  return useMutation({
    mutationFn: (input: RegisterInput) => authService.register(input),
  });
}
