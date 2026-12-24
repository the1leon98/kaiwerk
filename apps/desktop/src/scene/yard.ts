import type { Geometry } from '../model';
import { beam, box, cylinder, merge, railing, type Model } from './shapes';

/** Everything on the ground that never moves: quay edge, light masts and buildings. */
export function yardEquipment(geometry: Geometry, half: number, depth: number): Model {
  const { blockCenters, waterside, landside } = geometry;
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

  // Light masts between the blocks.
  const centers = [...blockCenters].sort((a, b) => a - b);
  centers.slice(1).forEach((right, index) => {
    const x = ((centers[index] ?? right) + right) / 2;
    for (const z of [waterside + 4, landside - 4]) {
      paint.push(box([1.6, 1, 1.6], [x, 0.5, z], 0.8), cylinder('y', 0.28, 34, [x, 17, z], 0.95));
      paint.push(box([4.4, 0.3, 1.8], [x, 34, z], 0.8));
      for (const offset of [-1.6, -0.55, 0.55, 1.6]) {
        lamps.push(box([0.8, 0.35, 1.5], [x + offset, 33.7, z]));
      }
    }
  });

  // Workshop with roller doors on one side, control tower on the other.
  const hall = half - 17;
  paint.push(box([22, 10, 74], [hall, 5, 190], 1), box([23, 0.6, 75], [hall, 10.2, 190], 0.75));
  for (let z = 160; z <= 220; z += 12) {
    paint.push(box([3, 0.9, 5], [hall, 10.9, z], 1.1));
    dark.push(box([0.2, 6, 7], [hall - 11.05, 3, z], 1.1));
  }
  const tower = -half + 16;
  paint.push(box([16, 8, 26], [tower, 4, 96], 1.05), box([17, 0.5, 27], [tower, 8.2, 96], 0.75));
  paint.push(box([7, 24, 7], [tower, 12, 90], 1.1), box([12, 0.6, 12], [tower, 24, 90], 0.8));
  paint.push(box([11, 0.6, 11], [tower, 28.4, 90], 0.8), box([10, 1, 10], [tower, 24.8, 90], 1.1));
  dark.push(box([9.6, 3.2, 9.6], [tower, 26.6, 90], 0.9));
  paint.push(beam([tower, 28.6, 90], [tower, 36, 90], 0.25, 1.1));
  for (let z = 100; z <= 107; z += 3.4) {
    for (const y of [2.4, 5.8]) lamps.push(box([0.1, 1.2, 2], [tower + 8.03, y, z]));
  }

  // Fence around the land side.
  paint.push(...railing([-half + 0.6, 0, depth - 0.8], [half - 0.6, 0, depth - 0.8], 0.8));
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}
