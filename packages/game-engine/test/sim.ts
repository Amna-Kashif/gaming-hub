import type { Difficulty } from '@playverse/shared';
import { type GameModule, type Rng, type SeatInfo, seededRng } from '../src';

/** RNG that yields the given dice faces first, then falls back to a seeded stream. */
export function diceRng(...faces: number[]): Rng {
  const q = faces.slice();
  const fallback = seededRng(7);
  return { next: () => (q.length ? (q.shift()! - 1) / 6 + 0.01 : fallback.next()) };
}

export const seats = (n: number, diffs: Difficulty[] = []): SeatInfo[] =>
  Array.from({ length: n }, (_, i) => ({ seat: i, name: `P${i}`, isAI: true, difficulty: diffs[i] ?? 'medium' }));

/**
 * Drives a game to completion with AI on every seat, the same way the server does:
 * schedule each AI plan once per key, fire the earliest of (AI plans, engine deadline).
 */
export function simulate<S>(mod: GameModule<S>, n: number, diffs: Difficulty[], seed: number, onStep?: (s: S) => void) {
  const rng = seededRng(seed);
  const ss = seats(n, diffs);
  let now = 1_000_000;
  let state = mod.create(ss, mod.parseSettings({}), rng, now);
  const pending = new Map<number, { key: string; at: number; action: unknown }>();
  const done = new Map<number, string>();
  let steps = 0;
  let rejected = 0;
  while (!mod.result(state)) {
    if (++steps > 20000) throw new Error('Game did not terminate');
    for (const s of ss) {
      if (pending.has(s.seat)) continue;
      const plan = mod.ai(state, s.seat, s.difficulty!, rng, now);
      if (plan && done.get(s.seat) !== plan.key) pending.set(s.seat, { key: plan.key, at: now + plan.delayMs, action: plan.action });
    }
    const deadline = mod.deadline(state);
    let next: { seat: number; at: number } | null = null;
    for (const [seat, p] of pending) if (!next || p.at < next.at) next = { seat, at: p.at };
    if (next && (deadline === null || next.at <= deadline)) {
      const p = pending.get(next.seat)!;
      pending.delete(next.seat);
      done.set(next.seat, p.key);
      now = Math.max(now, next.at);
      const fresh = mod.ai(state, next.seat, ss[next.seat]!.difficulty!, rng, now);
      // a plan is stale if the decision point changed since it was scheduled
      if (!fresh || fresh.key !== p.key) continue;
      const res = mod.apply(state, next.seat, p.action, rng, now);
      if (res.ok) state = res.state;
      else rejected++;
    } else if (deadline !== null) {
      now = Math.max(now, deadline);
      state = mod.timeout(state, rng, now).state;
    } else throw new Error('Stalled: no plans and no deadline');
    onStep?.(state);
  }
  return { state, result: mod.result(state)!, steps, rejected, durationMs: now - 1_000_000 };
}
