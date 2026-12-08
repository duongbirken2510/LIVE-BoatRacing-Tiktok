import { ungzip } from 'pako';
import * as tikTokSchema from 'tiktok-live-connector/dist/types/tiktok-schema';
import {
  ControlAction,
  HeartbeatMessage,
  ProtoMessageFetchResult,
  WebcastImEnterRoomMessage,
  WebcastPushFrame,
} from 'tiktok-live-connector/dist/types/tiktok-schema';
import type { CaiDat, LiveHandlers, LiveStatus } from '../live/types';
import {
  extractTikTokAvatarUrl,
  extractTikTokGiftMeta,
  extractTikTokLikeCounts,
  extractTikTokNickname,
  extractTikTokUserId,
  extractTikTokViewerCount,
} from '../live/tiktokUserExtractor';
import { sanitizeViewerNickname } from '../live/bannedWords';
import {
  base64ToUint8Array,
  DuagheNative,
  IS_CAPACITOR_ANDROID,
  nativeHttp,
  readPersistentJson,
  resolveMobileAvatarDataUrl,
  uint8ArrayToBase64,
  writePersistentJson,
} from './nativeBridge';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const PREF_CAIDAT = 'duaghe_mobile_caidat_v2';
const PREF_BANGVANG = 'duaghe_mobile_bangvang_v2';
const PREF_TAYCHEO = 'duaghe_mobile_taycheo_v2';
const PREF_CHANNEL = 'duaghe_mobile_channel_v2';

export const DEFAULT_MOBILE_CAIDAT: CaiDat = {
  tieuDe: '',
  tieuDePhu: '',
  duaSec: 150,
  anQua: true, // Trên Android mặc định bật Ẩn chữ Tặng quà ("TIẾP SỨC") để an toàn 100% khi quay màn hình
  choDoiGhe: true,
  botSimEnabled: false,
  wishVoiceEnabled: true,
  liveLang: 'vi',
  musicVol: 22,
  sfxVol: 35,
  mcVol: 100,
};

type EventListenerMap = {
  [K in keyof LiveHandlers]: Set<NonNullable<LiveHandlers[K]>>;
};

const listeners: EventListenerMap = {
  onStatus: new Set(),
  onChat: new Set(),
  onGift: new Set(),
  onMember: new Set(),
  onFollow: new Set(),
  onShare: new Set(),
  onLike: new Set(),
  onViewers: new Set(),
  onControl: new Set(),
  onGameState: new Set(),
  onCaiDat: new Set(),
  onVieneu: new Set(),
  onStages: new Set(),
  onSpeaker: new Set(),
};

let mobileStatus: LiveStatus = {
  isConnected: false,
  isConnecting: false,
  username: '',
  roomId: '',
  viewerCount: 0,
  totalLikes: 0,
  stages: 1,
  error: '',
};

let mobileCaiDat: CaiDat = { ...DEFAULT_MOBILE_CAIDAT };
let initializedPrefs = false;

async function ensureMobilePrefsLoaded() {
  if (initializedPrefs) return;
  initializedPrefs = true;
  const saved = await readPersistentJson<Partial<CaiDat>>(PREF_CAIDAT, {});
  mobileCaiDat = {
    ...DEFAULT_MOBILE_CAIDAT,
    ...saved,
    liveLang: saved.liveLang === 'en' ? 'en' : 'vi',
  };
  const savedChannel = await readPersistentJson<string>(PREF_CHANNEL, '');
  if (savedChannel) {
    emitToListeners('onControl', { action: 'setName', text: savedChannel });
  }
  emitToListeners('onCaiDat', mobileCaiDat);
  emitToListeners('onStatus', mobileStatus);
}

function emitToListeners<K extends keyof LiveHandlers>(
  key: K,
  payload: Parameters<NonNullable<LiveHandlers[K]>>[0]
) {
  const set = listeners[key];
  if (!set) return;
  for (const fn of set) {
    try {
      (fn as any)(payload);
    } catch (err) {
      console.warn(`[MobileBus] Lỗi sự kiện ${String(key)}:`, err);
    }
  }
}

export function subscribeMobileEvents(handlers: LiveHandlers): () => void {
  void ensureMobilePrefsLoaded();

  const keys = Object.keys(listeners) as (keyof LiveHandlers)[];
  const registered: Array<{ k: keyof LiveHandlers; fn: any }> = [];
  for (const k of keys) {
    const fn = handlers[k];
    if (fn) {
      (listeners[k] as Set<any>).add(fn);
      registered.push({ k, fn });
    }
  }

  setTimeout(() => {
    handlers.onStatus?.(mobileStatus);
    handlers.onCaiDat?.(mobileCaiDat);
    handlers.onStages?.(1);
    handlers.onSpeaker?.({ id: null, count: 1 });
  }, 0);

  return () => {
    for (const item of registered) {
      (listeners[item.k] as Set<any>).delete(item.fn);
    }
  };
}

export async function mobileSendControl(action: string, text?: string) {
  if (action === 'setName' && text) {
    await writePersistentJson(PREF_CHANNEL, text.trim().slice(0, 40));
  }
  emitToListeners('onControl', { action: action as any, text });
  return { success: true, pages: 1 };
}

export async function mobileEmitTest(type: string, data: Record<string, unknown>) {
  const ev: any = { timestamp: Date.now(), avatar: '', ...data };
  if (typeof ev.nickname === 'string') {
    ev.nickname = sanitizeViewerNickname(ev.nickname, 'Tay chèo');
  }
  if (type === 'chat') emitToListeners('onChat', ev);
  else if (type === 'gift') emitToListeners('onGift', ev);
  else if (type === 'member') emitToListeners('onMember', ev);
  else if (type === 'follow') emitToListeners('onFollow', ev);
  else if (type === 'share') emitToListeners('onShare', ev);
  else if (type === 'like') {
    mobileStatus = {
      ...mobileStatus,
      totalLikes: mobileStatus.totalLikes + (Number(ev.likeCount) || 1),
    };
    ev.totalLikes = mobileStatus.totalLikes;
    emitToListeners('onStatus', mobileStatus);
    emitToListeners('onLike', ev);
  }
}

export async function mobilePushCaiDat(patch: Partial<CaiDat>) {
  await ensureMobilePrefsLoaded();
  mobileCaiDat = { ...mobileCaiDat, ...patch };
  await writePersistentJson(PREF_CAIDAT, mobileCaiDat);
  emitToListeners('onCaiDat', mobileCaiDat);
  return { success: true, ...mobileCaiDat };
}

// ---------- Lưu trữ Bảng Vàng & Tay Chèo ngay trên điện thoại Android ----------
const fmtYmd = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dauTuan = (d = new Date()) => {
  const c = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = c.getDay() || 7;
  c.setDate(c.getDate() - (day - 1));
  return fmtYmd(c);
};

export async function mobileReadBangVang() {
  const nay = fmtYmd();
  const tn = dauTuan();
  const raw = await readPersistentJson<{
    ngay?: string;
    thang?: Record<string, number>;
    tuan?: string;
    thangTuan?: Record<string, number>;
  }>(PREF_BANGVANG, {});
  return {
    ngay: nay,
    thang: raw.ngay === nay && raw.thang ? raw.thang : {},
    tuan: tn,
    thangTuan: raw.tuan === tn && raw.thangTuan ? raw.thangTuan : {},
  };
}

export async function mobileRecordBangVang(tinh: string) {
  const b = await mobileReadBangVang();
  if (tinh) {
    b.thang[tinh] = (b.thang[tinh] ?? 0) + 1;
    b.thangTuan[tinh] = (b.thangTuan[tinh] ?? 0) + 1;
    await writePersistentJson(PREF_BANGVANG, b);
  }
  return b;
}

export async function mobileReadTayCheo() {
  return readPersistentJson<Record<string, any>>(PREF_TAYCHEO, {});
}

export async function mobileRecordTayCheo(
  list: Array<{ id: string; name: string; avatar?: string; tinh: string; nhip: number }>,
  mvpId: string
) {
  const map = await mobileReadTayCheo();
  const now = Date.now();
  for (const item of list) {
    if (!item?.id || item.nhip <= 0 || item.name?.startsWith('[AI]')) continue;
    const prev = map[item.id] ?? { name: '', avatar: '', tinh: '', tongNhip: 0, sacPhong: 0, updatedAt: now };
    let avatarToStore = prev.avatar || '';
    if (item.avatar) {
      const dataUrl = await resolveMobileAvatarDataUrl(item.avatar);
      avatarToStore = dataUrl || item.avatar;
    }
    map[item.id] = {
      name: sanitizeViewerNickname(item.name || prev.name || 'Tay chèo', 'Tay chèo'),
      avatar: avatarToStore,
      tinh: item.tinh || prev.tinh,
      tongNhip: (prev.tongNhip || 0) + item.nhip,
      sacPhong: (prev.sacPhong || 0) + (item.id === mvpId ? 1 : 0),
      updatedAt: now,
    };
  }

  // Giữ Base64 inline cho Top 60 tay chèo, cắt gọn quá 80 dòng để bộ nhớ Preferences < 200KB
  const entries = Object.entries(map).sort((a: any, b: any) => (b[1].tongNhip || 0) - (a[1].tongNhip || 0));
  const trimmed: Record<string, any> = {};
  entries.slice(0, 80).forEach(([k, v], idx) => {
    trimmed[k] = idx < 60 ? v : { ...v, avatar: v.avatar?.startsWith('data:') ? '' : v.avatar };
  });
  await writePersistentJson(PREF_TAYCHEO, trimmed);
  return { success: true };
}

// ============================================================================
// KẾT NỐI TRỰC TIẾP TIKTOK LIVE TRÊN ANDROID (0Đ PHÍ SERVER • FREE_0D 100%!)
// ============================================================================
let wantMobileUser = '';
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectTries = 0;
let wsHeartbeatTimer: ReturnType<typeof setInterval> | null = null;
let wsSeqId = 1;
let activeSessionToken = 0;
let wsListenersAttached = false;
const streakCounts = new Map<string, number>();

function generateDeviceId(): string {
  let out = '7';
  for (let i = 0; i < 18; i++) out += Math.floor(Math.random() * 10).toString();
  return out;
}

function generateUniqId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  bytes[0] &= 127;
  let val = 0n;
  for (const b of bytes) val = (val << 8n) | BigInt(b);
  return (val === 0n ? 1n : val).toString();
}

function normalizeCookiesHeader(rawSetCookie: string): string {
  if (!rawSetCookie) return 'tt-target-idc=useast1a';
  const parts = rawSetCookie
    .split(/,(?=\s*[A-Za-z0-9_-]+=)/)
    .map((seg) => seg.split(';')[0].trim())
    .filter(Boolean);
  if (!parts.some((p) => p.startsWith('tt-target-idc='))) {
    parts.push('tt-target-idc=useast1a');
  }
  return parts.join('; ');
}

const extractUser = (data: any) => extractTikTokUserId(data);
const extractNick = (data: any) => sanitizeViewerNickname(extractTikTokNickname(data, 'Tay chèo'), 'Tay chèo');
const extractAvatar = (data: any) => extractTikTokAvatarUrl(data, false);

function decodeSingleProtoMessage(methodName: string, payloadBytes: Uint8Array): any | null {
  const codec = (tikTokSchema as Record<string, any>)[methodName];
  if (!codec || typeof codec.decode !== 'function') return null;
  try {
    return codec.decode(payloadBytes);
  } catch {
    return null;
  }
}

function dispatchDecodedWebcastMessage(method: string, data: any) {
  if (!data) return;

  if (method === 'WebcastChatMessage') {
    const rawCreate = Number(data?.common?.createTime) || 0;
    const createTime = rawCreate > 0 && rawCreate < 1e11 ? rawCreate * 1000 : rawCreate || Date.now();
    emitToListeners('onChat', {
      username: extractUser(data),
      nickname: extractNick(data),
      comment: data?.comment ?? data?.content ?? '',
      avatar: extractAvatar(data),
      timestamp: Date.now(),
      createTime,
    });
    return;
  }

  if (method === 'WebcastGiftMessage') {
    const username = extractUser(data);
    const meta = extractTikTokGiftMeta(data);
    const key = `${username}_${meta.giftId}`;
    const delta = meta.repeatCount - (streakCounts.get(key) || 0);
    if (meta.isStreakable && !meta.repeatEnd) streakCounts.set(key, meta.repeatCount);
    else streakCounts.delete(key);
    if (delta <= 0) return;

    emitToListeners('onGift', {
      username,
      nickname: extractNick(data),
      giftName: meta.giftName,
      giftId: meta.giftId,
      diamondCount: meta.diamondCount,
      repeatCount: delta,
      avatar: extractAvatar(data),
      timestamp: Date.now(),
    });
    return;
  }

  if (method === 'WebcastLikeMessage') {
    const { likeCount, totalLikes } = extractTikTokLikeCounts(data, mobileStatus.totalLikes);
    mobileStatus = { ...mobileStatus, totalLikes };
    emitToListeners('onStatus', mobileStatus);
    emitToListeners('onLike', {
      username: extractUser(data),
      nickname: extractNick(data),
      avatar: extractAvatar(data),
      likeCount,
      totalLikes,
    });
    return;
  }

  if (method === 'WebcastMemberMessage') {
    emitToListeners('onMember', {
      username: extractUser(data),
      nickname: extractNick(data),
      avatar: extractAvatar(data),
      timestamp: Date.now(),
    });
    return;
  }

  if (method === 'WebcastSocialMessage') {
    const key = String(data?.common?.displayText?.key || '').toLowerCase();
    const ev = {
      username: extractUser(data),
      nickname: extractNick(data),
      avatar: extractAvatar(data),
      timestamp: Date.now(),
    };
    if (key.includes('follow')) emitToListeners('onFollow', ev);
    else if (key.includes('share')) emitToListeners('onShare', ev);
    return;
  }

  if (method === 'WebcastRoomUserSeqMessage') {
    const viewerCount = extractTikTokViewerCount(data);
    if (viewerCount !== null) {
      mobileStatus = { ...mobileStatus, viewerCount };
      emitToListeners('onStatus', mobileStatus);
      emitToListeners('onViewers', viewerCount);
    }
    return;
  }

  if (method === 'WebcastControlMessage') {
    if (
      data?.action === ControlAction.CONTROL_ACTION_STREAM_ENDED ||
      data?.action === ControlAction.CONTROL_ACTION_STREAM_SUSPENDED
    ) {
      mobileStatus = {
        ...mobileStatus,
        isConnected: false,
        isConnecting: false,
        error: 'Phiên LIVE trên TikTok đã kết thúc.',
      };
      emitToListeners('onStatus', mobileStatus);
      void closeNativeWsCleanly();
    }
  }
}

function processFetchResultBatch(fetchResult: ProtoMessageFetchResult) {
  for (const msg of fetchResult.messages || []) {
    const msgType = msg.type || (msg as any).method;
    if (!msgType || !msg.payload) continue;
    const decoded = decodeSingleProtoMessage(msgType, msg.payload);
    if (decoded) dispatchDecodedWebcastMessage(msgType, decoded);
  }
}

async function sendPushFrame(overrides: Record<string, any>) {
  const frameBytes = WebcastPushFrame.encode({
    seqId: '0',
    logId: '0',
    service: '0',
    method: '0',
    headers: {},
    payloadEncoding: 'pb',
    payloadType: 'msg',
    payload: new Uint8Array(0),
    ...overrides,
  }).finish();
  await DuagheNative.wsSend({ base64: uint8ArrayToBase64(frameBytes) });
}

async function handleIncomingWsBinary(base64: string) {
  try {
    const rawBytes = base64ToUint8Array(base64);
    const frame = WebcastPushFrame.decode(rawBytes);
    if (frame.payloadEncoding === 'pb' && frame.payload && frame.payload.length > 0) {
      let payload: Uint8Array = frame.payload;
      if (payload.length > 2 && payload[0] === 0x1f && payload[1] === 0x8b && payload[2] === 0x08) {
        payload = ungzip(payload);
      }
      const fetchResult = ProtoMessageFetchResult.decode(payload);
      if (fetchResult.needsAck && frame.logId && fetchResult.internalExt) {
        void sendPushFrame({
          logId: frame.logId,
          payloadEncoding: 'pb',
          payloadType: 'ack',
          payload: new TextEncoder().encode(fetchResult.internalExt),
        });
      }
      processFetchResultBatch(fetchResult);
    }
  } catch (err) {
    console.warn('[MobileWS] Giải mã khung Webcast lỗi nhẹ:', err);
  }
}

async function closeNativeWsCleanly() {
  if (wsHeartbeatTimer) {
    clearInterval(wsHeartbeatTimer);
    wsHeartbeatTimer = null;
  }
  if (IS_CAPACITOR_ANDROID) {
    try {
      await DuagheNative.wsClose();
    } catch {}
  }
}

async function resolveTikTokRoomId(uniqueId: string): Promise<string> {
  // Ưu tiên Nguồn 1: Chuẩn 28-Param api-live/user/room/ (không bị challenge stub 1.4KB trên IP di động)
  try {
    const params = new URLSearchParams({
      aid: '1988',
      app_language: 'en-US',
      app_name: 'tiktok_web',
      browser_language: 'en-US',
      browser_name: 'Mozilla',
      browser_online: 'true',
      browser_platform: 'Win32',
      browser_version: '5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      cookie_enabled: 'true',
      device_id: generateDeviceId(),
      device_platform: 'web_pc',
      focus_state: 'true',
      from_page: 'user',
      history_len: '4',
      is_fullscreen: 'false',
      is_page_visible: 'true',
      language: 'en-US',
      os: 'windows',
      priority_region: '',
      referer: '',
      region: 'VN',
      screen_height: '1080',
      screen_width: '1920',
      sourceType: '54',
      tz_name: 'Asia/Ho_Chi_Minh',
      uniqueId,
      webcast_language: 'vi-VN',
    });
    const apiResp = await nativeHttp({
      url: `https://www.tiktok.com/api-live/user/room/?${params.toString()}`,
      method: 'GET',
      timeoutMs: 8000,
      headers: {
        'User-Agent': DESKTOP_UA,
        Accept: 'application/json, text/plain, */*',
        Referer: `https://www.tiktok.com/@${encodeURIComponent(uniqueId)}/live`,
        Cookie: 'tt-target-idc=useast1a',
      },
    });
    if (apiResp.status === 200 && apiResp.data) {
      const json = JSON.parse(apiResp.data);
      const status = json?.data?.user?.status ?? json?.data?.liveRoom?.status;
      if (status === 4) {
        throw new Error('TikTok báo tài khoản này CHƯA PHÁT LIVE! Hãy bật LIVE trước rồi bấm Kết nối nhé.');
      }
      const rid = json?.data?.user?.roomId || json?.data?.liveRoom?.roomId;
      if (rid && /^\d{10,25}$/.test(String(rid))) return String(rid);
    }
  } catch (e: any) {
    if (String(e?.message || '').includes('CHƯA PHÁT LIVE')) throw e;
  }

  // Nguồn 2: HTML trang @username/live
  try {
    const htmlResp = await nativeHttp({
      url: `https://www.tiktok.com/@${encodeURIComponent(uniqueId)}/live`,
      method: 'GET',
      timeoutMs: 8500,
      headers: {
        'User-Agent': DESKTOP_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8',
        Referer: 'https://www.tiktok.com/',
        Cookie: 'tt-target-idc=useast1a',
      },
    });
    if (htmlResp.status === 200 && htmlResp.data) {
      const genericRid = htmlResp.data.match(/"roomId"\s*:\s*"(\d{12,24})"/);
      if (genericRid?.[1]) return genericRid[1];
    }
  } catch {}

  throw new Error(
    `Không tìm thấy phòng LIVE của @${uniqueId}. Hãy kiểm tra đúng ID TikTok và chắc chắn tài khoản đang phát LIVE!`
  );
}

function scheduleMobileReconnect(why: string) {
  if (!wantMobileUser || reconnectTimer) return;
  const delay = Math.min(25_000, 3_500 * 2 ** Math.min(3, reconnectTries));
  reconnectTries++;
  mobileStatus = {
    ...mobileStatus,
    isConnected: false,
    isConnecting: false,
    error: `${why}. Tự kết nối lại sau ${Math.round(delay / 1000)}s...`,
  };
  emitToListeners('onStatus', mobileStatus);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (wantMobileUser) {
      void startMobileConnectionInternal(wantMobileUser).catch((err) => {
        scheduleMobileReconnect(err instanceof Error ? err.message : String(err));
      });
    }
  }, delay);
}

async function ensureWsListenersRegistered() {
  if (wsListenersAttached || !IS_CAPACITOR_ANDROID) return;
  wsListenersAttached = true;

  await DuagheNative.addListener('wsBinary', ({ base64 }) => {
    if (mobileStatus.roomId) void handleIncomingWsBinary(base64);
  });

  await DuagheNative.addListener('wsClose', () => {
    if (wsHeartbeatTimer) {
      clearInterval(wsHeartbeatTimer);
      wsHeartbeatTimer = null;
    }
    if (wantMobileUser && mobileStatus.isConnected) {
      scheduleMobileReconnect('Mạng di động chuyển đổi, mất kết nối tạm thời');
    }
  });

  await DuagheNative.addListener('wsError', ({ message }) => {
    if (wantMobileUser && mobileStatus.isConnected) {
      scheduleMobileReconnect(`Lỗi luồng mạng (${message || 'WebSocket'})`);
    }
  });
}

async function startMobileConnectionInternal(cleanUser: string): Promise<{ roomId: string }> {
  if (!IS_CAPACITOR_ANDROID) {
    const r = await fetch('/api/tiktok/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: cleanUser }),
    }).then((x) => x.json());
    if (!r.success) throw new Error(r.error || 'Không kết nối được phòng Live');
    mobileStatus = {
      isConnected: true,
      isConnecting: false,
      username: cleanUser,
      roomId: r.roomId || 'preview',
      viewerCount: 1,
      totalLikes: 0,
      stages: 1,
      error: '',
    };
    emitToListeners('onStatus', mobileStatus);
    return { roomId: mobileStatus.roomId };
  }

  const myToken = ++activeSessionToken;
  await closeNativeWsCleanly();
  await ensureWsListenersRegistered();
  streakCounts.clear();

  mobileStatus = {
    isConnected: false,
    isConnecting: true,
    username: cleanUser,
    roomId: '',
    viewerCount: 0,
    totalLikes: 0,
    stages: 1,
    error: '',
  };
  emitToListeners('onStatus', mobileStatus);

  const roomId = await resolveTikTokRoomId(cleanUser);
  if (myToken !== activeSessionToken) return { roomId };

  const signUrl = `https://tiktok.eulerstream.com/webcast/fetch?client=ttlive-node&room_id=${encodeURIComponent(
    roomId
  )}&client_enter=true&platform=web&user_agent=${encodeURIComponent(DESKTOP_UA)}`;

  const signResp = await nativeHttp({
    url: signUrl,
    method: 'GET',
    responseType: 'base64',
    timeoutMs: 12000,
    headers: {
      Accept: 'application/protobuf,application/json',
      'User-Agent': 'tiktok-live-connector/2.1.0 win32',
    },
  });

  if (signResp.status === 429) {
    throw new Error('Mạng hiện tại kết nối lại quá nhanh, vui lòng chờ 15 giây rồi bấm Kết nối lại nhé.');
  }
  if (signResp.status !== 200 || !signResp.data) {
    throw new Error(`Không lấy được luồng phòng Live (Mã ${signResp.status}). Hãy kiểm tra @${cleanUser} đang LIVE.`);
  }

  const rawSetCookie = signResp.headers?.['x-set-tt-cookie'] || '';
  const finalRoomId = signResp.headers?.['x-room-id'] || roomId;
  const cookieHeader = normalizeCookiesHeader(rawSetCookie);

  const initialFetch = ProtoMessageFetchResult.decode(base64ToUint8Array(signResp.data));
  if (!initialFetch.wsUrl || !initialFetch.cursor) {
    throw new Error('Tài khoản này vừa tắt LIVE hoặc chưa mở công khai phòng Live.');
  }
  // Xử lý ngay batch tin nhắn chào phòng ban đầu nếu có
  processFetchResultBatch(initialFetch);

  const wsParams = new URLSearchParams({
    version_code: '180800',
    aid: '1988',
    app_language: 'vi-VN',
    app_name: 'tiktok_web',
    browser_platform: 'Win32',
    browser_language: 'vi-VN',
    browser_name: 'Mozilla',
    browser_version: '5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0',
    browser_online: 'true',
    cookie_enabled: 'true',
    tz_name: 'Asia/Ho_Chi_Minh',
    device_platform: 'web',
    identity: 'audience',
    live_id: '12',
    webcast_language: 'vi-VN',
    ws_direct: '0',
    sup_ws_ds_opt: '1',
    update_version_code: '2.0.0',
    did_rule: '3',
    screen_height: '1080',
    screen_width: '1920',
    heartbeat_duration: '0',
    resp_content_type: 'protobuf',
    history_comment_count: '6',
    client_enter: '1',
    last_rtt: '125',
    compress: 'gzip',
    room_id: finalRoomId,
    internal_ext: initialFetch.internalExt || '',
    cursor: initialFetch.cursor,
  });

  for (const [k, v] of Object.entries(initialFetch.wsParams || {})) {
    if (v) wsParams.set(k, String(v));
  }

  const fullWsUrl = `${initialFetch.wsUrl}?${wsParams.toString()}&version_code=270000`;

  await DuagheNative.wsConnect({
    url: fullWsUrl,
    headers: {
      'User-Agent': DESKTOP_UA,
      Origin: 'https://www.tiktok.com',
      Cookie: cookieHeader,
    },
  });

  if (myToken !== activeSessionToken) return { roomId: finalRoomId };

  wsSeqId = 1;
  const enterBytes = WebcastImEnterRoomMessage.encode({
    roomId: finalRoomId,
    roomTag: '',
    liveRegion: '',
    liveId: '12',
    identity: 'audience',
    cursor: '',
    accountType: '0',
    enterUniqueId: generateUniqId(),
    filterWelcomeMsg: '0',
    isAnchorContinueKeepMsg: false,
  }).finish();

  await sendPushFrame({
    payloadEncoding: 'pb',
    payloadType: 'im_enter_room',
    payload: enterBytes,
  });

  wsHeartbeatTimer = setInterval(() => {
    const hbBytes = HeartbeatMessage.encode({
      roomId: finalRoomId,
      sendPacketSeqId: String(wsSeqId++),
    }).finish();
    void sendPushFrame({
      payloadEncoding: 'pb',
      payloadType: 'hb',
      payload: hbBytes,
    });
  }, 10_000);

  reconnectTries = 0;
  mobileStatus = {
    isConnected: true,
    isConnecting: false,
    username: cleanUser,
    roomId: finalRoomId,
    viewerCount: mobileStatus.viewerCount,
    totalLikes: mobileStatus.totalLikes,
    stages: 1,
    error: '',
  };
  emitToListeners('onStatus', mobileStatus);
  return { roomId: finalRoomId };
}

export async function connectMobileTikTokRoom(rawUsername: string): Promise<{
  success: boolean;
  roomId?: string;
  error?: string;
}> {
  const cleanUser = String(rawUsername || '')
    .replace('https://www.tiktok.com/', '')
    .replace('/live', '')
    .replace(/^@/, '')
    .trim();

  if (!cleanUser) {
    return { success: false, error: 'Vui lòng nhập @username tài khoản TikTok đang LIVE!' };
  }

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  reconnectTries = 0;
  wantMobileUser = cleanUser;

  try {
    const { roomId } = await startMobileConnectionInternal(cleanUser);
    return { success: true, roomId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    mobileStatus = {
      ...mobileStatus,
      isConnected: false,
      isConnecting: false,
      error: msg,
    };
    emitToListeners('onStatus', mobileStatus);
    return { success: false, error: msg };
  }
}

export async function disconnectMobileTikTokRoom(): Promise<void> {
  wantMobileUser = '';
  activeSessionToken++;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  await closeNativeWsCleanly();
  mobileStatus = {
    isConnected: false,
    isConnecting: false,
    username: '',
    roomId: '',
    viewerCount: 0,
    totalLikes: 0,
    stages: 1,
    error: '',
  };
  emitToListeners('onStatus', mobileStatus);
}
