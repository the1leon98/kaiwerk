import { beam, box, cylinder, merge, profile, type Model } from './shapes';

const SIDES = [-1, 1] as const;

function wheels(z: number, radius: number, double: boolean) {
  return SIDES.flatMap((side) => [
    cylinder(
      'x',
      radius,
      double ? 0.62 : 0.34,
      [side * (double ? 0.92 : 1.05), radius, z],
      0.35,
      18,
    ),
    cylinder('x', radius * 0.52, 0.06, [side * (double ? 1.24 : 1.23), radius, z], 1.7, 12),
  ]);
}

/** Chassis for one container. Its origin is the centre of the container. */
export function trailer(): Model {
  const paint = [
    box([0.24, 0.42, 12.4], [-0.55, 1.08, 0], 0.7),
    box([0.24, 0.42, 12.4], [0.55, 1.08, 0], 0.7),
    box([2.4, 0.5, 0.12], [0, 0.85, -6.25], 0.8),
  ];
  for (const z of [-6, -2, 2, 6]) paint.push(box([2.4, 0.24, 0.34], [0, 1.26, z], 0.75));
  for (const side of SIDES) {
    paint.push(box([0.55, 0.08, 4], [side * 0.95, 1.12, -4.3], 0.6));
    paint.push(beam([side * 0.7, 0.1, 2.6], [side * 0.7, 1, 2.6], 0.16, 0.7));
  }
  const dark = [-5.6, -4.3, -3].flatMap((z) => wheels(z, 0.5, true));
  const lamps = SIDES.map((side) => box([0.3, 0.14, 0.05], [side * 0.95, 0.9, -6.33]));
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}

/** Tractor. It turns around its origin, the joint with the trailer above its rear axle. */
export function tractor(): Model {
  const paint = [
    // Cab with a sloped front, roof spoiler and bumper.
    profile(
      [
        [2.3, 0.95],
        [4.8, 0.95],
        [4.88, 1.9],
        [4.5, 3.35],
        [4.1, 3.55],
        [2.3, 3.55],
      ],
      2.45,
      1.1,
    ),
    profile(
      [
        [2.35, 3.55],
        [4, 3.55],
        [2.9, 4.05],
        [2.35, 4.05],
      ],
      2.2,
      1.05,
    ),
    box([2.5, 0.55, 0.5], [0, 0.72, 4.7], 0.75),
    box([0.24, 0.35, 5], [-0.5, 0.7, 1.9], 0.6),
    box([0.24, 0.35, 5], [0.5, 0.7, 1.9], 0.6),
    // Plate that carries the trailer, and tanks.
    cylinder('y', 0.6, 0.12, [0, 0.93, 0], 0.5),
    cylinder('z', 0.36, 1.3, [-1.02, 0.78, 2], 1.2),
    cylinder('z', 0.36, 1.3, [1.02, 0.78, 2], 1.2),
  ];
  for (const side of SIDES) paint.push(box([0.18, 0.5, 0.25], [side * 1.42, 2.65, 4.55], 0.7));
  const dark = [
    ...wheels(0, 0.5, true),
    ...wheels(3.8, 0.5, false),
    profile(
      [
        [4.9, 2.05],
        [4.57, 3.25],
        [4.5, 3.25],
        [4.82, 2.05],
      ],
      2.15,
      0.9,
    ),
    box([2.48, 0.75, 0.95], [0, 2.6, 3.85], 0.9),
    box([1.7, 0.4, 0.06], [0, 1.45, 4.86], 0.7),
  ];
  const lamps = SIDES.map((side) => box([0.42, 0.24, 0.08], [side * 0.92, 1.12, 4.9]));
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}

/** Flat driverless transport vehicle. */
export function carrier(): Model {
  const paint = [
    profile(
      [
        [-7.2, 0.7],
        [-6.7, 0.45],
        [6.7, 0.45],
        [7.2, 0.7],
        [7.2, 1.05],
        [6.8, 1.22],
        [-6.8, 1.22],
        [-7.2, 1.05],
      ],
      2.9,
      1.05,
    ),
    box([0.35, 0.16, 12.6], [-1.15, 1.3, 0], 0.7),
    box([0.35, 0.16, 12.6], [1.15, 1.3, 0], 0.7),
  ];
  const dark = [box([2.94, 0.2, 13.2], [0, 0.86, 0], 0.5)];
  const lamps = [];
  for (const end of SIDES) {
    paint.push(box([2.7, 0.36, 0.3], [0, 0.5, end * 7.3], 0.6));
    for (const side of SIDES) {
      paint.push(cylinder('y', 0.16, 0.4, [side * 1.25, 1.35, end * 6.9], 0.6));
    }
    lamps.push(box([2.2, 0.1, 0.06], [0, 0.95, end * 7.22]));
    for (const z of [3.6, 5]) dark.push(...wheels(end * z, 0.44, true));
  }
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}
