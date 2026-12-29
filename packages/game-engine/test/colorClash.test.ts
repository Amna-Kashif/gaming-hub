import { describe, expect, it } from 'vitest';
import { type CcCard, type CcState, ccBuildDeck, ccCanPlay, ccChoosePlay, colorClash as cc, seededRng } from '../src';
import { seats, simulate } from './sim';

const NOW = 1000;
const rng = () => seededRng(5);
const card = (id: number, color: CcCard['color'], kind: CcCard['kind'], value?: number): CcCard => ({ id, color, kind, value });
function fresh(n = 3, settings: Record<string, unknown> = {}): CcState {
  const s = cc.create(seats(n), cc.parseSettings(settings), seededRng(9), NOW);
  s.turn = 0;
  s.discard = [card(900, 'coral', 'num', 5)];
  s.color = 'coral';
  return s;
}
const give = (s: CcState, pi: number, ...cards: CcCard[]) => (s.players[pi]!.hand = cards);
const ok = (r: ReturnType<typeof cc.apply>) => {
  if (!r.ok) throw new Error(r.error);
  return r;
};
const total = (s: CcState) => s.deck.length + s.discard.length + s.players.reduce((a, p) => a + p.hand.length, 0);

describe('color clash deck and dealing', () => {
  it('builds a 108-card deck with the documented composition', () => {
    const deck = ccBuildDeck();
    expect(deck).toHaveLength(108);
    expect(new Set(deck.map((c) => c.id)).size).toBe(108);
    expect(deck.filter((c) => c.kind === 'num' && c.value === 0)).toHaveLength(4);
    expect(deck.filter((c) => c.kind === 'num')).toHaveLength(76);
    for (const k of ['skip', 'reverse', 'draw2'] as const) expect(deck.filter((c) => c.kind === k)).toHaveLength(8);
    expect(deck.filter((c) => c.kind === 'wild')).toHaveLength(4);
    expect(deck.filter((c) => c.kind === 'wild4')).toHaveLength(4);
  });
  it('deals the configured hand size and opens with a number card', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = cc.create(seats(4), cc.parseSettings({ handSize: 7 }), seededRng(seed), NOW);
      expect(s.players.every((p) => p.hand.length === 7)).toBe(true);
      expect(s.discard).toHaveLength(1);
      expect(s.discard[0]!.kind).toBe('num');
      expect(s.color).toBe(s.discard[0]!.color);
      expect(total(s)).toBe(108);
    }
    expect(cc.create(seats(2), cc.parseSettings({ handSize: 5 }), rng(), NOW).players[0]!.hand).toHaveLength(5);
  });
});

describe('color clash legality', () => {
  it('matches by colour, number or symbol; wilds always fit', () => {
    const s = fresh();
    expect(ccCanPlay(s, card(1, 'coral', 'num', 9))).toBe(true);
    expect(ccCanPlay(s, card(2, 'azure', 'num', 5))).toBe(true);
    expect(ccCanPlay(s, card(3, 'azure', 'num', 6))).toBe(false);
    expect(ccCanPlay(s, card(4, 'azure', 'skip'))).toBe(false);
    expect(ccCanPlay(s, card(5, 'wild', 'wild'))).toBe(true);
    s.discard.push(card(901, 'lime', 'skip'));
    s.color = 'lime';
    expect(ccCanPlay(s, card(4, 'azure', 'skip'))).toBe(true);
  });
  it('rejects illegal, unowned and out-of-turn plays', () => {
    const s = fresh();
    give(s, 0, card(1, 'azure', 'num', 6), card(2, 'coral', 'num', 1));
    give(s, 1, card(3, 'coral', 'num', 2), card(4, 'coral', 'num', 3));
    expect(cc.apply(s, 0, { type: 'play', cardId: 1 }, rng(), NOW).ok).toBe(false);
    expect(cc.apply(s, 0, { type: 'play', cardId: 3 }, rng(), NOW).ok).toBe(false);
    expect(cc.apply(s, 1, { type: 'play', cardId: 3 }, rng(), NOW).ok).toBe(false);
    expect(cc.apply(s, 1, { type: 'draw' }, rng(), NOW).ok).toBe(false);
    expect(cc.apply(s, 0, { type: 'pass' }, rng(), NOW).ok).toBe(false);
    expect(cc.apply(s, 0, { type: 'play', cardId: 2 }, rng(), NOW).ok).toBe(true);
  });
});

describe('color clash special cards', () => {
  it('skip jumps over the next player', () => {
    const s = fresh(3);
    give(s, 0, card(1, 'coral', 'skip'), card(2, 'coral', 'num', 1), card(3, 'lime', 'num', 1));
    expect(ok(cc.apply(s, 0, { type: 'play', cardId: 1 }, rng(), NOW)).state.turn).toBe(2);
  });
  it('reverse flips direction with 3+ players and acts as a skip with 2', () => {
    const s = fresh(3);
    give(s, 0, card(1, 'coral', 'reverse'), card(2, 'coral', 'num', 1), card(3, 'lime', 'num', 1));
    const r = ok(cc.apply(s, 0, { type: 'play', cardId: 1 }, rng(), NOW)).state;
    expect(r.dir).toBe(-1);
    expect(r.turn).toBe(2);
    const d = fresh(2);
    give(d, 0, card(1, 'coral', 'reverse'), card(2, 'coral', 'num', 1), card(3, 'lime', 'num', 1));
    expect(ok(cc.apply(d, 0, { type: 'play', cardId: 1 }, rng(), NOW)).state.turn).toBe(0);
  });
  it('draw two makes the next player draw two and lose the turn', () => {
    const s = fresh(3);
    give(s, 0, card(1, 'coral', 'draw2'), card(2, 'coral', 'num', 1), card(3, 'lime', 'num', 1));
    const before = s.players[1]!.hand.length;
    const r = ok(cc.apply(s, 0, { type: 'play', cardId: 1 }, rng(), NOW)).state;
    expect(r.players[1]!.hand.length).toBe(before + 2);
    expect(r.turn).toBe(2);
    expect(total(r)).toBe(total(s));
  });
  it('wild needs a colour and sets it', () => {
    const s = fresh(3);
    give(s, 0, card(1, 'wild', 'wild'), card(2, 'coral', 'num', 1), card(3, 'lime', 'num', 1));
    expect(cc.apply(s, 0, { type: 'play', cardId: 1 }, rng(), NOW).ok).toBe(false);
    expect(cc.apply(s, 0, { type: 'play', cardId: 1, color: 'purple' }, rng(), NOW).ok).toBe(false);
    const r = ok(cc.apply(s, 0, { type: 'play', cardId: 1, color: 'lime' }, rng(), NOW)).state;
    expect(r.color).toBe('lime');
    expect(r.turn).toBe(1);
  });
  it('wild draw four makes the next player draw four and lose the turn', () => {
    const s = fresh(3);
    give(s, 0, card(1, 'wild', 'wild4'), card(2, 'coral', 'num', 1), card(3, 'lime', 'num', 1));
    const before = s.players[1]!.hand.length;
    const r = ok(cc.apply(s, 0, { type: 'play', cardId: 1, color: 'amber' }, rng(), NOW)).state;
    expect(r.players[1]!.hand.length).toBe(before + 4);
    expect(r.color).toBe('amber');
    expect(r.turn).toBe(2);
  });
  it('stacking (when enabled) passes the accumulated penalty on', () => {
    const s = fresh(3, { stacking: true });
    give(s, 0, card(1, 'coral', 'draw2'), card(2, 'coral', 'num', 1), card(3, 'lime', 'num', 1));
    give(s, 1, card(4, 'azure', 'draw2'), card(5, 'coral', 'num', 1), card(6, 'lime', 'num', 1));
    let r = ok(cc.apply(s, 0, { type: 'play', cardId: 1 }, rng(), NOW)).state;
    expect(r.turn).toBe(1);
    expect(r.pendingDraw).toBe(2);
    expect(cc.apply(r, 1, { type: 'play', cardId: 5 }, rng(), NOW).ok).toBe(false); // must answer or draw
    r = ok(cc.apply(r, 1, { type: 'play', cardId: 4 }, rng(), NOW)).state;
    expect(r.pendingDraw).toBe(4);
    const before = r.players[2]!.hand.length;
    r = ok(cc.apply(r, 2, { type: 'draw' }, rng(), NOW)).state;
    expect(r.players[2]!.hand.length).toBe(before + 4);
    expect(r.pendingDraw).toBe(0);
    expect(r.turn).toBe(0);
  });
});

describe('color clash drawing', () => {
  it('lets the player play the drawn card or pass', () => {
    const s = fresh(3);
    give(s, 0, card(1, 'azure', 'num', 6), card(2, 'azure', 'num', 7));
    s.deck.push(card(50, 'coral', 'num', 2));
    const r = ok(cc.apply(s, 0, { type: 'draw' }, rng(), NOW)).state;
    expect(r.phase).toBe('drawn');
    expect(r.turn).toBe(0);
    expect(cc.apply(r, 0, { type: 'draw' }, rng(), NOW).ok).toBe(false);
    expect(cc.view(r, 0).playable).toEqual([50]);
    expect(ok(cc.apply(r, 0, { type: 'pass' }, rng(), NOW)).state.turn).toBe(1);
    expect(ok(cc.apply(r, 0, { type: 'play', cardId: 50 }, rng(), NOW)).state.turn).toBe(1);
  });
  it('ends the turn when the drawn card does not fit', () => {
    const s = fresh(3);
    give(s, 0, card(1, 'azure', 'num', 6), card(2, 'azure', 'num', 7));
    s.deck.push(card(50, 'lime', 'num', 2));
    const r = ok(cc.apply(s, 0, { type: 'draw' }, rng(), NOW)).state;
    expect(r.turn).toBe(1);
    expect(r.lacks[0]).toContain('coral');
  });
  it('reshuffles the discard pile when the deck runs out', () => {
    const s = fresh(2);
    give(s, 0, card(1, 'azure', 'num', 6), card(2, 'azure', 'num', 7));
    s.discard = [card(60, 'lime', 'num', 1), card(61, 'lime', 'num', 2), card(900, 'coral', 'num', 5)];
    s.deck = [];
    const r = ok(cc.apply(s, 0, { type: 'draw' }, rng(), NOW)).state;
    expect(r.players[0]!.hand).toHaveLength(3);
    expect(r.discard).toHaveLength(1);
    expect(r.deck).toHaveLength(1);
  });
});

describe('color clash last card and winning', () => {
  it('an uncalled last card can be caught for a two-card penalty', () => {
    const s = fresh(3);
    give(s, 0, card(1, 'coral', 'num', 1), card(2, 'lime', 'num', 1));
    let r = ok(cc.apply(s, 0, { type: 'play', cardId: 1 }, rng(), NOW)).state;
    expect(r.vulnerable).toBe(0);
    expect(cc.apply(r, 0, { type: 'catch', target: 0 }, rng(), NOW).ok).toBe(false);
    r = ok(cc.apply(r, 2, { type: 'catch', target: 0 }, rng(), NOW)).state;
    expect(r.players[0]!.hand).toHaveLength(3);
    expect(r.vulnerable).toBeNull();
  });
  it('a called last card is safe, and a late call closes the window', () => {
    const s = fresh(3);
    give(s, 0, card(1, 'coral', 'num', 1), card(2, 'lime', 'num', 1));
    const called = ok(cc.apply(s, 0, { type: 'play', cardId: 1, declare: true }, rng(), NOW)).state;
    expect(called.vulnerable).toBeNull();
    expect(cc.apply(called, 1, { type: 'catch', target: 0 }, rng(), NOW).ok).toBe(false);
    let late = ok(cc.apply(s, 0, { type: 'play', cardId: 1 }, rng(), NOW)).state;
    late = ok(cc.apply(late, 0, { type: 'declare' }, rng(), NOW)).state;
    expect(cc.apply(late, 1, { type: 'catch', target: 0 }, rng(), NOW).ok).toBe(false);
  });
  it('the catch window closes once the next player acts', () => {
    const s = fresh(3);
    give(s, 0, card(1, 'coral', 'num', 1), card(2, 'lime', 'num', 1));
    give(s, 1, card(3, 'coral', 'num', 2), card(4, 'coral', 'num', 3), card(5, 'coral', 'num', 4));
    let r = ok(cc.apply(s, 0, { type: 'play', cardId: 1 }, rng(), NOW)).state;
    r = ok(cc.apply(r, 1, { type: 'play', cardId: 3 }, rng(), NOW)).state;
    expect(cc.apply(r, 2, { type: 'catch', target: 0 }, rng(), NOW).ok).toBe(false);
  });
  it('emptying the hand wins and scores the opponents’ cards', () => {
    const s = fresh(2);
    give(s, 0, card(1, 'coral', 'num', 1));
    give(s, 1, card(2, 'lime', 'num', 7), card(3, 'wild', 'wild'), card(4, 'azure', 'skip'));
    const r = ok(cc.apply(s, 0, { type: 'play', cardId: 1 }, rng(), NOW)).state;
    expect(r.phase).toBe('finished');
    expect(cc.result(r)).toEqual({ winner: 0, ranking: [0, 1], scores: { 0: 77, 1: -77 } });
    expect(cc.apply(r, 1, { type: 'draw' }, rng(), NOW).ok).toBe(false);
  });
});

describe('color clash information hiding', () => {
  it('never sends another player’s hand or the deck order', () => {
    const s = cc.create(seats(3), cc.parseSettings({}), seededRng(3), NOW);
    const v = cc.view(s, 1);
    expect(v.hand.map((c) => c.id).sort()).toEqual(s.players[1]!.hand.map((c) => c.id).sort());
    const json = JSON.stringify(v);
    expect(json).not.toContain('"deck"');
    const foreign = [...s.players[0]!.hand, ...s.players[2]!.hand, ...s.deck].map((c) => c.id);
    const visible = new Set([...v.hand.map((c) => c.id), v.top.id]);
    expect(foreign.some((id) => visible.has(id))).toBe(false);
    expect(v.players).toEqual(s.players.map((p) => ({ seat: p.seat, cardCount: p.hand.length, declared: false })));
    expect(cc.view(s, null).hand).toEqual([]);
  });
});

describe('color clash AI', () => {
  it('only ever proposes legal plays', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = cc.create(seats(3), cc.parseSettings({}), seededRng(seed), NOW);
      for (const d of ['easy', 'medium', 'hard'] as const) {
        const choice = ccChoosePlay(s, s.turn, d, seededRng(seed));
        if (choice) {
          expect(ccCanPlay(s, choice.card)).toBe(true);
          if (choice.card.color === 'wild') expect(choice.color).toBeDefined();
        }
      }
    }
  });
  it('hard attacks a player who is about to go out and picks its strongest colour', () => {
    const s = fresh(3);
    give(s, 0, card(1, 'coral', 'num', 9), card(2, 'coral', 'draw2'), card(3, 'azure', 'num', 1), card(4, 'azure', 'num', 2));
    give(s, 1, card(5, 'lime', 'num', 1));
    expect(ccChoosePlay(s, 0, 'hard', rng())!.card.id).toBe(2);
    give(s, 0, card(1, 'wild', 'wild'), card(3, 'azure', 'num', 1), card(4, 'azure', 'num', 2), card(6, 'lime', 'num', 2));
    s.color = 'amber';
    s.discard = [card(900, 'amber', 'num', 8)];
    expect(ccChoosePlay(s, 0, 'hard', rng())).toMatchObject({ color: 'azure' });
  });
  it('plays complete legal games while conserving all 108 cards', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const n = 2 + (seed % 3);
      const out = simulate(cc, n, ['easy', 'medium', 'hard', 'hard'], seed, (s) => expect(total(s)).toBe(108));
      expect(out.rejected).toBe(0);
      expect(out.state.players.find((p) => p.seat === out.result.winner)!.hand).toHaveLength(0);
    }
  });
  it('hard beats easy clearly more often than not', () => {
    let hardWins = 0;
    const games = 80;
    for (let seed = 200; seed < 200 + games; seed++) {
      const out = simulate(cc, 2, seed % 2 ? ['hard', 'easy'] : ['easy', 'hard'], seed);
      if (out.result.winner === (seed % 2 ? 0 : 1)) hardWins++;
    }
    expect(hardWins / games).toBeGreaterThan(0.55);
  });
});
