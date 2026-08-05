const VIETNAM_MOBILE_REGEX = /^(0|\+84|84)(3|5|7|8|9)\d{8}$/;

function stripSeparators(value: string) {
  return value.replace(/[\s()-]/g, '').trim();
}

export function normalizePhoneNumber(value: string) {
  const stripped = stripSeparators(value);

  if (stripped.startsWith('+84')) {
    return `+84${stripped.slice(3)}`;
  }

  if (stripped.startsWith('84')) {
    return `+${stripped}`;
  }

  if (stripped.startsWith('0')) {
    return `+84${stripped.slice(1)}`;
  }

  return stripped;
}

export function isVietnamMobileNumber(value: string) {
  return VIETNAM_MOBILE_REGEX.test(normalizePhoneNumber(value));
}

export function maskPhoneNumber(value: string) {
  const normalized = normalizePhoneNumber(value);
  const nationalNumber = normalized.startsWith('+84') ? normalized.slice(3) : normalized.replace(/^84/, '').replace(/^0/, '');
  const last4 = nationalNumber.slice(-4);
  const maskedCount = Math.max(nationalNumber.length - 4, 0);

  return `+84${'•'.repeat(maskedCount)}${last4}`;
}

export function sanitizePhoneInput(value: string) {
  return value.replace(/[^\d\s]/g, '');
}

export function formatPhoneInputDisplay(value: string) {
  const stripped = stripSeparators(value);

  if (stripped.startsWith('+84')) {
    return `0${stripped.slice(3)}`;
  }

  if (stripped.startsWith('84')) {
    return `0${stripped.slice(2)}`;
  }

  return stripped;
}
