import type { Geometry } from '../model';
import { car, customsCar, customsVan, park } from './cars';
import { box, Builder, cylinder, flatRoof, merge, railing, type Model } from './shapes';

const SIDES = [-1, 1] as const;

/** Middle and size of the office of the customs station. */
const OFFICE = { x: -165, z: 489, width: 52, depth: 15 } as const;
/** Way from the containers at the doors into the inspection hall, and its depth. */
const DOOR = 8;
const HALL = 22;

/** Customs area: X-ray tunnel, waiting bays, office and inspection hall. */
export function customsSite(geometry: Geometry): Model {
  const { scanner, scannerLane, inspectionDoors, inspectionZ, resultBays, resultZ } = geometry;
  const site = new Builder();
  const { paint, dark, lamps } = site;

  // X-ray tunnel: thick walls with an opening at both ends, trucks drive through.
  const [to, from] = scanner;
  const [middle, length] = [(from + to) / 2, to - from - 6];
  for (const side of SIDES) {
    paint.push(box([length, 7.4, 2.6], [middle, 3.7, scannerLane + side * 4.6], 1.1));
    // Buttresses show how thick the shielding is.
    for (let x = from + 6; x < to - 4; x += 6) {
      paint.push(box([1.2, 6.8, 0.8], [x, 3.4, scannerLane + side * 6.2], 0.85));
    }
  }
  paint.push(box([length, 1.4, 11.8], [middle, 8, scannerLane], 1.05));
  // Control room on top.
  paint.push(box([12, 3.4, 8], [middle, 10.4, scannerLane], 1.2));
  for (const side of SIDES) {
    for (const x of [middle - 3.6, middle, middle + 3.6])
      lamps.push(box([2.4, 1.3, 0.1], [x, 10.7, scannerLane + side * 4.02]));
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
  );

  // Marked bays for containers that wait for the result.
  for (const x of resultBays) {
    for (const side of SIDES)
      paint.push(box([0.2, 0.05, 18], [x + side * 3.6, 0.06, resultZ], 1.6));
    paint.push(box([0.3, 3, 0.3], [x, 1.5, resultZ + 9], 0.9));
    lamps.push(box([0.9, 0.5, 0.15], [x, 3.1, resultZ + 8.9]));
  }

  // Office of the customs station with flags and parking cars.
  const { x: office, z, width, depth } = OFFICE;
  const face = z - depth / 2;
  paint.push(
    box([width, 11, depth], [office, 5.5, z], 1.2),
    box([width + 1, 0.5, depth + 1], [office, 11.2, z], 0.8),
  );
  paint.push(...flatRoof([office, 11.4, z], [width + 0.6, depth + 0.6], 9));
  paint.push(
    box([8, 3.6, 3], [office, 1.8, face - 1.5], 1.4),
    box([10, 0.4, 5], [office, 3.8, face - 2], 0.9),
  );
  lamps.push(box([5, 2.4, 0.1], [office, 1.6, face - 3.05]));
  for (let floor = 0; floor < 3; floor += 1) {
    for (let x = office - 23; x <= office + 23; x += 3.2) {
      const lit = (Math.round(Math.abs(x)) + floor * 3) % 3 === 0;
      if (floor > 0 || Math.abs(x - office) >= 5) {
        (lit ? lamps : dark).push(box([2, 1.5, 0.1], [x, 2 + floor * 3.5, face - 0.05], 0.9));
      }
      dark.push(box([2, 1.5, 0.1], [x, 2 + floor * 3.5, z + depth / 2 + 0.05], 0.9));
    }
  }
  for (const x of [office - 14, office - 11, office - 8]) {
    paint.push(
      cylinder('y', 0.09, 10, [x, 5, face - 5], 1.4, 8),
      box([1.9, 1.2, 0.05], [x + 1, 9.2, face - 5], 1.5),
    );
  }
  const colors = ['#59626f', '#8d949f', '#4a5a72', '#7a4c49', '#2f343c'];
  for (let i = 0; i < 8; i += 1) {
    const x = office - 14 + i * 4;
    const own = i < 2 ? customsVan() : i < 4 ? customsCar() : car(colors[i % 5] ?? '#59626f');
    park(site, own, [x, 0, face - 12.4], i % 3 === 0 ? 0 : Math.PI);
    paint.push(box([0.14, 0.03, 5.6], [x + 2, 0.06, face - 12.4], 1.6));
  }

  // Inspection hall: floor, side walls and doors. Its roof is a separate part.
  const { left, right, front, back, center } = hallOf(geometry);
  const inside = (front + back) / 2;
  paint.push(box([right - left, 0.12, HALL], [center, 0.08, inside], 0.75));
  paint.push(box([right - left, 9, 0.5], [center, 4.5, back], 1.1));
  for (const x of [left, right]) paint.push(box([0.5, 9, HALL], [x, 4.5, inside], 1.1));
  for (let x = left; x <= right; x += (right - left) / 6) {
    paint.push(box([0.6, 9, 0.6], [x, 4.5, front], 1));
  }
  paint.push(box([right - left, 3.8, 0.5], [center, 7.1, front], 1.15));
  for (const x of inspectionDoors) {
    // Open roller door, ramp with rubber buffers and a work place behind it.
    paint.push(box([4.2, 0.6, 0.7], [x, 5.1, front - 0.1], 0.7));
    dark.push(
      box([0.5, 1, 0.4], [x - 1.4, 0.6, front - 0.4]),
      box([0.5, 1, 0.4], [x + 1.4, 0.6, front - 0.4]),
    );
    lamps.push(box([0.4, 0.4, 0.2], [x + 2.6, 4.4, front - 0.4]));
    paint.push(
      box([6, 0.95, 1.6], [x, 0.5, front + 17], 1.2),
      box([1.2, 1.7, 1], [x - 3, 0.9, front + 19.4], 0.9),
    );
    lamps.push(
      box([1, 0.6, 0.05], [x - 3, 1.9, front + 18.85]),
      box([3.6, 0.12, 0.3], [x, 7.6, front + 12]),
    );
    // Goods that have been taken out.
    for (let i = 0; i < 6; i += 1) {
      const height = 0.9 + ((i * 7 + Math.abs(x)) % 3) * 0.35;
      paint.push(
        box(
          [1.1, height, 1.1],
          [x - 0.9 + (i % 2) * 1.8, height / 2 + 0.15, front + 5 + Math.floor(i / 2) * 3],
          0.85 + (i % 3) * 0.2,
        ),
      );
    }
  }
  // Fence towards the railway, between the office and the hall.
  paint.push(
    ...railing(
      [right + 1, 0, inspectionZ + 13],
      [office - width / 2 - 1, 0, inspectionZ + 13],
      0.9,
    ),
  );
  return site.build();
}

function hallOf({ inspectionDoors, inspectionZ }: Geometry) {
  const [left, right] = [Math.min(...inspectionDoors) - 7, Math.max(...inspectionDoors) + 7];
  const front = inspectionZ + DOOR;
  return { left, right, front, back: front + HALL, center: (left + right) / 2 };
}

export function inspectionRoof(geometry: Geometry): Model {
  const { left, right, front, back, center } = hallOf(geometry);
  const [width, z] = [right - left + 2, (front + back) / 2];
  const paint = [box([width, 0.7, HALL + 2], [center, 9.3, z], 0.85)];
  const dark = [];
  for (let x = left + 5; x < right; x += 8) {
    paint.push(box([3.4, 0.7, HALL - 6], [x, 9.9, z], 1.1));
    dark.push(box([2.8, 0.1, HALL - 7], [x, 10.3, z], 0.9));
  }
  return {
    paint: merge(paint),
    dark: merge(dark),
    lamps: merge([box([1, 0.3, 0.3], [center, 9.8, front - 1.1])]),
  };
}
