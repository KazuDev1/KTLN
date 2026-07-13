const VIETNAM_MOBILE_REGEX = /^(0|\+84|84)(3|5|7|8|9)\d{8}$/;

export function normalizePhoneNumber(value: string) {
  return value.replace(/\s+/g, '').trim();
}

export function isVietnamMobileNumber(value: string) {
  return VIETNAM_MOBILE_REGEX.test(normalizePhoneNumber(value));
}

export function sanitizePhoneInput(value: string) {
  return value.replace(/[^\d\s]/g, '');
}
