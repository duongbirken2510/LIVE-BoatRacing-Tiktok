import { IS_STAGE, MUTE } from './page';
import { containsBanned } from './bannedWords';
import type { LiveLang } from './types';

/**
 * Hệ thống Giọng đọc AI 24/7 chuẩn WebAudio BufferSourceNode (0 WebMediaPlayer exhaustion!):
 * - Cache trực tiếp `ArrayBuffer` (`bufferCache = new Map<string, ArrayBuffer>()`), giải mã qua `sfx.playVoiceArrayBuffer`.
 * - Hỗ trợ 4-Layer Anti-Cut: `clearPending()` chỉ xả hàng chờ mà không cắt ngang âm tiết đang phát.
 * - Tương thích cả PC Server (`/api/tts`) lẫn Android `.APK` độc lập (`mobileBufferFetcher` + `mobileNativeFallback`).
 * - Chốt chặn Strict Language Guard: TUYỆT ĐỐI không bao giờ gọi `speechSynthesis.speak()` cho Tiếng Việt nếu máy không có giọng `vi-VN` (chống lỗi giọng tiếng Anh Microsoft David đọc đánh vần tiếng Việt).
 */
interface Line {
  text: string;
  lang: LiveLang;
  at: number;
  done?: () => void;
}

const MAX_WAIT_MS = 45_000;
const MAX_QUEUE = 28;
const TTS_FETCH_TIMEOUT_MS = 8_000;

class Voice {
  private normal: Line[] = [];
  private priority: Line[] = [];
  private playing = false;
  private lastSpokeAt = Date.now();
  private bufferCache = new Map<string, ArrayBuffer>();
  private sharedAudioEl: HTMLAudioElement | null = null;
  private sharedBlobUrl: string | null = null;

  rate = 1;
  volume = 1;
  lang: LiveLang = 'vi';
  voiceKey = 'default';
  enabled = IS_STAGE && !MUTE;
  speaker = true;

  webAudioPlayer?: (buf: ArrayBuffer, vol: number, rate?: number) => Promise<'played' | 'blocked' | 'failed'>;
  webAudioStopper?: () => void;
  mobileBufferFetcher?: (text: string, lang: LiveLang) => Promise<ArrayBuffer | null>;
  mobileNativeSpeaker?: (text: string, rate: number, lang: LiveLang) => Promise<boolean>;
  mobileNativeStopper?: () => void;
  onBlocked?: () => void;

  setSpeaker(mine: boolean) {
    if (!mine && this.speaker) this.stop();
    this.speaker = mine;
    this.enabled = (IS_STAGE || Boolean(this.mobileBufferFetcher)) && !MUTE && mine;
  }

  setMobileMode(active: boolean) {
    if (active) {
      this.speaker = true;
      this.enabled = !MUTE;
    }
  }

  setVolume(vol0to1: number) {
    this.volume = Math.max(0, Math.min(1, vol0to1));
    if (this.sharedAudioEl) this.sharedAudioEl.volume = this.volume;
  }

  setLang(nextLang: LiveLang) {
    if (this.lang !== nextLang) {
      this.lang = nextLang;
      this.clearPending(false);
    }
  }

  setVoiceKey(key: string) {
    const k = key || 'default';
    if (this.voiceKey !== k) {
      this.voiceKey = k;
      this.clearPrefetch();
    }
  }

  say(text: string, priority = false, done?: () => void) {
    const clean = text.trim();
    if (!this.enabled || !clean || this.volume <= 0 || containsBanned(clean)) return done?.();
    if (priority) {
      // Layer 1 Anti-Cut: Câu ưu tiên cao xóa hàng chờ thường cũ nhưng KHÔNG cắt ngang câu đang phát trên loa
      this.dropPendingNormal();
    }
    const q = priority ? this.priority : this.normal;
    q.push({ text: clean, lang: this.lang, at: Date.now(), done });
    if (q.length > MAX_QUEUE) q.shift()?.done?.();
    void this.next();
  }

  dropPendingNormal() {
    while (this.normal.length > 0) {
      this.normal.shift()?.done?.();
    }
  }

  clearPending(includePriority = false) {
    this.dropPendingNormal();
    if (includePriority) {
      while (this.priority.length > 0) {
        this.priority.shift()?.done?.();
      }
    }
  }

  private daTao = new Set<string>();
  private prefetchQueue: Array<{ text: string; lang: LiveLang }> = [];
  private prefetching = false;

  prefetch(text: string) {
    const t = text.trim();
    const cacheKey = this.cacheKeyOf(t, this.lang);
    if (!this.enabled || !t || containsBanned(t) || this.daTao.has(cacheKey) || this.bufferCache.has(cacheKey)) return;
    this.daTao.add(cacheKey);
    if (this.daTao.size > 300) this.daTao.clear();
    this.prefetchQueue.push({ text: t, lang: this.lang });
    void this.runPrefetch();
  }

  private cacheKeyOf(text: string, lang: LiveLang): string {
    return `tts|${this.voiceKey}|${lang}|${this.rate}|${text}`;
  }

  private storeBuffer(key: string, buf: ArrayBuffer) {
    if (buf.byteLength <= 128) return;
    const head = new Uint8Array(buf, 0, 1);
    if (head[0] === 0x3c) return; // Chặn trang HTML lỗi/CAPTCHA ('<')
    this.bufferCache.set(key, buf);
    if (this.bufferCache.size > 220) {
      const oldest = this.bufferCache.keys().next().value;
      if (oldest) this.bufferCache.delete(oldest);
    }
  }

  private async fetchTtsBuffer(text: string, lang: LiveLang, isPrefetch = false): Promise<ArrayBuffer | null> {
    const key = this.cacheKeyOf(text, lang);
    const cached = this.bufferCache.get(key);
    if (cached) return cached;

    if (this.mobileBufferFetcher) {
      const mobBuf = await this.mobileBufferFetcher(text, lang);
      if (mobBuf && mobBuf.byteLength > 128 && new Uint8Array(mobBuf)[0] !== 0x3c) {
        this.storeBuffer(key, mobBuf);
        return mobBuf;
      }
      return null;
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      const ctrl = new AbortController();
      const timeoutMs = isPrefetch ? 25_000 : TTS_FETCH_TIMEOUT_MS;
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const url = `/api/tts?${isPrefetch ? 'prefetch=1&' : ''}lang=${lang}&rate=${this.rate}&text=${encodeURIComponent(text)}`;
        const r = await fetch(url, { signal: ctrl.signal });
        if (r.ok && r.status === 200) {
          const buf = await r.arrayBuffer();
          if (buf.byteLength > 128 && new Uint8Array(buf)[0] !== 0x3c) {
            this.storeBuffer(key, buf);
            return buf;
          }
        }
      } catch {
        // thử lại 1 lần
      } finally {
        clearTimeout(timer);
      }
      if (isPrefetch) break;
      if (attempt === 0) await new Promise((res) => setTimeout(res, 350));
    }
    return null;
  }

  private async runPrefetch() {
    if (this.prefetching) return;
    this.prefetching = true;
    try {
      while (this.prefetchQueue.length > 0) {
        const item = this.prefetchQueue.shift()!;
        const got = await this.fetchTtsBuffer(item.text, item.lang, true);
        if (!got) this.daTao.delete(this.cacheKeyOf(item.text, item.lang));
      }
    } finally {
      this.prefetching = false;
    }
  }

  clearPrefetch() {
    this.daTao.clear();
    this.prefetchQueue = [];
    this.bufferCache.clear();
  }

  stop() {
    [...this.normal, ...this.priority].forEach((l) => l.done?.());
    this.normal = [];
    this.priority = [];
    this.webAudioStopper?.();
    this.mobileNativeStopper?.();
    if (this.sharedAudioEl) {
      try {
        this.sharedAudioEl.pause();
      } catch {}
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    this.playing = false;
  }

  get busy() {
    return this.playing || this.normal.length + this.priority.length > 0;
  }

  get waiting() {
    return this.normal.length;
  }

  get waitingPriority() {
    return this.priority.length;
  }

  quietForMs(now = Date.now()) {
    return this.busy ? 0 : now - this.lastSpokeAt;
  }

  private findVerifiedSystemVoice(targetLang: LiveLang): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (targetLang === 'vi') {
      return (
        voices.find(
          (v) =>
            /^vi(?:[-_]|$)/i.test((v.lang || '').trim()) ||
            /vietnam|tiếng việt|hoai\s*my|nam\s*minh/i.test(v.name || '')
        ) ?? null
      );
    }
    return voices.find((v) => /^en(?:[-_]|$)/i.test((v.lang || '').trim())) ?? null;
  }

  private async speakViaLocalSynthesis(text: string, lang: LiveLang): Promise<void> {
    if (this.mobileNativeSpeaker) {
      const ok = await this.mobileNativeSpeaker(text, this.rate, lang);
      if (ok) {
        const estWait = Math.min(8000, Math.max(1200, text.length * 65));
        await new Promise((r) => setTimeout(r, estWait));
        return;
      }
    }
    const matchedVoice = this.findVerifiedSystemVoice(lang);
    if (!matchedVoice) return; // 🚨 MANDATORY: Tuyệt đối KHÔNG gọi speechSynthesis nếu không có đúng giọng ngôn ngữ đích!

    await new Promise<void>((resolve) => {
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.voice = matchedVoice;
        utter.lang = matchedVoice.lang || (lang === 'en' ? 'en-US' : 'vi-VN');
        utter.rate = this.rate;
        utter.volume = this.volume;
        const timer = setTimeout(resolve, 10_000);
        utter.onend = () => {
          clearTimeout(timer);
          resolve();
        };
        utter.onerror = () => {
          clearTimeout(timer);
          resolve();
        };
        window.speechSynthesis.speak(utter);
      } catch {
        resolve();
      }
    });
  }

  private async playViaSingletonAudioFallback(buf: ArrayBuffer): Promise<boolean> {
    try {
      if (!this.sharedAudioEl) {
        this.sharedAudioEl = new Audio();
      }
      if (this.sharedBlobUrl) {
        URL.revokeObjectURL(this.sharedBlobUrl);
        this.sharedBlobUrl = null;
      }
      const isWav =
        buf.byteLength > 12 &&
        new Uint8Array(buf, 0, 4).every((b, idx) => b === [0x52, 0x49, 0x46, 0x46][idx]);
      const blob = new Blob([buf], { type: isWav ? 'audio/wav' : 'audio/mpeg' });
      this.sharedBlobUrl = URL.createObjectURL(blob);
      const el = this.sharedAudioEl;
      el.src = this.sharedBlobUrl;
      el.volume = this.volume;
      await new Promise<void>((resolve) => {
        const safety = setTimeout(resolve, 18_000);
        const done = () => {
          clearTimeout(safety);
          resolve();
        };
        el.onended = done;
        el.onerror = done;
        el.play().catch((e) => {
          if (e?.name === 'NotAllowedError') this.onBlocked?.();
          done();
        });
      });
      return true;
    } catch {
      return false;
    }
  }

  private async next() {
    if (this.playing) return;
    const now = Date.now();
    let line: Line | undefined;
    while ((line = this.priority.shift() ?? this.normal.shift())) {
      if (now - line.at < MAX_WAIT_MS && !containsBanned(line.text)) break;
      line.done?.();
    }
    if (!line) return;
    this.playing = true;
    try {
      const buf = await this.fetchTtsBuffer(line.text, line.lang, false);
      if (buf && this.webAudioPlayer) {
        const res = await this.webAudioPlayer(buf, this.volume, 1);
        if (res === 'blocked') {
          this.onBlocked?.();
        } else if (res === 'failed') {
          await this.playViaSingletonAudioFallback(buf);
        }
      } else if (buf) {
        await this.playViaSingletonAudioFallback(buf);
      } else {
        await this.speakViaLocalSynthesis(line.text, line.lang);
      }
    } finally {
      line.done?.();
      this.playing = false;
      this.lastSpokeAt = Date.now();
      void this.next();
    }
  }
}

export const voice = new Voice();

export { speakableName, safeDisplayName, isSyntheticTestAccount } from './names';
