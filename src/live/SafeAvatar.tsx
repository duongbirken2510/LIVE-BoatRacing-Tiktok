import { useEffect, useState } from 'react';
import { getCachedMobileAvatarDataUrl, IS_CAPACITOR_ANDROID, resolveMobileAvatarDataUrl } from '../mobile/nativeBridge';

const PALETTE = [
  'bg-amber-600 text-slate-950',
  'bg-teal-600 text-white',
  'bg-rose-600 text-white',
  'bg-sky-600 text-white',
  'bg-emerald-600 text-white',
  'bg-violet-600 text-white',
  'bg-orange-600 text-white',
];

function extractSafeInitial(name: string): string {
  const clean = (name || '')
    .replace(/^\[AI\]\s*/i, '')
    .replace(/^🤖\s*/, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .trim();
  if (!clean) return '🚣';
  const chars = Array.from(clean);
  return (chars[0] || '🚣').toUpperCase();
}

function hashIndex(name: string): number {
  let h = 0;
  for (const ch of Array.from(name || 'ghe')) {
    h = (h * 31 + (ch.codePointAt(0) || 0)) >>> 0;
  }
  return h % PALETTE.length;
}

/**
 * Hiển thị Avatar thật của khán giả TikTok trên mọi Bảng Vàng / Sắc Phong / Bến Chờ / Dashboard:
 * - Zero black circles: luôn có vòng nền màu tươi + chữ cái đầu chuẩn UTF-16 bên dưới, ảnh `<img>` fade-in mượt khi nạp xong.
 * - Trên Android `.APK` tự động chuyển qua proxy Base64 của Native OkHttp chống lỗi CORS 100%.
 * - Trên PC tự động đi qua `/api/avatar-proxy` (có Immortal Disk Cache sống qua 48h hết hạn chữ ký).
 */
export function SafeAvatar({
  src,
  name,
  size = 40,
  className = '',
  ringClassName = 'ring-2 ring-amber-300/80',
}: {
  src?: string;
  name: string;
  size?: number;
  className?: string;
  ringClassName?: string;
}) {
  const [resolvedSrc, setResolvedSrc] = useState<string>(() => {
    if (!src) return '';
    if (IS_CAPACITOR_ANDROID && !src.startsWith('data:image/')) {
      return getCachedMobileAvatarDataUrl(src) || '';
    }
    if (src.startsWith('https://') && !IS_CAPACITOR_ANDROID) {
      return `/api/avatar-proxy?url=${encodeURIComponent(src)}`;
    }
    return src;
  });
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    if (!src) {
      setResolvedSrc('');
      return;
    }
    if (IS_CAPACITOR_ANDROID && !src.startsWith('data:image/')) {
      const cached = getCachedMobileAvatarDataUrl(src);
      if (cached) {
        setResolvedSrc(cached);
        return;
      }
      let cancelled = false;
      void resolveMobileAvatarDataUrl(src).then((dataUrl) => {
        if (!cancelled) setResolvedSrc(dataUrl || '');
      });
      return () => {
        cancelled = true;
      };
    }
    if (src.startsWith('https://') && !IS_CAPACITOR_ANDROID) {
      setResolvedSrc(`/api/avatar-proxy?url=${encodeURIComponent(src)}`);
    } else {
      setResolvedSrc(src);
    }
  }, [src]);

  const initial = extractSafeInitial(name);
  const colorCls = PALETTE[hashIndex(name)];
  const fontSize = Math.max(11, Math.round(size * 0.42));

  return (
    <div
      className={`relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-extrabold shadow ${colorCls} ${ringClassName} ${className}`}
      style={{ width: size, height: size, fontSize }}
      title={name}
    >
      <span>{initial}</span>
      {resolvedSrc && !failed && (
        <img
          src={resolvedSrc}
          alt={name}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}
