import type { Geometry } from '../model';
import { car, customsCar, customsVan, park } from './cars';
import { box, Builder, cylinder, flatRoof, merge, railing, type Model } from './shapes';

const SIDES = [-1, 1] as const;

/** Customs area: X-ray tunnel, waiting bays, office and inspection hall. */
export function customsSite(geometry: Geometry): Model {
  const { scanner, scannerLane, inspectionDoors, inspectionZ, resultBays, resultZ } = geometry;
  const site = new Builder();
  const { paint, dark, lamps } = site;

  // X-ray tunnel: thick walls with an opening at both ends, trucks drive through.
  const [from, to] = scanner;
  const [middle, length] = [(from + to) / 2, to - from - 6];
  for (const side of SIDES) {
    paint.push(box([length, 7.4, 2.6], [middle, 3.7, scannerLane + side * 4.6], 1.1));
    // Buttresses show how thick the shielding is.
    for (let x = from + 6; x < to - 4; x += 6) {
      paint.push(box([1.2, 6.8, 0.8], [x, 3.4, scannerLane + side * 6.2], 0.85));
    }
  }
  paint.push(box([length, 1.4, 11.8], [middle, 8, scannerLane], 1.05));
  paint.push(box([10, 3.4, 8], [middle, 10.4, scannerLane], 1.2));
  for (const x of [middle - 3, middle, middle + 3]) {
    dark.push(box([1.6, 1.2, 8.1], [x, 10.6, scannerLane], 0.7));
  }
  for (const end of [from + 2.6, to - 2.6]) {
    for (const side of SIDES) {
      paint.push(cylinder('y', 0.18, 5.4, [end, 2.7, scannerLane + side * 3.4], 1.2));
      lamps.push(box([0.45, 0.45, 0.45], [end, 5.5, scannerLane + side * 3.4]));
    }
    paint.push(box([0.5, 0.5, 7.2], [end, 6.4, scannerLane], 1.2));
    lamps.push(box([0.2, 0.3, 5], [end, 6.05, scannerLane]));
  }
  paint.push(
    ...flatRoof([middle - 13, 8.7, scannerLane], [12, 11.4], 2),
    ...flatRoof([middle + 13, 8.7, scannerLane], [12, 11.4], 2),
    ...flatRoof([middle, 4.4, scannerLane - 14], [16.6, 8.6], 3),
  );
  // Control room next to the tunnel.
  paint.push(box([16, 4, 8], [middle, 2, scannerLane - 14], 1.2));
  paint.push(box([17, 0.4, 9], [middle, 4.2, scannerLane - 14], 0.8));
  for (let x = middle - 6; x <= middle + 6; x += 3) {
    lamps.push(box([2, 1.3, 0.1], [x, 2.2, scannerLane - 9.95]));
  }

  // Marked bays for containers that wait for the result.
  for (const x of resultBays) {
    for (const side of SIDES)
      paint.push(box([0.2, 0.05, 20], [x + side * 3.6, 0.04, resultZ], 1.6));
    paint.push(box([0.3, 3, 0.3], [x, 1.5, resultZ - 9], 0.9));
    lamps.push(box([0.9, 0.5, 0.15], [x, 3.1, resultZ - 8.9]));
  }

  // Office of the customs station with flags and parking cars.
  const office = 352;
  paint.push(
    box([52, 11, 17], [office, 5.5, 196], 1.2),
    box([53, 0.5, 18], [office, 11.2, 196], 0.8),
  );
  paint.push(...flatRoof([office, 11.4, 196], [52.6, 17.6], 9));
  paint.push(
    box([8, 3.6, 4], [office, 1.8, 206.4], 1.4),
    box([10, 0.4, 6], [office, 3.8, 207], 0.9),
  );
  lamps.push(box([5, 2.4, 0.1], [office, 1.6, 208.45]));
  for (let floor = 0; floor < 3; floor += 1) {
    for (let x = office - 23; x <= office + 23; x += 3.2) {
      if (floor === 0 && Math.abs(x - office) < 5) continue;
      const lit = (Math.round(x) + floor * 3) % 3 === 0;
      (lit ? lamps : dark).push(box([2, 1.5, 0.1], [x, 2 + floor * 3.5, 204.55], 0.9));
    }
  }
  for (const x of [office - 14, office - 11, office - 8]) {
    paint.push(
      cylinder('y', 0.09, 10, [x, 5, 212], 1.4, 8),
      box([1.9, 1.2, 0.05], [x + 1, 9.2, 212], 1.5),
    );
  }
  const colors = ['#59626f', '#8d949f', '#4a5a72', '#7a4c49', '#2f343c'];
  for (let i = 0; i < 12; i += 1) {
    const x = office - 22 + i * 4;
    if (Math.abs(x - office) < 6) continue;
    const own = i < 2 ? customsVan() : i < 4 ? customsCar() : car(colors[i % 5] ?? '#59626f');
    park(site, own, [x, 0, 217.4], i % 3 === 0 ? 0 : Math.PI);
    paint.push(box([0.14, 0.03, 5.6], [x + 2, 0.03, 217.4], 1.6));
  }

  // Inspection hall: floor, side walls and doors. Its roof is a separate part.
  const [first = 0, last = 0] = [inspectionDoors[0], inspectionDoors.at(-1)];
  const [left, right] = [first - 9, last + 9];
  const front = inspectionZ - 8;
  const back = front - 46;
  const center = (left + right) / 2;
  paint.push(box([right - left, 0.12, 46], [center, 0.08, front - 23], 0.75));
  paint.push(box([right - left, 9, 0.5], [center, 4.5, back], 1.1));
  for (const x of [left, right]) paint.push(box([0.5, 9, 46], [x, 4.5, front - 23], 1.1));
  for (let x = left; x <= right; x += (right - left) / 6) {
    paint.push(box([0.6, 9, 0.6], [x, 4.5, front], 1));
  }
  paint.push(box([right - left, 3.8, 0.5], [center, 7.1, front], 1.15));
  for (const x of inspectionDoors) {
    // Open roller door, ramp with rubber buffers and a work place behind it.
    paint.push(box([4.2, 0.6, 0.7], [x, 5.1, front + 0.1], 0.7));
    dark.push(
      box([0.5, 1, 0.4], [x - 1.4, 0.6, front + 0.4]),
      box([0.5, 1, 0.4], [x + 1.4, 0.6, front + 0.4]),
    );
    lamps.push(box([0.4, 0.4, 0.2], [x + 2.6, 4.4, front + 0.4]));
    paint.push(
      box([6, 0.95, 1.6], [x, 0.5, front - 24], 1.2),
      box([1.2, 1.7, 1], [x - 3, 0.9, front - 27], 0.9),
    );
    lamps.push(
      box([1, 0.6, 0.05], [x - 3, 1.9, front - 26.45]),
      box([3.6, 0.12, 0.3], [x, 7.6, front - 16]),
    );
    // Goods that have been taken out.
    for (let i = 0; i < 6; i += 1) {
      const z = front - 7 - Math.floor(i / 2) * 3;
      const height = 0.9 + ((i * 7 + x) % 3) * 0.35;
      paint.push(
        box(
          [1.1, height, 1.1],
          [x - 0.9 + (i % 2) * 1.8, height / 2 + 0.15, z],
          0.85 + (i % 3) * 0.2,
        ),
      );
    }
  }

  // Fence around the customs area.
  const [x0, x1, z0] = [from - 9, right + 5, 158];
  paint.push(
    ...railing([x0, 0, z0], [x1, 0, z0], 0.9),
    ...railing([x0, 0, z0], [x0, 0, scannerLane - 14], 0.9),
  );
  return site.build();
}

export function inspectionRoof({ inspectionDoors, inspectionZ }: Geometry): Model {
  const [first = 0, last = 0] = [inspectionDoors[0], inspectionDoors.at(-1)];
  const [center, width] = [(first + last) / 2, last - first + 20];
  const z = inspectionZ - 31;
  const paint = [box([width, 0.7, 48], [center, 9.3, z], 0.85)];
  const dark = [];
  for (let x = center - width / 2 + 6; x < center + width / 2; x += 8) {
    paint.push(box([3.4, 0.7, 30], [x, 9.9, z], 1.1));
    dark.push(box([2.8, 0.1, 29], [x, 10.3, z], 0.9));
  }
  return {
    paint: merge(paint),
    dark: merge(dark),
    lamps: merge([box([1, 0.3, 0.3], [center, 9.8, z + 24.1])]),
  };
}
