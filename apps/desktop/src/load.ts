import { invoke, isTauri } from '@tauri-apps/api/core';
import type { DemoDay } from './model';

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
