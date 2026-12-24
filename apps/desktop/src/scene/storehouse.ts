import type { Geometry, Racks } from '../model';
import {
  beam,
  box,
  Builder,
  cylinder,
  merge,
  place,
  railing,
  type Model,
  type Vec,
} from './shapes';

const HALL_HEIGHT = 13;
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

const BLUE = '#54677f';
const ORANGE = '#96694f';
const YELLOW = '#a89152';
const SCREEN = '#6f93b8';

/** Inside of the warehouse: floor, racks, marked ways, work places and a gallery on two levels. */
export function storehouseInside(geometry: Geometry, racks: Racks): Model {
  const { warehouse, warehouseDoors } = geometry;
  const [left, right, front, back] = warehouse;
  const [center, width] = [(left + right) / 2, right - left];
  const to = new Builder();
  const { paint, dark, lamps, color } = to;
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
    // Frames with struts carry orange beams, two pallets between two frames.
    for (let z = racks.start - 0.75; z <= end + 0.8; z += racks.column * 2) {
      for (const side of [-0.71, 0.71]) {
        for (const edge of [-0.58, 0.58])
          color.push(box([0.09, height, 0.1], [x + side + edge, height / 2, z], BLUE));
        for (let level = 0; level < racks.levels; level += 1) {
          const y = level * racks.level + 0.3;
          const turn = level % 2 === 0 ? 0.55 : -0.55;
          color.push(beam([x + side - turn, y, z], [x + side + turn, y + 1.7, z], 0.05, BLUE));
        }
      }
    }
    for (let level = 1; level < racks.levels; level += 1) {
      for (const side of [-1.32, -0.12, 0.12, 1.32]) {
        color.push(
          box(
            [0.05, 0.13, end - racks.start + 1.5],
            [x + side, level * racks.level + 0.07, middle],
            ORANGE,
          ),
        );
      }
    }
    // Guards against collisions and a sign at both ends.
    for (const z of [racks.start - 1.3, end + 1.3]) {
      color.push(box([3, 0.3, 0.12], [x, 0.3, z], YELLOW));
      for (const side of [-1.4, 0, 1.4])
        color.push(box([0.12, 0.5, 0.12], [x + side, 0.3, z], YELLOW));
    }
    color.push(box([0.9, 0.6, 0.05], [x, height - 0.5, end + 0.95], '#c3cad4'));
    // Lines of the aisle.
    for (const side of [-1.7, 1.7])
      color.push(box([0.1, 0.03, end - racks.start + 3], [x + side, 0.13, middle], YELLOW));
  }
  for (const z of [end + 4, end + 15, racks.start - 3])
    color.push(box([width - 6, 0.03, 0.14], [center, 0.13, z], YELLOW));
  warehouseDoors.forEach((x, door) => {
    for (const side of SIDES) {
      color.push(box([0.12, 0.03, 13], [x + side * 2.6, 0.13, back - 8], YELLOW));
      // Rails of the open door, and posts that protect it.
      paint.push(box([0.1, 3.4, 0.12], [x + side * 1.9, 1.75, back - 0.35], 1));
      color.push(cylinder('y', 0.12, 1.1, [x + side * 2.25, 0.6, back - 1.3], YELLOW, 10));
    }
    // Plate that leads into the container, with its edges and controls.
    paint.push(box([3, 0.1, 2.6], [x, 0.14, back - 1.1], 0.95));
    for (const side of SIDES)
      color.push(box([0.12, 0.12, 2.6], [x + side * 1.45, 0.15, back - 1.1], YELLOW));
    paint.push(box([0.3, 0.45, 0.16], [x + 2.6, 1.5, back - 0.35], 1.4));
    color.push(
      box([0.09, 0.09, 0.04], [x + 2.6, 1.6, back - 0.45], door % 3 === 0 ? '#a8474a' : '#4f8d6d'),
    );
  });

  // Work places between the doors: desk, screen, printer and scales.
  warehouseDoors.slice(1).forEach((door, index) => {
    const x = door - 6;
    if (index % 2 === 1) {
      emptyPallets(to, x, back - 3.4, 6 + (index % 4) * 3);
      return;
    }
    desk(to, [x, 0.1, back - 3.6], 0);
    paint.push(box([1.4, 0.1, 1.4], [x + 1.9, 0.17, back - 3.4], 1.3));
    color.push(box([0.3, 0.24, 0.05], [x + 1.9, 1.3, back - 2.7], SCREEN));
    paint.push(box([0.07, 1.2, 0.07], [x + 1.9, 0.7, back - 2.66], 1));
  });
  // Charging stations at the right wall, a wrapping machine at the left one.
  for (let i = 0; i < 5; i += 1) {
    const z = back - 4 - i * 2.4;
    paint.push(box([0.5, 1.5, 0.8], [right - 0.6, 0.85, z], 1.3));
    color.push(box([0.04, 0.2, 0.35], [right - 0.87, 1.3, z], i % 2 === 0 ? '#4f8d6d' : SCREEN));
    dark.push(beam([right - 0.9, 0.9, z], [right - 1.4, 0.25, z + 0.3], 0.05, 1));
    color.push(box([2.6, 0.03, 0.1], [right - 1.9, 0.13, z + 1.2], YELLOW));
  }
  paint.push(
    cylinder('y', 0.95, 0.14, [left + 2.6, 0.2, back - 10], 1.2, 24),
    box([0.45, 2.7, 0.55], [left + 1.1, 1.45, back - 10], 1.2),
    cylinder('y', 0.14, 0.6, [left + 1.55, 1.3, back - 10], 1.7),
  );
  emptyPallets(to, left + 2.4, back - 13.5, 11);

  addGallery(to, geometry, racks);
  // Fire extinguishers with signs at the walls.
  for (let z = front + 14; z < back; z += 18) {
    color.push(
      cylinder('y', 0.12, 0.55, [right - 0.4, 0.6, z], '#a03f3f', 10),
      box([0.05, 0.4, 0.4], [right - 0.25, 1.6, z], '#a03f3f'),
    );
  }
  lamps.push(box([0.05, 0.3, 0.6], [right - 0.25, 2.3, back - 14]));
  return to.build();
}

/** Table with screen, keyboard, papers and a chair. It looks to -z. */
export function desk({ paint, dark, color }: Builder, [x, y, z]: Vec, tone: number): void {
  color.push(box([1.6, 0.05, 0.8], [x, y + 0.74, z], tone % 2 === 0 ? '#a08c74' : '#b5b9c0'));
  for (const side of SIDES) paint.push(box([0.05, 0.72, 0.7], [x + side * 0.74, y + 0.36, z], 1));
  for (const side of [-0.32, 0.32]) {
    dark.push(box([0.56, 0.35, 0.03], [x + side, y + 1.12, z - 0.2], 1));
    color.push(box([0.52, 0.31, 0.01], [x + side, y + 1.12, z - 0.18], SCREEN));
    dark.push(box([0.05, 0.2, 0.05], [x + side, y + 0.86, z - 0.22], 1));
  }
  dark.push(box([0.46, 0.02, 0.16], [x, y + 0.78, z + 0.12], 1.4));
  color.push(box([0.22, 0.02, 0.3], [x + 0.55, y + 0.78, z + 0.15], '#d5dae1'));
  chair({ dark }, [x, y, z + 0.75], 0);
}

/** Office chair. Turned by 0 it looks to -z. */
export function chair({ dark }: Pick<Builder, 'dark'>, [x, y, z]: Vec, turn: number): void {
  const parts = [
    box([0.48, 0.09, 0.46], [0, 0.48, 0], 1.6),
    box([0.46, 0.55, 0.08], [0, 0.82, 0.24], 1.6),
    cylinder('y', 0.035, 0.4, [0, 0.27, 0], 1.2, 6),
    box([0.56, 0.05, 0.06], [0, 0.06, 0], 1.2),
    box([0.06, 0.05, 0.56], [0, 0.06, 0], 1.2),
  ];
  dark.push(...place(parts, [x, y, z], turn));
}

function emptyPallets({ color }: Builder, x: number, z: number, count: number): void {
  for (let i = 0; i < count; i += 1) {
    const shift = ((i * 7) % 5) * 0.02 - 0.04;
    color.push(
      box([1.2, 0.035, 0.8], [x + shift, 0.24 + i * 0.145, z], '#8d7458'),
      box([1.2, 0.08, 0.1], [x + shift, 0.18 + i * 0.145, z - 0.34], '#7a644b'),
      box([1.2, 0.08, 0.1], [x + shift, 0.18 + i * 0.145, z + 0.34], '#7a644b'),
    );
  }
}

/**
 * Steel gallery above the exits, on two levels: orders are packed on the lower one, small parts
 * are stored on the upper one. Forklifts drive below it.
 */
function addGallery(to: Builder, { warehouse }: Geometry, racks: Racks): void {
  const { paint, dark, color } = to;
  const [left, right, front] = warehouse;
  const [from, until] = [left + 3, right - 1];
  const [center, width] = [(from + until) / 2, until - from];
  const levels = [
    { y: 4.7, edge: front + 9.2 },
    { y: 8.1, edge: front + 5.4 },
  ];
  for (const { y, edge } of levels) {
    const depth = edge - front - 0.4;
    color.push(box([width, 0.16, depth], [center, y - 0.08, edge - depth / 2], '#5c6470'));
    for (const z of [front + 0.6, edge - 0.1])
      paint.push(box([width, 0.32, 0.16], [center, y - 0.3, z], 0.9));
    for (let x = from + 1.8; x < until; x += 4.05)
      paint.push(box([0.1, 0.24, depth], [x, y - 0.28, edge - depth / 2], 0.8));
    color.push(...railing([from, y, edge - 0.05], [until, y, edge - 0.05], YELLOW));
    color.push(box([width, 0.14, 0.03], [center, y + 0.08, edge - 0.03], YELLOW));
  }
  const [low, high] = levels;
  if (!low || !high) return;
  // Columns stand in line with the racks, outside of the ways of the forklifts.
  for (let rack = 0; rack < racks.count; rack += 1) {
    const x = racks.first + rack * racks.pitch;
    paint.push(box([0.24, low.y - 0.3, 0.24], [x, (low.y - 0.3) / 2, low.edge - 0.15], 1.1));
    paint.push(
      box([0.2, high.y - low.y - 0.3, 0.2], [x, (high.y + low.y - 0.3) / 2, high.edge - 0.15], 1.1),
    );
    color.push(box([0.5, 0.7, 0.5], [x, 0.42, low.edge - 0.15], YELLOW));
  }

  // Lower level: a conveyor along the whole gallery and packing tables beside it.
  const belt = low.edge - 6.6;
  dark.push(box([width - 8, 0.06, 0.7], [center, low.y + 0.86, belt], 1.5));
  for (const side of SIDES)
    paint.push(box([width - 8, 0.16, 0.07], [center, low.y + 0.85, belt + side * 0.4], 1.4));
  for (let x = from + 5; x < until - 4; x += 3)
    paint.push(box([0.08, 0.8, 0.7], [x, low.y + 0.4, belt], 0.9));
  let count = 0;
  for (let x = from + 6; x < until - 6; x += 2.3) {
    count += 1;
    if (count % 3 === 0) continue;
    const size = 0.35 + (count % 4) * 0.07;
    color.push(
      box(
        [size + 0.15, size, size],
        [x, low.y + 0.9 + size / 2, belt],
        count % 2 === 0 ? '#a8947a' : '#94805f',
      ),
    );
  }
  for (let x = from + 7; x < until - 5; x += 6.4) {
    const z = low.edge - 3.4;
    color.push(box([2.4, 0.06, 0.95], [x, low.y + 0.88, z], '#a08c74'));
    for (const side of SIDES) {
      paint.push(box([0.07, 1.9, 0.07], [x + side * 1.15, low.y + 0.95, z - 0.42], 1.2));
      paint.push(box([0.07, 0.86, 0.07], [x + side * 1.15, low.y + 0.43, z + 0.42], 1.2));
    }
    paint.push(box([2.4, 0.05, 0.4], [x, low.y + 1.85, z - 0.35], 1.2));
    color.push(
      box([0.5, 0.36, 0.4], [x - 0.6, low.y + 1.1, z], '#a8947a'),
      box([0.4, 0.3, 0.03], [x + 0.6, low.y + 1.3, z - 0.3], SCREEN),
      box([0.34, 0.3, 0.3], [x - 0.3, low.y + 2.03, z - 0.35], '#94805f'),
      box([0.34, 0.24, 0.3], [x + 0.5, low.y + 2, z - 0.35], '#a8947a'),
    );
    // Container for waste paper and a trolley.
    color.push(box([0.6, 0.8, 0.6], [x + 2, low.y + 0.42, z + 0.6], BLUE));
    paint.push(
      box([1, 0.06, 0.6], [x + 3.4, low.y + 0.25, z + 1.4], 1.2),
      box([0.05, 0.9, 0.6], [x + 2.92, low.y + 0.6, z + 1.4], 1.2),
    );
  }

  // Upper level: shelves with boxes.
  for (let x = from + 4; x < until - 4; x += 3.1) {
    const z = high.edge - 3.6;
    for (const side of SIDES)
      color.push(box([0.05, 2, 0.6], [x + side * 1.25, high.y + 1, z], BLUE));
    for (let shelf = 0; shelf < 4; shelf += 1) {
      const y = high.y + 0.18 + shelf * 0.55;
      paint.push(box([2.5, 0.04, 0.6], [x, y, z], 1.2));
      for (let i = 0; i < 5; i += 1) {
        const seed = (Math.round(x) * 3 + shelf * 7 + i * 5) % 7;
        if (seed === 0) continue;
        const tone =
          ['#a8947a', '#5f7ea0', '#8f98a5', '#94805f', '#7c8f86', '#b5b9c0'][seed - 1] ?? BLUE;
        color.push(
          box(
            [0.4, 0.2 + (seed % 3) * 0.07, 0.46],
            [x - 0.96 + i * 0.48, y + 0.14 + (seed % 3) * 0.035, z],
            tone,
          ),
        );
      }
    }
  }

  // Stairs at the left wall: from the floor to the lower level, and on to the upper one.
  stairs(to, [from - 1.6, 0.1, low.edge + 7.4], [from - 1.6, low.y, low.edge], 1.2);
  color.push(box([3, 0.12, 1.4], [from - 0.9, low.y - 0.06, low.edge - 0.7], '#5c6470'));
  stairs(to, [from + 1.4, low.y, low.edge - 1], [from + 1.4, high.y, low.edge - 5.6], 1);
}

/** Straight stairs along z with railings. */
export function stairs({ paint, color }: Builder, from: Vec, until: Vec, width: number): void {
  const steps = Math.round((until[1] - from[1]) / 0.19);
  const [x, y, z] = from;
  for (let i = 1; i <= steps; i += 1) {
    const share = (i - 0.5) / steps;
    paint.push(
      box(
        [width, 0.05, 0.3],
        [x, y + ((until[1] - y) * i) / steps, z + (until[2] - z) * share],
        1.1,
      ),
    );
  }
  for (const side of SIDES) {
    const at = x + (side * width) / 2;
    paint.push(beam([at, y, z], [at, until[1] - 0.05, until[2]], 0.12, 0.9));
    color.push(beam([at, y + 1, z], [at, until[1] + 1, until[2]], 0.06, YELLOW));
    for (const share of [0.02, 0.35, 0.68, 0.98]) {
      const foot = y + (until[1] - y) * share;
      color.push(box([0.05, 1, 0.05], [at, foot + 0.5, z + (until[2] - z) * share], YELLOW));
    }
  }
}
