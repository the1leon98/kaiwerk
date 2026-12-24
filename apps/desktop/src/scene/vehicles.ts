import { beam, box, Builder, cylinder, merge, profile, type Model } from './shapes';

const SIDES = [-1, 1] as const;

const BLACK = '#1b1e24';
const RED = '#a03f3f';

function wheels(z: number, radius: number, double: boolean) {
  const [middle, width] = double ? [0.92, 0.62] : [1.05, 0.34];
  return SIDES.flatMap((side) => {
    const face = side * (middle + width / 2);
    return [
      cylinder('x', radius, width, [side * middle, radius, z], 0.35, 24),
      // Rim with its hub and five holes.
      cylinder('x', radius * 0.62, 0.05, [face, radius, z], 1.9, 18),
      cylinder('x', radius * 0.24, 0.12, [face, radius, z], 1.3, 12),
      ...[0, 1, 2, 3, 4].map((hole) =>
        cylinder('x', radius * 0.09, 0.06, [face + side * 0.01, radius * 1.43, z], 0.2, 8)
          .translate(0, -radius, -z)
          .rotateX((hole * Math.PI * 2) / 5)
          .translate(0, radius, z),
      ),
    ];
  });
}

/** Chassis for one container. Its origin is the centre of the container. */
export function trailer(): Model {
  const to = new Builder();
  const { paint, dark, lamps, color } = to;
  for (const side of SIDES) {
    // Girders in the shape of an I.
    paint.push(
      box([0.08, 0.42, 12.4], [side * 0.55, 1.06, 0], 0.7),
      box([0.24, 0.05, 12.4], [side * 0.55, 1.27, 0], 0.85),
      box([0.24, 0.05, 12.4], [side * 0.55, 0.85, 0], 0.6),
      box([0.55, 0.06, 4.1], [side * 0.95, 1.12, -4.3], 0.6),
      box([0.06, 0.07, 3.2], [side * 1.16, 0.62, 0.3], 0.9),
      box([0.06, 0.07, 3.2], [side * 1.16, 0.92, 0.3], 0.9),
    );
    for (const z of [-1.2, 0.3, 1.8])
      paint.push(box([0.5, 0.06, 0.08], [side * 0.92, 0.94, z], 0.7));
    // Support with its foot and crank.
    paint.push(
      box([0.17, 0.85, 0.17], [side * 0.72, 0.62, 2.6], 0.75),
      box([0.34, 0.05, 0.34], [side * 0.72, 0.17, 2.6], 0.9),
      beam([side * 0.72, 0.7, 2.6], [side * 0.5, 1.05, 1.9], 0.07, 0.7),
    );
    dark.push(box([0.6, 0.5, 0.03], [side * 0.92, 0.4, -6.2], 0.4));
    color.push(
      box([0.42, 0.15, 0.05], [side * 0.92, 0.88, -6.33], RED),
      box([0.04, 0.09, 0.16], [side * 1.2, 0.8, -1.6], '#a89152'),
    );
    lamps.push(box([0.12, 0.09, 0.05], [side * 0.6, 0.88, -6.33]));
  }
  paint.push(
    box([2.4, 0.26, 0.12], [0, 0.88, -6.25], 0.8),
    box([2.3, 0.12, 0.12], [0, 0.55, -6.2], 0.8),
  );
  color.push(box([0.52, 0.12, 0.03], [0, 0.55, -6.28], '#dfe3e9'));
  for (const z of [-6, -2, 2, 6]) {
    paint.push(box([2.4, 0.2, 0.3], [0, 1.24, z], 0.75));
    // Twist locks hold the corners of a container.
    for (const side of SIDES) dark.push(cylinder('y', 0.07, 0.14, [side * 1.13, 1.38, z], 1, 8));
  }
  paint.push(
    cylinder('z', 0.2, 0.9, [0, 0.75, -1], 1.1, 14),
    cylinder('z', 0.2, 0.9, [0, 0.75, 0.3], 1.1, 14),
  );
  for (const z of [-5.6, -4.3, -3]) {
    dark.push(...wheels(z, 0.5, true));
    paint.push(cylinder('x', 0.09, 1.6, [0, 0.5, z], 0.6, 10));
  }
  return to.build();
}

/** Tractor. It turns around its origin, the joint with the trailer above its rear axle. */
export function tractor(): Model {
  const to = new Builder();
  const { paint, dark, lamps, color } = to;
  paint.push(
    // Cab with a sloped front, roof spoiler and bumper.
    profile(
      [
        [2.3, 1.15],
        [4.74, 1.15],
        [4.88, 1.35],
        [4.88, 2],
        [4.52, 3.35],
        [4.3, 3.52],
        [2.3, 3.55],
      ],
      2.45,
      1.1,
    ),
    profile(
      [
        [2.35, 3.55],
        [4.2, 3.52],
        [3.9, 3.72],
        [2.9, 4.05],
        [2.35, 4.08],
      ],
      2.2,
      1.05,
    ),
    profile(
      [
        [4.3, 0.45],
        [4.86, 0.45],
        [4.98, 0.6],
        [4.98, 1],
        [4.88, 1.14],
        [4.3, 1.14],
      ],
      2.5,
      0.85,
    ),
    box([0.24, 0.35, 5], [-0.5, 0.7, 1.9], 0.6),
    box([0.24, 0.35, 5], [0.5, 0.7, 1.9], 0.6),
    // Plate that carries the trailer, on its frame.
    cylinder('y', 0.6, 0.12, [0, 0.93, 0], 0.5, 24),
    box([1.1, 0.1, 0.5], [0, 0.86, 0.2], 0.55),
  );
  for (const side of SIDES) {
    paint.push(
      // Tank with straps, side panel behind the cab and mudguards.
      cylinder('z', 0.36, 1.3, [side * 1.02, 0.78, 2], 1.2, 22),
      box([0.05, 2.1, 0.75], [side * 1.18, 2.5, 1.95], 1),
      box([0.62, 0.05, 1.1], [side * 0.92, 1.09, 0], 0.6),
      box([0.62, 0.35, 0.05], [side * 0.92, 0.93, 0.56], 0.6),
      box([0.62, 0.35, 0.05], [side * 0.92, 0.93, -0.56], 0.6),
      // Arch above the front wheel.
      box([0.12, 0.07, 1.2], [side * 1.22, 1.1, 3.8], 0.6),
      // Mirrors with their arms.
      box([0.12, 0.62, 0.24], [side * 1.46, 2.62, 4.55], 0.75),
      box([0.3, 0.05, 0.06], [side * 1.32, 2.9, 4.5], 0.6),
      box([0.3, 0.05, 0.06], [side * 1.32, 2.36, 4.5], 0.6),
    );
    for (const z of [1.6, 2.4]) {
      color.push(cylinder('z', 0.37, 0.06, [side * 1.02, 0.78, z], '#8d949f', 22));
    }
    dark.push(
      box([0.02, 0.5, 0.18], [side * 1.46, 2.62, 4.42], 1.6),
      // Side window, gaps of the door, handle and steps.
      profile(
        [
          [3.5, 2.12],
          [4.5, 2.12],
          [4.42, 2.75],
          [4.28, 3.05],
          [3.5, 3.05],
        ],
        0.02,
        1.3,
      ).translate(side * 1.232, 0, 0),
      box([0.02, 1.9, 0.02], [side * 1.232, 2.15, 3.36], 0.5),
      box([0.02, 1.0, 0.02], [side * 1.232, 1.65, 4.62], 0.5),
      box([0.02, 0.02, 1.28], [side * 1.232, 1.2, 3.99], 0.5),
      box([0.05, 0.05, 0.22], [side * 1.24, 1.85, 3.52], 1.2),
      box([0.05, 0.12, 0.42], [side * 1.24, 0.72, 4.56], 0.5),
      box([0.05, 0.12, 0.42], [side * 1.24, 0.98, 4.56], 0.5),
      // Wiper.
      beam([side * 0.15, 2.1, 4.92], [side * 0.75, 2.25, 4.87], 0.03, 0.6),
    );
    lamps.push(
      box([0.44, 0.15, 0.08], [side * 0.92, 0.92, 4.97]),
      box([0.2, 0.08, 0.06], [side * 0.92, 0.62, 4.97]),
      box([0.14, 0.05, 0.06], [side * 0.75, 3.68, 3.98]),
    );
    color.push(
      box([0.05, 0.12, 0.2], [side * 1.25, 0.92, 4.86], '#a87a3c'),
      box([0.4, 0.13, 0.05], [side * 0.92, 0.85, -0.62], RED),
      cylinder('y', 0.045, 0.32, [side * 0.7, 3.85, 3.3], '#9aa1ab', 8),
    );
  }
  dark.push(
    ...wheels(0, 0.5, true),
    ...wheels(3.8, 0.5, false),
    // Windscreen, the grille and the space between cab and frame.
    profile(
      [
        [4.89, 2.08],
        [4.6, 3.2],
        [4.5, 3.2],
        [4.8, 2.08],
      ],
      2.2,
      0.9,
    ),
    box([1.8, 0.62, 0.06], [0, 1.58, 4.87], 0.6),
    box([1.1, 0.2, 0.05], [0, 0.72, 4.97], 0.5),
    box([1.9, 1.7, 0.03], [0, 2.4, 2.29], 0.7),
  );
  for (let bar = 0; bar < 4; bar += 1) {
    paint.push(box([1.74, 0.05, 0.05], [0, 1.36 + bar * 0.15, 4.9], 0.9));
  }
  // Sun visor, number plate, hoses to the trailer and a beacon.
  const visor = box([2.3, 0.04, 0.34], [0, 0, 0], BLACK).rotateX(0.35);
  color.push(
    visor.translate(0, 3.32, 4.68),
    box([0.52, 0.12, 0.03], [0, 0.55, 4.99], '#dfe3e9'),
    cylinder('y', 0.09, 0.14, [0, 3.86, 3.75], '#b98436', 12),
    beam([-0.3, 1.5, 2.28], [-0.2, 1.05, 1.1], 0.045, '#a03f3f'),
    beam([0, 1.5, 2.28], [0, 1.05, 1.1], 0.045, '#a89152'),
    beam([0.3, 1.5, 2.28], [0.2, 1.05, 1.1], 0.045, '#3f70c0'),
  );
  return to.build();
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
