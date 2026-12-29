import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { type Db, and, eq, gameRooms, gameSnapshots, inArray, matches, roomInvites, roomPlayers } from '@playverse/database';
import type { GameEvent, GameModule, GameResult, Rng } from '@playverse/game-engine';
import {
  type ChatMessage, type Difficulty, type GameFinishedPayload, type GameStatePayload, type GameType, LIMITS, QUICK_CHAT, type ReactionId, type RoomStatus, type RoomView, type RoomVisibility, S2C,
} from '@playverse/shared';
import { cleanChatText } from './moderation';
import type { Config } from '../config';
import { finalizeMatch } from '../results';

export class RoomError extends Error {
  constructor(message: string, public code = 'ROOM_ERROR', public data?: unknown) {
    super(message);
  }
}

export interface Member {
  id: string;
  username: string;
  avatar: string;
}

interface Seat {
  seat: number;
  userId: string | null;
  name: string;
  avatar: string;
  isAI: boolean;
  difficulty?: Difficulty;
  ready: boolean;
  connected: boolean;
  /** Server is temporarily playing for a disconnected human. */
  autopilot: boolean;
  /** Human left the match for good; the seat stays on autopilot and is recorded as a loss. */
  left: boolean;
  dcTimer?: NodeJS.Timeout;
}

interface Room {
  id: string;
  code: string;
  gameType: GameType;
  hostId: string;
  status: RoomStatus;
  visibility: RoomVisibility;
  maxPlayers: number;
  settings: Record<string, unknown>;
  seats: Seat[];
  state: unknown;
  matchId: string | null;
  ranked: boolean;
  timer?: NodeJS.Timeout;
  abandonTimer?: NodeJS.Timeout;
  cleanupTimer?: NodeJS.Timeout;
  snapshotTimer?: NodeJS.Timeout;
  aiTimers: Map<number, { key: string; timer: NodeJS.Timeout }>;
  aiDone: Map<number, string>;
  /** Highest accepted action sequence number per user (replay protection). */
  lastSeq: Map<string, number>;
  rematch: Set<number>;
  /** Recent chat, kept in memory only for the life of the room. */
  chat: ChatMessage[];
  /** Serialises database writes for this room. */
  chain: Promise<unknown>;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const AI_NAMES = ['Nova', 'Pixel', 'Echo', 'Blitz', 'Comet', 'Zephyr', 'Quark', 'Juno'];
interface QueueEntry {
  member: Member;
  rating: number;
  skill: 'any' | 'similar';
  joinedAt: number;
}
/** Social facts the room loop needs synchronously; refreshed on connect and whenever they change. */
export interface SocialInfo {
  /** Users this player has blocked or is blocked by. */
  blocked: Set<string>;
  chatEnabled: boolean;
  rating: number;
}
const DEFAULT_SOCIAL: SocialInfo = { blocked: new Set(), chatEnabled: true, rating: 1000 };

const cryptoRng: Rng = { next: () => crypto.randomInt(0, 0x100000000) / 0x100000000 };

export class RoomManager {
  private rooms = new Map<string, Room>();
  private userRoom = new Map<string, string>();
  private queues = new Map<string, QueueEntry[]>();
  private social = new Map<string, SocialInfo>();
  private chatted = new Map<string, number[]>();
  private reacted = new Map<string, number[]>();
  private queueSweep?: NodeJS.Timeout;
  private created = new Map<string, number[]>();
  private invited = new Map<string, number[]>();
  private rng: Rng;

  constructor(
    private deps: { db: Db; io: Server; games: Record<GameType, GameModule>; config: Config; isOnline: (userId: string) => boolean; areFriends: (a: string, b: string) => Promise<boolean>; loadSocial?: (userId: string) => Promise<SocialInfo>; invitesAllowed?: (userId: string) => Promise<boolean>; rng?: Rng },
  ) {
    this.rng = deps.rng ?? cryptoRng;
  }

  // ------------------------------------------------------------------ queries

  private roomOf(userId: string): Room | undefined {
    const code = this.userRoom.get(userId);
    return code ? this.rooms.get(code) : undefined;
  }
  private seatOf(room: Room, userId: string): Seat | undefined {
    return room.seats.find((s) => s.userId === userId && !s.left);
  }
  private must(userId: string): { room: Room; seat: Seat } {
    const room = this.roomOf(userId);
    const seat = room && this.seatOf(room, userId);
    if (!room || !seat) throw new RoomError('You are not in a room', 'NOT_IN_ROOM');
    return { room, seat };
  }
  private humans(room: Room): Seat[] {
    return room.seats.filter((s) => !s.isAI && !s.left);
  }
  activeRoomFor(userId: string): { code: string; gameType: GameType; status: RoomStatus } | null {
    const room = this.roomOf(userId);
    return room && room.status !== 'finished' ? { code: room.code, gameType: room.gameType, status: room.status } : null;
  }
  isJoinable(code: string): boolean {
    const room = this.rooms.get(code);
    return !!room && room.status === 'lobby' && room.seats.length < room.maxPlayers;
  }
  get roomCount() {
    return this.rooms.size;
  }
  /** Resolves when every queued database write has settled (used by tests and shutdown). */
  async flush(): Promise<void> {
    for (const room of this.rooms.values()) if (room.snapshotTimer) this.writeSnapshot(room);
    await Promise.all([...this.rooms.values()].map((r) => r.chain));
    await this.orphanChain;
  }
  private orphanChain: Promise<unknown> = Promise.resolve();

  // ------------------------------------------------------------------ emit

  private roomView(room: Room, seat: number | null): RoomView {
    return {
      code: room.code,
      gameType: room.gameType,
      status: room.status,
      visibility: room.visibility,
      hostId: room.hostId,
      maxPlayers: room.maxPlayers,
      settings: room.settings,
      seats: room.seats.map((s) => ({
        seat: s.seat, userId: s.isAI ? null : s.userId, name: s.name, avatar: s.avatar, isAI: s.isAI, difficulty: s.difficulty,
        ready: s.ready, connected: s.isAI ? true : s.connected && !s.left, autopilot: s.autopilot, isHost: s.userId === room.hostId,
      })),
      yourSeat: seat,
      rematchVotes: [...room.rematch],
    };
  }
  private toUser(userId: string) {
    return this.deps.io.to(`u:${userId}`);
  }
  private emitRoom(room: Room) {
    for (const s of this.humans(room)) this.toUser(s.userId!).emit(S2C.ROOM_STATE, this.roomView(room, s.seat));
  }
  private gamePayload(room: Room, seat: number, events: GameEvent[]): GameStatePayload {
    const game = this.deps.games[room.gameType];
    return { code: room.code, gameType: room.gameType, version: game.version(room.state), serverTime: Date.now(), view: game.view(room.state, seat), events };
  }
  private emitGame(room: Room, events: GameEvent[]) {
    for (const s of this.humans(room)) this.toUser(s.userId!).emit(S2C.GAME_STATE, this.gamePayload(room, s.seat, events));
  }
  /** Sends the complete current picture to one socket (connect, reconnect, page refresh). */
  sync(userId: string, socket: Socket) {
    const room = this.roomOf(userId);
    const seat = room && this.seatOf(room, userId);
    if (!room || !seat) return null;
    socket.emit(S2C.ROOM_STATE, this.roomView(room, seat.seat));
    if (room.state && room.status !== 'lobby') socket.emit(S2C.GAME_STATE, this.gamePayload(room, seat.seat, []));
    socket.emit(S2C.CHAT_HISTORY, { code: room.code, messages: this.visibleChat(room, userId) });
    return { code: room.code };
  }

  // ------------------------------------------------------------------ persistence

  private enqueue(room: Room, fn: () => Promise<unknown>) {
    room.chain = room.chain.then(fn).catch((e) => console.error(`[room ${room.code}] persistence error:`, e));
    return room.chain;
  }
  private persistRoom(room: Room, status: 'lobby' | 'playing' | 'finished' | 'closed' = room.status) {
    const row = {
      id: room.id, roomCode: room.code, gameType: room.gameType, hostId: room.hostId, roomStatus: status, visibility: room.visibility,
      maxPlayers: room.maxPlayers, settings: room.settings, updatedAt: new Date(),
    };
    const seats = room.seats.map((s) => ({
      roomId: room.id, userId: s.isAI ? null : s.userId, seat: s.seat, playerType: s.isAI ? ('ai' as const) : ('human' as const),
      aiDifficulty: s.difficulty ?? null, displayName: s.name, playerStatus: s.left ? ('left' as const) : s.ready ? ('ready' as const) : ('joined' as const),
    }));
    this.enqueue(room, () =>
      this.deps.db.transaction(async (tx) => {
        await tx.insert(gameRooms).values(row).onConflictDoUpdate({ target: gameRooms.id, set: row });
        await tx.delete(roomPlayers).where(eq(roomPlayers.roomId, room.id));
        if (seats.length && status !== 'closed') await tx.insert(roomPlayers).values(seats);
      }),
    );
  }
  private queueSnapshot(room: Room) {
    if (room.snapshotTimer) return;
    room.snapshotTimer = setTimeout(() => this.writeSnapshot(room), 250);
  }
  private writeSnapshot(room: Room) {
    clearTimeout(room.snapshotTimer);
    room.snapshotTimer = undefined;
    if (room.status !== 'playing') return;
    const state = {
      game: room.state,
      ranked: room.ranked,
      seats: room.seats.map(({ dcTimer: _t, ...s }) => s),
      aiDone: [...room.aiDone],
      lastSeq: [...room.lastSeq],
    };
    const matchId = room.matchId;
    this.enqueue(room, () =>
      this.deps.db
        .insert(gameSnapshots)
        .values({ roomId: room.id, matchId, state, updatedAt: new Date() })
        .onConflictDoUpdate({ target: gameSnapshots.roomId, set: { matchId, state, updatedAt: new Date() } }),
    );
  }

  /** Rebuilds in-progress matches after a server restart. Players reconnect into them as usual. */
  async restore(): Promise<number> {
    const { db } = this.deps;
    const rows = await db.select().from(gameRooms).innerJoin(gameSnapshots, eq(gameSnapshots.roomId, gameRooms.id)).where(eq(gameRooms.roomStatus, 'playing'));
    for (const { game_rooms: g, game_snapshots: snap } of rows) {
      const saved = snap.state as { game: unknown; ranked: boolean; seats: Seat[]; aiDone: Array<[number, string]>; lastSeq: Array<[string, number]> };
      if (!this.deps.games[g.gameType as GameType]) continue;
      const room: Room = {
        id: g.id, code: g.roomCode, gameType: g.gameType as GameType, hostId: g.hostId, status: 'playing', visibility: g.visibility,
        maxPlayers: g.maxPlayers, settings: g.settings as Record<string, unknown>,
        seats: saved.seats.map((s) => ({ ...s, connected: false })),
        state: saved.game, matchId: snap.matchId, ranked: saved.ranked,
        aiTimers: new Map(), aiDone: new Map(saved.aiDone), lastSeq: new Map(saved.lastSeq), rematch: new Set(), chat: [], chain: Promise.resolve(),
      };
      this.rooms.set(room.code, room);
      for (const s of this.humans(room)) {
        this.userRoom.set(s.userId!, room.code);
        this.startDisconnectTimer(room, s);
      }
      this.armAbandon(room);
      this.schedule(room);
    }
    const live = [...this.rooms.values()].map((r) => r.id);
    // Lobbies and unrecoverable matches from the previous process are closed.
    const stale = await db.select({ id: gameRooms.id }).from(gameRooms).where(inArray(gameRooms.roomStatus, ['lobby', 'playing', 'finished']));
    const dead = stale.map((r) => r.id).filter((id) => !live.includes(id));
    if (dead.length) {
      await db.update(matches).set({ status: 'abandoned', finishedAt: new Date() }).where(and(inArray(matches.roomId, dead), eq(matches.status, 'active')));
      await db.update(gameRooms).set({ roomStatus: 'closed', updatedAt: new Date() }).where(inArray(gameRooms.id, dead));
      await db.delete(gameSnapshots).where(inArray(gameSnapshots.roomId, dead));
    }
    return this.rooms.size;
  }

  // ------------------------------------------------------------------ lobby

  private throttle(map: Map<string, number[]>, userId: string, max: number, windowMs: number, message: string) {
    const now = Date.now();
    const recent = (map.get(userId) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) throw new RoomError(message, 'RATE_LIMITED');
    recent.push(now);
    map.set(userId, recent);
  }
  private newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < LIMITS.ROOM_CODE_LENGTH; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
  }
  private humanSeat(m: Member, seat: number, ready: boolean): Seat {
    return { seat, userId: m.id, name: m.username, avatar: m.avatar, isAI: false, ready, connected: this.deps.isOnline(m.id), autopilot: false, left: false };
  }
  private aiSeat(room: Pick<Room, 'seats'>, difficulty: Difficulty): Seat {
    const used = new Set(room.seats.map((s) => s.name));
    const name = AI_NAMES.find((n) => !used.has(`${n} (AI)`)) ?? `Bot${room.seats.length}`;
    return { seat: room.seats.length, userId: null, name: `${name} (AI)`, avatar: 'preset:robot', isAI: true, difficulty, ready: true, connected: true, autopilot: false, left: false };
  }
  /** A user can sit in one room at a time. Leaving a lobby is implicit; an active match must be finished or left explicitly. */
  private ensureFree(userId: string) {
    const room = this.roomOf(userId);
    if (!room) return;
    if (room.status === 'playing') throw new RoomError('You are already in a match', 'IN_GAME', { code: room.code });
    this.leave(userId);
  }
  private makeRoom(host: Member, gameType: GameType, maxPlayers: number, rawSettings: unknown, visibility: RoomVisibility): Room {
    const game = this.deps.games[gameType];
    if (maxPlayers < game.minPlayers || maxPlayers > game.maxPlayers) throw new RoomError(`This game supports ${game.minPlayers}–${game.maxPlayers} players`, 'BAD_REQUEST');
    let settings: Record<string, unknown>;
    try {
      settings = game.parseSettings(rawSettings ?? {});
    } catch (e) {
      throw new RoomError((e as Error).message, 'BAD_SETTINGS');
    }
    const room: Room = {
      id: crypto.randomUUID(), code: this.newCode(), gameType, hostId: host.id, status: 'lobby', visibility, maxPlayers, settings,
      seats: [], state: null, matchId: null, ranked: false, aiTimers: new Map(), aiDone: new Map(), lastSeq: new Map(), rematch: new Set(), chat: [], chain: Promise.resolve(),
    };
    this.rooms.set(room.code, room);
    return room;
  }

  create(user: Member, input: { gameType: GameType; maxPlayers: number; settings?: unknown; ai?: Difficulty[]; autoStart?: boolean }): { code: string } {
    this.throttle(this.created, user.id, 8, 60_000, 'You are creating rooms too quickly — wait a moment');
    this.ensureFree(user.id);
    this.queueLeave(user.id);
    const room = this.makeRoom(user, input.gameType, input.maxPlayers, input.settings, 'private');
    room.seats.push(this.humanSeat(user, 0, true));
    for (const d of (input.ai ?? []).slice(0, room.maxPlayers - 1)) room.seats.push(this.aiSeat(room, d));
    this.userRoom.set(user.id, room.code);
    this.persistRoom(room);
    if (input.autoStart && room.seats.length >= this.deps.games[room.gameType].minPlayers) this.startGame(room);
    else this.emitRoom(room);
    return { code: room.code };
  }

  join(user: Member, code: string): { code: string } {
    const room = this.rooms.get(code);
    if (!room) throw new RoomError('Room not found — check the code', 'NOT_FOUND');
    if (this.seatOf(room, user.id)) return { code }; // already a member (re-join / refresh)
    if (room.status !== 'lobby') throw new RoomError('That match has already started', 'STARTED');
    if (room.seats.length >= room.maxPlayers) throw new RoomError('That room is full', 'FULL');
    if (this.humans(room).some((s) => this.isBlocked(user.id, s.userId!))) throw new RoomError('You cannot join this room', 'FORBIDDEN');
    this.ensureFree(user.id);
    this.queueLeave(user.id);
    room.seats.push(this.humanSeat(user, room.seats.length, false));
    this.userRoom.set(user.id, code);
    this.persistRoom(room);
    this.enqueue(room, () =>
      this.deps.db.update(roomInvites).set({ status: 'accepted' }).where(and(eq(roomInvites.toUserId, user.id), eq(roomInvites.roomCode, code), eq(roomInvites.status, 'pending'))),
    );
    this.emitRoom(room);
    return { code };
  }

  leave(userId: string, reason = 'left'): void {
    const room = this.roomOf(userId);
    const seat = room && this.seatOf(room, userId);
    this.userRoom.delete(userId);
    if (!room || !seat) return;
    clearTimeout(seat.dcTimer);
    if (room.status === 'playing') {
      // The match goes on: the server plays this seat out and the leaver takes the loss.
      seat.left = true;
      seat.autopilot = true;
      seat.connected = false;
      this.toUser(userId).emit(S2C.ROOM_CLOSED, { code: room.code, reason });
      if (this.humans(room).length === 0) return this.abandon(room);
      if (room.hostId === userId) room.hostId = this.humans(room)[0]!.userId!;
      this.emitRoom(room);
      this.schedule(room);
      this.queueSnapshot(room);
      return;
    }
    room.seats = room.seats.filter((s) => s !== seat);
    room.seats.forEach((s, i) => (s.seat = i));
    room.rematch.clear();
    this.toUser(userId).emit(S2C.ROOM_CLOSED, { code: room.code, reason });
    const remaining = this.humans(room);
    if (remaining.length === 0) return this.close(room, 'empty');
    if (room.hostId === userId) {
      room.hostId = remaining[0]!.userId!;
      remaining[0]!.ready = true;
    }
    this.persistRoom(room);
    this.emitRoom(room);
  }

  private requireHostLobby(userId: string): Room {
    const { room } = this.must(userId);
    if (room.hostId !== userId) throw new RoomError('Only the host can do that', 'FORBIDDEN');
    if (room.status !== 'lobby') throw new RoomError('The match has already started', 'STARTED');
    return room;
  }

  setReady(userId: string, ready: boolean) {
    const { room, seat } = this.must(userId);
    if (room.status !== 'lobby') throw new RoomError('The match has already started', 'STARTED');
    seat.ready = room.hostId === userId ? true : ready;
    this.emitRoom(room);
  }
  addAI(userId: string, difficulty: Difficulty) {
    const room = this.requireHostLobby(userId);
    if (room.seats.length >= room.maxPlayers) throw new RoomError('The room is full', 'FULL');
    room.seats.push(this.aiSeat(room, difficulty));
    this.persistRoom(room);
    this.emitRoom(room);
  }
  kick(userId: string, seatNo: number) {
    const room = this.requireHostLobby(userId);
    const target = room.seats.find((s) => s.seat === seatNo);
    if (!target) throw new RoomError('Seat not found', 'NOT_FOUND');
    if (target.userId === userId) throw new RoomError('You cannot remove yourself', 'BAD_REQUEST');
    if (target.isAI) {
      room.seats = room.seats.filter((s) => s !== target);
      room.seats.forEach((s, i) => (s.seat = i));
      this.persistRoom(room);
      this.emitRoom(room);
    } else {
      this.leave(target.userId!, 'kicked');
    }
  }
  updateSettings(userId: string, input: { settings?: unknown; maxPlayers?: number }) {
    const room = this.requireHostLobby(userId);
    const game = this.deps.games[room.gameType];
    if (input.maxPlayers !== undefined) {
      if (input.maxPlayers < Math.max(game.minPlayers, room.seats.length) || input.maxPlayers > game.maxPlayers) throw new RoomError('Invalid player count', 'BAD_REQUEST');
      room.maxPlayers = input.maxPlayers;
    }
    if (input.settings !== undefined) {
      try {
        room.settings = game.parseSettings({ ...room.settings, ...(input.settings as object) });
      } catch (e) {
        throw new RoomError((e as Error).message, 'BAD_SETTINGS');
      }
    }
    for (const s of this.humans(room)) if (s.userId !== room.hostId) s.ready = false; // rules changed → everyone confirms again
    this.persistRoom(room);
    this.emitRoom(room);
  }
  start(userId: string) {
    const room = this.requireHostLobby(userId);
    const game = this.deps.games[room.gameType];
    if (room.seats.length < game.minPlayers) throw new RoomError(`You need at least ${game.minPlayers} players`, 'NOT_ENOUGH_PLAYERS');
    if (room.seats.some((s) => !s.isAI && !s.ready && s.userId !== room.hostId)) throw new RoomError('Everyone must be ready first', 'NOT_READY');
    this.startGame(room);
  }

  async invite(user: Member, targetId: string) {
    const { room } = this.must(user.id);
    if (room.status !== 'lobby') throw new RoomError('The match has already started', 'STARTED');
    if (targetId === user.id) throw new RoomError('You cannot invite yourself', 'BAD_REQUEST');
    if (!(await this.deps.areFriends(user.id, targetId))) throw new RoomError('You can only invite friends', 'FORBIDDEN');
    if (this.isBlocked(user.id, targetId)) throw new RoomError('You can only invite friends', 'FORBIDDEN');
    if (this.deps.invitesAllowed && !(await this.deps.invitesAllowed(targetId))) throw new RoomError('This player is not accepting invitations', 'FORBIDDEN');
    this.throttle(this.invited, user.id, 12, 60_000, 'You are sending invitations too quickly');
    const [row] = await this.deps.db.insert(roomInvites).values({ roomCode: room.code, gameType: room.gameType, fromUserId: user.id, toUserId: targetId }).returning({ id: roomInvites.id });
    this.toUser(targetId).emit(S2C.INVITE, { id: row!.id, roomCode: room.code, gameType: room.gameType, from: { id: user.id, username: user.username, avatar: user.avatar } });
  }

  // ------------------------------------------------------------------ game loop

  private startGame(room: Room) {
    const game = this.deps.games[room.gameType];
    room.seats = room.seats.filter((s) => !s.left);
    room.seats.forEach((s, i) => (s.seat = i));
    const now = Date.now();
    try {
      room.state = game.create(room.seats.map((s) => ({ seat: s.seat, name: s.name, isAI: s.isAI, difficulty: s.difficulty })), room.settings, this.rng, now);
    } catch (e) {
      throw new RoomError((e as Error).message, 'BAD_REQUEST');
    }
    clearTimeout(room.cleanupTimer);
    room.status = 'playing';
    room.ranked = room.visibility === 'public' && room.seats.every((s) => !s.isAI);
    room.matchId = crypto.randomUUID();
    room.aiDone.clear();
    room.lastSeq.clear();
    room.rematch.clear();
    this.persistRoom(room);
    const match = { id: room.matchId, gameType: room.gameType, roomId: room.id, ranked: room.ranked };
    this.enqueue(room, () => this.deps.db.insert(matches).values(match));
    this.emitRoom(room);
    this.emitGame(room, [{ type: 'game_start' }]);
    this.schedule(room);
    this.queueSnapshot(room);
  }

  action(userId: string, action: unknown, seq: number) {
    const { room, seat } = this.must(userId);
    if (room.status !== 'playing') throw new RoomError('No match in progress', 'NOT_PLAYING');
    if (seq <= (room.lastSeq.get(userId) ?? 0)) throw new RoomError('Duplicate action ignored', 'REPLAY');
    const res = this.deps.games[room.gameType].apply(room.state, seat.seat, action, this.rng, Date.now());
    if (!res.ok) throw new RoomError(res.error, 'ILLEGAL_ACTION');
    room.lastSeq.set(userId, seq);
    room.state = res.state;
    this.afterChange(room, res.events);
  }

  private afterChange(room: Room, events: GameEvent[]) {
    const game = this.deps.games[room.gameType];
    this.emitGame(room, events);
    const result = game.result(room.state);
    if (result) return this.finish(room, result);
    this.schedule(room);
    this.queueSnapshot(room);
  }

  private schedule(room: Room) {
    if (room.status !== 'playing') return;
    const game = this.deps.games[room.gameType];
    clearTimeout(room.timer);
    const deadline = game.deadline(room.state);
    if (deadline !== null) room.timer = setTimeout(() => this.onDeadline(room), Math.max(0, deadline - Date.now()) + 5);
    for (const s of room.seats) if (s.isAI || s.autopilot) this.planAI(room, s);
  }

  private onDeadline(room: Room) {
    if (room.status !== 'playing') return;
    const game = this.deps.games[room.gameType];
    const deadline = game.deadline(room.state);
    if (deadline === null || Date.now() < deadline) return this.schedule(room);
    const out = game.timeout(room.state, this.rng, Date.now());
    room.state = out.state;
    this.afterChange(room, out.events);
  }

  private planAI(room: Room, seat: Seat) {
    const game = this.deps.games[room.gameType];
    const difficulty = seat.difficulty ?? 'medium';
    const plan = game.ai(room.state, seat.seat, difficulty, this.rng, Date.now());
    const pending = room.aiTimers.get(seat.seat);
    if (!plan || room.aiDone.get(seat.seat) === plan.key) {
      if (pending && (!plan || pending.key !== plan.key)) this.cancelAI(room, seat.seat);
      return;
    }
    if (pending) {
      if (pending.key === plan.key) return;
      clearTimeout(pending.timer);
    }
    const timer = setTimeout(() => {
      room.aiTimers.delete(seat.seat);
      if (room.status !== 'playing' || !(seat.isAI || seat.autopilot)) return;
      const current = game.ai(room.state, seat.seat, difficulty, this.rng, Date.now());
      if (!current || current.key !== plan.key) return; // decision point changed while "thinking"
      room.aiDone.set(seat.seat, plan.key);
      // AI goes through exactly the same validation as a human action.
      const res = game.apply(room.state, seat.seat, plan.action, this.rng, Date.now());
      if (!res.ok) return console.warn(`[room ${room.code}] AI action rejected: ${res.error}`);
      room.state = res.state;
      this.afterChange(room, res.events);
    }, Math.max(1, plan.delayMs * this.deps.config.aiDelayScale));
    room.aiTimers.set(seat.seat, { key: plan.key, timer });
  }
  private cancelAI(room: Room, seat: number) {
    const p = room.aiTimers.get(seat);
    if (p) clearTimeout(p.timer);
    room.aiTimers.delete(seat);
  }
  private clearTimers(room: Room) {
    clearTimeout(room.timer);
    clearTimeout(room.abandonTimer);
    clearTimeout(room.snapshotTimer);
    room.snapshotTimer = undefined;
    for (const seat of [...room.aiTimers.keys()]) this.cancelAI(room, seat);
  }

  private finish(room: Room, result: GameResult) {
    this.clearTimers(room);
    room.status = 'finished';
    const seats = room.seats.map((s) => ({ seat: s.seat, userId: s.userId, name: s.name, isAI: s.isAI, difficulty: s.difficulty, left: s.left }));
    const { matchId, gameType, ranked, code } = room;
    for (const s of room.seats) if (!s.left) s.autopilot = false;
    this.persistRoom(room);
    this.emitRoom(room);
    this.enqueue(room, async () => {
      let rewards: GameFinishedPayload['rewards'] = {};
      try {
        rewards = await finalizeMatch(this.deps.db, { matchId: matchId!, gameType, ranked, seats, result });
      } catch (e) {
        console.error(`[room ${code}] failed to record match:`, e);
      }
      await this.deps.db.delete(gameSnapshots).where(eq(gameSnapshots.roomId, room.id));
      const payload: GameFinishedPayload = { code, gameType, winnerSeat: result.winner, ranking: result.ranking, scores: result.scores, rewards };
      for (const s of this.humans(room)) this.toUser(s.userId!).emit(S2C.GAME_FINISHED, payload);
    });
    room.cleanupTimer = setTimeout(() => this.close(room, 'expired'), this.deps.config.timings.finishedTtlMs);
  }

  rematch(userId: string) {
    const { room, seat } = this.must(userId);
    if (room.status !== 'finished') throw new RoomError('The match is not over yet', 'NOT_FINISHED');
    room.rematch.add(seat.seat);
    const humans = this.humans(room);
    if (!humans.every((s) => room.rematch.has(s.seat))) return this.emitRoom(room);
    room.seats = room.seats.filter((s) => !s.left);
    room.seats.forEach((s, i) => (s.seat = i));
    room.rematch.clear();
    room.visibility = 'private'; // rematches are friendly games and never ranked
    if (room.seats.length >= this.deps.games[room.gameType].minPlayers) return this.startGame(room);
    clearTimeout(room.cleanupTimer);
    room.status = 'lobby';
    room.state = null;
    for (const s of humans) s.ready = s.userId === room.hostId;
    this.persistRoom(room);
    this.emitRoom(room);
  }

  /** After a match: take everyone still here back to the lobby to change settings or players. */
  returnToLobby(userId: string) {
    const { room } = this.must(userId);
    if (room.status !== 'finished') throw new RoomError('The match is not over yet', 'NOT_FINISHED');
    clearTimeout(room.cleanupTimer);
    room.seats = room.seats.filter((s) => !s.left);
    room.seats.forEach((s, i) => (s.seat = i));
    room.rematch.clear();
    room.visibility = 'private';
    room.status = 'lobby';
    room.state = null;
    if (!this.humans(room).some((s) => s.userId === room.hostId)) room.hostId = this.humans(room)[0]!.userId!;
    for (const s of this.humans(room)) s.ready = s.userId === room.hostId;
    this.persistRoom(room);
    this.emitRoom(room);
  }

  /** Host control for private rooms: stop the running match without recording a result. */
  endMatch(userId: string) {
    const { room } = this.must(userId);
    if (room.hostId !== userId) throw new RoomError('Only the host can do that', 'FORBIDDEN');
    if (room.status !== 'playing') throw new RoomError('No match in progress', 'NOT_PLAYING');
    if (room.visibility === 'public') throw new RoomError('Ranked matches cannot be ended early', 'FORBIDDEN');
    const matchId = room.matchId;
    if (matchId) this.enqueue(room, () => this.deps.db.update(matches).set({ status: 'abandoned', finishedAt: new Date() }).where(and(eq(matches.id, matchId), eq(matches.status, 'active'))));
    this.enqueue(room, () => this.deps.db.delete(gameSnapshots).where(eq(gameSnapshots.roomId, room.id)));
    this.clearTimers(room);
    room.seats = room.seats.filter((s) => !s.left);
    room.seats.forEach((s, i) => (s.seat = i));
    for (const s of room.seats) s.autopilot = false;
    room.status = 'lobby';
    room.state = null;
    room.matchId = null;
    for (const s of this.humans(room)) s.ready = s.userId === room.hostId;
    this.persistRoom(room);
    this.systemMessage(room, 'The host ended the match.');
    this.emitRoom(room);
  }

  // ------------------------------------------------------------------ chat

  /** Loads block list, chat preference and rating for a user (call on connect and after changes). */
  async refreshSocial(userId: string) {
    if (!this.deps.loadSocial) return;
    try {
      this.social.set(userId, await this.deps.loadSocial(userId));
    } catch (e) {
      console.error('could not load social info', e);
    }
  }
  private info(userId: string): SocialInfo {
    return this.social.get(userId) ?? DEFAULT_SOCIAL;
  }
  private isBlocked(a: string, b: string): boolean {
    return this.info(a).blocked.has(b) || this.info(b).blocked.has(a);
  }
  private canSee(viewer: string, m: ChatMessage): boolean {
    if (m.kind === 'system' || m.userId === null || m.userId === viewer) return true;
    return this.info(viewer).chatEnabled && !this.isBlocked(viewer, m.userId);
  }
  private visibleChat(room: Room, viewer: string): ChatMessage[] {
    return room.chat.filter((m) => this.canSee(viewer, m));
  }
  private pushChat(room: Room, m: ChatMessage) {
    room.chat.push(m);
    if (room.chat.length > 60) room.chat.shift();
    for (const s of this.humans(room)) if (this.canSee(s.userId!, m)) this.toUser(s.userId!).emit(S2C.CHAT, { code: room.code, message: m });
  }
  private systemMessage(room: Room, text: string) {
    this.pushChat(room, { id: crypto.randomUUID(), seat: null, userId: null, name: 'GameHub', kind: 'system', text, at: Date.now() });
  }
  chat(userId: string, input: { text: string } | { quick: number }) {
    const { room, seat } = this.must(userId);
    if (!this.info(userId).chatEnabled) throw new RoomError('Chat is turned off in your privacy settings', 'CHAT_DISABLED');
    this.throttle(this.chatted, userId, 6, 10_000, 'You are sending messages too quickly');
    const quick = 'quick' in input;
    const text = quick ? QUICK_CHAT[input.quick] : cleanChatText(input.text);
    if (!text) throw new RoomError('Message is empty', 'BAD_REQUEST');
    this.pushChat(room, { id: crypto.randomUUID(), seat: seat.seat, userId, name: seat.name, kind: quick ? 'quick' : 'text', text, at: Date.now() });
  }
  react(userId: string, emote: ReactionId) {
    const { room, seat } = this.must(userId);
    this.throttle(this.reacted, userId, 8, 10_000, 'Slow down');
    for (const s of this.humans(room)) if (s.userId === userId || !this.isBlocked(s.userId!, userId)) this.toUser(s.userId!).emit(S2C.REACTION, { code: room.code, seat: seat.seat, emote });
  }
  /** Recent chat lines of the room a reporter shares with the reported player (stored with the report). */
  chatEvidence(reporterId: string, reportedId: string): { code: string; lines: ChatMessage[] } | null {
    const room = this.roomOf(reporterId);
    if (!room || !room.seats.some((s) => s.userId === reportedId)) return null;
    return { code: room.code, lines: room.chat.filter((m) => m.userId === reportedId).slice(-20) };
  }
  /** Real activity numbers for the games library. */
  activity(): Record<string, { playing: number; searching: number }> {
    const out: Record<string, { playing: number; searching: number }> = {};
    for (const g of Object.keys(this.deps.games)) out[g] = { playing: 0, searching: 0 };
    for (const room of this.rooms.values()) if (room.status === 'playing') out[room.gameType]!.playing += this.humans(room).filter((s) => s.connected).length;
    for (const [key, q] of this.queues) out[key.split(':')[0]!]!.searching += q.length;
    return out;
  }

  private abandon(room: Room) {
    const matchId = room.matchId;
    if (room.status === 'playing' && matchId)
      this.enqueue(room, () => this.deps.db.update(matches).set({ status: 'abandoned', finishedAt: new Date() }).where(and(eq(matches.id, matchId), eq(matches.status, 'active'))));
    this.close(room, 'abandoned');
  }

  private close(room: Room, reason: string) {
    this.clearTimers(room);
    clearTimeout(room.cleanupTimer);
    for (const s of room.seats) {
      clearTimeout(s.dcTimer);
      if (s.userId && !s.isAI && this.userRoom.get(s.userId) === room.code) {
        this.userRoom.delete(s.userId);
        this.toUser(s.userId).emit(S2C.ROOM_CLOSED, { code: room.code, reason });
      }
    }
    this.rooms.delete(room.code);
    room.status = 'finished';
    this.persistRoom(room, 'closed');
    this.enqueue(room, () => this.deps.db.delete(gameSnapshots).where(eq(gameSnapshots.roomId, room.id)));
    this.orphanChain = Promise.all([this.orphanChain, room.chain]);
  }

  // ------------------------------------------------------------------ connectivity

  onConnect(userId: string) {
    const room = this.roomOf(userId);
    const seat = room && this.seatOf(room, userId);
    if (!room || !seat) return;
    clearTimeout(seat.dcTimer);
    clearTimeout(room.abandonTimer);
    const was = seat.connected;
    seat.connected = true;
    if (seat.autopilot) {
      seat.autopilot = false;
      this.cancelAI(room, seat.seat);
    }
    if (!was) {
      for (const s of this.humans(room)) this.toUser(s.userId!).emit(S2C.PLAYER_RECONNECTED, { code: room.code, seat: seat.seat });
      this.emitRoom(room);
    }
  }

  onDisconnect(userId: string) {
    this.queueLeave(userId);
    const room = this.roomOf(userId);
    const seat = room && this.seatOf(room, userId);
    if (!room || !seat) return;
    seat.connected = false;
    for (const s of this.humans(room)) this.toUser(s.userId!).emit(S2C.PLAYER_DISCONNECTED, { code: room.code, seat: seat.seat, graceMs: this.deps.config.timings.reconnectGraceMs });
    this.emitRoom(room);
    this.startDisconnectTimer(room, seat);
    this.armAbandon(room);
  }

  private startDisconnectTimer(room: Room, seat: Seat) {
    const { timings } = this.deps.config;
    clearTimeout(seat.dcTimer);
    if (room.status === 'playing') {
      // Grace period: the turn clock still applies, and after it the server plays for them until they return.
      seat.dcTimer = setTimeout(() => {
        if (seat.connected || room.status !== 'playing') return;
        seat.autopilot = true;
        this.emitRoom(room);
        this.schedule(room);
      }, timings.reconnectGraceMs);
    } else seat.dcTimer = setTimeout(() => !seat.connected && this.leave(seat.userId!), timings.lobbyDisconnectMs);
  }
  private armAbandon(room: Room) {
    clearTimeout(room.abandonTimer);
    if (room.status !== 'playing' || this.humans(room).some((s) => s.connected)) return;
    room.abandonTimer = setTimeout(() => this.abandon(room), this.deps.config.timings.abandonMs);
  }

  // ------------------------------------------------------------------ matchmaking

  private queueKey = (gameType: GameType, players: number) => `${gameType}:${players}`;
  private emitQueue(key: string) {
    const [gameType, players] = key.split(':');
    const q = this.queues.get(key) ?? [];
    for (const e of q) this.toUser(e.member.id).emit(S2C.QUEUE_STATUS, { gameType, players: Number(players), waiting: q.length, queued: true, skill: e.skill });
  }
  /** Rating distance a "similar skill" player accepts; it widens the longer they wait. */
  private window(e: QueueEntry, now: number): number {
    return e.skill === 'any' ? Infinity : 150 + Math.floor((now - e.joinedAt) / 10_000) * 100;
  }
  private compatible(a: QueueEntry, b: QueueEntry, now: number): boolean {
    if (this.isBlocked(a.member.id, b.member.id)) return false;
    return Math.abs(a.rating - b.rating) <= Math.min(this.window(a, now), this.window(b, now));
  }
  /** Seats the longest-waiting group in which every pair is compatible. */
  private tryMatch(key: string) {
    const [gameType, n] = key.split(':') as [GameType, string];
    const players = Number(n);
    const q = this.queues.get(key) ?? [];
    const now = Date.now();
    for (let found = true; found && q.length >= players; ) {
      found = false;
      for (const anchor of q) {
        const group = [anchor];
        for (const c of q) {
          if (group.length === players) break;
          if (c !== anchor && group.every((g) => this.compatible(g, c, now))) group.push(c);
        }
        if (group.length < players) continue;
        for (const g of group) q.splice(q.indexOf(g), 1);
        const room = this.makeRoom(group[0]!.member, gameType, players, undefined, 'public');
        group.forEach((g, i) => {
          room.seats.push(this.humanSeat(g.member, i, true));
          this.userRoom.set(g.member.id, room.code);
        });
        this.persistRoom(room);
        for (const g of group) this.toUser(g.member.id).emit(S2C.MATCH_FOUND, { code: room.code, gameType });
        this.startGame(room);
        found = true;
        break;
      }
    }
    this.emitQueue(key);
  }
  async queueJoin(user: Member, gameType: GameType, players: number, skill: 'any' | 'similar' = 'any') {
    const game = this.deps.games[gameType];
    if (players < game.minPlayers || players > game.maxPlayers) throw new RoomError('Invalid player count', 'BAD_REQUEST');
    this.ensureFree(user.id);
    this.queueLeave(user.id);
    await this.refreshSocial(user.id); // current rating and block list
    if (!this.deps.isOnline(user.id)) return;
    const key = this.queueKey(gameType, players);
    const q = this.queues.get(key) ?? [];
    q.push({ member: user, rating: this.info(user.id).rating, skill, joinedAt: Date.now() });
    this.queues.set(key, q);
    this.tryMatch(key);
    // "Similar skill" windows widen over time, so waiting queues are re-checked periodically.
    this.queueSweep ??= setInterval(() => {
      let waiting = 0;
      for (const [k, list] of this.queues) {
        if (list.length >= 2) this.tryMatch(k);
        waiting += list.length;
      }
      if (waiting === 0) {
        clearInterval(this.queueSweep);
        this.queueSweep = undefined;
      }
    }, 3000);
  }
  queueLeave(userId: string) {
    for (const [key, q] of this.queues) {
      const i = q.findIndex((e) => e.member.id === userId);
      if (i < 0) continue;
      q.splice(i, 1);
      this.toUser(userId).emit(S2C.QUEUE_STATUS, { queued: false });
      this.emitQueue(key);
    }
  }

  /** Forces a snapshot of every running match (graceful shutdown). */
  snapshotAll() {
    for (const room of this.rooms.values()) this.writeSnapshot(room);
  }

  /** Stops all timers (tests / shutdown). Does not touch persisted state. */
  dispose() {
    clearInterval(this.queueSweep);
    this.queueSweep = undefined;
    for (const room of this.rooms.values()) {
      this.clearTimers(room);
      clearTimeout(room.cleanupTimer);
      for (const s of room.seats) clearTimeout(s.dcTimer);
    }
  }
}
