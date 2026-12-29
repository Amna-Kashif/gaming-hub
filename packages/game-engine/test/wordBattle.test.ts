import { describe, expect, it } from 'vitest';
import { WB_REVEAL_MS, WORD_BANK, type WbState, seededRng, wbIsCorrect, wbNormalize, wbScore, wordBattle as wb } from '../src';
import { seats, simulate } from './sim';

const NOW = 1_000_000;
const rng = () => seededRng(11);
const fresh = (n = 2, settings: Record<string, unknown> = {}, seed = 4): WbState => wb.create(seats(n), wb.parseSettings(settings), seededRng(seed), NOW);
const ok = (r: ReturnType<typeof wb.apply>) => {
  if (!r.ok) throw new Error(r.error);
  return r;
};
const answer = (s: WbState) => s.challenges[s.round]!.word;

describe('word bank', () => {
  it('is structured, unique and never gives the answer away', () => {
    expect(WORD_BANK.length).toBeGreaterThanOrEqual(90);
    expect(new Set(WORD_BANK.map((w) => w.word)).size).toBe(WORD_BANK.length);
    for (const w of WORD_BANK) {
      expect(w.word).toMatch(/^[a-z]{4,14}$/);
      expect(w.clues).toHaveLength(3);
      expect(w.category.length).toBeGreaterThan(0);
      for (const text of [w.definition, ...w.clues]) expect(text.toLowerCase().split(/[^a-z]+/)).not.toContain(w.word);
    }
    for (const d of ['easy', 'medium', 'hard'] as const) expect(WORD_BANK.filter((w) => w.difficulty === d).length).toBeGreaterThanOrEqual(12);
  });
});

describe('word battle validation and scoring', () => {
  it('normalises answers and honours accepted alternatives', () => {
    expect(wbNormalize('  Ap-Ple! ')).toBe('apple');
    const ch = { word: 'soccer', accepted: ['football'] };
    expect(wbIsCorrect(ch, 'SOCCER')).toBe(true);
    expect(wbIsCorrect(ch, ' Football ')).toBe(true);
    expect(wbIsCorrect(ch, 'socker')).toBe(false);
    expect(wbIsCorrect(ch, '')).toBe(false);
  });
  it('rewards speed, difficulty and streaks; hints cost points', () => {
    expect(wbScore('easy', 0, 20000, 0, 1)).toBe(100);
    expect(wbScore('easy', 20000, 20000, 0, 1)).toBe(50);
    expect(wbScore('hard', 0, 20000, 0, 1)).toBe(200);
    expect(wbScore('easy', 5000, 20000, 0, 1)).toBeGreaterThan(wbScore('easy', 15000, 20000, 0, 1));
    expect(wbScore('easy', 0, 20000, 1, 1)).toBe(70);
    expect(wbScore('easy', 0, 20000, 0, 3)).toBe(120);
    expect(wbScore('easy', 20000, 20000, 2, 1)).toBe(10);
  });
});

describe('word battle rounds', () => {
  it('never repeats a word within a match and uses every challenge type', () => {
    for (let seed = 1; seed < 20; seed++) {
      const s = fresh(2, { rounds: 12 }, seed);
      expect(new Set(s.challenges.map((c) => c.word)).size).toBe(12);
      expect(new Set(s.challenges.map((c) => c.type)).size).toBe(4);
      for (const c of s.challenges) {
        if (c.type === 'scramble') {
          expect(c.scrambled).not.toBe(c.word);
          expect(c.scrambled!.split('').sort().join('')).toBe(c.word.split('').sort().join(''));
        }
        if (c.type === 'missing') expect(c.hidden!.length).toBeGreaterThanOrEqual(2);
      }
    }
  });
  it('respects the difficulty setting', () => {
    expect(fresh(2, { difficulty: 'hard', rounds: 8 }).challenges.every((c) => c.difficulty === 'hard')).toBe(true);
  });
  it('scores a correct answer once and ignores wrong ones', () => {
    const s = fresh();
    const wrong = ok(wb.apply(s, 0, { type: 'answer', text: 'zzzz' }, rng(), NOW + 1000));
    expect(wrong.state.players[0]!.score).toBe(0);
    expect(wrong.events[0]).toMatchObject({ correct: false });
    const right = ok(wb.apply(wrong.state, 0, { type: 'answer', text: answer(s).toUpperCase() }, rng(), NOW + 2000));
    expect(right.state.players[0]!.score).toBeGreaterThan(0);
    expect(right.state.phase).toBe('round');
    expect(wb.apply(right.state, 0, { type: 'answer', text: answer(s) }, rng(), NOW + 3000).ok).toBe(false);
  });
  it('ends the round early once everyone has answered, then moves on after the reveal', () => {
    let s = fresh();
    s = ok(wb.apply(s, 0, { type: 'answer', text: answer(s) }, rng(), NOW + 1000)).state;
    s = ok(wb.apply(s, 1, { type: 'answer', text: answer(s) }, rng(), NOW + 4000)).state;
    expect(s.phase).toBe('reveal');
    expect(s.players[0]!.score).toBeGreaterThan(s.players[1]!.score);
    expect(wb.deadline(s)).toBe(NOW + 4000 + WB_REVEAL_MS);
    expect(wb.apply(s, 0, { type: 'answer', text: 'x' }, rng(), NOW + 5000).ok).toBe(false);
    const next = wb.timeout(s, rng(), NOW + 4000 + WB_REVEAL_MS).state;
    expect(next.round).toBe(1);
    expect(next.phase).toBe('round');
    expect(next.players.every((p) => p.answeredAt === null)).toBe(true);
  });
  it('times out the round and resets streaks for players who missed', () => {
    let s = fresh();
    s = ok(wb.apply(s, 0, { type: 'answer', text: answer(s) }, rng(), NOW + 1000)).state;
    while (s.phase === 'round') s = wb.timeout(s, rng(), wb.deadline(s)!).state;
    expect(s.phase).toBe('reveal');
    expect(s.players[0]!.streak).toBe(1);
    expect(s.players[1]!.streak).toBe(0);
    expect(wb.apply(s, 1, { type: 'answer', text: answer(s) }, rng(), s.roundEnd + 1).ok).toBe(false);
  });
  it('rejects answers that arrive after the clock has expired', () => {
    const s = fresh();
    expect(wb.apply(s, 0, { type: 'answer', text: answer(s) }, rng(), s.roundEnd).ok).toBe(false);
  });
  it('reveals extra clues over time in guess rounds', () => {
    let s = fresh(2, { rounds: 4 });
    const gi = s.challenges.findIndex((c) => c.type === 'guess');
    while (s.round < gi || s.phase !== 'round') s = wb.timeout(s, rng(), wb.deadline(s)!).state;
    expect(wb.view(s, 0).challenge.clues).toHaveLength(1);
    s = wb.timeout(s, rng(), wb.deadline(s)!).state;
    expect(wb.view(s, 0).challenge.clues).toHaveLength(2);
    s = wb.timeout(s, rng(), wb.deadline(s)!).state;
    expect(wb.view(s, 0).challenge.clues).toHaveLength(3);
    expect(wb.deadline(s)).toBe(s.roundEnd);
  });
  it('finishes after the last round with a ranked result', () => {
    let s = fresh(3, { rounds: 3 });
    s = ok(wb.apply(s, 2, { type: 'answer', text: answer(s) }, rng(), NOW + 500)).state;
    while (!wb.result(s)) s = wb.timeout(s, rng(), wb.deadline(s)!).state;
    expect(wb.result(s)!.winner).toBe(2);
    expect(wb.result(s)!.ranking[0]).toBe(2);
    expect(wb.view(s, 0).winner).toBe(2);
  });
});

describe('word battle hints and hidden information', () => {
  it('reveals a letter only to the player who paid for it', () => {
    const s = fresh(2, { rounds: 4 });
    const h = ok(wb.apply(s, 0, { type: 'hint' }, rng(), NOW + 100)).state;
    const mine = wb.view(h, 0).challenge.pattern.filter(Boolean).length;
    const theirs = wb.view(h, 1).challenge.pattern.filter(Boolean).length;
    expect(mine).toBe(theirs + 1);
    expect(wb.view(h, 0).you!.hintsLeft).toBe(1);
    const h2 = ok(wb.apply(h, 0, { type: 'hint' }, rng(), NOW + 200)).state;
    expect(wb.apply(h2, 0, { type: 'hint' }, rng(), NOW + 300).ok).toBe(false);
    const scored = ok(wb.apply(h2, 0, { type: 'answer', text: answer(s) }, rng(), NOW + 400)).state;
    const clean = ok(wb.apply(s, 0, { type: 'answer', text: answer(s) }, rng(), NOW + 400)).state;
    expect(scored.players[0]!.score).toBe(clean.players[0]!.score - 60);
    expect(wb.apply(fresh(2, { hints: false }), 0, { type: 'hint' }, rng(), NOW).ok).toBe(false);
  });
  it('does not leak the answer before the reveal', () => {
    for (let seed = 1; seed < 25; seed++) {
      let s = fresh(2, { rounds: 4 }, seed);
      for (let r = 0; r < 4; r++) {
        const v = wb.view(s, 0);
        const word = answer(s);
        expect(v.reveal).toBeNull();
        expect(v.challenge.pattern.some((c) => c === null)).toBe(true);
        expect(JSON.stringify(v).toLowerCase().split(/[^a-z]+/)).not.toContain(word);
        expect(JSON.stringify(v)).not.toContain('"challenges"');
        while (s.phase === 'round') s = wb.timeout(s, rng(), wb.deadline(s)!).state;
        expect(wb.view(s, 0).reveal!.answer).toBe(word);
        if (r < 3) s = wb.timeout(s, rng(), wb.deadline(s)!).state;
      }
    }
  });
});

describe('word battle AI', () => {
  it('answers through the normal validation path with controlled accuracy and speed', () => {
    const stats = { easy: { right: 0, delay: 0 }, medium: { right: 0, delay: 0 }, hard: { right: 0, delay: 0 } };
    const trials = 400;
    for (let i = 0; i < trials; i++) {
      const s = fresh(2, {}, i + 1);
      for (const d of ['easy', 'medium', 'hard'] as const) {
        const plan = wb.ai(s, 1, d, seededRng(i * 7 + 3), NOW)!;
        expect(plan.key).toBe('r0');
        expect(NOW + plan.delayMs).toBeLessThan(s.roundEnd);
        const res = ok(wb.apply(s, 1, plan.action, rng(), NOW + plan.delayMs));
        if (res.state.players[1]!.answeredAt !== null) stats[d].right++;
        stats[d].delay += plan.delayMs;
      }
    }
    expect(stats.hard.right).toBeGreaterThan(stats.medium.right);
    expect(stats.medium.right).toBeGreaterThan(stats.easy.right);
    expect(stats.hard.delay).toBeLessThan(stats.medium.delay);
    expect(stats.medium.delay).toBeLessThan(stats.easy.delay);
    expect(stats.easy.right / trials).toBeGreaterThan(0.25);
    expect(stats.easy.right / trials).toBeLessThan(0.6);
    expect(stats.hard.right / trials).toBeGreaterThan(0.8);
  });
  it('stays silent once it has answered or the round is over', () => {
    let s = fresh();
    s = ok(wb.apply(s, 1, { type: 'answer', text: answer(s) }, rng(), NOW + 10)).state;
    expect(wb.ai(s, 1, 'hard', rng(), NOW + 20)).toBeNull();
  });
  it('plays complete matches; hard outscores easy', () => {
    let hard = 0;
    let easy = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const out = simulate(wb, 3, ['easy', 'medium', 'hard'], seed);
      expect(out.rejected).toBe(0);
      easy += out.result.scores[0]!;
      hard += out.result.scores[2]!;
    }
    expect(hard).toBeGreaterThan(easy * 1.5);
  });
});
