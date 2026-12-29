import { type Socket as ClientSocket, io as ioClient } from 'socket.io-client';
import { type DbHandle, createDb, seedReferenceData } from '@playverse/database';
import { createGameRegistry } from '@playverse/game-engine';
import type { Ack } from '@playverse/shared';
import { createApp } from '../src/app';
import { type Config, loadConfig } from '../src/config';

export type TestServer = Awaited<ReturnType<typeof startServer>>;

export function testConfig(over: Partial<Config['timings']> = {}): Config {
  return {
    ...loadConfig({}),
    databaseUrl: undefined,
    bcryptRounds: 4,
    rateLimit: false,
    aiDelayScale: 0.002,
    corsOrigins: ['http://localhost:3000'],
    timings: { reconnectGraceMs: 150, lobbyDisconnectMs: 300, abandonMs: 2000, finishedTtlMs: 60_000, ...over },
  };
}

export async function freshDb(): Promise<DbHandle> {
  const handle = await createDb({});
  await handle.migrate();
  await seedReferenceData(handle.db);
  return handle;
}

let counter = 0;

export async function startServer(handle: DbHandle, config = testConfig()) {
  const srv = createApp(config, handle, createGameRegistry());
  const port = await srv.listen(0);
  const base = `http://127.0.0.1:${port}`;
  const sockets: ClientSocket[] = [];

  async function api<T = any>(method: string, path: string, body?: unknown, token?: string): Promise<{ status: number; body: T }> {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as T };
  }

  async function signup(prefix = 'player') {
    const username = `${prefix}_${++counter}_${Math.floor(Math.random() * 1e5)}`.slice(0, 20);
    const res = await api('POST', '/auth/register', { username, email: `${username}@example.com`, password: 'correct-horse-9' });
    if (res.status !== 201) throw new Error(`signup failed: ${JSON.stringify(res.body)}`);
    return { token: res.body.token as string, id: res.body.user.id as string, username };
  }

  function connect(token: string): Promise<Client> {
    return new Promise((resolve, reject) => {
      const socket = ioClient(base, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
      sockets.push(socket);
      const client = new Client(socket);
      socket.once('connect', () => resolve(client));
      socket.once('connect_error', (e) => reject(e));
    });
  }

  return {
    ...srv, base, api, signup, connect,
    async stop() {
      for (const s of sockets) s.disconnect();
      await srv.close();
    },
  };
}

export class Client {
  private seq = Date.now();
  private log: Array<{ event: string; payload: any }> = [];
  private waiters: Array<{ event: string; pred: (p: any) => boolean; resolve: (p: any) => void }> = [];
  lastGame: any = null;
  lastRoom: any = null;

  constructor(public socket: ClientSocket) {
    socket.onAny((event: string, payload: any) => {
      if (event === 'game_state_update') this.lastGame = payload;
      if (event === 'room_state') this.lastRoom = payload;
      this.log.push({ event, payload });
      this.waiters = this.waiters.filter((w) => {
        if (w.event !== event || !w.pred(payload)) return true;
        w.resolve(payload);
        return false;
      });
    });
  }
  emit<T = any>(event: string, payload: unknown = {}): Promise<Ack<T>> {
    return new Promise((resolve) => this.socket.emit(event, payload, (res: Ack<T>) => resolve(res)));
  }
  act(action: Record<string, unknown>, seq = ++this.seq) {
    return this.emit('make_move', { action, seq });
  }
  nextSeq() {
    return ++this.seq;
  }
  /** Resolves with the first matching event, including ones already received. */
  waitFor<T = any>(event: string, pred: (p: any) => boolean = () => true, timeoutMs = 8000): Promise<T> {
    const past = this.log.find((e) => e.event === event && pred(e.payload));
    if (past) return Promise.resolve(past.payload);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
      this.waiters.push({ event, pred, resolve: (p) => (clearTimeout(t), resolve(p)) });
    });
  }
  received(event: string) {
    return this.log.filter((e) => e.event === event).map((e) => e.payload);
  }
  clear() {
    this.log = [];
  }
  /** Plays legal moves automatically, the way a real client would react to state updates. */
  autoplay() {
    this.socket.on('game_state_update', (p: any) => {
      const v = p.view;
      if (v.game === 'ludo') {
        if (v.phase === 'finished' || v.turnSeat !== v.yourSeat) return;
        void this.act(v.phase === 'roll' ? { type: 'roll' } : { type: 'move', token: v.legal[0] });
      } else if (v.game === 'color-clash') {
        if (v.phase === 'finished' || v.turnSeat !== v.yourSeat) return;
        if (v.playable.length) {
          const card = v.hand.find((c: any) => c.id === v.playable[0]);
          void this.act({ type: 'play', cardId: card.id, color: card.color === 'wild' ? 'coral' : undefined, declare: true });
        } else void this.act(v.phase === 'drawn' ? { type: 'pass' } : { type: 'draw' });
      }
    });
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
