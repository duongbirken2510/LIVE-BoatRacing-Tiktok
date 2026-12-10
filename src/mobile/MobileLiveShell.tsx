import { useEffect, useRef, useState } from 'react';
import { CHANG, tenChangTheoNgonNgu } from '../game/chang';
import { GameStage } from '../game/GameStage';
import { sfx } from '../game/sfx';
import type { GameState } from '../game/useGame';
import { pushCaiDat, sendControl } from '../live/page';
import { StageFrame } from '../live/StageFrame';
import { connectMobileTikTokRoom, disconnectMobileTikTokRoom } from './mobileRuntime';
import { DuagheNative, IS_CAPACITOR_ANDROID, readPersistentJson, writePersistentJson } from './nativeBridge';
import {
  AndroidCommunityGate,
  readAndroidCommunityLicense,
  retryAndroidCommunitySyncIfNeeded,
} from './AndroidCommunityGate';

const PREF_LAST_USER = 'duaghe_mobile_last_user_v2';
type OffLiveGateStep = 'hidden' | 'confirm_off_live' | 'guide';

export function MobileLiveShell({ game }: { game: GameState }) {
  const { status, caiDat, view } = game;
  const isEn = caiDat.liveLang === 'en';
  const dangNghiLive = view?.phase === 'nghiLive';

  const [hudOpen, setHudOpen] = useState(true);
  const [communityChecked, setCommunityChecked] = useState(false);
  const [communityActivated, setCommunityActivated] = useState(false);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [offLiveCountdown, setOffLiveCountdown] = useState<number | null>(null);
  const [gateStep, setGateStep] = useState<OffLiveGateStep>('hidden');

  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevConnectedRef = useRef(false);

  const showToast = (text: string, ms = 4200) => {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), ms);
  };

  // Bật chế độ toàn màn hình tràn viền & nạp lại @username lần trước
  useEffect(() => {
    if (IS_CAPACITOR_ANDROID) {
      void DuagheNative.setImmersiveMode({ enabled: true }).catch(() => {});
    }
    void readPersistentJson<string>(PREF_LAST_USER, '').then((u) => {
      if (u) setUsername(u);
    });
    let syncTimer: ReturnType<typeof setTimeout> | null = null;
    void readAndroidCommunityLicense().then((lic) => {
      setCommunityActivated(Boolean(lic?.activated));
      setCommunityChecked(true);
      if (lic?.activated && !lic.synced) {
        syncTimer = setTimeout(() => {
          void retryAndroidCommunitySyncIfNeeded();
        }, 2500);
      }
    });
    return () => {
      if (syncTimer) clearTimeout(syncTimer);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Tự động thu gọn bảng điều khiển sau 1.1s khi kết nối LIVE thành công để màn hình sạch 100%
  useEffect(() => {
    const nowConnected = Boolean(status?.isConnected);
    if (nowConnected && !prevConnectedRef.current) {
      setGateStep('hidden');
      const id = setTimeout(() => {
        setHudOpen(false);
        showToast(
          isEn
            ? '🎬 Screen locked cleanly · Press & hold top-left corner for 2s to open settings'
            : '🎬 Đã khóa gọn màn hình LIVE · Nhấn giữ 2 giây góc trái trên để mở cài đặt',
          4800
        );
      }, 1100);
      prevConnectedRef.current = true;
      return () => clearTimeout(id);
    }
    if (!nowConnected) {
      prevConnectedRef.current = false;
    }
  }, [status?.isConnected, isEn]);

  // Chặn phím Back vật lý trên Android tránh thoát nhầm khi đang phát LIVE
  useEffect(() => {
    try {
      window.history.pushState({ duagheGuard: true }, '');
    } catch {}
    const onPopState = () => {
      try {
        window.history.pushState({ duagheGuard: true }, '');
      } catch {}
      if (gateStep !== 'hidden') {
        setGateStep('hidden');
        return;
      }
      if (hudOpen && status?.isConnected) {
        setHudOpen(false);
        return;
      }
      showToast(
        isEn
          ? '🔒 Back guard active · Hold top-left corner 2s to open controls'
          : '🔒 Đã khóa chống thoát nhầm · Nhấn giữ 2 giây góc trái trên để mở bảng điều khiển',
        3200
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [hudOpen, gateStep, status?.isConnected, isEn]);

  // Đếm ngược 12s khi bấm Chào Xuống LIVE
  useEffect(() => {
    if (offLiveCountdown === null || offLiveCountdown <= 0) return;
    const t = setTimeout(() => {
      setOffLiveCountdown((c) => (c !== null && c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearTimeout(t);
  }, [offLiveCountdown]);

  const handleConnect = async () => {
    sfx.resume();
    if (!username.trim()) {
      showToast(isEn ? 'Please enter your @username currently LIVE!' : 'Vui lòng nhập @username tài khoản đang phát LIVE!');
      return;
    }
    setBusy(true);
    await writePersistentJson(PREF_LAST_USER, username.trim());
    const res = await connectMobileTikTokRoom(username.trim());
    setBusy(false);
    if (!res.success) {
      showToast(res.error || 'Không kết nối được phòng LIVE');
    }
  };

  const handleDisconnect = async () => {
    await disconnectMobileTikTokRoom();
    showToast(isEn ? 'Disconnected from TikTok LIVE room.' : 'Đã ngắt kết nối phòng LIVE.');
  };

  const handleWrapUpLive = async () => {
    setOffLiveCountdown(12);
    await sendControl('custom', 'tatlive');
    await disconnectMobileTikTokRoom();
    setHudOpen(false);
  };

  const startHoldOpen = () => {
    sfx.resume();
    if (hudOpen) return;
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      setHudOpen(true);
      if (IS_CAPACITOR_ANDROID) {
        void DuagheNative.setImmersiveMode({ enabled: true }).catch(() => {});
      }
    }, 1800);
  };

  const cancelHoldOpen = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  if (!communityChecked) {
    return (
      <div className="fixed inset-0 flex h-[100dvh] w-screen items-center justify-center bg-[#07151c] text-sm font-bold text-slate-300">
        ⏳ Đang kiểm tra bản quyền cộng đồng...
      </div>
    );
  }

  if (!communityActivated && !status?.isConnected) {
    return (
      <AndroidCommunityGate
        onEnterStage={(lic) => {
          setCommunityActivated(true);
          if (lic.tiktok && !username) setUsername(lic.tiktok);
        }}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 flex h-[100dvh] w-screen select-none items-center justify-center overflow-hidden bg-[#071a22] text-white"
      onPointerDown={() => sfx.resume()}
    >
      {/* SÂN KHẤU ĐUA GHE 9:16 TRÀN VIỀN 100% */}
      <StageFrame>
        <GameStage game={game} />
      </StageFrame>

      {/* VÙNG CHẠM ẨN GÓC TRÁI TRÊN: NHẤN GIỮ 1.8 GIÂY ĐỂ MỞ LẠI BẢNG CÀI ĐẶT (CHỐNG CHẠM NHẦM KHI LIVE) */}
      {!hudOpen && (
        <div
          className="fixed left-0 top-0 z-40 h-28 w-32"
          onPointerDown={startHoldOpen}
          onPointerUp={cancelHoldOpen}
          onPointerCancel={cancelHoldOpen}
          onPointerLeave={cancelHoldOpen}
        />
      )}

      {/* NÚT MỞ NHANH KHI CHƯA KẾT NỐI LIVE */}
      {!hudOpen && !status?.isConnected && (
        <button
          onClick={() => setHudOpen(true)}
          className="fixed right-3 top-3 z-40 rounded-full border border-amber-300/60 bg-[#071f2af0] px-3.5 py-1.5 text-xs font-extrabold text-amber-300 shadow-lg"
        >
          ⚙️ {isEn ? 'Setup LIVE' : 'Cài đặt LIVE'}
        </button>
      )}

      {/* THÔNG BÁO ĐẾM NGƯỢC 12S KHI CHÀO XUỐNG LIVE */}
      {offLiveCountdown !== null && (
        <div className="fixed inset-x-3 top-3 z-50 rounded-2xl border border-amber-300/60 bg-[#071f2af5] px-4 py-2.5 text-center text-xs font-extrabold text-amber-200 shadow-2xl">
          {offLiveCountdown > 0
            ? isEn
              ? `⏳ Broadcasting closing ceremony (${offLiveCountdown}s)... Wait before ending TikTok LIVE!`
              : `⏳ Đang phát lời chào tạm biệt (${offLiveCountdown}s)... Chờ hết đếm ngược rồi tắt LIVE nhé!`
            : isEn
              ? '✅ Closing ceremony complete! You can safely end your TikTok LIVE now.'
              : '✅ Đã phát trọn lời chào & nhắc Follow! Bạn có thể bấm kết thúc LIVE an toàn.'}
        </div>
      )}

      {/* TOAST TRẠNG THÁI GỌN NHẸ */}
      {toast && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 w-[90vw] max-w-sm -translate-x-1/2 rounded-2xl border border-teal-300/50 bg-[#061821f5] px-4 py-2.5 text-center text-xs font-bold text-teal-100 shadow-2xl">
          {toast}
        </div>
      )}

      {/* BẢNG ĐIỀU KHIỂN 1 TỜ GỌN GÀNG (BOTTOM SHEET) */}
      {hudOpen && (
        <div className="fixed inset-x-0 bottom-0 z-40 max-h-[78dvh] overflow-y-auto rounded-t-3xl border-t-2 border-amber-400/50 bg-[#071923f7] p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold text-amber-300">🐉 ĐUA GHE 34 TỈNH</span>
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300">
                  FREE 100%
                </span>
              </div>
              <div className="text-[11px] text-slate-300">
                {status?.isConnected
                  ? `🟢 @${status.username} · ${status.viewerCount} mắt · ${status.totalLikes} ♥`
                  : isEn
                    ? 'Enter your @username currently LIVE on TikTok'
                    : 'Nhập @username kênh đang phát LIVE để bắt đầu'}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => void pushCaiDat({ liveLang: isEn ? 'vi' : 'en' })}
                className="rounded-xl bg-slate-800 px-2.5 py-1.5 text-xs font-extrabold text-cyan-200 ring-1 ring-cyan-400/40"
              >
                {isEn ? '🇬🇧 EN' : '🇻🇳 VI'}
              </button>
              <button
                onClick={() => {
                  setHudOpen(false);
                  showToast(
                    isEn
                      ? 'Hold top-left corner 2s anytime to reopen settings'
                      : 'Nhấn giữ 2 giây góc trái trên màn hình để mở lại cài đặt',
                    3200
                  );
                }}
                className="rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200"
              >
                {isEn ? 'Hide ✕' : 'Ẩn gọn ✕'}
              </button>
            </div>
          </div>

          {/* Ô nhập @username + Kết nối */}
          <div className="flex gap-2">
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={isEn ? '@username currently LIVE' : 'Nhập @username đang LIVE'}
              className="min-w-0 flex-1 rounded-xl bg-slate-900 px-3 py-2.5 text-sm text-white outline-none ring-1 ring-slate-700 focus:ring-amber-400"
            />
            {status?.isConnected ? (
              <button
                onClick={() => void handleDisconnect()}
                className="rounded-xl bg-slate-800 px-3.5 py-2.5 text-xs font-extrabold text-rose-300 ring-1 ring-rose-400/40"
              >
                {isEn ? 'Stop' : 'Ngắt'}
              </button>
            ) : (
              <button
                onClick={() => void handleConnect()}
                disabled={busy}
                className="rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow disabled:opacity-50"
              >
                {busy ? '...' : isEn ? '🚀 Connect' : '🚀 Kết Nối'}
              </button>
            )}
          </div>

          {status?.error && (
            <div className="mt-2 rounded-xl bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200">
              {status.error}
            </div>
          )}

          {/* 3 Nút Bật/Tắt Âm Thanh Nhanh */}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <button
              onClick={() => void pushCaiDat({ mcVol: caiDat.mcVol > 0 ? 0 : 100 })}
              className={`rounded-xl py-2 text-xs font-extrabold ${
                caiDat.mcVol > 0 ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/50' : 'bg-slate-800 text-slate-400'
              }`}
            >
              🎙️ {caiDat.mcVol > 0 ? (isEn ? 'Voice ON' : 'BLV Bật') : isEn ? 'Voice OFF' : 'BLV Tắt'}
            </button>
            <button
              onClick={() => void pushCaiDat({ musicVol: caiDat.musicVol > 0 ? 0 : 22 })}
              className={`rounded-xl py-2 text-xs font-extrabold ${
                caiDat.musicVol > 0 ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/50' : 'bg-slate-800 text-slate-400'
              }`}
            >
              🥁 {caiDat.musicVol > 0 ? (isEn ? 'Drums ON' : 'Trống Bật') : isEn ? 'Drums OFF' : 'Trống Tắt'}
            </button>
            <button
              onClick={() => void pushCaiDat({ sfxVol: caiDat.sfxVol > 0 ? 0 : 35 })}
              className={`rounded-xl py-2 text-xs font-extrabold ${
                caiDat.sfxVol > 0 ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/50' : 'bg-slate-800 text-slate-400'
              }`}
            >
              🔔 {caiDat.sfxVol > 0 ? (isEn ? 'SFX ON' : 'Chiêng Bật') : isEn ? 'SFX OFF' : 'Chiêng Tắt'}
            </button>
          </div>

          {/* Chọn nhanh 23 khúc sông + Điều khiển vòng */}
          <div className="mt-3 flex gap-2">
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  void sendControl('custom', `chang:${e.target.value}`);
                  e.target.value = '';
                }
              }}
              className="min-w-0 flex-1 rounded-xl bg-slate-900 px-3 py-2 text-xs text-white ring-1 ring-slate-700"
            >
              <option value="" disabled>
                🌊 {isEn ? 'Switch River Stage (23 Rivers)...' : 'Đổi nhanh 23 khúc sông 3 miền...'}
              </option>
              {CHANG.map((c) => (
                <option key={c.id} value={c.id}>
                  {tenChangTheoNgonNgu(c, caiDat.liveLang)}
                </option>
              ))}
            </select>

            <button
              onClick={() => {
                setOffLiveCountdown(null);
                void sendControl('custom', 'vongmoi');
              }}
              className="rounded-xl bg-teal-500 px-3 py-2 text-xs font-extrabold text-slate-950"
            >
              ▶ {isEn ? 'New Round' : 'Vòng mới'}
            </button>
          </div>

          {/* Công tắc Đội Mẫu [AI] & Chào Xuống LIVE */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button
              onClick={() => void pushCaiDat({ botSimEnabled: !caiDat.botSimEnabled })}
              className={`rounded-xl px-3 py-2 text-xs font-bold ${
                caiDat.botSimEnabled
                  ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              🤖 {caiDat.botSimEnabled ? (isEn ? '[AI] Demo ON' : 'Đội mẫu [AI]: BẬT') : isEn ? '[AI] Demo OFF' : 'Đội mẫu [AI]: TẮT'}
            </button>

            {!status?.isConnected && (
              <button
                onClick={() => setGateStep('confirm_off_live')}
                className="rounded-xl bg-slate-800 px-3 py-2 text-xs font-bold text-amber-200 ring-1 ring-amber-400/30"
              >
                🛡️ {isEn ? 'Safe LIVE Guide' : 'Cẩm nang LIVE an toàn'}
              </button>
            )}

            {!dangNghiLive && (
              <button
                onClick={() => void handleWrapUpLive()}
                className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-extrabold text-white"
              >
                👋 {isEn ? 'End LIVE (12s)' : 'Chào Xuống LIVE'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* CỔNG XÁC NHẬN 2 LỚP OFF-LIVE TRƯỚC KHI MỞ CẨM NANG (CHỈ HIỆN KHI !status?.isConnected) */}
      {!status?.isConnected && gateStep === 'confirm_off_live' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-5">
          <div className="w-full max-w-sm rounded-2xl border border-amber-400/50 bg-slate-900 p-5 text-center">
            <div className="text-base font-extrabold text-amber-300">🛡️ Xác nhận đã TẮT LIVE</div>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Để giữ màn hình phát sóng luôn sạch 100%, vui lòng xác nhận bạn đang ở trạng thái chuẩn bị (chưa phát sóng trực tiếp) trước khi mở Cẩm nang thiết lập.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => setGateStep('hidden')}
                className="flex-1 rounded-xl bg-slate-800 py-2.5 text-xs font-bold text-slate-300"
              >
                Quay lại
              </button>
              <button
                onClick={() => setGateStep('guide')}
                className="flex-1 rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold text-slate-950"
              >
                ✓ Tôi đã TẮT LIVE
              </button>
            </div>
          </div>
        </div>
      )}

      {!status?.isConnected && gateStep === 'guide' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-5">
          <div className="w-full max-w-sm rounded-2xl border border-teal-400/40 bg-slate-900 p-5 text-left text-xs text-slate-200">
            <div className="text-sm font-extrabold text-teal-300">✅ 4 Mẹo Phát LIVE Đua Ghe Mượt &amp; An Toàn Kênh</div>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-4 leading-relaxed text-slate-300">
              <li>Khi phát Mobile Gaming trên TikTok, chọn thẻ <b>Trò chơi di động → Dọc (Portrait)</b> để khung 9:16 tràn viền đẹp nhất.</li>
              <li>Bật nhãn <b>Nội dung do AI tạo (AIGC)</b> trong cài đặt phiên LIVE vì có giọng Bình luận viên AI tự động.</li>
              <li>Sau khi bấm <b>Kết Nối</b>, bảng điều khiển tự thu gọn 100%. Muốn mở lại, nhấn giữ <b>2 giây ở góc trái trên cùng</b>.</li>
              <li>Trước khi nghỉ, bấm <b>Chào Xuống LIVE</b> và chờ đủ 12 giây để khán giả nghe trọn lời chào &amp; bấm Follow kênh.</li>
            </ul>
            <button
              onClick={() => setGateStep('hidden')}
              className="mt-4 w-full rounded-xl bg-teal-400 py-2.5 text-xs font-extrabold text-slate-950"
            >
              Đã hiểu · Đóng cẩm nang
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
