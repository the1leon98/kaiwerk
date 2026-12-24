import type { Day, Decision, Suggestion, Tally } from './model';
import type { Playback } from './playback';

/** Decisions count from this many simulated seconds later, so the new plan is ready in time. */
export const LEAD = 600;
/** The planner shows what has to be decided in the next hour. */
const WINDOW = 3600;
/** Suggestions disappear a bit earlier, otherwise nobody could read them. */
const READING = 120;

/** Whether all suggestions without their own decision are accepted. See planner.rs. */
export function acceptsAll(decisions: Decision[]): boolean {
  return decisions.findLast(({ container }) => container === null)?.accept ?? false;
}

export interface Open {
  id: string;
  size: 'twenty' | 'forty';
  leaves: number;
  suggestion: Suggestion;
}

/** Suggestions that can still be decided, ordered by time. */
export function openSuggestions(playback: Playback, decisions: Decision[]): Open[] {
  const first = playback.time + LEAD + READING;
  const decided = new Set(decisions.map(({ container }) => container));
  return playback.demo.day.suggestions.flatMap((suggestion) => {
    const info = playback.containers[suggestion.container];
    if (!info || suggestion.at <= first || suggestion.at > first + WINDOW) return [];
    if (decided.has(info.id)) return [];
    return [{ id: info.id, size: info.size, leaves: info.departsInHours, suggestion }];
  });
}

/** Figures of a whole day, the same as `Day::tally` in the core. */
export function tallyOf({ moves, duration, inTheWay }: Day): Tally {
  const tally: Tally = { extraMoves: 0, fetched: 0, inTheWay };
  for (const { kind, from, keys } of moves) {
    if ((keys.at(-1)?.[0] ?? 0) > duration) continue;
    if (kind === 'rehandle') tally.extraMoves += 1;
    else if (from.type === 'yard') tally.fetched += 1;
  }
  return tally;
}

/** Extra moves for 100 fetched containers. Plans can differ in how much they get done. */
export function perHundred({ extraMoves, fetched }: Tally): number {
  return fetched === 0 ? 0 : (extraMoves / fetched) * 100;
}
