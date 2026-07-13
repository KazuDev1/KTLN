import { UserResponseDto } from '../dto/user-response.dto';
import { User } from '../user.types';

export function toUserResponse(user: User): UserResponseDto {
  return {
    email: user.email,
    id: user.id,
    name: user.name,
    permissions: user.permissions,
    roles: user.roles,
    status: user.status,
  };
}
