import type { Geometry } from '../model';
import { beam, box, cylinder, flatRoof, merge, railing, type Model } from './shapes';

/** Ground at the sides and behind the yard, in metres. */
export const MARGIN = 34;
/** Ground behind the last railway track. */
export const BEHIND = 26;

/** Quay edge, light masts, workshop, offices, tower, parking area and fence. */
export function yardEquipment(geometry: Geometry, half: number, depth: number): Model {
  const { blockCenters, waterside, landside, road } = geometry;
  const paint = [];
  const dark = [];
  const lamps = [];

  // Quay edge with bollards and fenders.
  paint.push(box([half * 2, 0.5, 1.2], [0, 0.12, 0.6], 1.15));
  for (let x = -half + 8; x < half; x += 14) {
    paint.push(
      cylinder('y', 0.42, 0.8, [x, 0.75, 0.8], 0.7),
      box([1.2, 0.3, 0.6], [x, 1.15, 0.8], 0.7),
    );
    dark.push(box([2, 4, 1.1], [x + 7, -2.4, -0.55], 0.55));
  }

  // Light masts between every second block and next to the other areas.
  const centers = [...blockCenters].sort((a, b) => a - b);
  const masts: [number, number][] = [];
  centers.slice(1).forEach((right, index) => {
    const x = ((centers[index] ?? right) + right) / 2;
    if (index % 2 === 0) masts.push([x, waterside + 13], [x, landside - 16]);
  });
  masts.push(
    [306, 180],
    [482, 120],
    [482, 290],
    [-360, 200],
    [-480, 200],
    [-480, 300],
    [-600, 270],
  );
  for (let x = -420; x <= 420; x += 140) masts.push([x, road + 51]);
  for (const [x, z] of masts) {
    paint.push(box([1.6, 1, 1.6], [x, 0.5, z], 0.8), cylinder('y', 0.28, 34, [x, 17, z], 0.95));
    paint.push(box([4.4, 0.3, 1.8], [x, 34, z], 0.8));
    for (const offset of [-1.6, -0.55, 0.55, 1.6]) {
      lamps.push(box([0.8, 0.35, 1.5], [x + offset, 33.7, z]));
    }
  }

  // Workshop with roller doors for cranes and vehicles.
  const hall = -400;
  paint.push(box([40, 11, 60], [hall, 5.5, 110], 1), box([41, 0.6, 61], [hall, 11.2, 110], 0.75));
  for (let x = hall - 14; x <= hall + 14; x += 9.4) {
    paint.push(box([5, 0.9, 40], [x, 11.9, 110], 1.1));
    dark.push(box([7, 7, 0.2], [x, 3.5, 140.05], 1.1));
    lamps.push(box([2.4, 0.3, 0.3], [x, 8, 140.2]));
  }

  // Office building with the control tower.
  const office = -520;
  paint.push(box([64, 15, 20], [office, 7.5, 120], 1.1));
  paint.push(box([65, 0.5, 21], [office, 15.2, 120], 0.75));
  paint.push(...flatRoof([office, 15.4, 120], [64.6, 20.6], 10));
  for (let floor = 0; floor < 4; floor += 1) {
    for (let x = office - 29; x <= office + 29; x += 3.4) {
      const lit = (Math.round(x) * 3 + floor * 7) % 5 < 2;
      const window = box([2.2, 1.6, 0.1], [x, 2.4 + floor * 3.6, 130.03], 0.9);
      (lit ? lamps : dark).push(window);
      dark.push(box([2.2, 1.6, 0.1], [x, 2.4 + floor * 3.6, 109.97], 0.9));
    }
  }
  const tower = -478;
  paint.push(box([9, 42, 9], [tower, 21, 120], 1.05), box([15, 0.7, 15], [tower, 42, 120], 0.8));
  paint.push(box([14, 0.7, 14], [tower, 47, 120], 0.8), box([13, 1, 13], [tower, 43, 120], 1.1));
  dark.push(box([12.4, 3.4, 12.4], [tower, 45, 120], 0.9));
  paint.push(...railing([-485.4, 42.3, 127.4], [-470.6, 42.3, 127.4], 1.1));
  paint.push(beam([tower, 47, 120], [tower, 58, 120], 0.3, 1.1));
  for (let y = 5; y < 40; y += 5) lamps.push(box([1, 1.6, 0.1], [tower, y, 124.53]));
  lamps.push(box([0.6, 0.6, 0.6], [tower, 58.2, 120]));

  // Shelters with tanks and a filling station for the vehicles.
  paint.push(box([26, 0.6, 14], [-430, 6.4, 215], 1), box([1, 6, 1], [-440, 3, 215], 0.8));
  paint.push(box([1, 6, 1], [-420, 3, 215], 0.8));
  for (const x of [-436, -430, -424]) {
    paint.push(box([1.4, 2.1, 0.9], [x, 1.05, 215], 1.2));
    lamps.push(box([0.8, 0.5, 0.05], [x, 1.6, 215.5]), box([3, 0.1, 0.6], [x, 6.05, 215]));
  }

  // Fence around the land side.
  paint.push(...railing([-half + 0.6, 0, depth - 0.8], [half - 0.6, 0, depth - 0.8], 0.8));
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}
