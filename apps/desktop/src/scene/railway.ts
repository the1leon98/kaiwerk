import type { Geometry } from '../model';
import { SITE, trackPoint, type Outline } from '../site';
import { ribbon } from './outline';
import { box, cylinder, merge, profile, railing, type Model } from './shapes';

/** Distance of the front crane rail from the lane where trucks stop. */
export const RAIL_CRANE_FRONT = 4.8;
/** Distance of the two crane rails. The cranes reach over the last track with their girders. */
export const RAIL_CRANE_SPAN = 41;
const SIDES = [-1, 1] as const;
/** Where the tracks end in the south, and how far trains can be seen in the north. */
const END = 560;
const NORTH = -1500;
/** From here on the tracks run together, so the switches are drawn without sleepers. */
const STRAIGHT = -165;

/** Tracks with sleepers, crane rails and a buffer stop at the closed end. */
export function railwaySite({ tracks, railLane }: Geometry): Model {
  const paint = [];
  const dark = [];
  const lamps = [];
  const middle = (END + STRAIGHT) / 2;
  for (const z of tracks) {
    dark.push(box([END - STRAIGHT, 0.12, 3.6], [middle, 0.06, z], 1.4));
    for (const side of SIDES)
      paint.push(box([END - STRAIGHT, 0.18, 0.09], [middle, 0.24, z + side * 0.72], 1.5));
    for (let x = STRAIGHT + 1; x < END; x += 1.6)
      paint.push(box([0.28, 0.1, 2.5], [x, 0.14, z], 0.55));
    paint.push(
      box([0.8, 1.5, 2.8], [END, 0.9, z], 1.1),
      box([2, 0.3, 0.3], [END + 1, 0.5, z], 0.7),
    );
    lamps.push(box([0.1, 0.3, 0.3], [END - 0.45, 1.8, z]));
    const way: Outline = [];
    for (let x = STRAIGHT; x > NORTH; x -= 8) {
      const point = trackPoint(z, x);
      way.push([point.x, point.z]);
    }
    addTrack(paint, dark, way, 0.12);
  }
  for (const way of [...SITE.rails, ...SITE.yardRails]) addTrack(paint, dark, way, 0.06);
  const front = railLane + RAIL_CRANE_FRONT;
  for (const z of [front, front + RAIL_CRANE_SPAN])
    paint.push(box([680, 0.12, 0.3], [205, 0.08, z], 1.4));
  // Signals in front of the switches.
  for (const z of tracks) {
    paint.push(cylinder('y', 0.1, 4.6, [STRAIGHT + 20, 2.3, z + 2.2], 1.2, 8));
    dark.push(box([0.3, 1, 0.5], [STRAIGHT + 20, 4.4, z + 2.2], 0.8));
    lamps.push(box([0.1, 0.24, 0.24], [STRAIGHT + 20.2, 4.6, z + 2.2]));
  }
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}

type Parts = ReturnType<typeof box>[];

/** Two rails on ballast along any line. */
function addTrack(paint: Parts, dark: Parts, way: Outline, height: number): void {
  dark.push(ribbon(way, 3.4, height));
  for (const side of SIDES) paint.push(ribbon(shifted(way, side * 0.72), 0.14, height + 0.12));
}

/** The same line, moved to its side. */
function shifted(way: Outline, distance: number): Outline {
  return way.map(([x, z], index) => {
    const [ax, az] = way[index - 1] ?? [x, z];
    const [bx, bz] = way[index + 1] ?? [x, z];
    const length = Math.hypot(bx - ax, bz - az) || 1;
    return [x + ((bz - az) / length) * distance, z - ((bx - ax) / length) * distance];
  });
}

function bogie(x: number) {
  return [-1, 1].flatMap((step) =>
    SIDES.map((side) => cylinder('z', 0.46, 0.14, [x + step * 0.95, 0.72, side * 0.76], 0.6)),
  );
}

/** One wagon along x. */
export function wagon(pitch: number): Model {
  const paint = [];
  for (const side of SIDES) paint.push(box([pitch - 1, 0.4, 0.22], [0, 0.98, side * 1.05], 0.8));
  for (let step = -2; step <= 2; step += 1)
    paint.push(box([0.4, 0.22, 2.4], [step * 3, 1.02, 0], 0.75));
  paint.push(box([1.4, 0.16, 0.24], [pitch / 2, 0.95, 0], 0.6));
  return {
    paint: merge(paint),
    dark: merge([...bogie(-4.6), ...bogie(4.6)]),
    lamps: merge([]),
  };
}

/** Length of an engine with its couplings. */
export const ENGINE = 20;

/** Engine along x. */
export function engine(): Model {
  const paint = [];
  const lamps = [];
  const dark = [...bogie(-5.4), ...bogie(5.4)];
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
  paint.push(body, box([18.6, 0.5, 2.8], [0, 1.1, 0], 0.7));
  for (const end of SIDES) {
    dark.push(box([0.1, 1, 2.2], [end * 9.02, 3.1, 0], 0.9));
    for (const side of SIDES) lamps.push(box([0.1, 0.26, 0.4], [end * 9.05, 1.8, side]));
  }
  for (const side of SIDES) {
    paint.push(box([14, 0.35, 0.04], [0, 2.1, side * 1.52], 1.8));
    for (const x of [-6, -3.5, -1, 1.5, 4])
      dark.push(box([1.4, 0.7, 0.05], [x, 3, side * 1.52], 0.7));
    paint.push(...railing([-8.6, 1.3, side * 1.6], [-7.4, 1.3, side * 1.6], 1.2));
  }
  paint.push(box([8, 0.3, 1.4], [0, 4.25, 0], 0.8));
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}
