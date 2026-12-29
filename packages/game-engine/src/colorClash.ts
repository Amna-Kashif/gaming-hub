/**
 * Color Clash — GameHub's original colour/number shedding card game.
 * See docs/RULES.md for the written ruleset and edge cases.
 */
import type { Difficulty } from '@playverse/shared';
import {
  type ActionResult, type AiPlan, type GameEvent, type GameModule, type GameResult, type Rng, type SeatInfo,
  clone, fail, isObj, optBool, optInt, rint, rpick, rshuffle,
} from './core';

export const CC_COLORS = ['coral', 'azure', 'lime', 'amber'] as const;
export type CcColor = (typeof CC_COLORS)[number];
export type CcKind = 'num' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4';

export interface CcCard {
  id: number;
  color: CcColor | 'wild';
  kind: CcKind;
  value?: number;
}

export interface CcSettings {
  handSize: number;
  /** Draw Two may answer Draw Two and Wild Draw Four may answer Wild Draw Four, passing the total on. */
  stacking: boolean;
  /** Keep drawing until a playable card turns up (instead of drawing exactly one). */
  drawUntilPlayable: boolean;
  /** Enforce the "Last card!" call (uncalled → 2 card penalty when caught). */
  lastCardCall: boolean;
  turnSeconds: number;
}

export interface CcPlayer {
  seat: number;
  hand: CcCard[];
  declared: boolean;
}

export interface CcState {
  settings: CcSettings;
  players: CcPlayer[];
  deck: CcCard[];
  discard: CcCard[];
  color: CcColor;
  turn: number;
  dir: 1 | -1;
  phase: 'play' | 'drawn' | 'finished';
  /** Accumulated draw penalty waiting on the current player (stacking only). */
  pendingDraw: number;
  pendingKind: 'draw2' | 'wild4' | null;
  drawnCardId: number | null;
  /** Seat that holds one card without having called it. */
  vulnerable: number | null;
  /** Public knowledge: colours each seat has been seen unable to follow. */
  lacks: Record<number, CcColor[]>;
  deadline: number | null;
  version: number;
  winner: number | null;
  startedAt: number;
}

export type CcAction =
  | { type: 'play'; cardId: number; color?: CcColor; declare?: boolean }
  | { type: 'draw' }
  | { type: 'pass' }
  | { type: 'declare' }
  | { type: 'catch'; target: number };

export interface CcView {
  game: 'color-clash';
  settings: CcSettings;
  players: Array<{ seat: number; cardCount: number; declared: boolean }>;
  hand: CcCard[];
  /** Ids in `hand` that may be played right now (empty when it is not your turn). */
  playable: number[];
  top: CcCard;
  color: CcColor;
  deckCount: number;
  turnSeat: number;
  dir: 1 | -1;
  phase: CcState['phase'];
  pendingDraw: number;
  drawnCardId: number | null;
  vulnerable: number | null;
  deadline: number | null;
  winner: number | null;
  startedAt: number;
  version: number;
  yourSeat: number | null;
}

export function ccBuildDeck(): CcCard[] {
  const cards: CcCard[] = [];
  let id = 1;
  for (const color of CC_COLORS) {
    cards.push({ id: id++, color, kind: 'num', value: 0 });
    for (let v = 1; v <= 9; v++) for (let k = 0; k < 2; k++) cards.push({ id: id++, color, kind: 'num', value: v });
    for (const kind of ['skip', 'reverse', 'draw2'] as const) for (let k = 0; k < 2; k++) cards.push({ id: id++, color, kind });
  }
  for (let k = 0; k < 4; k++) cards.push({ id: id++, color: 'wild', kind: 'wild' });
  for (let k = 0; k < 4; k++) cards.push({ id: id++, color: 'wild', kind: 'wild4' });
  return cards;
}

export function ccCardPoints(c: CcCard): number {
  if (c.kind === 'num') return c.value!;
  return c.color === 'wild' ? 50 : 20;
}

/** Whether `card` may be played by the current player. */
export function ccCanPlay(state: CcState, card: CcCard): boolean {
  if (state.phase === 'drawn' && card.id !== state.drawnCardId) return false;
  if (state.pendingDraw > 0) return state.settings.stacking && card.kind === state.pendingKind;
  if (card.color === 'wild') return true;
  const top = state.discard[state.discard.length - 1]!;
  if (card.color === state.color) return true;
  if (card.kind === 'num') return top.kind === 'num' && top.value === card.value;
  return top.kind === card.kind;
}

function drawCards(state: CcState, pi: number, n: number, rng: Rng): CcCard[] {
  const drawn: CcCard[] = [];
  for (let i = 0; i < n; i++) {
    if (state.deck.length === 0) {
      if (state.discard.length <= 1) break;
      const top = state.discard.pop()!;
      state.deck = rshuffle(rng, state.discard);
      state.discard = [top];
    }
    drawn.push(state.deck.pop()!);
  }
  const pl = state.players[pi]!;
  pl.hand.push(...drawn);
  if (drawn.length > 0) {
    pl.declared = false;
    if (state.vulnerable === pl.seat) state.vulnerable = null;
  }
  return drawn;
}

const step = (state: CcState, from: number, n = 1) => {
  const len = state.players.length;
  return (((from + state.dir * n) % len) + len) % len;
};

function beginTurn(state: CcState, pi: number, now: number, events: GameEvent[]) {
  state.turn = pi;
  state.phase = 'play';
  state.drawnCardId = null;
  state.deadline = now + state.settings.turnSeconds * 1000;
  events.push({ type: 'turn', seat: state.players[pi]!.seat });
}

function playCard(state: CcState, pi: number, card: CcCard, chosen: CcColor | undefined, declare: boolean, rng: Rng, now: number, events: GameEvent[]) {
  const pl = state.players[pi]!;
  pl.hand.splice(pl.hand.findIndex((c) => c.id === card.id), 1);
  state.discard.push(card);
  state.color = card.color === 'wild' ? chosen! : card.color;
  // Acting ends the previous player's catch window.
  if (state.vulnerable !== null && state.vulnerable !== pl.seat) state.vulnerable = null;
  events.push({ type: 'played', seat: pl.seat, card, color: state.color });

  if (pl.hand.length === 1) {
    if (!state.settings.lastCardCall || declare) {
      pl.declared = true;
      if (state.settings.lastCardCall) events.push({ type: 'last_card', seat: pl.seat });
    } else {
      pl.declared = false;
      state.vulnerable = pl.seat;
    }
  }

  let next = step(state, pi);
  if (card.kind === 'reverse') {
    if (state.players.length === 2) next = pi; // acts as a skip with two players
    else {
      state.dir = state.dir === 1 ? -1 : 1;
      next = step(state, pi);
    }
    events.push({ type: 'reversed', dir: state.dir });
  } else if (card.kind === 'skip') {
    events.push({ type: 'skipped', seat: state.players[next]!.seat });
    next = step(state, pi, 2);
  } else if (card.kind === 'draw2' || card.kind === 'wild4') {
    const n = card.kind === 'draw2' ? 2 : 4;
    if (state.settings.stacking && pl.hand.length > 0) {
      state.pendingDraw += n;
      state.pendingKind = card.kind;
    } else {
      const drawn = drawCards(state, next, n, rng);
      events.push({ type: 'penalty_draw', seat: state.players[next]!.seat, count: drawn.length });
      next = step(state, pi, 2);
    }
  }

  if (pl.hand.length === 0) {
    state.phase = 'finished';
    state.winner = pl.seat;
    state.deadline = null;
    state.pendingDraw = 0;
    events.push({ type: 'finished', winner: pl.seat });
    return;
  }
  beginTurn(state, next, now, events);
}

function takePending(state: CcState, pi: number, rng: Rng, now: number, events: GameEvent[]) {
  const drawn = drawCards(state, pi, state.pendingDraw, rng);
  events.push({ type: 'penalty_draw', seat: state.players[pi]!.seat, count: drawn.length });
  state.pendingDraw = 0;
  state.pendingKind = null;
  beginTurn(state, step(state, pi), now, events);
}

function doDraw(state: CcState, pi: number, rng: Rng, now: number, events: GameEvent[]) {
  const pl = state.players[pi]!;
  if (state.vulnerable !== null && state.vulnerable !== pl.seat) state.vulnerable = null;
  if (state.pendingDraw > 0) return takePending(state, pi, rng, now, events);
  if (!state.lacks[pl.seat]!.includes(state.color) && !pl.hand.some((c) => ccCanPlay(state, c))) state.lacks[pl.seat]!.push(state.color);
  let last: CcCard | undefined;
  let count = 0;
  const limit = state.settings.drawUntilPlayable ? 200 : 1;
  while (count < limit) {
    const [c] = drawCards(state, pi, 1, rng);
    if (!c) break;
    count++;
    last = c;
    if (ccCanPlay(state, c)) break;
  }
  events.push({ type: 'drew', seat: pl.seat, count });
  if (last && ccCanPlay(state, last)) {
    state.phase = 'drawn';
    state.drawnCardId = last.id;
    state.deadline = now + state.settings.turnSeconds * 1000;
  } else beginTurn(state, step(state, pi), now, events);
}

// ------------------------------------------------------------------ AI

function colorCounts(hand: CcCard[]) {
  const counts: Record<CcColor, number> = { coral: 0, azure: 0, lime: 0, amber: 0 };
  for (const c of hand) if (c.color !== 'wild') counts[c.color]++;
  return counts;
}

function chooseColor(state: CcState, pi: number, handAfter: CcCard[], difficulty: Difficulty, rng: Rng): CcColor {
  if (difficulty === 'easy') return rpick(rng, CC_COLORS);
  const counts = colorCounts(handAfter);
  const nextSeat = state.players[step(state, pi)]!.seat;
  let best: CcColor = CC_COLORS[0];
  let bestScore = -Infinity;
  for (const col of CC_COLORS) {
    let sc = counts[col] * 10 + rng.next();
    // hard: steer towards colours the next player has publicly failed to follow
    if (difficulty === 'hard' && state.lacks[nextSeat]?.includes(col)) sc += 12;
    if (sc > bestScore) {
      bestScore = sc;
      best = col;
    }
  }
  return best;
}

export function ccChoosePlay(state: CcState, pi: number, difficulty: Difficulty, rng: Rng): { card: CcCard; color?: CcColor } | null {
  const pl = state.players[pi]!;
  const options = pl.hand.filter((c) => ccCanPlay(state, c));
  if (options.length === 0) return null;
  const withColor = (card: CcCard) => ({
    card,
    color: card.color === 'wild' ? chooseColor(state, pi, pl.hand.filter((c) => c.id !== card.id), difficulty, rng) : undefined,
  });
  if (difficulty === 'easy') return withColor(rpick(rng, options));

  const next = state.players[step(state, pi)]!;
  const counts = colorCounts(pl.hand);
  const minOpp = Math.min(...state.players.filter((_, i) => i !== pi).map((p) => p.hand.length));
  let best = options[0]!;
  let bestScore = -Infinity;
  for (const card of options) {
    let sc = rng.next();
    const attack = card.kind === 'draw2' || card.kind === 'wild4' || card.kind === 'skip' || (card.kind === 'reverse' && state.players.length === 2);
    if (difficulty === 'medium') {
      // shed points, keep wilds for when nothing else fits, hit a player who is close to winning
      sc += card.color === 'wild' ? -30 : ccCardPoints(card);
      if (card.color !== 'wild') sc += counts[card.color] * 3;
      if (attack && next.hand.length <= 2) sc += 60;
    } else {
      const rest = pl.hand.filter((c) => c.id !== card.id);
      const colorAfter = card.color === 'wild' ? chooseColor(state, pi, rest, 'hard', rng) : card.color;
      // plan ahead: prefer plays that leave a follow-up for our next turn
      const followUps = rest.filter((c) => c.color === colorAfter || (card.kind === 'num' && c.kind === 'num' && c.value === card.value)).length;
      sc += followUps * 8;
      if (card.color !== 'wild') sc += counts[card.color] * 4 + ccCardPoints(card) * 0.6;
      // special-card timing: hold attacks until someone is close to going out
      const urgency = next.hand.length <= 2 ? 90 : minOpp <= 2 ? 35 : 0;
      if (attack) sc += urgency > 0 ? urgency : -12;
      if (card.kind === 'reverse' && state.players.length > 2 && next.hand.length <= 2) sc += 50;
      if (card.color === 'wild') sc += rest.length <= 1 ? 80 : options.length === 1 ? 0 : -45;
      if (card.kind === 'wild4' && next.hand.length <= 2) sc += 40;
      if (state.lacks[next.seat]?.includes(colorAfter)) sc += 10;
      if (rest.length === 0) sc += 10000;
    }
    if (sc > bestScore) {
      bestScore = sc;
      best = card;
    }
  }
  return withColor(best);
}

// ------------------------------------------------------------------ module

const defaultSettings: CcSettings = { handSize: 7, stacking: false, drawUntilPlayable: false, lastCardCall: true, turnSeconds: 30 };
const CALL_RATE: Record<Difficulty, number> = { easy: 0.7, medium: 0.92, hard: 1 };

export const colorClash: GameModule<CcState, CcView, CcSettings> = {
  type: 'color-clash',
  minPlayers: 2,
  maxPlayers: 4,
  defaultSettings,
  parseSettings(raw) {
    const r = raw === undefined || raw === null ? {} : raw;
    if (!isObj(r)) throw new Error('Settings must be an object');
    return {
      handSize: optInt(r, 'handSize', 7, 5, 10),
      stacking: optBool(r, 'stacking', false),
      drawUntilPlayable: optBool(r, 'drawUntilPlayable', false),
      lastCardCall: optBool(r, 'lastCardCall', true),
      turnSeconds: optInt(r, 'turnSeconds', 30, 10, 120),
    };
  },
  create(seats: SeatInfo[], settings, rng, now) {
    if (seats.length < 2 || seats.length > 4) throw new Error('Color Clash needs 2–4 players');
    const deck = rshuffle(rng, ccBuildDeck());
    const players: CcPlayer[] = seats.map((s) => ({ seat: s.seat, hand: [], declared: false }));
    for (let i = 0; i < settings.handSize; i++) for (const p of players) p.hand.push(deck.pop()!);
    // The opening card is always a number card; anything else is buried in the deck.
    let idx = deck.length - 1;
    while (deck[idx]!.kind !== 'num') idx--;
    const [first] = deck.splice(idx, 1);
    const lacks: Record<number, CcColor[]> = {};
    for (const s of seats) lacks[s.seat] = [];
    return {
      settings, players, deck, discard: [first!], color: first!.color as CcColor,
      turn: rint(rng, seats.length), dir: 1, phase: 'play', pendingDraw: 0, pendingKind: null, drawnCardId: null,
      vulnerable: null, lacks, deadline: now + settings.turnSeconds * 1000, version: 1, winner: null, startedAt: now,
    };
  },
  apply(prev, seat, action, rng, now): ActionResult<CcState> {
    if (prev.phase === 'finished') return fail('Game is over');
    if (!isObj(action)) return fail('Invalid action');
    const pi = prev.players.findIndex((p) => p.seat === seat);
    if (pi < 0) return fail('You are not in this game');
    const state = clone(prev);
    const events: GameEvent[] = [];
    const pl = state.players[pi]!;

    // Out-of-turn actions
    if (action.type === 'declare') {
      if (pl.hand.length !== 1 || pl.declared) return fail('Nothing to call');
      pl.declared = true;
      if (state.vulnerable === seat) state.vulnerable = null;
      events.push({ type: 'last_card', seat });
    } else if (action.type === 'catch') {
      if (state.vulnerable === null || state.vulnerable !== action.target || action.target === seat) return fail('Nobody to catch');
      const ti = state.players.findIndex((p) => p.seat === action.target);
      const drawn = drawCards(state, ti, 2, rng);
      state.vulnerable = null;
      events.push({ type: 'caught', seat: action.target, by: seat, count: drawn.length });
    } else {
      if (state.turn !== pi) return fail('Not your turn');
      if (action.type === 'play') {
        const card = pl.hand.find((c) => c.id === action.cardId);
        if (!card) return fail('You do not hold that card');
        if (!ccCanPlay(state, card)) return fail('That card cannot be played now');
        let chosen: CcColor | undefined;
        if (card.color === 'wild') {
          if (typeof action.color !== 'string' || !CC_COLORS.includes(action.color as CcColor)) return fail('Choose a color');
          chosen = action.color as CcColor;
        }
        playCard(state, pi, card, chosen, action.declare === true, rng, now, events);
      } else if (action.type === 'draw') {
        if (state.phase !== 'play') return fail('You already drew');
        doDraw(state, pi, rng, now, events);
      } else if (action.type === 'pass') {
        if (state.phase !== 'drawn') return fail('Draw a card first');
        events.push({ type: 'passed', seat });
        beginTurn(state, step(state, pi), now, events);
      } else return fail('Unknown action');
    }
    state.version++;
    return { ok: true, state, events };
  },
  view(state, seat) {
    const me = state.players.find((p) => p.seat === seat);
    const myTurn = me !== undefined && state.players[state.turn]!.seat === seat && state.phase !== 'finished';
    return {
      game: 'color-clash',
      settings: state.settings,
      players: state.players.map((p) => ({ seat: p.seat, cardCount: p.hand.length, declared: p.declared })),
      hand: me ? me.hand.map((c) => ({ ...c })) : [],
      playable: myTurn ? me!.hand.filter((c) => ccCanPlay(state, c)).map((c) => c.id) : [],
      top: state.discard[state.discard.length - 1]!,
      color: state.color,
      deckCount: state.deck.length,
      turnSeat: state.players[state.turn]!.seat,
      dir: state.dir,
      phase: state.phase,
      pendingDraw: state.pendingDraw,
      drawnCardId: myTurn ? state.drawnCardId : null,
      vulnerable: state.vulnerable,
      deadline: state.deadline,
      winner: state.winner,
      startedAt: state.startedAt,
      version: state.version,
      yourSeat: seat,
    };
  },
  version: (s) => s.version,
  deadline: (s) => s.deadline,
  timeout(prev, rng, now) {
    const state = clone(prev);
    const events: GameEvent[] = [];
    if (state.phase !== 'finished') {
      const pi = state.turn;
      events.push({ type: 'timeout', seat: state.players[pi]!.seat });
      if (state.phase === 'drawn') beginTurn(state, step(state, pi), now, events);
      else doDraw(state, pi, rng, now, events);
      if ((state.phase as string) === 'drawn' && state.turn === pi) beginTurn(state, step(state, pi), now, events);
    }
    state.version++;
    return { state, events };
  },
  result(state): GameResult | null {
    if (state.phase !== 'finished') return null;
    const left: Record<number, number> = {};
    let total = 0;
    for (const p of state.players) {
      left[p.seat] = p.hand.reduce((a, c) => a + ccCardPoints(c), 0);
      total += left[p.seat]!;
    }
    const scores: Record<number, number> = {};
    for (const p of state.players) scores[p.seat] = p.seat === state.winner ? total : -left[p.seat]!;
    const ranking = state.players.map((p) => p.seat).sort((a, b) => scores[b]! - scores[a]!);
    return { winner: state.winner, ranking, scores };
  },
  ai(state, seat, difficulty, rng): AiPlan | null {
    if (state.phase === 'finished') return null;
    const pi = state.players.findIndex((p) => p.seat === seat);
    if (pi < 0 || state.turn !== pi) return null;
    const key = `v${state.version}`;
    const delayMs = 900 + rint(rng, 900);
    if (state.vulnerable !== null && state.vulnerable !== seat && difficulty !== 'easy')
      return { key, action: { type: 'catch', target: state.vulnerable }, delayMs: 600 + rint(rng, 500) };
    const choice = ccChoosePlay(state, pi, difficulty, rng);
    if (choice) {
      const declare = state.players[pi]!.hand.length === 2 && rng.next() < CALL_RATE[difficulty];
      return { key, action: { type: 'play', cardId: choice.card.id, color: choice.color, declare }, delayMs };
    }
    if (state.phase === 'drawn') return { key, action: { type: 'pass' }, delayMs: 500 };
    return { key, action: { type: 'draw' }, delayMs };
  },
};
