import type { Geometry } from '../model';
import { box, cylinder, merge, profile, railing, type Model } from './shapes';

/** Distance of the front crane rail from the lane where trucks stop. */
export const RAIL_CRANE_FRONT = 4.8;
const SIDES = [-1, 1] as const;

/** Tracks with sleepers, crane rails and a buffer stop at the closed end. */
export function railwaySite({ tracks, railLane, quayHalf }: Geometry): Model {
  const paint = [];
  const dark = [];
  const lamps = [];
  const [from, to] = [-150, quayHalf + 700];
  const length = to - from;
  for (const z of tracks) {
    dark.push(box([length, 0.12, 3.6], [(from + to) / 2, 0.06, z], 1.4));
    for (const side of SIDES)
      paint.push(box([length, 0.18, 0.09], [(from + to) / 2, 0.24, z + side * 0.72], 1.5));
    for (let x = from + 1; x < quayHalf + 34; x += 1.6)
      paint.push(box([0.28, 0.1, 2.5], [x, 0.14, z], 0.55));
    paint.push(
      box([0.8, 1.5, 2.8], [from, 0.9, z], 1.1),
      box([2, 0.3, 0.3], [from - 1, 0.5, z], 0.7),
    );
    lamps.push(box([0.1, 0.3, 0.3], [from + 0.45, 1.8, z]));
  }
  const last = tracks.at(-1) ?? 0;
  for (const z of [railLane + RAIL_CRANE_FRONT, last + 4])
    paint.push(box([460, 0.12, 0.3], [60, 0.08, z], 1.4));
  // Signals and a small building for the shunters.
  for (const z of tracks) {
    paint.push(cylinder('y', 0.1, 4.6, [quayHalf - 360, 2.3, z + 2.4], 1.2, 8));
    dark.push(box([0.3, 1, 0.5], [quayHalf - 360, 4.4, z + 2.4], 0.8));
    lamps.push(box([0.1, 0.24, 0.24], [quayHalf - 359.8, 4.6, z + 2.4]));
  }
  paint.push(
    box([18, 4, 7], [-172, 2, tracks[1] ?? 0], 1.2),
    box([19, 0.4, 8], [-172, 4.2, tracks[1] ?? 0], 0.8),
  );
  for (let x = -178; x <= -166; x += 3)
    lamps.push(box([1.8, 1.3, 0.1], [x, 2.2, (tracks[1] ?? 0) - 3.55]));
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}

function bogie(x: number) {
  return [-1, 1].flatMap((step) =>
    SIDES.map((side) => cylinder('z', 0.46, 0.14, [x + step * 0.95, 0.72, side * 0.76], 0.6)),
  );
}

/** Wagons and engine along x. The engine is at the open end of the tracks. */
export function train(wagons: number, pitch: number): Model {
  const paint = [];
  const dark = [];
  const lamps = [];
  const half = (wagons * pitch) / 2;
  for (let index = 0; index < wagons; index += 1) {
    const x = -half + (index + 0.5) * pitch;
    for (const side of SIDES) paint.push(box([pitch - 1, 0.4, 0.22], [x, 0.98, side * 1.05], 0.8));
    for (let step = -2; step <= 2; step += 1)
      paint.push(box([0.4, 0.22, 2.4], [x + step * 3, 1.02, 0], 0.75));
    paint.push(box([1.4, 0.16, 0.24], [x + pitch / 2, 0.95, 0], 0.6));
    dark.push(...bogie(x - 4.6), ...bogie(x + 4.6));
  }
  const engine = half + 10.5;
  const body = profile(
    [
      [-1.5, 1.2],
      [1.5, 1.2],
      [1.5, 3.5],
      [1, 4.1],
      [-1, 4.1],
      [-1.5, 3.5],
    ],
    18,
    1.1,
  );
  paint.push(body.translate(engine, 0, 0), box([18.6, 0.5, 2.8], [engine, 1.1, 0], 0.7));
  dark.push(...bogie(engine - 5.4), ...bogie(engine + 5.4));
  for (const end of SIDES) {
    dark.push(box([0.1, 1, 2.2], [engine + end * 9.02, 3.1, 0], 0.9));
    for (const side of SIDES) lamps.push(box([0.1, 0.26, 0.4], [engine + end * 9.05, 1.8, side]));
  }
  for (const side of SIDES) {
    paint.push(box([14, 0.35, 0.04], [engine, 2.1, side * 1.52], 1.8));
    for (const x of [-6, -3.5, -1, 1.5, 4])
      dark.push(box([1.4, 0.7, 0.05], [engine + x, 3, side * 1.52], 0.7));
    paint.push(...railing([engine - 8.6, 1.3, side * 1.6], [engine - 7.4, 1.3, side * 1.6], 1.2));
  }
  paint.push(box([8, 0.3, 1.4], [engine, 4.25, 0], 0.8));
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}
