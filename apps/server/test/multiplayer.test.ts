import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, gameSnapshots, matchPlayers, matches } from '@playverse/database';
import { type TestServer, freshDb, sleep, startServer } from './harness';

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

/** Two signed-in, connected players sitting in a started match. */
async function startedMatch(gameType: string, settings: Record<string, unknown> = {}) {
  const [a, b] = [await s.signup('host'), await s.signup('guest')];
  const [ca, cb] = [await s.connect(a.token), await s.connect(b.token)];
  const created = await ca.emit('create_room', { gameType, maxPlayers: 2, settings });
  if (!created.ok) throw new Error(created.error);
  const code = created.data.code as string;
  expect((await cb.emit('join_room', { code })).ok).toBe(true);
  expect((await cb.emit('player_ready', { ready: true })).ok).toBe(true);
  expect((await ca.emit('start_game')).ok).toBe(true);
  await Promise.all([ca.waitFor('game_state_update'), cb.waitFor('game_state_update')]);
  return { a, b, ca, cb, code };
}

describe('authoritative play', () => {
  it('validates turns, rejects replays and keeps every client on the same version', async () => {
    const { ca, cb } = await startedMatch('ludo');
    const first = ca.lastGame.view;
    expect(first.yourSeat).toBe(0);
    expect(cb.lastGame.view.yourSeat).toBe(1);
    const [mover, waiter] = first.turnSeat === 0 ? [ca, cb] : [cb, ca];
    expect(await waiter.act({ type: 'roll' })).toMatchObject({ ok: false, code: 'ILLEGAL_ACTION', error: 'Not your turn' });
    expect(await mover.act({ type: 'move', token: 0 })).toMatchObject({ ok: false, code: 'ILLEGAL_ACTION' });
    expect(await mover.act({ type: 'teleport' })).toMatchObject({ ok: false });
    expect(await mover.emit('make_move', { action: 'roll', seq: 1 })).toMatchObject({ ok: false, code: 'BAD_REQUEST' });
    const seq = mover.nextSeq();
    expect((await mover.act({ type: 'roll' }, seq)).ok).toBe(true);
    expect(await mover.act({ type: 'roll' }, seq)).toMatchObject({ ok: false, code: 'REPLAY' });
    const v = first.version + 1;
    const [ua, ub] = await Promise.all([ca.waitFor('game_state_update', (p) => p.version === v), cb.waitFor('game_state_update', (p) => p.version === v)]);
    expect(ua.view.dice).toBe(ub.view.dice);
    expect(ua.events.some((e: any) => e.type === 'rolled')).toBe(true);
  });
  it('serialises simultaneous actions: each accepted action is its own state transition', async () => {
    const { ca, cb } = await startedMatch('ludo');
    const start = ca.lastGame.version;
    const results = await Promise.all([ca.act({ type: 'roll' }), cb.act({ type: 'roll' }), ca.act({ type: 'roll' }), cb.act({ type: 'roll' })]);
    const accepted = results.filter((r) => r.ok).length;
    expect(accepted).toBeGreaterThanOrEqual(1);
    await sleep(60);
    expect(ca.lastGame.version).toBe(start + accepted);
    expect(cb.lastGame.version).toBe(ca.lastGame.version);
  });
  it('keeps outsiders out of a private match', async () => {
    const { code } = await startedMatch('color-clash');
    const outsider = await s.signup('spy');
    const c = await s.connect(outsider.token);
    expect(await c.emit('join_room', { code })).toMatchObject({ ok: false, code: 'STARTED' });
    expect(await c.act({ type: 'draw' })).toMatchObject({ ok: false, code: 'NOT_IN_ROOM' });
    expect((await c.emit('sync_room')).ok).toBe(true);
    await sleep(100);
    expect(c.received('game_state_update')).toHaveLength(0);
    expect(c.received('room_state')).toHaveLength(0);
  });
  it('never sends a player another player’s cards', async () => {
    const { ca, cb } = await startedMatch('color-clash');
    const [va, vb] = [ca.lastGame.view, cb.lastGame.view];
    expect(va.hand).toHaveLength(7);
    expect(vb.hand).toHaveLength(7);
    const idsA = new Set(va.hand.map((c: any) => c.id));
    expect(vb.hand.some((c: any) => idsA.has(c.id))).toBe(false);
    expect(va.players).toEqual([{ seat: 0, cardCount: 7, declared: false }, { seat: 1, cardCount: 7, declared: false }]);
    expect(JSON.stringify(va)).not.toContain('"deck"');
    const mover = va.turnSeat === 0 ? ca : cb;
    const other = mover === ca ? cb : ca;
    expect(await other.act({ type: 'draw' })).toMatchObject({ ok: false, error: 'Not your turn' });
    const foreign = other.lastGame.view.hand[0].id;
    expect(await mover.act({ type: 'play', cardId: foreign })).toMatchObject({ ok: false, error: 'You do not hold that card' });
    expect((await mover.emit('play_card', { cardId: -1, seq: mover.nextSeq() })).ok).toBe(false);
  });
  it('hides Word Battle answers and scores real submissions', async () => {
    const { ca, cb } = await startedMatch('word-battle', { rounds: 3, roundSeconds: 10 });
    const v = ca.lastGame.view;
    expect(v.reveal).toBeNull();
    expect(v.challenge.pattern.some((c: any) => c === null)).toBe(true);
    expect(JSON.stringify(ca.lastGame)).not.toContain('"challenges"');
    expect((await ca.emit('submit_answer', { text: 'definitelywrong', seq: ca.nextSeq() })).ok).toBe(true);
    const upd = await cb.waitFor('game_state_update', (p) => p.events.some((e: any) => e.type === 'answer'));
    expect(upd.events[0]).toEqual({ type: 'answer', seat: 0, correct: false });
    expect(upd.view.players[0].score).toBe(0);
    expect((await ca.act({ type: 'hint' })).ok).toBe(true);
    await sleep(40);
    expect(ca.lastGame.view.you.hintsLeft).toBe(1);
    expect(cb.lastGame.view.you.hintsLeft).toBe(2);
  });
});

describe('disconnection and recovery', () => {
  it('announces a dropped player, keeps the match alive and restores them on reconnect', async () => {
    const { b, ca, cb, code } = await startedMatch('ludo');
    cb.socket.disconnect();
    expect(await ca.waitFor('player_disconnected')).toMatchObject({ code, seat: 1 });
    const room = await ca.waitFor('room_state', (r) => r.seats[1]?.connected === false);
    expect(room.status).toBe('playing');
    const again = await s.connect(b.token);
    const restored = await again.waitFor('game_state_update');
    expect(restored.view.yourSeat).toBe(1);
    expect((await again.waitFor('room_state')).yourSeat).toBe(1);
    expect(await ca.waitFor('player_reconnected')).toMatchObject({ seat: 1 });
    const mover = again.lastGame.view.turnSeat === 1 ? again : ca;
    const res = await mover.act(mover.lastGame.view.phase === 'roll' ? { type: 'roll' } : { type: 'move', token: mover.lastGame.view.legal[0] });
    expect(res.ok).toBe(true);
  });
  it('plays for an absent player after the grace period and hands control back', async () => {
    const { b, ca, cb } = await startedMatch('ludo');
    ca.autoplay();
    if (ca.lastGame.view.turnSeat === 0) void ca.act({ type: 'roll' });
    cb.socket.disconnect();
    await ca.waitFor('room_state', (r) => r.seats[1]?.autopilot === true);
    ca.clear();
    // the absent seat keeps taking turns
    await ca.waitFor('game_state_update', (p) => p.events.some((e: any) => e.type === 'rolled' && e.seat === 1));
    const again = await s.connect(b.token);
    const room = await again.waitFor('room_state', (r) => r.seats[1]?.autopilot === false && r.seats[1]?.connected);
    expect(room.status).toBe('playing');
  });
  it('records a walk-out as a loss while the match plays on', async () => {
    const { b, ca, cb } = await startedMatch('ludo');
    ca.autoplay();
    await cb.emit('leave_room');
    if (ca.lastGame.view.turnSeat === 0 && ca.lastGame.view.phase === 'roll') void ca.act({ type: 'roll' });
    const done = await ca.waitFor('game_finished', () => true, 25000);
    await s.ctx.rooms.flush();
    const rows = await handle.db.select().from(matchPlayers).where(eq(matchPlayers.userId, b.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ result: 'loss', xp: 0 });
    expect(done.ranking).toHaveLength(2);
  });
  it('survives a server restart: the match is restored from its snapshot', async () => {
    const h2 = await freshDb();
    const s1 = await startServer(h2);
    const [a, b] = [await s1.signup(), await s1.signup()];
    const [ca, cb] = [await s1.connect(a.token), await s1.connect(b.token)];
    const { data } = (await ca.emit('create_room', { gameType: 'color-clash', maxPlayers: 2 })) as any;
    await cb.emit('join_room', { code: data.code });
    await cb.emit('player_ready', { ready: true });
    await ca.emit('start_game');
    const before = await ca.waitFor('game_state_update');
    await s1.stop();
    expect(await h2.db.select().from(gameSnapshots)).toHaveLength(1);

    const s2 = await startServer(h2);
    expect(await s2.ctx.rooms.restore()).toBe(1);
    const back = await s2.connect(a.token);
    const after = await back.waitFor('game_state_update');
    expect(after.code).toBe(data.code);
    expect(after.version).toBeGreaterThanOrEqual(before.version);
    expect(after.view.yourSeat).toBe(0);
    expect(after.view.hand.length).toBeGreaterThanOrEqual(1);
    await s2.stop();
    await h2.close();
  });
});

describe('complete matches', () => {
  it('plays Ludo against a hard AI to the end and records the result', async () => {
    const u = await s.signup('solo');
    const c = await s.connect(u.token);
    c.autoplay();
    const created = await c.emit('create_room', { gameType: 'ludo', maxPlayers: 2, ai: ['hard'], autoStart: true });
    expect(created.ok).toBe(true);
    const done = await c.waitFor('game_finished', () => true, 25000);
    expect([0, 1]).toContain(done.winnerSeat);
    expect(done.rewards[0].xp).toBeGreaterThan(0);
    expect(done.rewards[0].points).toBe(0); // AI games never award leaderboard points
    expect(done.rewards[0].newAchievements).toContain('first-game');
    expect(c.lastGame.view.phase).toBe('finished');

    const profile = await s.api('GET', '/profile', undefined, u.token);
    expect(profile.body.user.totalGames).toBe(1);
    expect(profile.body.stats).toEqual([{ gameType: 'ludo', gamesPlayed: 1, wins: done.winnerSeat === 0 ? 1 : 0, losses: done.winnerSeat === 0 ? 0 : 1 }]);
    expect(profile.body.matches).toHaveLength(1);
    expect(profile.body.matches[0].players.map((p: any) => p.isAI).sort()).toEqual([false, true]);
    const [m] = await handle.db.select().from(matches).where(eq(matches.id, profile.body.matches[0].matchId));
    expect(m).toMatchObject({ status: 'finished', ranked: false });

    // rematch restarts immediately against the same AI
    c.clear();
    expect((await c.emit('rematch_request')).ok).toBe(true);
    const fresh = await c.waitFor('game_state_update', (p) => p.events.some((e: any) => e.type === 'game_start'));
    expect(fresh.view.players.every((p: any) => p.home < 4)).toBe(true);
  });
  it('plays Color Clash against three AI opponents to the end', async () => {
    const u = await s.signup('cards');
    const c = await s.connect(u.token);
    c.autoplay();
    await c.emit('create_room', { gameType: 'color-clash', maxPlayers: 4, ai: ['easy', 'medium', 'hard'], autoStart: true });
    const done = await c.waitFor('game_finished', () => true, 25000);
    expect(done.ranking).toHaveLength(4);
    expect(done.scores[done.winnerSeat]).toBeGreaterThanOrEqual(0);
  });
});

describe('matchmaking and leaderboards', () => {
  it('pairs players in the same queue only, and ranks the winner', async () => {
    const [a, b, x] = [await s.signup('mm'), await s.signup('mm'), await s.signup('mm')];
    const [ca, cb, cx] = [await s.connect(a.token), await s.connect(b.token), await s.connect(x.token)];
    ca.autoplay();
    cb.autoplay();
    expect((await cx.emit('queue_join', { gameType: 'color-clash', players: 2 })).ok).toBe(true);
    expect((await ca.emit('queue_join', { gameType: 'ludo', players: 2 })).ok).toBe(true);
    expect(await ca.waitFor('queue_status')).toMatchObject({ queued: true, waiting: 1 });
    expect((await cb.emit('queue_join', { gameType: 'ludo', players: 2 })).ok).toBe(true);
    const [fa, fb] = await Promise.all([ca.waitFor('match_found'), cb.waitFor('match_found')]);
    expect(fa.code).toBe(fb.code);
    expect(cx.received('match_found')).toHaveLength(0);
    expect(await ca.emit('queue_join', { gameType: 'ludo', players: 2 })).toMatchObject({ ok: false, code: 'IN_GAME' });
    const done = await ca.waitFor('game_finished', () => true, 25000);
    const winner = done.winnerSeat === 0 ? a : b;
    expect(done.rewards[done.winnerSeat].points).toBe(25);
    const board = await s.api('GET', '/leaderboard?period=weekly&game=ludo');
    expect(board.body.entries[0]).toMatchObject({ rank: 1, id: winner.id, points: 25, wins: 1 });
    expect((await s.api('GET', '/leaderboard?game=word-battle')).body.entries).toHaveLength(0);
    expect((await s.api('GET', '/leaderboard?period=never')).status).toBe(400);
  });
});
