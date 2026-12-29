'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { type Socket, io } from 'socket.io-client';
import { type Ack, C2S, type ChatMessage, GAME_CATALOG, type GameFinishedPayload, type GameStatePayload, type GameType, type ReactionId, type RoomView, S2C } from '@playverse/shared';
import { getSettings } from './settings';
import { useToast } from '@/components/ui';
import { SERVER_URL } from './api';
import { useAuth } from './auth';

export interface Invite {
  id: string;
  roomCode: string;
  gameType: GameType;
  from: { id: string; username: string; avatar: string };
}
export interface QueueState {
  gameType: GameType;
  players: number;
  waiting: number;
  skill?: 'any' | 'similar';
}
export interface LiveReaction {
  id: number;
  seat: number;
  emote: ReactionId;
}

interface RealtimeCtx {
  connected: boolean;
  room: RoomView | null;
  game: GameStatePayload | null;
  finished: GameFinishedPayload | null;
  queue: QueueState | null;
  /** Chat of the current room (memory only; cleared when you leave). */
  chat: ChatMessage[];
  /** Reactions currently on screen. */
  reactions: LiveReaction[];
  /** serverTime - Date.now(), for accurate countdowns. */
  clockOffset: number;
  /** Bumps whenever friends / presence change so lists can refetch. */
  socialTick: number;
  /** Bumps when a game invitation arrives. */
  inviteTick: number;
  emit<T = any>(event: string, payload?: unknown): Promise<Ack<T>>;
  act(action: Record<string, unknown>): Promise<Ack>;
}

const Ctx = createContext<RealtimeCtx>(null as unknown as RealtimeCtx);
export const useRealtime = () => useContext(Ctx);

const CLOSED_REASON: Record<string, string> = {
  kicked: 'The host removed you from the room.',
  abandoned: 'The match was abandoned.',
  expired: 'The room has closed.',
};

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { token, user } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  const socketRef = useRef<Socket | null>(null);
  const seqRef = useRef(0);
  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [game, setGame] = useState<GameStatePayload | null>(null);
  const [finished, setFinished] = useState<GameFinishedPayload | null>(null);
  const [queue, setQueue] = useState<QueueState | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<LiveReaction[]>([]);
  const [clockOffset, setClockOffset] = useState(0);
  const [socialTick, setSocialTick] = useState(0);
  const [inviteTick, setInviteTick] = useState(0);

  const userId = user?.id;
  useEffect(() => {
    if (!token || !userId) return;
    const socket = io(SERVER_URL, { auth: { token }, transports: ['websocket', 'polling'], reconnectionDelay: 600, reconnectionDelayMax: 4000 });
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on(S2C.ROOM_STATE, (r: RoomView) => {
      setRoom(r);
      if (r.status === 'lobby') {
        setGame(null);
        setFinished(null);
      }
    });
    socket.on(S2C.GAME_STATE, (g: GameStatePayload) => {
      setClockOffset(g.serverTime - Date.now());
      setGame((prev) => (prev && prev.code === g.code && g.version < prev.version && !g.events.some((e) => e.type === 'game_start') ? prev : g));
      if (g.events.some((e) => e.type === 'game_start')) setFinished(null);
    });
    socket.on(S2C.GAME_FINISHED, (f: GameFinishedPayload) => setFinished(f));
    socket.on(S2C.ROOM_CLOSED, ({ reason }: { reason: string }) => {
      setRoom(null);
      setGame(null);
      setFinished(null);
      setChat([]);
      if (CLOSED_REASON[reason]) toast(CLOSED_REASON[reason]!, 'info');
      if (pathRef.current?.startsWith('/room/')) router.replace('/games');
    });
    socket.on(S2C.CHAT_HISTORY, ({ messages }: { messages: ChatMessage[] }) => setChat(messages));
    socket.on(S2C.CHAT, ({ message }: { message: ChatMessage }) => setChat((prev) => [...prev.slice(-80), message]));
    socket.on(S2C.REACTION, (r: { seat: number; emote: ReactionId }) => {
      const id = Date.now() + Math.random();
      setReactions((prev) => [...prev.slice(-8), { id, ...r }]);
      setTimeout(() => setReactions((prev) => prev.filter((x) => x.id !== id)), 2400);
    });
    socket.on(S2C.MATCH_FOUND, ({ code }: { code: string }) => {
      setQueue(null);
      router.push(`/room/${code}`);
    });
    socket.on(S2C.QUEUE_STATUS, (q: { queued: boolean } & Partial<QueueState>) => setQueue(q.queued ? { gameType: q.gameType!, players: q.players!, waiting: q.waiting!, skill: q.skill } : null));
    socket.on(S2C.INVITE, (inv: Invite) => {
      setInviteTick((n) => n + 1);
      if (!getSettings().inviteAlerts) return;
      const name = GAME_CATALOG.find((g) => g.id === inv.gameType)?.name ?? 'a game';
      toast(`${inv.from.username} invited you to ${name}`, 'info', { label: 'Join', onClick: () => router.push(`/room/${inv.roomCode}`) });
    });
    socket.on(S2C.PRESENCE, () => setSocialTick((n) => n + 1));
    socket.on(S2C.FRIENDS_CHANGED, () => setSocialTick((n) => n + 1));

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
      setRoom(null);
      setGame(null);
      setFinished(null);
      setQueue(null);
      setChat([]);
      setReactions([]);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, userId]);

  const emit = useCallback(<T,>(event: string, payload: unknown = {}): Promise<Ack<T>> => {
    const socket = socketRef.current;
    if (!socket) return Promise.resolve({ ok: false, error: 'Not connected', code: 'OFFLINE' });
    return new Promise((resolve) => {
      socket.timeout(8000).emit(event, payload, (err: Error | null, res: Ack<T>) => {
        resolve(err ? { ok: false, error: 'The server did not respond. Check your connection.', code: 'TIMEOUT' } : res);
      });
    });
  }, []);

  const act = useCallback(
    (action: Record<string, unknown>) => {
      // strictly increasing across refreshes → replay protection on the server
      seqRef.current = Math.max(seqRef.current + 1, Date.now());
      return emit(C2S.GAME_ACTION, { action, seq: seqRef.current });
    },
    [emit],
  );

  const value = useMemo(
    () => ({ connected, room, game, finished, queue, chat, reactions, clockOffset, socialTick, inviteTick, emit, act }),
    [connected, room, game, finished, queue, chat, reactions, clockOffset, socialTick, inviteTick, emit, act],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Seconds left until a server deadline, ticking a few times a second. */
export function useCountdown(deadline: number | null | undefined): number | null {
  const { clockOffset } = useRealtime();
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!deadline) {
      setLeft(null);
      return;
    }
    const tick = () => setLeft(Math.max(0, (deadline - (Date.now() + clockOffset)) / 1000));
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [deadline, clockOffset]);
  return left;
}
