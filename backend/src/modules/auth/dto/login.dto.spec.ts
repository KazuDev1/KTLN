import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { LoginDto } from './login.dto';

function loginValidationPipe() {
  return new ValidationPipe({
    forbidNonWhitelisted: true,
    transform: true,
    whitelist: true,
  });
}

describe('LoginDto', () => {
  it('accepts the canonical mobile phone login payload', async () => {
    await expect(
      loginValidationPipe().transform(
        { password: 'Password123!', phoneNumber: '0399614016' },
        { metatype: LoginDto, type: 'body' },
      ),
    ).resolves.toBeInstanceOf(LoginDto);
  });

  it('rejects the retired legacy email login payload', async () => {
    await expect(
      loginValidationPipe().transform(
        { email: 'admin@example.com', password: 'Password123!' },
        { metatype: LoginDto, type: 'body' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
