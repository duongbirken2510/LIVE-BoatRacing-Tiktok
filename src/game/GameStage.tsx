/**
 * Màn hình sân khấu dọc 1080x1920 — LIVE-BOAT RACING TIKTOK v2.1.
 * - Ghe đua thon gọn (~205-260px), làn rộng thoáng kèm vệt rẽ sóng chữ V dài phía sau.
 * - Phân tầng cao - thấp rõ rệt theo Thứ hạng (Top 1 cao nhất -> Top 6 thấp dần) + Khoảng cách mét thực tế.
 * - 0% backdrop-blur (chạy mượt 60 FPS trên OBS / TikTok LIVE Studio / Android APK).
 * - Tích hợp Thanh Sức Mạnh Cộng Đồng (200 Tim Đại Thủy Triều x2 & 3 Chia Sẻ +15m),
 *   Huy hiệu minh bạch `🎙️ BLV AI` / `🎙️ AI HOST`, `SafeAvatar` thật của khán giả và Song ngữ VI / EN 100%.
 */
import { useEffect, useState } from 'react';
import type { GameState } from './useGame';
import type { GheView, View } from './dua';
import { GAME } from './config';
import { mauTinh } from './tinh';
import { saoText } from './chang';
import { SafeAvatar } from '../live/SafeAvatar';
import { GheAnh, VetNuoc } from './ve/Ghe';
import { NenSong } from './ve/Song';

// 6 làn cách đều 136px trong lòng sông, ghe gọn (64-81px) nên không bao giờ đụng mái chèo
const LAN_X = [196, 332, 468, 604, 740, 876];
const Y_DAU = 512; // Mũi ghe Top 1 vươn cao dẫn đầu (cách thoáng dưới dải Bến Chờ)
const STEP_HANG = 94; // Độ chênh bậc thang tối thiểu giữa mỗi hạng (1 -> 2 -> 3 -> 4 -> 5 -> 6)
const LUI_TOI_DA = 182; // Cộng thêm độ lùi theo số mét bị bỏ xa
const CAO_GHE = [205, 222, 240, 260];
const TI_LE_GHE = 0.31;

const vien = (mau: string, d = 4) =>
  ({
    textShadow: `0 ${d}px 0 #2a0d18, ${d}px 0 0 #2a0d18, -${d}px 0 0 #2a0d18, 0 -${d}px 0 #2a0d18, ${d}px ${d}px 0 #2a0d18, -${d}px ${d}px 0 #2a0d18, ${d}px -${d}px 0 #2a0d18, -${d}px -${d}px 0 #2a0d18, 0 ${d * 2}px 0 #0006`,
    color: mau,
  }) as const;

export function GameStage({ game, lite }: { game: GameState; lite?: boolean }) {
  const v = game.view;
  const isEn = game.caiDat.liveLang === 'en';
  const [nhay, setNhay] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setNhay((x) => x + 1), 1500);
    return () => clearInterval(id);
  }, []);

  if (!v) {
    return (
      <div className="flex h-full items-center justify-center text-4xl text-white/60">
        {isEn ? 'Opening dragon boat arena…' : 'Đang mở trường đua…'}
      </div>
    );
  }

  const dau = v.ghe[0];
  const khPool = isEn ? GAME.khauHieuEn : GAME.khauHieu;
  const kh = khPool[Math.floor(nhay / 4) % khPool.length](dau?.ten ?? '', v.soDangDua);
  const chinh = v.ghe.filter((g) => g.lan >= 0);
  const duoi = v.ghe.filter((g) => g.lan < 0).slice(0, GAME.soDuoi);
  const top3 = v.ghe.slice(0, 3);
  const nghi = v.phase !== 'dua' && v.phase !== 'chuyen';
  const hasAiDemoOnRiver = v.ghe.length > 0 && v.ghe.every((g) => g.isAiOnly);

  const timPct = Math.min(100, Math.round((v.congDongTim / Math.max(1, v.congDongTimMucTieu)) * 100));

  return (
    <div className="relative h-full w-full overflow-hidden font-sans text-white">
      <NenSong changId={v.chang.id} nhanh={v.nuocRut || v.thuyTrieu} songHep={v.songHep} lite={lite} />
      {v.senNo && !lite && <SenNo />}
      <div className="absolute inset-x-0 top-0 h-[435px] bg-gradient-to-b from-[#071a1f] via-[#071a1fd6] to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-[350px] bg-gradient-to-t from-[#071a1fe6] via-[#071a1f80] to-transparent" />

      {/* ---------- Đường đua 6 làn phân tầng Cao -> Thấp rõ rệt ---------- */}
      {v.phase !== 'nghiLive' &&
        chinh.map((g) => (
          <GheChinh
            key={g.tinh}
            g={g}
            dauM={dau?.m ?? 0}
            nuocRut={v.nuocRut || v.thuyTrieu}
            lite={lite}
            isEn={isEn}
          />
        ))}

      {v.phase !== 'nghiLive' &&
        v.hoChe.map((h) => {
          const g = chinh.find((x) => x.tinh === h.tinh);
          if (!g) return null;
          return (
            <div
              key={h.id}
              className="ho-che absolute z-20 whitespace-nowrap rounded-2xl bg-white px-3.5 py-0.5 text-[22px] font-extrabold text-[#2a0d18] shadow-lg"
              style={{ left: g.lan >= 3 ? LAN_X[g.lan] - 165 : LAN_X[g.lan] + 28, top: yMui(g, dau?.m ?? 0) + 55 }}
            >
              {h.text}
            </div>
          );
        })}

      {v.phase !== 'nghiLive' &&
        v.timNguoi.map((h) => {
          const g = chinh.find((x) => x.tinh === h.tinh);
          if (!g) return null;
          return (
            <div
              key={h.id}
              className="tim-bay absolute z-20 whitespace-nowrap text-[21px] font-bold text-pink-200"
              style={{ left: LAN_X[g.lan] - 48, top: yMui(g, dau?.m ?? 0) + 110, ...vien('#ffd1e8', 2) }}
            >
              ♥ {h.name}
            </div>
          );
        })}

      {v.soDangDua === 0 && v.phase === 'dua' && (
        <div className="absolute inset-x-0 top-[710px] text-center">
          <div className="text-[98px] font-extrabold leading-none" style={vien('#5eead4', 6)}>
            {isEn ? 'TYPE PROVINCE' : 'GÕ TÊN TỈNH'}
          </div>
          <div className="mt-4 text-[34px] font-bold" style={vien('#fff', 3)}>
            {isEn
              ? 'in chat to launch your dragon boat · tap Hearts ♥ to row'
              : 'để hạ thủy ghe quê bạn · rồi thả tim ♥ để chèo'}
          </div>
        </div>
      )}

      {/* ---------- Bảng DẪN ĐẦU Top 1 - 2 - 3 trực quan góc trên phải mặt sông ---------- */}
      {v.phase === 'dua' && top3.length > 0 && (
        <div className="pointer-events-none absolute right-7 top-[422px] z-20 w-[338px] rounded-2xl border border-amber-300/40 bg-[#061821eb] px-4 py-2.5 shadow-xl">
          <div className="mb-1 flex items-center justify-between text-[16px] font-extrabold tracking-wider text-amber-300">
            <span>{isEn ? '🏆 RACE LEADERS' : '🏆 DẪN ĐẦU ĐƯỜNG ĐUA'}</span>
            <span className="text-[15px] text-teal-200/85">
              {v.soDangDua} {isEn ? 'boats' : 'ghe'}
            </span>
          </div>
          <div className="space-y-1">
            {top3.map((t, i) => {
              const gap = Math.round((dau?.m ?? 0) - t.m);
              const badgeCls =
                i === 0
                  ? 'bg-amber-400 text-[#1a0b10]'
                  : i === 1
                    ? 'bg-slate-200 text-slate-900'
                    : 'bg-amber-700 text-amber-100';
              return (
                <div key={t.tinh} className="flex items-center justify-between text-[20px] font-bold">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[15px] font-extrabold ${badgeCls}`}>
                      {i + 1}
                    </span>
                    <span className={`truncate ${i === 0 ? 'text-amber-300' : 'text-white'}`}>
                      {t.isAiOnly ? `[AI] ${t.ten}` : t.ten}
                    </span>
                    {t.tangToc && <span className="rounded bg-amber-400 px-1.5 text-[13px] font-extrabold text-[#1a0b10]">⚡</span>}
                  </div>
                  <span className={`ml-2 shrink-0 font-mono text-[19px] ${i === 0 ? 'text-emerald-300' : 'text-amber-200/90'}`}>
                    {i === 0 ? `${Math.round(t.m)} m` : `-${gap} m`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ---------- Đoàn ghe đang đuổi (Safe-Zone: né khung chat góc dưới trái & nút TikTok mép phải) ---------- */}
      {v.phase === 'dua' && duoi.length > 0 && (
        <div className="absolute left-[508px] top-[1430px] w-[444px] rounded-3xl border-2 border-teal-300/40 bg-[#071d26f0] p-3.5 shadow-2xl">
          <div className="flex items-center justify-between px-1 text-[19px] font-extrabold">
            <span className="text-pink-300">{isEn ? '🚣 CHASING PACK' : '🚣 ĐOÀN ĐANG ĐUỔI'}</span>
            <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[17px] text-amber-200">
              {isEn ? `${v.conLenSong}m to Top 6` : `còn ${v.conLenSong}m vào Top 6`}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {duoi.map((g) => {
              const mau = mauTinh(g.tinh);
              return (
                <div
                  key={g.tinh}
                  className={`flex items-center justify-between rounded-xl border-2 bg-[#0b2a36f5] px-2.5 py-1.5 ${
                    g.tangToc ? 'ring-2 ring-amber-300' : ''
                  }`}
                  style={{ borderColor: mau.vien }}
                >
                  <div className="min-w-0 truncate text-[19px] font-extrabold">
                    <span className="text-amber-300">{g.hang}.</span> {g.ten}
                  </div>
                  <span className="ml-1 shrink-0 rounded bg-white/10 px-1.5 text-[16px] font-bold text-teal-200">
                    {g.so}👤
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ---------- Dải Huy Hiệu Minh Bạch AIGC & Follow Kênh (Chuẩn An Toàn Chính Sách TikTok) ---------- */}
      <div className="absolute left-10 top-[16px] z-20 flex items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-300/60 bg-[#08222cf2] px-3.5 py-0.5 text-[16px] font-extrabold tracking-wide text-teal-200">
          🎙️ {isEn ? 'AI HOST' : 'BLV AI'}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/80 bg-amber-400 px-3.5 py-0.5 text-[16px] font-extrabold text-[#1f0d14]">
          ➕ {isEn ? 'FOLLOW LIVE' : 'FOLLOW KÊNH'}
        </span>
        {hasAiDemoOnRiver && (
          <span className="inline-flex items-center rounded-full border border-sky-300/50 bg-[#0b2530f2] px-3 py-0.5 text-[15px] font-bold text-sky-200">
            {isEn ? '🤖 [AI] Demo Boats · Type Province to Race' : '🤖 [AI] Đội mẫu tự động · Gõ tên tỉnh vào đua ngay'}
          </span>
        )}
      </div>

      {/* ---------- Đầu màn hình ---------- */}
      <div className="absolute left-10 top-[56px] max-w-[564px] overflow-hidden">
        <div className="flex items-baseline gap-3 whitespace-nowrap">
          <span
            className={`${
              game.caiDat.tieuDe.length > 9 ? 'text-[58px]' : 'text-[76px]'
            } font-extrabold leading-none tracking-tight`}
            style={vien('#ffc93c', 5)}
          >
            {game.caiDat.tieuDe}
          </span>
          <span
            className={`${game.caiDat.tieuDe.length > 9 ? 'text-[26px]' : 'text-[34px]'} truncate font-extrabold`}
            style={vien('#fff', 3)}
          >
            {game.caiDat.tieuDePhu}
          </span>
        </div>
        <div className="mt-2 max-w-[564px] truncate text-[24px] font-semibold text-pink-300">{kh}</div>
      </div>

      <div
        className={`absolute left-[618px] top-[48px] w-[210px] rounded-2xl border-[3px] bg-[#0b2530f0] py-2 text-center ${
          v.nuocRut ? 'border-pink-400' : nghi ? 'border-slate-400' : 'border-teal-300'
        }`}
      >
        <div className={`text-[18px] font-bold ${v.nuocRut ? 'text-pink-300' : 'text-teal-200'}`}>
          {v.phase === 'nghiLive'
            ? isEn
              ? 'ENDED'
              : 'TẠM NGHỈ'
            : v.phase === 'chuyen'
              ? isEn
                ? 'STARTING'
                : 'XUẤT PHÁT'
              : nghi
                ? isEn
                  ? 'BREAK'
                  : 'NGHỈ'
                : v.nuocRut
                  ? isEn
                    ? 'SPRINT · LEFT'
                    : 'NƯỚC RÚT · CÒN'
                  : isEn
                    ? `ROUND ${v.vong}`
                    : `VÒNG ${v.vong} · CÒN`}
        </div>
        <div className={`font-mono text-[62px] font-extrabold leading-none ${v.nuocRut && v.con <= 10 ? 'nhap-nhay-chu text-pink-300' : ''}`}>
          {v.phase === 'nghiLive' ? '--:--' : mmss(v.con)}
        </div>
      </div>

      <div className="absolute left-[844px] top-[48px] w-[212px] rounded-2xl border-[3px] border-amber-400 bg-[#2a1a08f0] py-2 text-center">
        <div className="truncate px-2 text-[17px] font-bold text-amber-300">
          {v.chang.ten.toUpperCase()} {saoText(v.chang.sao)}
        </div>
        <div className="text-[46px] font-extrabold leading-tight">{v.phase === 'dua' && dau ? `+${v.dauCach} M` : '—'}</div>
        <div className="text-[16px] text-amber-100/85">
          {v.phase === 'dua' ? (isEn ? 'leader gap' : 'ghe đầu đang dẫn') : isEn ? 'intermission' : 'nghỉ giữa vòng'}
        </div>
      </div>

      {/* ---------- 3 Bước chơi ---------- */}
      <div className="absolute left-8 right-8 top-[210px] flex gap-3">
        {(isEn
          ? [
              ['1', 'TYPE PROVINCE', 'join boat', '#2dd4bf'],
              ['2', 'TAP HEARTS', 'row · +1m', '#fbbf24'],
              game.caiDat.anQua ? ['3', 'POWER UP', 'rocket speed', '#f472b6'] : ['3', 'SEND GIFT', 'rocket boost', '#f472b6'],
            ]
          : [
              ['1', 'GÕ TÊN TỈNH', 'lên ghe quê', '#2dd4bf'],
              ['2', 'THẢ TIM', 'chèo · +1m', '#fbbf24'],
              game.caiDat.anQua ? ['3', 'TIẾP SỨC', 'ghe bứt tốc', '#f472b6'] : ['3', 'TẶNG QUÀ', 'ghe tăng tốc', '#f472b6'],
            ]
        ).map(([so, ten, phu, mau], i) => {
          const sang = nhay % 3 === i;
          return (
            <div
              key={so}
              className="flex flex-1 items-center gap-2 rounded-full border-[3px] px-3 py-1 transition-colors duration-500"
              style={{ borderColor: mau, background: sang ? mau : '#0b2530f0', color: sang ? '#1a0b10' : '#fff' }}
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[20px] font-extrabold"
                style={{ background: sang ? '#1a0b10' : mau, color: sang ? mau : '#1a0b10' }}
              >
                {so}
              </span>
              <span className="whitespace-nowrap text-[21px] font-extrabold">{ten}</span>
              <span className="truncate text-[16px] opacity-90">{phu}</span>
            </div>
          );
        })}
      </div>

      {/* ---------- Thanh Sức Mạnh Cộng Đồng (200 Tim Đại Thủy Triều x2 & 3 Chia Sẻ +15m) ---------- */}
      <div className="absolute left-8 right-8 top-[278px] z-20 flex items-center gap-3">
        <div
          className={`relative flex flex-1 items-center justify-between overflow-hidden rounded-full border-2 px-4 py-1.5 ${
            v.thuyTrieu ? 'border-cyan-300 bg-[#083344f5]' : 'border-cyan-400/55 bg-[#071f2af0]'
          }`}
        >
          <div
            className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-cyan-500/40 via-teal-400/40 to-amber-400/45 transition-all duration-300"
            style={{ width: v.thuyTrieu ? '100%' : `${timPct}%` }}
          />
          <span className="relative z-10 text-[18px] font-extrabold text-cyan-200">
            {v.thuyTrieu
              ? isEn
                ? `🌊 2× TIDAL SURGE ACTIVE · ${v.thuyTrieuCon}s`
                : `🌊 ĐẠI THỦY TRIỀU ×2 TỐC ĐỘ · ${v.thuyTrieuCon}s`
              : isEn
                ? '🌊 200 HEARTS → 2× TIDAL SURGE'
                : '🌊 ĐỦ 200 TIM → ĐẠI THỦY TRIỀU ×2'}
          </span>
          <span className="relative z-10 font-mono text-[19px] font-extrabold text-amber-300">
            ♥ {v.congDongTim}/{v.congDongTimMucTieu}
          </span>
        </div>

        <div className="flex w-[320px] shrink-0 items-center justify-between rounded-full border-2 border-amber-400/60 bg-[#221608f0] px-4 py-1.5">
          <span className="text-[18px] font-extrabold text-amber-200">
            {isEn ? '🎆 SHARE +15M' : '🎆 CHIA SẺ +15M'}
          </span>
          <div className="flex items-center gap-1.5">
            {Array.from({ length: v.congDongShareMucTieu }, (_, idx) => (
              <span
                key={idx}
                className={`h-3.5 w-5 rounded-full ${
                  idx < v.congDongShare ? 'bg-amber-400' : 'bg-white/20'
                }`}
              />
            ))}
            <span className="ml-1 font-mono text-[18px] font-extrabold text-amber-300">
              {v.congDongShare}/{v.congDongShareMucTieu}
            </span>
          </div>
        </div>
      </div>

      {/* ---------- Dòng hiệu ứng + Đại chiến + Ticker ---------- */}
      <div className="absolute inset-x-0 top-[336px] z-20 flex flex-col items-center gap-1.5">
        {v.pills.slice(0, 2).map((p) => (
          <div key={p} className="rounded-full border-2 border-amber-400 bg-[#3a2508f2] px-6 py-0.5 text-[21px] font-bold text-amber-200">
            {p}
          </div>
        ))}
        {v.daiChien && (
          <div className="w-[720px] rounded-full border-2 border-pink-400 bg-[#2a0d18f2] px-6 py-1 text-center text-[20px] font-extrabold text-pink-200">
            ⚔️ {isEn ? 'DUEL' : 'ĐẠI CHIẾN'} {v.daiChien.a.toUpperCase()} – {v.daiChien.b.toUpperCase()}
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-pink-400"
                style={{ width: `${(v.daiChien.ma / Math.max(1, v.daiChien.ma + v.daiChien.mb)) * 100}%` }}
              />
            </div>
          </div>
        )}
        {v.ticker && !v.dauBox && !(v.pills.length > 0 && v.daiChien) && (
          <div
            key={v.ticker.id}
            className="tha-xuong max-w-[1000px] truncate rounded-full border-2 border-white/30 bg-[#0b2530f2] px-6 py-1 text-[21px] font-semibold"
          >
            {v.ticker.text}
          </div>
        )}
      </div>

      {/* ---------- Bến Chờ & Vinh Danh Avatar Thật Khán Giả (góc trái trên mặt sông) ---------- */}
      {!v.dauBox && v.phase !== 'nghiLive' && (v.benChoItems.length > 0 || v.topTayCheo.length > 0) && (
        <div className="absolute left-8 top-[422px] z-20 flex max-w-[665px] items-center gap-2 overflow-hidden">
          {v.benChoItems.length > 0 ? (
            <>
              <span className="shrink-0 rounded-full bg-amber-300 px-3 py-1 text-[18px] font-extrabold text-[#2a0d18]">
                {isEn ? 'BOARDED' : 'BẾN CHỜ'}
              </span>
              {v.benChoItems.slice(0, 3).map((item) => (
                <span
                  key={item.id}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border-2 border-teal-300/60 bg-[#0b2530f0] py-1 pl-1.5 pr-3 text-[18px] font-bold"
                >
                  <SafeAvatar src={item.avatar} name={item.name} size={28} />
                  <span>{item.name}</span>
                </span>
              ))}
            </>
          ) : (
            <>
              <span className="shrink-0 rounded-full bg-amber-400 px-3 py-1 text-[18px] font-extrabold text-[#2a0d18]">
                {isEn ? '👑 TOP ROWERS' : '👑 TOP TAY CHÈO'}
              </span>
              {v.topTayCheo.slice(0, 3).map((r, idx) => (
                <span
                  key={r.id}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border-2 border-amber-300/60 bg-[#0b2530f0] py-1 pl-1.5 pr-3 text-[18px] font-bold"
                >
                  <SafeAvatar src={r.avatar} name={r.name} size={28} />
                  <span>
                    {idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'} {r.name}
                  </span>
                </span>
              ))}
            </>
          )}
        </div>
      )}

      {v.dauBox && (
        <div className="absolute left-8 top-[412px] z-20 rounded-2xl border-[3px] border-pink-400 bg-[#0b2530f2] px-6 py-2 text-center">
          <div className="text-[34px] font-extrabold leading-tight text-pink-200">
            🔥 {v.dauBox.tinh.toUpperCase()} {isEn ? `LEADS +${v.dauBox.cach}M` : `DẪN ${v.dauBox.cach} M`}
          </div>
          <div className="text-[19px] text-amber-200">
            {isEn ? `${v.dauBox.duoi} closing in fast` : `${v.dauBox.duoi} đang đuổi sát`}
          </div>
        </div>
      )}

      {/* ---------- Thông báo lên ghe gọn gàng phía dưới sông (KHÔNG đè lên mũi ghe Top 1-2-3!) ---------- */}
      {v.toast && (
        <div
          key={v.toast.id}
          className="toast-vao pointer-events-none absolute left-1/2 top-[1325px] z-30 max-w-[820px] -translate-x-1/2 rounded-full border-[3px] bg-[#091e28f5] px-7 py-2.5 text-center shadow-2xl"
          style={{ borderColor: mauTinh(v.toast.tinh).vien }}
        >
          <div className="truncate text-[28px] font-extrabold text-amber-200">{v.toast.text} ✓</div>
          <div className="text-[19px] text-white/85">
            {v.toast.phu ||
              (isEn ? 'TAP HEARTS ♥ continuously to push your boat ahead!' : 'THẢ TIM ♥ liên tục để đẩy ghe vượt hạng!')}
          </div>
        </div>
      )}

      {/* ---------- Banner sự kiện lớn ---------- */}
      {v.banner && (
        <div key={v.banner.id} className="banner-vao pointer-events-none absolute inset-x-0 top-[700px] z-30 text-center">
          {/(CÁ CHÉP|VŨ MÔN|CARP|DRAGON LEAP)/.test(v.banner.tieuDe) && (
            <div className="relative mx-auto mb-2 h-[240px] w-[240px]">
              {/(VŨ MÔN|DRAGON LEAP)/.test(v.banner.tieuDe) && (
                <img src="/assets/hieu-ung/tia-nuoc.webp" alt="" className="tia-nuoc-no absolute inset-0 m-auto w-[280px]" />
              )}
              <img
                src="/assets/hieu-ung/ca-chep.webp"
                alt=""
                className={`absolute inset-x-0 top-0 mx-auto h-[240px] ${
                  /(VŨ MÔN|DRAGON LEAP)/.test(v.banner.tieuDe) ? 'ca-chep-nhay' : 'ca-chep-lac'
                }`}
              />
            </div>
          )}
          <div className="px-6 text-[100px] font-extrabold leading-none" style={vien(MAU_BANNER[v.banner.mau], 7)}>
            {v.banner.tieuDe}
          </div>
          <div className="mx-auto mt-4 max-w-[980px] text-[34px] font-bold" style={vien('#fff', 3)}>
            {v.banner.phu}
          </div>
        </div>
      )}

      {v.quaLon && <QuaLon q={v.quaLon} isEn={isEn} />}
      {v.phase === 'chuyen' && <ManChuyen v={v} isEn={isEn} />}
      {v.ketQua && <KetQua v={v} isEn={isEn} />}
      {v.sacPhong && <SacPhong v={v} isEn={isEn} />}
      {v.chonSong && <ChonSong v={v} isEn={isEn} />}
      {v.nghiLive && <ManNghiLive v={v} channelName={game.channelName} isEn={isEn} />}

      {/* ---------- Chân trang ---------- */}
      <div className="absolute inset-x-8 bottom-5 flex justify-between text-[19px] font-semibold">
        <span className="rounded-full bg-[#041016d9] px-4 py-1">
          <span className="text-red-500">●</span> {isEn ? 'LIVE' : 'TRỰC TIẾP'} · {gioNay()}
        </span>
        <span className="rounded-full bg-[#041016d9] px-4 py-1 text-white/85">
          {isEn ? 'LIVE-BOAT RACING · AI Voice Commentary' : 'LIVE-BOAT RACING TIKTOK · Bình luận viên AI'}
        </span>
      </div>
    </div>
  );
}

const MAU_BANNER = { vang: '#ffd54a', hong: '#ff6fb5', xanh: '#7ef0d8', trang: '#f4f4f4', do: '#ff5a4f' } as const;

function yMui(g: GheView, dauM: number) {
  const gap = Math.max(0, dauM - g.m);
  const bacHang = (g.hang - 1) * STEP_HANG;
  const luiMet = LUI_TOI_DA * (1 - Math.exp(-gap / 65));
  const chom = Math.max(-16, Math.min(16, (g.toc - g.tocTB) * 4));
  return Math.min(1088, Math.max(496, Math.round(Y_DAU + bacHang + luiMet - chom)));
}

function nhipCua(g: GheView, nuocRut: boolean) {
  const n = 1.15 - g.toc * 0.06 - (nuocRut ? 0.15 : 0);
  return Math.round(Math.max(g.tangToc ? 0.38 : 0.42, Math.min(g.tangToc ? 0.5 : 1.15, n)) * 10) / 10;
}

function GheChinh({
  g,
  dauM,
  nuocRut,
  lite,
  isEn,
}: {
  g: GheView;
  dauM: number;
  nuocRut: boolean;
  lite?: boolean;
  isEn: boolean;
}) {
  const h = CAO_GHE[g.cap] ?? 220;
  const w = h * TI_LE_GHE;
  const x = LAN_X[g.lan];
  const y = yMui(g, dauM);
  const mau = mauTinh(g.tinh);
  const nhip = nhipCua(g, nuocRut);
  const manh = Math.min(1, 0.25 + g.toc / 10 + (g.tangToc ? 0.45 : 0) + (g.hang === 1 ? 0.15 : 0));

  const topPillStyle =
    g.hang === 1
      ? 'bg-amber-400 text-[#1a0b10] ring-2 ring-yellow-200 shadow-[0_0_16px_rgba(251,191,36,0.75)]'
      : g.hang === 2
        ? 'bg-slate-200 text-slate-950 ring-2 ring-white/80'
        : g.hang === 3
          ? 'bg-amber-700 text-amber-50 ring-2 ring-amber-400/80'
          : 'bg-[#0b2530eb] text-teal-100 ring-1 ring-white/25';

  const medal = g.hang === 1 ? '👑 1' : g.hang === 2 ? '🥈 2' : g.hang === 3 ? '🥉 3' : `#${g.hang}`;
  const metText = g.hang === 1 || Math.round(dauM - g.m) === 0 ? `${Math.round(g.m)}m` : `-${Math.round(dauM - g.m)}m`;

  return (
    <div
      className="absolute"
      style={{
        left: x - w / 2,
        top: y,
        width: w,
        zIndex: 18 - g.hang,
        transition: 'top 0.55s cubic-bezier(0.22, 1, 0.36, 1), left 0.45s ease-out',
      }}
    >
      <div
        className={`absolute -top-[36px] left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[18px] font-extrabold ${topPillStyle}`}
      >
        {medal} · {metText}
      </div>

      {g.sucRong && !lite && <div className="suc-rong absolute -inset-x-5 -inset-y-3 rounded-full" />}

      <div className="absolute left-1/2 -translate-x-1/2" style={{ top: h - 14 }}>
        <VetNuoc w={w} manh={manh} />
      </div>

      {g.tangToc && !lite && (
        <>
          <img
            src="/assets/hieu-ung/tia-nuoc.webp"
            alt=""
            className="tia-nuoc-dong absolute left-1/2"
            style={{ width: w * 1.9, top: h - w * 0.9, marginLeft: -w * 0.95 }}
          />
          <img
            src="/assets/hieu-ung/tia-nuoc.webp"
            alt=""
            className="tia-nuoc-dong absolute left-1/2"
            style={{ width: w * 1.35, top: h * 0.04, marginLeft: -w * 0.675, animationDelay: '0.25s' }}
          />
        </>
      )}

      <div className="luon" style={{ animationDuration: `${(nhip * 3.6).toFixed(2)}s`, animationDelay: `${-g.lan * 0.7}s` }}>
        <div className="lao" style={{ animationDuration: `${nhip}s` }}>
          <GheAnh cap={g.cap} w={w} h={h} nhip={nhip} nhanh={g.tangToc || g.toc > g.tocTB + 3} lite={lite} />
        </div>
      </div>

      {g.caChep && (
        <div className="absolute left-1/2 top-[22%] z-20 -translate-x-1/2 text-center">
          <div className="ca-chep-vong mx-auto h-[125px] w-[125px] rounded-full border-[5px] border-dashed border-amber-300 shadow-[0_0_24px_rgba(255,210,80,0.8)]" />
          <img src="/assets/hieu-ung/ca-chep.webp" alt="" className="ca-chep-boi absolute left-1/2 top-[-14px] h-[150px]" />
          <div className="mt-1.5 whitespace-nowrap rounded-full bg-amber-400 px-3 text-[19px] font-extrabold text-[#2a0d18]">
            🐟 {g.caChep.co}/{g.caChep.can} ♥ · {g.caChep.con}s
          </div>
        </div>
      )}

      <div className="absolute left-1/2 z-20 -translate-x-1/2 text-center" style={{ top: h + 4 }}>
        <div
          className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border-2 bg-[#081f2af0] px-2.5 py-0.5 text-[18px] font-extrabold shadow-md ${
            g.hang === 1 ? 'scale-105 ring-2 ring-amber-300/80' : ''
          }`}
          style={{ borderColor: g.hang === 1 ? '#fbbf24' : mau.vien }}
        >
          <span className={g.hang === 1 ? 'text-amber-300' : 'text-white'}>
            {g.isAiOnly ? `[AI] ${g.ten}` : g.ten}
          </span>
          <span className="rounded bg-white/15 px-1.5 text-[14px] text-teal-200">{g.so}</span>
        </div>
        {g.tangToc ? (
          <div className="mx-auto mt-1 w-fit whitespace-nowrap rounded-full bg-amber-400 px-2.5 py-0.5 text-[14px] font-extrabold text-[#1a0b10] shadow">
            ⚡ {isEn ? 'BOOST' : 'TĂNG TỐC'}
          </div>
        ) : (
          g.sanNha && (
            <div className="mx-auto mt-1 w-fit whitespace-nowrap rounded bg-amber-300/95 px-2 text-[13px] font-extrabold text-[#2a0d18]">
              {isEn ? 'HOME +10%' : 'SÂN NHÀ'}
            </div>
          )
        )}
      </div>
    </div>
  );
}

function SenNo() {
  return (
    <div className="pointer-events-none absolute inset-0">
      {Array.from({ length: 14 }, (_, i) => (
        <img
          key={i}
          src="/assets/hieu-ung/sen.png"
          alt=""
          className="sen-roi absolute"
          style={{ left: 60 + ((i * 151) % 960), width: 70 + (i % 3) * 22, animationDelay: `${(i % 7) * 0.6}s` }}
        />
      ))}
    </div>
  );
}

function QuaLon({ q, isEn }: { q: NonNullable<View['quaLon']>; isEn: boolean }) {
  return (
    <div key={q.id} className="qua-lon pointer-events-none absolute inset-x-0 top-[1060px] z-30 text-center">
      <img src="/assets/hieu-ung/bo-hoa.webp" alt="" className="mx-auto h-[320px]" />
      <div className="mt-2 text-[40px] font-extrabold" style={vien('#ffd54a', 3)}>
        {q.name} {isEn ? 'sent' : 'tặng'} {q.gift}
        {q.count > 1 ? ` ×${q.count}` : ''}
      </div>
    </div>
  );
}

function ManChuyen({ v, isEn }: { v: View; isEn: boolean }) {
  return (
    <div className="boc-vao absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#071a1fd4]">
      <div className="text-[34px] font-bold tracking-[0.28em] text-teal-200">
        {isEn ? `ROUND ${v.vong} · RIVER STAGE` : `VÒNG ${v.vong} · CHẶNG ĐUA`}
      </div>
      <div className="mt-4 px-10 text-center text-[90px] font-extrabold leading-tight" style={vien('#fff', 6)}>
        {v.chang.ten.toUpperCase()}
      </div>
      <div className="mt-4 text-[54px] text-amber-300">{saoText(v.chang.sao)}</div>
      <div className="mt-4 rounded-full bg-amber-400 px-8 py-2 text-[31px] font-extrabold text-[#2a0d18]">
        {isEn ? `Home River: ${v.chang.nha} · +10% Speed` : `Sân nhà ${v.chang.nha} · chèo nhanh hơn 10%`}
      </div>
      <div className="mt-10 text-[64px] font-extrabold" style={vien('#ff6fb5', 4)}>
        {v.con > 0 ? v.con : isEn ? 'ROW!' : 'CHÈO!'}
      </div>
    </div>
  );
}

function Khung({ children }: { children: React.ReactNode }) {
  return (
    <div className="boc-vao absolute left-[60px] top-[285px] z-30 w-[960px]" style={{ height: 960 * 1.351 }}>
      <img src="/assets/hieu-ung/bang-go.webp" alt="" className="absolute inset-0 h-full w-full drop-shadow-[0_20px_40px_rgba(0,0,0,0.6)]" />
      <div className="absolute flex flex-col items-center justify-center text-center" style={{ left: '12%', right: '12%', top: '12%', bottom: '10%' }}>
        {children}
      </div>
    </div>
  );
}

function KetQua({ v, isEn }: { v: View; isEn: boolean }) {
  const k = v.ketQua!;
  const nhat = k.top[0];
  return (
    <Khung>
      <div className="text-[32px] font-extrabold tracking-wider text-emerald-300">
        {isEn ? `ROUND ${v.vong} RESULTS` : `KẾT QUẢ VÒNG ${v.vong}`}
      </div>
      {nhat ? (
        <>
          <img src="/assets/hieu-ung/vuong-mien.png" alt="" className="vuong-mien mx-auto mt-1 h-[112px]" />
          <div className="text-[96px] font-extrabold leading-none" style={vien('#ffd54a', 6)}>
            {nhat.ten.toUpperCase()}
          </div>
          <div className="mt-2 text-[30px] font-bold text-amber-200">
            {k.lienTiep >= 2
              ? isEn
                ? `🔥 River Champion · ${k.lienTiep} wins in a row`
                : `🔥 Vua sông nước · Thắng ${k.lienTiep} vòng liền`
              : isEn
                ? `1st Place at ${v.chang.ten}`
                : `Về nhất chặng ${v.chang.ten}`}
          </div>
          <div className="mx-auto mt-5 w-[650px] space-y-2 text-left text-[35px] font-bold">
            {k.top.map((t, i) => (
              <div key={t.tinh} className="flex justify-between rounded-xl bg-white/10 px-6 py-1">
                <span>
                  {i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'} {t.ten}
                </span>
                <span className="text-amber-200">{t.m} m</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="mt-8 text-[40px] font-bold">
          {isEn
            ? 'No boats launched yet. Type any Vietnam province in chat to race!'
            : 'Chưa có ghe nào hạ thủy. Gõ tên tỉnh để vào đua!'}
        </div>
      )}
      {k.bang.length > 0 && (
        <div className="mt-4 text-[25px] font-semibold text-amber-100">
          🏆 {isEn ? 'Today' : 'Hôm nay'}: {k.bang.map((b) => `${b.ten} (${b.n})`).join(' · ')}
        </div>
      )}
      {k.bangTuan.length > 0 && (
        <div className="mt-1.5 text-[23px] text-teal-200/90">
          👑 {isEn ? 'Weekly Hall of Fame' : 'Bảng Vàng Tuần'}: {k.bangTuan.map((b) => `${b.ten} (${b.n})`).join(' · ')}
        </div>
      )}
    </Khung>
  );
}

function SacPhong({ v, isEn }: { v: View; isEn: boolean }) {
  const s = v.sacPhong!;
  return (
    <div className="boc-vao absolute left-[20px] top-[410px] z-30 w-[1040px]" style={{ height: 1040 * 0.691 }}>
      <img src="/assets/hieu-ung/sac-phong.webp" alt="" className="absolute inset-0 h-full w-full drop-shadow-[0_20px_40px_rgba(0,0,0,0.6)]" />
      <div className="absolute text-center text-[#3b1d0a]" style={{ left: '15%', right: '15%', top: '13%', bottom: '12%' }}>
        <div className="text-[58px] font-extrabold leading-tight text-[#b3261e]">
          {isEn ? 'ROYAL MVP DECREE' : 'SẮC PHONG'}
        </div>
        <div className="text-[25px] font-semibold">
          {isEn ? `Most Valuable Rower · Round ${v.vong}` : `Tay chèo xuất sắc nhất vòng ${v.vong}`}
        </div>
        <div className="mt-2 flex items-center justify-center gap-4">
          <SafeAvatar src={s.avatar} name={s.name} size={86} ringClassName="ring-4 ring-[#b3261e]" />
          <div className="max-w-[540px] truncate text-[64px] font-extrabold text-[#7a1010]">👑 {s.name}</div>
        </div>
        <div className="mt-1.5 flex items-center justify-center gap-3 text-[28px]">
          <span>
            {isEn ? 'Title' : 'Danh hiệu'}: <b>{s.danhHieu}</b>
          </span>
          <span className="rounded-full bg-[#b3261e] px-4 py-0.5 text-[23px] font-bold text-amber-100">{s.capTronDoi}</span>
        </div>
        <div className="mt-2 text-[27px] font-bold">
          {isEn ? `Team ${s.tinh} · ${s.nhip} strokes this round` : `Đội ${s.tinh} · ${s.nhip} nhịp chèo trong vòng`}
        </div>
        {s.top.length > 1 && (
          <div className="mt-2.5 flex items-center justify-center gap-5 text-[22px] font-bold opacity-90">
            {s.top.slice(1).map((t, i) => (
              <span key={`${t.name}-${i}`} className="inline-flex items-center gap-2">
                <SafeAvatar src={t.avatar} name={t.name} size={32} ringClassName="ring-2 ring-[#b3261e]" />
                <span>
                  {i === 0 ? '🥈' : '🥉'} {t.name} ({t.tinh}) · {t.nhip}
                </span>
              </span>
            ))}
          </div>
        )}
        <div className="absolute bottom-0 right-0 rotate-[-8deg] rounded border-4 border-[#b3261e] px-3 py-1 text-[22px] font-extrabold leading-tight text-[#b3261e]">
          {isEn ? (
            <>
              DRAGON
              <br />
              BOAT
            </>
          ) : (
            <>
              ĐUA
              <br />
              GHE
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ChonSong({ v, isEn }: { v: View; isEn: boolean }) {
  const c = v.chonSong!;
  return (
    <Khung>
      <div className="text-[50px] font-extrabold leading-tight" style={vien('#ffd54a', 4)}>
        {isEn ? 'VOTE NEXT RIVER' : 'CHỌN SÔNG VÒNG SAU'}
      </div>
      <div className="mt-2 text-[26px] text-white/85">
        {isEn ? `Type river name in chat · locks in ${c.con}s` : `Gõ tên sông để bầu chọn · khóa sau ${c.con} giây`}
      </div>
      <div className="mt-7 w-full space-y-4">
        {c.ds.map((d) => (
          <div key={d.id} className="flex items-center justify-between rounded-2xl border-[3px] border-white/30 bg-[#12303c] px-7 py-3.5 text-left">
            <div className="min-w-0 pr-3">
              <div className="truncate text-[36px] font-extrabold">{d.ten}</div>
              <div className="truncate text-[20px] text-white/75">
                {d.mo} · {isEn ? 'type' : 'gõ'} “{d.goi}”
              </div>
            </div>
            <div className="shrink-0 whitespace-nowrap text-[36px] font-extrabold text-amber-300">
              {d.phieu} {isEn ? 'VOTES' : 'PHIẾU'}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-5 text-[22px] text-white/65">
        {isEn
          ? `${v.chang.ten} just hosted · resting for ${GAME.changNghi} rounds`
          : `${v.chang.ten} vừa đua · tạm nghỉ ${GAME.changNghi} vòng`}
      </div>
    </Khung>
  );
}

function ManNghiLive({ v, channelName, isEn }: { v: View; channelName: string; isEn: boolean }) {
  const n = v.nghiLive!;
  return (
    <Khung>
      <div className="rounded-full bg-rose-600/95 px-6 py-1 text-[25px] font-extrabold tracking-wider text-white">
        {isEn ? '🏮 STREAM FINALE CEREMONY' : '🏮 LỄ THU QUÂN HẠ THỦY'}
      </div>
      <img src="/assets/hieu-ung/vuong-mien.png" alt="" className="vuong-mien mx-auto mt-2 h-[92px]" />
      <div className="mt-1 text-[62px] font-extrabold leading-tight" style={vien('#ffd54a', 5)}>
        {isEn ? 'SEE YOU SOON!' : 'HẸN GẶP LẠI!'}
      </div>
      <div className="mt-1 text-[26px] font-semibold text-teal-200">
        {isEn
          ? `Thank you to ${n.tongTayCheo} rowers racing with ${channelName} across ${n.vongDaDua} rounds!`
          : `Cảm ơn ${n.tongTayCheo} tay chèo đã đồng hành cùng ${channelName} qua ${n.vongDaDua} vòng đua!`}
      </div>

      {n.bang.length > 0 && (
        <div className="mt-4 w-full rounded-2xl bg-black/40 px-6 py-3 text-left">
          <div className="text-[23px] font-extrabold text-amber-300">
            {isEn ? '🏆 TODAY’S CHAMPION PROVINCES' : '🏆 BẢNG VÀNG TỈNH DẪN ĐẦU HÔM NAY'}
          </div>
          <div className="mt-1.5 space-y-1 text-[28px] font-bold">
            {n.bang.map((b, i) => (
              <div key={b.ten} className="flex justify-between">
                <span>
                  {i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'} {b.ten}
                </span>
                <span className="text-amber-200">
                  {b.n} {isEn ? 'wins' : 'vòng thắng'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {n.topTayCheo.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-[22px] text-pink-200">
          {n.topTayCheo.map((t, idx) => (
            <span
              key={`${t.name}-${idx}`}
              className="inline-flex items-center gap-2 rounded-full border border-pink-300/40 bg-black/35 py-1 pl-1.5 pr-3 font-bold"
            >
              <SafeAvatar src={t.avatar} name={t.name} size={34} />
              <span>
                {idx === 0 ? '👑' : idx === 1 ? '🥈' : '🥉'} {t.name} ({t.tinh})
              </span>
            </span>
          ))}
        </div>
      )}

      <div className="mt-5 rounded-2xl border-2 border-amber-300 bg-amber-400 px-6 py-2.5 text-[26px] font-extrabold text-[#2a0d14]">
        {isEn
          ? '➕ HIT FOLLOW & TURN ON BELL 🔔 FOR OUR NEXT RACE!'
          : '➕ BẤM FOLLOW KÊNH & BẬT CHUÔNG 🔔 ĐỂ ĐUA CA TIẾP THEO!'}
      </div>
    </Khung>
  );
}

function mmss(s: number) {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function gioNay() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}
