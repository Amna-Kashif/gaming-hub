import { describe, expect, it } from 'vitest';
import { LUDO_HOME, LUDO_SAFE_CELLS, LUDO_TRACK_COORDS, type LudoState, ludo, ludoAbsCell, ludoChooseMove, ludoLegalMoves, seededRng } from '../src';
import { diceRng, seats, simulate } from './sim';

const NOW = 1000;
function fresh(n = 2, settings: Record<string, unknown> = {}): LudoState {
  const s = ludo.create(seats(n), ludo.parseSettings(settings), seededRng(1), NOW);
  s.turn = 0;
  return s;
}
const ok = (r: ReturnType<typeof ludo.apply>) => {
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe('ludo setup', () => {
  it('places every token in the yard and assigns opposite colours for two players', () => {
    const s = fresh(2);
    expect(s.players.map((p) => p.color)).toEqual([0, 2]);
    expect(s.players.every((p) => p.tokens.every((t) => t === -1))).toBe(true);
    expect(fresh(4).players.map((p) => p.color)).toEqual([0, 1, 2, 3]);
  });
  it('rejects invalid settings', () => {
    expect(() => ludo.parseSettings({ turnSeconds: 1 })).toThrow();
    expect(() => ludo.parseSettings({ releaseOn: 'never' })).toThrow();
  });
  it('has a 52-cell loop of adjacent, unique cells', () => {
    expect(LUDO_TRACK_COORDS).toHaveLength(52);
    expect(new Set(LUDO_TRACK_COORDS.map((c) => c.join(','))).size).toBe(52);
    LUDO_TRACK_COORDS.forEach(([x, y], i) => {
      const [nx, ny] = LUDO_TRACK_COORDS[(i + 1) % 52]!;
      expect(Math.max(Math.abs(nx - x), Math.abs(ny - y))).toBe(1);
    });
  });
});

describe('ludo dice', () => {
  it('rolls only 1–6 and produces every face', () => {
    const rng = seededRng(42);
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const r = ok(ludo.apply(fresh(), 0, { type: 'roll' }, rng, NOW));
      const dice = (r.events.find((e) => e.type === 'rolled') as any).dice as number;
      expect(dice).toBeGreaterThanOrEqual(1);
      expect(dice).toBeLessThanOrEqual(6);
      seen.add(dice);
    }
    expect(seen.size).toBe(6);
  });
  it('passes the turn when no token can move', () => {
    const r = ok(ludo.apply(fresh(), 0, { type: 'roll' }, diceRng(3), NOW));
    expect(r.state.turn).toBe(1);
    expect(r.state.phase).toBe('roll');
    expect(r.events.some((e) => e.type === 'no_move')).toBe(true);
  });
  it('forfeits the turn on three consecutive sixes', () => {
    let s = fresh();
    s = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(6), NOW)).state;
    s = ok(ludo.apply(s, 0, { type: 'move', token: 0 }, diceRng(), NOW)).state;
    s = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(6), NOW)).state;
    s = ok(ludo.apply(s, 0, { type: 'move', token: 0 }, diceRng(), NOW)).state;
    expect(s.turn).toBe(0);
    const r = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(6), NOW));
    expect(r.events.some((e) => e.type === 'three_sixes')).toBe(true);
    expect(r.state.turn).toBe(1);
    expect(r.state.players[0]!.tokens[0]).toBe(6);
  });
});

describe('ludo six streak', () => {
  it('only counts consecutive sixes', () => {
    let s = fresh();
    s = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(6), NOW)).state;
    expect(s.sixes).toBe(1);
    s = ok(ludo.apply(s, 0, { type: 'move', token: 0 }, diceRng(), NOW)).state;
    s = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(2), NOW)).state; // extra roll, not a six
    expect(s.phase).toBe('move');
    expect(s.sixes).toBe(0);
  });
});

describe('ludo movement', () => {
  it('needs a six to leave the yard, then grants an extra roll', () => {
    let s = ok(ludo.apply(fresh(), 0, { type: 'roll' }, diceRng(6), NOW)).state;
    expect(s.phase).toBe('move');
    expect(s.legal).toEqual([0, 1, 2, 3]);
    s = ok(ludo.apply(s, 0, { type: 'move', token: 2 }, diceRng(), NOW)).state;
    expect(s.players[0]!.tokens).toEqual([-1, -1, 0, -1]);
    expect(s.turn).toBe(0);
    expect(s.phase).toBe('roll');
  });
  it('supports the one-or-six release variant', () => {
    const s = fresh(2, { releaseOn: 'one-or-six' });
    expect(ludoLegalMoves(s, 0, 1)).toEqual([0, 1, 2, 3]);
    expect(ludoLegalMoves(fresh(), 0, 1)).toEqual([]);
  });
  it('moves by exactly the rolled amount and passes the turn', () => {
    const s = fresh();
    s.players[0]!.tokens = [10, -1, -1, -1];
    const r = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(4), NOW));
    expect(r.state.legal).toEqual([0]);
    const m = ok(ludo.apply(r.state, 0, { type: 'move', token: 0 }, diceRng(), NOW));
    expect(m.state.players[0]!.tokens[0]).toBe(14);
    expect(m.state.turn).toBe(1);
  });
  it('requires an exact roll to reach home', () => {
    const s = fresh();
    s.players[0]!.tokens = [54, -1, -1, -1];
    expect(ludoLegalMoves(s, 0, 3)).toEqual([]);
    expect(ludoLegalMoves(s, 0, 2)).toEqual([0]);
  });
  it('rejects out-of-turn and out-of-phase actions', () => {
    const s = fresh();
    expect(ludo.apply(s, 1, { type: 'roll' }, diceRng(1), NOW).ok).toBe(false);
    expect(ludo.apply(s, 0, { type: 'move', token: 0 }, diceRng(1), NOW).ok).toBe(false);
    const rolled = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(6), NOW)).state;
    expect(ludo.apply(rolled, 0, { type: 'roll' }, diceRng(6), NOW).ok).toBe(false);
    expect(ludo.apply(rolled, 0, { type: 'move', token: 9 }, diceRng(), NOW).ok).toBe(false);
    expect(ludo.apply(rolled, 0, { type: 'cheat' }, diceRng(), NOW).ok).toBe(false);
  });
});

describe('ludo captures and safe cells', () => {
  // seat 0 = red (offset 0), seat 1 = yellow (offset 26)
  it('captures an opponent on an open cell and grants an extra roll', () => {
    const s = fresh();
    s.players[0]!.tokens = [27, -1, -1, -1]; // abs 27
    s.players[1]!.tokens = [4, -1, -1, -1]; // abs 30
    const r = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(3), NOW));
    const m = ok(ludo.apply(r.state, 0, { type: 'move', token: 0 }, diceRng(), NOW));
    expect(m.state.players[1]!.tokens[0]).toBe(-1);
    expect(m.events.some((e) => e.type === 'captured')).toBe(true);
    expect(m.state.turn).toBe(0);
  });
  it('never captures on a safe cell', () => {
    expect(LUDO_SAFE_CELLS).toEqual([0, 8, 13, 21, 26, 34, 39, 47]);
    const s = fresh();
    s.players[0]!.tokens = [31, -1, -1, -1];
    s.players[1]!.tokens = [8, -1, -1, -1]; // abs 34 = star
    expect(ludoAbsCell(2, 8)).toBe(34);
    const r = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(3), NOW));
    const m = ok(ludo.apply(r.state, 0, { type: 'move', token: 0 }, diceRng(), NOW));
    expect(m.state.players[1]!.tokens[0]).toBe(8);
    expect(m.state.players[0]!.tokens[0]).toBe(34);
    expect(m.state.turn).toBe(1);
  });
  it('tokens in a home column cannot be captured', () => {
    const s = fresh();
    s.players[0]!.tokens = [52, -1, -1, -1];
    expect(ludoAbsCell(0, 52)).toBeNull();
  });
  it('honours the optional block rule', () => {
    const s = fresh(2, { blocks: true });
    s.players[0]!.tokens = [27, -1, -1, -1];
    s.players[1]!.tokens = [4, 4, -1, -1];
    expect(ludoLegalMoves(s, 0, 3)).toEqual([]);
    expect(ludoLegalMoves(s, 0, 4)).toEqual([0]);
  });
});

describe('ludo winning', () => {
  it('ends the game when the fourth token reaches home', () => {
    const s = fresh();
    s.players[0]!.tokens = [LUDO_HOME, LUDO_HOME, LUDO_HOME, 55];
    const r = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(1), NOW));
    const m = ok(ludo.apply(r.state, 0, { type: 'move', token: 3 }, diceRng(), NOW));
    expect(m.state.phase).toBe('finished');
    expect(ludo.result(m.state)).toMatchObject({ winner: 0, ranking: [0, 1] });
    expect(ludo.apply(m.state, 1, { type: 'roll' }, diceRng(1), NOW).ok).toBe(false);
    expect(ludo.deadline(m.state)).toBeNull();
  });
  it('auto-plays on timeout', () => {
    const s = fresh();
    const t = ludo.timeout(s, diceRng(6), NOW + 30000);
    expect(t.state.phase).toBe('move');
    const t2 = ludo.timeout(t.state, diceRng(), NOW + 60000);
    expect(t2.state.players[0]!.tokens.filter((p) => p === 0)).toHaveLength(1);
  });
});

describe('ludo AI', () => {
  it('medium and hard take an available capture', () => {
    for (const d of ['medium', 'hard'] as const) {
      const s = fresh();
      s.players[0]!.tokens = [27, 5, -1, -1];
      s.players[1]!.tokens = [4, -1, -1, -1];
      const rolled = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(3), NOW)).state;
      expect(ludoChooseMove(rolled, 0, d, seededRng(3))).toBe(0);
    }
  });
  it('hard avoids stepping into danger when a safe alternative exists', () => {
    const s = fresh();
    // token 0 can move to abs 10 right in front of an opponent; token 1 can reach the star at abs 8
    s.players[0]!.tokens = [7, 5, -1, -1];
    s.players[1]!.tokens = [33, -1, -1, -1]; // abs 7, threatens cells 8..13 (8 and 13 are safe)
    const rolled = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(3), NOW)).state;
    expect(ludoChooseMove(rolled, 0, 'hard', seededRng(3))).toBe(1);
  });
  it('brings a token home rather than making plain progress', () => {
    for (const d of ['medium', 'hard'] as const) {
      const s = fresh();
      s.players[0]!.tokens = [20, 53, -1, -1];
      const rolled = ok(ludo.apply(s, 0, { type: 'roll' }, diceRng(3), NOW)).state;
      expect(ludoChooseMove(rolled, 0, d, seededRng(3))).toBe(1);
    }
  });
  it('plays complete legal games at every difficulty and player count', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const n = 2 + (seed % 3);
      const out = simulate(ludo, n, ['easy', 'medium', 'hard', 'hard'], seed, (s) => {
        for (const p of s.players) for (const t of p.tokens) expect(t >= -1 && t <= LUDO_HOME).toBe(true);
      });
      expect(out.rejected).toBe(0);
      expect(out.result.winner).not.toBeNull();
      expect(out.result.ranking).toHaveLength(n);
    }
  });
  it('hard beats easy clearly more often than not', () => {
    let hardWins = 0;
    const games = 60;
    for (let seed = 100; seed < 100 + games; seed++) {
      const out = simulate(ludo, 2, seed % 2 ? ['hard', 'easy'] : ['easy', 'hard'], seed);
      if (out.result.winner === (seed % 2 ? 0 : 1)) hardWins++;
    }
    expect(hardWins / games).toBeGreaterThan(0.6);
  });
});
