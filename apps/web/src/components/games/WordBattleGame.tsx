'use client';

import { AnimatePresence, motion } from 'motion/react';
import { Check, Lightbulb, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { WbView } from '@playverse/game-engine';
import { FeltSurface } from '@/components/brand';
import { Avatar, Badge, Button, cx } from '@/components/ui';
import { useCountdown } from '@/lib/realtime';
import { sfx } from '@/lib/sound';
import { type GameProps, seatName, useGameEvents, useMotionOk } from './common';

const TYPE_INFO: Record<WbView['challenge']['type'], { title: string; prompt: string }> = {
  guess: { title: 'Guess the Word', prompt: 'More clues appear as the clock runs down.' },
  scramble: { title: 'Word Scramble', prompt: 'Rearrange the tiles to find the word.' },
  missing: { title: 'Missing Letters', prompt: 'Fill in the blanks.' },
  clue: { title: 'Word Clue', prompt: 'Which word fits this definition?' },
};
const DIFF_TONE = { easy: 'teal', medium: 'amber', hard: 'coral' } as const;

export function WordBattleGame({ view, payload, seats, act }: GameProps<WbView>) {
  const motionOk = useMotionOk();
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState<'wrong' | 'right' | null>(null);
  const [shake, setShake] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const left = useCountdown(view.phase === 'round' ? view.roundEnd : null);
  const total = (view.roundEnd - view.roundStart) / 1000;
  const ch = view.challenge;
  const you = view.you;
  const canAnswer = view.phase === 'round' && !!you && !you.answered && you.attemptsLeft > 0;

  useGameEvents(payload, (events) => {
    for (const e of events) {
      if (e.type === 'answer' && e.seat === view.yourSeat) {
        if (e.correct) {
          sfx.correct();
          setFeedback('right');
        } else {
          sfx.wrong();
          setFeedback('wrong');
          setShake((n) => n + 1);
        }
      } else if (e.type === 'answer' && e.correct) sfx.select();
      else if (e.type === 'round_start') {
        setText('');
        setFeedback(null);
        sfx.turn();
      } else if (e.type === 'clue') sfx.select();
      else if (e.type === 'round_end' && !view.you?.answered) sfx.timeup();
    }
  });

  // Tick during the last five seconds.
  const lastTick = useRef(0);
  useEffect(() => {
    if (left === null || !canAnswer) return;
    const s = Math.ceil(left);
    if (s <= 5 && s > 0 && s !== lastTick.current) {
      lastTick.current = s;
      sfx.tick();
    }
  }, [left, canAnswer]);
  useEffect(() => {
    if (canAnswer) input.current?.focus();
  }, [canAnswer, view.round]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const guess = text.trim();
    if (!guess || !canAnswer) return;
    setFeedback(null);
    const res = await act({ type: 'answer', text: guess });
    if (res.ok) setText('');
  };

  const ranked = view.players.slice().sort((a, b) => b.score - a.score);
  const pctLeft = left === null ? 0 : Math.max(0, Math.min(100, (left / total) * 100));

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
      <div className="space-y-4">
        {/* Round header */}
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5" aria-label={`Round ${view.round} of ${view.totalRounds}`}>
              {Array.from({ length: view.totalRounds }, (_, i) => (
                <span key={i} className={cx('h-1.5 rounded-full transition-all', i + 1 < view.round ? 'w-4 bg-accent/50' : i + 1 === view.round ? 'w-7 bg-accent' : 'w-4 bg-line')} />
              ))}
              <span className="ml-2 text-xs font-semibold text-muted">Round {view.round}/{view.totalRounds}</span>
            </div>
            <span className={cx('font-display text-lg font-bold tabular-nums', left !== null && left <= 5 && 'text-coral')} role="timer" aria-live="off">
              {view.phase === 'round' && left !== null ? `${Math.ceil(left)}s` : view.phase === 'reveal' ? 'Time!' : ''}
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-raised">
            <div className={cx('h-full rounded-full transition-[width] duration-200 ease-linear', pctLeft < 25 ? 'bg-coral' : 'bg-accent')} style={{ width: `${view.phase === 'round' ? pctLeft : 0}%` }} />
          </div>
        </div>

        {/* Challenge */}
        <motion.div key={view.round} initial={motionOk ? { opacity: 0, y: 14 } : false} animate={{ opacity: 1, y: 0 }} className="rounded-3xl border border-line bg-surface p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-2xl">{TYPE_INFO[ch.type].title}</h2>
            <Badge>{ch.category}</Badge>
            <Badge tone={DIFF_TONE[ch.difficulty]}>{ch.difficulty}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted">{TYPE_INFO[ch.type].prompt}</p>

          {ch.type === 'guess' && (
            <ol className="mt-5 space-y-2">
              {ch.clues.map((c, i) => (
                <motion.li key={c} initial={motionOk ? { opacity: 0, x: -10 } : false} animate={{ opacity: 1, x: 0 }} className="flex gap-3 rounded-xl bg-raised px-4 py-2.5 text-[15px]">
                  <span className="font-display text-xs font-bold text-primary">{i + 1}</span> {c}
                </motion.li>
              ))}
              {view.phase === 'round' && ch.clues.length < 3 && <li className="px-4 text-xs text-muted">Next clue coming up…</li>}
            </ol>
          )}
          {(ch.type === 'clue' || (view.phase !== 'round' && ch.definition)) && ch.type !== 'guess' && (
            <p className="mt-5 rounded-xl bg-raised px-4 py-3 text-[15px] leading-relaxed">{ch.definition}</p>
          )}
          {/* Tiles and slots sit on a felt table, like a real word game */}
          <div className="relative mt-5 overflow-hidden rounded-2xl px-3 py-6 shadow-[inset_0_2px_10px_rgb(0_0_0/0.35)] sm:px-6">
            <FeltSurface tone="word" className="absolute inset-0 h-full w-full" />
            {ch.type === 'scramble' && ch.scrambled && (
              <div className="relative mb-6 flex flex-wrap justify-center gap-2" aria-label={`Scrambled letters: ${ch.scrambled.split('').join(' ')}`}>
                {ch.scrambled.split('').map((l, i) => (
                  <motion.span key={`${view.round}-${i}`} initial={motionOk ? { rotate: (i % 2 ? 1 : -1) * 18, y: -12, opacity: 0 } : false} animate={{ rotate: (i % 3) - 1, y: 0, opacity: 1 }} transition={{ delay: i * 0.04 }} className="relative grid place-items-center overflow-hidden font-display font-bold uppercase text-[#2A2620] shadow-[inset_0_1px_0_rgb(255_255_255/0.7),0_3px_0_#BFA46A,0_8px_10px_-2px_rgb(0_0_0/0.45)] size-11 rounded-[10px] text-xl sm:size-12 sm:text-2xl" style={{ background: 'linear-gradient(135deg,#F3E4BE,#E0C98F)' }}>
                    <span aria-hidden className="wood-grain absolute inset-0" />
                    <span className="relative">{l}</span>
                  </motion.span>
                ))}
              </div>
            )}
            <div className="relative mx-auto grid justify-center gap-1.5 sm:gap-2" style={{ gridTemplateColumns: `repeat(${ch.length}, minmax(0, 2.5rem))` }} aria-label={`Word with ${ch.length} letters`}>
              {ch.pattern.map((l, i) => (
                <span key={i} className={cx(l ? `relative grid place-items-center overflow-hidden font-display font-bold uppercase text-[#2A2620] shadow-[inset_0_1px_0_rgb(255_255_255/0.7),0_3px_0_#BFA46A,0_8px_10px_-2px_rgb(0_0_0/0.45)] rounded-[8px]` : 'rounded-[8px] bg-black/25 shadow-[inset_0_2px_4px_rgb(0_0_0/0.45)]', 'aspect-[5/6] w-full', l ? (ch.length > 9 ? 'text-sm sm:text-base' : 'text-lg') : '', l && view.phase !== 'round' && '!text-teal')} style={l ? { background: 'linear-gradient(135deg,#F3E4BE,#E0C98F)' } : undefined}>
                  {l ? (<><span aria-hidden className="wood-grain absolute inset-0" /><span className="relative">{l}</span></>) : null}
                </span>
              ))}
            </div>
          </div>

          {/* Answer area */}
          <div className="mt-6 min-h-[92px]">
            {view.phase === 'round' && you?.answered ? (
              <p className="flex items-center justify-center gap-2 rounded-2xl bg-teal/12 py-4 text-center font-bold text-teal" role="status">
                <Check className="size-5" /> Correct! +{you.gained} points — waiting for the others…
              </p>
            ) : view.phase === 'round' ? (
              <form onSubmit={submit} key={shake} className={cx(shake > 0 && feedback === 'wrong' && 'animate-shake')}>
                <div className="flex gap-2">
                  <input
                    ref={input} value={text} onChange={(e) => setText(e.target.value.slice(0, 32))} disabled={!canAnswer}
                    placeholder={canAnswer ? 'Type your answer' : 'No attempts left'} aria-label="Your answer" autoComplete="off" autoCapitalize="off" spellCheck={false}
                    className={cx('h-12 min-w-0 flex-1 rounded-full border-2 bg-bg px-5 text-base font-semibold outline-none focus:border-primary', feedback === 'wrong' ? 'border-coral' : 'border-line')}
                  />
                  <Button type="submit" size="lg" disabled={!canAnswer || !text.trim()}>Submit</Button>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3 px-1 text-xs text-muted">
                  <span role="status" className={cx(feedback === 'wrong' && 'font-semibold text-coral')}>
                    {feedback === 'wrong' ? <span className="inline-flex items-center gap-1"><X className="size-3.5" /> Not quite — try again</span> : `${you?.attemptsLeft ?? 0} attempts left`}
                  </span>
                  {view.settings.hints && you && (
                    <button type="button" disabled={you.hintsLeft === 0 || !canAnswer} onClick={() => void act({ type: 'hint' })} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 font-semibold text-ink hover:border-amber disabled:opacity-40">
                      <Lightbulb className="size-3.5 text-amber" /> Reveal a letter (−30) · {you.hintsLeft} left
                    </button>
                  )}
                </div>
              </form>
            ) : (
              view.reveal && (
                <AnimatePresence>
                  <motion.div initial={motionOk ? { opacity: 0, scale: 0.96 } : false} animate={{ opacity: 1, scale: 1 }} className="rounded-2xl bg-raised p-4 text-center" role="status">
                    <p className="text-xs font-semibold text-muted">The word was</p>
                    <p className="font-display text-2xl font-bold tracking-wide text-primary uppercase">{view.reveal.answer}</p>
                    <p className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
                      {view.reveal.results.map((r) => (
                        <span key={r.seat} className={r.correct ? 'font-semibold text-teal' : 'text-muted'}>
                          {seatName(seats, r.seat)} {r.correct ? `+${r.gained} (${((r.timeMs ?? 0) / 1000).toFixed(1)}s)` : '—'}
                        </span>
                      ))}
                    </p>
                    {view.phase === 'reveal' && <p className="mt-2 text-[11px] text-muted">{view.round < view.totalRounds ? 'Next round starting…' : 'Final scores coming up…'}</p>}
                  </motion.div>
                </AnimatePresence>
              )
            )}
          </div>
        </motion.div>
      </div>

      {/* Scoreboard */}
      <aside className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-sm font-bold">Scoreboard</h2>
        <ol className="mt-3 space-y-2">
          {ranked.map((p, i) => {
            const seat = seats.find((s) => s.seat === p.seat);
            if (!seat) return null;
            return (
              <motion.li layout={motionOk} key={p.seat} className={cx('flex items-center gap-2.5 rounded-xl border px-2.5 py-2', p.seat === view.yourSeat ? 'border-accent/50 bg-accent/8' : 'border-line')}>
                <span className="w-4 text-center font-display text-xs font-bold text-muted">{i + 1}</span>
                <Avatar avatar={seat.avatar} size={30} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] leading-tight font-semibold">{seat.name}</p>
                  <p className="text-[11px] leading-tight text-muted">
                    {view.phase === 'round' ? (p.answered ? <span className="font-semibold text-teal">Answered ✓</span> : 'Thinking…') : `${p.correct} correct`}
                    {p.streak >= 2 && <span className="ml-1 font-semibold text-accent">· {p.streak} in a row</span>}
                  </p>
                </div>
                <span className="font-display text-sm font-bold tabular-nums">{p.score}</span>
              </motion.li>
            );
          })}
        </ol>
      </aside>
    </div>
  );
}
