'use client';

import { Bot, WifiOff } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { GameStatePayload, RoomSeatView } from '@playverse/shared';
import { SeatReaction } from '@/components/social';
import { Avatar, cx } from '@/components/ui';
import { useCountdown } from '@/lib/realtime';
import { useSettings } from '@/lib/settings';

export interface GameProps<V> {
  view: V;
  payload: GameStatePayload<V>;
  seats: RoomSeatView[];
  act: (action: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
}

export const seatName = (seats: RoomSeatView[], seat: number | null | undefined) => seats.find((s) => s.seat === seat)?.name ?? 'Player';

/** Runs `handler` once for each new batch of server events (used for sound and feedback). */
export function useGameEvents(payload: GameStatePayload, handler: (events: GameStatePayload['events']) => void) {
  const seen = useRef<string>('');
  const fn = useRef(handler);
  fn.current = handler;
  useEffect(() => {
    const key = `${payload.code}:${payload.version}`;
    if (seen.current === key) return;
    const first = seen.current === '';
    seen.current = key;
    // Skip the replay of old events when the page first loads into a running match.
    if (!first || payload.events.some((e) => e.type === 'game_start')) fn.current(payload.events);
  }, [payload]);
}

export function Countdown({ deadline, className, warnAt = 5 }: { deadline: number | null; className?: string; warnAt?: number }) {
  const left = useCountdown(deadline);
  if (left === null) return null;
  return <span className={cx('tabular-nums', left <= warnAt && 'text-coral', className)}>{Math.ceil(left)}s</span>;
}

export function PlayerChip({
  seat, color, active, deadline, detail, you, compact,
}: { seat: RoomSeatView; color?: string; active?: boolean; deadline?: number | null; detail?: React.ReactNode; you?: boolean; compact?: boolean }) {
  return (
    <div
      className={cx('relative flex items-center gap-2.5 rounded-xl border bg-surface px-2.5 py-2 transition-[border-color,box-shadow]', active ? 'shadow-soft' : 'border-line')}
      style={active ? { borderColor: color ?? 'var(--accent)', boxShadow: `0 0 0 2px color-mix(in srgb, ${color ?? 'var(--accent)'} 28%, transparent)` } : undefined}
      aria-current={active ? 'true' : undefined}
    >
      <SeatReaction seat={seat.seat} />
      <span className="relative">
        <Avatar avatar={seat.avatar} size={compact ? 30 : 36} />
        {color && <span className="absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full border-2 border-surface" style={{ background: color }} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 truncate text-[13px] leading-tight font-semibold">
          <span className="truncate">{seat.name}</span>
          {you && <span className="shrink-0 text-[11px] font-normal text-muted">you</span>}
          {seat.isAI && <Bot className="size-3 shrink-0 text-amber" aria-label="AI player" />}
          {!seat.isAI && !seat.connected && <WifiOff className="size-3 shrink-0 text-coral" aria-label={seat.autopilot ? 'Disconnected — autopilot' : 'Disconnected'} />}
        </p>
        <p className="truncate text-[11px] leading-tight text-muted">{!seat.isAI && seat.autopilot ? 'Away · autopilot' : detail}</p>
      </div>
      {active && deadline ? <Countdown deadline={deadline} className="text-xs font-bold" /> : null}
    </div>
  );
}

export function useMotionOk() {
  const { settings } = useSettings();
  return !settings.reduceMotion;
}

export function Confetti({ run }: { run: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ok = useMotionOk();
  useEffect(() => {
    const canvas = ref.current;
    if (!run || !ok || !canvas) return;
    const ctx = canvas.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = (canvas.width = window.innerWidth * dpr);
    const h = (canvas.height = window.innerHeight * dpr);
    const colors = ['#B8443E', '#24372E', '#8FB6D1', '#3F7A56', '#D9A441', '#3B6E8F'];
    const parts = Array.from({ length: 140 }, () => ({
      x: w / 2 + (Math.random() - 0.5) * w * 0.3, y: h * 0.35, vx: (Math.random() - 0.5) * 18 * dpr, vy: (-Math.random() * 16 - 4) * dpr,
      s: (4 + Math.random() * 6) * dpr, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: colors[Math.floor(Math.random() * colors.length)]!,
    }));
    let raf = 0;
    const start = performance.now();
    const frame = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        p.vy += 0.42 * dpr;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        ctx.restore();
      }
      if (t - start < 3200) raf = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [run, ok]);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-[70] h-full w-full" aria-hidden />;
}
