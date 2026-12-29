'use client';

import { motion } from 'motion/react';
import { Crown, RotateCcw, Sparkles, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { C2S, DAILY_CHALLENGE_POOL, type GameFinishedPayload, type RoomView } from '@playverse/shared';
import { ordinal } from '@/components/shared';
import { Avatar, Button, Spinner, cx, useToast } from '@/components/ui';
import { useRealtime } from '@/lib/realtime';
import { sfx } from '@/lib/sound';
import { Confetti } from './common';

export function GameResults({ room, finished, fallback }: { room: RoomView; finished: GameFinishedPayload | null; fallback: { winner: number | null } }) {
  const { emit } = useRealtime();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const played = useRef(false);
  const winner = finished?.winnerSeat ?? fallback.winner;
  const won = winner !== null && winner === room.yourSeat;
  const reward = finished && room.yourSeat !== null ? finished.rewards[room.yourSeat] : undefined;
  const order = finished?.ranking ?? room.seats.map((s) => s.seat).sort((a, b) => (a === winner ? -1 : b === winner ? 1 : a - b));
  const humans = room.seats.filter((s) => !s.isAI && s.connected);
  const voted = room.yourSeat !== null && room.rematchVotes.includes(room.yourSeat);

  useEffect(() => {
    if (played.current) return;
    played.current = true;
    if (won) sfx.win();
    else sfx.lose();
  }, [won]);

  const send = async (event: string) => {
    setBusy(true);
    const res = await emit(event);
    if (!res.ok) toast(res.error, 'error');
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-[45] grid place-items-end bg-[#141c17]/60 sm:place-items-center sm:p-4" role="dialog" aria-modal aria-label="Match results">
      <Confetti run={won} />
      <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.22, ease: 'easeOut' }} className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-sheet border border-line bg-surface p-6 shadow-card sm:rounded-sheet">
        <div className="text-center">
          <span className={cx('mx-auto grid size-14 place-items-center rounded-2xl', won ? 'bg-accent/15 text-accent' : 'bg-raised text-muted')}>
            <Crown className="size-7" />
          </span>
          <h2 className="mt-3 text-4xl">{won ? 'You win!' : winner === null ? 'Match over' : `${room.seats.find((s) => s.seat === winner)?.name ?? 'Opponent'} wins`}</h2>
          <p className="mt-1 text-sm text-muted">{won ? 'Brilliantly played.' : 'Good game — ready for another?'}</p>
        </div>

        <ol className="mt-5 space-y-2">
          {order.map((seatNo, i) => {
            const seat = room.seats.find((s) => s.seat === seatNo);
            if (!seat) return null;
            return (
              <li key={seatNo} className={cx('flex items-center gap-3 rounded-xl border px-3 py-2', seatNo === room.yourSeat ? 'border-accent/50 bg-accent/8' : 'border-line')}>
                <span className={cx('w-8 font-display font-semibold', i === 0 ? 'text-accent' : 'text-muted')}>{ordinal(i + 1)}</span>
                <Avatar avatar={seat.avatar} size={32} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{seat.name}{seatNo === room.yourSeat && <span className="ml-1 text-xs font-normal text-muted">you</span>}</span>
                {finished && <span className="font-display text-sm font-bold tabular-nums">{finished.scores[seatNo] ?? 0}</span>}
                {room.rematchVotes.includes(seatNo) && <RotateCcw className="size-3.5 text-teal" aria-label="Wants a rematch" />}
              </li>
            );
          })}
        </ol>

        <div className="mt-4 min-h-[52px] rounded-xl bg-raised px-4 py-3 text-sm">
          {!finished ? (
            <p className="flex items-center gap-2 text-muted"><Spinner className="size-4" /> Saving the result…</p>
          ) : reward ? (
            <>
              <p className="font-semibold">+{reward.xp} XP{reward.points > 0 ? ` · +${reward.points} leaderboard points` : ''}</p>
              {reward.ratingDelta ? (
                <p className={cx('mt-1 flex items-center gap-1.5 text-xs font-semibold', reward.ratingDelta > 0 ? 'text-teal' : 'text-muted')}>
                  {reward.ratingDelta > 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />} Skill rating {reward.ratingDelta > 0 ? '+' : ''}{reward.ratingDelta}
                </p>
              ) : null}
              {(reward.challengesCompleted ?? []).map((id) => (
                <p key={id} className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-accent"><Target className="size-3.5" /> Daily challenge complete: {DAILY_CHALLENGE_POOL.find((c) => c.id === id)?.title ?? id}</p>
              ))}
              {reward.newAchievements.length > 0 && (
                <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-accent"><Sparkles className="size-3.5" /> {reward.newAchievements.length} new achievement{reward.newAchievements.length > 1 ? 's' : ''} unlocked — see your profile</p>
              )}
            </>
          ) : (
            <p className="text-muted">Result recorded.</p>
          )}
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2">
          <Button variant="ghost" disabled={busy} onClick={() => void send(C2S.ROOM_LEAVE)}>Leave</Button>
          <Button variant="secondary" disabled={busy} onClick={() => void send(C2S.ROOM_LOBBY)}>Lobby</Button>
          <Button disabled={busy || voted} onClick={() => void send(C2S.REMATCH)}>
            <RotateCcw className="size-4" /> {voted ? `Waiting ${room.rematchVotes.length}/${humans.length}` : 'Rematch'}
          </Button>
        </div>
      </motion.div>
    </div>
  );
}
