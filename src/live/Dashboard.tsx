import { useEffect, useState, type ReactNode } from 'react';
import type { AppVersionStatus, CaiDat, HoSoTayCheoClient, LiveStatus, VieneuStatus } from './types';
import type { View } from '../game/dua';
import { capBacTronDoi } from '../game/config';
import { TINH_BY_ID } from '../game/tinh';
import { GameControls } from '../game/GameControls';
import { SafeAvatar } from './SafeAvatar';
import { emitTest, pushCaiDat, sendControl } from './page';
import { ZALO_COMMUNITY_GROUP_URL } from './phoneValidator';

type CockpitTab = 'live' | 'audio' | 'hall' | 'sim';

const FAKE_NAMES = ['[AI] Lan Anh Mẫu', '[AI] Minh Tuấn Mẫu', '[AI] Hoàng Long Mẫu', '[AI] Quốc Bảo Mẫu', '[AI] Ngọc Ánh Mẫu'];
const pickSim = () => {
  const idx = Math.floor(Math.random() * FAKE_NAMES.length);
  const nickname = FAKE_NAMES[idx];
  return { nickname, username: `test_dash_${Date.now()}_${idx}` };
};

export function Dashboard({
  status,
  vieneu: vieneuProp,
  stageCount = 0,
  view,
  caiDat,
  tayCheoList = [],
  onRefreshPersistence,
  channelName,
  preview,
}: {
  status: LiveStatus | null;
  vieneu: VieneuStatus | null;
  stageCount?: number;
  view: View | null;
  caiDat: CaiDat;
  tayCheoList?: HoSoTayCheoClient[];
  onRefreshPersistence?: () => void;
  channelName: string;
  preview: ReactNode;
}) {
  const isEn = caiDat.liveLang === 'en';
  const phase = view?.phase;
  const dangNghiLive = phase === 'nghiLive';

  const [activeTab, setActiveTab] = useState<CockpitTab>('live');
  const [forcePreview, setForcePreview] = useState(false);
  const [coffeeOpen, setCoffeeOpen] = useState(false);

  const [user, setUser] = useState(() => localStorageGet('tiktokUser'));
  const [nameText, setNameText] = useState('');
  const [msg, setMsg] = useState('');
  const [simWarning, setSimWarning] = useState('');
  const [speakText, setSpeakText] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const [stopAt, setStopAt] = useState<number | null>(null);
  const [remainSec, setRemainSec] = useState(0);
  const [offLiveCountdown, setOffLiveCountdown] = useState<number | null>(null);
  const [shuttingDown, setShuttingDown] = useState(false);

  const [vieneuLocal, setVieneuLocal] = useState<VieneuStatus>({ state: 'loading', voice: 'Adam bựa', voices: [] });
  const [bangHomNay, setBangHomNay] = useState<Array<{ ten: string; n: number }>>([]);
  const [bangTuan, setBangTuan] = useState<Array<{ ten: string; n: number }>>([]);

  const [verStatus, setVerStatus] = useState<AppVersionStatus | null>(null);
  const [otaBusy, setOtaBusy] = useState(false);

  const vieneu = vieneuProp ?? vieneuLocal;
  const stagePort = status?.port || Number(window.location.port) || 3010;
  const stageUrl = `http://lvh.me:${stagePort}/?view=stage`;

  const loadBangVang = () => {
    fetch('/api/bang-vang')
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => {
        if (!b) return;
        const topOf = (src?: Record<string, number>) =>
          Object.entries(src || {})
            .sort((x, y) => y[1] - x[1])
            .slice(0, 6)
            .map(([id, n]) => ({ ten: TINH_BY_ID.get(id)?.ten ?? id, n }));
        setBangHomNay(topOf(b.thang));
        setBangTuan(topOf(b.thangTuan));
      })
      .catch(() => {});
  };

  const checkAppVersion = (manual = false) => {
    fetch(`/api/app/version${manual ? '?refresh=1' : ''}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: AppVersionStatus | null) => {
        if (!d) return;
        setVerStatus(d);
        if (manual) {
          setMsg(
            d.hasUpdate
              ? `⚡ Đã có bản mới v${d.latestVersion}! Bấm "Cập nhật v${d.latestVersion}" ở góc trên để tự nâng cấp 1-Click.`
              : `✅ Bạn đang dùng bản mới nhất (v${d.currentVersion}).`
          );
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetch('/api/tts/status')
      .then((r) => r.json())
      .then((d: VieneuStatus) => setVieneuLocal(d))
      .catch(() => {});
    loadBangVang();
    checkAppVersion(false);
  }, []);

  useEffect(() => {
    if (activeTab === 'hall') {
      loadBangVang();
      onRefreshPersistence?.();
    }
  }, [activeTab]);

  // Hẹn giờ tự động kết thúc ca Live
  useEffect(() => {
    if (!stopAt) {
      setRemainSec(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((stopAt - Date.now()) / 1000));
      setRemainSec(left);
      if (left <= 0) {
        setStopAt(null);
        void tatLiveNgay();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [stopAt]);

  // Đồng hồ đếm ngược 12s chờ độ trễ sóng OBS / TikTok LIVE Studio truyền trọn lời chào xuống LIVE
  useEffect(() => {
    if (offLiveCountdown === null || offLiveCountdown <= 0) return;
    const timer = setTimeout(() => {
      setOffLiveCountdown((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearTimeout(timer);
  }, [offLiveCountdown]);

  const fmtTime = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  const toggleLanguage = async () => {
    const nextLang = isEn ? 'vi' : 'en';
    await pushCaiDat({ liveLang: nextLang });
    // Tự động chuyển sang giọng Edge tiếng Anh hoặc tiếng Việt tương ứng nếu đang dùng nhóm giọng Edge/Google
    if (nextLang === 'en' && (!vieneu.voice || vieneu.voice.startsWith('edge:') || vieneu.voice === 'google:vi')) {
      await changeVoice('edge:en-M', true);
    } else if (nextLang === 'vi' && (vieneu.voice === 'edge:en-M' || vieneu.voice === 'edge:en-F' || vieneu.voice === 'google:en')) {
      await changeVoice('edge:M', true);
    }
    setMsg(
      nextLang === 'en'
        ? '🇬🇧 Switched Stage & AI Commentator to 100% English!'
        : '🇻🇳 Đã chuyển Sân khấu & Giọng Bình luận viên về Tiếng Việt!'
    );
  };

  const runSelfUpdate = async () => {
    if (otaBusy) return;
    setOtaBusy(true);
    setMsg('⚡ Đang tải bản cập nhật mới từ kho chính thức Birken Releases...');
    try {
      const r = await fetch('/api/app/self-update', { method: 'POST' }).then((x) => x.json());
      if (r.success || r.ok) {
        setMsg(`✅ Đã tải xong v${r.nextVersion || r.version || verStatus?.latestVersion}! Ứng dụng sẽ tự khởi động lại sau 4 giây...`);
        setTimeout(() => window.location.reload(), 4500);
      } else {
        setMsg(r.error || 'Không thể tự cập nhật lúc này.');
        setOtaBusy(false);
      }
    } catch (e) {
      setMsg(`Lỗi cập nhật: ${String(e)}`);
      setOtaBusy(false);
    }
  };

  const changeVoice = async (newVoice: string, silent = false) => {
    setVieneuLocal((prev) => ({ ...prev, voice: newVoice }));
    try {
      const r = await fetch('/api/tts/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voice: newVoice }),
      }).then((x) => x.json());
      if (r.state) setVieneuLocal(r);
      void sendControl('setVoice', newVoice);
      if (!silent) {
        setMsg(`🎙️ Đã đổi sang giọng đọc: ${newVoice}`);
      }
    } catch (e) {
      if (!silent) setMsg(String(e));
    }
  };

  const connect = async () => {
    setBusy(true);
    setMsg('');
    setOffLiveCountdown(null);
    localStorageSet('tiktokUser', user);
    try {
      const r = await fetch('/api/tiktok/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user }),
      }).then((x) => x.json());
      setMsg(r.success ? '🟢 Đã kết nối phòng LIVE thành công!' : r.error);
    } catch (e) {
      setMsg(String(e));
    }
    setBusy(false);
  };

  const disconnect = () => fetch('/api/tiktok/disconnect', { method: 'POST' });

  const tatLiveNgay = async () => {
    setStopAt(null);
    setOffLiveCountdown(12);
    await sendControl('custom', 'tatlive');
    void fetch('/api/tiktok/disconnect', { method: 'POST' }).catch(() => {});
    setMsg('👋 Đã kích hoạt Lễ Thu Quân Hạ Thủy — chờ 12s để lời chào truyền trọn qua độ trễ OBS!');
  };

  const moLaiLive = async () => {
    setStopAt(null);
    setOffLiveCountdown(null);
    await sendControl('custom', 'vongmoi');
    setMsg('▶ Đã mở lại vòng đua mới trên Stage!');
  };

  const tatHanServer = async () => {
    setShuttingDown(true);
    setMsg('⏻ Đang đóng máy chủ LIVE-BOAT RACING TIKTOK...');
    try {
      await fetch('/api/shutdown', { method: 'POST' });
    } catch {
      await tatLiveNgay();
      setShuttingDown(false);
    }
  };

  const speak = async () => {
    const r = await sendControl('speak', speakText);
    setMsg(r.pages > 1 ? `Đã gửi câu đọc (${r.pages} trang đang mở)` : 'Đã gửi câu đọc lên Stage');
    setSpeakText('');
  };

  const testVoice = async () => {
    const sample = isEn
      ? `Welcome every rower across thirty-four provinces to ${channelName}! Tap screen hearts to push your dragon boat into first place!`
      : `Chào mừng bà con đồng hương ba mươi bốn tỉnh đến với ${channelName}! Thả tim mạnh tay đẩy ghe quê mình lên ngôi đầu nào!`;
    await sendControl('speak', sample);
    setMsg('🔊 Đã phát câu chào thử giọng trên trang Stage!');
  };

  const saveName = async () => {
    const r = await sendControl('setName', nameText);
    setMsg(r.success ? `Đã lưu tên chào kênh: ${nameText.trim()}` : r.error);
    if (r.success) setNameText('');
  };

  const copyStageUrl = () => {
    navigator.clipboard?.writeText(stageUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const fireQuickSim = (fn: () => void) => {
    setSimWarning(
      '⚠️ Cảnh báo an toàn kênh: Tác vụ giả lập chỉ dùng để kiểm tra offline trước giờ lên sóng. Tuyệt đối không bấm khi đang phát LIVE thật!'
    );
    fn();
  };

  const isCloudVoice =
    !vieneu.voice ||
    vieneu.voice.startsWith('edge:') ||
    vieneu.voice.startsWith('google:');

  const gpuSaverActive = stageCount > 0 && !forcePreview;

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 lg:h-screen lg:overflow-hidden">
      {/* ==================== TOP DESKTOP APP BAR (100VH SHELL) ==================== */}
      <header className="shrink-0 border-b border-slate-800/90 bg-slate-900/95 px-4 py-2.5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3">
            <img
              src="/assets/app-icon.png"
              alt="Đua Ghe"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
              className="h-10 w-10 rounded-xl ring-1 ring-amber-400/50"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-wide text-amber-300">LIVE-BOAT RACING TIKTOK</h1>
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-extrabold text-emerald-300 ring-1 ring-emerald-400/40">
                  v{verStatus?.currentVersion || '2.2.0'} · FREE 100%
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {status?.isConnected ? (
                  <span className="font-semibold text-emerald-400">
                    🟢 Đang LIVE @{status.username} · {status.viewerCount} mắt · {status.totalLikes} tim
                  </span>
                ) : (
                  <span>
                    Kênh chào: <b className="text-emerald-300">{channelName}</b> · 34 Tỉnh &amp; 23 Chặng Sông
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Nút cố định vào Nhóm Zalo Cộng Đồng Chủ Kênh */}
            <a
              href={ZALO_COMMUNITY_GROUP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl bg-sky-500/15 px-3 py-1.5 text-xs font-extrabold text-sky-200 ring-1 ring-sky-400/45 hover:bg-sky-500/25"
              title="Tham gia Nhóm Zalo Cộng Đồng Chủ Kênh TikTok LIVE"
            >
              💬 Nhóm Zalo Chủ Kênh
            </a>

            {/* 1-Click Song Ngữ VI / EN */}
            <button
              onClick={() => void toggleLanguage()}
              className="rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-cyan-200 ring-1 ring-cyan-400/40 hover:bg-slate-700"
              title="Chuyển đổi toàn bộ Sân khấu & Giọng Bình luận viên giữa Tiếng Việt và Tiếng Anh"
            >
              {isEn ? '🇬🇧 100% English (Switch VI)' : '🇻🇳 Tiếng Việt (Switch EN)'}
            </button>

            {/* 1-Click In-App OTA Hot-Patch */}
            {verStatus?.hasUpdate ? (
              <button
                onClick={() => void runSelfUpdate()}
                disabled={otaBusy}
                className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 shadow hover:bg-emerald-400 disabled:opacity-50"
              >
                {otaBusy ? '⏳ Đang cập nhật...' : `⚡ Cập nhật v${verStatus.latestVersion}`}
              </button>
            ) : (
              <button
                onClick={() => checkAppVersion(true)}
                className="rounded-xl bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 ring-1 ring-slate-700 hover:bg-slate-700"
                title="Kiểm tra phiên bản mới từ Birken Releases"
              >
                ↻ Kiểm tra bản mới
              </button>
            )}

            {/* Ủng hộ Cà Phê 15K (chỉ nằm riêng trong Admin PC, 0% xuất hiện trên Stage phát sóng!) */}
            <button
              onClick={() => setCoffeeOpen(true)}
              className="rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-300 ring-1 ring-amber-400/40 hover:bg-amber-500/25"
            >
              ☕ Mời Cà Phê 15K
            </button>

            {/* Nút Chào Xuống LIVE (Đếm ngược an toàn 12s) */}
            {dangNghiLive ? (
              <button
                onClick={() => void moLaiLive()}
                className="rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 shadow hover:bg-emerald-400"
              >
                ▶ Mở lại Live
              </button>
            ) : (
              <button
                onClick={() => void tatLiveNgay()}
                className="rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow ring-1 ring-rose-400/60 hover:bg-rose-500"
              >
                👋 Chào Xuống LIVE (12s)
              </button>
            )}

            <button
              onClick={() => void tatHanServer()}
              disabled={shuttingDown}
              className="rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-950 disabled:opacity-50"
              title="Đóng hoàn toàn máy chủ Node.js"
            >
              {shuttingDown ? 'Đang tắt...' : '⏻ Tắt Server'}
            </button>
          </div>
        </div>

        {/* Thanh đồng hồ đếm ngược 12s bảo vệ lời chào cuối buổi qua độ trễ OBS */}
        {offLiveCountdown !== null && (
          <div
            className={`mx-auto mt-2 flex max-w-7xl items-center justify-between rounded-xl px-4 py-2 text-xs font-bold ${
              offLiveCountdown > 0
                ? 'border border-amber-400/50 bg-amber-500/15 text-amber-200'
                : 'border border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
            }`}
          >
            <span>
              {offLiveCountdown > 0
                ? `⏳ Đang truyền lời chào & nhắc Follow qua độ trễ sóng OBS / LIVE Studio: vui lòng chờ ${offLiveCountdown} giây...`
                : '✅ Khán giả trên TikTok đã nghe trọn lời chào tạm biệt! Bạn có thể bấm Kết thúc LIVE trên OBS / TikTok LIVE Studio ngay bây giờ.'}
            </span>
            <button
              onClick={() => setOffLiveCountdown(null)}
              className="ml-3 rounded bg-black/30 px-2 py-0.5 text-[11px] hover:bg-black/50"
            >
              Đóng
            </button>
          </div>
        )}
      </header>

      {/* ==================== 4 COCKPIT TABS BAR ==================== */}
      <nav className="shrink-0 border-b border-slate-800/80 bg-slate-950 px-4 py-2">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['live', isEn ? '🎮 Live & Rivers' : '🎮 Điều Khiển Live & Sông'],
                ['audio', isEn ? '🔊 AI Voice & Audio' : '🔊 Giọng AI & Âm Thanh'],
                ['hall', isEn ? '🏆 Hall of Fame' : '🏆 Bảng Vàng & Thủy Thủ'],
                ['sim', isEn ? '🧪 Rehearsal & Info' : '🧪 Giả Lập & Thông Tin'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition-colors ${
                  activeTab === id
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'bg-slate-900 text-slate-300 ring-1 ring-slate-800 hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {(msg || status?.error) && (
            <div className="max-w-md truncate text-xs font-semibold text-amber-300">{msg || status?.error}</div>
          )}
        </div>
      </nav>

      {/* ==================== MAIN 2-COLUMN WORKSPACE ==================== */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-4 p-4 lg:min-h-0 lg:grid-cols-[1fr_385px]">
        {/* CỘT TRÁI: NỘI DUNG TAB (CUỘN MƯỢT TRONG KHUNG 100VH) */}
        <div className="space-y-3.5 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
          {activeTab === 'live' && (
            <>
              <Card title={isEn ? '1. Connect TikTok LIVE & OBS Stage URL' : '1. Kết nối Phòng LIVE & Link Sân Khấu OBS'}>
                <div className="flex flex-wrap gap-2">
                  <input
                    className="min-w-0 flex-1 rounded-lg bg-slate-800 px-3 py-2 text-xs text-white outline-none ring-1 ring-slate-700 focus:ring-amber-400"
                    placeholder={
                      isEn ? 'Enter TikTok username currently LIVE (no @ needed)' : 'Nhập username TikTok đang LIVE (không cần @)'
                    }
                    value={user}
                    onChange={(e) => setUser(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && user.trim() && void connect()}
                  />
                  <Btn onClick={() => void connect()} disabled={busy || !user.trim()}>
                    {busy ? 'Đang nối...' : isEn ? 'Connect LIVE' : 'Kết nối'}
                  </Btn>
                  <Btn onClick={() => void disconnect()} tone="ghost">
                    {isEn ? 'Disconnect' : 'Ngắt kết nối'}
                  </Btn>
                </div>

                {/* Link OBS lvh.me */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-800/60 p-2.5 text-xs text-slate-300 ring-1 ring-slate-700/60">
                  <div>
                    OBS / TikTok LIVE Studio (<code className="text-amber-300">1080 × 1920</code>):{' '}
                    <b className="select-all text-white">{stageUrl}</b>
                  </div>
                  <button
                    onClick={copyStageUrl}
                    className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                  >
                    {copied ? '✓ Đã chép link' : '📋 Copy Link Stage'}
                  </button>
                </div>

                {/* Bộ hẹn giờ tự động Thu Quân */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/60 px-3 py-2 text-xs ring-1 ring-slate-800">
                  <span className="text-slate-300">
                    ⏰ {isEn ? 'Auto-wrap stream timer:' : 'Hẹn giờ tự động Chào Xuống LIVE:'}{' '}
                    {stopAt ? (
                      <b className="text-rose-300">⏳ {fmtTime(remainSec)}</b>
                    ) : (
                      <span className="text-slate-500">{isEn ? 'Off' : 'Chưa hẹn'}</span>
                    )}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {[15, 30, 60, 90, 120].map((phut) => (
                      <button
                        key={phut}
                        onClick={() => setStopAt(Date.now() + phut * 60_000)}
                        className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
                      >
                        +{phut}p
                      </button>
                    ))}
                    {stopAt && (
                      <button
                        onClick={() => setStopAt(null)}
                        className="rounded-lg bg-rose-900/70 px-2.5 py-1 text-[11px] font-bold text-rose-200"
                      >
                        ✖ Hủy
                      </button>
                    )}
                  </div>
                </div>
              </Card>

              <GameControls caiDat={caiDat} mode="gameplay" onTriggerOffLive={() => void tatLiveNgay()} />
            </>
          )}

          {activeTab === 'audio' && (
            <>
              <Card title={isEn ? 'AI Commentator Voice Engine (24/7 WebAudio)' : 'Bộ Giọng Bình Luận Viên AI (WebAudio 24/7 Chống Mất Tiếng)'}>
                <div className="mb-3 rounded-xl bg-slate-800/70 p-3 text-xs ring-1 ring-slate-700/60">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-200">Nguồn giọng đọc hiện tại:</span>
                    {vieneu.state === 'loading' ? (
                      <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 font-bold text-amber-300">
                        ⏳ Đang nạp model AI VieNeu...
                      </span>
                    ) : vieneu.state === 'ready' && !isCloudVoice ? (
                      <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-bold text-emerald-300">
                        🟢 VieNeu AI Offline ({vieneu.voice})
                      </span>
                    ) : (
                      <span className="rounded-full bg-sky-500/20 px-2.5 py-0.5 font-bold text-sky-300">
                        🌐 Cloud Neural ({vieneu.voice || 'edge:M'} + SSD Disk Cache)
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <select
                      className="min-w-0 flex-1 rounded-lg bg-slate-950 px-3 py-2 text-xs text-slate-100 ring-1 ring-slate-700 focus:ring-amber-400"
                      value={vieneu.voice || 'edge:M'}
                      onChange={(e) => void changeVoice(e.target.value)}
                    >
                      {(vieneu.voices.length > 0
                        ? vieneu.voices
                        : [{ id: 'Adam bựa', name: 'Adam bựa', description: 'Nam · Hài hước, máu lửa', gender: 'male' }]
                      ).map((v) => (
                        <option key={v.id} value={v.id}>
                          🎙️ VieNeu Offline: {v.name} {v.description ? `— ${v.description}` : ''}
                        </option>
                      ))}
                      <option value="edge:M">🇻🇳 Microsoft Edge — Nam Minh (Nam, nhẹ máy)</option>
                      <option value="edge:F">🇻🇳 Microsoft Edge — Hoài My (Nữ, truyền cảm)</option>
                      <option value="google:vi">🇻🇳 Google TTS — Tiếng Việt (Dự phòng siêu ổn định)</option>
                      <option value="edge:en-M">🇬🇧 Microsoft Edge — Guy Neural (English Male)</option>
                      <option value="edge:en-F">🇬🇧 Microsoft Edge — Aria Neural (English Female)</option>
                    </select>
                    <Btn tone="ghost" onClick={() => void testVoice()}>
                      🔊 Nghe thử lời chào
                    </Btn>
                  </div>

                  {vieneu.state === 'unavailable' && (
                    <div className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 ring-1 ring-amber-500/30">
                      💡 Đang chạy mượt bằng giọng Cloud Neural kèm bộ nhớ đệm SSD (<code className="text-amber-300">Edge ↔ Google</code> tự dự phòng chéo). Muốn cài thêm 25 giọng VieNeu Offline (&ldquo;Adam bựa&rdquo;), chạy{' '}
                      <code className="rounded bg-slate-950 px-1.5 py-0.5 text-amber-300">CAI-GIONG-ADAM.bat</code>.
                    </div>
                  )}
                </div>

                <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                  <span>
                    Tên kênh MC đọc: <b className="text-amber-300">{channelName}</b>
                  </span>
                  <input
                    className="min-w-0 flex-1 rounded-lg bg-slate-800 px-3 py-2 text-white outline-none ring-1 ring-slate-700"
                    placeholder="VD: Đua Ghe Việt Nam"
                    maxLength={40}
                    value={nameText}
                    onChange={(e) => setNameText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && nameText.trim() && void saveName()}
                  />
                  <Btn onClick={() => void saveName()} disabled={!nameText.trim()}>
                    Lưu tên kênh
                  </Btn>
                </div>

                <div className="flex gap-2">
                  <input
                    className="min-w-0 flex-1 rounded-lg bg-slate-800 px-3 py-2 text-xs text-white outline-none ring-1 ring-slate-700"
                    placeholder="Gõ câu thông báo muốn Bình luận viên đọc ngay trên sóng..."
                    value={speakText}
                    onChange={(e) => setSpeakText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && speakText.trim() && void speak()}
                  />
                  <Btn onClick={() => void speak()} disabled={!speakText.trim()}>
                    Đọc ngay
                  </Btn>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span>Tốc độ giọng:</span>
                  {['0.9', '1', '1.1', '1.25'].map((r) => (
                    <Btn key={r} tone="ghost" onClick={() => void sendControl('setRate', r)}>
                      {r}×
                    </Btn>
                  ))}
                </div>
              </Card>

              <GameControls caiDat={caiDat} mode="audio" />
            </>
          )}

          {activeTab === 'hall' && (
            <>
              <Card title="🏆 Bảng Vàng Tỉnh Chiến Thắng (Hôm Nay & Tuần Này)">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl bg-slate-950/70 p-3 ring-1 ring-slate-800">
                    <div className="mb-2 text-xs font-extrabold text-amber-300">🥇 ĐỘI TỈNH VÔ ĐỊCH HÔM NAY</div>
                    {bangHomNay.length === 0 ? (
                      <div className="text-xs text-slate-500">Chưa có đội thắng hôm nay.</div>
                    ) : (
                      <div className="space-y-1.5 text-xs">
                        {bangHomNay.map((b, i) => (
                          <div key={b.ten} className="flex items-center justify-between rounded-lg bg-slate-900 px-3 py-1.5 font-bold">
                            <span>
                              {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`} {b.ten}
                            </span>
                            <span className="text-amber-300">{b.n} vòng</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl bg-slate-950/70 p-3 ring-1 ring-slate-800">
                    <div className="mb-2 text-xs font-extrabold text-teal-300">👑 BẢNG VÀNG TUẦN (7 NGÀY)</div>
                    {bangTuan.length === 0 ? (
                      <div className="text-xs text-slate-500">Chưa có dữ liệu tuần này.</div>
                    ) : (
                      <div className="space-y-1.5 text-xs">
                        {bangTuan.map((b, i) => (
                          <div key={b.ten} className="flex items-center justify-between rounded-lg bg-slate-900 px-3 py-1.5 font-bold">
                            <span>
                              {i === 0 ? '👑' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`} {b.ten}
                            </span>
                            <span className="text-teal-300">{b.n} vòng</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </Card>

              <Card title="🚣 Điện Vinh Danh Thủy Thủ Trọn Đời (Avatar Thật Khán Giả)">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">
                    Lưu tự động vào ổ cứng kèm Immortal Avatar Cache (tự lọc 100% tài khoản test/giả lập).
                  </span>
                  <div className="flex gap-2">
                    <Btn
                      tone="ghost"
                      onClick={() => {
                        loadBangVang();
                        onRefreshPersistence?.();
                      }}
                    >
                      ↻ Làm mới
                    </Btn>
                    <Btn tone="danger" onClick={() => void sendControl('reset')}>
                      🧹 Xóa ghe trên sông
                    </Btn>
                  </div>
                </div>

                {tayCheoList.length === 0 ? (
                  <div className="rounded-xl bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                    Chưa có khán giả thật nào hoàn thành vòng đua. Khi kết thúc mỗi vòng, Top tay chèo thật sẽ tự động được vinh danh tại đây!
                  </div>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {tayCheoList.slice(0, 12).map((r, idx) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2.5 rounded-xl bg-slate-950/75 px-3 py-2 ring-1 ring-slate-800"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <SafeAvatar
                            src={r.avatar}
                            name={r.name}
                            size={38}
                            ringClassName={idx === 0 ? 'ring-2 ring-amber-400' : 'ring-1 ring-slate-600'}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-extrabold text-white">
                              {idx === 0 ? '👑 ' : idx === 1 ? '🥈 ' : idx === 2 ? '🥉 ' : `#${idx + 1} `}
                              {r.name}
                            </div>
                            <div className="truncate text-[11px] text-slate-400">
                              {r.tinh || 'Tự do'} · {capBacTronDoi(r.tongNhip, caiDat.liveLang)}
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="font-mono text-xs font-extrabold text-amber-300">{r.tongNhip} ♥</div>
                          {r.sacPhong > 0 && (
                            <div className="text-[10px] font-bold text-rose-300">📜 {r.sacPhong} Sắc phong</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}

          {activeTab === 'sim' && (
            <>
              <GameControls caiDat={caiDat} mode="sim" />

              <Card title="⚡ Tác vụ Giả lập Lẻ (Chỉ dùng để kiểm tra trước khi lên sóng)">
                {simWarning && (
                  <div className="mb-2.5 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    {simWarning}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Btn tone="ghost" onClick={() => fireQuickSim(() => void emitTest('member', pickSim()))}>
                    👋 Khách vào phòng
                  </Btn>
                  <Btn
                    tone="ghost"
                    onClick={() => fireQuickSim(() => void emitTest('chat', { ...pickSim(), comment: 'Cần Thơ ơi' }))}
                  >
                    🚣 Gõ &ldquo;Cần Thơ&rdquo;
                  </Btn>
                  <Btn
                    tone="ghost"
                    onClick={() => fireQuickSim(() => void emitTest('chat', { ...pickSim(), comment: 'Hoàng Sa thân yêu' }))}
                  >
                    🇻🇳 Gõ &ldquo;Hoàng Sa&rdquo;
                  </Btn>
                  <Btn
                    tone="ghost"
                    onClick={() => fireQuickSim(() => void emitTest('chat', { ...pickSim(), comment: 'Trường Sa cố lên' }))}
                  >
                    🇻🇳 Gõ &ldquo;Trường Sa&rdquo;
                  </Btn>
                  <Btn
                    tone="ghost"
                    onClick={() =>
                      fireQuickSim(() =>
                        void emitTest('gift', { ...pickSim(), giftName: 'Hoa hồng', giftId: 5655, diamondCount: 1, repeatCount: 5 })
                      )
                    }
                  >
                    🌹 5 Hoa hồng
                  </Btn>
                  <Btn tone="ghost" onClick={() => fireQuickSim(() => testPendingGift())}>
                    🎁 Quà chưa lên ghe → Gõ quê nhận bù
                  </Btn>
                  <Btn tone="ghost" onClick={() => fireQuickSim(() => void emitTest('follow', pickSim()))}>
                    ➕ Follow
                  </Btn>
                </div>
              </Card>

              <Card title="🌟 Thông tin Dự án & Hệ sinh thái TikApp Live (Duong Birken)">
                <div className="space-y-2.5 text-xs text-slate-300">
                  <p>
                    <b className="text-amber-300">LIVE-BOAT RACING TIKTOK (v2.1.0 — FREE 100% Community Edition)</b> — Game đua thuyền rồng 34 tỉnh &amp; 23 chặng sông tương tác thời gian thực chuẩn Safe-Zone cho TikTok LIVE (Windows <code className="text-amber-200">.EXE</code> &amp; Android <code className="text-amber-200">.APK</code> độc lập), phát triển bởi{' '}
                    <a
                      href="https://duongbirken.deta.vn"
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-amber-400 underline hover:text-amber-300"
                    >
                      Duong Birken
                    </a>{' '}
                    (Zalo hỗ trợ: <b className="text-emerald-300">0931.159.428</b>).
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <a
                      href="https://www.tik.ap.vn"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                    >
                      🎮 Kho Game TikApp Live (tik.ap.vn)
                    </a>
                    <a
                      href="https://duongbirken.deta.vn"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-amber-300 ring-1 ring-amber-400/30 hover:bg-slate-700"
                    >
                      🌐 Trang chủ Duong Birken
                    </a>
                  </div>
                </div>
              </Card>
            </>
          )}
        </div>

        {/* CỘT PHẢI: MÀN HÌNH XEM TRƯỚC 9:16 HOẶC CHẾ ĐỘ GPU SAVER KHI ĐÃ NỐI OBS */}
        <div className="flex flex-col items-center">
          <div className="mb-2 flex w-full items-center justify-between gap-2 text-xs font-semibold">
            {stageCount > 0 ? (
              <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-emerald-300">
                🟢 Đã nối {stageCount} màn hình Stage (OBS)
              </span>
            ) : (
              <span className="rounded-full bg-amber-500/20 px-3 py-1 text-amber-300">
                ⚠️ Đang chạy xem thử tại chỗ
              </span>
            )}
            {stageCount > 0 && (
              <button
                onClick={() => setForcePreview((x) => !x)}
                className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-200 ring-1 ring-slate-700 hover:bg-slate-700"
              >
                {forcePreview ? '⚡ Bật Tiết kiệm GPU' : '👁️ Xem Sân khấu'}
              </button>
            )}
          </div>

          {gpuSaverActive ? (
            <div className="flex w-full flex-col justify-between rounded-2xl border border-emerald-400/30 bg-slate-900 p-5 shadow-xl">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-extrabold text-emerald-300">
                  ⚡ GPU SAVER ĐANG BẬT (0% TẢI ĐỒ HỌA PHỤ)
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  Đã tự động tắt dựng hình kép ở trang Quản trị để nhường 100% xung nhịp GPU/CPU cho{' '}
                  <b className="text-white">OBS / TikTok LIVE Studio</b> chạy mượt 60 FPS suốt 24/7.
                </p>

                <div className="space-y-2 rounded-xl bg-slate-950/80 p-3.5 text-xs ring-1 ring-slate-800">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Chặng sông:</span>
                    <b className="text-amber-300">{view?.chang.ten ?? '—'}</b>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Vòng / Thời gian:</span>
                    <b className="text-white">
                      Vòng {view?.vong ?? 1} · {view?.con ?? 0}s ({view?.phase ?? 'chuyen'})
                    </b>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Đoàn ghe trên sông:</span>
                    <b className="text-teal-300">{view?.soDangDua ?? 0} đội tỉnh</b>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Đang dẫn đầu:</span>
                    <b className="text-amber-200">
                      {view?.ghe[0] ? `👑 ${view.ghe[0].ten} (${Math.round(view.ghe[0].m)}m)` : 'Chưa hạ thủy'}
                    </b>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Đại Thủy Triều ×2:</span>
                    <b className="text-cyan-300">
                      {view?.thuyTrieu
                        ? `🌊 ĐANG ×2 (${view.thuyTrieuCon}s)`
                        : `♥ ${view?.congDongTim ?? 0}/${view?.congDongTimMucTieu ?? 200}`}
                    </b>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setForcePreview(true)}
                className="mt-4 w-full rounded-xl bg-slate-800 py-2.5 text-xs font-bold text-amber-300 ring-1 ring-amber-400/30 hover:bg-slate-700"
              >
                👁️ Vẫn bật xem trực tiếp Sân khấu 9:16 tại đây
              </button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl ring-1 ring-slate-700">{preview}</div>
          )}
        </div>
      </main>

      {/* ==================== MODAL ỦNG HỘ CÀ PHÊ 15K (CHỈ TRONG ADMIN PC) ==================== */}
      {coffeeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setCoffeeOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-amber-400/40 bg-slate-900 p-5 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-amber-300">☕ Cảm ơn bạn đã đồng hành cùng Đua Ghe!</h3>
              <button
                onClick={() => setCoffeeOpen(false)}
                className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-slate-700"
              >
                ✕
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              <b className="text-emerald-300">LIVE-BOAT RACING TIKTOK</b> là phiên bản Cộng Đồng <b>Miễn phí 100% trọn đời</b> (mở sẵn toàn bộ tính năng, không giới hạn giờ chơi). Nếu game giúp kênh LIVE của bạn đông vui hơn, bạn có thể mời tác giả <b>Duong Birken</b> một ly cà phê 15K hoặc khám phá trọn bộ 12+ Game Tương Tác VIP trên TikApp Live nhé!
            </p>
            <div className="mt-3 flex flex-col items-center rounded-xl bg-white p-3 text-slate-900">
              <img
                src="https://img.vietqr.io/image/MB-537888686-compact2.png?amount=15000&addInfo=CA%20PHE%20DUA%20GHE&accountName=LE%20THAI%20BINH%20DUONG"
                alt="VietQR Mời Cà Phê 15K"
                className="h-52 w-52 object-contain"
              />
              <div className="mt-1 text-center text-[11px] font-bold text-slate-700">
                MBBank · 537888686 · LE THAI BINH DUONG (Tùy tâm 15K)
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 text-xs">
              <a
                href="https://www.tik.ap.vn"
                target="_blank"
                rel="noreferrer"
                className="flex-1 rounded-xl bg-amber-500 py-2 text-center font-extrabold text-slate-950 hover:bg-amber-400"
              >
                🎮 Xem thêm 12+ Game tại tik.ap.vn
              </a>
              <button
                onClick={() => setCoffeeOpen(false)}
                className="rounded-xl bg-slate-800 px-4 py-2 font-bold text-slate-200 hover:bg-slate-700"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function testPendingGift() {
  const who = { username: `test_vip_${Date.now()}`, nickname: '[AI] Khách VIP Mẫu' };
  void emitTest('gift', { ...who, giftName: 'Bó hoa', giftId: 5658, diamondCount: 99, repeatCount: 1 });
  setTimeout(() => {
    void emitTest('chat', { ...who, comment: 'Vĩnh Long quê tôi' });
  }, 2200);
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-slate-900 p-4 ring-1 ring-slate-800">
      <h2 className="mb-2.5 text-sm font-bold text-amber-300">{title}</h2>
      {children}
    </section>
  );
}

function Btn({
  children,
  onClick,
  disabled,
  tone = 'primary',
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: 'primary' | 'ghost' | 'danger';
}) {
  const cls = {
    primary: 'bg-amber-500 text-slate-950 hover:bg-amber-400',
    ghost: 'bg-slate-800 hover:bg-slate-700 text-slate-100 ring-1 ring-slate-700',
    danger: 'bg-rose-600 hover:bg-rose-500 text-white',
  }[tone];
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-40 ${cls}`}
    >
      {children}
    </button>
  );
}

function localStorageGet(k: string) {
  try {
    return localStorage.getItem(k) || '';
  } catch {
    return '';
  }
}

function localStorageSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    // bỏ qua
  }
}
