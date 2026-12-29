/**
 * GameHub Ludo — authoritative rules. See docs/RULES.md for the written ruleset.
 *
 * Token position `p` is relative to the owner's colour:
 *   -1        in the yard
 *   0..50     on the shared 52-cell track (0 = own start cell)
 *   51..55    own home column
 *   56        home (finished)
 */
import type { Difficulty } from '@playverse/shared';
import {
  type ActionResult, type AiPlan, type GameEvent, type GameModule, type GameResult, type Rng, type SeatInfo,
  clone, fail, isObj, optBool, optEnum, optInt, rint, rpick,
} from './core';

export const LUDO_TRACK = 52;
export const LUDO_HOME = 56;
export const LUDO_LAST_TRACK = 50;
export const LUDO_COLORS = ['red', 'green', 'yellow', 'blue'] as const;
export const LUDO_SAFE_CELLS = [0, 8, 13, 21, 26, 34, 39, 47];
const COLORS_BY_COUNT: Record<number, number[]> = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

export interface LudoSettings {
  /** Which rolls release a token from the yard. */
  releaseOn: 'six' | 'one-or-six';
  sixGrantsExtraTurn: boolean;
  captureGrantsExtraTurn: boolean;
  homeGrantsExtraTurn: boolean;
  /** Rolling three sixes in a row forfeits the turn. */
  threeSixesForfeit: boolean;
  /** Two same-colour tokens on an open cell form a block opponents cannot land on. */
  blocks: boolean;
  turnSeconds: number;
}

export interface LudoPlayer {
  seat: number;
  color: number;
  tokens: number[];
}

export interface LudoState {
  settings: LudoSettings;
  players: LudoPlayer[];
  /** Index into `players`. */
  turn: number;
  phase: 'roll' | 'move' | 'finished';
  dice: number | null;
  sixes: number;
  legal: number[];
  deadline: number | null;
  version: number;
  winner: number | null;
  startedAt: number;
  lastMove: { seat: number; token: number; from: number; to: number; captured: Array<{ seat: number; token: number }> } | null;
}

export type LudoAction = { type: 'roll' } | { type: 'move'; token: number };

export interface LudoView {
  game: 'ludo';
  settings: LudoSettings;
  players: Array<LudoPlayer & { colorName: string; home: number }>;
  turnSeat: number;
  phase: LudoState['phase'];
  dice: number | null;
  sixes: number;
  /** Token indexes the current player may move (empty unless phase = move). */
  legal: number[];
  deadline: number | null;
  winner: number | null;
  startedAt: number;
  lastMove: LudoState['lastMove'];
  version: number;
  yourSeat: number | null;
}

export function ludoAbsCell(color: number, p: number): number | null {
  if (p < 0 || p > LUDO_LAST_TRACK) return null;
  return (color * 13 + p) % LUDO_TRACK;
}
export const ludoIsSafe = (abs: number) => LUDO_SAFE_CELLS.includes(abs);

function canRelease(settings: LudoSettings, dice: number) {
  return dice === 6 || (settings.releaseOn === 'one-or-six' && dice === 1);
}

function opponentsAt(state: LudoState, playerIdx: number, abs: number) {
  const out: Array<{ pi: number; token: number }> = [];
  state.players.forEach((pl, pi) => {
    if (pi === playerIdx) return;
    pl.tokens.forEach((p, ti) => {
      if (ludoAbsCell(pl.color, p) === abs) out.push({ pi, token: ti });
    });
  });
  return out;
}

/** Destination for a token, or null if the move is illegal. */
export function ludoDestination(state: LudoState, playerIdx: number, token: number, dice: number): number | null {
  const pl = state.players[playerIdx]!;
  const p = pl.tokens[token];
  if (p === undefined || p === LUDO_HOME) return null;
  let np: number;
  if (p === -1) {
    if (!canRelease(state.settings, dice)) return null;
    np = 0;
  } else {
    np = p + dice;
    if (np > LUDO_HOME) return null; // exact roll required to reach home
  }
  const abs = ludoAbsCell(pl.color, np);
  if (state.settings.blocks && abs !== null && !ludoIsSafe(abs)) {
    const opp = opponentsAt(state, playerIdx, abs);
    const perPlayer = new Map<number, number>();
    for (const o of opp) perPlayer.set(o.pi, (perPlayer.get(o.pi) ?? 0) + 1);
    for (const n of perPlayer.values()) if (n >= 2) return null;
  }
  return np;
}

export function ludoLegalMoves(state: LudoState, playerIdx: number, dice: number): number[] {
  const out: number[] = [];
  for (let t = 0; t < 4; t++) if (ludoDestination(state, playerIdx, t, dice) !== null) out.push(t);
  return out;
}

function nextTurn(state: LudoState, now: number, events: GameEvent[]) {
  state.turn = (state.turn + 1) % state.players.length;
  state.sixes = 0;
  beginRoll(state, now, events);
}
function beginRoll(state: LudoState, now: number, events: GameEvent[]) {
  state.phase = 'roll';
  state.dice = null;
  state.legal = [];
  state.deadline = now + state.settings.turnSeconds * 1000;
  events.push({ type: 'turn', seat: state.players[state.turn]!.seat });
}

function doRoll(state: LudoState, rng: Rng, now: number, events: GameEvent[]) {
  const pl = state.players[state.turn]!;
  const dice = 1 + rint(rng, 6);
  state.dice = dice;
  events.push({ type: 'rolled', seat: pl.seat, dice });
  if (dice === 6) {
    state.sixes += 1;
    if (state.settings.threeSixesForfeit && state.sixes >= 3) {
      events.push({ type: 'three_sixes', seat: pl.seat });
      return nextTurn(state, now, events);
    }
  } else state.sixes = 0;
  const legal = ludoLegalMoves(state, state.turn, dice);
  if (legal.length === 0) {
    events.push({ type: 'no_move', seat: pl.seat, dice });
    if (dice === 6 && state.settings.sixGrantsExtraTurn) return beginRoll(state, now, events);
    return nextTurn(state, now, events);
  }
  state.phase = 'move';
  state.legal = legal;
  state.deadline = now + state.settings.turnSeconds * 1000;
}

function doMove(state: LudoState, token: number, now: number, events: GameEvent[]) {
  const pl = state.players[state.turn]!;
  const dice = state.dice!;
  const from = pl.tokens[token]!;
  const to = ludoDestination(state, state.turn, token, dice)!;
  pl.tokens[token] = to;
  events.push({ type: 'moved', seat: pl.seat, token, from, to });
  const captured: Array<{ seat: number; token: number }> = [];
  const abs = ludoAbsCell(pl.color, to);
  if (abs !== null && !ludoIsSafe(abs)) {
    for (const o of opponentsAt(state, state.turn, abs)) {
      const victim = state.players[o.pi]!;
      victim.tokens[o.token] = -1;
      captured.push({ seat: victim.seat, token: o.token });
      events.push({ type: 'captured', seat: victim.seat, token: o.token, by: pl.seat });
    }
  }
  state.lastMove = { seat: pl.seat, token, from, to, captured };
  if (to === LUDO_HOME) events.push({ type: 'home', seat: pl.seat, token });
  if (pl.tokens.every((p) => p === LUDO_HOME)) {
    state.phase = 'finished';
    state.winner = pl.seat;
    state.deadline = null;
    state.legal = [];
    events.push({ type: 'finished', winner: pl.seat });
    return;
  }
  const s = state.settings;
  const extra =
    (dice === 6 && s.sixGrantsExtraTurn) || (captured.length > 0 && s.captureGrantsExtraTurn) || (to === LUDO_HOME && s.homeGrantsExtraTurn);
  if (extra) {
    events.push({ type: 'extra_turn', seat: pl.seat });
    beginRoll(state, now, events);
  } else nextTurn(state, now, events);
}

// ------------------------------------------------------------------ AI

/** How many opponent tokens could land on `abs` with a single roll. */
function threatsAt(state: LudoState, playerIdx: number, abs: number): number {
  let n = 0;
  state.players.forEach((pl, pi) => {
    if (pi === playerIdx) return;
    for (const q of pl.tokens) {
      const a = ludoAbsCell(pl.color, q);
      if (a === null) continue;
      const dist = (abs - a + LUDO_TRACK) % LUDO_TRACK;
      if (dist >= 1 && dist <= 6 && q + dist <= LUDO_LAST_TRACK) n++;
    }
  });
  return n;
}

export function ludoScoreMove(state: LudoState, playerIdx: number, token: number, difficulty: Difficulty): number {
  const pl = state.players[playerIdx]!;
  const dice = state.dice!;
  const p = pl.tokens[token]!;
  const np = ludoDestination(state, playerIdx, token, dice);
  if (np === null) return -Infinity;
  const abs = ludoAbsCell(pl.color, np);
  const victims = abs !== null && !ludoIsSafe(abs) ? opponentsAt(state, playerIdx, abs) : [];
  let score = 0;
  if (np === LUDO_HOME) {
    score += 300;
    if (pl.tokens.every((q, i) => i === token || q === LUDO_HOME)) score += 100000;
  }
  if (difficulty === 'medium') {
    score += victims.length * 500;
    if (p === -1) score += 200;
    if (abs !== null && ludoIsSafe(abs)) score += 80;
    return score + np;
  }
  // hard: weigh reward against the risk of being captured next round
  for (const v of victims) score += 400 + state.players[v.pi]!.tokens[v.token]! * 8;
  if (p === -1) score += 250 - pl.tokens.filter((q) => q >= 0 && q < LUDO_HOME).length * 40;
  if (np > LUDO_LAST_TRACK && p <= LUDO_LAST_TRACK && np !== LUDO_HOME) score += 120;
  score += dice * 2 + np * 0.5;
  if (abs !== null) {
    if (ludoIsSafe(abs)) score += 50;
    else {
      score -= threatsAt(state, playerIdx, abs) * (60 + np * 4);
      if (pl.tokens.some((q, i) => i !== token && q === np)) score += state.settings.blocks ? 90 : 10;
    }
  }
  const curAbs = ludoAbsCell(pl.color, p);
  if (curAbs !== null) {
    if (ludoIsSafe(curAbs)) score -= 25;
    else score += threatsAt(state, playerIdx, curAbs) * (40 + p * 3);
  }
  return score;
}

export function ludoChooseMove(state: LudoState, playerIdx: number, difficulty: Difficulty, rng: Rng): number {
  const legal = state.legal;
  if (difficulty === 'easy' || legal.length === 1) return rpick(rng, legal);
  let best = legal[0]!;
  let bestScore = -Infinity;
  for (const t of legal) {
    const sc = ludoScoreMove(state, playerIdx, t, difficulty) + rng.next() * 0.01;
    if (sc > bestScore) {
      bestScore = sc;
      best = t;
    }
  }
  return best;
}

// ------------------------------------------------------------------ module

const defaultSettings: LudoSettings = {
  releaseOn: 'six',
  sixGrantsExtraTurn: true,
  captureGrantsExtraTurn: true,
  homeGrantsExtraTurn: true,
  threeSixesForfeit: true,
  blocks: false,
  turnSeconds: 30,
};

export const ludo: GameModule<LudoState, LudoView, LudoSettings> = {
  type: 'ludo',
  minPlayers: 2,
  maxPlayers: 4,
  defaultSettings,
  parseSettings(raw) {
    const r = raw === undefined || raw === null ? {} : raw;
    if (!isObj(r)) throw new Error('Settings must be an object');
    return {
      releaseOn: optEnum(r, 'releaseOn', defaultSettings.releaseOn, ['six', 'one-or-six'] as const),
      sixGrantsExtraTurn: optBool(r, 'sixGrantsExtraTurn', true),
      captureGrantsExtraTurn: optBool(r, 'captureGrantsExtraTurn', true),
      homeGrantsExtraTurn: optBool(r, 'homeGrantsExtraTurn', true),
      threeSixesForfeit: optBool(r, 'threeSixesForfeit', true),
      blocks: optBool(r, 'blocks', false),
      turnSeconds: optInt(r, 'turnSeconds', 30, 10, 120),
    };
  },
  create(seats: SeatInfo[], settings, rng, now) {
    const colors = COLORS_BY_COUNT[seats.length];
    if (!colors) throw new Error('Ludo needs 2–4 players');
    const state: LudoState = {
      settings,
      players: seats.map((s, i) => ({ seat: s.seat, color: colors[i]!, tokens: [-1, -1, -1, -1] })),
      turn: rint(rng, seats.length),
      phase: 'roll',
      dice: null,
      sixes: 0,
      legal: [],
      deadline: now + settings.turnSeconds * 1000,
      version: 1,
      winner: null,
      startedAt: now,
      lastMove: null,
    };
    return state;
  },
  apply(prev, seat, action, rng, now): ActionResult<LudoState> {
    if (prev.phase === 'finished') return fail('Game is over');
    if (prev.players[prev.turn]!.seat !== seat) return fail('Not your turn');
    if (!isObj(action)) return fail('Invalid action');
    const state = clone(prev);
    const events: GameEvent[] = [];
    if (action.type === 'roll') {
      if (state.phase !== 'roll') return fail('You already rolled');
      doRoll(state, rng, now, events);
    } else if (action.type === 'move') {
      if (state.phase !== 'move') return fail('Roll the dice first');
      const token = action.token;
      if (typeof token !== 'number' || !state.legal.includes(token)) return fail('Illegal move');
      doMove(state, token, now, events);
    } else return fail('Unknown action');
    state.version++;
    return { ok: true, state, events };
  },
  view(state, seat) {
    return {
      game: 'ludo',
      settings: state.settings,
      players: state.players.map((p) => ({
        ...p,
        tokens: p.tokens.slice(),
        colorName: LUDO_COLORS[p.color]!,
        home: p.tokens.filter((t) => t === LUDO_HOME).length,
      })),
      turnSeat: state.players[state.turn]!.seat,
      phase: state.phase,
      dice: state.dice,
      sixes: state.sixes,
      legal: state.legal.slice(),
      deadline: state.deadline,
      winner: state.winner,
      startedAt: state.startedAt,
      lastMove: state.lastMove,
      version: state.version,
      yourSeat: seat,
    };
  },
  version: (s) => s.version,
  deadline: (s) => s.deadline,
  timeout(prev, rng, now) {
    const state = clone(prev);
    const events: GameEvent[] = [];
    if (state.phase === 'roll') {
      events.push({ type: 'timeout', seat: state.players[state.turn]!.seat });
      doRoll(state, rng, now, events);
    } else if (state.phase === 'move') {
      events.push({ type: 'timeout', seat: state.players[state.turn]!.seat });
      doMove(state, rpick(rng, state.legal), now, events);
    }
    state.version++;
    return { state, events };
  },
  result(state): GameResult | null {
    if (state.phase !== 'finished') return null;
    const scores: Record<number, number> = {};
    for (const p of state.players) scores[p.seat] = p.tokens.reduce((a, t) => a + (t + 1), 0);
    const ranking = state.players
      .map((p) => p.seat)
      .sort((a, b) => (a === state.winner ? -1 : b === state.winner ? 1 : scores[b]! - scores[a]!));
    return { winner: state.winner, ranking, scores };
  },
  ai(state, seat, difficulty, rng): AiPlan | null {
    if (state.phase === 'finished' || state.players[state.turn]!.seat !== seat) return null;
    const key = `v${state.version}`;
    if (state.phase === 'roll') return { key, action: { type: 'roll' }, delayMs: 650 + rint(rng, 500) };
    return { key, action: { type: 'move', token: ludoChooseMove(state, state.turn, difficulty, rng) }, delayMs: 700 + rint(rng, 600) };
  },
};

/** 15×15 grid coordinates [col, row] of the 52 track cells; index 0 is red's start. Presentation only. */
export const LUDO_TRACK_COORDS: Array<[number, number]> = (() => {
  const c: Array<[number, number]> = [];
  for (let x = 1; x <= 5; x++) c.push([x, 6]);
  for (let y = 5; y >= 0; y--) c.push([6, y]);
  c.push([7, 0]);
  for (let y = 0; y <= 5; y++) c.push([8, y]);
  for (let x = 9; x <= 14; x++) c.push([x, 6]);
  c.push([14, 7]);
  for (let x = 14; x >= 9; x--) c.push([x, 8]);
  for (let y = 9; y <= 14; y++) c.push([8, y]);
  c.push([7, 14]);
  for (let y = 14; y >= 9; y--) c.push([6, y]);
  for (let x = 5; x >= 0; x--) c.push([x, 8]);
  c.push([0, 7]);
  c.push([0, 6]);
  return c;
})();
/** Home-column cells per colour (positions 51..55), then the centre (56). */
export const LUDO_HOME_COORDS: Array<Array<[number, number]>> = [
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
];
/** Yard slots per colour. */
export const LUDO_YARD_COORDS: Array<Array<[number, number]>> = [
  [[1.5, 1.5], [3.5, 1.5], [1.5, 3.5], [3.5, 3.5]],
  [[10.5, 1.5], [12.5, 1.5], [10.5, 3.5], [12.5, 3.5]],
  [[10.5, 10.5], [12.5, 10.5], [10.5, 12.5], [12.5, 12.5]],
  [[1.5, 10.5], [3.5, 10.5], [1.5, 12.5], [3.5, 12.5]],
];
export function ludoTokenCoord(color: number, token: number, p: number): [number, number] {
  if (p === -1) return LUDO_YARD_COORDS[color]![token]!;
  if (p <= LUDO_LAST_TRACK) return LUDO_TRACK_COORDS[ludoAbsCell(color, p)!]!;
  return LUDO_HOME_COORDS[color]![p - 51]!;
}
