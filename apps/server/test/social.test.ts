import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, matches, reports, userProfiles } from '@playverse/database';
import { dailyChallenges, dayKey } from '@playverse/shared';
import { cleanChatText } from '../src/realtime/moderation';
import { challengeGain, ratingDeltas } from '../src/results';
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

async function lobby(gameType = 'ludo') {
  const [a, b] = [await s.signup('ca'), await s.signup('cb')];
  const [ca, cb] = [await s.connect(a.token), await s.connect(b.token)];
  const { data } = (await ca.emit('create_room', { gameType, maxPlayers: 2 })) as any;
  expect((await cb.emit('join_room', { code: data.code })).ok).toBe(true);
  return { a, b, ca, cb, code: data.code as string };
}

describe('chat, quick chat and reactions', () => {
  it('delivers messages to the room, masks abuse and keeps history for reconnects', async () => {
    const { b, ca, cb, code } = await lobby();
    expect((await ca.emit('chat_send', { text: '  hello   there  ' })).ok).toBe(true);
    const m = await cb.waitFor('chat_message');
    expect(m).toMatchObject({ code, message: { kind: 'text', text: 'hello there', seat: 0 } });
    expect((await cb.emit('chat_send', { text: 'you are a bitch' })).ok).toBe(true);
    expect((await ca.waitFor('chat_message', (p) => p.message.seat === 1)).message.text).toBe('you are a b****');
    expect((await ca.emit('chat_quick', { id: 1 })).ok).toBe(true);
    expect((await cb.waitFor('chat_message', (p) => p.message.kind === 'quick')).message.text).toBe('Nice move!');
    expect(await ca.emit('chat_quick', { id: 99 })).toMatchObject({ ok: false, code: 'BAD_REQUEST' });
    expect(await ca.emit('chat_send', { text: 'x'.repeat(201) })).toMatchObject({ ok: false, code: 'BAD_REQUEST' });
    expect((await cb.emit('reaction_send', { emote: 'clap' })).ok).toBe(true);
    expect(await ca.waitFor('reaction')).toMatchObject({ seat: 1, emote: 'clap' });
    expect(await ca.emit('reaction_send', { emote: 'bomb' })).toMatchObject({ ok: false });

    cb.socket.disconnect();
    const again = await s.connect(b.token);
    const history = await again.waitFor('chat_history');
    expect(history.messages.map((x: any) => x.text)).toEqual(['hello there', 'you are a b****', 'Nice move!']);
  });
  it('rate-limits chat and keeps outsiders out', async () => {
    const { ca } = await lobby();
    const results = [];
    for (let i = 0; i < 8; i++) results.push(await ca.emit('chat_send', { text: `spam ${i}` }));
    expect(results.filter((r) => r.ok)).toHaveLength(6);
    expect(results[7]).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
    const outsider = await s.connect((await s.signup('out')).token);
    expect(await outsider.emit('chat_send', { text: 'hi' })).toMatchObject({ ok: false, code: 'NOT_IN_ROOM' });
    await sleep(50);
    expect(outsider.received('chat_message')).toHaveLength(0);
  });
  it('cleans text without touching innocent words', () => {
    expect(cleanChatText('class assassin\u202e shitty')).toBe('class assassin shitty');
    expect(cleanChatText('holy shit!')).toBe('holy s***!');
  });
});

describe('privacy, blocking and reporting', () => {
  it('honours chat and friend-request preferences', async () => {
    const { a, b, ca, cb } = await lobby();
    expect((await s.api('GET', '/settings', undefined, a.token)).body.settings).toMatchObject({ chatEnabled: true, friendRequests: 'everyone', favoriteGames: [] });
    const patched = await s.api('PATCH', '/settings', { chatEnabled: false, friendRequests: 'nobody', favoriteGames: ['ludo', 'ludo'] }, a.token);
    expect(patched.body.settings).toMatchObject({ chatEnabled: false, friendRequests: 'nobody', favoriteGames: ['ludo'], gameInvites: 'friends' });
    expect((await s.api('PATCH', '/settings', { favoriteGames: ['chess'] }, a.token)).status).toBe(400);
    expect(await ca.emit('chat_send', { text: 'hi' })).toMatchObject({ ok: false, code: 'CHAT_DISABLED' });
    ca.clear();
    expect((await cb.emit('chat_send', { text: 'anyone?' })).ok).toBe(true);
    await sleep(60);
    expect(ca.received('chat_message')).toHaveLength(0); // chat off = nothing shown either
    expect((await s.api('POST', '/friends/request', { userId: a.id }, b.token)).status).toBe(403);
  });
  it('blocking cuts friendship, chat, search, requests and room access', async () => {
    const [a, b] = [await s.signup('bl'), await s.signup('bl')];
    await s.api('POST', '/friends/request', { userId: b.id }, a.token);
    const incoming = (await s.api('GET', '/friends', undefined, b.token)).body.incoming;
    await s.api('POST', `/friends/requests/${incoming[0].requestId}/accept`, {}, b.token);
    const [ca, cb] = [await s.connect(a.token), await s.connect(b.token)];
    const { data } = (await ca.emit('create_room', { gameType: 'ludo', maxPlayers: 2 })) as any;
    await cb.emit('join_room', { code: data.code });

    expect((await s.api('POST', '/blocks', { userId: a.id }, a.token)).status).toBe(400);
    expect((await s.api('POST', '/blocks', { userId: b.id }, a.token)).status).toBe(201);
    expect((await s.api('GET', '/blocks', undefined, a.token)).body.blocked.map((x: any) => x.id)).toEqual([b.id]);
    expect((await s.api('GET', '/friends', undefined, a.token)).body.friends).toHaveLength(0);
    expect((await s.api('POST', '/friends/request', { userId: a.id }, b.token)).status).toBe(403);
    expect((await s.api('GET', `/users/search?q=${a.username.slice(0, 8)}`, undefined, b.token)).body.users.some((u: any) => u.id === a.id)).toBe(false);

    ca.clear();
    expect((await cb.emit('chat_send', { text: 'can you hear me' })).ok).toBe(true);
    await sleep(60);
    expect(ca.received('chat_message')).toHaveLength(0);

    await cb.emit('leave_room');
    expect(await cb.emit('join_room', { code: data.code })).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    expect((await s.api('DELETE', `/blocks/${b.id}`, undefined, a.token)).status).toBe(200);
    expect((await cb.emit('join_room', { code: data.code })).ok).toBe(true);
  });
  it('stores reports with server-side chat evidence', async () => {
    const { a, b, ca, cb, code } = await lobby();
    await cb.emit('chat_send', { text: 'rude words here' });
    await ca.waitFor('chat_message');
    expect((await s.api('POST', '/reports', { userId: a.id, reason: 'other' }, a.token)).status).toBe(400);
    expect((await s.api('POST', '/reports', { userId: b.id, reason: 'nonsense' }, a.token)).status).toBe(400);
    expect((await s.api('POST', '/reports', { userId: b.id, reason: 'abusive-chat', details: 'see chat' }, a.token)).status).toBe(201);
    const [row] = await handle.db.select().from(reports).where(eq(reports.reportedId, b.id));
    expect(row).toMatchObject({ reporterId: a.id, reason: 'abusive-chat', roomCode: code, status: 'open' });
    expect((row!.evidence as any[]).map((e) => e.text)).toEqual(['rude words here']);
  });
});

describe('host controls after the start', () => {
  it('lets the host end a private match without recording a result', async () => {
    const { a, ca, cb } = await lobby();
    await cb.emit('player_ready', { ready: true });
    await ca.emit('start_game');
    await ca.waitFor('game_state_update');
    expect(await cb.emit('end_match')).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    expect((await ca.emit('end_match')).ok).toBe(true);
    expect((await cb.waitFor('room_state', (r) => r.status === 'lobby' && r.seats.length === 2)).seats[1].ready).toBe(false);
    await s.ctx.rooms.flush();
    const rows = await handle.db.select().from(matches);
    expect(rows.some((m) => m.status === 'abandoned')).toBe(true);
    expect((await s.api('GET', '/profile', undefined, a.token)).body.user.totalGames).toBe(0);
  });
  it('returns everyone to the lobby after a finished match', async () => {
    const u = await s.signup('rl');
    const c = await s.connect(u.token);
    c.autoplay();
    await c.emit('create_room', { gameType: 'color-clash', maxPlayers: 2, ai: ['easy'], autoStart: true });
    await c.waitFor('game_finished', () => true, 25000);
    expect((await c.emit('return_to_lobby')).ok).toBe(true);
    const room = await c.waitFor('room_state', (r) => r.status === 'lobby');
    expect(room.seats).toHaveLength(2);
    expect(await c.emit('return_to_lobby')).toMatchObject({ ok: false, code: 'NOT_FINISHED' });
  });
});

describe('progression', () => {
  it('computes zero-sum-ish rating changes that reward upsets', () => {
    const even = ratingDeltas([{ seat: 0, rating: 1000, placement: 1 }, { seat: 1, rating: 1000, placement: 2 }]);
    expect(even).toEqual({ 0: 16, 1: -16 });
    const upset = ratingDeltas([{ seat: 0, rating: 1000, placement: 1 }, { seat: 1, rating: 1400, placement: 2 }]);
    expect(upset[0]).toBeGreaterThan(even[0]!);
    const four = ratingDeltas([1, 2, 3, 4].map((p, i) => ({ seat: i, rating: 1000, placement: p })));
    expect(four[0]).toBeGreaterThan(four[1]!);
    expect(four[3]).toBeLessThan(0);
    expect(Object.values(four).reduce((x, y) => x + y, 0)).toBe(0);
  });
  it('advances daily challenges from server-recorded results and awards their XP once', async () => {
    const u = await s.signup('dc');
    const c = await s.connect(u.token);
    c.autoplay();
    const before = (await s.api('GET', '/challenges', undefined, u.token)).body;
    expect(before.challenges).toHaveLength(3);
    expect(before.challenges.every((x: any) => x.progress === 0 && !x.completed)).toBe(true);
    expect((await s.api('GET', '/challenges/today')).body.challenges.map((x: any) => x.id)).toEqual(before.challenges.map((x: any) => x.id));

    await c.emit('create_room', { gameType: 'color-clash', maxPlayers: 2, ai: ['easy'], autoStart: true });
    const done = await c.waitFor('game_finished', () => true, 25000);
    const won = done.winnerSeat === 0;
    const defs = dailyChallenges(dayKey());
    const after = (await s.api('GET', '/challenges', undefined, u.token)).body.challenges;
    let bonus = 0;
    for (const def of defs) {
      const expected = Math.min(def.goal, challengeGain(def, 'color-clash', won, 0));
      const row = after.find((x: any) => x.id === def.id);
      expect(row.progress).toBe(expected);
      expect(row.completed).toBe(expected >= def.goal);
      if (expected >= def.goal) bonus += def.xp;
    }
    expect(done.rewards[0].xp).toBe((won ? 60 : 20) + bonus);
    expect(done.rewards[0].challengesCompleted).toHaveLength(defs.filter((d) => Math.min(d.goal, challengeGain(d, 'color-clash', won, 0)) >= d.goal).length);
    const profile = (await s.api('GET', '/profile', undefined, u.token)).body;
    expect(profile.user.xp).toBe(done.rewards[0].xp);
    expect(profile.winStreak).toBe(won ? 1 : 0);
    expect(profile.rating).toBe(1000); // AI games never move the rating
  });
  it('picks three distinct challenges per day, the same for everyone', () => {
    for (const day of ['2026-01-01', '2026-06-15', '2026-12-21', '2027-02-28']) {
      const set = dailyChallenges(day);
      expect(set).toHaveLength(3);
      expect(new Set(set.map((x) => x.id)).size).toBe(3);
      expect(dailyChallenges(day)).toEqual(set);
    }
  });
});

describe('skill-aware matchmaking', () => {
  it('seats similar ratings together, keeps far ratings apart, and reports real activity', async () => {
    const [low, high, near] = [await s.signup('lo'), await s.signup('hi'), await s.signup('nr')];
    await handle.db.update(userProfiles).set({ rating: 1700 }).where(eq(userProfiles.userId, high.id));
    await handle.db.update(userProfiles).set({ rating: 1040 }).where(eq(userProfiles.userId, near.id));
    const [cl, ch, cn] = [await s.connect(low.token), await s.connect(high.token), await s.connect(near.token)];
    expect((await cl.emit('queue_join', { gameType: 'word-battle', players: 2, skill: 'similar' })).ok).toBe(true);
    expect((await ch.emit('queue_join', { gameType: 'word-battle', players: 2, skill: 'similar' })).ok).toBe(true);
    await sleep(120);
    expect(cl.received('match_found')).toHaveLength(0);
    expect((await ch.waitFor('queue_status', (q) => q.waiting === 2)).skill).toBe('similar');
    const games = (await s.api('GET', '/games')).body.games;
    expect(games.find((g: any) => g.id === 'word-battle').activity.searching).toBe(2);

    expect((await cn.emit('queue_join', { gameType: 'word-battle', players: 2, skill: 'any' })).ok).toBe(true);
    const [fl, fn] = await Promise.all([cl.waitFor('match_found'), cn.waitFor('match_found')]);
    expect(fl.code).toBe(fn.code);
    expect(ch.received('match_found')).toHaveLength(0);
    const live = (await s.api('GET', '/games')).body.games.find((g: any) => g.id === 'word-battle').activity;
    expect(live).toEqual({ playing: 2, searching: 1 });
    await ch.emit('queue_leave');
  });
  it('moves ratings after a ranked match', async () => {
    const [a, b] = [await s.signup('ra'), await s.signup('rb')];
    const [ca, cb] = [await s.connect(a.token), await s.connect(b.token)];
    ca.autoplay();
    cb.autoplay();
    await ca.emit('queue_join', { gameType: 'color-clash', players: 2 });
    await cb.emit('queue_join', { gameType: 'color-clash', players: 2 });
    const done = await ca.waitFor('game_finished', () => true, 25000);
    expect(done.rewards[done.winnerSeat].ratingDelta).toBe(16);
    const winner = done.winnerSeat === 0 ? a : b;
    const loser = winner === a ? b : a;
    expect((await s.api('GET', '/profile', undefined, winner.token)).body.rating).toBe(1016);
    expect((await s.api('GET', '/profile', undefined, loser.token)).body.rating).toBe(984);
  });
});
