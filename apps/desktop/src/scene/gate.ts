import type { Geometry } from '../model';
import { beam, box, cylinder, flatRoof, merge, profile, railing, type Model } from './shapes';

const SIDES = [-1, 1] as const;

export interface Barrier {
  /** Foot of the arm and direction in which it reaches over the lane. */
  z: number;
  inbound: boolean;
}

export function barriers({ road, lanesIn, lanesOut }: Geometry): Barrier[] {
  return [
    ...lanesIn.map((lane) => ({ z: road + lane, inbound: true })),
    ...lanesOut.map((lane) => ({ z: road + lane, inbound: false })),
  ];
}

/** Gate with camera portals, lanes under a roof and the guard house. */
export function gateSite(geometry: Geometry): Model {
  const { gate, road, lanesIn, lanesOut } = geometry;
  const paint = [];
  const dark = [];
  const lamps = [];
  const lanes = [...lanesIn, ...lanesOut].map((lane) => road + lane);
  const [low, high] = [Math.min(...lanes) - 4, Math.max(...lanes) + 4];
  const middle = (low + high) / 2;
  const depth = high - low;

  // Portals with cameras read numbers and record the condition of the containers.
  for (const x of [gate - 52, gate - 46, gate + 34]) {
    for (const z of [low - 0.6, high + 0.6]) {
      paint.push(box([0.8, 7, 0.8], [x, 3.5, z], 1.1), box([1.8, 0.5, 1.8], [x, 0.25, z], 0.7));
    }
    paint.push(box([0.9, 0.9, depth + 2], [x, 7.2, middle], 1.1));
    for (const z of lanes) {
      for (const side of SIDES) {
        dark.push(box([0.6, 0.45, 0.45], [x + 0.6, 6.5, z + side * 1.5], 0.8));
        lamps.push(box([0.08, 0.14, 0.9], [x - 0.5, 6.75, z + side * 1.5]));
      }
    }
  }

  // Islands between the lanes with booths, terminals and traffic lights.
  const islands = [road, road + 6.5, road + 12.5, road - 6.5, high - 0.6, low + 0.6];
  for (const z of islands) {
    paint.push(box([26, 0.25, 1.5], [gate + 2, 0.13, z], 1.2));
    paint.push(box([0.5, 1.6, 0.5], [gate - 3, 1, z], 1.4));
    lamps.push(box([0.06, 0.5, 0.36], [gate - 3.28, 1.45, z]));
    paint.push(cylinder('y', 0.12, 3.4, [gate + 13, 1.9, z], 1.1, 8));
    lamps.push(box([0.22, 0.4, 0.4], [gate + 13, 3.7, z]));
    dark.push(cylinder('y', 0.3, 1.1, [gate - 10.4, 0.7, z], 0.8));
  }
  for (const z of [road + 6.5, road + 12.5, road]) {
    paint.push(
      box([3.4, 2.9, 1.4], [gate + 5, 1.7, z], 1.3),
      box([3.8, 0.2, 1.8], [gate + 5, 3.2, z], 0.8),
    );
    dark.push(box([3.46, 1.1, 1.46], [gate + 5, 2.1, z], 0.9));
  }

  // Roof over all lanes.
  for (const x of [gate - 8, gate + 12]) {
    for (const z of [low - 0.4, road, high + 0.4])
      paint.push(cylinder('y', 0.32, 7.6, [x, 3.8, z], 1));
  }
  // It is made of slats, so the trucks below can be seen from above.
  for (const x of [gate - 11.6, gate + 2, gate + 15.6]) {
    paint.push(box([0.8, 1, depth + 6], [x, 8.1, middle], 1.1));
  }
  for (const z of [low - 2.6, high + 2.6]) {
    paint.push(box([28, 1, 0.8], [gate + 2, 8.1, z], 1.1));
  }
  for (let z = low - 1; z < high + 2; z += 1.9) {
    paint.push(box([27.4, 0.14, 0.34], [gate + 2, 8.5, z], 0.95));
  }
  for (const z of lanes) {
    lamps.push(
      box([16, 0.12, 0.5], [gate + 2, 7.55, z]),
      box([0.1, 0.7, 1.4], [gate - 12.1, 8.1, z]),
    );
    lamps.push(box([0.1, 0.7, 1.4], [gate + 16.1, 8.1, z]));
  }

  // Guard house: two floors, windows all around, stairs, antennas and cameras.
  const [gx, gz] = [gate + 2, high + 12];
  paint.push(box([20, 0.4, 13], [gx, 0.2, gz], 0.9), box([17, 3.4, 9], [gx, 2.1, gz], 1.2));
  paint.push(
    box([18, 0.3, 10.4], [gx, 3.95, gz], 0.8),
    box([10, 3.2, 8], [gx - 2.6, 5.7, gz], 1.3),
  );
  paint.push(box([12, 0.35, 10], [gx - 2.6, 7.5, gz], 0.75));
  dark.push(box([10.1, 1.7, 8.1], [gx - 2.6, 6, gz], 0.95));
  for (let x = -7.4; x <= 2.3; x += 2.4) {
    for (const side of SIDES)
      paint.push(box([0.18, 1.8, 0.14], [gx + x, 6, gz + side * 4.08], 1.3));
  }
  for (let x = -6.6; x <= 7; x += 2.7) {
    lamps.push(box([1.7, 1.2, 0.08], [gx + x, 2.4, gz - 4.53]));
    const window = box([1.7, 1.2, 0.08], [gx + x, 2.4, gz + 4.53], 0.9);
    (Math.abs(x) < 3 ? lamps : dark).push(window);
  }
  // Door with canopy and steps.
  paint.push(
    box([1.3, 2.3, 0.12], [gx + 8.52, 1.5, gz - 3], 0.6),
    box([2, 0.16, 2.6], [gx + 9.3, 3, gz - 2], 1),
  );
  dark.push(box([0.12, 2.2, 1.2], [gx + 8.52, 1.5, gz - 2], 0.8));
  paint.push(box([1.2, 0.2, 2.2], [gx + 9.6, 0.3, gz - 2], 1.1));
  // Outside stairs to the upper floor and a walkway with railing.
  for (let step = 0; step < 14; step += 1) {
    paint.push(box([0.55, 0.1, 1.2], [gx + 9.4 - step * 0.5, 0.5 + step * 0.27, gz + 5.4], 1));
  }
  paint.push(beam([gx + 9.6, 1.4, gz + 6], [gx + 2.6, 5.2, gz + 6], 0.08, 1.3));
  paint.push(...railing([gx - 8.8, 4.1, gz - 5], [gx + 8.8, 4.1, gz - 5], 1.3));
  paint.push(...railing([gx + 8.8, 4.1, gz - 5], [gx + 8.8, 4.1, gz + 5], 1.3));
  paint.push(...flatRoof([gx - 2.6, 7.65, gz], [11.8, 9.8], 0));
  // Roof: antennas, air conditioning, search lights and cameras.
  paint.push(
    box([1.8, 1, 1.4], [gx - 5, 8.2, gz + 1], 1.1),
    box([1.4, 0.9, 1.1], [gx + 5.6, 4.6, gz + 2], 1.1),
  );
  dark.push(cylinder('y', 0.45, 0.1, [gx - 5, 8.75, gz + 1], 0.8));
  paint.push(
    cylinder('y', 0.07, 7, [gx - 1, 11, gz + 2], 1.3, 8),
    cylinder('y', 0.05, 5, [gx + 0.4, 10, gz + 2.6], 1.3, 8),
  );
  paint.push(
    box([1.8, 0.06, 0.06], [gx - 1, 13, gz + 2], 1.3),
    box([1.2, 0.06, 0.06], [gx - 1, 12.2, gz + 2], 1.3),
  );
  lamps.push(box([0.2, 0.2, 0.2], [gx - 1, 14.6, gz + 2]));
  for (const x of [-7.8, 2.6]) {
    dark.push(box([0.35, 0.3, 0.7], [gx + x, 7.1, gz - 4.7], 0.8));
    lamps.push(box([0.7, 0.45, 0.25], [gx + x + 0.9, 7.9, gz - 4.6]));
  }
  // Barriers for people, benches, bins and a hydrant.
  for (const z of [-7.6, -6.4])
    paint.push(cylinder('y', 0.14, 1.1, [gx + 12, 0.6, gz + z], 1.3, 10));
  paint.push(
    box([2.6, 2.3, 0.1], [gx + 13.6, 1.3, gz - 7], 1),
    box([2.2, 0.12, 0.5], [gx + 4, 0.75, gz - 6], 1.2),
  );
  paint.push(
    cylinder('y', 0.2, 0.9, [gx - 9.4, 0.7, gz - 6], 1.5, 10),
    box([0.7, 1, 0.7], [gx + 7, 0.7, gz - 6], 0.7),
  );
  // Patrol car.
  const car: [number, number][] = [
    [-2.2, 0.4],
    [2.2, 0.4],
    [2.2, 1],
    [1.2, 1.1],
    [0.6, 1.7],
    [-1.4, 1.7],
    [-2.2, 1.05],
  ];
  paint.push(profile(car, 1.8, 1.4, gx - 14).translate(0, 0, gz + 1));
  dark.push(box([1.84, 0.45, 1.7], [gx - 14, 1.36, gz + 0.6], 0.9));
  for (const z of [-1.35, 1.35]) {
    for (const side of SIDES)
      dark.push(cylinder('x', 0.36, 0.24, [gx - 14 + side * 0.85, 0.36, gz + 1 + z], 0.5));
  }
  lamps.push(box([1.1, 0.12, 0.3], [gx - 14, 1.78, gz + 0.8]));

  // Fence on both sides of the gate.
  paint.push(...railing([gate + 2, 0, 150], [gate + 2, 0, low - 1], 0.9));
  // Parking trucks in front of the offices.
  for (let i = 0; i < 9; i += 1) {
    paint.push(box([0.2, 0.05, 18], [gate - 52 + i * 5, 0.04, road - 40], 1.6));
  }
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}

/** Arm of a barrier. It turns around its origin. */
export function barrierArm(): Model {
  const paint = [box([0.12, 0.16, 5.2], [0, 0, 2.6], 1.7), box([0.4, 0.4, 0.8], [0, 0, -0.5], 0.8)];
  const dark = [0.8, 2.2, 3.6].map((z) => box([0.14, 0.18, 0.6], [0, 0, z], 0.9));
  return {
    paint: merge(paint),
    dark: merge(dark),
    lamps: merge([box([0.2, 0.2, 0.2], [0, 0.1, 5.1])]),
  };
}
