'use client';

import { AnimatePresence, motion } from 'motion/react';
import { Ban, Megaphone, RefreshCw, RotateCcw, RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CC_COLORS, type CcCard, type CcColor, type CcView } from '@playverse/game-engine';
import { FeltSurface } from '@/components/brand';
import { Button, Modal, cx } from '@/components/ui';
import { sfx } from '@/lib/sound';
import { type GameProps, PlayerChip, seatName, useGameEvents, useMotionOk } from './common';

export const CC_HEX: Record<CcColor | 'wild', string> = { coral: '#C2573F', azure: '#3B6E8F', lime: '#5E8C4A', amber: '#D9A036', wild: '#242824' };
const COLOR_LABEL: Record<CcColor, string> = { coral: 'Coral', azure: 'Azure', lime: 'Lime', amber: 'Amber' };

function cardLabel(c: CcCard): string {
  const kind = c.kind === 'num' ? String(c.value) : { skip: 'Skip', reverse: 'Reverse', draw2: 'Draw Two', wild: 'Wild', wild4: 'Wild Draw Four' }[c.kind];
  return c.color === 'wild' ? kind : `${COLOR_LABEL[c.color]} ${kind}`;
}

function Glyph({ card, size }: { card: CcCard; size: number }) {
  const s = { width: size, height: size };
  // 6 and 9 are underlined so they cannot be confused when a card is upside down
  if (card.kind === 'num') return <span className={card.value === 6 || card.value === 9 ? 'underline decoration-[0.07em] underline-offset-[0.1em]' : undefined}>{card.value}</span>;
  if (card.kind === 'skip') return <Ban style={s} strokeWidth={3} />;
  if (card.kind === 'reverse') return <RefreshCw style={s} strokeWidth={3} />;
  if (card.kind === 'draw2') return <>+2</>;
  if (card.kind === 'wild4') return <>+4</>;
  return null;
}

/** Original GameHub card face: tilted lens with the symbol, small indices in the corners. */
export function ClashCard({ card, width = 72, dim, chosen }: { card: CcCard; width?: number; dim?: boolean; chosen?: CcColor }) {
  const wild = card.color === 'wild';
  const face = CC_HEX[card.color];
  const ink = wild ? (chosen ? CC_HEX[chosen] : '#242824') : face;
  return (
    <div
      className={cx('relative shrink-0 rounded-[14%] bg-[#FBF8F2] p-[5%] shadow-[0_1px_1px_rgb(0_0_0/0.25),0_6px_12px_-3px_rgb(0_0_0/0.45)] select-none', dim && 'opacity-55 saturate-50')}
      style={{ width, height: width * 1.45, fontSize: width * 0.2 }}
    >
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[11%]" style={{ background: face }}>
        {wild && (
          <div className="absolute inset-0 grid grid-cols-2 grid-rows-2 opacity-90">
            {CC_COLORS.map((c) => <span key={c} style={{ background: CC_HEX[c] }} />)}
          </div>
        )}
        <div className="absolute grid place-items-center rounded-[50%] bg-[#FBF8F2] font-display font-bold" style={{ width: '74%', height: '62%', transform: 'rotate(-24deg)', color: ink, fontSize: width * (card.kind === 'num' ? 0.5 : 0.32) }}>
          <span style={{ transform: 'rotate(24deg)' }} className="grid place-items-center">
            {card.kind === 'wild' ? <span className="block rounded-full" style={{ width: width * 0.26, height: width * 0.26, background: chosen ? CC_HEX[chosen] : 'conic-gradient(#C2573F 0 25%, #3B6E8F 0 50%, #5E8C4A 0 75%, #D9A036 0)' }} /> : <Glyph card={card} size={width * 0.36} />}
          </span>
        </div>
        <span className="absolute top-[4%] left-[8%] font-display leading-none font-bold text-white drop-shadow-[0_1px_1px_rgb(0_0_0/0.4)]"><Glyph card={card} size={width * 0.16} />{card.kind === 'wild' && 'W'}</span>
        <span className="absolute right-[8%] bottom-[4%] rotate-180 font-display leading-none font-bold text-white drop-shadow-[0_1px_1px_rgb(0_0_0/0.4)]"><Glyph card={card} size={width * 0.16} />{card.kind === 'wild' && 'W'}</span>
      </div>
      <span aria-hidden className="paper-grain absolute inset-0 rounded-[14%] mix-blend-multiply" />
    </div>
  );
}

export function CardBack({ width = 72, className }: { width?: number; className?: string }) {
  return (
    <div className={cx('relative shrink-0 rounded-[14%] bg-[#FBF8F2] p-[5%] shadow-[0_1px_1px_rgb(0_0_0/0.25),0_6px_12px_-3px_rgb(0_0_0/0.45)]', className)} style={{ width, height: width * 1.45 }}>
      <div className="grid h-full w-full place-items-center rounded-[11%] bg-[#24372E]">
        <svg viewBox="0 0 32 32" style={{ width: width * 0.46 }} aria-hidden>
          <rect x="5" y="5" width="9.5" height="9.5" rx="3" fill="#F4F0E8" />
          <rect x="17.5" y="5" width="9.5" height="9.5" rx="4.75" fill="#D9A441" />
          <rect x="5" y="17.5" width="9.5" height="9.5" rx="3" fill="#F4F0E8" />
          <rect x="17.5" y="17.5" width="9.5" height="9.5" rx="3" fill="#F4F0E8" />
        </svg>
      </div>
      <span aria-hidden className="paper-grain absolute inset-0 rounded-[14%] mix-blend-multiply" />
    </div>
  );
}

export function ColorClashGame({ view, payload, seats, act }: GameProps<CcView>) {
  const motionOk = useMotionOk();
  const [picking, setPicking] = useState<CcCard | null>(null);
  const [callNext, setCallNext] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const myTurn = view.yourSeat === view.turnSeat && view.phase !== 'finished';
  const me = view.players.find((p) => p.seat === view.yourSeat);
  const opponents = view.players.filter((p) => p.seat !== view.yourSeat);
  const playable = new Set(view.playable);

  useGameEvents(payload, (events) => {
    for (const e of events) {
      const who = seatName(seats, e.seat as number);
      if (e.type === 'game_start') sfx.deal();
      else if (e.type === 'played') {
        const kind = (e.card as CcCard).kind;
        if (kind === 'num') sfx.card();
        else sfx.special();
      } else if (e.type === 'drew') sfx.card();
      else if (e.type === 'penalty_draw') setNote(`${who} draws ${e.count}`);
      else if (e.type === 'skipped') setNote(`${who} is skipped`);
      else if (e.type === 'reversed') setNote('Direction reversed');
      else if (e.type === 'last_card') setNote(`${who}: “Last card!”`);
      else if (e.type === 'caught') setNote(`${who} forgot to call — draws ${e.count}`);
      else if (e.type === 'turn' && e.seat === view.yourSeat) sfx.turn();
    }
  });
  useEffect(() => {
    if (!note && !error) return;
    const t = setTimeout(() => { setNote(null); setError(null); }, 2400);
    return () => clearTimeout(t);
  }, [note, error]);
  useEffect(() => {
    if (view.hand.length !== 2) setCallNext(false);
  }, [view.hand.length]);

  const send = async (action: Record<string, unknown>) => {
    const res = await act(action);
    if (!res.ok) setError(res.error ?? 'That move is not allowed');
  };
  const play = (card: CcCard, color?: CcColor) => {
    sfx.select();
    void send({ type: 'play', cardId: card.id, color, declare: view.hand.length === 2 && callNext });
    setPicking(null);
  };
  const onCard = (card: CcCard) => {
    if (!myTurn || !playable.has(card.id)) return;
    if (card.color === 'wild') setPicking(card);
    else play(card);
  };

  const needCall = view.settings.lastCardCall && me?.cardCount === 1 && !me.declared;
  const catchable = view.vulnerable !== null && view.vulnerable !== view.yourSeat;
  const status =
    view.phase === 'finished' ? `${seatName(seats, view.winner)} wins!`
    : !myTurn ? `${seatName(seats, view.turnSeat)} is playing…`
    : view.pendingDraw > 0 ? `Answer with a draw card or take ${view.pendingDraw}`
    : view.phase === 'drawn' ? 'Play the card you drew, or pass'
    : playable.size ? 'Your turn — play a card' : 'No playable card — draw one';
  const cardW = view.hand.length > 12 ? 58 : 72;
  const overlap = view.hand.length > 7 ? Math.max(-cardW * 0.62, -(view.hand.length - 7) * 5 - 8) : 6;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      {/* Opponents */}
      <div className={cx('grid gap-2', opponents.length === 1 ? 'mx-auto w-full max-w-xs grid-cols-1' : opponents.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
        {opponents.map((p) => {
          const seat = seats.find((s) => s.seat === p.seat);
          if (!seat) return null;
          return (
            <div key={p.seat} className="flex flex-col gap-2">
              <PlayerChip seat={seat} compact active={p.seat === view.turnSeat && view.phase !== 'finished'} deadline={view.deadline} detail={`${p.cardCount} card${p.cardCount === 1 ? '' : 's'}${p.declared ? ' · Last card!' : ''}`} />
              <div className="flex h-10 justify-center pl-4" aria-hidden>
                {Array.from({ length: Math.min(p.cardCount, 9) }, (_, i) => <CardBack key={i} width={26} className="-ml-4 !p-[3px] first:ml-0" />)}
              </div>
            </div>
          );
        })}
      </div>

      {/* Table */}
      <div className="relative flex min-h-[230px] items-center justify-center gap-6 overflow-hidden rounded-3xl px-4 py-7 shadow-card sm:gap-10">
        <FeltSurface tone="cards" className="absolute inset-0 h-full w-full" />
        <button type="button" onClick={() => void send({ type: 'draw' })} disabled={!myTurn || view.phase !== 'play'} aria-label={view.pendingDraw > 0 ? `Draw ${view.pendingDraw} cards` : 'Draw a card'}
          className={cx('relative rounded-[12px] transition-transform', myTurn && view.phase === 'play' ? 'cursor-pointer hover:-translate-y-1' : 'opacity-80', myTurn && view.phase === 'play' && playable.size === 0 && 'animate-ring text-primary')}>
          <CardBack width={78} className="absolute top-1 left-1 opacity-60" />
          <CardBack width={78} className="relative" />
          <span className="absolute -bottom-6 left-0 w-full text-center text-[11px] font-semibold text-white/75">{view.pendingDraw > 0 ? `Draw ${view.pendingDraw}` : `Deck · ${view.deckCount}`}</span>
        </button>

        <div className="relative grid place-items-center">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={view.top.id} initial={motionOk ? { y: -40, opacity: 0, rotate: -14, scale: 1.1 } : false} animate={{ y: 0, opacity: 1, rotate: (view.top.id % 9) - 4, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 26 }}>
              <ClashCard card={view.top} width={92} chosen={view.top.color === 'wild' ? view.color : undefined} />
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="flex flex-col items-center gap-2">
          <span className="grid size-12 place-items-center rounded-full border-4 border-[#FBF8F2] shadow-[0_4px_10px_rgb(0_0_0/0.4)] transition-colors duration-300" style={{ background: CC_HEX[view.color] }} aria-label={`Current colour: ${COLOR_LABEL[view.color]}`}>
            {view.dir === 1 ? <RotateCw className="size-5 text-white" aria-label="Clockwise" /> : <RotateCcw className="size-5 text-white" aria-label="Counter-clockwise" />}
          </span>
          <span className="text-[11px] font-semibold text-white/75">{COLOR_LABEL[view.color]}</span>
        </div>

        <AnimatePresence>
          {(note || error) && (
            <motion.p role="status" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={cx('absolute top-3 rounded-full px-4 py-1 text-xs font-semibold text-white', error ? 'bg-coral' : 'bg-[#242824]/85')}>
              {error ?? note}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* You */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-bold" role="status">{status}</p>
        <div className="flex flex-wrap items-center gap-2">
          {catchable && <Button size="sm" variant="accent" onClick={() => void send({ type: 'catch', target: view.vulnerable })}><Megaphone className="size-3.5" /> Catch {seatName(seats, view.vulnerable)}!</Button>}
          {needCall && <Button size="sm" variant="accent" onClick={() => void send({ type: 'declare' })}><Megaphone className="size-3.5" /> Last card!</Button>}
          {view.settings.lastCardCall && view.hand.length === 2 && myTurn && (
            <Button size="sm" variant={callNext ? 'primary' : 'secondary'} aria-pressed={callNext} onClick={() => setCallNext((v) => !v)}><Megaphone className="size-3.5" /> {callNext ? 'Calling “Last card!”' : 'Call “Last card!”'}</Button>
          )}
          {myTurn && view.phase === 'drawn' && <Button size="sm" variant="secondary" onClick={() => void send({ type: 'pass' })}>Pass</Button>}
        </div>
      </div>

      <div className="scrollbar-thin -mx-4 overflow-x-auto px-4 pt-5 pb-3">
        <ul className="mx-auto flex w-max min-w-full justify-center" aria-label="Your hand">
          <AnimatePresence initial={false}>
            {view.hand.map((card, i) => {
              const ok = myTurn && playable.has(card.id);
              return (
                <motion.li key={card.id} layout={motionOk} initial={motionOk ? { y: 50, opacity: 0 } : false} animate={{ y: ok ? -14 : 0, opacity: 1 }} exit={{ y: -60, opacity: 0, transition: { duration: 0.15 } }} whileHover={ok ? { y: -24 } : undefined} transition={{ type: 'spring', stiffness: 420, damping: 30 }} style={{ marginLeft: i === 0 ? 0 : overlap, zIndex: i }}>
                  <button type="button" disabled={!ok} onClick={() => onCard(card)} aria-label={`${cardLabel(card)}${ok ? ' — play' : ''}`} className={cx('block rounded-[12px]', ok ? 'cursor-pointer' : 'cursor-default')}>
                    <ClashCard card={card} width={cardW} dim={myTurn && !ok} />
                  </button>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      </div>

      <Modal open={!!picking} onClose={() => setPicking(null)} title="Choose a colour" width={360}>
        <div className="grid grid-cols-2 gap-3">
          {CC_COLORS.map((c) => (
            <button key={c} onClick={() => picking && play(picking, c)} className="h-20 rounded-2xl font-display text-sm font-bold text-white transition-transform hover:scale-[1.03] active:scale-95" style={{ background: CC_HEX[c] }}>
              {COLOR_LABEL[c]}
              <span className="block text-[11px] font-semibold opacity-80">{view.hand.filter((h) => h.color === c).length} in hand</span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
