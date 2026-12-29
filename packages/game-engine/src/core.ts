import type { Difficulty, GameType } from '@playverse/shared';

export interface SeatInfo {
  seat: number;
  name: string;
  isAI: boolean;
  difficulty?: Difficulty;
}

export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
}

export const rint = (rng: Rng, n: number) => Math.floor(rng.next() * n);
export const rpick = <T>(rng: Rng, arr: readonly T[]): T => arr[rint(rng, arr.length)]!;
export function rshuffle<T>(rng: Rng, arr: readonly T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rint(rng, i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Deterministic RNG for tests and replays. */
export function seededRng(seed: number): Rng {
  let s = seed >>> 0;
  return {
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

export interface GameEvent {
  type: string;
  [k: string]: unknown;
}

export type ActionResult<S> = { ok: true; state: S; events: GameEvent[] } | { ok: false; error: string };

export interface GameResult {
  winner: number | null;
  /** Seats ordered best → worst. */
  ranking: number[];
  scores: Record<number, number>;
  /** Optional per-seat counters used for challenges (e.g. words solved). */
  extra?: Record<number, Record<string, number>>;
}

export interface AiPlan {
  /** Identifies the decision point; the host never schedules the same key twice for a seat. */
  key: string;
  action: unknown;
  delayMs: number;
}

/**
 * Contract every GameHub game implements. State is plain JSON so the host can snapshot it;
 * all functions are pure with respect to (state, rng, now).
 */
export interface GameModule<S = any, V = any, Settings = any> {
  type: GameType;
  minPlayers: number;
  maxPlayers: number;
  defaultSettings: Settings;
  /** Validate untrusted settings and fill defaults. Throws on invalid input. */
  parseSettings(raw: unknown): Settings;
  create(seats: SeatInfo[], settings: Settings, rng: Rng, now: number): S;
  apply(state: S, seat: number, action: unknown, rng: Rng, now: number): ActionResult<S>;
  /** Projection that is safe to send to `seat` (null = spectator). Must never leak hidden info. */
  view(state: S, seat: number | null): V;
  version(state: S): number;
  /** Absolute time at which `timeout` must be called, or null. */
  deadline(state: S): number | null;
  timeout(state: S, rng: Rng, now: number): { state: S; events: GameEvent[] };
  result(state: S): GameResult | null;
  /** Decide an action for an AI-controlled seat, or null if it has nothing to do right now. */
  ai(state: S, seat: number, difficulty: Difficulty, rng: Rng, now: number): AiPlan | null;
}

export const clone = <T>(v: T): T => structuredClone(v);

export function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

export function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export function optBool(raw: Record<string, unknown>, key: string, def: boolean): boolean {
  const v = raw[key];
  if (v === undefined) return def;
  if (typeof v !== 'boolean') throw new Error(`Setting "${key}" must be a boolean`);
  return v;
}
export function optInt(raw: Record<string, unknown>, key: string, def: number, min: number, max: number): number {
  const v = raw[key];
  if (v === undefined) return def;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
    throw new Error(`Setting "${key}" must be an integer between ${min} and ${max}`);
  return v;
}
export function optEnum<T extends string>(raw: Record<string, unknown>, key: string, def: T, allowed: readonly T[]): T {
  const v = raw[key];
  if (v === undefined) return def;
  if (typeof v !== 'string' || !allowed.includes(v as T)) throw new Error(`Setting "${key}" must be one of ${allowed.join(', ')}`);
  return v as T;
}
