export const supportedLocales = ['en', 'vi'] as const;

export type Locale = (typeof supportedLocales)[number];

export type TranslationKey =
  | 'app.name'
  | 'common.loading'
  | 'common.back'
  | 'auth.login.title'
  | 'auth.login.subtitle'
  | 'auth.login.phoneLabel'
  | 'auth.login.phonePlaceholder'
  | 'auth.login.passwordLabel'
  | 'auth.login.passwordPlaceholder'
  | 'auth.login.rememberMe'
  | 'auth.login.forgotPassword'
  | 'auth.login.submit'
  | 'auth.login.submitting'
  | 'auth.login.securityNote'
  | 'auth.login.terms'
  | 'auth.login.privacy'
  | 'auth.login.version'
  | 'auth.login.showPassword'
  | 'auth.login.hidePassword'
  | 'auth.login.language'
  | 'auth.login.vietnamCode'
  | 'auth.validation.phoneRequired'
  | 'auth.validation.phoneInvalid'
  | 'auth.validation.passwordRequired'
  | 'auth.validation.passwordMin'
  | 'auth.error.invalidCredentials'
  | 'auth.error.inactiveUser'
  | 'auth.error.network'
  | 'auth.error.server'
  | 'auth.error.unexpected'
  | 'tabs.home'
  | 'tabs.wallet'
  | 'tabs.transactions'
  | 'tabs.profile'
  | 'home.title'
  | 'home.subtitle'
  | 'wallet.title'
  | 'wallet.subtitle'
  | 'transactions.title'
  | 'transactions.subtitle'
  | 'profile.title'
  | 'profile.subtitle';

export const translations: Record<Locale, Record<TranslationKey, string>> = {
  en: {
    'app.name': 'P2P Lending',
    'common.loading': 'Loading',
    'common.back': 'Back',
    'auth.login.title': 'Welcome back',
    'auth.login.subtitle':
      'Access your wallet, salary benefits, EWA, BNPL, transactions, and account information securely.',
    'auth.login.phoneLabel': 'Phone number',
    'auth.login.phonePlaceholder': '039 961 4016',
    'auth.login.passwordLabel': 'Password',
    'auth.login.passwordPlaceholder': 'Enter your password',
    'auth.login.rememberMe': 'Remember this device',
    'auth.login.forgotPassword': 'Forgot password?',
    'auth.login.submit': 'Log in',
    'auth.login.submitting': 'Signing in',
    'auth.login.securityNote': 'Protected by secure authentication',
    'auth.login.terms': 'Terms',
    'auth.login.privacy': 'Privacy',
    'auth.login.version': 'Version 1.0.0',
    'auth.login.showPassword': 'Show password',
    'auth.login.hidePassword': 'Hide password',
    'auth.login.language': 'Language',
    'auth.login.vietnamCode': 'Vietnam',
    'auth.validation.phoneRequired': 'Phone number is required.',
    'auth.validation.phoneInvalid': 'Enter a valid Vietnamese mobile number.',
    'auth.validation.passwordRequired': 'Password is required.',
    'auth.validation.passwordMin': 'Password must contain at least 8 characters.',
    'auth.error.invalidCredentials': 'Phone number or password is incorrect.',
    'auth.error.inactiveUser': 'This account is inactive. Please contact support.',
    'auth.error.network': 'Unable to connect. Please check your connection and try again.',
    'auth.error.server': 'The authentication service is unavailable. Please try again later.',
    'auth.error.unexpected': 'Something went wrong. Please try again.',
    'tabs.home': 'Home',
    'tabs.wallet': 'Wallet',
    'tabs.transactions': 'Transactions',
    'tabs.profile': 'Profile',
    'home.title': 'Financial overview',
    'home.subtitle': 'Your lending benefits and wallet activity will appear here.',
    'wallet.title': 'Wallet',
    'wallet.subtitle': 'Balances, repayments, and salary-linked benefits are coming soon.',
    'transactions.title': 'Transactions',
    'transactions.subtitle': 'Track loan, wallet, EWA, and BNPL movements in one place.',
    'profile.title': 'Profile',
    'profile.subtitle': 'Manage account security and personal preferences.',
  },
  vi: {
    'app.name': 'P2P Lending',
    'common.loading': 'Đang tải',
    'common.back': 'Quay lại',
    'auth.login.title': 'Chào mừng trở lại',
    'auth.login.subtitle':
      'Truy cập ví, phúc lợi lương, EWA, BNPL, giao dịch và thông tin tài khoản một cách an toàn.',
    'auth.login.phoneLabel': 'Số điện thoại',
    'auth.login.phonePlaceholder': '039 961 4016',
    'auth.login.passwordLabel': 'Mật khẩu',
    'auth.login.passwordPlaceholder': 'Nhập mật khẩu',
    'auth.login.rememberMe': 'Ghi nhớ thiết bị này',
    'auth.login.forgotPassword': 'Quên mật khẩu?',
    'auth.login.submit': 'Đăng nhập',
    'auth.login.submitting': 'Đang đăng nhập',
    'auth.login.securityNote': 'Được bảo vệ bởi xác thực an toàn',
    'auth.login.terms': 'Điều khoản',
    'auth.login.privacy': 'Quyền riêng tư',
    'auth.login.version': 'Phiên bản 1.0.0',
    'auth.login.showPassword': 'Hiện mật khẩu',
    'auth.login.hidePassword': 'Ẩn mật khẩu',
    'auth.login.language': 'Ngôn ngữ',
    'auth.login.vietnamCode': 'Việt Nam',
    'auth.validation.phoneRequired': 'Vui lòng nhập số điện thoại.',
    'auth.validation.phoneInvalid': 'Vui lòng nhập số điện thoại di động Việt Nam hợp lệ.',
    'auth.validation.passwordRequired': 'Vui lòng nhập mật khẩu.',
    'auth.validation.passwordMin': 'Mật khẩu cần có ít nhất 8 ký tự.',
    'auth.error.invalidCredentials': 'Số điện thoại hoặc mật khẩu không chính xác.',
    'auth.error.inactiveUser': 'Tài khoản đang bị khóa hoặc chưa hoạt động. Vui lòng liên hệ hỗ trợ.',
    'auth.error.network': 'Không thể kết nối. Vui lòng kiểm tra mạng và thử lại.',
    'auth.error.server': 'Dịch vụ xác thực chưa sẵn sàng. Vui lòng thử lại sau.',
    'auth.error.unexpected': 'Đã có lỗi xảy ra. Vui lòng thử lại.',
    'tabs.home': 'Trang chủ',
    'tabs.wallet': 'Ví',
    'tabs.transactions': 'Giao dịch',
    'tabs.profile': 'Hồ sơ',
    'home.title': 'Tổng quan tài chính',
    'home.subtitle': 'Phúc lợi vay và hoạt động ví của bạn sẽ hiển thị tại đây.',
    'wallet.title': 'Ví',
    'wallet.subtitle': 'Số dư, thanh toán và phúc lợi theo lương sẽ được bổ sung sau.',
    'transactions.title': 'Giao dịch',
    'transactions.subtitle': 'Theo dõi vay, ví, EWA và BNPL trong một nơi.',
    'profile.title': 'Hồ sơ',
    'profile.subtitle': 'Quản lý bảo mật tài khoản và tuỳ chọn cá nhân.',
  },
};
