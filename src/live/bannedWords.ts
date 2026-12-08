/**
 * Bộ lọc đa lớp bảo vệ an toàn Tiêu chuẩn Cộng đồng TikTok LIVE & Lá chắn chống Spammer Nickname OCR
 * (tục tĩu, khiêu dâm, chất cấm, cờ bạc, tên cổng game bài có số đầu, link điều hướng & SĐT 10 số).
 *
 * - `containsBanned`: kiểm tra câu bình luận / văn bản (không bắt nhầm "lớn", "các", "buổi", "đeo").
 * - `isRudeName`: kiểm tra gắt cho TÊN hiển thị / tên đọc trên sóng (bắt cả l0n, đ.ị.t, djtme, 88kubet, kubet88...).
 * - `sanitizeViewerNickname`: làm sạch tên người xem trên mọi sự kiện (onMember, onChat, onLike, onFollow, onShare, onGift)
 *   trước khi đưa lên Sân khấu 9:16, Bến Chờ, Toast, Sắc Phong hoặc Bảng Vàng.
 */

const GAMBLING_BRANDS = [
  'kubet',
  'ku88',
  'bet88',
  'fun88',
  'fb88',
  'w88',
  'm88',
  'vn88',
  'sunwin',
  'go88',
  'rikvip',
  'hitclub',
  'b52',
  'shbet',
  'jun88',
  'hi88',
  'new88',
  'f8bet',
  '789bet',
  'mb66',
  'ok9',
  'taixiu',
  'nohu',
];

const BANNED_TOKENS = new Set([
  // Tiếng Việt có dấu & teen-code tục
  'lồn', 'lìn', 'cặc', 'buồi', 'đéo', 'địt', 'đụ', 'đĩ', 'cứt', 'đm', 'đmm', 'đcm', 'đkm',
  'dm', 'dmm', 'dcm', 'dkm', 'vcl', 'vkl', 'vcc', 'clgt', 'loz', 'dit', 'ditme', 'dume', 'cmm',
  'vl', 'cl', 'clm', 'ml', 'djt', 'đjt', 'chịch', 'nứng', 'phò', 'lol', 'buoi', 'kặc', 'cak', 'cc',
  // Tiếng Anh
  'fuck', 'fck', 'fuk', 'shit', 'bitch', 'dick', 'pussy', 'sex', 'sexy', 'porn', 'nude', 'xxx', 'cave', '18+',
  // Bạo lực, cờ bạc, lừa đảo
  'giết', 'chém', 'casino', 'scam', ...GAMBLING_BRANDS,
]);

const BANNED_PHRASES = [
  'địt mẹ', 'đụ má', 'đù má', 'đéo mẹ', 'con đĩ', 'dit me', 'du ma', 'deo me', 'ngu lon', 'vãi lồn', 'óc chó', 'súc vật', 'mẹ mày', 'bố mày',
  'ma túy', 'ma tuý', 'thuốc lắc', 'cần sa', 'keo ke', 'tự tử', 'tu tu', 'chém giết', 'chem giet', 'khiêu dâm', 'khieu dam',
  'cá độ', 'ca do', 'cá cược', 'ca cuoc', 'đặt cược', 'dat cuoc', 'cờ bạc', 'co bac', 'nhà cái', 'nha cai',
  'tài xỉu', 'tai xiu', 'chẵn lẻ', 'chan le', 'xóc đĩa', 'xoc dia', 'lô đề', 'lo de', 'xổ số', 'xo so', 'nổ hũ', 'no hu',
  'đốt pháo', 'dot phao', 'chuyển khoản', 'chuyen khoan', 'lừa đảo', 'lua dao',
];

const REDIRECT_PATTERNS = [
  'zalo.me',
  't.me/',
  'telegram',
  'http://',
  'https://',
];

const normalize = (text: string) => text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
const tokensOf = (text: string) => normalize(text).split(/[^\p{L}\p{M}\p{N}+]+/u).filter(Boolean);

function normalizeForPlainFilter(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9./+\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasGamblingBrandToken(plainTokens: string[]): boolean {
  for (const tok of plainTokens) {
    const strippedLeadingDigits = tok.replace(/^\d+/, '');
    for (const brand of GAMBLING_BRANDS) {
      if (tok.startsWith(brand) || (strippedLeadingDigits.length >= 3 && strippedLeadingDigits.startsWith(brand))) {
        return true;
      }
    }
  }
  return false;
}

export function containsBanned(text: string): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  if (REDIRECT_PATTERNS.some((p) => lower.includes(p))) return true;

  const tokens = tokensOf(text);
  if (tokens.some((t) => BANNED_TOKENS.has(t))) return true;

  const joined = ` ${tokens.join(' ')} `;
  if (BANNED_PHRASES.some((p) => joined.includes(` ${p} `))) return true;

  const plainNorm = normalizeForPlainFilter(text);
  if (!plainNorm) return false;
  const plainTokens = plainNorm.split(/\s+/);
  if (hasGamblingBrandToken(plainTokens)) return true;

  const plainJoined = ` ${plainNorm} `;
  return BANNED_PHRASES.some((p) => {
    const np = normalizeForPlainFilter(p);
    return np.includes(' ') && plainJoined.includes(` ${np} `);
  });
}

const RUDE_PLAIN = new Set([
  'lon', 'loz', 'lol', 'cak', 'kac', 'buoi', 'deo', 'dit', 'djt', 'dm', 'dmm', 'dcm', 'dkm', 'dume', 'duma',
  'ditme', 'vcl', 'vkl', 'vl', 'cl', 'clm', 'ml', 'cmm', 'cc', 'chich', 'nung', 'cave', 'sex', 'sexy', 'fuck', 'fck',
  'shit', 'bitch', 'dick', 'porn', 'xxx', 'nude', ...GAMBLING_BRANDS,
]);

const RUDE_SQUASHED = [
  'concac', 'ditme', 'ditcon', 'dume', 'duma', 'dumay', 'memay', 'bomay',
  'sucvat', 'occho', 'oclon', 'vailon', 'lonme', 'buoime', 'clgt', 'taixiu', 'nohu',
  'kubet', 'sunwin', 'go88', 'rikvip', 'hitclub', 'fun88', 'bet88', '789bet', 'new88', 'hi88', 'jun88', 'shbet',
];

const LEET: Record<string, string> = {
  '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '$': 's', '5': 's', '7': 't', j: 'i',
};

const plainRude = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[01!|3@$457j]/g, (c) => LEET[c] ?? c)
    .replace(/([a-z])\1+/g, '$1');

export function isRudeName(text: string): boolean {
  if (!text) return false;
  if (containsBanned(text)) return true;

  const strippedNums = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/j/g, 'i')
    .replace(/([a-z])\1+/g, '$1');

  for (const p of [plainRude(text), strippedNums]) {
    const words = p.split(/[^a-z]+/).filter(Boolean);
    if (words.some((w) => RUDE_PLAIN.has(w))) return true;
    const singles = p
      .split(/[^a-z]+/)
      .map((w) => (w.length === 1 ? w : ' '))
      .join('')
      .split(' ');
    if (singles.some((w) => w.length > 1 && RUDE_PLAIN.has(w))) return true;
    const squashed = p.replace(/[^a-z0-9]/g, '');
    const squashedLetters = p.replace(/[^a-z]/g, '');
    if (RUDE_SQUASHED.some((r) => squashed.includes(r) || squashedLetters.includes(r))) return true;
  }
  return false;
}

/**
 * Làm sạch tên hiển thị của khán giả trước khi đưa lên Bảng Vàng / Bến Chờ / Sắc Phong / Sân Khấu 9:16:
 * - Chặn tên nick tục tĩu hoặc chứa thương hiệu cờ bạc / link điều hướng
 * - Che tự động chuỗi SĐT 10 số (09xx...) và tên miền (.com, .vn, .vip, .bet, .win...) chống quét OCR TikTok
 */
export function sanitizeViewerNickname(rawName: string, fallback = 'Tay chèo ẩn danh'): string {
  if (!rawName) return fallback;
  const trimmed = String(rawName).replace(/[\x00-\x1f\x7f]/g, '').trim();
  if (!trimmed || isRudeName(trimmed)) return fallback;

  const cleaned = trimmed
    .replace(/\b(?:\+?84|0)[35789]\d[\d.\s-]{6,10}\d\b/g, '***')
    .replace(/\b[a-z0-9-]+\.(?:com|vn|net|org|io|me|vip|club|win|bet|top|xyz)\b/gi, '***')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned === '***' || isRudeName(cleaned)) return fallback;
  return cleaned.slice(0, 42);
}

export function maskBanned(text: string): string {
  if (!text) return '';
  let out = text
    .replace(/\b(?:\+?84|0)[35789]\d[\d.\s-]{6,10}\d\b/g, '***')
    .replace(/\b[a-z0-9-]+\.(?:com|vn|net|org|io|me|vip|club|win|bet|top|xyz)\b/gi, '***');
  if (!containsBanned(out)) return out;
  out = out.replace(/[\p{L}\p{M}\p{N}+]+/gu, (w) => (BANNED_TOKENS.has(w.normalize('NFC').toLowerCase()) ? '***' : w));
  for (const p of BANNED_PHRASES) {
    out = out.replace(new RegExp(p.replace(/ /g, '\\s+'), 'giu'), '***');
  }
  return out;
}
