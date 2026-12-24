// Mirrors the data returned by the Rust core (crates/kaiwerk-core, demo.rs and simulation.rs).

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

export interface ContainerInfo {
  id: string;
  size: 'twenty' | 'forty';
  kind: 'standard' | 'reefer' | 'empty';
  weightKg: number;
  departure: 'truck' | 'ship';
  /** Counted from the start of the day. */
  departsInHours: number;
}

export interface Geometry {
  bay: number;
  row: number;
  tier: number;
  yardStart: number;
  yardEnd: number;
  width: number;
  blockCenters: number[];
  waterside: number;
  landside: number;
  road: number;
  deck: number;
}

export interface Layout {
  name: string;
  blocks: Block[];
  quayCranes: number;
}

export interface TerminalSnapshot {
  simulated: boolean;
  layout: Layout;
  geometry: Geometry;
  containers: (ContainerInfo & { slot: Slot; blockedBy: number })[];
  freeSlots: Slot[];
  capacityTeu: number;
  usedTeu: number;
}

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** `[time in seconds, x, y, z, heading in radians]` */
export type Key = [number, number, number, number, number];

export type MoveKind = 'import' | 'export' | 'delivery' | 'pickup' | 'rehandle';

export type Place =
  | { type: 'yard'; slot: Slot }
  | { type: 'ship'; ship: number; at: Point }
  | { type: 'truck'; truck: number };

export interface Move {
  kind: MoveKind;
  container: number;
  from: Place;
  to: Place;
  keys: Key[];
}

export interface Ship {
  name: string;
  arrives: number;
  berthed: number;
  departs: number | null;
  keys: Key[];
}

export interface Day {
  duration: number;
  arrivals: (ContainerInfo & { from: Place })[];
  ships: Ship[];
  moves: Move[];
  quayCranes: Key[][];
  blockCranes: Key[][];
  vehicles: Key[][];
  trucks: Key[][];
}

export interface DemoDay {
  start: TerminalSnapshot;
  day: Day;
}

export type Selection = { type: 'container'; index: number } | { type: 'free'; slot: Slot };

/** Jobs are shown in four colours. Both truck directions share one. */
export type JobGroup = 'import' | 'export' | 'truck' | 'rehandle';

export function jobGroup(kind: MoveKind): JobGroup {
  return kind === 'delivery' || kind === 'pickup' ? 'truck' : kind;
}

export function baysOf(container: ContainerInfo): number {
  return container.size === 'forty' ? 2 : 1;
}

export function sameSlot(a: Slot, b: Slot): boolean {
  return a.block === b.block && a.bay === b.bay && a.row === b.row && a.tier === b.tier;
}

/** Readable position, counted from 1: block, bay, row, tier. */
export function slotLabel(layout: Layout, slot: Slot): string {
  const block = layout.blocks[slot.block]?.name ?? '?';
  const bay = String(slot.bay + 1).padStart(2, '0');
  return `${block}-${bay}-${slot.row + 1}-${slot.tier + 1}`;
}

export function hasPower(layout: Layout, slot: Slot): boolean {
  const block = layout.blocks[slot.block];
  return block !== undefined && slot.bay >= block.bays - block.reeferBays;
}

/** Bottom centre of a yard position that is `bays` bays long, in metres. */
export function slotPoint(start: TerminalSnapshot, slot: Slot, bays: number): Point {
  const { geometry, layout } = start;
  const rows = layout.blocks[slot.block]?.rows ?? 0;
  return {
    x: (geometry.blockCenters[slot.block] ?? 0) - (slot.row - (rows - 1) / 2) * geometry.row,
    y: slot.tier * geometry.tier,
    z: geometry.yardStart + (slot.bay + bays / 2) * geometry.bay,
  };
}

/** The day starts at six in the morning. */
export function clock(seconds: number): string {
  const minutes = Math.floor(seconds / 60) + 6 * 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
}
