import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveEvents } from '../live/useLiveEvents';
import type { CaiDat, HoSoTayCheoClient, LiveLang, LiveStatus, VieneuStatus } from '../live/types';
import { voice, speakableName, safeDisplayName, isSyntheticTestAccount } from '../live/voice';
import { NameBatcher } from '../live/scoreboard';
import { GiftThanker, makePicker, OncePerPerson } from '../live/chatter';
import { IS_STAGE, MUTE } from '../live/page';
import {
  DuagheNative,
  fetchMobileTtsArrayBuffer,
  IS_ANDROID_APP,
  IS_CAPACITOR_ANDROID,
} from '../mobile/nativeBridge';
import {
  mobileReadBangVang,
  mobileReadTayCheo,
  mobileRecordBangVang,
  mobileRecordTayCheo,
} from '../mobile/mobileRuntime';
import { sfx } from './sfx';
import { GAME } from './config';
import { DuaGhe, type Ev, type HoSoEntry, type View } from './dua';
import { SO_TINH, TINH_BY_ID } from './tinh';
import { renderSafeWishBlessing } from './wishClassifier';

const pick = makePicker();
const post = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(
    () => undefined
  );

const DEFAULT_CAI_DAT: CaiDat = {
  tieuDe: '',
  tieuDePhu: '',
  duaSec: GAME.duaSec,
  anQua: IS_ANDROID_APP,
  choDoiGhe: true,
  botSimEnabled: false,
  wishVoiceEnabled: true,
  liveLang: 'vi',
  musicVol: 22,
  sfxVol: 35,
  mcVol: 100,
};

function mapHoSoToClientList(raw: Record<string, HoSoEntry>): HoSoTayCheoClient[] {
  return Object.entries(raw || {})
    .filter(([id, h]) => h && h.tongNhip > 0 && !isSyntheticTestAccount(id, h.name || ''))
    .map(([id, h]) => ({
      id,
      name: h.name || id,
      avatar: h.avatar || '',
      tinh: h.tinh ? (TINH_BY_ID.get(h.tinh)?.ten ?? h.tinh) : '',
      tongNhip: h.tongNhip || 0,
      sacPhong: h.sacPhong || 0,
      updatedAt: h.updatedAt || 0,
    }))
    .sort((a, b) => b.tongNhip - a.tongNhip || b.sacPhong - a.sacPhong)
    .slice(0, 30);
}

/**
 * Trang Stage (`/?view=stage`) hoặc Android `.APK` chạy lõi DuaGhe, điều phối giọng đọc AI WebAudio 24/7 & gửi ảnh chụp trạng thái.
 * Trang điều khiển PC nhận trạng thái xem trước im lặng (kèm GPU Saver khi OBS đã mở Stage).
 */
export function useGame() {
  const IS_AUDIO_STAGE = IS_STAGE || IS_ANDROID_APP;
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [vieneu, setVieneu] = useState<VieneuStatus | null>(null);
  const [stageCount, setStageCount] = useState(IS_ANDROID_APP ? 1 : 0);
  const stageCountRef = useRef(IS_ANDROID_APP ? 1 : 0);
  stageCountRef.current = stageCount;

  const [view, setView] = useState<View | null>(null);
  const [tayCheoList, setTayCheoList] = useState<HoSoTayCheoClient[]>([]);
  const [channelName, setChannelName] = useState(GAME.defaultChannelName);
  const channelRef = useRef(GAME.defaultChannelName);
  channelRef.current = channelName;

  const [caiDatGoc, setCaiDatGoc] = useState<CaiDat>(DEFAULT_CAI_DAT);
  const langRef = useRef<LiveLang>('vi');
  langRef.current = caiDatGoc.liveLang || 'vi';

  const isEn = caiDatGoc.liveLang === 'en';
  const rawTitle = (caiDatGoc.tieuDe || '').trim();
  const rawSub = (caiDatGoc.tieuDePhu || '').trim();
  const caiDat: CaiDat = {
    ...caiDatGoc,
    tieuDe:
      !rawTitle || (isEn && rawTitle.toUpperCase() === GAME.tieuDeMacDinh)
        ? isEn
          ? GAME.tieuDeMacDinhEn
          : GAME.tieuDeMacDinh
        : rawTitle,
    tieuDePhu:
      !rawSub || (isEn && rawSub.toUpperCase() === GAME.tieuDePhu)
        ? isEn
          ? GAME.tieuDePhuEn
          : GAME.tieuDePhu
        : rawSub,
  };

  const [room] = useState(() => new DuaGhe());
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    Object.assign(window as unknown as Record<string, unknown>, { __room: room, __sfx: sfx });
  }

  const isInQuietZone = (now = Date.now()) => {
    if (room.phase !== 'dua') return true;
    return (room.endsAt - now) / 1000 <= 7;
  };

  const getEffectiveChannel = () => {
    const cur = channelRef.current;
    if (langRef.current === 'en' && (!cur || cur === GAME.defaultChannelName)) {
      return GAME.defaultChannelNameEn;
    }
    return cur || GAME.defaultChannelName;
  };

  const [talk] = useState(() => ({
    greeter: new NameBatcher(
      GAME.greetEveryMs,
      GAME.namesPerGreeting,
      (names) => {
        const l = langRef.current;
        voice.say(GAME.greeting(joinNames(names, l), getEffectiveChannel(), l));
      },
      () => voice.busy || voice.waiting >= 1 || voice.quietForMs() < 1200 || isInQuietZone()
    ),
    gifts: new GiftThanker(GAME.giftThanksCooldownMs, GAME.bigGiftCoins),
    follows: new OncePerPerson(),
    lenLuc: 0,
    binhLuc: 0,
  }));

  const refreshPersistence = useCallback(async () => {
    try {
      if (IS_ANDROID_APP) {
        const b = await mobileReadBangVang();
        if (b?.thang) room.bang = b.thang;
        if (b?.thangTuan) room.bangTuan = b.thangTuan;
        const m = await mobileReadTayCheo();
        if (m && typeof m === 'object') {
          room.hoSo = m;
          setTayCheoList(mapHoSoToClientList(m));
        }
        return;
      }
      const [bRes, tRes] = await Promise.all([
        fetch('/api/bang-vang').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/tay-cheo').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      if (bRes?.thang) room.bang = bRes.thang;
      if (bRes?.thangTuan) room.bangTuan = bRes.thangTuan;
      if (tRes && typeof tRes === 'object') {
        room.hoSo = tRes;
        setTayCheoList(mapHoSoToClientList(tRes));
      }
    } catch {
      // bỏ qua lỗi mạng cục bộ
    }
  }, [room]);

  const applyCaiDat = (c: CaiDat) => {
    const merged: CaiDat = {
      ...DEFAULT_CAI_DAT,
      ...c,
      liveLang: c.liveLang === 'en' ? 'en' : 'vi',
    };
    setCaiDatGoc(merged);
    langRef.current = merged.liveLang;
    room.setLang(merged.liveLang);
    room.setDuaSec(merged.duaSec);
    room.choDoiGhe = merged.choDoiGhe;
    room.wishVoiceEnabled = merged.wishVoiceEnabled;
    room.setBotSim(merged.botSimEnabled);
    voice.setLang(merged.liveLang);

    if (IS_AUDIO_STAGE && !MUTE) {
      sfx.canOutput = voice.speaker;
      sfx.setVolumes(merged.musicVol, merged.sfxVol, merged.mcVol);
      voice.setVolume(merged.mcVol / 100);
    } else {
      sfx.canOutput = false;
    }
  };

  const speak = (ev: Ev) => {
    const lang = langRef.current;
    const L = lang === 'en' ? GAME.loiEn : GAME.loi;
    const now = Date.now();
    switch (ev.t) {
      case 'chuyen': {
        voice.say(pick(L.chuyen)?.(ev.chang) ?? '', true);
        if (room.ghe.has(room.chang.nha)) voice.say(pick(L.sanNha)?.(ev.nha) ?? '', true);
        return;
      }
      case 'len': {
        if (isInQuietZone(now)) return;
        if (ev.daoBienDong) {
          return voice.say(pick(L.bienDong)?.(ev.daoBienDong, ev.tinh) ?? '', true);
        }
        if (ev.tinhMoi) return voice.say(pick(L.tinhMoi)?.(ev.tinh) ?? '');
        if (now - talk.lenLuc > 6000 && voice.waiting < 2) {
          talk.lenLuc = now;
          const ten = speakableName(ev.name, lang);
          voice.say(ev.doiGhe ? (pick(L.doiGhe)?.(ten, ev.tinh) ?? '') : (pick(L.len)?.(ten, ev.tinh) ?? ''));
        }
        return;
      }
      case 'lenCap':
        return voice.say(pick(L.lenCap)?.(ev.tinh, ev.cap) ?? '', true);
      case 'thuyTrieu':
        return voice.say(pick(L.thuyTrieu) ?? '', true);
      case 'chiaSeThuong':
        sfx.play('phao', 300);
        return voice.say(pick(L.chiaSeThuong) ?? '', true);
      case 'chucPhuc': {
        sfx.play('chucPhuc', 500);
        if (isInQuietZone(now) || voice.waiting >= 2) return;
        const ten = speakableName(ev.name, lang);
        return voice.say(renderSafeWishBlessing(ev.topic, ten, lang));
      }
      case 'caChep':
        return voice.say(pick(L.caChep)?.(ev.tinh) ?? '', true);
      case 'vuMon':
        return voice.say(pick(L.vuMon)?.(ev.tinh) ?? '', true);
      case 'caChepTruot':
        if (isInQuietZone(now)) return;
        return voice.say(pick(L.caChepTruot)?.(ev.tinh) ?? '');
      case 'sucRong':
        return voice.say(pick(L.sucRong)?.(ev.tinh) ?? '', true);
      case 'songHep':
        return voice.say(pick(L.songHep) ?? '', true);
      case 'senNo':
        return voice.say(pick(L.senNo) ?? '', true);
      case 'vuot':
        return voice.say(pick(L.vuot)?.(ev.tinh) ?? '', true);
      case 'daiChien':
        if (isInQuietZone(now)) return;
        return voice.say(pick(L.daiChien)?.(ev.a, ev.b) ?? '');
      case 'nuocRut':
        return voice.say(pick(L.nuocRut)?.(ev.dau, String(ev.cach)) ?? '', true);
      case 'tiepSuc':
        if (isInQuietZone(now)) return;
        return voice.say(pick(L.tiepSuc)?.(speakableName(ev.name, lang), ev.tinh) ?? '');
      case 'ketQua': {
        // Layer 1 Anti-Cut: Xóa hàng chờ bình luận cũ nhưng KHÔNG cắt ngang câu đang phát dở trên loa
        voice.clearPending(false);
        const nhat = ev.top[0];
        if (!nhat) return voice.say(L.khongAi, true);
        voice.say(pick(L.ketQua)?.(nhat.tinh, String(nhat.m)) ?? '', true);
        if (ev.lienTiep >= 2) voice.say(L.lienTiep(nhat.tinh, ev.lienTiep), true);
        return;
      }
      case 'thang':
        if (voice.speaker) {
          if (IS_ANDROID_APP) {
            void mobileRecordBangVang(ev.tinh).then((b) => {
              if (b?.thang) room.bang = b.thang;
              if (b?.thangTuan) room.bangTuan = b.thangTuan;
            });
          } else {
            void post('/api/bang-vang', { tinh: ev.tinh })
              .then((r) => r?.json())
              .then((b) => {
                if (b?.thang) room.bang = b.thang;
                if (b?.thangTuan) room.bangTuan = b.thangTuan;
              });
          }
        }
        return;
      case 'luuTayCheo':
        if (voice.speaker) {
          if (IS_ANDROID_APP) {
            void mobileRecordTayCheo(ev.list, ev.mvpId).then(() => refreshPersistence());
          } else {
            void post('/api/tay-cheo', { list: ev.list, mvpId: ev.mvpId }).then(() => refreshPersistence());
          }
        } else {
          setTayCheoList(mapHoSoToClientList(room.hoSo));
        }
        return;
      case 'sacPhong':
        return voice.say(L.sacPhong(speakableName(ev.name, lang), ev.tinh, ev.nhip, ev.danhHieu), true);
      case 'chonSong':
        return voice.say(L.chonSong(ev.ten[0] ?? '', ev.ten[1] ?? '', ev.ten[2] ?? ''), true);
      case 'chotSong':
        return voice.say(L.chotSong(ev.chang), true);
      case 'qua': {
        if (!talk.gifts.shouldThank(ev.name, ev.coins, voice.waitingPriority)) return;
        const ten = speakableName(ev.name, lang);
        return voice.say(
          ev.tinh ? pick(L.camQua)!(ten, ev.tinh, String(ev.giay)) : L.camQuaChuaGhe(ten, String(ev.giay || 2)),
          true
        );
      }
      case 'congBu':
        return voice.say(L.congBu(speakableName(ev.name, lang), ev.tinh, String(ev.giay)), true);
      case 'nghiLive':
        voice.stop();
        return voice.say(L.nghiLive(getEffectiveChannel(), ev.topTinh), true);
    }
  };

  const binh = (now: number) => {
    if (
      room.phase !== 'dua' ||
      isInQuietZone(now) ||
      voice.busy ||
      voice.quietForMs(now) < 8000 ||
      now - talk.binhLuc < GAME.idleCommentaryEveryMs
    ) {
      return;
    }
    talk.binhLuc = now;
    const v = room.view(now);
    const B = langRef.current === 'en' ? GAME.loiEn.binh : GAME.loi.binh;
    const [a, b] = v.ghe;
    const r = Math.random();
    let line: string | undefined;
    if (a && b && a.m - b.m < 15 && a.m > 20) line = pick(B.sat)?.(a.ten, b.ten);
    else if (a && r < 0.35) line = pick(B.dan)?.(a.ten, String(Math.round(a.m - (b?.m ?? 0))));
    else if (v.ghe.length >= 3 && r < 0.55) line = pick(B.cuoi)?.(v.ghe[v.ghe.length - 1].ten);
    else line = pick(B.moi)?.(String(SO_TINH - v.soDangDua));
    if (line) voice.say(line);
  };

  const isEngineOwner = () => IS_AUDIO_STAGE || stageCountRef.current === 0;

  useLiveEvents({
    onStatus: setStatus,
    onVieneu: (v) => {
      setVieneu(v);
      if (v?.voice) voice.setVoiceKey(v.voice);
    },
    onStages: (count) => setStageCount(IS_ANDROID_APP ? 1 : count),
    onGameState: (s) => !IS_AUDIO_STAGE && setView(s),
    onCaiDat: applyCaiDat,

    onChat: (e) => {
      if (!isEngineOwner()) return;
      const lang = langRef.current;
      room.chat(
        { id: e.username, name: safeDisplayName(e.nickname, e.username, lang), avatar: e.avatar, comment: e.comment },
        Date.now()
      );
    },

    onGift: (e) => {
      if (!isEngineOwner()) return;
      const lang = langRef.current;
      const name = safeDisplayName(e.nickname, e.username, lang);
      room.qua(
        {
          id: e.username,
          name,
          avatar: e.avatar,
          gift: e.giftName,
          count: e.repeatCount,
          coins: e.diamondCount * e.repeatCount,
        },
        Date.now()
      );
    },

    onMember: (e) => {
      if (!IS_AUDIO_STAGE || room.phase === 'nghiLive') return;
      const lang = langRef.current;
      const fallbackWord = lang === 'en' ? 'friend' : 'bạn';
      const spoken = speakableName(safeDisplayName(e.nickname, e.username, lang), lang);
      if (spoken !== fallbackWord) talk.greeter.add(e.username, spoken);
    },

    onLike: (e) => {
      if (isEngineOwner()) room.tim(e.username, e.likeCount, Date.now(), e.avatar);
    },

    onShare: (e) => {
      if (!isEngineOwner()) return;
      const lang = langRef.current;
      room.share(
        { id: e.username, name: safeDisplayName(e.nickname, e.username, lang), avatar: e.avatar },
        Date.now()
      );
    },

    onFollow: (e) => {
      if (!IS_AUDIO_STAGE || room.phase === 'nghiLive' || isInQuietZone()) return;
      if (talk.follows.first(e.username)) {
        const lang = langRef.current;
        voice.say(
          GAME.thankFollow(
            speakableName(safeDisplayName(e.nickname, e.username, lang), lang),
            getEffectiveChannel(),
            lang
          )
        );
      }
    },

    onControl: (c) => {
      if (c.action === 'setName' && c.text) setChannelName(c.text);
      if (c.action === 'setVoice') {
        if (c.text) voice.setVoiceKey(c.text);
        voice.clearPrefetch();
      }
      if (!isEngineOwner()) return;
      const now = Date.now();
      if (IS_AUDIO_STAGE && c.action === 'speak' && c.text) voice.say(c.text, true);
      if (IS_AUDIO_STAGE && c.action === 'setRate' && c.text) {
        voice.rate = Number(c.text) || 1;
        voice.clearPrefetch();
      }
      if (c.action === 'reset') {
        if (IS_AUDIO_STAGE) voice.stop();
        room.xoaHet(now);
      }
      if (c.action === 'custom' && c.text) {
        if (c.text === 'vongmoi') {
          if (IS_AUDIO_STAGE) voice.stop();
          room.vongMoi(now);
        } else if (c.text === 'nuocrut') {
          room.toiNuocRut(now);
        } else if (c.text === 'tatlive') {
          room.tatLive(now);
        } else if (c.text.startsWith('chang:')) {
          if (IS_AUDIO_STAGE) voice.stop();
          room.chonChangNgay(c.text.slice(6), now);
        } else if (c.text.startsWith('sukien:')) {
          const sk = c.text.slice(7) as 'caChep' | 'sucRong' | 'songHep' | 'senNo';
          room.kichHoatSuKien(sk, now);
        }
      }
    },
  });

  // Khi chưa mở link Stage trong OBS (stageCount === 0 trên PC Dashboard), tự chạy bản xem thử im lặng
  useEffect(() => {
    if (IS_AUDIO_STAGE) return;
    void refreshPersistence();
    if (stageCount > 0) return;
    sfx.canOutput = false;
    const id = setInterval(() => {
      const now = Date.now();
      room.tick(now, false);
      room.lay();
      setView(room.view(now));
    }, 250);
    return () => clearInterval(id);
  }, [IS_AUDIO_STAGE, stageCount, room, refreshPersistence]);

  // Luồng chính cho Stage 9:16 (OBS / TikTok LIVE Studio) và ứng dụng Android `.APK`
  useEffect(() => {
    if (!IS_AUDIO_STAGE) return;

    voice.webAudioPlayer = (buf, vol, rate) => sfx.playVoiceArrayBuffer(buf, vol, rate);
    voice.webAudioStopper = () => sfx.stopVoiceBuffer();

    if (IS_ANDROID_APP) {
      voice.setMobileMode(true);
      if (IS_CAPACITOR_ANDROID) {
        voice.mobileBufferFetcher = fetchMobileTtsArrayBuffer;
        voice.mobileNativeSpeaker = async (t, r, l) =>
          (await DuagheNative.speakTts({ text: t, rate: r, lang: l })).ok;
        voice.mobileNativeStopper = () => {
          void DuagheNative.stopTts();
        };
      }
    }

    let lastPost = 0;
    let prev: View | null = null;
    void refreshPersistence();

    const prefetchPool = langRef.current === 'en'
      ? [...GAME.loiEn.songHep, ...GAME.loiEn.senNo, ...GAME.loiEn.thuyTrieu]
      : [...GAME.loi.songHep, ...GAME.loi.senNo, ...GAME.loi.thuyTrieu];
    prefetchPool.forEach((t) => voice.prefetch(t));

    if (MUTE) {
      sfx.canOutput = false;
      sfx.setVolumes(0, 0, 0);
    } else {
      sfx.canOutput = true;
    }

    const unlockGesture = () => sfx.resume();
    window.addEventListener('pointerdown', unlockGesture, { passive: true });

    const id = setInterval(() => {
      const now = Date.now();
      // Layer 2 Anti-Cut: Giữ 450ms đệm im lặng cuối câu ở pha Kết Quả / Sắc Phong / Chọn Sông để OBS không cắt âm tiết cuối
      const holdForVoice = voice.busy || voice.quietForMs(now) < 450;
      room.tick(now, holdForVoice);
      room.lay().forEach(speak);
      binh(now);
      const v = room.view(now);
      setView(v);
      if (voice.speaker && !MUTE) {
        sfx.canOutput = true;
        sfx.watch(prev, v, voice.busy);
      } else {
        sfx.music('tat');
      }
      prev = v;
      if (!IS_ANDROID_APP && voice.speaker && now - lastPost >= 500) {
        lastPost = now;
        void post('/api/game/state', v);
      }
    }, 250);

    const share = setInterval(() => {
      if (room.phase !== 'dua' || isInQuietZone() || voice.busy) return;
      const pool = langRef.current === 'en' ? GAME.shareLinesEn : GAME.shareLines;
      const line = pick(pool);
      if (line) voice.say(line);
    }, GAME.shareReminderEveryMs);

    return () => {
      window.removeEventListener('pointerdown', unlockGesture);
      clearInterval(id);
      clearInterval(share);
    };
  }, [IS_AUDIO_STAGE, refreshPersistence]);

  return { status, vieneu, stageCount, channelName, view, caiDat, tayCheoList, refreshPersistence };
}

export type GameState = ReturnType<typeof useGame>;

function joinNames(names: string[], lang: LiveLang = 'vi') {
  const conj = lang === 'en' ? 'and' : 'và';
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} ${conj} ${names[names.length - 1]}` : names[0] ?? '';
}
