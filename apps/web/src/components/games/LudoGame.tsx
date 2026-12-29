'use client';

import { motion } from 'motion/react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  LUDO_HOME, LUDO_HOME_COORDS, LUDO_SAFE_CELLS, LUDO_TRACK_COORDS, LUDO_YARD_COORDS, type LudoView, ludoTokenCoord,
} from '@playverse/game-engine';
import { DieFace, FeltSurface, PawnIcon, PieceDefs } from '@/components/brand';
import { cx } from '@/components/ui';
import { sfx } from '@/lib/sound';
import { type GameProps, PlayerChip, seatName, useGameEvents, useMotionOk } from './common';

const COLORS = ['#B8443E', '#3F7A56', '#D9A441', '#3F6C8C'];
const PIECES = 'lg'; // id of the shared gradients rendered by <PieceDefs>
const YARD_ORIGIN: Array<[number, number]> = [[0, 0], [9, 0], [9, 9], [0, 9]];
const pct = (cells: number) => `${(cells / 15) * 100}%`;

function star(cx: number, cy: number, r: number) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rad = i % 2 ? r * 0.45 : r;
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * rad).toFixed(3)} ${(cy + Math.sin(a) * rad).toFixed(3)}`;
  }
  return `${d}Z`;
}

/** Static board artwork. Token positions come from the same coordinate tables the engine exports. */
const Board = memo(function Board() {
  return (
    <svg viewBox="0 0 600 600" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <filter id="lb-paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="3" seed="8" /><feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.3  0 0 0 0 0.22  0.9 0 0 0 -0.3" /></filter>
        <linearGradient id="lb-sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.25" /><stop offset="0.6" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.1" /></linearGradient>
      </defs>
      <rect width="600" height="600" fill="#F7F1E2" />
      <g transform="scale(40)">
      {YARD_ORIGIN.map(([x, y], c) => (
        <g key={c}>
          <rect x={x + 0.12} y={y + 0.12} width="5.76" height="5.76" rx="0.7" fill={COLORS[c]} />
          <rect x={x + 0.95} y={y + 0.95} width="4.1" height="4.1" rx="0.55" fill="#FBF7EC" />
          {LUDO_YARD_COORDS[c]!.map(([sx, sy], i) => (
            <g key={i}><circle cx={sx + 0.5} cy={sy + 0.5} r="0.6" fill={COLORS[c]} opacity="0.45" /><circle cx={sx + 0.5} cy={sy + 0.56} r="0.46" fill="#fff" opacity="0.55" /><circle cx={sx + 0.5} cy={sy + 0.5} r="0.46" fill={COLORS[c]} opacity="0.3" /></g>
          ))}
        </g>
      ))}
      {LUDO_TRACK_COORDS.map(([x, y], i) => {
        const startOf = i % 13 === 0 ? i / 13 : -1;
        return (
          <g key={i}>
            <rect x={x + 0.04} y={y + 0.04} width="0.92" height="0.92" rx="0.16" fill={startOf >= 0 ? COLORS[startOf] : 'var(--surface)'} stroke="var(--border)" strokeWidth="0.03" />
            {LUDO_SAFE_CELLS.includes(i) && <path d={star(x + 0.5, y + 0.5, 0.3)} fill={startOf >= 0 ? '#ffffffd9' : '#8E8A7C'} opacity={startOf >= 0 ? 1 : 0.7} />}
          </g>
        );
      })}
      {LUDO_HOME_COORDS.map((cells, c) => cells.slice(0, 5).map(([x, y], i) => <rect key={`${c}-${i}`} x={x + 0.04} y={y + 0.04} width="0.92" height="0.92" rx="0.16" fill={COLORS[c]} opacity="0.85" />))}
      <path d="M6 6L7.5 7.5L6 9Z" fill={COLORS[0]} />
      <path d="M6 6L7.5 7.5L9 6Z" fill={COLORS[1]} />
      <path d="M9 6L7.5 7.5L9 9Z" fill={COLORS[2]} />
      <path d="M6 9L7.5 7.5L9 9Z" fill={COLORS[3]} />
      <rect x="6" y="6" width="3" height="3" fill="none" stroke="#3F4A42" strokeOpacity="0.5" strokeWidth="0.04" />
      </g>
      <rect width="600" height="600" filter="url(#lb-paper)" opacity="0.28" />
      <rect width="600" height="600" fill="url(#lb-sheen)" />
    </svg>
  );
});

function Token({ color, token, p, offset, legal, onPick, animate }: { color: number; token: number; p: number; offset: [number, number]; legal: boolean; onPick: () => void; animate: boolean }) {
  const prev = useRef(p);
  const path = useMemo(() => {
    const from = prev.current;
    // walk cell by cell for ordinary moves; jump for releases and captures
    const steps = from >= 0 && p > from && p - from <= 6 ? Array.from({ length: p - from + 1 }, (_, i) => from + i) : [p];
    return steps.map((q) => ludoTokenCoord(color, token, q));
  }, [color, token, p]);
  useEffect(() => {
    prev.current = p;
  }, [p]);
  const left = path.map(([x]) => pct(x + 0.5));
  const top = path.map(([, y]) => pct(y + 0.5));
  return (
    <motion.div
      className="absolute z-10"
      style={{ width: pct(0.78), height: pct(0.78), marginLeft: pct(-0.39), marginTop: pct(-0.39), zIndex: legal ? 30 : 10 + token }}
      initial={false}
      animate={{ left: left.length > 1 ? left : left[0], top: top.length > 1 ? top : top[0] }}
      transition={animate ? { duration: Math.max(0.22, 0.14 * path.length), ease: 'linear' } : { duration: 0 }}
    >
      <div className="h-full w-full transition-transform duration-200" style={{ transform: `translate(${offset[0] * 100}%, ${offset[1] * 100}%)` }}>
        <button
          type="button"
          disabled={!legal}
          onClick={onPick}
          aria-label={`${['Red', 'Green', 'Yellow', 'Blue'][color]} token ${token + 1}${legal ? ' — move' : ''}`}
          className={cx('relative block h-full w-full rounded-full transition-transform', legal ? 'cursor-pointer hover:scale-110' : 'cursor-default')}
        >
          {legal && <span aria-hidden className="animate-ring absolute inset-[6%] top-[34%] rounded-full border-2 border-[#FBF8F2]" style={{ color: '#FBF8F2' }} />}
          <PawnIcon id={PIECES} color={color as 0 | 1 | 2 | 3} className="pointer-events-none absolute -top-[26%] left-[-25%] h-[150%] w-[150%]" />
        </button>
      </div>
    </motion.div>
  );
}

function Dice({ value, rollKey }: { value: number | null; rollKey: number }) {
  return (
    <div key={rollKey} className={cx('grid size-[76px] place-items-center', rollKey > 0 && 'animate-dice')} aria-label={value ? `Dice shows ${value}` : 'Dice'}>
      <DieFace id={PIECES} value={value ?? 0} size={76} />
    </div>
  );
}

export function LudoGame({ view, payload, seats, act }: GameProps<LudoView>) {
  const motionOk = useMotionOk();
  const [rollKey, setRollKey] = useState(0);
  const [shownDice, setShownDice] = useState<number | null>(view.dice);
  const [note, setNote] = useState<string | null>(null);
  const turnPlayer = view.players.find((p) => p.seat === view.turnSeat)!;
  const myTurn = view.yourSeat === view.turnSeat && view.phase !== 'finished';

  useGameEvents(payload, (events) => {
    for (const e of events) {
      if (e.type === 'rolled') {
        sfx.dice();
        setShownDice(e.dice as number);
        setRollKey((k) => k + 1);
      } else if (e.type === 'moved') sfx.move();
      else if (e.type === 'captured') {
        sfx.capture();
        setNote(`${seatName(seats, e.by as number)} captured ${seatName(seats, e.seat as number)}!`);
      } else if (e.type === 'home') sfx.home();
      else if (e.type === 'three_sixes') setNote(`Three sixes — ${seatName(seats, e.seat as number)} loses the turn`);
      else if (e.type === 'no_move') setNote(`${seatName(seats, e.seat as number)} rolled ${e.dice} — no move available`);
      else if (e.type === 'turn' && e.seat === view.yourSeat) sfx.turn();
    }
  });
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 2600);
    return () => clearTimeout(t);
  }, [note]);

  // If every legal token would make the same move there is nothing to choose — play it.
  const legalKey = view.legal.join(',');
  useEffect(() => {
    if (!myTurn || view.phase !== 'move' || view.legal.length === 0) return;
    const me = view.players.find((p) => p.seat === view.yourSeat)!;
    const positions = new Set(view.legal.map((t) => me.tokens[t]));
    if (positions.size !== 1) return;
    const t = setTimeout(() => void act({ type: 'move', token: view.legal[0] }), motionOk ? 650 : 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myTurn, view.phase, legalKey, view.version]);

  // Fan out tokens that share a cell so each stays visible.
  const offsets = useMemo(() => {
    const groups = new Map<string, Array<[number, number]>>();
    for (const pl of view.players)
      pl.tokens.forEach((p, t) => {
        if (p === -1) return;
        const [x, y] = ludoTokenCoord(pl.color, t, p);
        const key = `${x},${y}`;
        groups.set(key, [...(groups.get(key) ?? []), [pl.color, t]]);
      });
    const out = new Map<string, [number, number]>();
    for (const members of groups.values()) {
      const n = members.length;
      members.forEach(([c, t], i) => {
        const a = (i / n) * Math.PI * 2;
        out.set(`${c}:${t}`, n === 1 ? [0, 0] : [Math.cos(a) * 0.24, Math.sin(a) * 0.24]);
      });
    }
    return out;
  }, [view.players]);

  const status =
    view.phase === 'finished' ? `${seatName(seats, view.winner)} wins!`
    : myTurn ? (view.phase === 'roll' ? 'Your turn — roll the dice' : 'Choose a token to move')
    : `${seatName(seats, view.turnSeat)} is ${view.phase === 'roll' ? 'rolling' : 'moving'}…`;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
      <div className="mx-auto w-full" style={{ maxWidth: 'min(100%, calc(100dvh - 230px))', minWidth: 'min(100%, 280px)' }}>
        <div className="relative w-full overflow-hidden rounded-[28px] p-[5.5%] shadow-card">
          <PieceDefs id={PIECES} />
          <FeltSurface tone="ludo" className="absolute inset-0 h-full w-full" />
          <div className="relative aspect-square w-full">
          <div aria-hidden className="absolute -inset-[2.4%] rounded-[18px] shadow-[0_14px_28px_rgb(0_0_0/0.45),inset_0_1px_0_rgb(255_255_255/0.22)]" style={{ background: 'linear-gradient(135deg,#3C5246,#24372E 50%,#16221C)' }} />
          <div className="absolute inset-0 overflow-hidden rounded-[6px]"><Board /></div>
          {view.players.map((pl) =>
            pl.tokens.map((p, t) => (
              <Token
                key={`${pl.color}-${t}`} color={pl.color} token={t} p={p} animate={motionOk}
                offset={offsets.get(`${pl.color}:${t}`) ?? [0, 0]}
                legal={myTurn && view.phase === 'move' && pl.seat === view.yourSeat && view.legal.includes(t)}
                onPick={() => void act({ type: 'move', token: t })}
              />
            )),
          )}
          {note && <p role="status" className="absolute inset-x-0 top-[46%] z-40 mx-auto w-fit max-w-[85%] rounded-full bg-[#242824]/85 px-4 py-1.5 text-center text-xs font-semibold text-white">{note}</p>}
          </div>
        </div>
      </div>

      <aside className="flex flex-col gap-3">
        <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4">
          <button
            type="button" disabled={!myTurn || view.phase !== 'roll'} onClick={() => void act({ type: 'roll' })} aria-label="Roll the dice"
            className={cx('rounded-2xl transition-transform', myTurn && view.phase === 'roll' ? 'animate-ring cursor-pointer hover:scale-105 active:scale-95' : 'opacity-90')}
          >
            <Dice value={view.dice ?? shownDice} rollKey={rollKey} />
          </button>
          <div className="min-w-0">
            <p className="text-sm leading-snug font-bold" role="status">{status}</p>
            {myTurn && view.phase === 'roll' && <p className="mt-0.5 text-xs text-muted">Tap the dice</p>}
            {view.sixes > 0 && view.phase !== 'finished' && <p className="mt-0.5 text-xs text-amber">{view.sixes} six{view.sixes > 1 ? 'es' : ''} in a row</p>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
          {view.players.map((pl) => {
            const seat = seats.find((s) => s.seat === pl.seat);
            if (!seat) return null;
            return (
              <PlayerChip key={pl.seat} seat={seat} color={COLORS[pl.color]} you={pl.seat === view.yourSeat} active={pl.seat === view.turnSeat && view.phase !== 'finished'} deadline={view.deadline}
                detail={`${pl.home}/4 home · ${pl.tokens.filter((t) => t >= 0 && t < LUDO_HOME).length} on board`} />
            );
          })}
        </div>
      </aside>
    </div>
  );
}
