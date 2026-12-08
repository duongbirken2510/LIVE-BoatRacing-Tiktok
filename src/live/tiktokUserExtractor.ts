/**
 * Bộ trích xuất danh tính, ảnh đại diện & chỉ số sự kiện TikTok LIVE tự thích ứng đa thế hệ Protobuf
 * Tương thích đồng thời:
 *  - tiktok-live-proto/v3 & tiktok-live-connector@2.5+ (displayId, idStr, id, secUid, avatarThumb.urlList, count/total)
 *  - tiktok-live-connector v1.x / v2.0 legacy (uniqueId, userId, profilePicture.url, likeCount/totalLikeCount/viewerCount)
 *  - Dự phòng tự dò khóa động (dynamic *Id / avatar* introspection) khi TikTok đổi tên trường ở các bản Protobuf tương lai
 *  - Chống 100% lỗi gộp toàn bộ người chơi vào 1 dòng tĩnh ('viewer' / 'nguoi-xem' / 'si-tu' / '0')
 */

const PLACEHOLDER_IDS = new Set([
  '',
  '0',
  'null',
  'undefined',
  'nan',
  'viewer',
  'guest',
  'user',
  'anon',
  'anonymous',
  'unknown',
  'khach',
  'khach-pho',
  'khach_pho',
  'khach-live',
  'khach-xem',
  'khach_quy',
  'khan-gia',
  'nguoi-xem',
  'nguoi_xem',
  'nguoi-choi',
  'nguoi_choi',
  'si-tu',
  'si_tu',
  'situ',
  'tay-dua',
  'thuc-khach',
  'can-thu',
  'ban',
  'bạn',
  'sĩ tử',
  'đạo hữu',
]);

const ALLOWED_TIKTOK_AVATAR_HOST_RE =
  /(?:^|\.)(?:tiktokcdn(?:-[a-z0-9]+)?\.com|ibyteimg\.com|ibytedtos\.com|byteimg\.com|muscdn\.com|tiktokv\.com|akamaized\.net)$/i;

export function isPlaceholderTikTokId(raw: unknown): boolean {
  if (raw === null || raw === undefined) return true;
  const s = String(raw).trim().toLowerCase();
  if (!s || PLACEHOLDER_IDS.has(s)) return true;
  if (/^0+$/.test(s)) return true;
  return false;
}

function cleanCandidateId(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'bigint' || typeof val === 'number') {
    const str = String(val);
    return isPlaceholderTikTokId(str) ? '' : str;
  }
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (isPlaceholderTikTokId(trimmed)) return '';
  return trimmed.slice(0, 120);
}

export function extractRawTikTokUserObject(data: any): Record<string, any> | null {
  if (!data || typeof data !== 'object') return null;
  const candidate = data.user ?? data.fromUser ?? data.sender ?? data.author ?? data.member ?? null;
  if (candidate && typeof candidate === 'object') return candidate;
  return data;
}

function slugifyNicknameForId(nick: string): string {
  const clean = nick
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^\p{L}\p{N}_.-]/gu, '')
    .slice(0, 64);
  if (!clean || isPlaceholderTikTokId(clean)) return '';
  return `nick_${clean}`;
}

let anonCounter = 0;

/**
 * Trích xuất ID định danh duy nhất cho mỗi người xem (tuyệt đối KHÔNG bao giờ trả về chuỗi tĩnh dùng chung).
 */
export function extractTikTokUserId(data: any): string {
  const u = extractRawTikTokUserObject(data);

  if (u) {
    const directCandidates = [
      u.displayId,
      u.uniqueId,
      u.handle,
      u.username,
      u.specialId,
      u.shortId,
      u.loginName,
      u.idStr,
      u.id,
      u.userId,
      u.uid,
      u.secUid,
      u.openId,
    ];
    for (const c of directCandidates) {
      const id = cleanCandidateId(c);
      if (id) return id;
    }

    for (const [k, v] of Object.entries(u)) {
      if (/^deprecated/i.test(k) || /nickname/i.test(k)) continue;
      if (/(?:display|unique|user|sec|open|short|login|member|account).*(?:id|uid|name)$/i.test(k)) {
        const id = cleanCandidateId(v);
        if (id) return id;
      }
    }
  }

  if (data && typeof data === 'object' && data !== u) {
    for (const c of [data.displayId, data.uniqueId, data.username, data.userId, data.idStr, data.secUid]) {
      const id = cleanCandidateId(c);
      if (id) return id;
    }
  }

  const nick = extractTikTokNickname(data, '');
  const nickId = slugifyNicknameForId(nick);
  if (nickId) return nickId;

  anonCounter = (anonCounter + 1) % 1_000_000;
  return `anon_${Date.now().toString(36)}_${anonCounter.toString(36)}`;
}

/**
 * Trích xuất tên hiển thị (Nickname) của người xem, ưu tiên nickname -> displayId -> uniqueId.
 */
export function extractTikTokNickname(data: any, fallback = 'Khán giả'): string {
  const u = extractRawTikTokUserObject(data);
  const candidates = [
    u?.nickname,
    u?.nickName,
    u?.displayName,
    data?.nickname,
    u?.displayId,
    u?.uniqueId,
    data?.displayId,
    data?.uniqueId,
    data?.username,
  ];
  for (const c of candidates) {
    if (typeof c === 'string') {
      const trimmed = c.trim();
      if (trimmed && !isPlaceholderTikTokId(trimmed)) {
        return trimmed.slice(0, 60);
      }
    }
  }

  if (u) {
    for (const [k, v] of Object.entries(u)) {
      if (/^deprecated/i.test(k)) continue;
      if (/(?:nick|screen|display).*name$/i.test(k) && typeof v === 'string' && v.trim()) {
        return v.trim().slice(0, 60);
      }
    }
  }

  return fallback;
}

function pickFirstValidHttpUrl(box: any): string {
  if (!box) return '';
  if (typeof box === 'string') {
    const s = box.trim();
    if (s.startsWith('https://')) return s;
    if (s.startsWith('http://')) return `https://${s.slice('http://'.length)}`;
    return '';
  }
  if (Array.isArray(box)) {
    for (const item of box) {
      const found = pickFirstValidHttpUrl(item);
      if (found) return found;
    }
    return '';
  }
  if (typeof box === 'object') {
    for (const listKey of ['urlList', 'urls', 'url', 'uriList']) {
      if (box[listKey]) {
        const found = pickFirstValidHttpUrl(box[listKey]);
        if (found) return found;
      }
    }
  }
  return '';
}

export function isAllowedTikTokAvatarHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && ALLOWED_TIKTOK_AVATAR_HOST_RE.test(parsed.hostname);
  } catch {
    return false;
  }
}

export function extractTikTokRawAvatarUrl(data: any): string {
  const u = extractRawTikTokUserObject(data);
  if (u) {
    const directAvatarBoxes = [
      u.avatarThumb,
      u.avatarMedium,
      u.avatarLarge,
      u.avatarLarger,
      u.avatarJpg,
      u.profilePicture,
      u.profilePictureUrl,
      u.avatarUrl,
      u.avatar,
    ];
    for (const box of directAvatarBoxes) {
      const url = pickFirstValidHttpUrl(box);
      if (url) return url;
    }

    for (const [k, v] of Object.entries(u)) {
      if (/^deprecated/i.test(k)) continue;
      if (/^(?:avatar|profilePic|head.*img)/i.test(k) && !/border|frame|medal/i.test(k)) {
        const url = pickFirstValidHttpUrl(v);
        if (url) return url;
      }
    }
  }

  if (data && typeof data === 'object' && data !== u) {
    const fallbackUrl = pickFirstValidHttpUrl(data.avatar ?? data.profilePictureUrl ?? data.avatarThumb);
    if (fallbackUrl) return fallbackUrl;
  }

  return '';
}

/**
 * Trích xuất URL avatar sẵn sàng hiển thị (hỗ trợ cả boolean hoặc { proxyDesktop: boolean }).
 */
export function extractTikTokAvatarUrl(
  data: any,
  optionsOrProxy?: boolean | { proxyDesktop?: boolean }
): string {
  const rawUrl = extractTikTokRawAvatarUrl(data);
  if (!rawUrl) return '';
  const proxyDesktop =
    typeof optionsOrProxy === 'boolean' ? optionsOrProxy : Boolean(optionsOrProxy?.proxyDesktop);
  if (proxyDesktop && isAllowedTikTokAvatarHost(rawUrl)) {
    return `/api/avatar-proxy?url=${encodeURIComponent(rawUrl)}`;
  }
  return rawUrl;
}

/**
 * Đọc chuẩn số mắt xem trực tiếp từ WebcastRoomUserSeqMessage (Protobuf v3 dùng `total` thay vì `viewerCount`).
 */
export function extractTikTokViewerCount(data: any): number | null {
  const raw = data?.total ?? data?.viewerCount ?? data?.memberCount ?? data?.totalUser;
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/**
 * Đọc chuẩn lượng thả tim từ WebcastLikeMessage (Protobuf v3 dùng `count` & `total` thay vì `likeCount` & `totalLikeCount`).
 */
export function extractTikTokLikeCounts(
  data: any,
  prevTotalLikes = 0
): { likeCount: number; totalLikes: number } {
  const rawCount = Number(data?.count ?? data?.likeCount);
  const likeCount = Number.isFinite(rawCount) && rawCount > 0 ? Math.round(rawCount) : 1;
  const rawTotal = Number(data?.total ?? data?.totalLikeCount);
  const totalLikes =
    Number.isFinite(rawTotal) && rawTotal > 0
      ? Math.max(prevTotalLikes, Math.round(rawTotal))
      : prevTotalLikes + likeCount;
  return { likeCount, totalLikes };
}

/**
 * Đọc chuẩn thông tin quà tặng từ WebcastGiftMessage (hỗ trợ cả `gift.type === 1` / `gift.combo` của Protobuf v3 và `giftDetails` cũ).
 */
export function extractTikTokGiftMeta(data: any): {
  giftId: number;
  giftName: string;
  diamondCount: number;
  repeatCount: number;
  isStreakable: boolean;
  repeatEnd: boolean;
} {
  const giftId = Number(data?.giftId ?? data?.gift?.id) || 0;
  const giftName =
    data?.gift?.name ||
    data?.giftDetails?.giftName ||
    data?.extendedGiftInfo?.name ||
    data?.giftName ||
    (giftId ? `Quà #${giftId}` : 'Quà tặng');
  const diamondCount =
    Number(
      data?.gift?.diamondCount ??
        data?.giftDetails?.diamondCount ??
        data?.extendedGiftInfo?.diamond_count ??
        data?.diamondCount
    ) || 1;
  const repeatCount = Math.max(1, Number(data?.repeatCount ?? data?.comboCount) || 1);
  const isStreakable =
    data?.gift?.type === 1 ||
    data?.gift?.combo === true ||
    data?.giftDetails?.giftType === 1 ||
    data?.giftType === 1;
  const repeatEnd = Boolean(data?.repeatEnd);
  return { giftId, giftName, diamondCount, repeatCount, isStreakable, repeatEnd };
}

export function resolveSafePlayerUid(uidRaw: string, nickname: string, now = Date.now()): string {
  if (!isPlaceholderTikTokId(uidRaw)) return String(uidRaw).trim().toLowerCase();
  const nickId = slugifyNicknameForId(nickname || '');
  if (nickId) return nickId;
  return `anon_${now}`;
}
