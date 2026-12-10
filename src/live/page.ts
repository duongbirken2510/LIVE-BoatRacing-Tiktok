import { IS_ANDROID_APP } from '../mobile/nativeBridge';
import { mobileEmitTest, mobilePushCaiDat, mobileSendControl } from '../mobile/mobileRuntime';
import type { CaiDat } from './types';

// Trang nào đang mở?
//   /?view=stage hoặc /stage -> trang đưa vào TikTok LIVE Studio / OBS (1080x1920), DUY NHẤT trang này phát tiếng trên PC
//   /activate                -> trang kích hoạt Bản Cộng Đồng Miễn Phí Vĩnh Viễn (0đ) qua SĐT Zalo
//   /                        -> trang điều khiển PC (hoặc ứng dụng Android APK độc lập)
const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
const pathname = typeof window !== 'undefined' ? window.location.pathname.replace(/\/+$/, '') : '';
export const IS_STAGE = params.get('view') === 'stage' || pathname === '/stage';
export const IS_ACTIVATE = pathname === '/activate';
export const MUTE = params.get('mute') === '1';
export const STAGE_ID = IS_STAGE ? Math.random().toString(36).slice(2, 10) : '';

export const STAGE_W = 1080;
export const STAGE_H = 1920;

export async function sendControl(action: string, text?: string) {
  if (IS_ANDROID_APP) {
    return mobileSendControl(action, text);
  }
  const r = await fetch('/api/control', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, text }),
  });
  return r.json();
}

export async function emitTest(type: string, data: Record<string, unknown>) {
  if (IS_ANDROID_APP) {
    await mobileEmitTest(type, data);
    return;
  }
  await fetch('/api/test/emit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, data }),
  });
}

export async function pushCaiDat(patch: Partial<CaiDat>) {
  if (IS_ANDROID_APP) {
    return mobilePushCaiDat(patch);
  }
  const r = await fetch('/api/cai-dat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return r.json();
}
