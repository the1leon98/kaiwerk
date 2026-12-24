// Mirrors the data returned by the Rust core (crates/kaiwerk-core/src/snapshot.rs).

export interface Slot {
  block: number;
  bay: number;
  row: number;
  tier: number;
}

export interface Block {
  name: string;
  bays: number;
  rows: number;
  tiers: number;
  reeferBays: number;
}

export interface Container {
  id: string;
  size: 'twenty' | 'forty';
  kind: 'standard' | 'reefer' | 'empty';
  weightKg: number;
  departure: 'truck' | 'ship';
  departsInHours: number;
  slot: Slot;
  /** Containers above that leave later and must be moved first. */
  blockedBy: number;
}

export interface TerminalSnapshot {
  simulated: boolean;
  layout: { name: string; blocks: Block[]; quayCranes: number };
  containers: Container[];
  freeSlots: Slot[];
  capacityTeu: number;
  usedTeu: number;
}

export type Selection = { type: 'container'; id: string } | { type: 'free'; slot: Slot };

/** Blocked containers count as a problem when they leave within this time. */
export const URGENT_HOURS = 12;

export function isUrgent(container: Container): boolean {
  return container.blockedBy > 0 && container.departsInHours <= URGENT_HOURS;
}

export function baysOf(container: Container): number {
  return container.size === 'forty' ? 2 : 1;
}

export function sameSlot(a: Slot, b: Slot): boolean {
  return a.block === b.block && a.bay === b.bay && a.row === b.row && a.tier === b.tier;
}

/** Readable position, counted from 1: block, bay, row, tier. */
export function slotLabel(snapshot: TerminalSnapshot, slot: Slot): string {
  const block = snapshot.layout.blocks[slot.block]?.name ?? '?';
  const bay = String(slot.bay + 1).padStart(2, '0');
  return `${block}-${bay}-${slot.row + 1}-${slot.tier + 1}`;
}

export function hasPower(snapshot: TerminalSnapshot, slot: Slot): boolean {
  const block = snapshot.layout.blocks[slot.block];
  return block !== undefined && slot.bay >= block.bays - block.reeferBays;
}

/** Used share of every block, from 0 to 1. */
export function blockFill(snapshot: TerminalSnapshot): number[] {
  const used = snapshot.layout.blocks.map(() => 0);
  for (const container of snapshot.containers) {
    used[container.slot.block] = (used[container.slot.block] ?? 0) + baysOf(container);
  }
  return snapshot.layout.blocks.map(
    (block, index) => (used[index] ?? 0) / (block.bays * block.rows * block.tiers),
  );
}

/** Finds containers by part of their number. Spaces, hyphens and case do not matter. */
export function searchContainers(
  snapshot: TerminalSnapshot,
  input: string,
  limit = 6,
): Container[] {
  const text = input.replace(/[\s-]/g, '').toUpperCase();
  if (text === '') return [];
  const matches: Container[] = [];
  for (const container of snapshot.containers) {
    if (container.id.includes(text)) matches.push(container);
    if (matches.length === limit) break;
  }
  return matches;
}

export type Direction = 'left' | 'right' | 'forward' | 'back' | 'up' | 'down';

/**
 * Moves the selection to the next container or free position. Moving sideways keeps
 * the height if possible and otherwise takes the top of the next stack.
 */
export function moveSelection(
  snapshot: TerminalSnapshot,
  selection: Selection | null,
  direction: Direction,
): Selection | null {
  if (selection === null) {
    const first = snapshot.containers[0];
    return first ? { type: 'container', id: first.id } : null;
  }
  const current =
    selection.type === 'free'
      ? { slot: selection.slot, bays: 1 }
      : findSpan(snapshot, selection.id);
  const block = current && snapshot.layout.blocks[current.slot.block];
  if (!current || !block) return selection;

  let { block: blockIndex, bay, row, tier } = current.slot;
  if (direction === 'up') tier += 1;
  if (direction === 'down') tier -= 1;
  if (direction === 'forward') bay -= 1;
  if (direction === 'back') bay += current.bays;
  if (direction === 'left') row -= 1;
  if (direction === 'right') row += 1;
  if (row < 0) {
    blockIndex -= 1;
    row = (snapshot.layout.blocks[blockIndex]?.rows ?? 0) - 1;
  } else if (row >= block.rows) {
    blockIndex += 1;
    row = 0;
  }

  const vertical = direction === 'up' || direction === 'down';
  for (let height = tier; height >= 0; height -= 1) {
    const found = at(snapshot, { block: blockIndex, bay, row, tier: height });
    if (found) return found;
    if (vertical) break;
  }
  return selection;
}

function findSpan(snapshot: TerminalSnapshot, id: string) {
  const container = snapshot.containers.find((item) => item.id === id);
  return container && { slot: container.slot, bays: baysOf(container) };
}

function at(snapshot: TerminalSnapshot, slot: Slot): Selection | null {
  const container = snapshot.containers.find(
    ({ slot: own, ...rest }) =>
      own.block === slot.block &&
      own.row === slot.row &&
      own.tier === slot.tier &&
      slot.bay >= own.bay &&
      slot.bay < own.bay + (rest.size === 'forty' ? 2 : 1),
  );
  if (container) return { type: 'container', id: container.id };
  const free = snapshot.freeSlots.find((item) => sameSlot(item, slot));
  return free ? { type: 'free', slot: free } : null;
}
