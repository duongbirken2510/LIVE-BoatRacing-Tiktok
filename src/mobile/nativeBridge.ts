import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { LiveLang } from '../live/types';

export interface NativeHttpOptions {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  responseType?: 'text' | 'base64';
  timeoutMs?: number;
}

export interface NativeHttpResponse {
  status: number;
  headers: Record<string, string>;
  data: string;
}

export interface DuagheNativePlugin {
  getDeviceInfo(): Promise<{
    androidId: string;
    model: string;
    manufacturer: string;
    board: string;
    sdkInt: number;
    elapsedRealtimeMs?: number;
  }>;
  getMonotonicTime(): Promise<{ elapsedRealtimeMs: number; wallClockMs: number }>;
  setImmersiveMode(options: { enabled: boolean }): Promise<{ ok: boolean }>;
  getPref(options: { key: string }): Promise<{ value: string | null }>;
  setPref(options: { key: string; value: string }): Promise<{ ok: boolean }>;
  httpRequest(options: NativeHttpOptions): Promise<NativeHttpResponse>;
  wsConnect(options: { url: string; headers?: Record<string, string> }): Promise<{ ok: boolean }>;
  wsSend(options: { base64: string }): Promise<{ ok: boolean }>;
  wsClose(): Promise<{ ok: boolean }>;
  speakTts(options: { text: string; rate?: number; lang?: 'vi' | 'en' }): Promise<{ ok: boolean }>;
  stopTts(): Promise<{ ok: boolean }>;
  addListener(
    eventName: 'wsOpen',
    listenerFunc: (data: { ok: boolean }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'wsBinary',
    listenerFunc: (data: { base64: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'wsClose',
    listenerFunc: (data: { code: number; reason: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'wsError',
    listenerFunc: (data: { message: string }) => void
  ): Promise<PluginListenerHandle>;
}

export const DuagheNative = registerPlugin<DuagheNativePlugin>('DuagheNative');

const searchParams =
  typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();

export const IS_CAPACITOR_ANDROID =
  typeof window !== 'undefined' &&
  Capacitor.isNativePlatform() &&
  Capacitor.getPlatform() === 'android';

export const IS_ANDROID_APP = IS_CAPACITOR_ANDROID || searchParams.get('platform') === 'android';

const ALLOWED_AVATAR_SUFFIXES = [
  '.tiktokcdn.com',
  '.tiktokcdn-us.com',
  '.tiktokcdn-eu.com',
  '.muscdn.com',
  '.ibytedtos.com',
  '.ibyteimg.com',
  '.byteimg.com',
  '.tiktokv.com',
  '.akamaized.net',
];

function isSafeTikTokAvatarUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return null;
    if (u.pathname.toLowerCase().endsWith('.heic')) return null;
    const host = u.hostname.toLowerCase();
    return ALLOWED_AVATAR_SUFFIXES.some((s) => host.endsWith(s)) ? u.toString() : null;
  } catch {
    return null;
  }
}

export function base64ToUint8Array(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export async function readPersistentJson<T>(key: string, fallback: T): Promise<T> {
  if (IS_CAPACITOR_ANDROID) {
    try {
      const r = await DuagheNative.getPref({ key });
      if (r.value) return JSON.parse(r.value) as T;
    } catch {}
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {}
  return fallback;
}

export async function writePersistentJson(key: string, val: unknown): Promise<void> {
  const str = JSON.stringify(val);
  try {
    localStorage.setItem(key, str);
  } catch {}
  if (IS_CAPACITOR_ANDROID) {
    try {
      await DuagheNative.setPref({ key, value: str });
    } catch {}
  }
}

export async function nativeHttp(options: NativeHttpOptions): Promise<NativeHttpResponse> {
  if (IS_CAPACITOR_ANDROID) {
    return DuagheNative.httpRequest(options);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 8000);
  try {
    const r = await fetch(options.url, {
      method: options.method || 'GET',
      headers: options.headers,
      body: options.body,
      signal: controller.signal,
    });
    const headers: Record<string, string> = {};
    r.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });
    if (options.responseType === 'base64') {
      const buf = await r.arrayBuffer();
      return { status: r.status, headers, data: uint8ArrayToBase64(new Uint8Array(buf)) };
    }
    return { status: r.status, headers, data: await r.text() };
  } finally {
    clearTimeout(timer);
  }
}

const mobileAvatarDataUrlCache = new Map<string, string>();
const mobileAvatarInflight = new Map<string, Promise<string | null>>();

export function getCachedMobileAvatarDataUrl(rawUrl: string): string | null {
  return mobileAvatarDataUrlCache.get(rawUrl) || null;
}

export async function resolveMobileAvatarDataUrl(rawUrl: string): Promise<string | null> {
  if (!rawUrl) return null;
  if (rawUrl.startsWith('data:image/')) return rawUrl;

  let actualUrl = rawUrl;
  if (rawUrl.startsWith('/api/avatar-proxy')) {
    try {
      const q = new URL(rawUrl, 'http://localhost').searchParams.get('url') || '';
      if (q) actualUrl = q;
    } catch {}
  }

  const safeUrl = isSafeTikTokAvatarUrl(actualUrl);
  if (!safeUrl) return null;

  const hit = mobileAvatarDataUrlCache.get(safeUrl);
  if (hit) return hit;

  if (!IS_CAPACITOR_ANDROID) {
    return `/api/avatar-proxy?url=${encodeURIComponent(safeUrl)}`;
  }

  const inflight = mobileAvatarInflight.get(safeUrl);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const resp = await DuagheNative.httpRequest({
        url: safeUrl,
        method: 'GET',
        responseType: 'base64',
        timeoutMs: 4000,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
          Accept: 'image/webp,image/jpeg,image/png,image/*;q=0.8',
          Referer: 'https://www.tiktok.com/',
        },
      });
      if (resp.status >= 200 && resp.status < 300 && resp.data && resp.data.length > 160) {
        const ct = (resp.headers?.['content-type'] || 'image/jpeg').split(';')[0].trim();
        const mime = ct.startsWith('image/') ? ct : 'image/jpeg';
        const dataUrl = `data:${mime};base64,${resp.data}`;
        mobileAvatarDataUrlCache.set(safeUrl, dataUrl);
        if (mobileAvatarDataUrlCache.size > 180) {
          const oldest = mobileAvatarDataUrlCache.keys().next().value;
          if (oldest) mobileAvatarDataUrlCache.delete(oldest);
        }
        return dataUrl;
      }
    } catch {}
    return null;
  })();

  mobileAvatarInflight.set(safeUrl, task);
  try {
    return await task;
  } finally {
    mobileAvatarInflight.delete(safeUrl);
  }
}

function splitTtsChunks(text: string, maxLen = 175): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const chunks: string[] = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (cand.length <= maxLen) cur = cand;
    else {
      if (cur) chunks.push(cur);
      cur = w.slice(0, maxLen);
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

export async function fetchMobileTtsArrayBuffer(
  text: string,
  lang: LiveLang = 'vi'
): Promise<ArrayBuffer | null> {
  if (!IS_CAPACITOR_ANDROID) return null;
  const chunks = splitTtsChunks(text);
  if (chunks.length === 0) return null;

  const tl = lang === 'en' ? 'en' : 'vi';
  try {
    const parts: Uint8Array[] = [];
    let totalLen = 0;
    for (const chunk of chunks) {
      let chunkBytes: Uint8Array | null = null;
      for (const client of ['tw-ob', 'gtx'] as const) {
        const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&tl=${tl}&client=${client}&q=${encodeURIComponent(chunk)}`;
        const r = await DuagheNative.httpRequest({
          url,
          method: 'GET',
          responseType: 'base64',
          timeoutMs: 5500,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
            Referer: 'https://translate.google.com/',
          },
        });
        if (r.status === 200 && r.data && r.data.length >= 128) {
          const decoded = base64ToUint8Array(r.data);
          if (decoded.byteLength > 128 && decoded[0] !== 0x3c) {
            chunkBytes = decoded;
            break;
          }
        }
      }
      if (!chunkBytes) return null;
      parts.push(chunkBytes);
      totalLen += chunkBytes.byteLength;
    }
    if (totalLen < 128) return null;
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    for (const p of parts) {
      merged.set(p, offset);
      offset += p.byteLength;
    }
    return merged.buffer;
  } catch {
    return null;
  }
}
