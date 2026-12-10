/**
 * Bộ kiểm tra Số điện thoại Zalo Việt Nam dùng chung cho cả Server PC & Android APK.
 * Chặn số sai đầu mạng, 7 số lặp cuối và 10 số sảnh ảo / số mẫu.
 */
export const ZALO_COMMUNITY_GROUP_URL = 'https://zalo.me/g/gtzkglgazbwa8omcl1xw';
export const CRM_WEBHOOK_BASE_URL = 'https://duongbirken.deta.vn/api/sepay/webhook';
export const CRM_SYNC_TIMEOUT_MS = 4500;

export const VN_PHONE_PREFIX_RE = /^0[35789]\d{8}$/;
export const VN_PHONE_REPEAT_7_RE = /^0\d(\d)\1{6,}$/;
export const VN_PHONE_FAKE_LIST = new Set<string>([
  '0912345678',
  '0987654321',
  '0345678901',
  '0901234567',
  '0321654987',
  '0912345679',
  '0312345678',
  '0812345678',
  '0712345678',
  '0512345678',
]);

export interface PhoneValidationResult {
  valid: boolean;
  cleanPhone: string;
  error?: string;
}

export function normalizeVnPhoneInput(raw: string): string {
  let digits = String(raw || '').replace(/[^0-9]/g, '').trim();
  if (/^84[35789]\d{8}$/.test(digits)) {
    digits = `0${digits.slice(2)}`;
  }
  return digits;
}

export function validateVnZaloPhone(raw: string): PhoneValidationResult {
  const cleanPhone = normalizeVnPhoneInput(raw);
  if (!VN_PHONE_PREFIX_RE.test(cleanPhone)) {
    return {
      valid: false,
      cleanPhone,
      error: 'Vui lòng nhập đúng Số điện thoại Zalo di động Việt Nam gồm 10 chữ số (đầu 03, 05, 07, 08, 09).',
    };
  }
  if (VN_PHONE_REPEAT_7_RE.test(cleanPhone) || VN_PHONE_FAKE_LIST.has(cleanPhone)) {
    return {
      valid: false,
      cleanPhone,
      error: 'Số điện thoại không hợp lệ (dãy số lặp hoặc số mẫu). Vui lòng nhập đúng SĐT Zalo thật để kích hoạt miễn phí.',
    };
  }
  return { valid: true, cleanPhone };
}

export function sanitizeTiktokHandle(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 40);
}
