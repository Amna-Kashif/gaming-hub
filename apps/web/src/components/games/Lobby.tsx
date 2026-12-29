'use client';

import { Bot, Check, Copy, Crown, Link2, Send, UserPlus, WifiOff, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { C2S, type Difficulty, GAME_CATALOG, type GameType, type RoomView } from '@playverse/shared';
import { Avatar, Badge, Button, Card, EmptyState, Modal, Segmented, Spinner, Toggle, cx, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { useRealtime } from '@/lib/realtime';

type SettingDef =
  | { key: string; label: string; description?: string; kind: 'toggle' }
  | { key: string; label: string; description?: string; kind: 'choice'; options: Array<{ value: string | number; label: string }> };

const TURN: SettingDef = { key: 'turnSeconds', label: 'Turn timer', kind: 'choice', options: [15, 30, 45, 60].map((v) => ({ value: v, label: `${v}s` })) };
export const SETTING_DEFS: Record<GameType, SettingDef[]> = {
  ludo: [
    { key: 'releaseOn', label: 'Leave the yard on', kind: 'choice', options: [{ value: 'six', label: 'A six' }, { value: 'one-or-six', label: 'One or six' }] },
    { key: 'captureGrantsExtraTurn', label: 'Extra roll after a capture', kind: 'toggle' },
    { key: 'threeSixesForfeit', label: 'Three sixes forfeit the turn', kind: 'toggle' },
    { key: 'blocks', label: 'Blocks', description: 'Two of your tokens on an open cell cannot be landed on.', kind: 'toggle' },
    TURN,
  ],
  'word-battle': [
    { key: 'rounds', label: 'Rounds', kind: 'choice', options: [4, 6, 8, 10].map((v) => ({ value: v, label: String(v) })) },
    { key: 'roundSeconds', label: 'Time per round', kind: 'choice', options: [15, 25, 40].map((v) => ({ value: v, label: `${v}s` })) },
    { key: 'difficulty', label: 'Word difficulty', kind: 'choice', options: [{ value: 'mixed', label: 'Mixed' }, { value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }] },
    { key: 'hints', label: 'Allow hints', description: 'Reveal a letter for 30 points, twice per round.', kind: 'toggle' },
  ],
  'color-clash': [
    { key: 'handSize', label: 'Starting hand', kind: 'choice', options: [5, 7, 10].map((v) => ({ value: v, label: `${v} cards` })) },
    { key: 'stacking', label: 'Stack draw cards', description: 'Answer a +2 with a +2 (or +4 with +4) to pass the penalty on.', kind: 'toggle' },
    { key: 'drawUntilPlayable', label: 'Draw until playable', kind: 'toggle' },
    { key: 'lastCardCall', label: '“Last card!” call', description: 'Forget to call it and an opponent can make you draw two.', kind: 'toggle' },
    TURN,
  ],
};

function InviteFriends({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { emit, socialTick } = useRealtime();
  const toast = useToast();
  const [friends, setFriends] = useState<Array<{ id: string; username: string; avatar: string; online: boolean }> | null>(null);
  const [sent, setSent] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!open) return;
    api<{ friends: any[] }>('/friends').then((d) => setFriends(d.friends)).catch(() => setFriends([]));
  }, [open, socialTick]);
  return (
    <Modal open={open} onClose={onClose} title="Invite friends">
      {!friends ? (
        <div className="grid place-items-center py-8"><Spinner /></div>
      ) : friends.length === 0 ? (
        <EmptyState icon={<UserPlus className="size-5" />} title="No friends to invite yet" body="Share the room code or link instead, or add friends from the Friends page." />
      ) : (
        <ul className="divide-y divide-line">
          {friends.map((f) => (
            <li key={f.id} className="flex items-center gap-3 py-2.5">
              <Avatar avatar={f.avatar} size={36} online={f.online} />
              <span className="flex-1 truncate text-sm font-semibold">{f.username}</span>
              {sent.has(f.id) ? (
                <Badge tone="teal"><Check className="size-3" /> Invited</Badge>
              ) : (
                <Button size="sm" disabled={!f.online} title={f.online ? undefined : 'Offline'} onClick={async () => {
                  const res = await emit(C2S.ROOM_INVITE, { userId: f.id });
                  if (res.ok) setSent((s) => new Set(s).add(f.id));
                  else toast(res.error, 'error');
                }}>
                  <Send className="size-3.5" /> Invite
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export function Lobby({ room }: { room: RoomView }) {
  const { emit } = useRealtime();
  const toast = useToast();
  const game = GAME_CATALOG.find((g) => g.id === room.gameType)!;
  const me = room.seats.find((s) => s.seat === room.yourSeat);
  const isHost = !!me?.isHost;
  const [inviting, setInviting] = useState(false);
  const [addingAI, setAddingAI] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const send = async (event: string, payload?: unknown) => {
    const res = await emit(event, payload);
    if (!res.ok) toast(res.error, 'error');
    return res.ok;
  };
  const copy = async (what: 'code' | 'link') => {
    const text = what === 'code' ? room.code : `${window.location.origin}/room/${room.code}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      toast(`Copy this ${what}: ${text}`, 'info');
    }
  };

  const others = room.seats.filter((s) => !s.isAI && !s.isHost);
  const enough = room.seats.length >= game.minPlayers;
  const allReady = others.every((s) => s.ready);
  const startHint = !enough ? `Need at least ${game.minPlayers} players` : !allReady ? 'Waiting for everyone to be ready' : null;
  const slots = Array.from({ length: room.maxPlayers }, (_, i) => room.seats[i] ?? null);

  return (
    <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
      <div className="min-w-0 space-y-6">
        <Card className="p-6">
          <p className="eyebrow">Room code</p>
          <div className="mt-2 flex flex-wrap items-center gap-4">
            <p className="text-3xl font-bold tracking-[0.22em] sm:text-5xl" aria-label={`Room code ${room.code.split('').join(' ')}`}>{room.code}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => copy('code')}>{copied === 'code' ? <Check className="size-3.5 text-teal" /> : <Copy className="size-3.5" />} {copied === 'code' ? 'Copied' : 'Copy code'}</Button>
              <Button size="sm" variant="secondary" onClick={() => copy('link')}>{copied === 'link' ? <Check className="size-3.5 text-teal" /> : <Link2 className="size-3.5" />} {copied === 'link' ? 'Copied' : 'Copy invite link'}</Button>
              <Button size="sm" onClick={() => setInviting(true)}><UserPlus className="size-3.5" /> Invite friends</Button>
            </div>
          </div>
          <p className="mt-3 text-sm text-muted">Share the code or link. Only people who have it can join this private room.</p>
        </Card>

        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold">Players · {room.seats.length}/{room.maxPlayers}</h2>
            {isHost && (
              <div className="flex items-center gap-2 text-xs font-semibold text-muted">
                Seats
                <Segmented size="sm" value={String(room.maxPlayers)} onChange={(v) => void send(C2S.ROOM_SETTINGS, { maxPlayers: Number(v) })} options={Array.from({ length: game.maxPlayers - game.minPlayers + 1 }, (_, i) => ({ value: String(game.minPlayers + i), label: String(game.minPlayers + i) }))} />
              </div>
            )}
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {slots.map((s, i) =>
              s ? (
                <li key={`seat-${s.seat}-${s.name}`} className={cx('flex items-center gap-3 rounded-card border bg-surface p-3', s.seat === room.yourSeat ? 'border-accent/60' : 'border-line')}>
                  <Avatar avatar={s.avatar} size={42} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
                      {s.name}
                      {s.isHost && <Crown className="size-3.5 shrink-0 text-amber" aria-label="Host" />}
                      {s.seat === room.yourSeat && <span className="text-xs font-normal text-muted">(you)</span>}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs">
                      {s.isAI ? (
                        <Badge tone="amber"><Bot className="size-3" /> {s.difficulty} AI</Badge>
                      ) : !s.connected ? (
                        <Badge tone="coral"><WifiOff className="size-3" /> Offline</Badge>
                      ) : s.isHost ? (
                        <Badge tone="primary">Host</Badge>
                      ) : s.ready ? (
                        <Badge tone="teal"><Check className="size-3" /> Ready</Badge>
                      ) : (
                        <Badge>Not ready</Badge>
                      )}
                    </p>
                  </div>
                  {isHost && !s.isHost && (
                    <button aria-label={`Remove ${s.name}`} onClick={() => void send(C2S.ROOM_KICK, { seat: s.seat })} className="grid size-8 place-items-center rounded-full text-muted hover:bg-coral/15 hover:text-coral">
                      <X className="size-4" />
                    </button>
                  )}
                </li>
              ) : (
                <li key={`empty-${i}`} className="flex items-center justify-between gap-3 rounded-card border border-dashed border-line p-3">
                  <span className="flex min-w-0 items-center gap-3 text-sm text-muted">
                    <span className="grid size-[42px] shrink-0 place-items-center rounded-full border border-dashed border-line text-lg">+</span>
                    <span className="truncate">Waiting for a player…</span>
                  </span>
                  {isHost && <Button size="sm" variant="secondary" className="shrink-0" onClick={() => setAddingAI(true)}><Bot className="size-3.5" /> Add AI</Button>}
                </li>
              ),
            )}
          </ul>
        </section>
      </div>

      <div className="min-w-0 space-y-6">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-xl">House rules</h2>
            {!isHost && <span className="text-xs text-muted">Set by the host</span>}
          </div>
          <div className="mt-2 divide-y divide-line">
            {SETTING_DEFS[room.gameType].map((def) => {
              const value = room.settings[def.key];
              if (def.kind === 'toggle')
                return isHost ? (
                  <Toggle key={def.key} label={def.label} description={def.description} checked={!!value} onChange={(v) => void send(C2S.ROOM_SETTINGS, { settings: { [def.key]: v } })} />
                ) : (
                  <div key={def.key} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                    <span className="font-semibold">{def.label}</span>
                    <span className="text-muted">{value ? 'On' : 'Off'}</span>
                  </div>
                );
              return (
                <div key={def.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 text-sm">
                  <span className="font-semibold">{def.label}</span>
                  {isHost ? (
                    <Segmented size="sm" value={String(value)} onChange={(v) => void send(C2S.ROOM_SETTINGS, { settings: { [def.key]: typeof def.options[0]!.value === 'number' ? Number(v) : v } })} options={def.options.map((o) => ({ value: String(o.value), label: o.label }))} />
                  ) : (
                    <span className="text-muted">{def.options.find((o) => o.value === value)?.label ?? String(value)}</span>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="space-y-3">
          {isHost ? (
            <>
              <Button size="lg" variant="accent" className="w-full" disabled={!!startHint} onClick={() => void send(C2S.ROOM_START)}>Start game</Button>
              {startHint && <p className="text-center text-xs text-muted">{startHint}</p>}
            </>
          ) : (
            <>
              <Button size="lg" className="w-full" variant={me?.ready ? 'secondary' : 'primary'} onClick={() => void send(C2S.ROOM_READY, { ready: !me?.ready })}>
                {me?.ready ? 'Not ready' : "I'm ready"}
              </Button>
              <p className="text-center text-xs text-muted">{me?.ready ? 'Waiting for the host to start…' : 'Tell the host you are ready to play.'}</p>
            </>
          )}
          <Button variant="ghost" className="w-full" onClick={() => void send(C2S.ROOM_LEAVE)}>Leave room</Button>
        </Card>
      </div>

      <InviteFriends open={inviting} onClose={() => setInviting(false)} />
      <Modal open={addingAI} onClose={() => setAddingAI(false)} title="Add an AI opponent" width={380}>
        <div className="grid gap-2">
          {([['easy', 'Easy', 'Plays legal moves without much of a plan.'], ['medium', 'Medium', 'Takes good opportunities and avoids obvious risks.'], ['hard', 'Hard', 'Weighs risk and reward and plans ahead.']] as Array<[Difficulty, string, string]>).map(([d, label, body]) => (
            <button key={d} onClick={async () => { if (await send(C2S.ROOM_ADD_AI, { difficulty: d })) setAddingAI(false); }} className="rounded-xl border border-line p-3 text-left hover:border-primary">
              <span className="block text-sm font-bold">{label}</span>
              <span className="block text-xs text-muted">{body}</span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
