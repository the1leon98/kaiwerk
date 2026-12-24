import type { Geometry, Racks } from '../model';
import { box, cylinder, merge, profile, type Model } from './shapes';

export const HALL_HEIGHT = 13;
const SIDES = [-1, 1] as const;

/** Outside of the warehouse: walls, doors and ramps. It is hidden in the view from inside. */
export function storehouseShell({ warehouse, warehouseDoors }: Geometry): Model {
  const [left, right, front, back] = warehouse;
  const [center, width] = [(left + right) / 2, right - left];
  const paint = [];
  const dark = [];
  const lamps = [];
  paint.push(
    box(
      [width + 1.5, 0.8, back - front + 1.5],
      [center, HALL_HEIGHT + 0.4, (front + back) / 2],
      0.8,
    ),
  );
  for (let x = left + 9; x < right; x += 16) {
    paint.push(box([5, 1, 74], [x, HALL_HEIGHT + 1.2, (front + back) / 2], 1.1));
    dark.push(box([4.2, 0.1, 72], [x, HALL_HEIGHT + 1.75, (front + back) / 2], 0.9));
  }
  // Wall above the doors on the side of the road and on the other side.
  for (const z of [back, front])
    paint.push(box([width, HALL_HEIGHT - 5, 0.5], [center, HALL_HEIGHT / 2 + 2.5, z], 1.15));
  for (const x of [left, right]) {
    paint.push(
      box([0.5, HALL_HEIGHT, back - front], [x, HALL_HEIGHT / 2, (front + back) / 2], 1.1),
    );
    for (let z = front + 5; z < back; z += 7) {
      paint.push(box([0.9, HALL_HEIGHT, 0.5], [x, HALL_HEIGHT / 2, z], 0.85));
    }
  }
  let edge = left;
  for (const x of [...warehouseDoors, right + 2.1]) {
    const wall = x - 2.1 - edge;
    if (wall > 0) paint.push(box([wall, 5, 0.5], [edge + wall / 2, 2.5, back], 1.15));
    edge = x + 2.1;
  }
  for (const x of warehouseDoors) {
    paint.push(box([5, 0.6, 2.4], [x, 5.3, back + 1.1], 0.7));
    for (const side of SIDES)
      dark.push(box([0.6, 4.4, 0.7], [x + side * 2.1, 2.6, back + 0.5], 0.6));
    lamps.push(box([1.6, 0.2, 0.2], [x, 4.85, back + 1.9]));
  }
  // Trailers of the receivers wait at the other side.
  for (let i = 0; i < 4; i += 1) {
    const x = left + 14 + i * 28;
    paint.push(box([2.55, 2.9, 13.4], [x, 2.7, front - 7.4], 1.3 - i * 0.18));
    paint.push(box([2.4, 0.3, 13], [x, 1.1, front - 7.4], 0.6));
    for (const z of [-10.6, -11.9, -4]) {
      for (const side of SIDES) dark.push(cylinder('x', 0.5, 0.5, [x + side, 0.5, front + z], 0.5));
    }
  }
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}

/** Inside of the warehouse: floor, racks, marked ways and low walls. */
export function storehouseInside({ warehouse, warehouseDoors }: Geometry, racks: Racks): Model {
  const [left, right, front, back] = warehouse;
  const [center, width] = [(left + right) / 2, right - left];
  const paint = [];
  const lamps = [];
  paint.push(box([width, 0.1, back - front], [center, 0.06, (front + back) / 2], 0.62));
  // Cut walls, so the view from above stays open.
  for (const z of [front, back]) {
    paint.push(box([width, 0.9, 0.4], [center, 0.45, z], 1.2));
  }
  for (const x of [left, right])
    paint.push(box([0.4, 0.9, back - front], [x, 0.45, (front + back) / 2], 1.2));

  const end = racks.start + (racks.columns - 1) * racks.column;
  const middle = (racks.start + end) / 2;
  const height = racks.levels * racks.level + 0.4;
  for (let rack = 0; rack < racks.count; rack += 1) {
    const x = racks.first + rack * racks.pitch;
    for (let z = racks.start - 0.75; z <= end + 0.8; z += racks.column * 2) {
      for (const side of [-1.32, -0.1, 0.1, 1.32])
        paint.push(box([0.09, height, 0.12], [x + side, height / 2, z], 1.5));
    }
    for (let level = 1; level < racks.levels; level += 1) {
      for (const side of [-1.32, -0.12, 0.12, 1.32]) {
        paint.push(
          box([0.06, 0.14, end - racks.start + 1.5], [x + side, level * racks.level, middle], 1.1),
        );
      }
    }
    // Impact guard at both ends.
    for (const z of [racks.start - 1.3, end + 1.3])
      paint.push(box([3, 0.45, 0.2], [x, 0.3, z], 1.8));
    // Middle line of the aisle.
    paint.push(box([0.12, 0.03, end - racks.start], [x + racks.pitch / 2, 0.13, middle], 1.4));
  }
  for (const z of [end + 4, end + 15, racks.start - 3])
    paint.push(box([width - 6, 0.03, 0.14], [center, 0.13, z], 1.4));
  for (const x of warehouseDoors) {
    for (const side of SIDES)
      paint.push(box([0.14, 0.03, 13], [x + side * 2.6, 0.13, back - 8], 1.4));
    paint.push(box([3.4, 0.14, 2], [x, 0.14, back - 0.8], 0.9));
  }
  // Work places for papers and labels.
  for (const x of [left + 4, right - 4]) {
    paint.push(
      box([3, 1, 1.4], [x, 0.6, back - 9], 1.3),
      box([0.1, 0.7, 1.1], [x, 1.5, back - 9], 0.8),
    );
    lamps.push(box([0.05, 0.5, 0.9], [x + 0.08, 1.5, back - 9]));
  }
  return {
    paint: merge(paint),
    dark: merge([box([0.1, 0.1, 0.1], [center, 0.1, back - 9])]),
    lamps: merge(lamps),
  };
}

/** Driverless forklift, forks at +z. */
export function forklift(): Model {
  const paint = [
    profile(
      [
        [-1.5, 0.35],
        [0.9, 0.35],
        [0.9, 1],
        [-0.4, 1.35],
        [-1.5, 1.35],
      ],
      1.3,
      1.1,
    ),
    box([0.14, 3.2, 0.16], [-0.5, 1.75, 1.05], 0.8),
    box([0.14, 3.2, 0.16], [0.5, 1.75, 1.05], 0.8),
    box([1.1, 0.12, 0.16], [0, 3.3, 1.05], 0.8),
    box([0.5, 0.5, 0.5], [0, 1.6, -0.7], 1.5),
  ];
  const dark = [
    ...SIDES.flatMap((side) => [
      cylinder('x', 0.36, 0.26, [side * 0.6, 0.36, 0.6], 0.5),
      cylinder('x', 0.28, 0.24, [side * 0.56, 0.28, -1.1], 0.5),
    ]),
    box([1.32, 0.16, 1.4], [0, 0.72, -0.5], 0.6),
  ];
  const lamps = [box([1, 0.08, 0.06], [0, 1.15, -1.52]), box([0.3, 0.14, 0.3], [0, 1.92, -0.7])];
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}

/** Forks move up and down on their own. */
export function forks() {
  return merge([
    box([0.14, 0.07, 1.7], [-0.3, 0.02, 2], 0.7),
    box([0.14, 0.07, 1.7], [0.3, 0.02, 2], 0.7),
    box([1, 0.6, 0.1], [0, 0.32, 1.18], 0.8),
  ]);
}

/** Wrapped goods on a wooden pallet. Its origin is the bottom centre. */
export function pallet() {
  const parts = [
    box([1.12, 1.5, 1.12], [0, 0.92, 0], 1),
    box([1.14, 0.05, 1.14], [0, 1.68, 0], 1.25),
  ];
  for (const y of [0.55, 0.93, 1.3]) parts.push(box([1.14, 0.03, 1.14], [0, y, 0], 0.7));
  parts.push(box([1.2, 0.05, 1.2], [0, 0.14, 0], 0.6));
  for (const x of [-0.5, 0, 0.5]) parts.push(box([0.12, 0.12, 1.2], [x, 0.06, 0], 0.5));
  return merge(parts);
}
