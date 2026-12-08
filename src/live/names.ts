import { isRudeName, sanitizeViewerNickname } from './bannedWords';
import type { LiveLang } from './types';

/**
 * Tên TikTok -> tên sạch cho giọng đọc (hỗ trợ cả Tiếng Việt & 100% English Global Live)
 * và lọc tài khoản giả lập/test để không làm bẩn Bảng Vàng khi có khán giả thật.
 */
const DIGITS_VI: Record<string, string> = {
  '0': 'không',
  '1': 'một',
  '2': 'hai',
  '3': 'ba',
  '4': 'bốn',
  '5': 'năm',
  '6': 'sáu',
  '7': 'bảy',
  '8': 'tám',
  '9': 'chín',
};

const DIGITS_EN: Record<string, string> = {
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
};

const NAME_STARTS = [
  'hoang', 'tuyet', 'thanh', 'trung', 'quang', 'minh', 'ngoc', 'phuc', 'xuan', 'quoc',
  'viet', 'tien', 'tuan', 'hong', 'duy', 'van', 'kim', 'hai', 'nam',
];

const MAX_WORDS = 5;

const SYNTHETIC_ID_RE = /^(?:sim_|bot_|ai_|test_|demo_|fake_|khach\d+|khach_vip|u_\d+|user_\d+)/i;

export function isSyntheticTestAccount(uid?: string, nickname?: string, avatar?: string): boolean {
  const cleanUid = String(uid || '').trim();
  const cleanNick = String(nickname || '').trim();
  if (cleanNick.startsWith('[AI]') || cleanNick.startsWith('🤖')) return true;
  if (!avatar && SYNTHETIC_ID_RE.test(cleanUid)) return true;
  return false;
}

/** Tên hiển thị an toàn trên sân khấu (bọc qua sanitizeViewerNickname chống OCR spam 100%) */
export function safeDisplayName(nickname: string, username: string, lang: LiveLang = 'vi'): string {
  const fallback = lang === 'en' ? 'Rower' : 'Tay chèo';
  const n = (nickname || '').trim();
  if (n) {
    const cleanN = sanitizeViewerNickname(n, '');
    if (cleanN) return cleanN;
  }
  const u = (username || '').trim();
  if (u && !/^user\d{5,}$/i.test(u)) {
    const cleanU = sanitizeViewerNickname(u, '');
    if (cleanU) return cleanU;
  }
  return fallback;
}

export function speakableName(nickname: string, lang: LiveLang = 'vi'): string {
  const fallback = lang === 'en' ? 'friend' : 'bạn';
  if (!nickname) return fallback;

  // Bỏ tiền tố [AI] nếu đọc tên ghe mẫu
  const strippedAi = nickname.replace(/^\[AI\]\s*/i, '').replace(/^🤖\s*/, '').trim();
  if (!strippedAi || /^user\d{5,}$/i.test(strippedAi)) return fallback;

  const safeNick = sanitizeViewerNickname(strippedAi, '');
  if (!safeNick) return fallback;

  let clean = safeNick
    .normalize('NFKC')
    .replace(/[\u{FE00}-\u{FE0F}\u200D\u20E3]/gu, '')
    .replace(/\*\*\*/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N}\s._-]/gu, ' ')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || isRudeName(clean) || isRudeName(nickname)) return fallback;

  clean = clean
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{L})(\d)/gu, '$1 $2')
    .replace(/(\d)(\p{L})/gu, '$1 $2')
    .replace(/[._-]+/g, ' ');

  const digitMap = lang === 'en' ? DIGITS_EN : DIGITS_VI;
  const out: string[] = [];
  for (const w of clean.split(/\s+/).filter(Boolean)) {
    if (/^\d+$/.test(w)) {
      if (w.length <= 3) out.push(w.split('').map((d) => digitMap[d] || d).join(' '));
      continue;
    }
    if (lang === 'vi') {
      const start = /^[a-z]+$/.test(w) ? NAME_STARTS.find((p) => w.startsWith(p) && w.length - p.length >= 2) : undefined;
      if (start) out.push(start, w.slice(start.length));
      else out.push(w);
    } else {
      out.push(w);
    }
  }

  const spoken = out.slice(0, MAX_WORDS).join(' ').trim();
  return spoken || fallback;
}
