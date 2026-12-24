import { beam, box, cylinder, merge, railing, type Model } from './shapes';

/** Height of the trolley rails of a quay crane. */
export const QUAY_TROLLEY = 38.4;
const SEA_LEG = 5;
const LAND_LEG = 29;
const SIDES = [-1, 1] as const;

/** Crane at the quay. It drives along x, its boom reaches over the ship. */
export function quayCraneFrame(): Model {
  const paint = [];
  const dark = [];
  const lamps = [];
  for (const z of [SEA_LEG, LAND_LEG]) {
    // Wheels stand on the rail, the sill beam joins both legs above them.
    paint.push(box([21, 1.5, 1.5], [0, 2.9, z], 0.92));
    for (const side of SIDES) {
      paint.push(box([7.4, 0.8, 1.1], [side * 9, 1.6, z], 0.62));
      for (const offset of [-3, -1.8, -0.6, 0.6, 1.8, 3]) {
        dark.push(cylinder('z', 0.48, 0.5, [side * 9 + offset, 0.5, z], 0.5));
      }
      paint.push(box([1.7, 36.4, 1.4], [side * 9, 21.4, z]));
    }
    paint.push(box([19.6, 1.8, 1.5], [0, 39.6, z], 0.95));
    paint.push(box([17, 1.5, 1.2], [0, 14, z], 0.92));
  }
  for (const side of SIDES) {
    const x = side * 9;
    paint.push(box([1.4, 1.7, 23], [x, 14, 17], 0.92));
    paint.push(box([1.2, 1.4, 23], [x, 39.4, 17], 0.92));
    paint.push(beam([x, 14.6, LAND_LEG - 0.5], [x, 38.8, SEA_LEG + 0.5], 0.85, 0.9));

    // Twin girder of the boom with a walkway.
    const girder = side * 2.9;
    paint.push(box([1, 2.3, 84], [girder, 41.4, -1]));
    paint.push(box([1, 0.12, 82], [side * 4, 41.6, -1], 0.6));
    paint.push(...railing([side * 4.5, 41.7, -42], [side * 4.5, 41.7, 40], 0.85));

    // Tower with the bars that hold the boom.
    paint.push(beam([side * 8.6, 40, SEA_LEG], [side * 1.9, 62, SEA_LEG + 2], 1.15));
    paint.push(beam([side * 8.6, 40, LAND_LEG], [side * 1.9, 62, SEA_LEG + 2], 0.75, 0.92));
    for (const z of [-19, -39]) {
      paint.push(beam([side * 1.9, 61.6, SEA_LEG + 1], [girder, 42.5, z], 0.36, 0.95));
    }
    lamps.push(box([0.9, 0.3, 0.9], [side * 5.2, 40.4, -20]));
    lamps.push(box([0.9, 0.3, 0.9], [side * 5.2, 40.4, 14]));
  }
  paint.push(box([5, 1.2, 1.2], [0, 62, SEA_LEG + 2]), box([10.4, 0.7, 0.7], [0, 51, SEA_LEG + 1]));
  for (let z = -42; z <= 40; z += 8.2) paint.push(box([5, 0.6, 0.6], [0, 42.8, z], 0.85));

  // Machine house with vents.
  paint.push(box([9, 4.8, 13], [0, 45.4, 30], 1.06), box([9.6, 0.4, 13.6], [0, 48, 30], 0.7));
  for (const z of [26, 29, 32]) dark.push(box([9.1, 1.4, 1.8], [0, 46, z], 0.7));
  paint.push(...railing([-4.8, 48.2, 23.6], [4.8, 48.2, 23.6], 0.85));

  // Stairs up one leg.
  for (let level = 0; level < 7; level += 1) {
    const y = 3 + level * 5.2;
    const [from, to] = level % 2 === 0 ? [30.5, 35] : [35, 30.5];
    paint.push(beam([10.9, y, from], [10.9, y + 5.2, to], 0.45, 0.72));
    paint.push(box([1.7, 0.18, 1.6], [10.6, y + 5.2, to], 0.7));
    paint.push(...railing([11.4, y + 5.2, to - 0.8], [11.4, y + 5.2, to + 0.8], 0.85));
  }
  for (const z of [30.4, 35.6]) paint.push(box([0.24, 37, 0.24], [11.4, 21, z], 0.72));
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}

/** Carriage of a quay crane with the cab of the operator. */
export function quayTrolley(): Model {
  const y = QUAY_TROLLEY;
  const paint = [
    box([6.4, 1, 5.4], [0, y + 0.9, 0], 0.8),
    box([1.4, 0.4, 5.8], [-2.6, y + 1.7, 0], 0.7),
    box([1.4, 0.4, 5.8], [2.6, y + 1.7, 0], 0.7),
    cylinder('x', 0.8, 3.4, [0, y + 2, 0], 0.65),
    box([2.6, 0.3, 2.9], [3.9, y + 0.2, 4.4], 0.9),
    box([2.6, 0.3, 2.9], [3.9, y - 2.6, 4.4], 0.9),
  ];
  const dark = [box([2.4, 2.6, 2.7], [3.9, y - 1.2, 4.4], 0.9)];
  const lamps = [
    box([0.7, 0.2, 0.4], [-2, y + 0.3, -2.6]),
    box([0.7, 0.2, 0.4], [2, y + 0.3, -2.6]),
  ];
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}

/** Crane over a block. It drives along z. */
export function blockCraneFrame(span: number, height: number): Model {
  const half = span / 2;
  const paint = [];
  const dark = [];
  const lamps = [];
  for (const side of SIDES) {
    const x = side * half;
    paint.push(box([1.1, 1, 11.4], [x, 1.7, 0], 0.9));
    paint.push(box([1, 0.9, 9.4], [x, height - 0.7, 0], 0.92));
    for (const end of SIDES) {
      paint.push(beam([x, 2, end * 4.6], [x, height, end * 4], 0.95));
      paint.push(box([0.9, 0.7, 2.6], [x, 0.95, end * 4.5], 0.6));
      for (const offset of [-0.7, 0.7]) {
        dark.push(cylinder('x', 0.42, 0.4, [x, 0.45, end * 4.5 + offset], 0.5));
      }
    }
    paint.push(beam([x, 2.4, -4.3], [x, height - 1.2, 3.7], 0.42, 0.88));
    lamps.push(box([0.8, 0.25, 0.8], [x * 0.6, height - 1, 4]));
  }
  for (const end of SIDES) {
    paint.push(box([span + 2.4, 1.7, 1], [0, height, end * 4]));
    paint.push(box([span + 2, 0.12, 0.9], [0, height + 0.2, end * 5], 0.6));
    paint.push(...railing([-half, height + 0.3, end * 5.4], [half, height + 0.3, end * 5.4], 0.85));
  }
  // Switch cabinet at one leg.
  paint.push(box([1.7, 2.7, 4.6], [half + 1.5, 3.4, 0], 1.05));
  dark.push(box([0.1, 1.5, 3], [half + 2.36, 3.5, 0], 0.8));
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}

export function blockTrolley(height: number): Model {
  const y = height + 1.2;
  return {
    paint: merge([
      box([4.2, 0.6, 9.6], [0, y, 0], 0.85),
      box([3, 1.6, 3.2], [0, y + 1, 1.8], 1.05),
      cylinder('x', 0.7, 3, [0, y + 0.9, -2], 0.65),
      box([0.4, 0.5, 9.8], [-2, y + 0.4, 0], 0.7),
      box([0.4, 0.5, 9.8], [2, y + 0.4, 0], 0.7),
    ]),
    dark: merge([box([1.9, 2.1, 1.9], [3, y - 2, 0], 0.9)]),
    lamps: merge([box([0.6, 0.2, 0.6], [-1.6, y - 0.4, 2.4])]),
  };
}

/** Frame that grips a container. Its origin is just above the container. */
export function spreader() {
  const parts = [
    box([0.5, 0.45, 11.4], [-0.45, 0, 0]),
    box([0.5, 0.45, 11.4], [0.45, 0, 0]),
    box([2, 0.9, 3.4], [0, 0.55, 0], 0.8),
  ];
  for (const end of SIDES) {
    parts.push(box([2.4, 0.5, 0.45], [0, 0, end * 5.85]));
    for (const side of SIDES)
      parts.push(box([0.3, 0.7, 0.5], [side * 1.15, -0.1, end * 5.85], 0.7));
  }
  return merge(parts);
}
