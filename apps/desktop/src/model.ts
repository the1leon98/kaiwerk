// Mirrors the data returned by the Rust core (crates/kaiwerk-core, demo.rs and simulation.rs).

export interface Slot {
  block: number;
  bay: number;
  row: number;
  tier: number;
}

export interface Block {
  name: string;
  kind: 'storage' | 'depot';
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
  departure: 'truck' | 'ship' | 'rail' | 'warehouse';
  /** Expected departure, counted from the start of the day. */
  departsInHours: number;
  /** Typical hours in the yard if the receiver decides when a truck comes, otherwise null. */
  typicalHours: number | null;
}

export interface Geometry {
  bay: number;
  row: number;
  tier: number;
  yardStart: number;
  yardEnd: number;
  blockCenters: number[];
  waterside: number;
  landside: number;
  /** Lanes of a transfer area, counted from the middle of its block. */
  transferLanes: number[];
  /** Distance of the rails of a block crane, and their ends. */
  craneGauge: number;
  craneTrack: [number, number];
  road: number;
  /** Distance of a lane from the middle of its road. */
  lane: number;
  quayHalf: number;
  /** Rails of the quay cranes, and the lane below their back part. */
  quayRails: [number, number];
  quayLane: number;
  driveLanes: [number, number];
  /** Places in front of the yard where transport vehicles wait, given as x. */
  parking: number[];
  parkingZ: number;
  /** Gap between the blocks where trucks turn around, given as x. */
  turningBay: number;
  /** Parking places of the tractors as x and z. */
  depot: [number, number][];
  /** Trucks stop here at the entrance and at the exit, given as z. */
  gates: [number, number];
  /** Lanes of the gates, given as x. */
  lanesIn: number[];
  lanesOut: number[];
  /** Lanes of the public road, given as z. */
  publicRoad: [number, number];
  /** Both lanes of the public road bend at the first `x`. Trucks appear at the second one. */
  publicWay: [[number, number], [number, number]];
  /** End of the public road as z. */
  publicEnd: number;
  /** Way around the check in front of the terminal: down and up as x, and its end as z. */
  pregateLoop: [number, number];
  pregate: number;
  forecourt: number;
  /** Trucks drive through the X-ray tunnel from the south to the north. */
  scanner: [number, number];
  scannerLane: number;
  resultBays: number[];
  resultZ: number;
  inspectionDoors: number[];
  inspectionZ: number;
  /** Walls as x and z: left, right, front, back. */
  warehouse: [number, number, number, number];
  warehouseDoors: number[];
  warehouseDock: number;
  /** Roads around the railway and the halls: two at its end as x, one behind it as z. */
  aroundRail: [number, number];
  behindRail: number;
  betweenHalls: number;
  behindHall: number;
  railLane: number;
  tracks: number[];
  train: number;
  wagon: number;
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

export type MoveKind =
  'import' | 'export' | 'delivery' | 'pickup' | 'rehandle' | 'customs' | 'rail' | 'warehouse';

export type Place =
  | { type: 'yard'; slot: Slot }
  | { type: 'ship'; ship: number; at: Point }
  | { type: 'train'; train: number; at: Point }
  | { type: 'area'; at: Point; heading: number }
  | { type: 'truck'; truck: number };

export interface Move {
  kind: MoveKind;
  container: number;
  from: Place;
  to: Place;
  keys: Key[];
}

export type ShipType = 'forward' | 'widebeam' | 'regional' | 'feeder';

export interface ShipClass {
  kind: ShipType;
  length: number;
  beam: number;
  deck: number;
  bays: number[];
  /** Rows and layers of every bay. */
  rows: number[];
  tiers: number[];
}

export interface Ship {
  name: string;
  kind: ShipType;
  arrives: number;
  berthed: number;
  departs: number | null;
  keys: Key[];
}

export interface Train {
  number: string;
  arrives: number;
  halts: number;
  departs: number | null;
  keys: Key[];
}

export type Stage =
  | 'announced'
  | 'exportfiled'
  | 'gatein'
  | 'railin'
  | 'discharged'
  | 'weighed'
  | 'checked'
  | 'stored'
  | 'declared'
  | 'assessed'
  | 'xray'
  | 'inspected'
  | 'cleared'
  | 'released'
  | 'exportcleared'
  | 'transit'
  | 'planned'
  | 'loaded'
  | 'sailed'
  | 'pickedup'
  | 'gateout'
  | 'ontrain'
  | 'trainleft'
  | 'unpacked'
  | 'depot'
  | 'staysonboard';

/** Papers of a container. A step is `[index in Day.stages, time at which it is done]`. */
export interface Cargo {
  trade: 'import' | 'export' | 'transshipment' | 'empty' | 'through';
  origin: 'ship' | 'truck' | 'rail';
  check: 'none' | 'xray' | 'inspection';
  goods: number;
  port: number;
  /** Known for import containers that a truck fetches. */
  receiver: number | null;
  steps: [number, number | null][];
}

export interface Racks {
  count: number;
  first: number;
  pitch: number;
  start: number;
  column: number;
  columns: number;
  levels: number;
  level: number;
}

/** Goods of one receiver in the warehouse. */
export interface Lot {
  goods: number;
  port: number;
  pallets: number;
  container: number | null;
  /** Hours in the warehouse at the start of the day. */
  age: number;
  at: [number, number, number][];
}

/** A pallet on a forklift from `pick` to `drop`. */
export interface Carry {
  lot: number;
  pallet: number;
  forklift: number;
  pick: number;
  drop: number;
  out: boolean;
}

export interface Warehouse {
  racks: Racks;
  lots: Lot[];
  carries: Carry[];
  forklifts: Key[][];
}

export interface Day {
  duration: number;
  arrivals: (ContainerInfo & { from: Place })[];
  ships: Ship[];
  shipClasses: ShipClass[];
  trains: Train[];
  cargo: Cargo[];
  stages: Stage[];
  warehouse: Warehouse;
  moves: Move[];
  quayCranes: Key[][];
  blockCranes: Key[][];
  vehicles: Key[][];
  trucks: Key[][];
  tractors: Key[][];
  railCranes: Key[][];
  /** New containers for which the planner knows a better position, ordered by time. */
  suggestions: Suggestion[];
  /** Containers above one with an earlier departure at the end of the day. */
  inTheWay: number;
}

/** A position in the yard and the first expected departure below it, in hours of the day. */
export interface Position {
  slot: Slot;
  belowLeaves: number | null;
  /** Chance that the container has to be moved there, from 0 to 1. */
  risk: number;
}

export interface Suggestion {
  container: number;
  /** Time at which the position is fixed. */
  at: number;
  /** Expected departure of the container in hours of the day. */
  leaves: number;
  planned: Position;
  simple: Position;
  accepted: boolean;
}

/** What the user decided, for one container or for all others. It counts from a time on. */
export interface Decision {
  from: number;
  container: string | null;
  accept: boolean;
}

/** Figures to compare plans for the same day. */
export interface Tally {
  extraMoves: number;
  fetched: number;
  inTheWay: number;
}

/** What was learned from past pickups, see forecast.rs in the core. */
export interface Model {
  /** Usual hours from storage to pickup. */
  usual: number;
  /** Factors by kind of goods (refrigerated ones last), receiver, port and size. */
  goods: number[];
  receivers: number[];
  ports: number[];
  sizes: number[];
  /** Real hours divided by typical hours, from the earliest to the latest pickup. */
  ratios: number[];
}

export interface Knowledge {
  model: Model;
  quality: {
    learnedFrom: number;
    testedOn: number;
    /** Mean error in hours with one average for all, and with the model. */
    averageError: number;
    error: number;
  };
}

export interface DemoDay {
  knowledge: Knowledge;
  start: TerminalSnapshot;
  day: Day;
}

export type Selection =
  | { type: 'container'; index: number }
  | { type: 'free'; slot: Slot }
  | { type: 'lot'; lot: number };

/** Every kind of job has its own colour. Both truck directions share one. */
export const JOB_GROUPS = [
  'import',
  'export',
  'truck',
  'rail',
  'customs',
  'warehouse',
  'rehandle',
] as const;
export type JobGroup = (typeof JOB_GROUPS)[number];

/** One value for every kind of job. */
export function perJobGroup<T>(create: (group: JobGroup) => T): Record<JobGroup, T> {
  const entries = JOB_GROUPS.map((group) => [group, create(group)]);
  return Object.fromEntries(entries) as Record<JobGroup, T>;
}

export function jobGroup(kind: MoveKind): JobGroup {
  return kind === 'delivery' || kind === 'pickup' ? 'truck' : kind;
}

/** Containers rest at customs or at the doors of the warehouse behind the railway. */
export function isAtWarehouse({ warehouse }: Geometry, at: Point): boolean {
  return at.z > warehouse[2];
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

const DAY = 24 * 60;
/** The day starts at six in the morning. */
const START = 6 * 60;

/** Day of a time: 0 is today, -1 yesterday. */
export function dayOf(seconds: number): number {
  return Math.floor((Math.floor(seconds / 60) + START) / DAY);
}

export function clock(seconds: number): string {
  const minutes = Math.floor(seconds / 60) + START - dayOf(seconds) * DAY;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}
