import { useEffect, useRef, useState } from 'react';
import { emitTest, pushCaiDat, sendControl } from '../live/page';
import type { CaiDat } from '../live/types';
import { GAME } from './config';
import { CHANG, tenChangTheoNgonNgu } from './chang';
import { TINH } from './tinh';

const HO = ['Minh', 'Lan', 'Tuấn', 'Hoa', 'Long', 'Thảo', 'Nam', 'Vy', 'Khánh', 'An', 'Bình', 'Trang', 'Hùng', 'My', 'Phúc', 'Ngân', 'Duy'];
const HAY = [
  'can-tho', 'an-giang', 'vinh-long', 'ca-mau', 'dong-thap', 'hcm', 'ha-noi',
  'nghe-an', 'thanh-hoa', 'da-nang', 'hai-phong', 'khanh-hoa', 'lam-dong', 'dak-lak', 'hue', 'quang-ninh',
];
const nguoiGia: { username: string; nickname: string }[] = [];

function giaLapLen(n: number) {
  for (let i = 0; i < n; i++) {
    const id = Math.floor(Math.random() * 1_000_000);
    const tinh =
      Math.random() < 0.78
        ? HAY[Math.floor(Math.random() ** 1.4 * HAY.length)]
        : TINH[Math.floor(Math.random() * TINH.length)].id;
    const t = TINH.find((x) => x.id === tinh)!;
    const cach = [t.ten, t.ten.toLowerCase(), ...(t.cu ?? []), ...(t.dao ?? []), ...(t.ten2 ?? [])];
    // Gắn tiền tố minh bạch [AI] & test_ để bộ lọc isSyntheticTestAccount không bao giờ lưu nhầm vào Bảng Vàng thật
    const p = { username: `test_sim_${id}`, nickname: `[AI] ${HO[id % HO.length]} Mẫu ${id % 100}` };
    nguoiGia.push(p);
    if (nguoiGia.length > 400) nguoiGia.shift();
    setTimeout(() => void emitTest('chat', { ...p, comment: cach[Math.floor(Math.random() * cach.length)] }), Math.random() * 3500);
  }
}

function giaLapTim(giay: number) {
  if (!nguoiGia.length) giaLapLen(16);
  const lan = giay * 4;
  for (let k = 0; k < lan; k++) {
    setTimeout(() => {
      for (let j = 0; j < 3; j++) {
        const p = nguoiGia[Math.floor(Math.random() * nguoiGia.length)];
        if (p) void emitTest('like', { ...p, likeCount: 1 + Math.floor(Math.random() * 14) });
      }
    }, k * 250);
  }
}

function giaLapQua(giftName: string, diamondCount: number, repeatCount = 1) {
  if (!nguoiGia.length) giaLapLen(12);
  const p = nguoiGia[Math.floor(Math.random() * nguoiGia.length)];
  setTimeout(() => {
    if (p) void emitTest('gift', { ...p, giftName, giftId: 1, diamondCount, repeatCount });
  }, 350);
}

export function GameControls({
  caiDat,
  mode = 'gameplay',
  onTriggerOffLive,
}: {
  caiDat: CaiDat;
  mode?: 'gameplay' | 'audio' | 'sim';
  onTriggerOffLive?: () => void;
}) {
  const isEn = caiDat.liveLang === 'en';
  const btn = 'rounded-xl px-3.5 py-2 text-xs font-bold transition-colors';
  const [tieuDe, setTieuDe] = useState(caiDat.tieuDe ?? '');
  const [tieuDePhu, setTieuDePhu] = useState(caiDat.tieuDePhu ?? '');
  const [daLuu, setDaLuu] = useState('');
  const [simWarning, setSimWarning] = useState('');
  const [autoRunning, setAutoRunning] = useState(false);
  const autoTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    fetch('/api/cai-dat')
      .then((r) => r.json())
      .then((c: CaiDat) => {
        setTieuDe(c.tieuDe ?? '');
        setTieuDePhu(c.tieuDePhu ?? '');
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (autoTimerRef.current) clearInterval(autoTimerRef.current);
    };
  }, []);

  const capNhat = async (patch: Partial<CaiDat>, thongBao?: string) => {
    try {
      await pushCaiDat(patch);
      if (thongBao) setDaLuu(thongBao);
    } catch {
      if (thongBao) setDaLuu('Lưu thất bại');
    }
  };

  const remindSimSafety = () => {
    setSimWarning(
      '⚠️ Cảnh báo an toàn kênh: Chế độ giả lập chỉ dùng để kiểm tra âm thanh và bố cục khi CHƯA lên sóng. Tuyệt đối không bấm khi đang phát LIVE thật!'
    );
  };

  const toggleAutoLive = () => {
    remindSimSafety();
    if (autoRunning) {
      if (autoTimerRef.current) clearInterval(autoTimerRef.current);
      autoTimerRef.current = null;
      setAutoRunning(false);
      return;
    }
    setAutoRunning(true);
    giaLapLen(24);
    autoTimerRef.current = setInterval(() => {
      if (Math.random() < 0.35) giaLapLen(2);
      for (let i = 0; i < 4; i++) {
        const p = nguoiGia[Math.floor(Math.random() * nguoiGia.length)];
        if (p) void emitTest('like', { ...p, likeCount: 2 + Math.floor(Math.random() * 12) });
      }
      if (Math.random() < 0.14) {
        const p = nguoiGia[Math.floor(Math.random() * nguoiGia.length)];
        if (p) void emitTest('chat', { ...p, comment: 'Cố lên quê mình ơi!!' });
      }
      if (Math.random() < 0.08) {
        giaLapQua('Hoa hồng', 5, 1);
      }
    }, 850);
  };

  const inp =
    'mt-1 w-full rounded-lg bg-slate-950/80 px-3 py-2 text-xs text-white outline-none ring-1 ring-slate-700 focus:ring-amber-400';

  if (mode === 'audio') {
    return (
      <div className="rounded-2xl bg-slate-900 p-4 ring-1 ring-slate-800">
        <h3 className="mb-3 text-sm font-bold text-amber-300">
          🎚️ {isEn ? '3-Channel Live Audio Mixer (WebAudio 24/7)' : 'Bàn Trộn Âm Thanh 3 Kênh Độc Lập (WebAudio 24/7)'}
        </h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="rounded-xl bg-slate-950/60 p-3 text-xs text-slate-300 ring-1 ring-slate-800">
            <div className="flex justify-between">
              <span>🥁 {isEn ? 'Festival Drums' : 'Nhạc trống nền'}</span>
              <b className="text-amber-300">{caiDat.musicVol}%</b>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={caiDat.musicVol}
              onChange={(e) => void capNhat({ musicVol: Number(e.target.value) })}
              className="mt-2 w-full accent-amber-400"
            />
          </label>
          <label className="rounded-xl bg-slate-950/60 p-3 text-xs text-slate-300 ring-1 ring-slate-800">
            <div className="flex justify-between">
              <span>🔔 {isEn ? 'Gong & Fireworks' : 'Hiệu ứng chiêng/pháo'}</span>
              <b className="text-amber-300">{caiDat.sfxVol}%</b>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={caiDat.sfxVol}
              onChange={(e) => void capNhat({ sfxVol: Number(e.target.value) })}
              className="mt-2 w-full accent-amber-400"
            />
          </label>
          <label className="rounded-xl bg-slate-950/60 p-3 text-xs text-slate-300 ring-1 ring-slate-800">
            <div className="flex justify-between">
              <span>🎙️ {isEn ? 'AI Commentator' : 'Âm lượng BLV AI'}</span>
              <b className="text-amber-300">{caiDat.mcVol}%</b>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={caiDat.mcVol}
              onChange={(e) => void capNhat({ mcVol: Number(e.target.value) })}
              className="mt-2 w-full accent-amber-400"
            />
          </label>
        </div>
      </div>
    );
  }

  if (mode === 'sim') {
    return (
      <div className="space-y-3 rounded-2xl bg-slate-900 p-4 ring-1 ring-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-amber-300">
            🧪 {isEn ? 'Offline Rehearsal & Crowd Simulator' : 'Bộ Giả Lập Kiểm Thử Trước Khi Lên Sóng'}
          </h3>
          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
            Chỉ dùng để kiểm tra offline · Gắn nhãn [AI] 100%
          </span>
        </div>

        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          {simWarning ||
            '🛡️ Quy tắc bảo vệ kênh TikTok: Các nút giả lập bên dưới chỉ dùng để kiểm tra loa, giọng đọc và khung hình OBS trước giờ mở sóng. Tuyệt đối không bấm khi đang phát LIVE thật!'}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            className={`${btn} ${autoRunning ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white hover:bg-emerald-500'}`}
            onClick={toggleAutoLive}
          >
            {autoRunning ? '⏹ Dừng Auto-Test' : '🤖 Bật Auto-Test Đoàn Ghe [AI]'}
          </button>
          <button
            className={`${btn} bg-slate-800 text-white hover:bg-slate-700`}
            onClick={() => {
              remindSimSafety();
              giaLapLen(12);
            }}
          >
            +12 [AI] gõ tỉnh
          </button>
          <button
            className={`${btn} bg-slate-800 text-white hover:bg-slate-700`}
            onClick={() => {
              remindSimSafety();
              giaLapLen(45);
            }}
          >
            +45 [AI] đồng hương
          </button>
          <button
            className={`${btn} bg-slate-800 text-white hover:bg-slate-700`}
            onClick={() => {
              remindSimSafety();
              giaLapTim(15);
            }}
          >
            ❤️ Thả tim 15s (Test Thủy Triều ×2)
          </button>
          <button
            className={`${btn} bg-slate-800 text-white hover:bg-slate-700`}
            onClick={() => {
              remindSimSafety();
              for (let i = 1; i <= 3; i++) {
                setTimeout(
                  () => void emitTest('share', { username: `test_share_${Date.now()}_${i}`, nickname: `[AI] Mẫu Chia Sẻ 0${i}` }),
                  i * 250
                );
              }
            }}
          >
            ↗️ Test 3 Chia Sẻ (+15m)
          </button>
          <button
            className={`${btn} bg-slate-800 text-white hover:bg-slate-700`}
            onClick={() => {
              remindSimSafety();
              void emitTest('chat', {
                username: `test_wish_${Date.now()}`,
                nickname: '[AI] Mẫu Sĩ Tử',
                comment: 'Cần Thơ xin vía cá chép thi đậu đại học điểm cao!',
              });
            }}
          >
            🏮 Test Lời Chúc Thi Đậu
          </button>
          <button
            className={`${btn} bg-slate-800 text-white hover:bg-slate-700`}
            onClick={() => {
              remindSimSafety();
              giaLapQua('Bó hoa', 30);
            }}
          >
            💐 Bó hoa (30 xu)
          </button>
          <button
            className={`${btn} bg-slate-800 text-white hover:bg-slate-700`}
            onClick={() => {
              remindSimSafety();
              giaLapQua('Sư tử', 29999);
            }}
          >
            🦁 Sư tử (Quà lớn)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 rounded-2xl bg-slate-900 p-4 ring-1 ring-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-amber-300">
          🚣 {isEn ? 'Race Stage, Rivers & Viral Mechanics' : 'Điều Khiển Vòng Đua, 23 Khúc Sông & Luật Chơi'}
        </h3>
        <span className="text-xs font-semibold text-emerald-400">
          {daLuu || (isEn ? `Round duration: ${caiDat.duaSec}s` : `Thời lượng vòng: ${caiDat.duaSec}s`)}
        </span>
      </div>

      {/* Điều khiển trực tiếp vòng đua */}
      <div className="flex flex-wrap gap-2">
        <button
          className={`${btn} bg-amber-500 text-slate-950 hover:bg-amber-400`}
          onClick={() => void sendControl('custom', 'vongmoi')}
        >
          ▶ {isEn ? 'Start New Round' : 'Bắt đầu vòng mới ngay'}
        </button>
        <button
          className={`${btn} bg-pink-600 text-white hover:bg-pink-500`}
          onClick={() => void sendControl('custom', 'nuocrut')}
        >
          ⏩ {isEn ? 'Jump to 30s Sprint' : 'Nhảy tới Nước rút (30s cuối)'}
        </button>
        {onTriggerOffLive && (
          <button
            className={`${btn} bg-rose-600 text-white ring-1 ring-rose-400/50 hover:bg-rose-500`}
            onClick={() => {
              if (autoRunning) toggleAutoLive();
              onTriggerOffLive();
            }}
          >
            👋 {isEn ? 'Wrap Up LIVE (12s Safe Delay)' : 'Chào Xuống LIVE (Đếm ngược 12s)'}
          </button>
        )}
      </div>

      {/* Bật sự kiện cao trào & Đổi nhanh 23 khúc sông */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1.5 text-xs text-slate-400">
            {isEn ? 'Trigger mid-river event now:' : 'Kích hoạt ngay sự kiện giữa sông (khi đang đua):'}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              className="rounded-lg bg-amber-500/20 px-2.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
              onClick={() => void sendControl('custom', 'sukien:caChep')}
            >
              🐟 {isEn ? 'Golden Carp' : 'Cá Chép Vàng'}
            </button>
            <button
              className="rounded-lg bg-orange-500/20 px-2.5 py-1.5 text-xs font-bold text-orange-200 hover:bg-orange-500/30"
              onClick={() => void sendControl('custom', 'sukien:sucRong')}
            >
              🐉 {isEn ? 'Dragon +20%' : 'Sức Rồng +20%'}
            </button>
            <button
              className="rounded-lg bg-teal-500/20 px-2.5 py-1.5 text-xs font-bold text-teal-200 hover:bg-teal-500/30"
              onClick={() => void sendControl('custom', 'sukien:songHep')}
            >
              🪨 {isEn ? 'Narrow Gorge' : 'Khúc Sông Hẹp'}
            </button>
            <button
              className="rounded-lg bg-pink-500/20 px-2.5 py-1.5 text-xs font-bold text-pink-200 hover:bg-pink-500/30"
              onClick={() => void sendControl('custom', 'sukien:senNo')}
            >
              🪷 {isEn ? 'Lotus Bloom ×2' : 'Mùa Sen Nở ×2'}
            </button>
          </div>
        </div>

        <label className="text-xs text-slate-400">
          {isEn ? 'Switch immediately to 1 of 23 rivers:' : 'Chuyển ngay sang 1 trong 23 khúc sông 3 miền:'}
          <select
            className={inp}
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                void sendControl('custom', `chang:${e.target.value}`);
                e.target.value = '';
              }
            }}
          >
            <option value="" disabled>
              {isEn ? '— Pick a river stage to launch —' : '— Chọn khúc sông để hạ thủy ngay —'}
            </option>
            {CHANG.map((c) => (
              <option key={c.id} value={c.id}>
                🌊 {tenChangTheoNgonNgu(c, caiDat.liveLang)} ({TINH.find((t) => t.id === c.nha)?.ten})
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Tên thương hiệu & Thời lượng vòng */}
      <div className="grid gap-2.5 sm:grid-cols-3">
        <label className="text-xs text-slate-300">
          {isEn ? 'Main Stage Title' : 'Tiêu đề lớn (tối đa 24 ký tự)'}
          <input
            className={inp}
            value={tieuDe}
            maxLength={24}
            placeholder={isEn ? GAME.tieuDeMacDinhEn : GAME.tieuDeMacDinh}
            onChange={(e) => setTieuDe(e.target.value)}
          />
        </label>
        <label className="text-xs text-slate-300">
          {isEn ? 'Stage Subtitle' : 'Tiêu đề phụ (tối đa 18 ký tự)'}
          <input
            className={inp}
            value={tieuDePhu}
            maxLength={18}
            placeholder={isEn ? GAME.tieuDePhuEn : GAME.tieuDePhu}
            onChange={(e) => setTieuDePhu(e.target.value)}
          />
        </label>
        <label className="text-xs text-slate-300">
          {isEn ? 'Round Duration' : 'Thời lượng 1 vòng đua'}
          <select
            className={inp}
            value={caiDat.duaSec}
            onChange={(e) => {
              const s = Number(e.target.value);
              void capNhat({ duaSec: s }, isEn ? `Set round = ${s}s` : `Đã đặt 1 vòng = ${s} giây`);
            }}
          >
            <option value={90}>⚡ 1m 30s</option>
            <option value={120}>🔥 2m 00s</option>
            <option value={150}>🏆 2m 30s (Recommended)</option>
            <option value={180}>🌊 3m 00s</option>
            <option value={240}>🐉 4m 00s</option>
            <option value={300}>👑 5m 00s</option>
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          className={`${btn} bg-emerald-700 text-white hover:bg-emerald-600`}
          onClick={() => void capNhat({ tieuDe, tieuDePhu }, '✓ Đã lưu tiêu đề trên màn hình Stage')}
        >
          💾 {isEn ? 'Save Stage Titles' : 'Lưu tiêu đề'}
        </button>

        <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-800/80 px-3 py-2 text-xs text-slate-200 ring-1 ring-slate-700">
          <input
            type="checkbox"
            checked={caiDat.anQua}
            onChange={(e) =>
              void capNhat(
                { anQua: e.target.checked },
                e.target.checked ? '🛡️ Đã ẩn chữ "Tặng quà" (Hiện "Tiếp sức")' : 'Đã hiện chữ "Tặng quà"'
              )
            }
          />
          🛡️ {isEn ? 'Hide "Send Gift" text (Policy-Safe)' : 'Ẩn chữ "Tặng quà" (An toàn TikTok)'}
        </label>

        <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-800/80 px-3 py-2 text-xs text-slate-200 ring-1 ring-slate-700">
          <input
            type="checkbox"
            checked={caiDat.choDoiGhe}
            onChange={(e) =>
              void capNhat({ choDoiGhe: e.target.checked }, e.target.checked ? 'Cho đổi ghe sau 45s' : 'Khóa 1 ghe cả buổi')
            }
          />
          🔄 {isEn ? 'Switch province after 45s' : 'Cho đổi quê sau 45s'}
        </label>

        <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-800/80 px-3 py-2 text-xs text-slate-200 ring-1 ring-slate-700">
          <input
            type="checkbox"
            checked={caiDat.wishVoiceEnabled}
            onChange={(e) =>
              void capNhat(
                { wishVoiceEnabled: e.target.checked },
                e.target.checked ? '🏮 Đã bật MC chúc phúc 7 chủ đề an toàn' : 'Đã tắt MC chúc phúc'
              )
            }
          />
          🏮 {isEn ? 'Safe 7-Topic Blessings' : 'MC chúc phúc 7 chủ đề'}
        </label>

        <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-800/80 px-3 py-2 text-xs text-slate-200 ring-1 ring-slate-700">
          <input
            type="checkbox"
            checked={caiDat.botSimEnabled}
            onChange={(e) =>
              void capNhat(
                { botSimEnabled: e.target.checked },
                e.target.checked
                  ? '🤖 Đã bật 4 đội ghe mẫu [AI] khi phòng trống (tự nhường sân 0.0s khi có khách thật)'
                  : 'Đã tắt đội ghe mẫu [AI]'
              )
            }
          />
          🤖 {isEn ? 'Idle [AI] Demo Boats (0.0s yield)' : 'Đội mẫu [AI] khi phòng vắng'}
        </label>
      </div>
    </div>
  );
}
