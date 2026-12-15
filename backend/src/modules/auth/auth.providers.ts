import { AuthDeviceService } from './auth-device.service';
import { AuthIdentityService } from './auth-identity.service';
import { AuthPasswordService } from './auth-password.service';
import { AuthRegistrationService } from './auth-registration.service';
import { AuthSessionService } from './auth-session.service';
import { AuthSmartOtpService } from './auth-smart-otp.service';
export const AUTH_PROVIDERS = [
  AuthRegistrationService,
  AuthPasswordService,
  AuthSmartOtpService,
  AuthDeviceService,
  AuthSessionService,
  AuthIdentityService,
];
