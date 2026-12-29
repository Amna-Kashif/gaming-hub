/**
 * Word Battle — simultaneous-answer word rounds. See docs/RULES.md.
 * The full challenge list (with answers) lives only in server state; `view` exposes
 * the answer after the round has ended.
 */
import type { Difficulty } from '@playverse/shared';
import {
  type ActionResult, type AiPlan, type GameEvent, type GameModule, type GameResult, type Rng, type SeatInfo,
  clone, fail, isObj, optBool, optEnum, optInt, rpick, rshuffle,
} from './core';
import { WORD_BANK, type WordEntry } from './wordBank';

export const WB_TYPES = ['guess', 'scramble', 'missing', 'clue'] as const;
export type WbType = (typeof WB_TYPES)[number];

export interface WbSettings {
  rounds: number;
  roundSeconds: number;
  difficulty: Difficulty | 'mixed';
  hints: boolean;
}

export interface WbChallenge {
  type: WbType;
  word: string;
  accepted: string[];
  category: string;
  difficulty: Difficulty;
  definition: string;
  clues: string[];
  scrambled: string | null;
  /** Indexes hidden in a "missing letters" challenge. */
  hidden: number[] | null;
}

export interface WbPlayer {
  seat: number;
  score: number;
  streak: number;
  /** ms after round start at which the player answered correctly. */
  answeredAt: number | null;
  gained: number;
  attempts: number;
  hints: number[];
  totalTime: number;
  correct: number;
}

export interface WbState {
  settings: WbSettings;
  players: WbPlayer[];
  challenges: WbChallenge[];
  round: number;
  phase: 'round' | 'reveal' | 'finished';
  roundStart: number;
  roundEnd: number;
  cluesShown: number;
  deadline: number | null;
  version: number;
  startedAt: number;
}

export type WbAction = { type: 'answer'; text: string } | { type: 'hint' };

export interface WbView {
  game: 'word-battle';
  settings: WbSettings;
  round: number;
  totalRounds: number;
  phase: WbState['phase'];
  challenge: {
    type: WbType;
    category: string;
    difficulty: Difficulty;
    length: number;
    clues: string[];
    definition: string | null;
    scrambled: string | null;
    /** Known letters by position (null = unknown). Includes your own hints. */
    pattern: Array<string | null>;
  };
  roundStart: number;
  roundEnd: number;
  deadline: number | null;
  players: Array<{ seat: number; score: number; streak: number; answered: boolean; correct: number }>;
  you: { answered: boolean; gained: number; hintsLeft: number; attemptsLeft: number } | null;
  reveal: { answer: string; definition: string; results: Array<{ seat: number; correct: boolean; gained: number; timeMs: number | null }> } | null;
  winner: number | null;
  startedAt: number;
  version: number;
  yourSeat: number | null;
}

export const WB_MAX_ATTEMPTS = 8;
export const WB_MAX_HINTS = 2;
export const WB_HINT_COST = 30;
export const WB_REVEAL_MS = 5000;
export const WB_BASE_POINTS: Record<Difficulty, number> = { easy: 100, medium: 150, hard: 200 };

export function wbNormalize(text: string): string {
  return text.normalize('NFKD').toLowerCase().replace(/[^a-z]/g, '');
}

export function wbIsCorrect(ch: Pick<WbChallenge, 'word' | 'accepted'>, text: string): boolean {
  const n = wbNormalize(text);
  if (!n) return false;
  return n === wbNormalize(ch.word) || ch.accepted.some((a) => wbNormalize(a) === n);
}

export function wbScore(difficulty: Difficulty, elapsedMs: number, totalMs: number, hints: number, streak: number): number {
  const remaining = Math.max(0, Math.min(1, 1 - elapsedMs / totalMs));
  const base = Math.round(WB_BASE_POINTS[difficulty] * (0.5 + 0.5 * remaining));
  const streakBonus = Math.min(50, Math.max(0, streak - 1) * 10);
  return Math.max(10, base - hints * WB_HINT_COST) + streakBonus;
}

function scramble(word: string, rng: Rng): string {
  for (let i = 0; i < 12; i++) {
    const s = rshuffle(rng, word.split('')).join('');
    if (s !== word) return s;
  }
  return word.split('').reverse().join('');
}

export function wbBuildChallenges(bank: WordEntry[], settings: WbSettings, rng: Rng): WbChallenge[] {
  const pool = settings.difficulty === 'mixed' ? bank : bank.filter((w) => w.difficulty === settings.difficulty);
  let picked = rshuffle(rng, pool).slice(0, settings.rounds);
  if (picked.length < settings.rounds) {
    const rest = rshuffle(rng, bank.filter((w) => !picked.includes(w)));
    picked = picked.concat(rest.slice(0, settings.rounds - picked.length));
  }
  if (picked.length < settings.rounds) throw new Error('Word bank is too small for this match');
  if (settings.difficulty === 'mixed') {
    const order: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };
    picked.sort((a, b) => order[a.difficulty] - order[b.difficulty]); // ramp up
  }
  const types = rshuffle(rng, WB_TYPES);
  return picked.map((w, i) => {
    const type = types[i % types.length]!;
    const word = w.word.toLowerCase();
    let hidden: number[] | null = null;
    if (type === 'missing') {
      const n = Math.max(2, Math.min(word.length - 2, Math.round(word.length * 0.45)));
      hidden = rshuffle(rng, word.split('').map((_, k) => k)).slice(0, n).sort((a, b) => a - b);
    }
    return {
      type, word, accepted: w.accepted, category: w.category, difficulty: w.difficulty, definition: w.definition,
      clues: w.clues, scrambled: type === 'scramble' ? scramble(word, rng) : null, hidden,
    };
  });
}

function startRound(state: WbState, round: number, now: number, events: GameEvent[]) {
  state.round = round;
  state.phase = 'round';
  state.roundStart = now;
  state.roundEnd = now + state.settings.roundSeconds * 1000;
  state.cluesShown = 1;
  for (const p of state.players) {
    p.answeredAt = null;
    p.gained = 0;
    p.attempts = 0;
    p.hints = [];
  }
  setDeadline(state);
  events.push({ type: 'round_start', round: round + 1 });
}

const clueTime = (state: WbState, n: number) => state.roundStart + Math.round((state.roundEnd - state.roundStart) * 0.3 * n);

function setDeadline(state: WbState) {
  const ch = state.challenges[state.round]!;
  if (ch.type === 'guess' && state.cluesShown < ch.clues.length) state.deadline = Math.min(clueTime(state, state.cluesShown), state.roundEnd);
  else state.deadline = state.roundEnd;
}

function endRound(state: WbState, now: number, events: GameEvent[]) {
  for (const p of state.players) if (p.answeredAt === null) p.streak = 0;
  state.phase = 'reveal';
  state.deadline = now + WB_REVEAL_MS;
  events.push({ type: 'round_end', round: state.round + 1, answer: state.challenges[state.round]!.word });
}

function ranking(state: WbState): number[] {
  return state.players
    .slice()
    .sort((a, b) => b.score - a.score || b.correct - a.correct || a.totalTime - b.totalTime || a.seat - b.seat)
    .map((p) => p.seat);
}

const ACCURACY: Record<Difficulty, number> = { easy: 0.45, medium: 0.7, hard: 0.92 };
const WORD_PENALTY: Record<Difficulty, number> = { easy: 0, medium: 0.08, hard: 0.16 };
const SPEED: Record<Difficulty, [number, number]> = { easy: [0.5, 0.9], medium: [0.3, 0.7], hard: [0.12, 0.4] };
/** How many clues of a "guess" challenge an AI needs to see before it can answer. */
const CLUES_NEEDED: Record<Difficulty, number> = { easy: 3, medium: 2, hard: 1 };

const defaultSettings: WbSettings = { rounds: 6, roundSeconds: 25, difficulty: 'mixed', hints: true };

export function createWordBattle(bank: WordEntry[] = WORD_BANK): GameModule<WbState, WbView, WbSettings> {
  return {
    type: 'word-battle',
    minPlayers: 2,
    maxPlayers: 4,
    defaultSettings,
    parseSettings(raw) {
      const r = raw === undefined || raw === null ? {} : raw;
      if (!isObj(r)) throw new Error('Settings must be an object');
      return {
        rounds: optInt(r, 'rounds', 6, 3, 12),
        roundSeconds: optInt(r, 'roundSeconds', 25, 10, 60),
        difficulty: optEnum(r, 'difficulty', 'mixed', ['easy', 'medium', 'hard', 'mixed'] as const),
        hints: optBool(r, 'hints', true),
      };
    },
    create(seats: SeatInfo[], settings, rng, now) {
      if (seats.length < 2 || seats.length > 4) throw new Error('Word Battle needs 2–4 players');
      const state: WbState = {
        settings,
        players: seats.map((s) => ({ seat: s.seat, score: 0, streak: 0, answeredAt: null, gained: 0, attempts: 0, hints: [], totalTime: 0, correct: 0 })),
        challenges: wbBuildChallenges(bank, settings, rng),
        round: 0, phase: 'round', roundStart: now, roundEnd: now, cluesShown: 1, deadline: null, version: 1, startedAt: now,
      };
      startRound(state, 0, now, []);
      return state;
    },
    apply(prev, seat, action, rng, now): ActionResult<WbState> {
      if (prev.phase === 'finished') return fail('Game is over');
      if (prev.phase !== 'round') return fail('Round is over');
      if (!isObj(action)) return fail('Invalid action');
      const pi = prev.players.findIndex((p) => p.seat === seat);
      if (pi < 0) return fail('You are not in this game');
      if (prev.players[pi]!.answeredAt !== null) return fail('You already answered');
      if (now >= prev.roundEnd) return fail('Time is up');
      const state = clone(prev);
      const pl = state.players[pi]!;
      const ch = state.challenges[state.round]!;
      const events: GameEvent[] = [];
      if (action.type === 'answer') {
        if (typeof action.text !== 'string' || action.text.length > 64) return fail('Invalid answer');
        if (pl.attempts >= WB_MAX_ATTEMPTS) return fail('No attempts left this round');
        pl.attempts++;
        if (wbIsCorrect(ch, action.text)) {
          const elapsed = now - state.roundStart;
          pl.streak++;
          pl.correct++;
          pl.answeredAt = elapsed;
          pl.totalTime += elapsed;
          pl.gained = wbScore(ch.difficulty, elapsed, state.roundEnd - state.roundStart, pl.hints.length, pl.streak);
          pl.score += pl.gained;
          events.push({ type: 'answer', seat, correct: true, points: pl.gained });
          if (state.players.every((p) => p.answeredAt !== null)) endRound(state, now, events);
        } else events.push({ type: 'answer', seat, correct: false });
      } else if (action.type === 'hint') {
        if (!state.settings.hints) return fail('Hints are disabled');
        if (pl.hints.length >= WB_MAX_HINTS) return fail('No hints left');
        const known = new Set(pl.hints);
        const candidates = ch.word.split('').map((_, i) => i).filter((i) => !known.has(i) && (ch.hidden === null || ch.hidden.includes(i)));
        if (candidates.length <= 1) return fail('No more letters to reveal');
        pl.hints.push(pl.hints.length === 0 ? candidates[0]! : rpick(rng, candidates));
        events.push({ type: 'hint', seat });
      } else return fail('Unknown action');
      state.version++;
      return { ok: true, state, events };
    },
    view(state, seat) {
      const ch = state.challenges[state.round]!;
      const me = state.players.find((p) => p.seat === seat) ?? null;
      const over = state.phase !== 'round';
      const pattern: Array<string | null> = ch.word.split('').map((c, i) => {
        if (over) return c;
        if (ch.type === 'missing' && !ch.hidden!.includes(i)) return c;
        if (me && me.hints.includes(i)) return c;
        return null;
      });
      return {
        game: 'word-battle',
        settings: state.settings,
        round: state.round + 1,
        totalRounds: state.challenges.length,
        phase: state.phase,
        challenge: {
          type: ch.type,
          category: ch.category,
          difficulty: ch.difficulty,
          length: ch.word.length,
          clues: ch.type === 'guess' ? ch.clues.slice(0, over ? ch.clues.length : state.cluesShown) : [],
          definition: ch.type === 'clue' || over ? ch.definition : null,
          scrambled: ch.scrambled,
          pattern,
        },
        roundStart: state.roundStart,
        roundEnd: state.roundEnd,
        deadline: state.deadline,
        players: state.players.map((p) => ({ seat: p.seat, score: p.score, streak: p.streak, answered: p.answeredAt !== null, correct: p.correct })),
        you: me
          ? { answered: me.answeredAt !== null, gained: me.gained, hintsLeft: state.settings.hints ? WB_MAX_HINTS - me.hints.length : 0, attemptsLeft: WB_MAX_ATTEMPTS - me.attempts }
          : null,
        reveal: over
          ? { answer: ch.word, definition: ch.definition, results: state.players.map((p) => ({ seat: p.seat, correct: p.answeredAt !== null, gained: p.gained, timeMs: p.answeredAt })) }
          : null,
        winner: state.phase === 'finished' ? ranking(state)[0]! : null,
        startedAt: state.startedAt,
        version: state.version,
        yourSeat: seat,
      };
    },
    version: (s) => s.version,
    deadline: (s) => s.deadline,
    timeout(prev, _rng, now) {
      const state = clone(prev);
      const events: GameEvent[] = [];
      if (state.phase === 'round') {
        if (now >= state.roundEnd) endRound(state, now, events);
        else {
          const ch = state.challenges[state.round]!;
          if (ch.type === 'guess' && state.cluesShown < ch.clues.length) {
            state.cluesShown++;
            events.push({ type: 'clue', index: state.cluesShown });
          }
          setDeadline(state);
        }
      } else if (state.phase === 'reveal') {
        if (state.round + 1 >= state.challenges.length) {
          state.phase = 'finished';
          state.deadline = null;
          events.push({ type: 'finished', winner: ranking(state)[0]! });
        } else startRound(state, state.round + 1, now, events);
      }
      state.version++;
      return { state, events };
    },
    result(state): GameResult | null {
      if (state.phase !== 'finished') return null;
      const order = ranking(state);
      const scores: Record<number, number> = {};
      const extra: Record<number, Record<string, number>> = {};
      for (const p of state.players) {
        scores[p.seat] = p.score;
        extra[p.seat] = { words: p.correct };
      }
      return { winner: order[0]!, ranking: order, scores, extra };
    },
    ai(state, seat, difficulty, rng, now): AiPlan | null {
      if (state.phase !== 'round') return null;
      const pl = state.players.find((p) => p.seat === seat);
      if (!pl || pl.answeredAt !== null) return null;
      const ch = state.challenges[state.round]!;
      const total = state.roundEnd - state.roundStart;
      let accuracy = ACCURACY[difficulty] - WORD_PENALTY[ch.difficulty];
      if (ch.type === 'missing') accuracy += 0.05;
      let [lo, hi] = SPEED[difficulty];
      if (ch.type === 'guess') {
        // better clue interpretation = needs fewer clues before it can answer
        const earliest = 0.3 * (CLUES_NEEDED[difficulty] - 1) + 0.03;
        lo = Math.max(lo, earliest);
        hi = Math.max(hi, lo + 0.25);
      }
      const at = state.roundStart + Math.round(total * (lo + rng.next() * (hi - lo)));
      const delayMs = Math.max(400, Math.min(at, state.roundEnd - 600) - now);
      const correct = rng.next() < accuracy;
      let text = ch.word;
      if (!correct) {
        const others = bank.filter((w) => !wbIsCorrect(ch, w.word));
        text = others.length ? rpick(rng, others).word : 'pass';
      }
      return { key: `r${state.round}`, action: { type: 'answer', text }, delayMs };
    },
  };
}

export const wordBattle = createWordBattle();
