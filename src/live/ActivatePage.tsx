import { useEffect, useState, type FormEvent } from 'react';
import { ZALO_COMMUNITY_GROUP_URL } from './phoneValidator';

interface ActivatedLicenseInfo {
  phone: string;
  tiktok: string;
  licenseCode: string;
  activatedAt: string;
  synced: boolean;
}

interface StatusResponse {
  ok: boolean;
  activated: boolean;
  appCode: string;
  appName: string;
  hwid: string;
  platform: string;
  zaloGroupUrl?: string;
  license: ActivatedLicenseInfo | null;
  prefill: { phone: string; tiktok: string } | null;
}

export function ActivatePage() {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [phone, setPhone] = useState('');
  const [tiktok, setTiktok] = useState('');
  const [prefilled, setPrefilled] = useState(false);
  const [hwid, setHwid] = useState('');
  const [zaloUrl, setZaloUrl] = useState(ZALO_COMMUNITY_GROUP_URL);
  const [error, setError] = useState('');
  const [license, setLicense] = useState<ActivatedLicenseInfo | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/community/status')
      .then((r) => r.json())
      .then((data: StatusResponse) => {
        if (!alive) return;
        if (data.hwid) setHwid(data.hwid);
        if (data.zaloGroupUrl) setZaloUrl(data.zaloGroupUrl);
        if (data.activated && data.license) {
          setLicense(data.license);
        } else if (data.prefill?.phone) {
          setPhone(data.prefill.phone);
          if (data.prefill.tiktok) setTiktok(data.prefill.tiktok);
          setPrefilled(true);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const digits = phone.replace(/[^0-9]/g, '').trim();
    if (!digits) {
      setError('Vui lòng nhập Số điện thoại Zalo (10 chữ số) để kích hoạt miễn phí.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/community/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: digits,
          tiktok: tiktok.trim(),
        }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.ok || !data?.license) {
        setError(
          data?.error ||
            'Số điện thoại Zalo chưa hợp lệ. Vui lòng nhập đúng 10 số di động Việt Nam (đầu 03/05/07/08/09).'
        );
        return;
      }
      if (data.zaloGroupUrl) setZaloUrl(data.zaloGroupUrl);
      setLicense(data.license);
    } catch {
      setError('Không kết nối được server cục bộ. Vui lòng thử bấm lại sau 1 giây.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyZaloLink = async () => {
    try {
      await navigator.clipboard.writeText(zaloUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2400);
    } catch {}
  };

  return (
    <div className="min-h-screen w-full bg-[#07151c] text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[540px] rounded-3xl border border-amber-400/35 bg-slate-900/95 shadow-2xl overflow-hidden">
        {/* Header thương hiệu gọn gàng */}
        <div className="border-b border-slate-800 bg-gradient-to-r from-amber-500/15 via-slate-900 to-emerald-500/15 px-6 py-5">
          <div className="flex items-center gap-3.5">
            <img
              src="/assets/app-icon.png"
              alt="Đua Ghe 34 Tỉnh Thành"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
              className="h-12 w-12 rounded-2xl border border-amber-400/50 shadow-lg object-cover"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-black tracking-tight text-amber-200">
                  🐉 ĐUA GHE 34 TỈNH THÀNH
                </span>
                <span className="rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-300">
                  🎁 FREE 0Đ VĨNH VIỄN
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Bản Cộng Đồng Chính Thức v2.2 • Duong Birken • Không cần OTP
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-7">
          {loading ? (
            <div className="py-10 text-center text-sm font-semibold text-slate-400">
              ⏳ Đang kiểm tra trạng thái bản quyền thiết bị...
            </div>
          ) : !license ? (
            /* BƯỚC A: FORM NHẬP SĐT ZALO DUY NHẤT (KHÔNG OTP) */
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <h1 className="text-xl font-black text-amber-100 leading-snug">
                  🎁 Kích Hoạt Bản Cộng Đồng Miễn Phí Vĩnh Viễn (0đ)
                </h1>
                <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-300">
                  Nhập Số điện thoại Zalo (10 số) để hệ thống tự động cấp{' '}
                  <span className="font-bold text-emerald-300">Mã Kích Hoạt Miễn Phí Trọn Đời</span> theo thiết bị (0đ
                  vĩnh viễn, không giới hạn giờ mở phòng).
                </p>
              </div>

              {prefilled && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
                  ✨ Đã tự động điền sẵn SĐT Zalo từ ứng dụng Birken trên máy này — bấm nút bên dưới để kích hoạt 1 chạm!
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label htmlFor="zalo-phone" className="block text-xs font-extrabold text-amber-200 mb-1.5">
                    Số điện thoại Zalo <span className="text-rose-400">(*)</span>
                  </label>
                  <input
                    id="zalo-phone"
                    type="tel"
                    inputMode="numeric"
                    autoFocus
                    required
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Ví dụ: 0912345xxx (10 số di động VN)"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-base font-bold tracking-wide text-white outline-none transition focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                  />
                </div>

                <div>
                  <label htmlFor="tiktok-handle" className="block text-xs font-bold text-slate-300 mb-1.5">
                    @username kênh TikTok <span className="text-slate-500 font-normal">(tùy chọn, không bắt buộc)</span>
                  </label>
                  <input
                    id="tiktok-handle"
                    type="text"
                    value={tiktok}
                    onChange={(e) => setTiktok(e.target.value)}
                    placeholder="Ví dụ: @duongbirken"
                    className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-2.5 text-sm text-slate-100 outline-none transition focus:border-amber-400/70"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-500/45 bg-rose-500/15 px-3.5 py-2.5 text-xs font-bold text-rose-200">
                  ⚠️ {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 px-5 py-3.5 text-sm sm:text-base font-black text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-105 disabled:opacity-60"
              >
                {submitting ? '⏳ Đang cấp mã bản quyền vĩnh viễn...' : '🚀 Cấp Mã & Kích Hoạt Miễn Phí Ngay (0đ)'}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                <span>🔒 Bảo mật thiết bị: {hwid || 'Đang nhận diện...'}</span>
                <span>✅ Nhập 1 lần duy nhất • Giữ nguyên khi update</span>
              </div>
            </form>
          ) : (
            /* BƯỚC B: CHÚC MỪNG + NÚT THAM GIA NHÓM ZALO CỘNG ĐỒNG (KHÔNG DÙNG QR) */
            <div className="space-y-5">
              <div className="rounded-2xl border border-emerald-400/45 bg-emerald-500/15 p-4">
                <div className="text-sm sm:text-base font-black text-emerald-300">
                  ✅ Đã cấp Bản Quyền Cộng Đồng Vĩnh Viễn (0đ) cho SĐT {license.phone}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-200">
                  <span className="rounded-lg bg-slate-950/80 border border-slate-700 px-2.5 py-1 font-mono font-bold text-amber-300">
                    Mã: {license.licenseCode}
                  </span>
                  <span className="rounded-lg bg-emerald-950/80 border border-emerald-500/35 px-2.5 py-1 font-bold text-emerald-200">
                    ♾️ Không giới hạn thời gian
                  </span>
                </div>
              </div>

              {/* Khối mời vào Nhóm Zalo Cộng Đồng Chủ Kênh */}
              <div className="rounded-2xl border border-sky-400/40 bg-gradient-to-br from-sky-950/60 via-slate-950 to-indigo-950/50 p-4 sm:p-5 space-y-3.5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/20 border border-sky-400/40 text-lg">
                    💬
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-black text-sky-200">
                      Tham Gia Nhóm Zalo Cộng Đồng Chủ Kênh
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">
                      Nhận thông báo <strong className="text-white">Game TikTok LIVE Free mới</strong>, gói giọng đọc
                      AI miễn phí và hỗ trợ cài đặt TikTok LIVE Studio / OBS 1-1 cùng cộng đồng chủ kênh.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <a
                    href={zaloUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-w-[210px] inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-black text-slate-950 shadow-md shadow-sky-500/20 transition hover:bg-sky-400"
                  >
                    💬 Mở Nhóm Zalo Cộng Đồng ↗
                  </a>
                  <button
                    type="button"
                    onClick={copyZaloLink}
                    className="cursor-pointer rounded-xl border border-sky-400/40 bg-slate-900 px-3.5 py-2.5 text-xs font-extrabold text-sky-200 transition hover:bg-slate-800"
                  >
                    {copiedLink ? '✅ Đã copy link!' : '📋 Copy link nhóm'}
                  </button>
                </div>
              </div>

              {/* Nút hành động chính vào Bàn Điều Khiển */}
              <a
                href="/"
                className="block w-full text-center rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 px-5 py-3.5 text-sm sm:text-base font-black text-slate-950 shadow-lg shadow-amber-500/25 transition hover:brightness-105"
              >
                🎬 Vào Bàn Điều Khiển Livestream Ngay →
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
