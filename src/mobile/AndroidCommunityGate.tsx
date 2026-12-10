import { useEffect, useState, type FormEvent } from 'react';
import {
  CRM_SYNC_TIMEOUT_MS,
  CRM_WEBHOOK_BASE_URL,
  ZALO_COMMUNITY_GROUP_URL,
  sanitizeTiktokHandle,
  validateVnZaloPhone,
} from '../live/phoneValidator';
import {
  DuagheNative,
  IS_CAPACITOR_ANDROID,
  nativeHttp,
  readPersistentJson,
  writePersistentJson,
} from './nativeBridge';

export const ANDROID_COMMUNITY_STORAGE_KEY = 'free_community_activated';
const APP_CODE = 'live-boat-racing';
const APP_NAME = 'Đua Ghe 34 Tỉnh Thành';

export interface AndroidCommunityLicense {
  activated: boolean;
  tier: 'FREE_COMMUNITY_FOREVER';
  appCode: string;
  phone: string;
  tiktok: string;
  hwid: string;
  platform: 'android';
  licenseCode: string;
  activatedAt: string;
  synced: boolean;
  syncedAt?: string;
}

function simpleHashHex(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).toUpperCase();
}

async function resolveAndroidHwid(): Promise<string> {
  if (IS_CAPACITOR_ANDROID) {
    try {
      const info = await DuagheNative.getDeviceInfo();
      const raw = `${info.androidId || ''}|${info.manufacturer || ''}|${info.model || ''}`;
      if (raw.replace(/\|/g, '').trim()) {
        return `AND-${simpleHashHex(`birken:${raw}`)}`;
      }
    } catch {}
  }
  const fallback = typeof navigator !== 'undefined' ? `${navigator.userAgent}|${screen.width}x${screen.height}` : 'android';
  return `AND-${simpleHashHex(`birken:${fallback}`)}`;
}

function makeAndroidLocalCode(phone: string, hwid: string): string {
  const sig = simpleHashHex(`FREE_COMMUNITY|${APP_CODE}|${phone}|${hwid}`).slice(0, 8);
  return `FREE-LIVEBO-${sig}`;
}

export async function readAndroidCommunityLicense(): Promise<AndroidCommunityLicense | null> {
  const saved = await readPersistentJson<AndroidCommunityLicense | null>(ANDROID_COMMUNITY_STORAGE_KEY, null);
  if (!saved || saved.activated !== true) return null;
  const check = validateVnZaloPhone(String(saved.phone || ''));
  if (!check.valid) return null;
  return { ...saved, phone: check.cleanPhone };
}

async function callCrmAndroidRegister(params: {
  phone: string;
  tiktok: string;
  hwid: string;
}): Promise<{ ok: boolean; invalidPhone?: boolean; error?: string; synced: boolean; licenseCode?: string }> {
  const qs = new URLSearchParams({
    action: 'register_free_community',
    app: APP_CODE,
    app_name: APP_NAME,
    hwid: params.hwid,
    phone: params.phone,
    platform: 'android',
  });
  if (params.tiktok) qs.set('tiktok', params.tiktok);
  const url = `${CRM_WEBHOOK_BASE_URL}?${qs.toString()}`;

  try {
    const resp = await nativeHttp({
      url,
      method: 'GET',
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      timeoutMs: CRM_SYNC_TIMEOUT_MS,
    });
    if (resp.status < 200 || resp.status >= 300) {
      return { ok: true, synced: false };
    }
    let data: any = null;
    try {
      data = JSON.parse(resp.data || 'null');
    } catch {}
    if (data?.invalidPhone === true) {
      return {
        ok: false,
        invalidPhone: true,
        synced: false,
        error:
          typeof data.error === 'string' && data.error.trim()
            ? data.error.trim()
            : 'Số điện thoại Zalo không hợp lệ. Vui lòng nhập đúng SĐT Zalo thật gồm 10 chữ số.',
      };
    }
    const serverCode =
      typeof data?.licenseCode === 'string' && data.licenseCode.trim()
        ? data.licenseCode.trim()
        : typeof data?.key === 'string' && data.key.trim()
          ? data.key.trim()
          : undefined;
    return {
      ok: true,
      synced: Boolean(data && data.ok !== false),
      licenseCode: serverCode,
    };
  } catch {
    return { ok: true, synced: false };
  }
}

export async function retryAndroidCommunitySyncIfNeeded(): Promise<void> {
  const existing = await readAndroidCommunityLicense();
  if (!existing || !existing.activated || existing.synced) return;
  const hwid = existing.hwid || (await resolveAndroidHwid());
  const crmRes = await callCrmAndroidRegister({
    phone: existing.phone,
    tiktok: existing.tiktok,
    hwid,
  });
  if (crmRes.ok && crmRes.synced) {
    await writePersistentJson(ANDROID_COMMUNITY_STORAGE_KEY, {
      ...existing,
      hwid,
      licenseCode: crmRes.licenseCode || existing.licenseCode,
      synced: true,
      syncedAt: new Date().toISOString(),
    });
  }
}

export function AndroidCommunityGate({ onEnterStage }: { onEnterStage: (lic: AndroidCommunityLicense) => void }) {
  const [phone, setPhone] = useState('');
  const [tiktok, setTiktok] = useState('');
  const [hwid, setHwid] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [license, setLicense] = useState<AndroidCommunityLicense | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void resolveAndroidHwid().then(setHwid);
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const check = validateVnZaloPhone(phone);
    if (!check.valid) {
      setError(check.error || 'Vui lòng nhập đúng 10 số di động Việt Nam (đầu 03/05/07/08/09).');
      return;
    }

    setSubmitting(true);
    try {
      const cleanTiktok = sanitizeTiktokHandle(tiktok);
      const deviceHwid = hwid || (await resolveAndroidHwid());
      const crmRes = await callCrmAndroidRegister({
        phone: check.cleanPhone,
        tiktok: cleanTiktok,
        hwid: deviceHwid,
      });
      if (crmRes.invalidPhone) {
        setError(crmRes.error || 'Số điện thoại Zalo không hợp lệ.');
        return;
      }

      const nowIso = new Date().toISOString();
      const record: AndroidCommunityLicense = {
        activated: true,
        tier: 'FREE_COMMUNITY_FOREVER',
        appCode: APP_CODE,
        phone: check.cleanPhone,
        tiktok: cleanTiktok,
        hwid: deviceHwid,
        platform: 'android',
        licenseCode: crmRes.licenseCode || makeAndroidLocalCode(check.cleanPhone, deviceHwid),
        activatedAt: nowIso,
        synced: crmRes.synced,
        ...(crmRes.synced ? { syncedAt: nowIso } : {}),
      };

      await writePersistentJson(ANDROID_COMMUNITY_STORAGE_KEY, record);
      setLicense(record);
    } finally {
      setSubmitting(false);
    }
  };

  const copyGroupLink = async () => {
    try {
      await navigator.clipboard?.writeText(ZALO_COMMUNITY_GROUP_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-50 flex h-[100dvh] w-screen items-center justify-center overflow-y-auto bg-[#07151c] p-4 text-slate-100">
      <div className="w-full max-w-[440px] overflow-hidden rounded-3xl border border-amber-400/35 bg-slate-900/95 shadow-2xl">
        <div className="border-b border-slate-800 bg-gradient-to-r from-amber-500/15 via-slate-900 to-emerald-500/15 px-5 py-4">
          <div className="flex items-center gap-3">
            <img
              src="/assets/app-icon.png"
              alt="Đua Ghe 34 Tỉnh Thành"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
              className="h-11 w-11 rounded-2xl border border-amber-400/50 object-cover shadow"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-black text-amber-200">🐉 ĐUA GHE 34 TỈNH</span>
                <span className="rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300">
                  🎁 FREE 0Đ VĨNH VIỄN
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Bản Android Cộng Đồng v2.2 • Không cần OTP
              </p>
            </div>
          </div>
        </div>

        <div className="p-5">
          {!license ? (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <h1 className="text-lg font-black leading-snug text-amber-100">
                  🎁 Kích Hoạt Miễn Phí Vĩnh Viễn (0đ)
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Nhập SĐT Zalo (10 số) một lần duy nhất trước khi mở sân khấu LIVE. Sau khi kích hoạt sẽ lưu vĩnh viễn và không bao giờ hiện lại khi đang phát sóng.
                </p>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label htmlFor="android-zalo-phone" className="mb-1 block text-xs font-extrabold text-amber-200">
                    Số điện thoại Zalo <span className="text-rose-400">(*)</span>
                  </label>
                  <input
                    id="android-zalo-phone"
                    type="tel"
                    inputMode="numeric"
                    required
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Ví dụ: 0912345xxx (10 số VN)"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base font-bold text-white outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label htmlFor="android-tiktok" className="mb-1 block text-xs font-bold text-slate-300">
                    @username TikTok <span className="font-normal text-slate-500">(tùy chọn)</span>
                  </label>
                  <input
                    id="android-tiktok"
                    type="text"
                    value={tiktok}
                    onChange={(e) => setTiktok(e.target.value)}
                    placeholder="Ví dụ: @duongbirken"
                    className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-amber-400/70"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200">
                  ⚠️ {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 px-4 py-3 text-sm font-black text-slate-950 shadow-lg disabled:opacity-60"
              >
                {submitting ? '⏳ Đang cấp mã bản quyền...' : '🚀 Cấp Mã & Kích Hoạt Miễn Phí Ngay (0đ)'}
              </button>

              <div className="text-center text-[10px] text-slate-500">
                🔒 Thiết bị: {hwid || 'Đang nhận diện...'} • Không hiện lại khi đang LIVE
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-400/45 bg-emerald-500/15 p-3.5">
                <div className="text-sm font-black text-emerald-300">
                  ✅ Đã kích hoạt Bản Cộng Đồng Vĩnh Viễn (0đ)
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-slate-200">
                  <span className="rounded-lg border border-slate-700 bg-slate-950/80 px-2 py-0.5 font-mono font-bold text-amber-300">
                    {license.licenseCode}
                  </span>
                  <span className="rounded-lg border border-emerald-500/35 bg-emerald-950/80 px-2 py-0.5 font-bold text-emerald-200">
                    SĐT {license.phone}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-sky-400/40 bg-sky-950/40 p-3.5">
                <div className="text-xs font-black text-sky-200">💬 Nhóm Zalo Cộng Đồng Chủ Kênh</div>
                <p className="text-[11px] leading-relaxed text-slate-300">
                  Nhận game TikTok LIVE Free mới &amp; hỗ trợ cài đặt trực tiếp cùng cộng đồng chủ kênh.
                </p>
                <div className="flex gap-2">
                  <a
                    href={ZALO_COMMUNITY_GROUP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 rounded-xl bg-sky-500 px-3 py-2 text-center text-xs font-black text-slate-950"
                  >
                    💬 Mở Nhóm Zalo ↗
                  </a>
                  <button
                    type="button"
                    onClick={copyGroupLink}
                    className="rounded-xl border border-sky-400/40 bg-slate-900 px-3 py-2 text-xs font-extrabold text-sky-200"
                  >
                    {copied ? '✅ Đã copy!' : '📋 Copy link'}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onEnterStage(license)}
                className="w-full rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 px-4 py-3 text-sm font-black text-slate-950 shadow-lg"
              >
                🎬 Vào Sân Khấu Đua Ghe Ngay →
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
