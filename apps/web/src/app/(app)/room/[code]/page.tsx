'use client';

import { LogOut, Square, Volume2, VolumeX } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { CcView, LudoView, WbView } from '@playverse/game-engine';
import { C2S, GAME_CATALOG, type GameStatePayload } from '@playverse/shared';
import { ColorClashGame } from '@/components/games/ColorClashGame';
import { GameResults } from '@/components/games/GameResults';
import { Lobby } from '@/components/games/Lobby';
import { LudoGame } from '@/components/games/LudoGame';
import { WordBattleGame } from '@/components/games/WordBattleGame';
import { ChatPanel } from '@/components/social';
import { Badge, Button, ButtonLink, ConfirmDialog, EmptyState, IconButton, PageLoader, useToast } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { sfx } from '@/lib/sound';
import { useRealtime } from '@/lib/realtime';
import { useSettings } from '@/lib/settings';

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const code = params.code.toUpperCase();
  const { room, game, finished, connected, emit, act } = useRealtime();
  const { settings, update } = useSettings();
  const [joinError, setJoinError] = useState<{ message: string; otherRoom?: string } | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const { user } = useAuth();
  const toast = useToast();
  const attempted = useRef(false);
  const mine = room?.code === code ? room : null;

  // Arriving through an invite link or a refresh: take a seat (the server restores an existing one).
  useEffect(() => {
    if (!connected || mine || attempted.current) return;
    attempted.current = true;
    void emit<{ code: string }>(C2S.ROOM_JOIN, { code }).then((res) => {
      if (!res.ok) setJoinError({ message: res.error, otherRoom: res.code === 'IN_GAME' ? (res as { data?: { code?: string } }).data?.code : undefined });
    });
  }, [connected, mine, code, emit]);

  // Leaving the page while playing would otherwise look like a lost connection to the tab.
  useEffect(() => {
    if (mine?.status !== 'playing') return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [mine?.status]);

  // Turn alert: sound, tab title and (if enabled) a system notification when the tab is in the background.
  const turnSeat = mine?.status === 'playing' && game?.code === code ? (game.view as { turnSeat?: number }).turnSeat : undefined;
  const myTurn = turnSeat !== undefined && turnSeat === mine?.yourSeat;
  useEffect(() => {
    if (!myTurn || !settings.turnAlerts) return;
    const original = document.title;
    if (document.hidden) {
      document.title = 'Your turn · GameHub';
      sfx.turn();
      if (settings.browserNotifications && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification('Your turn', { body: 'Your match on GameHub is waiting for you.', tag: 'gamehub-turn' });
        } catch {
          /* some browsers only allow notifications from a service worker */
        }
      }
    }
    return () => {
      document.title = original;
    };
  }, [myTurn, settings.turnAlerts, settings.browserNotifications]);

  if (!mine) {
    if (joinError)
      return (
        <div className="mx-auto max-w-md pt-10">
          <EmptyState
            title="Could not join this room"
            body={joinError.message}
            action={joinError.otherRoom ? <ButtonLink href={`/room/${joinError.otherRoom}`}>Return to your match</ButtonLink> : <ButtonLink href="/games">Back to games</ButtonLink>}
          />
        </div>
      );
    return <PageLoader label={connected ? `Joining room ${code}…` : 'Connecting…'} />;
  }

  const meta = GAME_CATALOG.find((g) => g.id === mine.gameType)!;
  const live = mine.status !== 'lobby' && game && game.code === code ? game : null;
  const leave = async () => {
    setConfirmLeave(false);
    await emit(C2S.ROOM_LEAVE);
  };

  return (
    <div>
      <header className="mb-5 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: meta.accent }} />
          <div className="min-w-0">
            <h1 className="truncate text-2xl leading-tight sm:text-3xl">{meta.name}</h1>
            <p className="flex items-center gap-2 text-xs text-muted">
              Room <span className="font-semibold tracking-[0.18em] text-ink">{mine.code}</span>
              {mine.visibility === 'public' ? <Badge tone="primary">Ranked</Badge> : <Badge>Private</Badge>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <IconButton label={settings.sound ? 'Mute sound' : 'Unmute sound'} aria-pressed={!settings.sound} onClick={() => update({ sound: !settings.sound })}>
            {settings.sound ? <Volume2 className="size-[18px]" /> : <VolumeX className="size-[18px]" />}
          </IconButton>
          {mine.status === 'playing' && mine.visibility === 'private' && mine.hostId === user?.id && (
            <Button size="sm" variant="ghost" onClick={() => setConfirmEnd(true)}><Square className="size-3.5" /> End match</Button>
          )}
          {mine.status !== 'lobby' && (
            <Button size="sm" variant="ghost" onClick={() => (mine.status === 'playing' ? setConfirmLeave(true) : void leave())}>
              <LogOut className="size-4" /> Leave
            </Button>
          )}
        </div>
      </header>

      {mine.status === 'lobby' ? (
        <Lobby room={mine} />
      ) : !live ? (
        <PageLoader label="Restoring the match…" />
      ) : (
        <>
          {live.gameType === 'ludo' && <LudoGame view={live.view as LudoView} payload={live as GameStatePayload<LudoView>} seats={mine.seats} act={act} />}
          {live.gameType === 'color-clash' && <ColorClashGame view={live.view as CcView} payload={live as GameStatePayload<CcView>} seats={mine.seats} act={act} />}
          {live.gameType === 'word-battle' && <WordBattleGame view={live.view as WbView} payload={live as GameStatePayload<WbView>} seats={mine.seats} act={act} />}
          {mine.status === 'finished' && <GameResults key={`${code}-${live.view && (live.view as { startedAt: number }).startedAt}`} room={mine} finished={finished?.code === code ? finished : null} fallback={{ winner: (live.view as { winner: number | null }).winner }} />}
        </>
      )}

      <ChatPanel room={mine} />
      <ConfirmDialog
        open={confirmLeave} onClose={() => setConfirmLeave(false)} title="Leave this match?" confirmLabel="Leave match" onConfirm={() => void leave()}
        body="The match will continue without you and it will count as a loss. If you only lost your connection, you can simply come back — your seat is held."
      />
      <ConfirmDialog
        open={confirmEnd} onClose={() => setConfirmEnd(false)} title="End the match for everyone?" confirmLabel="End match"
        body="The match stops now, no result is recorded, and everyone returns to the lobby."
        onConfirm={async () => {
          setConfirmEnd(false);
          const res = await emit(C2S.ROOM_END);
          if (!res.ok) toast(res.error, 'error');
        }}
      />
      <p className="sr-only"><Link href="/games">Back to games</Link></p>
    </div>
  );
}
