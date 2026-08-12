import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { RegisterDto, RegistrationRole } from './register.dto';

const validPayload = {
  acceptedPrivacyPolicy: true,
  acceptedTerms: true,
  confirmPassword: 'Password123!',
  fullName: 'Nguyen Van A',
  otpCode: '123456',
  password: 'Password123!',
  phoneNumber: '0399614016',
  role: RegistrationRole.BORROWER,
};

function registrationValidationPipe() {
  return new ValidationPipe({
    forbidNonWhitelisted: true,
    transform: true,
    whitelist: true,
  });
}

describe('Customer RegisterDto', () => {
  it('accepts only BORROWER or INVESTOR as the public registration role', async () => {
    const pipe = registrationValidationPipe();

    await expect(
      pipe.transform(
        { ...validPayload, role: 'ADMIN' },
        { metatype: RegisterDto, type: 'body' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects client-controlled account status fields', async () => {
    const pipe = registrationValidationPipe();

    await expect(
      pipe.transform(
        {
          ...validPayload,
          ekycStatus: 'VERIFIED',
          emailVerified: true,
          enabled: true,
          phoneVerified: true,
          status: 'ACTIVE',
        },
        { metatype: RegisterDto, type: 'body' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
