import type { LiveLang } from '../live/types';

export type WishTopic = 'exam' | 'health' | 'family' | 'wealth' | 'love' | 'work' | 'peace';

interface WishRule {
  topic: WishTopic;
  keywords: RegExp;
  vi: Array<(name: string) => string>;
  en: Array<(name: string) => string>;
}

const WISH_TRIGGER_RE =
  /\b(chúc|cầu\s*mong|mong\s*sao|xin\s*vía|nhả\s*vía|cầu\s*chúc|hy\s*vọng|wish|pray|bless|good\s*luck|hope\s*i)\b/iu;

const WISH_RULES: WishRule[] = [
  {
    topic: 'exam',
    keywords: /\b(thi\s*đậu|đỗ\s*đạt|thi\s*tốt|điểm\s*cao|vượt\s*vũ\s*môn|tốt\s*nghiệp|đại\s*học|exam|pass\s*test|graduate)\b/iu,
    vi: [
      (n) => `Gửi vía cá chép vượt vũ môn đến ${n}, chúc ${n} bình tĩnh tự tin, thi đâu đậu đó, bảng vàng gọi tên nha!`,
      (n) => `Thuyền rồng rẽ sóng chúc ${n} kỳ thi sắp tới làm bài suôn sẻ, đạt điểm thật cao nha!`,
    ],
    en: [
      (n) => `Sending dragon-leap luck to ${n}! Wishing you top scores and total confidence on your upcoming exam!`,
    ],
  },
  {
    topic: 'health',
    keywords: /\b(sức\s*khỏe|mạnh\s*khỏe|khỏi\s*bệnh|mau\s*khỏi|bình\s*phục|khỏe\s*mạnh|health|healthy|get\s*well)\b/iu,
    vi: [
      (n) => `Chúc ${n} và người thân luôn dồi dào sức khỏe, thân tâm an lạc, vạn sự bình an nha!`,
      (n) => `Sông nước ba miền gửi lời chúc sức khỏe dẻo dai, tinh thần phơi phới đến ${n} nha!`,
    ],
    en: [
      (n) => `Wishing ${n} and your loved ones vibrant health, strength, and peaceful days ahead!`,
    ],
  },
  {
    topic: 'family',
    keywords: /\b(gia\s*đình|ba\s*mẹ|bố\s*mẹ|ông\s*bà|con\s*cái|cả\s*nhà|family|parents)\b/iu,
    vi: [
      (n) => `Chúc đại gia đình của ${n} luôn sum vầy ấm áp, ngập tràn tiếng cười và bình an mỗi ngày nha!`,
    ],
    en: [
      (n) => `Warmest blessings to ${n} and your entire family — wishing your home endless joy and harmony!`,
    ],
  },
  {
    topic: 'wealth',
    keywords: /\b(buôn\s*may|bán\s*đắt|tài\s*lộc|phát\s*tài|đắt\s*khách|thuận\s*buồm|xuôi\s*gió|fortune|prosperity|business)\b/iu,
    vi: [
      (n) => `Chúc ${n} thuận buồm xuôi gió, công việc hanh thông, lộc lá đầy thuyền suốt cả năm nha!`,
    ],
    en: [
      (n) => `Smooth sailing and abundant prosperity to ${n}! May all your ventures flourish!`,
    ],
  },
  {
    topic: 'love',
    keywords: /\b(tình\s*duyên|hạnh\s*phúc|người\s*yêu|thoát\s*ế|đám\s*cưới|trăm\s*năm|love|happiness|wedding)\b/iu,
    vi: [
      (n) => `Chúc ${n} tình duyên nở hoa rực rỡ, luôn được yêu thương và hạnh phúc trọn vẹn nha!`,
    ],
    en: [
      (n) => `Wishing ${n} sweet romance, true connection, and lasting happiness!`,
    ],
  },
  {
    topic: 'work',
    keywords: /\b(công\s*việc|thăng\s*tiến|sự\s*nghiệp|xin\s*việc|phỏng\s*vấn|career|interview|new\s*job)\b/iu,
    vi: [
      (n) => `Chúc ${n} sự nghiệp bứt tốc như thuyền rồng gặp gió, mọi dự định đều thành công rực rỡ nha!`,
    ],
    en: [
      (n) => `Wishing ${n} a dragon-boat surge in your career and resounding success in every project!`,
    ],
  },
  {
    topic: 'peace',
    keywords: /\b(bình\s*an|may\s*mắn|vui\s*vẻ|an\s*nhiên|tốt\s*lành|peace|lucky|blessed)\b/iu,
    vi: [
      (n) => `Cảm ơn lời chúc đẹp trên sông! Chúc ${n} và bà con trên thuyền luôn bình an, may mắn và nhiều niềm vui nha!`,
    ],
    en: [
      (n) => `Thank you for the kind vibes! Wishing ${n} and everyone on stream peace, good fortune, and joy!`,
    ],
  },
];

/**
 * Phân loại lời chúc từ bình luận sang chủ đề an toàn (100% KHÔNG đọc nguyên văn bình luận tự do lên TTS!).
 */
export function classifySafeWishTopic(comment: string): WishTopic | null {
  if (!comment || comment.length < 6 || comment.length > 120) return null;
  if (!WISH_TRIGGER_RE.test(comment)) return null;
  for (const r of WISH_RULES) {
    if (r.keywords.test(comment)) return r.topic;
  }
  return null;
}

export function renderSafeWishBlessing(topic: WishTopic, spokenName: string, lang: LiveLang = 'vi'): string {
  const rule = WISH_RULES.find((r) => r.topic === topic) ?? WISH_RULES[WISH_RULES.length - 1];
  const pool = lang === 'en' ? rule.en : rule.vi;
  const fn = pool[Math.floor(Math.random() * pool.length)];
  return fn(spokenName);
}
