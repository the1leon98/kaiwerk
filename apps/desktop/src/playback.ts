import { hoursLeft } from './forecast';
import { trackPoint } from './site';
import {
  baysOf,
  jobGroup,
  slotPoint,
  type ContainerInfo,
  type Day,
  type DemoDay,
  type JobGroup,
  type Key,
  type Move,
  type Place,
  type Selection,
  type Slot,
} from './model';

export interface Pose {
  x: number;
  y: number;
  z: number;
  heading: number;
}

/** Index of the last key frame that is not later than a time. */
function keyAt(keys: Key[], time: number): number {
  let low = 0;
  let high = keys.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if ((keys[middle]?.[0] ?? 0) <= time) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** Place between two key frames. A change of the heading while driving means an arc. */
export function between(a: Key, b: Key, share: number): Pose {
  const turn = b[4] - a[4];
  const [dx, dz] = [b[1] - a[1], b[3] - a[3]];
  let [sin, cos] = [0, share];
  if (Math.abs(turn) > 1e-6) {
    // Shorter chord of the same circle, turned back by the part that is still missing.
    const part = Math.sin((turn * share) / 2) / Math.sin(turn / 2);
    sin = Math.sin(((share - 1) * turn) / 2) * part;
    cos = Math.cos(((share - 1) * turn) / 2) * part;
  }
  return {
    x: a[1] + dx * cos + dz * sin,
    y: a[2] + (b[2] - a[2]) * share,
    z: a[3] + dz * cos - dx * sin,
    heading: a[4] + turn * share,
  };
}

/** Position on a path at a given time. Before and after the path its ends apply. */
export function sample(keys: Key[], time: number): Pose {
  const index = keyAt(keys, time);
  const a = keys[index];
  if (!a) throw new Error('A path needs at least one key frame');
  const b = keys[index + 1];
  if (!b || time <= a[0]) return { x: a[1], y: a[2], z: a[3], heading: a[4] };
  return between(a, b, (time - a[0]) / (b[0] - a[0]));
}

/** Distances from the middle of the container, see traffic.rs in the core. */
const AXLES = 4.3;
export const JOINT = 5.1;
/** The tractor turns in and out over this distance. */
const STEERING = 7;

/**
 * Curvature of the path of the axles between two key frames, its length, and 1 or -1 for the
 * direction. The axles are behind the position of the vehicle.
 */
function bend(a: Key, b: Key, axles: number): [curve: number, length: number, sign: number] {
  const dx = b[1] - a[1] - (Math.sin(b[4]) - Math.sin(a[4])) * axles;
  const dz = b[3] - a[3] - (Math.cos(b[4]) - Math.cos(a[4])) * axles;
  const chord = Math.hypot(dx, dz);
  if (chord < 1e-6) return [0, 0, 1];
  const turn = b[4] - a[4];
  const middle = (a[4] + b[4]) / 2;
  const sign = Math.sign(dx * Math.sin(middle) + dz * Math.cos(middle));
  const length = Math.abs(turn) < 1e-6 ? chord : (chord * turn) / 2 / Math.sin(turn / 2);
  return [(sign * turn) / length, length, sign];
}

/** How the wheels of a vehicle turn whose position is its fixed axle. */
export class Wheels {
  /** Metres driven until every key frame, less when backing. */
  private readonly driven: number[] = [0];
  private readonly curves: number[] = [];

  constructor(private readonly keys: Key[]) {
    keys.slice(1).forEach((key, index) => {
      const before = keys[index] ?? key;
      const [curve, length, sign] = bend(before, key, 0);
      this.driven.push((this.driven[index] ?? 0) + sign * length);
      // The wheels keep their angle while the vehicle stands.
      this.curves.push(length > 0 ? curve : (this.curves[index - 1] ?? 0));
    });
  }

  distance(time: number): number {
    const index = keyAt(this.keys, time);
    const [a, b] = [this.keys[index], this.keys[index + 1]];
    const from = this.driven[index] ?? 0;
    if (!a || !b || time <= a[0]) return from;
    const share = (time - a[0]) / (b[0] - a[0]);
    return from + ((this.driven[index + 1] ?? from) - from) * share;
  }

  /** Curvature of the way. The driver turns the wheels within about a second. */
  curve(time: number): number {
    let sum = 0;
    for (let step = -3; step <= 3; step += 1) {
      sum += this.curves[keyAt(this.keys, time + step * 0.15)] ?? 0;
    }
    return sum / 7;
  }
}

/** Angle between tractor and trailer. A trailer only follows an arc behind a turned tractor. */
export function jointAngle(keys: Key[], time: number): number {
  const index = keyAt(keys, time);
  const [a, b] = [keys[index], keys[index + 1]];
  if (!a || time < a[0]) return 0;
  const share = b ? (time - a[0]) / (b[0] - a[0]) : 0;
  let sum = 0;
  for (const step of [1, -1]) {
    let left = STEERING / 2;
    for (let i = index; left > 0; i += step) {
      const [from, to] = [keys[i], keys[i + 1]];
      if (!from || (!to && step > 0)) break;
      if (!to) continue;
      const [curve, length] = bend(from, to, AXLES);
      const part = i !== index ? 1 : step > 0 ? 1 - share : share;
      const way = Math.min(length * part, left);
      sum += curve * way;
      left -= way;
    }
  }
  return Math.atan(((JOINT + AXLES) * sum) / STEERING);
}

export function startOf(keys: Key[]): number {
  return keys[0]?.[0] ?? 0;
}

export function endOf(keys: Key[]): number {
  return keys[keys.length - 1]?.[0] ?? 0;
}

export type ShipStatus = 'arriving' | 'working' | 'leaving';

export interface YardState {
  usedTeu: number;
  containers: number;
  /** Used share per block, from 0 to 1. */
  fill: number[];
  /** Next free position of every stack that is not full. */
  freeSlots: Slot[];
  /** Containers above that leave later, by container index. */
  blockedBy: Map<number, number>;
}

/** What the panels show. A new object for every update. */
export interface Summary {
  time: number;
  finished: boolean;
  ships: { index: number; status: ShipStatus }[];
  trucks: number;
  trains: number[];
  jobs: { move: number; group: JobGroup }[];
  extraMoves: number;
  yard: YardState;
}

/** Finds the same thing in a day with another plan. */
export type Translation = (selection: Selection) => Selection | null;

/** Plays the timetable of the core. It only moves forward or starts again. */
export class Playback {
  containers: ContainerInfo[] = [];
  time = 0;
  /** Time stops here until the new plan for the time after it is ready. */
  private limit = Infinity;
  /** Called after the day was exchanged. The scene has to show it at once. */
  onReplaced: ((translate: Translation) => void) | null = null;
  /** Indexes of the moves that are under way. */
  active: number[] = [];
  private places: Place[] = [];
  private moving: (number | null)[] = [];
  private next = 0;
  private extraMoves = 0;
  private yardCache: YardState | null = null;
  /** Time at which a container was put into the yard. */
  private stored: (number | null)[] = [];
  /** Forecasts only change once an hour. */
  private expected: { hour: number; leaves: number[] } = { hour: -1, leaves: [] };

  constructor(public demo: DemoDay) {
    this.restart();
  }

  /**
   * Exchanges the day for one with another plan and stays at the same time. Containers that
   * arrive can have other indexes in it, so selections have to be translated.
   */
  replace(day: Day): Translation {
    const { containers, time } = this;
    this.demo = { ...this.demo, day };
    this.restart();
    this.release();
    this.advance(time);
    const translate: Translation = (selection) => {
      if (selection.type !== 'container') return selection.type === 'free' ? selection : null;
      if (selection.index < this.demo.start.containers.length) return selection;
      const id = containers[selection.index]?.id;
      const index = this.containers.findIndex((info) => info.id === id);
      return index < 0 ? null : { type: 'container', index };
    };
    this.onReplaced?.(translate);
    return translate;
  }

  get finished(): boolean {
    return this.time >= this.demo.day.duration;
  }

  /** Time does not pass this moment until the day is exchanged or `release` is called. */
  hold(at: number): void {
    this.limit = Math.min(this.limit, at);
  }

  release(): void {
    this.limit = Infinity;
  }

  restart(): void {
    const { start, day } = this.demo;
    this.containers = [...start.containers, ...day.arrivals];
    this.time = 0;
    this.active = [];
    this.next = 0;
    this.extraMoves = 0;
    this.yardCache = null;
    this.places = [
      ...start.containers.map(({ slot }): Place => ({ type: 'yard', slot })),
      ...day.arrivals.map(({ from }) => from),
    ];
    this.moving = this.places.map(() => null);
    this.expected = { hour: -1, leaves: [] };
    const stage = day.stages.indexOf('stored');
    this.stored = day.cargo.map(
      ({ steps }) => steps.find(([index]) => index === stage)?.[1] ?? null,
    );
  }

  /** Moves the time forward. Returns the containers whose resting place changed. */
  advance(seconds: number): number[] {
    const { moves, duration } = this.demo.day;
    const end = Math.max(this.time, Math.min(this.limit, duration));
    this.time = Math.min(this.time + Math.max(0, seconds), end);
    const changed: number[] = [];
    for (;;) {
      const move = moves[this.next];
      if (!move || startOf(move.keys) > this.time) break;
      this.active.push(this.next);
      this.next += 1;
    }
    this.active = this.active.filter((index) => {
      const move = this.move(index);
      const done = endOf(move.keys) <= this.time;
      if (done) {
        this.places[move.container] = move.to;
        this.moving[move.container] = null;
        if (move.kind === 'rehandle') this.extraMoves += 1;
      } else if (this.moving[move.container] !== index) {
        this.moving[move.container] = index;
      } else {
        return true;
      }
      changed.push(move.container);
      return !done;
    });
    if (changed.length > 0) this.yardCache = null;
    return changed;
  }

  move(index: number): Move {
    const move = this.demo.day.moves[index];
    if (!move) throw new Error(`Unknown move ${index}`);
    return move;
  }

  /** Hours until `share` of all such containers are fetched, or null without a forecast. */
  pickupIn(container: number, share: number): number | null {
    const typical = this.containers[container]?.typicalHours ?? null;
    const stored = this.stored[container] ?? null;
    if (typical === null || stored === null || stored > this.time) return null;
    // Forecasts are renewed every hour, as in the core.
    const now = Math.floor(this.time / 3600);
    const waited = Math.max(0, now - stored / 3600);
    return hoursLeft(this.demo.knowledge.model, typical, waited, share);
  }

  /** Expected departure in full hours from the start of the day. */
  leaves(container: number): number {
    const hour = Math.floor(this.time / 3600);
    if (this.expected.hour !== hour) this.expected = { hour, leaves: [] };
    const { leaves } = this.expected;
    // A container that is not in the yard yet has no forecast of its own to keep.
    const known = leaves[container];
    if (known !== undefined) return known;
    const left = this.pickupIn(container, 0.5);
    if (left === null) return this.containers[container]?.departsInHours ?? 0;
    return (leaves[container] = Math.round(hour + left));
  }

  /** The move a container is part of right now. */
  moveOf(container: number): number | null {
    return this.moving[container] ?? null;
  }

  place(container: number): Place {
    const place = this.places[container];
    if (!place) throw new Error(`Unknown container ${container}`);
    return place;
  }

  /** Position of a container, or null while it is outside the terminal. */
  pose(container: number): Pose | null {
    const moving = this.moveOf(container);
    if (moving !== null) return sample(this.move(moving).keys, this.time);
    const place = this.place(container);
    const info = this.containers[container];
    if (place.type === 'yard' && info) {
      return { ...slotPoint(this.demo.start, place.slot, baysOf(info)), heading: 0 };
    }
    if (place.type === 'area') return { ...place.at, heading: place.heading };
    if (place.type === 'train') {
      const train = this.trainPose(place.train);
      if (!train) return null;
      const { x, z, turn } = trackPoint(train.z, train.x + place.at.x);
      return { x, y: place.at.y, z, heading: train.heading + turn };
    }
    if (place.type !== 'ship') return null;
    const ship = this.shipPose(place.ship);
    return (
      ship && {
        x: ship.x + place.at.x,
        y: place.at.y,
        z: ship.z + place.at.z,
        heading: ship.heading,
      }
    );
  }

  shipPose(index: number): Pose | null {
    return this.visitPose(this.demo.day.ships[index]);
  }

  /** The middle of a train, as if its track was straight. See `trackPoint`. */
  trainPose(index: number): Pose | null {
    return this.visitPose(this.demo.day.trains[index]);
  }

  /** Ships and trains without a departure stay at their last position. */
  private visitPose(visit: { keys: Key[]; departs: number | null } | undefined): Pose | null {
    if (!visit || startOf(visit.keys) > this.time) return null;
    if (visit.departs !== null && this.time >= endOf(visit.keys)) return null;
    return sample(visit.keys, this.time);
  }

  truckPose(index: number): Pose | null {
    const keys = this.demo.day.trucks[index];
    if (!keys || keys.length === 0) return null;
    if (startOf(keys) > this.time || this.time >= endOf(keys)) return null;
    return sample(keys, this.time);
  }

  shipStatus(index: number): ShipStatus | null {
    const ship = this.demo.day.ships[index];
    if (!ship || !this.shipPose(index)) return null;
    if (this.time < ship.berthed) return 'arriving';
    return ship.departs !== null && this.time >= ship.departs ? 'leaving' : 'working';
  }

  yard(): YardState {
    this.yardCache ??= this.readYard();
    return this.yardCache;
  }

  summary(): Summary {
    const { ships, trucks } = this.demo.day;
    return {
      time: this.time,
      finished: this.finished,
      ships: ships.flatMap((_, index) => {
        const status = this.shipStatus(index);
        return status ? [{ index, status }] : [];
      }),
      trucks: trucks.filter((_, index) => this.truckPose(index)).length,
      trains: this.demo.day.trains.flatMap((_, index) => (this.trainPose(index) ? [index] : [])),
      jobs: this.active.map((move) => ({ move, group: jobGroup(this.move(move).kind) })),
      extraMoves: this.extraMoves,
      yard: this.yard(),
    };
  }

  private readYard(): YardState {
    const { layout } = this.demo.start;
    const stacks = layout.blocks.map((block) =>
      Array.from({ length: block.bays * block.rows }, (): number[] => []),
    );
    let usedTeu = 0;
    let containers = 0;
    const used = layout.blocks.map(() => 0);
    this.containers.forEach((info, index) => {
      const place = this.place(index);
      if (place.type !== 'yard' || this.moveOf(index) !== null) return;
      const { block, bay, row, tier } = place.slot;
      const bays = baysOf(info);
      containers += 1;
      usedTeu += bays;
      used[block] = (used[block] ?? 0) + bays;
      const rows = layout.blocks[block]?.rows ?? 0;
      for (let part = 0; part < bays; part += 1) {
        const stack = stacks[block]?.[(bay + part) * rows + row];
        if (stack) stack[tier] = index;
      }
    });

    const freeSlots: Slot[] = [];
    const blockedBy = new Map<number, number>();
    layout.blocks.forEach((block, blockIndex) => {
      stacks[blockIndex]?.forEach((stack, position) => {
        const bay = Math.floor(position / block.rows);
        const row = position % block.rows;
        if (stack.length < block.tiers) {
          freeSlots.push({ block: blockIndex, bay, row, tier: stack.length });
        }
        stack.forEach((index, tier) => {
          if (tier === stack.length - 1) return;
          const hours = this.leaves(index);
          const count = stack.slice(tier + 1).filter((above) => this.leaves(above) > hours).length;
          if (count > 0) blockedBy.set(index, count);
        });
      });
    });
    return {
      usedTeu,
      containers,
      fill: layout.blocks.map(
        (block, index) => (used[index] ?? 0) / (block.bays * block.rows * block.tiers),
      ),
      freeSlots,
      blockedBy,
    };
  }

  /** Blocked containers count as urgent when they leave within this many hours. */
  static readonly URGENT_HOURS = 12;

  isUrgent(container: number): boolean {
    const info = this.containers[container];
    if (!info || !this.yard().blockedBy.has(container)) return false;
    return this.leaves(container) - this.time / 3600 <= Playback.URGENT_HOURS;
  }
}
