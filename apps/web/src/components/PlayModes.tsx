'use client';

import { Bot, Globe2, KeyRound, Loader2, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { type Ack, C2S, type Difficulty, type GameCatalogEntry } from '@playverse/shared';
import { roomCodeSchema } from '@playverse/validation';
import { useRealtime } from '@/lib/realtime';
import { Button, Segmented, Toggle, cx, useToast } from './ui';

/** Shared handling for room acks: navigate on success, explain failures. */
export function useRoomNavigation() {
  const router = useRouter();
  const toast = useToast();
  return (res: Ack<{ code: string }>) => {
    if (res.ok && res.data?.code) return router.push(`/room/${res.data.code}`);
    if (!res.ok && res.code === 'IN_GAME') {
      const code = (res as { data?: { code?: string } }).data?.code;
      return toast('You are already in a match.', 'info', code ? { label: 'Return', onClick: () => router.push(`/room/${code}`) } : undefined);
    }
    if (!res.ok) toast(res.error, 'error');
  };
}

export function JoinByCode({ className }: { className?: string }) {
  const { emit } = useRealtime();
  const go = useRoomNavigation();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className={cx('flex gap-2', className)}
      onSubmit={async (e) => {
        e.preventDefault();
        const parsed = roomCodeSchema.safeParse(code);
        if (!parsed.success) return setError('Codes are 6 letters and numbers');
        setError(null);
        setBusy(true);
        go(await emit(C2S.ROOM_JOIN, { code: parsed.data }));
        setBusy(false);
      }}
    >
      <div className="min-w-0 flex-1">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
          placeholder="Room code"
          aria-label="Room code"
          aria-invalid={!!error}
          className={cx('h-10 w-full rounded-xl border bg-surface px-3.5 text-sm font-semibold tracking-[0.2em] uppercase outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-muted/70 placeholder:normal-case focus:border-primary', error ? 'border-coral' : 'border-line')}
        />
        {error && <p className="mt-1 pl-1 text-xs text-coral">{error}</p>}
      </div>
      <Button type="submit" variant="secondary" loading={busy} disabled={code.length === 0}>
        <KeyRound className="size-4" /> Join
      </Button>
    </form>
  );
}

function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] font-semibold text-muted">{label}</span>
      <div className="inline-flex items-center rounded-xl border border-line bg-bg">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)} className="grid size-9 place-items-center rounded-xl text-lg disabled:opacity-30">−</button>
        <span className="w-6 text-center text-sm font-bold tabular-nums">{value}</span>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)} className="grid size-9 place-items-center rounded-xl text-lg disabled:opacity-30">+</button>
      </div>
    </div>
  );
}

function ModeCard({ id, icon, title, sub, children }: { id: string; icon: React.ReactNode; title: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="flex scroll-mt-24 flex-col rounded-2xl border border-line bg-surface p-5" aria-labelledby={id}>
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-raised text-primary">{icon}</span>
        <div>
          <h3 id={id} className="text-xl leading-tight">{title}</h3>
          <p className="text-xs text-muted">{sub}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

export function PlayModes({ game }: { game: GameCatalogEntry }) {
  const { emit, queue, connected } = useRealtime();
  const go = useRoomNavigation();
  const toast = useToast();
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [opponents, setOpponents] = useState(1);
  const [table, setTable] = useState(2);
  const [similar, setSimilar] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const queuedHere = queue?.gameType === game.id;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    await fn();
    setBusy(null);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <ModeCard id="mode-online" icon={<Globe2 className="size-5" />} title="Play Online" sub="Ranked public matchmaking">
        <div className="mt-5 flex-1 space-y-3">
          <Stepper label="Table size" value={table} min={game.minPlayers} max={game.maxPlayers} onChange={(n) => !queuedHere && setTable(n)} />
          <Toggle label="Similar skill" description="Only seat me with players near my rating." checked={similar} disabled={queuedHere} onChange={setSimilar} />
          <p className="text-xs leading-relaxed text-muted" role="status">
            {queuedHere
              ? `Waiting for players — ${queue!.waiting} of ${queue!.players} seated. The match starts automatically.`
              : 'You will be seated with players queuing for the same game and table size. Results count toward the leaderboard and your rating.'}
          </p>
        </div>
        {queuedHere ? (
          <Button className="mt-5 w-full" variant="secondary" onClick={() => void emit(C2S.QUEUE_LEAVE)}>
            <Loader2 className="size-4 animate-spin" /> Cancel search
          </Button>
        ) : (
          <Button
            className="mt-5 w-full" loading={busy === 'queue'} disabled={!connected}
            onClick={() => run('queue', async () => {
              const res = await emit(C2S.QUEUE_JOIN, { gameType: game.id, players: table, skill: similar ? 'similar' : 'any' });
              if (!res.ok) go(res as Ack<{ code: string }>);
              else toast('Searching for players…', 'info');
            })}
          >
            Find match
          </Button>
        )}
      </ModeCard>

      <ModeCard id="mode-friends" icon={<Users className="size-5" />} title="Play with Friends" sub="Private room with a share code">
        <div className="mt-5 flex-1 space-y-3">
          <p className="text-xs leading-relaxed text-muted">Create a room, share the code or link, set the house rules and start when everyone is ready.</p>
          <Button
            className="w-full" loading={busy === 'room'} disabled={!connected}
            onClick={() => run('room', async () => go(await emit(C2S.ROOM_CREATE, { gameType: game.id, maxPlayers: game.maxPlayers })))}
          >
            Create private room
          </Button>
          <div className="flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" /> or join one <span className="h-px flex-1 bg-line" /></div>
          <JoinByCode />
        </div>
      </ModeCard>

      <ModeCard id="mode-ai" icon={<Bot className="size-5" />} title="Play Against AI" sub="Instant match, no waiting">
        <div className="mt-5 flex-1 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="text-[13px] font-semibold text-muted">Difficulty</span>
            <Segmented size="sm" value={difficulty} onChange={setDifficulty} options={[{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }]} />
          </div>
          <Stepper label="AI opponents" value={opponents} min={game.minPlayers - 1} max={game.maxPlayers - 1} onChange={setOpponents} />
        </div>
        <Button
          className="mt-5 w-full" variant="secondary" loading={busy === 'ai'} disabled={!connected}
          onClick={() => run('ai', async () => go(await emit(C2S.ROOM_CREATE, { gameType: game.id, maxPlayers: opponents + 1, ai: Array(opponents).fill(difficulty), autoStart: true })))}
        >
          Start match
        </Button>
      </ModeCard>
    </div>
  );
}
