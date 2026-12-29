'use client';

import { Ban, Flag, Frown, Hand, Heart, Laugh, Lightbulb, MessageCircle, Send, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { C2S, QUICK_CHAT, REACTIONS, REPORT_REASONS, type ReactionId, type RoomView } from '@playverse/shared';
import { api } from '@/lib/api';
import { useRealtime } from '@/lib/realtime';
import { Avatar, Button, ConfirmDialog, ErrorNote, IconButton, Modal, cx, useToast } from './ui';

export const REACTION_ICON: Record<ReactionId, typeof Heart> = { clap: Hand, laugh: Laugh, wow: Sparkles, think: Lightbulb, sad: Frown, heart: Heart };
export const REACTION_LABEL: Record<ReactionId, string> = { clap: 'Applaud', laugh: 'Laugh', wow: 'Wow', think: 'Thinking', sad: 'Ouch', heart: 'Love it' };
const REASON_LABEL: Record<(typeof REPORT_REASONS)[number], string> = {
  'abusive-chat': 'Abusive or offensive chat', cheating: 'Cheating or exploiting', harassment: 'Harassment', 'inappropriate-name': 'Inappropriate name', other: 'Something else',
};

/** The reaction a seat is showing right now, if any (drawn on player chips). */
export function SeatReaction({ seat }: { seat: number }) {
  const { reactions } = useRealtime();
  const mine = reactions.filter((r) => r.seat === seat).slice(-1)[0];
  if (!mine) return null;
  const Icon = REACTION_ICON[mine.emote];
  return (
    <span key={mine.id} className="animate-pop pointer-events-none absolute -top-3 right-2 z-20 grid size-8 place-items-center rounded-full border border-line bg-surface text-accent shadow-card" role="status" aria-label={REACTION_LABEL[mine.emote]}>
      <Icon className="size-4" />
    </span>
  );
}

export function ReportDialog({ target, onClose }: { target: { id: string; username: string } | null; onClose: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState<(typeof REPORT_REASONS)[number]>('abusive-chat');
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (target) {
      setReason('abusive-chat');
      setDetails('');
      setError(null);
    }
  }, [target]);
  return (
    <Modal open={!!target} onClose={onClose} title={`Report ${target?.username ?? ''}`}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api('/reports', { body: { userId: target!.id, reason, details: details.trim() || undefined } });
            toast('Report sent. Thank you — our moderators will review it.', 'success');
            onClose();
          } catch (err: any) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset className="space-y-1.5">
          <legend className="mb-2 text-[13px] font-semibold">What happened?</legend>
          {REPORT_REASONS.map((r) => (
            <label key={r} className={cx('flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm', reason === r ? 'border-primary bg-primary/8' : 'border-line')}>
              <input type="radio" name="reason" className="accent-[var(--primary)]" checked={reason === r} onChange={() => setReason(r)} />
              {REASON_LABEL[r]}
            </label>
          ))}
        </fieldset>
        <div>
          <label htmlFor="report-details" className="mb-1.5 block text-[13px] font-semibold">Details <span className="font-normal text-muted">(optional)</span></label>
          <textarea id="report-details" value={details} onChange={(e) => setDetails(e.target.value.slice(0, 500))} rows={3} className="w-full rounded-xl border border-line bg-bg px-3.5 py-2.5 text-sm outline-none focus:border-primary" />
          <p className="mt-1 text-xs text-muted">If you share a room, their recent chat messages are attached automatically.</p>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Send report</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Block + report buttons with their dialogs, for any list that shows other players. */
export function PlayerActions({ player, onChanged, compact }: { player: { id: string; username: string }; onChanged?: () => void; compact?: boolean }) {
  const toast = useToast();
  const [blocking, setBlocking] = useState(false);
  const [reporting, setReporting] = useState(false);
  return (
    <>
      <IconButton label={`Report ${player.username}`} onClick={() => setReporting(true)} className={compact ? 'size-8' : undefined}><Flag className="size-4" /></IconButton>
      <IconButton label={`Block ${player.username}`} onClick={() => setBlocking(true)} className={cx('hover:!text-coral', compact && 'size-8')}><Ban className="size-4" /></IconButton>
      <ReportDialog target={reporting ? player : null} onClose={() => setReporting(false)} />
      <ConfirmDialog
        open={blocking} onClose={() => setBlocking(false)} title={`Block ${player.username}?`} confirmLabel="Block"
        body="They will not be able to message you, send you friend requests or invitations, or join your rooms. Any friendship is removed. You can unblock them in Settings."
        onConfirm={async () => {
          setBlocking(false);
          try {
            await api('/blocks', { body: { userId: player.id } });
            toast(`${player.username} is blocked`, 'success');
            onChanged?.();
          } catch (e: any) {
            toast(e.message, 'error');
          }
        }}
      />
    </>
  );
}

/** Room chat: messages, quick lines, reactions and player moderation. Docked on desktop, a sheet on phones. */
export function ChatPanel({ room }: { room: RoomView }) {
  const { chat, emit } = useRealtime();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [seen, setSeen] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const others = room.seats.filter((s) => !s.isAI && s.userId && s.seat !== room.yourSeat);
  const unread = open ? 0 : Math.max(0, chat.length - seen);

  useEffect(() => {
    if (open) {
      setSeen(chat.length);
      list.current?.scrollTo({ top: list.current.scrollHeight });
    }
  }, [open, chat.length]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const send = async (event: string, payload: unknown) => {
    const res = await emit(event, payload);
    if (!res.ok) toast(res.code === 'CHAT_DISABLED' ? 'Chat is turned off in your privacy settings.' : res.error, 'error');
    return res.ok;
  };

  return (
    <>
      <button
        type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="room-chat"
        className="fixed right-4 bottom-4 z-40 inline-flex h-12 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold shadow-card hover:bg-raised md:right-6 md:bottom-6"
      >
        <MessageCircle className="size-5 text-primary" /> Chat
        {unread > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-accent-strong px-1.5 text-[11px] font-bold text-white" aria-label={`${unread} unread messages`}>{unread}</span>}
      </button>

      {open && (
        <section id="room-chat" aria-label="Room chat" className="fixed inset-x-0 bottom-0 z-50 flex max-h-[78dvh] flex-col rounded-t-sheet border border-line bg-surface shadow-card md:inset-x-auto md:right-6 md:bottom-6 md:h-[540px] md:w-[360px] md:rounded-sheet">
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-lg">Table talk</h2>
            <IconButton label="Close chat" onClick={() => setOpen(false)}><X className="size-4" /></IconButton>
          </header>

          {others.length > 0 && (
            <ul className="flex gap-2 overflow-x-auto border-b border-line px-3 py-2" aria-label="Players">
              {others.map((s) => (
                <li key={s.seat} className="flex shrink-0 items-center gap-1 rounded-lg border border-line py-0.5 pr-0.5 pl-2 text-xs font-semibold">
                  <Avatar avatar={s.avatar} size={20} /> <span className="max-w-24 truncate">{s.name}</span>
                  <PlayerActions compact player={{ id: s.userId!, username: s.name }} />
                </li>
              ))}
            </ul>
          )}

          <div ref={list} className="scrollbar-thin min-h-40 flex-1 space-y-2 overflow-y-auto px-4 py-3" aria-live="polite">
            {chat.length === 0 && <p className="pt-6 text-center text-sm text-muted">No messages yet. Say hello, or tap a quick line below.</p>}
            {chat.map((m) =>
              m.kind === 'system' ? (
                <p key={m.id} className="text-center text-xs text-muted">{m.text}</p>
              ) : (
                <div key={m.id} className={cx('flex flex-col', m.seat === room.yourSeat ? 'items-end' : 'items-start')}>
                  {m.seat !== room.yourSeat && <span className="mb-0.5 px-1 text-[11px] font-semibold text-muted">{m.name}</span>}
                  <span className={cx('max-w-[85%] rounded-2xl px-3 py-1.5 text-sm break-words', m.seat === room.yourSeat ? 'rounded-br-md bg-primary text-on-primary' : 'rounded-bl-md bg-raised')}>{m.text}</span>
                </div>
              ),
            )}
          </div>

          <div className="border-t border-line px-3 pt-2 pb-3">
            <div className="flex items-center gap-1" role="group" aria-label="Reactions">
              {REACTIONS.map((r) => {
                const Icon = REACTION_ICON[r];
                return <IconButton key={r} label={REACTION_LABEL[r]} onClick={() => void send(C2S.REACTION, { emote: r })}><Icon className="size-[18px]" /></IconButton>;
              })}
            </div>
            <div className="scrollbar-thin mt-1 flex gap-1.5 overflow-x-auto pb-2" role="group" aria-label="Quick messages">
              {QUICK_CHAT.map((q, i) => (
                <button key={q} type="button" onClick={() => void send(C2S.CHAT_QUICK, { id: i })} className="shrink-0 rounded-lg border border-line px-2.5 py-1 text-xs font-semibold hover:border-primary/50 hover:bg-raised">
                  {q}
                </button>
              ))}
            </div>
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const value = text.trim();
                if (!value) return;
                if (await send(C2S.CHAT_SEND, { text: value })) setText('');
              }}
            >
              <input value={text} onChange={(e) => setText(e.target.value.slice(0, 200))} placeholder="Write a message" aria-label="Message" autoComplete="off" className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-sm outline-none focus:border-primary" />
              <Button type="submit" disabled={!text.trim()} aria-label="Send message"><Send className="size-4" /></Button>
            </form>
          </div>
        </section>
      )}
    </>
  );
}
