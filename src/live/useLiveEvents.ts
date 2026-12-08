import { useEffect, useRef } from 'react';
import type { LiveHandlers } from './types';
import { IS_STAGE, STAGE_ID } from './page';
import { voice } from './voice';
import { IS_ANDROID_APP } from '../mobile/nativeBridge';
import { subscribeMobileEvents } from '../mobile/mobileRuntime';

/**
 * Nghe sự kiện LIVE:
 * - Trên PC: qua SSE `/api/tiktok/events` (tự động kết nối lại khi rớt mạng).
 * - Trên Android `.APK` (`IS_ANDROID_APP`): qua bus sự kiện nội bộ `subscribeMobileEvents` (0 server trung gian).
 */
export function useLiveEvents(handlers: LiveHandlers) {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (IS_ANDROID_APP) {
      return subscribeMobileEvents({
        onStatus: (d) => ref.current.onStatus?.(d),
        onChat: (d) => ref.current.onChat?.(d),
        onGift: (d) => ref.current.onGift?.(d),
        onMember: (d) => ref.current.onMember?.(d),
        onFollow: (d) => ref.current.onFollow?.(d),
        onShare: (d) => ref.current.onShare?.(d),
        onLike: (d) => ref.current.onLike?.(d),
        onViewers: (d) => ref.current.onViewers?.(d),
        onControl: (d) => ref.current.onControl?.(d),
        onGameState: (d) => ref.current.onGameState?.(d),
        onCaiDat: (d) => ref.current.onCaiDat?.(d),
        onVieneu: (d) => ref.current.onVieneu?.(d),
        onStages: (c) => ref.current.onStages?.(c),
        onSpeaker: (info) => {
          ref.current.onSpeaker?.(info);
          voice.setSpeaker(true);
        },
      });
    }

    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let closed = false;

    const on = (name: string, fn: (data: any) => void) =>
      source!.addEventListener(name, (e) => {
        try {
          fn(JSON.parse((e as MessageEvent).data));
        } catch (err) {
          console.warn(`Lỗi xử lý sự kiện ${name}:`, err);
        }
      });

    const connect = () => {
      source = new EventSource(IS_STAGE ? `/api/tiktok/events?stage=${STAGE_ID}` : '/api/tiktok/events');
      on('status', (d) => ref.current.onStatus?.(d));
      on('chat', (d) => ref.current.onChat?.(d));
      on('gift', (d) => ref.current.onGift?.(d));
      on('member', (d) => ref.current.onMember?.(d));
      on('follow', (d) => ref.current.onFollow?.(d));
      on('share', (d) => ref.current.onShare?.(d));
      on('like', (d) => ref.current.onLike?.(d));
      on('roomUser', (d) => ref.current.onViewers?.(d.viewerCount));
      on('control', (d) => ref.current.onControl?.(d));
      on('gamestate', (d) => ref.current.onGameState?.(d));
      on('caiDat', (d) => ref.current.onCaiDat?.(d));
      on('vieneu', (d) => ref.current.onVieneu?.(d));
      on('speaker', (d) => {
        const count = Number(d?.count) || 0;
        ref.current.onStages?.(count);
        ref.current.onSpeaker?.({ id: d?.id ?? null, count });
        if (IS_STAGE) voice.setSpeaker(d.id === STAGE_ID);
      });
      source.onerror = () => {
        source?.close();
        if (!closed) retry = setTimeout(connect, 3000);
      };
    };

    connect();
    return () => {
      closed = true;
      clearTimeout(retry);
      source?.close();
    };
  }, []);
}
