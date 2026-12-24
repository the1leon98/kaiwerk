import { invoke, isTauri } from '@tauri-apps/api/core';
import type { TerminalSnapshot } from './model';

/** Loads the terminal from the Rust core. */
export async function loadTerminal(): Promise<TerminalSnapshot> {
  if (isTauri()) return invoke<TerminalSnapshot>('load_terminal');
  if (import.meta.env.DEV) {
    // Browser preview during development and in tests: saved output of the same core.
    const fixture = await import('../fixtures/demo.json');
    return fixture.default as TerminalSnapshot;
  }
  throw new Error('KAIWERK has to run as a desktop app.');
}
