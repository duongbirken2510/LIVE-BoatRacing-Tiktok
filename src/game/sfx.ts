import type { View } from './dua';

/**
 * Âm thanh đua ghe lễ hội & Bộ phát Giọng Đọc AI 24/7 bằng Web Audio API (0% bản quyền, 0 WebMediaPlayer leak!).
 * - Giải mã trực tiếp `ArrayBuffer` qua `AudioContext.decodeAudioData` + `AudioBufferSourceNode` -> `voiceGain`
 *   giúp treo LIVE 24/7 trên OBS / TikTok LIVE Studio / Android APK không bao giờ chạm trần 75-150 WebMediaPlayer.
 * - Tự động pre-ducking nhạc trống xuống 20% khi Bình luận viên AI phát biểu.
 */
export type SfxName = 'chieng' | 'len' | 'vut' | 'bung' | 'kenHieu' | 'phao' | 'thuyTrieu' | 'chucPhuc';

type Mode = 'tat' | 'dua' | 'rut' | 'nghi';
const BPM: Record<Exclude<Mode, 'tat'>, number> = { dua: 112, rut: 150, nghi: 84 };

class Sfx {
  volume = 0.35;
  musicVolume = 0.22;
  voiceVolume = 1.0;
  masterEnabled = true;
  canOutput = true;

  private ctx: AudioContext | null = null;
  private voiceGain: GainNode | null = null;
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private lastAt: Partial<Record<SfxName, number>> = {};
  private mode: Mode = 'tat';
  private beat = 0;
  private nextBeat = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private duck = 1;

  private get c(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = 1.35 * this.voiceVolume;
      this.voiceGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  resume() {
    try {
      const ctx = this.c;
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    } catch {
      // trình duyệt chưa mở khóa gesture
    }
  }

  setVolumes(musicVol0to100: number, sfxVol0to100: number, mcVol0to100?: number) {
    this.musicVolume = Math.max(0, Math.min(1, musicVol0to100 / 100));
    this.volume = Math.max(0, Math.min(1, sfxVol0to100 / 100));
    if (typeof mcVol0to100 === 'number') {
      this.voiceVolume = Math.max(0, Math.min(1, mcVol0to100 / 100));
      this.syncGains();
    }
    if (this.musicVolume <= 0 && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.mode = 'tat';
    }
  }

  syncGains() {
    if (this.voiceGain && this.ctx) {
      const target = this.masterEnabled && this.canOutput ? 1.35 * this.voiceVolume : 0;
      this.voiceGain.gain.setValueAtTime(target, this.ctx.currentTime);
    }
  }

  /**
   * Phát âm thanh TTS trực tiếp qua WebAudio AudioBufferSourceNode (0 WebMediaPlayer vĩnh viễn!).
   */
  async playVoiceArrayBuffer(
    rawBuf: ArrayBuffer,
    vol: number,
    playbackRate = 1
  ): Promise<'played' | 'blocked' | 'failed'> {
    this.voiceVolume = Number.isFinite(vol) ? Math.min(1, Math.max(0, vol)) : 1;
    let ctx: AudioContext;
    try {
      ctx = this.c;
    } catch {
      return 'failed';
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // bị chặn autoplay
      }
      if ((ctx.state as string) === 'suspended') return 'blocked';
    }

    try {
      this.stopVoiceBuffer();
      const copy = rawBuf.slice(0);
      const decoded = await ctx.decodeAudioData(copy);
      if (!this.canOutput || !this.masterEnabled || this.voiceVolume <= 0) return 'played';

      this.duck = 0.22;
      this.syncGains();
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      if (Number.isFinite(playbackRate) && playbackRate > 0.5 && playbackRate < 2.0 && Math.abs(playbackRate - 1) > 0.02) {
        src.playbackRate.value = playbackRate;
      }
      src.connect(this.voiceGain!);
      this.activeVoiceSource = src;

      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(safetyTimer);
          try {
            src.disconnect();
          } catch {}
          if (this.activeVoiceSource === src) {
            this.activeVoiceSource = null;
            this.duck = 1;
          }
          resolve();
        };
        const estMs = Math.ceil((decoded.duration / Math.max(0.5, playbackRate)) * 1000) + 1500;
        const safetyTimer = setTimeout(finish, estMs);
        src.onended = finish;
        src.start(0);
      });
      return 'played';
    } catch {
      this.duck = 1;
      return 'failed';
    }
  }

  stopVoiceBuffer() {
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.onended = null;
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {}
      this.activeVoiceSource = null;
    }
    this.duck = 1;
  }

  play(name: SfxName, minGapMs = 80) {
    if (this.volume <= 0 || !this.masterEnabled || !this.canOutput) return;
    const now = performance.now();
    if (now - (this.lastAt[name] ?? -Infinity) < minGapMs) return;
    this.lastAt[name] = now;
    try {
      SYNTH[name](this.c, this.volume);
    } catch {
      // trình duyệt chưa cho phát
    }
  }

  watch(prev: View | null, v: View, dangNoi: boolean) {
    this.duck = dangNoi ? 0.22 : 1;
    if (v.phase === 'nghiLive') {
      if (prev && prev.phase !== 'nghiLive') {
        this.play('chieng');
        setTimeout(() => this.play('phao'), 450);
      }
      this.music('tat');
      return;
    }
    this.music(v.phase === 'dua' ? (v.nuocRut ? 'rut' : 'dua') : v.phase === 'chuyen' ? 'tat' : 'nghi');
    if (!prev) return;
    if (prev.phase !== 'dua' && v.phase === 'dua') this.play('chieng');
    if (prev.phase === 'dua' && v.phase === 'ketQua') {
      this.play('chieng');
      setTimeout(() => this.play('kenHieu'), 700);
    }
    if (prev.phase !== 'sacPhong' && v.phase === 'sacPhong') this.play('phao');
    if (v.thuyTrieu && !prev.thuyTrieu) this.play('thuyTrieu', 500);
    if (v.banner && v.banner.id !== prev.banner?.id) {
      const td = v.banner.tieuDe;
      this.play(td.includes('VŨ MÔN') || td.includes('DRAGON LEAP') ? 'vut' : 'bung');
    }
    if (v.toast && v.toast.id !== prev.toast?.id) this.play('len', 400);
    if (v.quaLon && v.quaLon.id !== prev.quaLon?.id) this.play('phao');
    const tangCu = new Set(prev.ghe.filter((g) => g.tangToc).map((g) => g.tinh));
    if (v.ghe.some((g) => g.tangToc && !tangCu.has(g.tinh))) this.play('vut', 300);
  }

  music(mode: Mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === 'tat' || this.musicVolume <= 0 || !this.masterEnabled || !this.canOutput) {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      return;
    }
    if (this.timer) return;
    try {
      this.nextBeat = this.c.currentTime + 0.1;
    } catch {
      return;
    }
    this.timer = setInterval(() => this.lich(), 50);
  }

  private lich() {
    if (this.mode === 'tat' || !this.ctx || this.musicVolume <= 0 || !this.masterEnabled || !this.canOutput) return;
    const c = this.ctx;
    const spb = 60 / BPM[this.mode] / 2;
    while (this.nextBeat < c.currentTime + 0.2) {
      const t = this.nextBeat;
      const b = this.beat % 8;
      const v = this.musicVolume * this.duck;
      if (b === 0 || b === 4) trong(c, t, v * 1.2, 70);
      if (this.mode !== 'nghi' && (b === 2 || b === 6)) trong(c, t, v * 0.7, 90);
      if (this.mode === 'rut' && b % 2 === 1) trong(c, t, v * 0.5, 110);
      if (b === 3 || b === 7) cac(c, t, v * 0.6);
      if (this.mode === 'nghi' && b === 6) cac(c, t, v * 0.4);
      this.nextBeat += spb;
      this.beat++;
    }
  }
}

function trong(c: AudioContext, t: number, v: number, f: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(f * 1.8, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
  g.gain.setValueAtTime(Math.max(0.001, v), t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + 0.4);
}

function cac(c: AudioContext, t: number, v: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'square';
  o.frequency.setValueAtTime(820, t);
  g.gain.setValueAtTime(Math.max(0.001, v * 0.35), t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + 0.08);
}

function tieng(c: AudioContext, t: number, f: number, dur: number, v: number, type: OscillatorType = 'sine', f2?: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function nhieu(c: AudioContext, t: number, dur: number, v: number, f0: number, f1: number) {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource();
  s.buffer = buf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(f0, t);
  bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(Math.max(0.001, v), t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(bp).connect(g).connect(c.destination);
  s.start(t);
}

const SYNTH: Record<SfxName, (c: AudioContext, v: number) => void> = {
  chieng: (c, v) => {
    const t = c.currentTime;
    [196, 293, 392, 523].forEach((f, i) => tieng(c, t, f, 2.4 - i * 0.3, v * (0.5 - i * 0.08), 'sine', f * 0.98));
  },
  len: (c, v) => {
    const t = c.currentTime;
    tieng(c, t, 1318, 0.25, v * 0.25);
    tieng(c, t + 0.08, 1760, 0.3, v * 0.2);
  },
  vut: (c, v) => nhieu(c, c.currentTime, 0.6, v * 0.9, 400, 3000),
  bung: (c, v) => {
    const t = c.currentTime;
    tieng(c, t, 300, 0.25, v * 0.4, 'triangle', 900);
    trong(c, t, v * 0.8, 60);
  },
  kenHieu: (c, v) => {
    const t = c.currentTime;
    [523, 659, 784, 1046].forEach((f, i) => tieng(c, t + i * 0.14, f, i === 3 ? 0.9 : 0.2, v * 0.3, 'sawtooth'));
  },
  phao: (c, v) => {
    const t = c.currentTime;
    for (let i = 0; i < 5; i++) nhieu(c, t + i * 0.18, 0.4, v * 0.7, 2500, 300);
  },
  thuyTrieu: (c, v) => {
    const t = c.currentTime;
    [392, 523, 659, 784, 1046].forEach((f, i) => tieng(c, t + i * 0.09, f, 0.55, v * 0.32, 'triangle'));
    nhieu(c, t, 0.75, v * 0.5, 300, 2200);
  },
  chucPhuc: (c, v) => {
    const t = c.currentTime;
    [523, 659, 784, 1046].forEach((f, i) => tieng(c, t + i * 0.1, f, 0.6, v * 0.22, 'sine'));
  },
};

export const sfx = new Sfx();
