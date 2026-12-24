import { beam, box, cylinder, merge, profile, railing, type Model } from './shapes';

const SIDES = [-1, 1] as const;

/** Tug that pushes ships to the quay. It points to +z, height zero is the water. */
export function tug(): Model {
  const hull: [number, number][] = [
    [-13, 0.2],
    [12, 0.2],
    [15, 3.6],
    [-14, 2.4],
  ];
  const paint = [
    profile(hull, 9, 0.75),
    box([6.6, 2.8, 9], [0, 4, -0.5], 1.5),
    box([5, 2.6, 5], [0, 6.7, 0.6], 1.5),
    box([5.8, 0.3, 5.8], [0, 8.1, 0.6], 1.1),
    cylinder('y', 0.7, 3.4, [-1.7, 7, -4], 0.9),
    cylinder('y', 0.7, 3.4, [1.7, 7, -4], 0.9),
    beam([0, 8.2, -0.6], [0, 13.5, -0.6], 0.3, 1.2),
    cylinder('x', 0.8, 2.4, [0, 3.7, 8.4], 0.7),
    ...railing([-3.6, 3, -12], [-3.6, 3, 4], 1.2),
    ...railing([3.6, 3, -12], [3.6, 3, 4], 1.2),
  ];
  const dark = [
    box([5.1, 1.1, 5.1], [0, 7, 0.6], 0.9),
    cylinder('x', 0.9, 7.4, [0, 3, 15], 0.5),
    ...[-9, -5, -1, 3, 7].flatMap((z) =>
      SIDES.map((side) => cylinder('x', 0.7, 0.5, [side * 4.7, 1.9, z], 0.5)),
    ),
  ];
  const lamps = [box([0.5, 0.5, 0.5], [0, 13.6, -0.6]), box([1.2, 0.4, 0.2], [0, 8.4, 3.4])];
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}
