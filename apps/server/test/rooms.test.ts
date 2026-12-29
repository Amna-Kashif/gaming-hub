import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sessions, users } from '@playverse/database';
import { type TestServer, freshDb, startServer, testConfig } from './harness';

let s: TestServer;
let handle: Awaited<ReturnType<typeof freshDb>>;

beforeAll(async () => {
  handle = await freshDb();
  s = await startServer(handle);
});
afterAll(async () => {
  await s.stop();
  await handle.close();
});

describe('authentication', () => {
  it('registers, signs in and never returns the password hash', async () => {
    const u = await s.signup('auth');
    const me = await s.api('GET', '/auth/me', undefined, u.token);
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ username: u.username, isGuest: false, level: 1 });
    expect(JSON.stringify(me.body)).not.toMatch(/hash/i);
    const login = await s.api('POST', '/auth/login', { identifier: u.username.toUpperCase(), password: 'correct-horse-9' });
    expect(login.status).toBe(200);
    expect(login.body.token).not.toBe(u.token);
    const [row] = await handle.db.select().from(users).where(eq(users.id, u.id));
    expect(row!.passwordHash).toMatch(/^\$2[aby]\$/);
    const stored = await handle.db.select().from(sessions).where(eq(sessions.userId, u.id));
    expect(stored.some((x) => x.tokenHash === u.token)).toBe(false); // only hashes are stored
  });
  it('rejects duplicates, bad input and wrong passwords', async () => {
    const u = await s.signup('dupe');
    expect((await s.api('POST', '/auth/register', { username: u.username, email: 'other@example.com', password: 'correct-horse-9' })).status).toBe(409);
    expect((await s.api('POST', '/auth/register', { username: 'x', email: 'bad', password: 'short' })).status).toBe(400);
    expect((await s.api('POST', '/auth/login', { identifier: u.username, password: 'wrong-password' })).status).toBe(401);
    expect((await s.api('POST', '/auth/login', { identifier: 'nobody-here', password: 'wrong-password' })).status).toBe(401);
    expect((await s.api('GET', '/auth/me')).status).toBe(401);
    expect((await s.api('GET', '/dashboard', undefined, 'forged-token')).status).toBe(401);
  });
  it('supports guests and upgrading them', async () => {
    const g = await s.api('POST', '/auth/guest', {});
    expect(g.status).toBe(201);
    expect(g.body.user.isGuest).toBe(true);
    const up = await s.api('POST', '/auth/upgrade', { email: `up${Date.now()}@example.com`, password: 'correct-horse-9' }, g.body.token);
    expect(up.body.user.isGuest).toBe(false);
  });
  it('revokes sessions on logout and drops their sockets', async () => {
    const u = await s.signup('logout');
    const c = await s.connect(u.token);
    const gone = new Promise((r) => c.socket.once('disconnect', r));
    expect((await s.api('POST', '/auth/logout', {}, u.token)).status).toBe(200);
    await gone;
    expect((await s.api('GET', '/auth/me', undefined, u.token)).status).toBe(401);
    await expect(s.connect(u.token)).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(s.connect('not-a-token')).rejects.toThrow(/UNAUTHENTICATED/);
  });
  it('reports Google sign-in as unconfigured without credentials', async () => {
    expect((await s.api('POST', '/auth/google', { idToken: 'x'.repeat(40) })).status).toBe(501);
  });
});

describe('rooms', () => {
  it('creates a private room and lets a second player join by code', async () => {
    const [a, b] = [await s.signup(), await s.signup()];
    const [ca, cb] = [await s.connect(a.token), await s.connect(b.token)];
    const created = await ca.emit('create_room', { gameType: 'ludo', maxPlayers: 2 });
    expect(created.ok).toBe(true);
    const code = (created as any).data.code;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const joined = await cb.emit('join_room', { code: code.toLowerCase() });
    expect(joined.ok).toBe(true);
    const room = await ca.waitFor('room_state', (r) => r.seats.length === 2);
    expect(room).toMatchObject({ code, status: 'lobby', visibility: 'private', yourSeat: 0, hostId: a.id });
    expect(room.seats.map((x: any) => x.name)).toEqual([a.username, b.username]);
  });
  it('rejects invalid codes, unknown rooms, full rooms and bad settings', async () => {
    const [a, b, c] = [await s.signup(), await s.signup(), await s.signup()];
    const [ca, cb, cc] = [await s.connect(a.token), await s.connect(b.token), await s.connect(c.token)];
    expect(await cb.emit('join_room', { code: 'nope' })).toMatchObject({ ok: false, code: 'BAD_REQUEST' });
    expect(await cb.emit('join_room', { code: 'ZZZZZZ' })).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(await ca.emit('create_room', { gameType: 'chess', maxPlayers: 2 })).toMatchObject({ ok: false });
    expect(await ca.emit('create_room', { gameType: 'ludo', maxPlayers: 9 })).toMatchObject({ ok: false });
    expect(await ca.emit('create_room', { gameType: 'ludo', maxPlayers: 2, settings: { turnSeconds: 1 } })).toMatchObject({ ok: false, code: 'BAD_SETTINGS' });
    const { data } = (await ca.emit('create_room', { gameType: 'ludo', maxPlayers: 2 })) as any;
    expect((await cb.emit('join_room', { code: data.code })).ok).toBe(true);
    expect(await cc.emit('join_room', { code: data.code })).toMatchObject({ ok: false, code: 'FULL' });
  });
  it('enforces host controls and ready state', async () => {
    const [a, b] = [await s.signup(), await s.signup()];
    const [ca, cb] = [await s.connect(a.token), await s.connect(b.token)];
    const { data } = (await ca.emit('create_room', { gameType: 'color-clash', maxPlayers: 3 })) as any;
    expect(await ca.emit('start_game')).toMatchObject({ ok: false, code: 'NOT_ENOUGH_PLAYERS' });
    await cb.emit('join_room', { code: data.code });
    expect(await cb.emit('start_game')).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    expect(await cb.emit('add_ai', { difficulty: 'hard' })).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    expect(await cb.emit('update_settings', { settings: { stacking: true } })).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    expect(await ca.emit('start_game')).toMatchObject({ ok: false, code: 'NOT_READY' });
    expect((await ca.emit('update_settings', { settings: { stacking: true } })).ok).toBe(true);
    expect((await ca.emit('add_ai', { difficulty: 'easy' })).ok).toBe(true);
    await cb.emit('player_ready', { ready: true });
    const room = await ca.waitFor('room_state', (r) => r.seats.length === 3 && r.seats[1].ready);
    expect(room.settings.stacking).toBe(true);
    expect(room.seats[2]).toMatchObject({ isAI: true, difficulty: 'easy' });
    expect((await ca.emit('kick_seat', { seat: 1 })).ok).toBe(true);
    expect(await cb.waitFor('room_closed')).toMatchObject({ reason: 'kicked' });
    expect(await cb.emit('player_ready', { ready: true })).toMatchObject({ ok: false, code: 'NOT_IN_ROOM' });
  });
  it('hands the room to another player when the host leaves, and closes empty rooms', async () => {
    const [a, b] = [await s.signup(), await s.signup()];
    const [ca, cb] = [await s.connect(a.token), await s.connect(b.token)];
    const { data } = (await ca.emit('create_room', { gameType: 'ludo', maxPlayers: 2 })) as any;
    await cb.emit('join_room', { code: data.code });
    await ca.emit('leave_room');
    expect((await cb.waitFor('room_state', (r) => r.seats.length === 1)).hostId).toBe(b.id);
    await cb.emit('leave_room');
    expect(await ca.emit('join_room', { code: data.code })).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });
  it('removes a player who abandons the lobby', async () => {
    const [a, b] = [await s.signup(), await s.signup()];
    const [ca, cb] = [await s.connect(a.token), await s.connect(b.token)];
    const { data } = (await ca.emit('create_room', { gameType: 'ludo', maxPlayers: 2 })) as any;
    await cb.emit('join_room', { code: data.code });
    await ca.waitFor('room_state', (r) => r.seats.length === 2);
    cb.socket.disconnect();
    ca.clear();
    expect((await ca.waitFor('room_state', (r) => r.seats.length === 1, 3000)).seats).toHaveLength(1);
  });
});

describe('friends and invitations', () => {
  it('handles requests, presence and friend-only invitations', async () => {
    const [a, b, stranger] = [await s.signup('fr'), await s.signup('fr'), await s.signup('fr')];
    const [ca, cb] = [await s.connect(a.token), await s.connect(b.token)];
    const search = await s.api('GET', `/users/search?q=${b.username.slice(0, 6)}`, undefined, a.token);
    expect(search.body.users.some((u: any) => u.id === b.id)).toBe(true);
    expect((await s.api('POST', '/friends/request', { userId: a.id }, a.token)).status).toBe(400);
    expect((await s.api('POST', '/friends/request', { userId: b.id }, a.token)).status).toBe(201);
    expect((await s.api('POST', '/friends/request', { userId: b.id }, a.token)).status).toBe(409);
    await cb.waitFor('friends_changed');
    const incoming = (await s.api('GET', '/friends', undefined, b.token)).body.incoming;
    expect(incoming).toHaveLength(1);
    expect((await s.api('POST', `/friends/requests/${incoming[0].requestId}/accept`, {}, stranger.token)).status).toBe(404);
    expect((await s.api('POST', `/friends/requests/${incoming[0].requestId}/accept`, {}, b.token)).status).toBe(200);
    const list = (await s.api('GET', '/friends', undefined, a.token)).body.friends;
    expect(list).toEqual([expect.objectContaining({ id: b.id, online: true })]);

    const { data } = (await ca.emit('create_room', { gameType: 'word-battle', maxPlayers: 2 })) as any;
    expect(await ca.emit('invite_friend', { userId: stranger.id })).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    expect((await ca.emit('invite_friend', { userId: b.id })).ok).toBe(true);
    expect(await cb.waitFor('invite_received')).toMatchObject({ roomCode: data.code, gameType: 'word-battle', from: { id: a.id } });
    expect((await s.api('GET', '/invites', undefined, b.token)).body.invites).toHaveLength(1);
    expect((await cb.emit('join_room', { code: data.code })).ok).toBe(true);
    await s.ctx.rooms.flush();
    expect((await s.api('GET', '/invites', undefined, b.token)).body.invites).toHaveLength(0);

    cb.socket.disconnect();
    expect(await ca.waitFor('presence_update', (p) => p.online === false)).toMatchObject({ userId: b.id });
    expect((await s.api('DELETE', `/friends/${b.id}`, undefined, a.token)).status).toBe(200);
    expect((await s.api('GET', '/friends', undefined, a.token)).body.friends).toHaveLength(0);
  });
});

describe('http surface', () => {
  it('serves the catalog and dashboard, and enforces CORS for browsers', async () => {
    const games = await s.api('GET', '/games');
    expect(games.body.games.map((g: any) => g.id)).toEqual(['ludo', 'word-battle', 'color-clash']);
    const u = await s.signup('dash');
    const dash = await s.api('GET', '/dashboard', undefined, u.token);
    expect(dash.body).toMatchObject({ activeRoom: null, recentMatches: [], friendCount: 0 });
    expect(dash.body.recommended).toHaveLength(3);
    const evil = await fetch(`${s.base}/api/games`, { headers: { Origin: 'https://evil.example' } });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
    const good = await fetch(`${s.base}/api/games`, { headers: { Origin: 'http://localhost:3000' } });
    expect(good.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    expect((await s.api('GET', '/nope', undefined, u.token)).status).toBe(404);
    expect(testConfig().rateLimit).toBe(false);
  });
});
