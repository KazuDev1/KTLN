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
  | 'auth.login.registerPrompt'
  | 'auth.login.registerLink'
  | 'auth.register.title'
  | 'auth.register.subtitle'
  | 'auth.register.fullNameLabel'
  | 'auth.register.fullNamePlaceholder'
  | 'auth.register.phoneLabel'
  | 'auth.register.phonePlaceholder'
  | 'auth.register.emailLabel'
  | 'auth.register.emailPlaceholder'
  | 'auth.register.passwordLabel'
  | 'auth.register.passwordPlaceholder'
  | 'auth.register.confirmPasswordLabel'
  | 'auth.register.confirmPasswordPlaceholder'
  | 'auth.register.termsPrefix'
  | 'auth.register.terms'
  | 'auth.register.termsConnector'
  | 'auth.register.privacy'
  | 'auth.register.submit'
  | 'auth.register.submitting'
  | 'auth.register.signInPrompt'
  | 'auth.register.signInLink'
  | 'auth.register.back'
  | 'auth.register.success'
  | 'auth.validation.phoneRequired'
  | 'auth.validation.phoneInvalid'
  | 'auth.validation.fullNameRequired'
  | 'auth.validation.fullNameMin'
  | 'auth.validation.fullNameMax'
  | 'auth.validation.emailRequired'
  | 'auth.validation.emailInvalid'
  | 'auth.validation.passwordRequired'
  | 'auth.validation.passwordMin'
  | 'auth.validation.confirmPasswordRequired'
  | 'auth.validation.passwordMismatch'
  | 'auth.validation.termsRequired'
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
      'Access your loans, investments, transactions, and account information securely.',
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
    'auth.login.registerPrompt': "Don't have an account?",
    'auth.login.registerLink': 'Create account',
    'auth.register.title': 'Create Account',
    'auth.register.subtitle': 'Create your account to access P2P Lending services.',
    'auth.register.fullNameLabel': 'Full Name',
    'auth.register.fullNamePlaceholder': 'Enter your full name',
    'auth.register.phoneLabel': 'Phone Number',
    'auth.register.phonePlaceholder': '039 961 4016',
    'auth.register.emailLabel': 'Email Address',
    'auth.register.emailPlaceholder': 'you@example.com',
    'auth.register.passwordLabel': 'Password',
    'auth.register.passwordPlaceholder': 'Create a password',
    'auth.register.confirmPasswordLabel': 'Confirm Password',
    'auth.register.confirmPasswordPlaceholder': 'Re-enter your password',
    'auth.register.termsPrefix': 'I agree to the',
    'auth.register.terms': 'Terms of Service',
    'auth.register.termsConnector': 'and',
    'auth.register.privacy': 'Privacy Policy',
    'auth.register.submit': 'Create Account',
    'auth.register.submitting': 'Creating account',
    'auth.register.signInPrompt': 'Already have an account?',
    'auth.register.signInLink': 'Sign In',
    'auth.register.back': 'Back to sign in',
    'auth.register.success': 'Your account has been created successfully.',
    'auth.validation.phoneRequired': 'Phone number is required.',
    'auth.validation.phoneInvalid': 'Enter a valid Vietnamese mobile number.',
    'auth.validation.fullNameRequired': 'Full name is required.',
    'auth.validation.fullNameMin': 'Full name must contain at least 2 characters.',
    'auth.validation.fullNameMax': 'Full name must contain at most 100 characters.',
    'auth.validation.emailRequired': 'Email address is required.',
    'auth.validation.emailInvalid': 'Enter a valid email address.',
    'auth.validation.passwordRequired': 'Password is required.',
    'auth.validation.passwordMin': 'Password must contain at least 8 characters.',
    'auth.validation.confirmPasswordRequired': 'Please confirm your password.',
    'auth.validation.passwordMismatch': 'Passwords do not match.',
    'auth.validation.termsRequired': 'You must agree before creating an account.',
    'auth.error.invalidCredentials': 'Phone number or password is incorrect.',
    'auth.error.inactiveUser': 'This account is inactive. Please contact support.',
    'auth.error.network': 'Unable to connect. Please check your connection and try again.',
    'auth.error.server': 'The authentication service is unavailable. Please try again later.',
    'auth.error.unexpected': 'Something went wrong. Please try again.',
    'tabs.home': 'Home',
    'tabs.wallet': 'Funding',
    'tabs.transactions': 'Transactions',
    'tabs.profile': 'Profile',
    'home.title': 'Lending overview',
    'home.subtitle': 'Your active loans, investment opportunities, and repayment updates will appear here.',
    'wallet.title': 'Funding',
    'wallet.subtitle': 'Funding sources, investment balances, and repayment activity are coming soon.',
    'transactions.title': 'Transactions',
    'transactions.subtitle': 'Track loans, investments, repayments, and funding movements in one place.',
    'profile.title': 'Profile',
    'profile.subtitle': 'Manage account security and personal preferences.',
  },
  vi: {
    'app.name': 'P2P Lending',
    'common.loading': 'Đang tải',
    'common.back': 'Quay lại',
    'auth.login.title': 'Chào mừng trở lại',
    'auth.login.subtitle':
      'Truy cập khoản vay, khoản đầu tư, giao dịch và thông tin tài khoản một cách an toàn.',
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
    'auth.login.registerPrompt': 'Chưa có tài khoản?',
    'auth.login.registerLink': 'Tạo tài khoản',
    'auth.register.title': 'Tạo tài khoản',
    'auth.register.subtitle': 'Tạo tài khoản để sử dụng dịch vụ P2P Lending.',
    'auth.register.fullNameLabel': 'Họ và tên',
    'auth.register.fullNamePlaceholder': 'Nhập họ và tên',
    'auth.register.phoneLabel': 'Số điện thoại',
    'auth.register.phonePlaceholder': '039 961 4016',
    'auth.register.emailLabel': 'Email',
    'auth.register.emailPlaceholder': 'ban@example.com',
    'auth.register.passwordLabel': 'Mật khẩu',
    'auth.register.passwordPlaceholder': 'Tạo mật khẩu',
    'auth.register.confirmPasswordLabel': 'Xác nhận mật khẩu',
    'auth.register.confirmPasswordPlaceholder': 'Nhập lại mật khẩu',
    'auth.register.termsPrefix': 'Tôi đồng ý với',
    'auth.register.terms': 'Điều khoản dịch vụ',
    'auth.register.termsConnector': 'và',
    'auth.register.privacy': 'Chính sách quyền riêng tư',
    'auth.register.submit': 'Tạo tài khoản',
    'auth.register.submitting': 'Đang tạo tài khoản',
    'auth.register.signInPrompt': 'Đã có tài khoản?',
    'auth.register.signInLink': 'Đăng nhập',
    'auth.register.back': 'Quay lại đăng nhập',
    'auth.register.success': 'Tài khoản của bạn đã được tạo thành công.',
    'auth.validation.phoneRequired': 'Vui lòng nhập số điện thoại.',
    'auth.validation.phoneInvalid': 'Vui lòng nhập số điện thoại di động Việt Nam hợp lệ.',
    'auth.validation.fullNameRequired': 'Vui lòng nhập họ và tên.',
    'auth.validation.fullNameMin': 'Họ và tên cần có ít nhất 2 ký tự.',
    'auth.validation.fullNameMax': 'Họ và tên không được vượt quá 100 ký tự.',
    'auth.validation.emailRequired': 'Vui lòng nhập email.',
    'auth.validation.emailInvalid': 'Vui lòng nhập email hợp lệ.',
    'auth.validation.passwordRequired': 'Vui lòng nhập mật khẩu.',
    'auth.validation.passwordMin': 'Mật khẩu cần có ít nhất 8 ký tự.',
    'auth.validation.confirmPasswordRequired': 'Vui lòng xác nhận mật khẩu.',
    'auth.validation.passwordMismatch': 'Mật khẩu xác nhận không khớp.',
    'auth.validation.termsRequired': 'Bạn cần đồng ý trước khi tạo tài khoản.',
    'auth.error.invalidCredentials': 'Số điện thoại hoặc mật khẩu không chính xác.',
    'auth.error.inactiveUser': 'Tài khoản đang bị khóa hoặc chưa hoạt động. Vui lòng liên hệ hỗ trợ.',
    'auth.error.network': 'Không thể kết nối. Vui lòng kiểm tra mạng và thử lại.',
    'auth.error.server': 'Dịch vụ xác thực chưa sẵn sàng. Vui lòng thử lại sau.',
    'auth.error.unexpected': 'Đã có lỗi xảy ra. Vui lòng thử lại.',
    'tabs.home': 'Trang chủ',
    'tabs.wallet': 'Nguồn vốn',
    'tabs.transactions': 'Giao dịch',
    'tabs.profile': 'Hồ sơ',
    'home.title': 'Tổng quan vay vốn',
    'home.subtitle': 'Khoản vay đang hoạt động, cơ hội đầu tư và cập nhật thanh toán sẽ hiển thị tại đây.',
    'wallet.title': 'Nguồn vốn',
    'wallet.subtitle': 'Nguồn vốn, số dư đầu tư và lịch sử thanh toán sẽ được bổ sung sau.',
    'transactions.title': 'Giao dịch',
    'transactions.subtitle': 'Theo dõi khoản vay, khoản đầu tư, thanh toán và dòng tiền tại một nơi.',
    'profile.title': 'Hồ sơ',
    'profile.subtitle': 'Quản lý bảo mật tài khoản và tùy chọn cá nhân.',
  },
};
