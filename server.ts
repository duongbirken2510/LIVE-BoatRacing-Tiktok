/**
 * Server trung tâm của LIVE-BOAT RACING TIKTOK v2.1 (Phát triển & Nâng cấp: Duong Birken — https://duongbirken.deta.vn).
 *
 * - Kết nối phòng LIVE TikTok (tiktok-live-connector 2.1.0, cờ Free-Tier chống lỗi Euler Business & UserOffline ảo) + tự kết nối lại 24/7
 * - Nhúng trực tiếp AI Voice VieNeu-TTS v3 Turbo (ONNX INT8, 25 giọng Việt + "Adam bựa") qua stdio pipe + vá chuẩn WAV 44-byte header cho WebAudio
 * - Dự phòng đa tầng song ngữ (VI / EN): VieNeu-TTS -> Microsoft Edge Neural TTS <-> Google TTS (tw-ob / gtx) + SSD Disk Cache (data/tts-disk-cache/)
 * - Bộ nhớ đệm Avatar Bất Tử (data/avatar-cache/<sha1(pathname)>.img) sống qua 48h hết hạn chữ ký TikTok + tự làm mới khách quen
 * - System Tray Guardian v2 (/api/system/tray-ping) + 1-Click In-App Hot-Patch OTA (/api/app/version & /api/app/self-update)
 */
import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import os from 'os';
import http from 'http';
import crypto from 'crypto';
import { spawn, execSync, type ChildProcessByStdio } from 'child_process';
import type { Readable, Writable } from 'stream';
import { fileURLToPath } from 'url';
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import {
  extractTikTokAvatarUrl,
  extractTikTokGiftMeta,
  extractTikTokLikeCounts,
  extractTikTokNickname,
  extractTikTokRawAvatarUrl,
  extractTikTokUserId,
  extractTikTokViewerCount,
  isAllowedTikTokAvatarHost,
} from './src/live/tiktokUserExtractor.js';
import { sanitizeViewerNickname } from './src/live/bannedWords.js';
import { isSyntheticTestAccount } from './src/live/names.js';
import { createCommunityLicenseManager } from './src/server/communityLicense.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
export const APP_CODE = 'live-boat-racing';
export const APP_VERSION = '2.2.0';
const BASE_PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3010;
let actualPort = BASE_PORT;

const TTS_VOICE_M = process.env.TTS_VOICE || 'vi-VN-NamMinhNeural';
const TTS_VOICE_F = process.env.TTS_VOICE_F || 'vi-VN-HoaiMyNeural';
const TTS_VOICE_EN_M = 'en-US-GuyNeural';
const TTS_VOICE_EN_F = 'en-US-JennyNeural';
const TTS_PITCH = process.env.TTS_PITCH || '-4%';

// Chặn DNS rebinding: chỉ nhận truy cập từ máy cục bộ (localhost / 127.0.0.1 / lvh.me / *.lvh.me)
const hostOk = (h?: string) => {
  if (!h) return false;
  const clean = h.replace(/:\d+$/, '').toLowerCase();
  return clean === 'localhost' || clean === '127.0.0.1' || clean === 'lvh.me' || clean.endsWith('.lvh.me');
};

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (!hostOk(req.headers.host) || (origin && !hostOk(origin.replace(/^https?:\/\//, '')))) {
    return res.status(403).end();
  }
  next();
});

app.use(express.json({ limit: '1mb' }));

function resolveStaticFile(relPath: string): string | null {
  for (const base of [__dirname, process.cwd()]) {
    const candidate = path.join(base, relPath);
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    } catch {}
  }
  return null;
}

app.get('/favicon.ico', (_req, res) => {
  const p =
    resolveStaticFile(path.join('public', 'favicon.ico')) ||
    resolveStaticFile(path.join('public', 'assets', 'app-icon.ico')) ||
    resolveStaticFile(path.join('dist', 'favicon.ico'));
  if (!p) return res.status(204).end();
  res.setHeader('Content-Type', 'image/x-icon');
  res.send(fs.readFileSync(p));
});

app.get('/assets/:file', (req, res, next) => {
  const safeName = path.basename(String(req.params.file || ''));
  const p =
    resolveStaticFile(path.join('public', 'assets', safeName)) ||
    resolveStaticFile(path.join('dist', 'assets', safeName));
  if (!p) return next();
  const ext = path.extname(p).toLowerCase();
  const mime =
    ext === '.png'
      ? 'image/png'
      : ext === '.ico'
        ? 'image/x-icon'
        : ext === '.svg'
          ? 'image/svg+xml'
          : ext === '.webp'
            ? 'image/webp'
            : ext === '.jpg' || ext === '.jpeg'
              ? 'image/jpeg'
              : ext === '.js'
                ? 'application/javascript; charset=utf-8'
                : ext === '.css'
                  ? 'text/css; charset=utf-8'
                  : 'application/octet-stream';
  res.setHeader('Content-Type', mime);
  res.send(fs.readFileSync(p));
});

for (const base of [__dirname, process.cwd()]) {
  const pubAssets = path.join(base, 'public', 'assets');
  if (fs.existsSync(pubAssets)) {
    app.use('/assets', express.static(pubAssets));
    break;
  }
}

// ---------- Cài đặt bền vững ----------
export interface CaiDatServer {
  tieuDe: string;
  tieuDePhu: string;
  duaSec: number;
  anQua: boolean;
  choDoiGhe: boolean;
  botSimEnabled: boolean;
  wishVoiceEnabled: boolean;
  liveLang: 'vi' | 'en';
  musicVol: number;
  sfxVol: number;
  mcVol: number;
}

interface SettingsFile {
  channelName?: string;
  tiktokUser?: string;
  vieneuVoice?: string;
  tieuDe?: string;
  tieuDePhu?: string;
  duaSec?: number;
  anQua?: boolean;
  choDoiGhe?: boolean;
  botSimEnabled?: boolean;
  wishVoiceEnabled?: boolean;
  liveLang?: 'vi' | 'en';
  musicVol?: number;
  sfxVol?: number;
  mcVol?: number;
}

const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const SETTINGS_FILE = path.join(__dirname, 'settings.json');

// ---------- Cổng Kích Hoạt SĐT Zalo Bản Cộng Đồng Vĩnh Viễn (0đ) ----------
const communityLicense = createCommunityLicenseManager(DATA_DIR);

app.get('/api/community/status', (_req, res) => {
  res.json(communityLicense.getStatusPayload());
});

app.post('/api/community/activate', async (req, res) => {
  try {
    const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const tiktok = typeof req.body?.tiktok === 'string' ? req.body.tiktok : '';
    const result = await communityLicense.activateWithPhone(phone, tiktok);
    if (!result.ok) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ ok: false, error: (err as Error).message || 'Lỗi kích hoạt bản cộng đồng.' });
  }
});

// Quy tắc chặn route an toàn tuyệt đối cho sóng LIVE:
// - CHỈ redirect 302 -> /activate khi truy cập Bàn Điều Khiển Admin (GET /) mà chưa kích hoạt.
// - TUYỆT ĐỐI KHÔNG chặn /?view=stage, /stage, /activate, /api/*, /assets/*, /huong-dan.
app.use((req, res, next) => {
  if (req.method === 'GET' && req.path === '/') {
    const viewParam = String(req.query.view || '').trim().toLowerCase();
    if (viewParam !== 'stage' && !communityLicense.isActivated()) {
      return res.redirect(302, '/activate');
    }
  }
  next();
});
let wantUser = '';
let lastRateControl: { action: string; text: string } | null = null;
let lastNameControl: { action: string; text: string } | null = null;
let settings: SettingsFile = {};

try {
  settings = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
  if (typeof settings.channelName === 'string' && settings.channelName.trim()) {
    lastNameControl = { action: 'setName', text: settings.channelName.trim() };
  }
  if (typeof settings.tiktokUser === 'string') wantUser = settings.tiktokUser;
} catch {
  // chưa có settings.json
}

const saveSettings = (patch: Partial<SettingsFile>) => {
  settings = { ...settings, ...patch };
  try {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
  } catch (err) {
    console.error('Không lưu được settings.json:', err);
  }
};

const clampNum = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};

const caiDat = (): CaiDatServer => ({
  tieuDe: settings.tieuDe ?? '',
  tieuDePhu: settings.tieuDePhu ?? '',
  duaSec: clampNum(settings.duaSec, 60, 360, 150),
  anQua: Boolean(settings.anQua ?? false),
  choDoiGhe: settings.choDoiGhe !== undefined ? Boolean(settings.choDoiGhe) : true,
  botSimEnabled: Boolean(settings.botSimEnabled ?? false),
  wishVoiceEnabled: settings.wishVoiceEnabled !== undefined ? Boolean(settings.wishVoiceEnabled) : true,
  liveLang: settings.liveLang === 'en' ? 'en' : 'vi',
  musicVol: clampNum(settings.musicVol, 0, 100, 22),
  sfxVol: clampNum(settings.sfxVol, 0, 100, 35),
  mcVol: clampNum(settings.mcVol, 0, 100, 100),
});

// ---------- SSE & System Tray Guardian v2 ----------
interface LiveStats {
  isConnected: boolean;
  isConnecting: boolean;
  username: string;
  roomId: string;
  viewerCount: number;
  totalLikes: number;
  port: number;
  stages: number;
  error?: string;
}

const emptyStats = (): LiveStats => ({
  isConnected: false,
  isConnecting: false,
  username: '',
  roomId: '',
  viewerCount: 0,
  totalLikes: 0,
  port: actualPort,
  stages: 0,
  error: '',
});

let liveStats = emptyStats();
let sseClients: express.Response[] = [];
let stageIds: string[] = [];
let adminSseCount = 0;
let lastAdminCloseSeq = 0;
let adminCloseTimer: ReturnType<typeof setTimeout> | null = null;
let isShuttingDownServer = false;

const speakerInfo = () => ({ id: stageIds[stageIds.length - 1] ?? null, count: stageIds.length });
const announceSpeaker = () => {
  liveStats.stages = stageIds.length;
  broadcast('speaker', speakerInfo());
  broadcast('status', liveStats);
};
let activeConn: InstanceType<typeof TikTokLiveConnection> | null = null;

function broadcast(eventType: string, data: unknown) {
  const payload = `event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      // trình duyệt đã đóng
    }
  }
}

app.get('/api/system/tray-ping', (_req, res) => {
  res.json({
    ok: true,
    port: actualPort,
    version: APP_VERSION,
    adminCount: adminSseCount,
    stages: stageIds.length,
    closeSeq: lastAdminCloseSeq,
  });
});

app.post('/api/system/tray-ping', (_req, res) => {
  lastAdminCloseSeq++;
  res.json({ ok: true, closeSeq: lastAdminCloseSeq });
});

app.get('/api/tiktok/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  liveStats.port = actualPort;
  liveStats.stages = stageIds.length;
  res.write(`event: status\ndata: ${JSON.stringify(liveStats)}\n\n`);
  res.write(`event: caiDat\ndata: ${JSON.stringify(caiDat())}\n\n`);
  res.write(`event: vieneu\ndata: ${JSON.stringify(getVieneuStatus())}\n\n`);
  if (lastRateControl) res.write(`event: control\ndata: ${JSON.stringify(lastRateControl)}\n\n`);
  if (lastNameControl) res.write(`event: control\ndata: ${JSON.stringify(lastNameControl)}\n\n`);
  sseClients.push(res);

  const stageId = typeof req.query.stage === 'string' ? req.query.stage.slice(0, 40) : '';
  if (stageId) {
    stageIds = [...stageIds.filter((x) => x !== stageId), stageId];
    announceSpeaker();
  } else {
    adminSseCount++;
    if (adminCloseTimer) {
      clearTimeout(adminCloseTimer);
      adminCloseTimer = null;
    }
    res.write(`event: speaker\ndata: ${JSON.stringify(speakerInfo())}\n\n`);
  }

  const heartbeat = setInterval(() => {
    try {
      res.write(': keep-alive\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients = sseClients.filter((c) => c !== res);
    if (stageId) {
      stageIds = stageIds.filter((x) => x !== stageId);
      announceSpeaker();
    } else {
      adminSseCount = Math.max(0, adminSseCount - 1);
      if (adminSseCount === 0 && !isShuttingDownServer) {
        if (adminCloseTimer) clearTimeout(adminCloseTimer);
        adminCloseTimer = setTimeout(() => {
          if (adminSseCount === 0 && !isShuttingDownServer) {
            lastAdminCloseSeq++;
          }
        }, 850);
      }
    }
  });
});

app.get('/api/tiktok/status', (_req, res) => {
  liveStats.port = actualPort;
  liveStats.stages = stageIds.length;
  res.json({ success: true, data: liveStats });
});

// ---------- Immortal Persistent Avatar Disk Cache (data/avatar-cache/<sha1(pathname)>.img) ----------
const AVATAR_CACHE_DIR = path.join(DATA_DIR, 'avatar-cache');
try {
  fs.mkdirSync(AVATAR_CACHE_DIR, { recursive: true });
} catch {}

const avatarRamCache = new Map<string, { buf: Buffer; mime: string; ts: number }>();

function detectImageMime(buf: Buffer, fallback = 'image/jpeg'): string {
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (buf.length >= 6 && buf.toString('ascii', 0, 3) === 'GIF') {
    return 'image/gif';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  return fallback;
}

function avatarPathnameHash(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.pathname.toLowerCase().endsWith('.heic')) return null;
    return crypto.createHash('sha1').update(parsed.pathname).digest('hex');
  } catch {
    return null;
  }
}

let avatarPruneCounter = 0;
function pruneAvatarDiskCacheIfNeeded() {
  avatarPruneCounter++;
  if (avatarPruneCounter % 80 !== 0) return;
  try {
    const files = fs
      .readdirSync(AVATAR_CACHE_DIR)
      .filter((f) => f.endsWith('.img'))
      .map((name) => {
        const full = path.join(AVATAR_CACHE_DIR, name);
        return { full, mtimeMs: fs.statSync(full).mtimeMs };
      });
    if (files.length > 1200) {
      files.sort((a, b) => b.mtimeMs - a.mtimeMs);
      for (const old of files.slice(900)) {
        try {
          fs.unlinkSync(old.full);
        } catch {}
      }
    }
  } catch {}
}

async function resolveOrFetchAvatar(rawUrl: string): Promise<{ buf: Buffer; mime: string } | null> {
  let targetUrl = rawUrl;
  if (targetUrl.startsWith('/api/avatar-proxy')) {
    try {
      const q = new URL(targetUrl, 'http://localhost').searchParams.get('url') || '';
      if (q) targetUrl = q;
    } catch {}
  }
  if (!isAllowedTikTokAvatarHost(targetUrl)) return null;
  const key = avatarPathnameHash(targetUrl);
  if (!key) return null;

  // 1. RAM LRU (0ms)
  const ramHit = avatarRamCache.get(key);
  if (ramHit) return { buf: ramHit.buf, mime: ramHit.mime };

  // 2. Disk Cache (<1ms, sống bất tử ngay cả khi x-expires của TikTok hết hạn sau 48h!)
  const diskPath = path.join(AVATAR_CACHE_DIR, `${key}.img`);
  try {
    if (fs.existsSync(diskPath)) {
      const buf = fs.readFileSync(diskPath);
      if (buf.length > 120) {
        const mime = detectImageMime(buf);
        avatarRamCache.set(key, { buf, mime, ts: Date.now() });
        if (avatarRamCache.size > 260) avatarRamCache.delete(avatarRamCache.keys().next().value!);
        return { buf, mime };
      }
    }
  } catch {}

  // 3. Upstream Fetch
  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        Accept: 'image/webp,image/jpeg,image/png,*/*;q=0.5',
        Referer: 'https://www.tiktok.com/',
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!upstream.ok) return null;
    const ct = upstream.headers.get('Content-Type') || 'image/jpeg';
    if (!ct.startsWith('image/') || ct.includes('heic')) return null;
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length <= 120) return null;
    const mime = detectImageMime(buf, ct.split(';')[0].trim());

    avatarRamCache.set(key, { buf, mime, ts: Date.now() });
    if (avatarRamCache.size > 260) avatarRamCache.delete(avatarRamCache.keys().next().value!);
    try {
      fs.writeFileSync(diskPath, buf);
      pruneAvatarDiskCacheIfNeeded();
    } catch {}
    return { buf, mime };
  } catch {
    return null;
  }
}

function warmAvatarUrlToDisk(urlOrProxy?: string) {
  if (!urlOrProxy) return;
  void resolveOrFetchAvatar(urlOrProxy).catch(() => {});
}

app.get('/api/avatar-proxy', async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  const rawUrl = String(req.query.url || '').trim();
  const found = await resolveOrFetchAvatar(rawUrl);
  if (!found) return res.status(204).end();
  res.setHeader('Content-Type', found.mime);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.send(found.buf);
});

// ---------- Đọc dữ liệu TikTok + Tự làm mới hồ sơ khách quen ----------
const userOf = (data: any) => extractTikTokUserId(data);
const nickOf = (data: any) => sanitizeViewerNickname(extractTikTokNickname(data, 'Tay chèo'), 'Tay chèo');
const avatarOf = (data: any) => {
  const raw = extractTikTokRawAvatarUrl(data);
  if (raw && raw.toLowerCase().includes('.heic')) return '';
  return extractTikTokAvatarUrl(data, true);
};

// ---------- Tự kết nối lại ----------
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectTries = 0;
function scheduleReconnect(why: string) {
  if (!wantUser || reconnectTimer) return;
  const delay = Math.min(60_000, 4_000 * 2 ** Math.min(4, reconnectTries));
  reconnectTries++;
  console.log(`[TikTok] ${why}. Tự kết nối lại @${wantUser} sau ${Math.round(delay / 1000)} giây`);
  liveStats = {
    ...liveStats,
    isConnected: false,
    isConnecting: false,
    port: actualPort,
    stages: stageIds.length,
    error: `${why}. Tự kết nối lại sau ${Math.round(delay / 1000)} giây`,
  };
  broadcast('status', liveStats);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectTikTok(wantUser).catch((err) =>
      scheduleReconnect(`Chưa kết nối lại được (${err instanceof Error ? err.message : err})`)
    );
  }, delay);
}

const stopReconnect = () => {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  reconnectTries = 0;
};

app.post('/api/tiktok/connect', async (req, res) => {
  const cleanUser = String(req.body?.username || '')
    .replace('https://www.tiktok.com/', '')
    .replace('/live', '')
    .replace(/^@/, '')
    .trim();
  if (!cleanUser) return res.status(400).json({ success: false, error: 'Chưa nhập username TikTok' });
  stopReconnect();
  wantUser = cleanUser;
  saveSettings({ tiktokUser: cleanUser });
  try {
    const state = await connectTikTok(cleanUser);
    return res.json({ success: true, roomId: state?.roomId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    scheduleReconnect(`Không kết nối được: ${msg}`);
    return res.status(400).json({
      success: false,
      error: `Không kết nối được @${cleanUser}: ${msg}. Tài khoản phải đang LIVE trên TikTok. Server sẽ tự thử lại.`,
    });
  }
});

async function connectTikTok(cleanUser: string) {
  if (activeConn) {
    try {
      activeConn.disconnect();
    } catch {
      // bỏ qua
    }
    activeConn = null;
  }

  liveStats = { ...emptyStats(), isConnecting: true, username: cleanUser, stages: stageIds.length };
  broadcast('status', liveStats);

  // Cờ chuẩn Free-Tier cho tiktok-live-connector 2.1.0:
  // - enableExtendedGiftInfo: false (tránh gọi endpoint trả phí Euler Business)
  // - fetchRoomInfoOnConnect: false (tránh lỗi UserOfflineError giả khi kênh đang LIVE)
  // - processInitialData: false (tránh đọc lại comment cũ từ nhiều phút trước)
  const conn = new TikTokLiveConnection(cleanUser, {
    processInitialData: false,
    fetchRoomInfoOnConnect: false,
    enableExtendedGiftInfo: false,
  });

  conn.on(ControlEvent.CONNECTED, (state: { roomId?: string }) => {
    console.log(`[TikTok] Đã kết nối @${cleanUser}, room ${state?.roomId}`);
    liveStats = {
      ...liveStats,
      isConnected: true,
      isConnecting: false,
      roomId: state?.roomId || '',
      port: actualPort,
      stages: stageIds.length,
      error: '',
    };
    broadcast('status', liveStats);
    reconnectTries = 0;
  });

  conn.on(ControlEvent.DISCONNECTED, () => {
    console.log(`[TikTok] Mất kết nối @${cleanUser}`);
    if (activeConn !== conn) return;
    liveStats = { ...liveStats, isConnected: false, isConnecting: false, port: actualPort, stages: stageIds.length };
    broadcast('status', liveStats);
    scheduleReconnect('Mất kết nối TikTok');
  });

  conn.on(WebcastEvent.STREAM_END, () => {
    if (activeConn !== conn) return;
    liveStats = {
      ...liveStats,
      isConnected: false,
      isConnecting: false,
      port: actualPort,
      stages: stageIds.length,
      error: 'Phiên live đã kết thúc',
    };
    broadcast('status', liveStats);
    scheduleReconnect('Phiên live đã kết thúc');
  });

  conn.on(WebcastEvent.CHAT, (data: any) => {
    const rawCreate = Number(data?.common?.createTime) || 0;
    const createTime = rawCreate > 0 && rawCreate < 1e11 ? rawCreate * 1000 : rawCreate || Date.now();
    const username = userOf(data);
    const nickname = nickOf(data);
    const avatar = avatarOf(data);
    refreshReturningRowerInRam(username, nickname, avatar);
    broadcast('chat', {
      username,
      nickname,
      comment: data?.comment ?? data?.content ?? '',
      avatar,
      timestamp: Date.now(),
      createTime,
    });
  });

  const streakCounts = new Map<string, number>();
  conn.on(WebcastEvent.GIFT, (data: any) => {
    const username = userOf(data);
    const nickname = nickOf(data);
    const avatar = avatarOf(data);
    refreshReturningRowerInRam(username, nickname, avatar);
    const meta = extractTikTokGiftMeta(data);
    const key = `${username}_${meta.giftId}`;
    const delta = meta.repeatCount - (streakCounts.get(key) || 0);
    if (meta.isStreakable && !meta.repeatEnd) streakCounts.set(key, meta.repeatCount);
    else streakCounts.delete(key);
    if (delta <= 0) return;

    broadcast('gift', {
      username,
      nickname,
      giftName: meta.giftName,
      giftId: meta.giftId,
      diamondCount: meta.diamondCount,
      repeatCount: delta,
      avatar,
      timestamp: Date.now(),
    });
  });

  conn.on(WebcastEvent.MEMBER, (data: any) => {
    const username = userOf(data);
    const nickname = nickOf(data);
    const avatar = avatarOf(data);
    refreshReturningRowerInRam(username, nickname, avatar);
    broadcast('member', { username, nickname, avatar, timestamp: Date.now() });
  });

  conn.on(WebcastEvent.FOLLOW, (data: any) => {
    const username = userOf(data);
    const nickname = nickOf(data);
    const avatar = avatarOf(data);
    refreshReturningRowerInRam(username, nickname, avatar);
    broadcast('follow', { username, nickname, avatar, timestamp: Date.now() });
  });

  conn.on(WebcastEvent.SHARE, (data: any) => {
    const username = userOf(data);
    const nickname = nickOf(data);
    const avatar = avatarOf(data);
    refreshReturningRowerInRam(username, nickname, avatar);
    broadcast('share', { username, nickname, avatar, timestamp: Date.now() });
  });

  conn.on(WebcastEvent.ROOM_USER, (data: any) => {
    const viewerCount = extractTikTokViewerCount(data);
    if (viewerCount !== null) {
      liveStats.viewerCount = viewerCount;
      broadcast('roomUser', { viewerCount });
    }
  });

  conn.on(WebcastEvent.LIKE, (data: any) => {
    const { likeCount, totalLikes } = extractTikTokLikeCounts(data, liveStats.totalLikes);
    liveStats.totalLikes = totalLikes;
    const username = userOf(data);
    const nickname = nickOf(data);
    const avatar = avatarOf(data);
    refreshReturningRowerInRam(username, nickname, avatar);
    broadcast('like', {
      username,
      nickname,
      avatar,
      likeCount,
      totalLikes: liveStats.totalLikes,
    });
  });

  conn.on(ControlEvent.ERROR, (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[TikTok] Lỗi @${cleanUser}:`, msg);
    liveStats.error = msg;
    broadcast('status', liveStats);
  });

  activeConn = conn;

  let connectTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      conn.connect(),
      new Promise<never>((_, reject) => {
        connectTimer = setTimeout(() => reject(new Error('quá 30 giây không vào được phòng live')), 30_000);
      }),
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    liveStats = { ...liveStats, isConnected: false, isConnecting: false, port: actualPort, stages: stageIds.length, error: msg };
    broadcast('status', liveStats);
    if (activeConn === conn) {
      try {
        conn.disconnect();
      } catch {}
      activeConn = null;
    }
    throw err;
  } finally {
    clearTimeout(connectTimer);
  }
}

app.post('/api/tiktok/disconnect', (_req, res) => {
  stopReconnect();
  wantUser = '';
  saveSettings({ tiktokUser: '' });
  try {
    activeConn?.disconnect();
  } catch {}
  activeConn = null;
  liveStats = { ...emptyStats(), stages: stageIds.length };
  broadcast('status', liveStats);
  res.json({ success: true });
});

function handleGracefulShutdown(_req: express.Request, res: express.Response) {
  isShuttingDownServer = true;
  stopReconnect();
  wantUser = '';
  try {
    activeConn?.disconnect();
  } catch {}
  res.json({ success: true });
  setTimeout(() => {
    cleanupWorker();
    process.exit(0);
  }, 350);
}

app.post('/api/shutdown', handleGracefulShutdown);
app.post('/api/system/shutdown', handleGracefulShutdown);
app.post('/api/server/shutdown', handleGracefulShutdown);

// ---------- Lệnh điều khiển ----------
const CONTROL_ACTIONS = ['speak', 'setRate', 'reset', 'setName', 'setVoice', 'custom'];
app.post('/api/control', (req, res) => {
  const { action, text } = req.body || {};
  if (!CONTROL_ACTIONS.includes(action)) return res.status(400).json({ success: false, error: 'Lệnh không hợp lệ' });
  if (action === 'speak' && (typeof text !== 'string' || !text.trim())) {
    return res.status(400).json({ success: false, error: 'Chưa nhập nội dung cần đọc' });
  }
  const payload = { action, text: typeof text === 'string' ? text.trim().slice(0, 1000) : undefined };
  if (action === 'setRate' && payload.text) lastRateControl = { action, text: payload.text };
  if (action === 'setName') {
    const name = (payload.text || '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 40);
    if (!name) return res.status(400).json({ success: false, error: 'Chưa nhập tên kênh' });
    payload.text = name;
    lastNameControl = { action, text: name };
    saveSettings({ channelName: name });
  }
  broadcast('control', payload);
  res.json({ success: true, pages: sseClients.length });
});

// ---------- Giả lập sự kiện ----------
const TEST_EVENTS = ['chat', 'gift', 'member', 'follow', 'share', 'like'];
app.post('/api/test/emit', (req, res) => {
  const { type, data } = req.body || {};
  if (!TEST_EVENTS.includes(type)) return res.status(400).json({ success: false, error: 'Loại sự kiện không hợp lệ' });
  const event = { timestamp: Date.now(), avatar: '', ...(data || {}) };
  if (typeof event.nickname === 'string') {
    event.nickname = sanitizeViewerNickname(event.nickname, 'Tay chèo');
  }
  if (type === 'like') {
    liveStats.totalLikes += Number(event.likeCount) || 1;
    event.totalLikes = liveStats.totalLikes;
  }
  broadcast(type, event);
  res.json({ success: true });
});

// ---------- Cài đặt Game & Âm thanh ----------
app.get('/api/cai-dat', (_req, res) => res.json(caiDat()));
app.post('/api/cai-dat', (req, res) => {
  const b = req.body || {};
  const sach = (x: unknown, max = 24) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, max) : undefined);
  const patch: Partial<SettingsFile> = {};
  const tieuDe = sach(b.tieuDe, 24);
  const tieuDePhu = sach(b.tieuDePhu, 18);
  if (tieuDe !== undefined) patch.tieuDe = tieuDe;
  if (tieuDePhu !== undefined) patch.tieuDePhu = tieuDePhu;
  if (b.duaSec !== undefined) patch.duaSec = clampNum(b.duaSec, 60, 360, 150);
  if (b.anQua !== undefined) patch.anQua = Boolean(b.anQua);
  if (b.choDoiGhe !== undefined) patch.choDoiGhe = Boolean(b.choDoiGhe);
  if (b.botSimEnabled !== undefined) patch.botSimEnabled = Boolean(b.botSimEnabled);
  if (b.wishVoiceEnabled !== undefined) patch.wishVoiceEnabled = Boolean(b.wishVoiceEnabled);
  if (b.liveLang === 'vi' || b.liveLang === 'en') patch.liveLang = b.liveLang;
  if (b.musicVol !== undefined) patch.musicVol = clampNum(b.musicVol, 0, 100, 22);
  if (b.sfxVol !== undefined) patch.sfxVol = clampNum(b.sfxVol, 0, 100, 35);
  if (b.mcVol !== undefined) patch.mcVol = clampNum(b.mcVol, 0, 100, 100);
  saveSettings(patch);
  const next = caiDat();
  broadcast('caiDat', next);
  res.json({ success: true, ...next });
});

app.post('/api/game/state', (req, res) => {
  broadcast('gamestate', req.body || {});
  res.json({ success: true });
});

// ---------- Bảng Vàng Tỉnh Hôm Nay + Tuần Này ----------
const BANG_FILE = path.join(DATA_DIR, 'bang-vang.json');
type BangVang = {
  ngay: string;
  thang: Record<string, number>;
  tuan: string;
  thangTuan: Record<string, number>;
};

const fmtYmd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const homNay = (d = new Date()) => fmtYmd(d);
const dauTuan = (d = new Date()) => {
  const c = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = c.getDay() || 7;
  c.setDate(c.getDate() - (day - 1));
  return fmtYmd(c);
};

function docBang(): BangVang {
  const nay = homNay();
  const tn = dauTuan();
  try {
    const raw = JSON.parse(fs.readFileSync(BANG_FILE, 'utf8')) as Partial<BangVang>;
    return {
      ngay: nay,
      thang: raw.ngay === nay && raw.thang ? raw.thang : {},
      tuan: tn,
      thangTuan: raw.tuan === tn && raw.thangTuan ? raw.thangTuan : {},
    };
  } catch {
    return { ngay: nay, thang: {}, tuan: tn, thangTuan: {} };
  }
}

app.get('/api/bang-vang', (_req, res) => res.json(docBang()));
app.post('/api/bang-vang', (req, res) => {
  const tinh = typeof req.body?.tinh === 'string' ? req.body.tinh.slice(0, 40) : '';
  if (!tinh) return res.status(400).json({ success: false });
  const b = docBang();
  b.thang[tinh] = (b.thang[tinh] ?? 0) + 1;
  b.thangTuan[tinh] = (b.thangTuan[tinh] ?? 0) + 1;
  try {
    fs.mkdirSync(path.dirname(BANG_FILE), { recursive: true });
    fs.writeFileSync(BANG_FILE, JSON.stringify(b, null, 2));
  } catch (err) {
    console.error('Không lưu được data/bang-vang.json:', err);
  }
  res.json(b);
});

// ---------- Hồ sơ Cấp bậc Tay Chèo Trọn Đời + Immortal Avatar Pre-Warm (data/tay-cheo.json) ----------
const TAY_CHEO_FILE = path.join(DATA_DIR, 'tay-cheo.json');
export interface HoSoTayCheo {
  name: string;
  avatar?: string;
  tinh: string;
  tongNhip: number;
  sacPhong: number;
  updatedAt: number;
}
let tayCheoMap: Record<string, HoSoTayCheo> = {};
try {
  tayCheoMap = JSON.parse(fs.readFileSync(TAY_CHEO_FILE, 'utf8')) || {};
} catch {
  tayCheoMap = {};
}

let tayCheoFlushTimer: ReturnType<typeof setTimeout> | null = null;
function luuTayCheo() {
  try {
    const entries = Object.entries(tayCheoMap);
    if (entries.length > 2500) {
      entries.sort((a, b) => b[1].tongNhip - a[1].tongNhip || b[1].updatedAt - a[1].updatedAt);
      tayCheoMap = Object.fromEntries(entries.slice(0, 2000));
    }
    fs.mkdirSync(path.dirname(TAY_CHEO_FILE), { recursive: true });
    fs.writeFileSync(TAY_CHEO_FILE, JSON.stringify(tayCheoMap));
  } catch (err) {
    console.error('Không lưu được data/tay-cheo.json:', err);
  }
}

function scheduleTayCheoDebouncedFlush() {
  if (tayCheoFlushTimer) return;
  tayCheoFlushTimer = setTimeout(() => {
    tayCheoFlushTimer = null;
    luuTayCheo();
  }, 3500);
}

function refreshReturningRowerInRam(uid: string, nickname: string, avatar: string) {
  if (!uid) return;
  const existing = tayCheoMap[uid];
  if (!existing) return;
  let changed = false;
  if (nickname && nickname !== 'Tay chèo' && nickname !== existing.name) {
    existing.name = nickname.slice(0, 40);
    changed = true;
  }
  if (avatar && avatar !== existing.avatar) {
    existing.avatar = avatar;
    warmAvatarUrlToDisk(avatar);
    changed = true;
  }
  if (changed) {
    existing.updatedAt = Date.now();
    scheduleTayCheoDebouncedFlush();
  }
}

function prewarmTopRowersAvatars() {
  const top = Object.values(tayCheoMap)
    .filter((x) => Boolean(x.avatar))
    .sort((a, b) => b.tongNhip - a.tongNhip)
    .slice(0, 60);
  for (const r of top) {
    warmAvatarUrlToDisk(r.avatar);
  }
}
setTimeout(prewarmTopRowersAvatars, 1500);

app.get('/api/tay-cheo', (_req, res) => {
  const entries = Object.entries(tayCheoMap);
  const hasReal = entries.some(([id, v]) => !isSyntheticTestAccount(id, v.name, v.avatar));
  if (!hasReal) return res.json(tayCheoMap);
  const filtered: Record<string, HoSoTayCheo> = {};
  for (const [id, v] of entries) {
    if (!isSyntheticTestAccount(id, v.name, v.avatar)) {
      filtered[id] = v;
    }
  }
  return res.json(filtered);
});

app.post('/api/tay-cheo', (req, res) => {
  const list = Array.isArray(req.body?.list) ? req.body.list : [];
  const mvpId = typeof req.body?.mvpId === 'string' ? req.body.mvpId : '';
  const now = Date.now();
  for (const item of list) {
    const id = typeof item?.id === 'string' ? item.id.slice(0, 60) : '';
    const nhip = Math.max(0, Math.round(Number(item?.nhip) || 0));
    if (!id || nhip <= 0) continue;
    const rawName = typeof item.name === 'string' ? item.name : '';
    const rawAvatar = typeof item.avatar === 'string' ? item.avatar : '';
    // Không lưu bot [AI] vào hồ sơ trọn đời nếu có người thật
    if (rawName.startsWith('[AI]') || id.startsWith('ai_')) continue;
    const prev = tayCheoMap[id] ?? { name: '', avatar: '', tinh: '', tongNhip: 0, sacPhong: 0, updatedAt: now };
    const cleanName = rawName ? sanitizeViewerNickname(rawName, prev.name || 'Tay chèo') : prev.name;
    const nextAvatar = rawAvatar || prev.avatar || '';
    if (nextAvatar) warmAvatarUrlToDisk(nextAvatar);
    tayCheoMap[id] = {
      name: cleanName.slice(0, 40),
      avatar: nextAvatar,
      tinh: typeof item.tinh === 'string' && item.tinh ? item.tinh.slice(0, 40) : prev.tinh,
      tongNhip: prev.tongNhip + nhip,
      sacPhong: prev.sacPhong + (id === mvpId ? 1 : 0),
      updatedAt: now,
    };
  }
  luuTayCheo();
  res.json({ success: true });
});

// ---------- SSD Persistent TTS Disk Cache (data/tts-disk-cache/<sha1>.mp3) ----------
const TTS_DISK_CACHE_DIR = path.join(DATA_DIR, 'tts-disk-cache');
try {
  fs.mkdirSync(TTS_DISK_CACHE_DIR, { recursive: true });
} catch {}

let ttsPruneCounter = 0;
function ttsDiskPathOf(cacheKey: string): string {
  const hash = crypto.createHash('sha1').update(cacheKey).digest('hex');
  return path.join(TTS_DISK_CACHE_DIR, `${hash}.mp3`);
}

function readTtsDiskCache(cacheKey: string): Buffer | null {
  const fp = ttsDiskPathOf(cacheKey);
  try {
    if (fs.existsSync(fp)) {
      const buf = fs.readFileSync(fp);
      if (buf.length > 128 && buf[0] !== 0x3c) return buf;
    }
  } catch {}
  return null;
}

function writeTtsDiskCache(cacheKey: string, buf: Buffer) {
  if (buf.length <= 128 || buf[0] === 0x3c) return;
  const fp = ttsDiskPathOf(cacheKey);
  try {
    fs.writeFileSync(fp, buf);
    ttsPruneCounter++;
    if (ttsPruneCounter % 100 === 0) {
      const files = fs
        .readdirSync(TTS_DISK_CACHE_DIR)
        .filter((f) => f.endsWith('.mp3'))
        .map((name) => {
          const full = path.join(TTS_DISK_CACHE_DIR, name);
          return { full, mtimeMs: fs.statSync(full).mtimeMs };
        });
      if (files.length > 1400) {
        files.sort((a, b) => b.mtimeMs - a.mtimeMs);
        for (const old of files.slice(1100)) {
          try {
            fs.unlinkSync(old.full);
          } catch {}
        }
      }
    }
  } catch {}
}

const isWavBuffer = (buf: Buffer) =>
  buf.length > 44 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46;

function finalizeVieneuWavBuffer(parts: Buffer[]): Buffer {
  const wavBuf = Buffer.concat(parts);
  if (isWavBuffer(wavBuf)) {
    wavBuf.writeUInt32LE(wavBuf.length - 8, 4);
    wavBuf.writeUInt32LE(wavBuf.length - 44, 40);
  }
  return wavBuf;
}

// ---------- Giọng đọc: VieNeu-TTS (stdio worker) + Edge TTS <-> Google TTS (tw-ob / gtx) ----------
const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function splitText(text: string, max = 185): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const win = rest.slice(0, max + 1);
    let cut = Math.max(win.lastIndexOf('. '), win.lastIndexOf('! '), win.lastIndexOf('? '));
    if (cut < max / 2) cut = Math.max(win.lastIndexOf(', '), win.lastIndexOf('; '));
    if (cut < max / 2) cut = win.lastIndexOf(' ');
    if (cut <= 0) cut = max - 1;
    chunks.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

let edgeHang: Promise<unknown> = Promise.resolve();
let edgeLanCuoi = 0;
function edgeTts(text: string, rate: number, voiceName: string): Promise<Buffer> {
  const viec = edgeHang.then(async () => {
    const cho = edgeLanCuoi + 350 - Date.now();
    if (cho > 0) await new Promise((r) => setTimeout(r, cho));
    try {
      return await edgeTtsMot(text, rate, voiceName);
    } finally {
      edgeLanCuoi = Date.now();
    }
  });
  edgeHang = viec.catch(() => {});
  return viec as Promise<Buffer>;
}

async function edgeTtsMot(text: string, rate: number, voiceName: string): Promise<Buffer> {
  const tts = new MsEdgeTTS();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const pct = Math.round((rate - 1) * 100);
    const { audioStream } = tts.toStream(escapeXml(text), {
      rate: `${pct >= 0 ? '+' : ''}${pct}%`,
      pitch: voiceName.startsWith('en-') ? '+0%' : TTS_PITCH,
    });
    const chunks: Buffer[] = [];
    const read = (async () => {
      for await (const c of audioStream) chunks.push(c as Buffer);
    })();
    read.catch(() => {});
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Edge TTS timeout')), 16_000);
    });
    await Promise.race([read, timeout]);
    const merged = Buffer.concat(chunks);
    if (merged.length <= 128 || merged[0] === 0x3c) throw new Error('Edge TTS không trả âm thanh hợp lệ');
    return merged;
  } finally {
    clearTimeout(timer);
    tts.close();
  }
}

async function googleTts(text: string, lang: 'vi' | 'en' = 'vi'): Promise<Buffer> {
  const parts: Buffer[] = [];
  const tl = lang === 'en' ? 'en' : 'vi';
  for (const chunk of splitText(text)) {
    let okBuf: Buffer | null = null;
    for (const client of ['tw-ob', 'gtx'] as const) {
      try {
        const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&tl=${tl}&client=${client}&q=${encodeURIComponent(chunk)}`;
        const r = await fetch(url, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Referer: 'https://translate.google.com/',
          },
          signal: AbortSignal.timeout(7000),
        });
        if (r.ok) {
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length > 128 && buf[0] !== 0x3c) {
            okBuf = buf;
            break;
          }
        }
      } catch {}
    }
    if (!okBuf) throw new Error(`Google TTS lỗi (${tl})`);
    parts.push(okBuf);
  }
  return Buffer.concat(parts);
}

// ---------- VieNeu-TTS v3 Turbo Embedded Worker ----------
interface VieneuVoiceInfo {
  id: string;
  name: string;
  description: string;
  gender: string;
}
interface VieneuJob {
  id: number;
  text: string;
  voice: string;
  res: express.Response;
  parts: Buffer[];
  timer: ReturnType<typeof setTimeout>;
  resolve: (ok: boolean) => void;
}

let activeVieneuVoice =
  settings.vieneuVoice !== undefined ? settings.vieneuVoice : (process.env.VIENEU_VOICE ?? 'Adam bựa');
let vieneuState: 'loading' | 'ready' | 'unavailable' = 'loading';
let vieneuVoices: VieneuVoiceInfo[] = [];
const vieneuCache = new Map<string, Buffer>();
let vieneuProc: ChildProcessByStdio<Writable, Readable, null> | null = null;
let nextJobId = 1;
let currentJob: VieneuJob | null = null;
const priorityJobs: VieneuJob[] = [];
const prefetchJobs: VieneuJob[] = [];

const getVieneuStatus = () => ({
  state: vieneuState,
  voice: activeVieneuVoice,
  voices: vieneuVoices,
});

function resolveVieneuEnv(): { dir: string; pyExe: string } | null {
  const candidates = [
    process.env.VIENEU_DIR,
    path.join(__dirname, 'VieNeu-TTS'),
    path.join(process.cwd(), 'VieNeu-TTS'),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'VieNeu-TTS') : '',
    path.join(os.homedir(), 'VieNeu-TTS'),
    path.join(__dirname, '..', 'LIVE-TRANGNGUYEN', 'VieNeu-TTS'),
    'D:\\ANTIGRAVITY PROJECT\\LIVE-TRANGNGUYEN\\VieNeu-TTS',
    path.join(__dirname, '..', 'LIVE-CLASS', 'VieNeu-TTS'),
    'E:\\02_AI\\VieNeu-TTS',
  ].filter(Boolean) as string[];

  for (const dir of candidates) {
    const winPy = path.join(dir, '.venv', 'Scripts', 'python.exe');
    if (fs.existsSync(winPy)) return { dir, pyExe: winPy };
    const unixPy = path.join(dir, '.venv', 'bin', 'python');
    if (fs.existsSync(unixPy)) return { dir, pyExe: unixPy };
  }
  return null;
}

function pumpVieneuQueue() {
  if (currentJob || vieneuState !== 'ready' || !vieneuProc?.stdin.writable) return;
  while (priorityJobs.length > 0 || prefetchJobs.length > 0) {
    const job = priorityJobs.shift() ?? prefetchJobs.shift()!;
    if (job.res.writableEnded || job.res.destroyed) {
      clearTimeout(job.timer);
      job.resolve(true);
      continue;
    }
    const cacheKey = `vieneu|${job.voice}|${job.text}`;
    const cached = vieneuCache.get(cacheKey) ?? readTtsDiskCache(cacheKey);
    if (cached) {
      clearTimeout(job.timer);
      vieneuCache.set(cacheKey, cached);
      job.res.setHeader('Content-Type', 'audio/wav');
      job.res.send(cached);
      job.resolve(true);
      continue;
    }
    currentJob = job;
    try {
      vieneuProc.stdin.write(JSON.stringify({ id: job.id, text: job.text, voice: job.voice }) + '\n');
      return;
    } catch {
      clearTimeout(job.timer);
      currentJob = null;
      job.resolve(false);
    }
  }
}

function startVieneuWorker() {
  const envInfo = resolveVieneuEnv();
  const workerScript = resolveStaticFile(path.join('tools', 'vieneu-worker.py'));
  if (!envInfo || !workerScript) {
    console.log('[VieNeu] Chưa cài môi trường Python VieNeu-TTS, tự động dùng giọng Microsoft Edge.');
    vieneuState = 'unavailable';
    broadcast('vieneu', getVieneuStatus());
    return;
  }

  console.log(`[VieNeu] Đang khởi động AI Voice tại: ${envInfo.dir}`);
  vieneuState = 'loading';
  broadcast('vieneu', getVieneuStatus());

  const proc = spawn(envInfo.pyExe, ['-u', workerScript], {
    cwd: envInfo.dir,
    stdio: ['pipe', 'pipe', 'inherit'],
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      HF_HUB_DISABLE_SYMLINKS_WARNING: '1',
      HF_HUB_OFFLINE: '1',
      VIENEU_PRECISION: process.env.VIENEU_PRECISION || 'int8',
      VIENEU_WATERMARK: '0',
    },
  });
  vieneuProc = proc;

  let rxBuf: Buffer = Buffer.alloc(0);
  proc.stdout.on('data', (chunk: Buffer) => {
    rxBuf = rxBuf.length === 0 ? chunk : Buffer.concat([rxBuf, chunk]);
    while (rxBuf.length >= 9) {
      const frameType = rxBuf.readUInt8(0);
      const reqId = rxBuf.readUInt32BE(1);
      const payloadLen = rxBuf.readUInt32BE(5);
      if (rxBuf.length < 9 + payloadLen) break;
      const payload = rxBuf.subarray(9, 9 + payloadLen);
      rxBuf = rxBuf.subarray(9 + payloadLen);

      if (frameType === 1) {
        try {
          const info = JSON.parse(payload.toString('utf8'));
          vieneuVoices = Array.isArray(info.voices) ? info.voices : [];
        } catch {
          vieneuVoices = [];
        }
        vieneuState = 'ready';
        broadcast('vieneu', getVieneuStatus());
        pumpVieneuQueue();
      } else if (frameType === 2) {
        if (currentJob && currentJob.id === reqId) {
          currentJob.parts.push(Buffer.from(payload));
        }
      } else if (frameType === 3) {
        if (currentJob && currentJob.id === reqId) {
          const job = currentJob;
          currentJob = null;
          clearTimeout(job.timer);
          if (job.parts.length > 0) {
            // Vá chuẩn header WAV 44-byte RIFF/data length để WebAudio decodeAudioData giải mã 100% không lỗi!
            const wavBuf = finalizeVieneuWavBuffer(job.parts);
            const cacheKey = `vieneu|${job.voice}|${job.text}`;
            vieneuCache.set(cacheKey, wavBuf);
            if (vieneuCache.size > 200) vieneuCache.delete(vieneuCache.keys().next().value!);
            writeTtsDiskCache(cacheKey, wavBuf);
            if (!job.res.writableEnded) {
              job.res.setHeader('Content-Type', 'audio/wav');
              job.res.setHeader('Cache-Control', 'public, max-age=86400');
              job.res.send(wavBuf);
            }
            job.resolve(true);
          } else {
            job.resolve(false);
          }
          pumpVieneuQueue();
        }
      } else if (frameType === 4) {
        const errMsg = payload.toString('utf8');
        console.warn('[VieNeu Worker lỗi]', errMsg);
        if (currentJob && currentJob.id === reqId) {
          const job = currentJob;
          currentJob = null;
          clearTimeout(job.timer);
          job.resolve(false);
          pumpVieneuQueue();
        }
      }
    }
  });

  proc.on('exit', (code) => {
    if (vieneuProc !== proc) return;
    vieneuProc = null;
    console.warn(`[VieNeu] Worker đã thoát (code=${code})`);
    if (currentJob) {
      const job = currentJob;
      currentJob = null;
      clearTimeout(job.timer);
      job.resolve(false);
    }
    while (priorityJobs.length > 0) {
      const j = priorityJobs.shift()!;
      clearTimeout(j.timer);
      j.resolve(false);
    }
    while (prefetchJobs.length > 0) {
      const j = prefetchJobs.shift()!;
      clearTimeout(j.timer);
      j.resolve(false);
    }
    vieneuState = 'unavailable';
    broadcast('vieneu', getVieneuStatus());
  });
}

const cleanupWorker = () => {
  if (vieneuProc) {
    try {
      vieneuProc.kill();
    } catch {}
    vieneuProc = null;
  }
};
process.on('exit', cleanupWorker);
process.on('SIGINT', () => {
  cleanupWorker();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanupWorker();
  process.exit(0);
});

const isNonVieneuSelection = (v: string) =>
  !v || v === 'edge:M' || v === 'edge:F' || v === 'google:vi' || v.startsWith('edge:en');

async function vieneuTts(text: string, res: express.Response, isPrefetch: boolean): Promise<boolean> {
  const voice = activeVieneuVoice;
  if (isNonVieneuSelection(voice)) return false;
  const cacheKey = `vieneu|${voice}|${text}`;
  const cached = vieneuCache.get(cacheKey) ?? readTtsDiskCache(cacheKey);
  if (cached) {
    vieneuCache.set(cacheKey, cached);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(cached);
    return true;
  }
  if (vieneuState === 'unavailable') return false;
  if (vieneuState === 'loading' && !isPrefetch) return false;

  return new Promise<boolean>((resolve) => {
    const id = nextJobId++;
    const timeoutMs = isPrefetch ? 45_000 : 12_000;
    const job: VieneuJob = {
      id,
      text,
      voice,
      res,
      parts: [],
      resolve,
      timer: setTimeout(() => {
        const idx1 = priorityJobs.indexOf(job);
        if (idx1 !== -1) priorityJobs.splice(idx1, 1);
        const idx2 = prefetchJobs.indexOf(job);
        if (idx2 !== -1) prefetchJobs.splice(idx2, 1);
        if (currentJob !== job) resolve(false);
      }, timeoutMs),
    };
    if (isPrefetch) prefetchJobs.push(job);
    else priorityJobs.push(job);
    pumpVieneuQueue();
  });
}

app.get('/api/tts/status', (_req, res) => res.json(getVieneuStatus()));
app.post('/api/tts/voice', (req, res) => {
  const v = typeof req.body?.voice === 'string' ? req.body.voice.trim().slice(0, 60) : '';
  activeVieneuVoice = v;
  saveSettings({ vieneuVoice: v });
  broadcast('vieneu', getVieneuStatus());
  broadcast('control', { action: 'setVoice', text: v || 'edge:M' });
  res.json({ success: true, ...getVieneuStatus() });
});

const ttsRamCache = new Map<string, Buffer>();
let edgeNghiDen = 0;
let edgeDaBao = false;

app.get('/api/tts', async (req, res) => {
  try {
    const raw = String(req.query.text || '').trim().slice(0, 1500);
    if (!raw) return res.status(400).send('Thiếu text');
    const lang: 'vi' | 'en' = req.query.lang === 'en' ? 'en' : 'vi';
    const rate = Math.min(1.5, Math.max(0.5, Number(req.query.rate) || 1));
    const isPrefetch = req.query.prefetch === '1';

    if (lang === 'vi' && !isNonVieneuSelection(activeVieneuVoice) && (await vieneuTts(raw, res, isPrefetch))) {
      return;
    }

    const text = raw.replace(/\[[^\]]*\]\s*/g, '').trim();
    if (!text) return res.status(204).end();

    const preferGoogle = activeVieneuVoice === 'google:vi' && lang === 'vi';
    const isFemale = activeVieneuVoice === 'edge:F' || activeVieneuVoice === 'edge:en-F' || activeVieneuVoice === 'Trúc Ly';
    const edgeVoiceName =
      lang === 'en'
        ? (isFemale ? TTS_VOICE_EN_F : TTS_VOICE_EN_M)
        : (isFemale ? TTS_VOICE_F : TTS_VOICE_M);

    const key = `${preferGoogle ? 'google' : edgeVoiceName}|${lang}|${rate}|${text}`;
    let audio = ttsRamCache.get(key) ?? readTtsDiskCache(key);

    if (!audio) {
      if (preferGoogle) {
        try {
          audio = await googleTts(text, lang);
        } catch {
          audio = await edgeTts(text, rate, edgeVoiceName);
        }
      } else if (Date.now() < edgeNghiDen) {
        audio = await googleTts(text, lang);
      } else {
        try {
          audio = await edgeTts(text, rate, edgeVoiceName);
          if (edgeDaBao) {
            edgeDaBao = false;
            console.log('[Giọng] Edge TTS đã chạy lại bình thường');
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          edgeNghiDen = Date.now() + (msg.includes('429') ? 60_000 : 15_000);
          if (!edgeDaBao) {
            edgeDaBao = true;
            console.warn(`[Giọng] Edge lỗi (${msg}). Tự chuyển dự phòng sang Google TTS.`);
          }
          audio = await googleTts(text, lang);
        }
      }
      ttsRamCache.set(key, audio);
      if (ttsRamCache.size > 450) ttsRamCache.delete(ttsRamCache.keys().next().value!);
      writeTtsDiskCache(key, audio);
    } else {
      ttsRamCache.set(key, audio);
    }

    res.setHeader('Content-Type', isWavBuffer(audio) ? 'audio/wav' : 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(audio);
  } catch (err) {
    console.error('TTS lỗi:', err);
    res.status(500).json({ error: 'TTS failed' });
  }
});

// ---------- 1-Click In-App Hot-Patch OTA (/api/app/version & /api/app/self-update) ----------
function compareSemver(a: string, b: string): number {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

async function fetchLatestRemoteVersion() {
  const candidates: Array<Record<string, any>> = [];
  const [ghRes, webRes] = await Promise.allSettled([
    fetch('https://raw.githubusercontent.com/duongbirken2510/birken-releases/main/versions.json', {
      headers: { 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(4500),
    }).then((r) => (r.ok ? r.json() : null)),
    fetch(`https://duongbirken.deta.vn/api/sepay/webhook?action=check_version&app=${APP_CODE}`, {
      signal: AbortSignal.timeout(4500),
    }).then((r) => (r.ok ? r.json() : null)),
  ]);

  if (ghRes.status === 'fulfilled' && ghRes.value) {
    const entry = ghRes.value?.apps?.[APP_CODE] ?? ghRes.value?.[APP_CODE];
    if (entry?.latestVersion) candidates.push(entry);
  }
  if (webRes.status === 'fulfilled' && webRes.value) {
    const entry = webRes.value?.data ?? webRes.value;
    if (entry?.latestVersion) candidates.push(entry);
  }

  let best: Record<string, any> | null = null;
  for (const c of candidates) {
    if (!best || compareSemver(c.latestVersion, best.latestVersion) > 0) best = c;
  }
  return best;
}

app.get('/api/app/version', async (_req, res) => {
  try {
    const remote = await fetchLatestRemoteVersion();
    const latestVersion = remote?.latestVersion || APP_VERSION;
    res.json({
      appCode: APP_CODE,
      currentVersion: APP_VERSION,
      latestVersion,
      hasUpdate: compareSemver(latestVersion, APP_VERSION) > 0,
      downloadUrl: remote?.downloadUrl || '',
      androidUrl: remote?.androidUrl || '',
      patchUrl: remote?.patchUrl || '',
      patchSha256: remote?.patchSha256 || '',
      requiresFullInstaller: Boolean(remote?.requiresFullInstaller),
      releaseNotes: remote?.releaseNotes || '',
    });
  } catch {
    res.json({
      appCode: APP_CODE,
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
      hasUpdate: false,
    });
  }
});

app.post('/api/app/self-update', async (_req, res) => {
  try {
    const remote = await fetchLatestRemoteVersion();
    if (!remote || compareSemver(remote.latestVersion, APP_VERSION) <= 0) {
      return res.json({ success: false, error: 'Bạn đang dùng phiên bản mới nhất!' });
    }

    // Chế độ 1: Hot-Patch .zip siêu tốc (~2 giây, giữ nguyên data/ và settings.json)
    if (remote.patchUrl && !remote.requiresFullInstaller) {
      const r = await fetch(remote.patchUrl, { signal: AbortSignal.timeout(30_000) });
      if (r.ok) {
        const zipBuf = Buffer.from(await r.arrayBuffer());
        if (zipBuf.length > 256 && zipBuf[0] === 0x50 && zipBuf[1] === 0x4b) {
          if (remote.patchSha256) {
            const actualSha = crypto.createHash('sha256').update(zipBuf).digest('hex').toLowerCase();
            if (actualSha !== String(remote.patchSha256).toLowerCase()) {
              return res.status(400).json({ success: false, error: 'Mã kiểm tra SHA-256 gói cập nhật không khớp!' });
            }
          }
          const stageRoot = path.join(DATA_DIR, '.ota-staging');
          fs.rmSync(stageRoot, { recursive: true, force: true });
          fs.mkdirSync(stageRoot, { recursive: true });
          const zipFile = path.join(stageRoot, 'patch.zip');
          const unpackDir = path.join(stageRoot, 'unpacked');
          fs.writeFileSync(zipFile, zipBuf);
          execSync(
            `powershell -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${zipFile.replace(/'/g, "''")}', '${unpackDir.replace(/'/g, "''")}')"`,
            { stdio: 'ignore' }
          );

          const copyPatchOver = (srcDir: string, dstDir: string) => {
            for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
              const lowerName = ent.name.toLowerCase();
              if (lowerName === 'data' || lowerName === 'settings.json' || lowerName === 'node_modules' || lowerName === 'runtime') {
                continue;
              }
              const s = path.join(srcDir, ent.name);
              const d = path.join(dstDir, ent.name);
              if (ent.isDirectory()) {
                fs.mkdirSync(d, { recursive: true });
                copyPatchOver(s, d);
              } else {
                try {
                  fs.copyFileSync(s, d);
                } catch {
                  if (d.toLowerCase().endsWith('.exe') && fs.existsSync(d)) {
                    try {
                      fs.renameSync(d, `${d}.old_${Date.now()}`);
                      fs.copyFileSync(s, d);
                    } catch {}
                  }
                }
              }
            }
          };
          copyPatchOver(unpackDir, __dirname);
          fs.rmSync(stageRoot, { recursive: true, force: true });

          res.json({ success: true, mode: 'hot-patch', nextVersion: remote.latestVersion });
          setTimeout(() => {
            isShuttingDownServer = true;
            cleanupWorker();
            const serverCjs = path.join(__dirname, 'server.cjs');
            const tsxCli = path.join(__dirname, 'node_modules', 'tsx', 'dist', 'cli.mjs');
            const args = fs.existsSync(serverCjs) ? [serverCjs] : [tsxCli, path.join(__dirname, 'server.ts')];
            const child = spawn(process.execPath, args, {
              cwd: __dirname,
              detached: true,
              stdio: 'ignore',
              windowsHide: true,
              env: { ...process.env, PORT: String(actualPort) },
            });
            child.unref();
            process.exit(0);
          }, 550);
          return;
        }
      }
    }

    // Chế độ 2: Tải bộ cài đặt đầy đủ .EXE chạy /SILENT
    if (remote.downloadUrl) {
      const r = await fetch(remote.downloadUrl, { signal: AbortSignal.timeout(90_000) });
      if (!r.ok) throw new Error(`Không tải được bộ cài (${r.status})`);
      const exeBuf = Buffer.from(await r.arrayBuffer());
      if (exeBuf.length < 5 * 1024 * 1024 || exeBuf[0] !== 0x4d || exeBuf[1] !== 0x5a) {
        throw new Error('File bộ cài tải về không hợp lệ');
      }
      const tmpExe = path.join(os.tmpdir(), `LIVE-BoatRacing-Update-${Date.now()}.exe`);
      fs.writeFileSync(tmpExe, exeBuf);
      res.json({ success: true, mode: 'full-installer', nextVersion: remote.latestVersion });
      setTimeout(() => {
        isShuttingDownServer = true;
        cleanupWorker();
        const child = spawn(tmpExe, ['/SILENT'], { detached: true, stdio: 'ignore' });
        child.unref();
        process.exit(0);
      }, 550);
      return;
    }

    res.status(400).json({ success: false, error: 'Chưa tìm thấy đường dẫn gói cập nhật.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// ---------- Khởi động & Tự lùi cổng nếu bận ----------
function listenOnAvailablePort(startPort: number, maxTries = 10): Promise<number> {
  return new Promise((resolve, reject) => {
    let port = startPort;
    const tryListen = () => {
      const srv = http.createServer(app);
      srv.once('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE' && port < startPort + maxTries) {
          console.warn(`[Server] Cổng ${port} đang bận, tự động chuyển sang cổng ${port + 1}...`);
          port++;
          tryListen();
        } else {
          reject(err);
        }
      });
      srv.listen(port, '127.0.0.1', () => resolve(port));
    };
    tryListen();
  });
}

async function start() {
  const distIndex = resolveStaticFile(path.join('dist', 'index.html'));
  if (process.env.NODE_ENV !== 'production' || !distIndex) {
    const { createServer } = await import('vite');
    const viteWatchIgnored = [
      '**/data/**',
      '**/release/**',
      '**/Release_Windows/**',
      '**/dist/**',
      '**/runtime/**',
      '**/android/**',
      '**/settings.json',
      '**/*.exe',
      '**/*.apk',
      '**/*.bat',
    ];
    const vite = await createServer({
      server:
        process.env.LIVE_MODE === '1'
          ? { middlewareMode: true, hmr: false, ws: false, watch: { ignored: viteWatchIgnored } }
          : { middlewareMode: true, hmr: { port: 24681 }, watch: { ignored: viteWatchIgnored } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.dirname(distIndex);
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(fs.readFileSync(distIndex));
    });
  }

  startVieneuWorker();

  actualPort = await listenOnAvailablePort(BASE_PORT);
  liveStats.port = actualPort;
  console.log(
    `[LIVE-BOAT RACING TIKTOK v${APP_VERSION}] Dashboard: http://localhost:${actualPort}  |  Stage 9:16: http://lvh.me:${actualPort}/?view=stage`
  );
  setTimeout(() => {
    communityLicense.retryPendingSyncIfNeeded().catch(() => {});
  }, 2500);
  if (wantUser && process.env.NO_AUTOCONNECT !== '1') {
    console.log(`[TikTok] Tự kết nối lại @${wantUser} (lần trước đang kết nối)`);
    connectTikTok(wantUser).catch((err) =>
      scheduleReconnect(`Chưa kết nối được (${err instanceof Error ? err.message : err})`)
    );
  }
}

start();
