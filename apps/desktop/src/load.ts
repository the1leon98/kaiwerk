import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Day, Decision, DemoDay, Tally } from './model';
import { tallyOf } from './planning';

/** Loads the simulated day from the Rust core. */
export async function loadDay(): Promise<DemoDay> {
  if (isTauri()) return invoke<DemoDay>('load_day');
  if (import.meta.env.DEV) {
    // Browser preview during development and in tests: saved output of the same core.
    const fixture = await import('../fixtures/demo.json');
    return fixture.default as unknown as DemoDay;
  }
  throw new Error('KAIWERK has to run as a desktop app.');
}

/** Figures of the day in which all suggestions are accepted from the start. */
export async function loadBest(): Promise<Tally> {
  if (isTauri()) return invoke<Tally>('best_tally');
  return tallyOf(await plannedFixture());
}

/** The same if the planner only knew the average time until a pickup. */
export async function loadUnlearned(): Promise<Tally> {
  if (isTauri()) return invoke<Tally>('unlearned_tally');
  // The preview has no such day. Its own figures only fill the table.
  return tallyOf((await loadDay()).day);
}

/** Calculates the day again with the decisions of the user. */
export async function replan(decisions: Decision[]): Promise<Day> {
  if (isTauri()) return invoke<Day>('replan', { decisions });
  // The preview only knows one other day: everything is accepted from 06:15.
  return plannedFixture();
}

async function plannedFixture(): Promise<Day> {
  if (!import.meta.env.DEV) throw new Error('KAIWERK has to run as a desktop app.');
  const fixture = await import('../fixtures/planned.json');
  return fixture.default as unknown as Day;
}
