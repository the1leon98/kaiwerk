import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadBest, loadUnlearned, replan } from './load';
import type { Decision, Tally } from './model';
import type { Playback, Translation } from './playback';
import { acceptsAll, LEAD, tallyOf } from './planning';

/** Keeps the decisions of the user and exchanges the day when a new plan is ready. */
export function usePlanner(playback: Playback, onReplaced: (translate: Translation) => void) {
  const [first] = useState(() => playback.demo.day);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [state, setState] = useState<'ready' | 'busy' | 'failed'>('ready');
  const [day, setDay] = useState(first);
  const [best, setBest] = useState<Tally | null>(null);
  const [unlearned, setUnlearned] = useState<Tally | null>(null);
  /** The newest decisions, those of the shown day, and whether a plan is being calculated. */
  const work = useRef({ wanted: decisions, shown: decisions, running: false });

  useEffect(() => {
    let active = true;
    const load = (source: () => Promise<Tally>, show: (tally: Tally) => void) => {
      source().then(
        (tally) => active && show(tally),
        (error: unknown) => console.error(error),
      );
    };
    load(loadBest, setBest);
    load(loadUnlearned, setUnlearned);
    return () => {
      active = false;
    };
  }, []);

  const show = useCallback(
    (next: typeof first) => {
      onReplaced(playback.replace(next));
      setDay(next);
      setState('ready');
    },
    [playback, onReplaced],
  );

  /** Calculates one plan at a time. Decisions made meanwhile are part of the next one. */
  const run = useCallback(async () => {
    const own = work.current;
    if (own.running) return;
    own.running = true;
    setState('busy');
    while (own.wanted !== own.shown) {
      const { wanted } = own;
      try {
        const next = await replan(wanted);
        if (own.wanted !== wanted) continue;
        own.shown = wanted;
        show(next);
      } catch (error) {
        console.error(error);
        if (own.wanted !== wanted) continue;
        own.wanted = own.shown;
        playback.release();
        setDecisions(own.shown);
        setState('failed');
      }
    }
    own.running = false;
  }, [playback, show]);

  const decide = useCallback(
    (container: string | null, accept: boolean) => {
      const from = playback.time + LEAD;
      const own = work.current;
      const before = own.wanted;
      const next = [...before, { from, container, accept }];
      own.wanted = next;
      setDecisions(next);
      if (container !== null && accept === acceptsAll(before) && !own.running) {
        // The container already goes there, only its suggestion is settled now.
        own.shown = next;
        return;
      }
      // Time must not pass the first change before the new plan is known.
      playback.hold(from);
      void run();
    },
    [playback, run],
  );

  /** Back to the day without decisions. Only useful together with a restart. */
  const forget = useCallback(() => {
    work.current.wanted = [];
    work.current.shown = work.current.wanted;
    setDecisions(work.current.wanted);
    show(first);
  }, [first, show]);

  const plans = useMemo(
    () => ({ without: tallyOf(first), mine: tallyOf(day), best, unlearned }),
    [first, day, best, unlearned],
  );
  return { decisions, state, plans, decide, forget };
}
