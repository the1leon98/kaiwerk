import type { Geometry } from '../model';
import { box, Builder, cylinder, railing, type Model } from './shapes';
import { chair, desk, stairs } from './storehouse';

/*
 * Offices beside the warehouse on three floors. From outside a house with glass walls, inside
 * the upper floors step back, so every floor can be seen from above.
 */

const FLOOR = 3.7;
const SCREEN = '#6f93b8';
const PLANT = '#4d7358';
const WOOD = '#a08c74';
/** Way by which every floor steps back from the front. */
const STEP = 5;

interface Plan {
  /** Front, wall to the hall, and both ends. */
  front: number;
  wall: number;
  near: number;
  far: number;
}

function planOf({ warehouse }: Geometry): Plan {
  const [left, , start] = warehouse;
  return { front: left - 17.5, wall: left - 0.4, near: start + 14, far: start + 72 };
}

/** House with a glass front. It fades away together with the roof of the hall. */
export function officeShell(geometry: Geometry): Model {
  const { front, wall, near, far } = planOf(geometry);
  const [x, z] = [(front + wall) / 2, (near + far) / 2];
  const [width, depth] = [wall - front, far - near];
  const height = FLOOR * 3 + 0.4;
  const to = new Builder();
  to.dark.push(box([width - 0.3, height - 0.2, depth - 0.3], [x, height / 2, z], 1.1));
  for (let floor = 0; floor <= 3; floor += 1) {
    to.paint.push(
      box([width + 0.2, floor === 3 ? 0.7 : 0.55, depth + 0.2], [x, floor * FLOOR + 0.3, z], 1.35),
    );
  }
  for (let at = near; at <= far + 0.1; at += depth / 24) {
    to.paint.push(box([0.3, height, 0.16], [front, height / 2, at], 1.35));
  }
  for (let at = front; at <= wall; at += width / 7) {
    for (const end of [near, far])
      to.paint.push(box([0.16, height, 0.3], [at, height / 2, end], 1.35));
  }
  // Some rooms are lit.
  for (let floor = 0; floor < 3; floor += 1) {
    for (let i = 0; i < 24; i += 1) {
      if ((i * 5 + floor * 7) % 9 > 1) continue;
      const at = near + ((i + 0.5) * depth) / 24;
      to.lamps.push(box([0.05, 1.5, depth / 24 - 0.4], [front + 0.13, floor * FLOOR + 2, at]));
    }
  }
  // Entrance with a roof, machines for air on top.
  const door = far - 9;
  to.paint.push(box([3, 0.25, 6], [front - 1.4, 3.2, door], 1.4));
  for (const side of [-2.7, 2.7])
    to.paint.push(cylinder('y', 0.1, 3.1, [front - 2.6, 1.6, door + side], 1.4));
  for (let i = 0; i < 5; i += 1) {
    const at = near + 7 + i * 10.5;
    to.paint.push(box([3.2, 1.5, 2.4], [x + 2, height + 0.9, at], 1.15));
    to.dark.push(cylinder('y', 0.75, 0.12, [x + 2, height + 1.7, at], 0.9));
  }
  return to.build();
}

function plant(to: Builder, x: number, y: number, z: number): void {
  to.paint.push(cylinder('y', 0.2, 0.4, [x, y + 0.2, z], 1.5, 10));
  for (let i = 0; i < 5; i += 1) {
    const turn = i * 1.26;
    const at: [number, number, number] = [
      x + Math.cos(turn) * 0.17,
      y + 0.75 + (i % 3) * 0.17,
      z + Math.sin(turn) * 0.17,
    ];
    to.color.push(cylinder('y', 0.17, 0.42, at, PLANT, 6));
  }
}

function table(to: Builder, x: number, y: number, z: number, long: number, chairs: number): void {
  to.color.push(box([1.2, 0.06, long], [x, y + 0.74, z], WOOD));
  for (const end of [-1, 1])
    to.paint.push(box([0.8, 0.72, 0.08], [x, y + 0.36, z + end * (long / 2 - 0.4)], 1));
  for (let i = 0; i < chairs; i += 1) {
    const at = z + ((i + 0.5) / chairs - 0.5) * long;
    chair(to, [x - 0.95, y, at], -Math.PI / 2);
    chair(to, [x + 0.95, y, at], Math.PI / 2);
  }
}

/** Wall with a frame and glass above, from the front of a floor to the hall. */
function partition(to: Builder, from: number, until: number, y: number, z: number): void {
  const [x, length] = [(from + until) / 2, until - from];
  to.paint.push(
    box([length, 0.9, 0.1], [x, y + 0.45, z], 1.4),
    box([length, 0.08, 0.1], [x, y + 2.5, z], 1.4),
  );
  for (let at = from; at <= until + 0.01; at += length / Math.max(1, Math.round(length / 1.6))) {
    to.paint.push(box([0.07, 2.5, 0.1], [at, y + 1.25, z], 1.4));
  }
}

/** Rooms and furniture of all floors. */
export function offices(geometry: Geometry): Model {
  const { front, wall, near, far } = planOf(geometry);
  const to = new Builder();
  const [z, depth] = [(near + far) / 2, far - near];
  for (let floor = 0; floor < 3; floor += 1) {
    const edge = front + floor * STEP;
    const y = floor * FLOOR + 0.12;
    const x = (edge + wall) / 2;
    to.color.push(
      box(
        [wall - edge, 0.24, depth],
        [x, y - 0.12, z],
        ['#59616d', '#66707e', '#6c6358'][floor] ?? '#59616d',
      ),
    );
    to.paint.push(box([0.12, 0.45, depth], [edge, y - 0.18, z], 1.4));
    // Wall to the hall and to the far end, the other two sides are open.
    to.paint.push(box([0.2, FLOOR - 0.25, depth], [wall, y + FLOOR / 2 - 0.12, z], 1.05));
    to.paint.push(box([wall - edge, FLOOR - 0.25, 0.2], [x, y + FLOOR / 2 - 0.12, near], 1.2));
    to.paint.push(box([wall - edge, 0.5, 0.14], [x, y + 0.25, far], 1.3));
    if (floor > 0) to.paint.push(...railing([edge + 0.1, y, near], [edge + 0.1, y, far], 1.5));
    for (let at = near + 3.5; at < far; at += 7) {
      // Columns, windows to the hall and lamps at the wall.
      if (floor < 2) {
        const column = cylinder('y', 0.17, FLOOR, [edge + 0.7, y + FLOOR / 2 - 0.2, at], 1.2, 10);
        // The upper floor hangs over the back part of the lower one.
        to.paint.push(column.translate(STEP, 0, 0));
      }
      to.dark.push(box([0.08, 1.2, 4], [wall - 0.12, y + 1.75, at + 3.5 > far ? at : at + 1], 1));
    }
  }
  to.paint.push(box([0.14, 0.5, depth], [front, 0.35, z], 1.3));
  groundFloor(to, front, far);
  dispatch(to, front + STEP, wall, near, far);
  topFloor(to, front + STEP * 2, wall, near, far);
  // Stairs from floor to floor at the far end, and the shaft of the lift next to them.
  stairs(to, [front + STEP + 2, 0.12, near + 8], [front + STEP + 2, FLOOR + 0.12, near + 1.6], 1.5);
  stairs(
    to,
    [front + STEP * 2 + 1.6, FLOOR + 0.12, near + 8],
    [front + STEP * 2 + 1.6, FLOOR * 2 + 0.12, near + 1.6],
    1.4,
  );
  to.paint.push(
    box([2.3, FLOOR * 3 + 0.8, 2.3], [wall - 1.4, (FLOOR * 3 + 0.8) / 2, near + 1.4], 1.35),
  );
  for (let floor = 0; floor < 3; floor += 1) {
    to.dark.push(box([1.2, 2.1, 0.06], [wall - 1.4, floor * FLOOR + 1.2, near + 2.58], 1.6));
  }
  return to.build();
}

/** Reception, waiting area for drivers, canteen and lockers. */
function groundFloor(to: Builder, front: number, far: number): void {
  const y = 0.12;
  // Reception near the entrance.
  const desk0 = far - 8;
  to.color.push(box([0.8, 1.1, 5], [front + 6, y + 0.55, desk0], WOOD));
  to.paint.push(box([1, 0.07, 5.2], [front + 6, y + 1.13, desk0], 1.6));
  for (const at of [-1.3, 1.3]) {
    to.color.push(box([0.04, 0.34, 0.55], [front + 6.25, y + 1.36, desk0 + at], SCREEN));
    chair(to, [front + 7.3, y, desk0 + at], Math.PI / 2);
  }
  for (let i = 0; i < 3; i += 1) {
    const at = far - 3.4 - i * 4.4;
    // Sofas and small tables for waiting drivers.
    to.color.push(
      box([0.95, 0.42, 2.6], [front + 1.6, y + 0.25, at], '#51657e'),
      box([0.25, 0.5, 2.6], [front + 1.2, y + 0.65, at], '#51657e'),
      box([0.6, 0.05, 1], [front + 3, y + 0.42, at], WOOD),
    );
    plant(to, front + 1, y, at - 2.1);
  }
  partition(to, front + 0.3, front + 16.5, y, far - 17);
  // Canteen with a counter.
  for (let row = 0; row < 4; row += 1) {
    for (const x of [2.4, 6.4]) table(to, front + x, y, far - 20.4 - row * 4, 2.4, 3);
  }
  const kitchen = far - 26.4;
  to.paint.push(box([0.8, 0.95, 11], [front + 10.2, y + 0.48, kitchen], 1.5));
  to.color.push(box([0.9, 0.05, 11.1], [front + 10.2, y + 0.98, kitchen], '#7d8794'));
  for (let i = 0; i < 4; i += 1) {
    to.color.push(
      box(
        [0.5, 0.22, 0.9],
        [front + 10.2, y + 1.12, kitchen - 4 + i * 2.4],
        ['#a8947a', '#8f98a5', '#94805f', '#7c8f86'][i] ?? WOOD,
      ),
    );
  }
  for (const at of [-3.4, -1.2, 1]) {
    to.dark.push(box([0.75, 2, 1], [front + 13.6, y + 1, kitchen + at], 1.8));
    to.lamps.push(box([0.03, 0.3, 0.6], [front + 13.2, y + 1.6, kitchen + at]));
  }
  partition(to, front + 0.3, front + 16.5, y, far - 36);
  // Lockers and benches.
  for (let row = 0; row < 3; row += 1) {
    const at = far - 38.6 - row * 3.2;
    for (let i = 0; i < 12; i += 1) {
      to.color.push(
        box(
          [0.48, 1.85, 0.5],
          [front + 2 + i * 0.5, y + 0.95, at],
          i % 4 === 3 ? '#4d6684' : '#7d8794',
        ),
      );
    }
    to.color.push(box([5.6, 0.07, 0.4], [front + 4.8, y + 0.46, at + 1.3], WOOD));
  }
}

/** Open office of the dispatchers with a large screen for the yard. */
function dispatch(to: Builder, front: number, wall: number, near: number, far: number): void {
  const y = FLOOR + 0.12;
  for (let row = 0; row < 7; row += 1) {
    const at = far - 3.4 - row * 4.2;
    for (const x of [2.4, 4.1, 5.8]) {
      desk(to, [front + x, y, at], row);
      // Low wall between two rows.
      if (row % 2 === 0)
        to.color.push(box([1.66, 0.45, 0.05], [front + x, y + 1, at - 0.48], '#51657e'));
    }
    if (row % 2 === 0) plant(to, front + 7.4, y, at);
    to.paint.push(box([0.5, 1.9, 1.7], [wall - 0.5, y + 0.95, at], 1.4));
  }
  const room = far - 34;
  partition(to, front + 0.4, wall - 0.3, y, room);
  // Control room: a wall of screens and two rows of desks.
  to.dark.push(box([8, 2.1, 0.12], [front + 5.2, y + 1.7, room - 0.35], 1));
  for (let i = 0; i < 8; i += 1) {
    to.color.push(
      box(
        [1.85, 0.92, 0.03],
        [front + 2.2 + (i % 4) * 2, y + 1.2 + Math.floor(i / 4) * 1, room - 0.43],
        i % 3 === 0 ? '#547795' : SCREEN,
      ),
    );
  }
  for (const row of [0, 1]) {
    for (const x of [2.2, 4.2, 6.2]) desk(to, [front + x, y, room - 4.6 - row * 3], 1);
  }
  for (let i = 0; i < 4; i += 1)
    to.paint.push(box([0.7, 2, 0.9], [wall - 0.8, y + 1, near + 6 + i * 1.1], 0.8));
}

/** Meeting rooms and single offices. */
function topFloor(to: Builder, front: number, wall: number, near: number, far: number): void {
  const y = FLOOR * 2 + 0.12;
  const wide = wall - front;
  const size = 9.4;
  for (let room = 0; room < 5; room += 1) {
    const end = far - 0.3 - room * size;
    const at = end - size / 2;
    partition(to, front + 0.8, wall - 0.3, y, end - size);
    if (room % 2 === 0) {
      table(to, front + wide * 0.52, y, at, 5, 5);
      to.dark.push(box([0.08, 1, 1.9], [wall - 0.25, y + 1.7, at], 1));
      to.color.push(box([0.03, 0.9, 1.8], [wall - 0.31, y + 1.7, at], SCREEN));
    } else {
      for (const shift of [-2.3, 2.1]) {
        desk(to, [front + wide * 0.45, y, at + shift], room);
        to.color.push(box([0.45, 1.9, 1.5], [wall - 0.5, y + 0.95, at + shift], WOOD));
      }
    }
    plant(to, front + 1.4, y, end - 1);
  }
  to.color.push(box([2.6, 0.02, 6], [front + 3.6, y + 0.02, near + 11], '#51657e'));
}
