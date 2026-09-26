import { AuthError } from '@/features/auth/types/auth.types';

export function getOtpErrorMessage(error: unknown) {
  if (!(error instanceof AuthError)) {
    return 'Không thể hoàn tất yêu cầu. Vui lòng thử lại.';
  }

  switch (error.code) {
    case 'INVALID_PHONE_NUMBER':
      return 'Enter a valid Vietnamese mobile number.';
    case 'OTP_RESEND_TOO_SOON':
      return 'Please wait before requesting another code.';
    case 'OTP_SEND_RATE_LIMITED':
      return 'Too many code requests. Please try again later.';
    case 'OTP_EXPIRED':
      return 'This code has expired. Request a new code.';
    case 'OTP_TOO_MANY_ATTEMPTS':
      return 'Too many incorrect attempts. Request a new code.';
    case 'INVALID_OTP':
      return 'Mã xác thực không đúng hoặc đã hết hạn. Vui lòng kiểm tra lại.';
    case 'TEST_OTP_DISABLED':
      return 'Mã OTP thử nghiệm cho đăng ký chưa được bật. Vui lòng yêu cầu mã xác thực hợp lệ.';
    case 'PHONE_ALREADY_REGISTERED':
      return 'Số điện thoại này đã được đăng ký.';
    case 'REGISTRATION_ALREADY_IN_PROGRESS':
      return 'Yêu cầu đăng ký đang được xử lý. Vui lòng thử lại sau.';
    case 'FIREBASE_UNAVAILABLE':
    case 'SERVER_ERROR':
      return 'The verification service is temporarily unavailable.';
    case 'FIREBASE_CONFIGURATION_ERROR':
      return 'Firebase is not configured for this app yet.';
    case 'FIREBASE_NATIVE_MODULE_UNAVAILABLE':
      return 'Phone verification requires the newly installed P2P Lending development app. Expo Go is not supported.';
    case 'FIREBASE_RECAPTCHA_ERROR':
      return 'Firebase could not verify this device. Please try again.';
    case 'FIREBASE_TOKEN_INVALID':
    case 'FIREBASE_VERIFICATION_REQUIRED':
      return 'Your phone verification has expired. Please request a new code.';
    case 'FIREBASE_WEB_UNSUPPORTED':
      return 'Phone verification requires the Android or iOS P2P Lending development app.';
    case 'FIREBASE_AUTH_ERROR':
      return 'Firebase could not complete phone verification. Please try again.';
    case 'REQUEST_TIMEOUT':
      return 'The request timed out. Please try again.';
    case 'NETWORK_ERROR':
      return 'Check your internet connection and try again.';
    default:
      return 'Không thể xác minh mã. Vui lòng thử lại.';
  }
}
