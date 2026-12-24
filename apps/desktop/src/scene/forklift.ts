import * as THREE from 'three';
import { beam, box, Builder, cylinder, finish, merge, profile, type Model } from './shapes';

/*
 * Electric counterbalance truck in its real size: 1.3 m wide, 2.2 m high, lifts to 6.5 m. The
 * forks point to +z. The mast has three stages, two of them move.
 */

const SIDES = [-1, 1] as const;
const YELLOW = '#bd9238';
const GREY = '#3a3f49';
/** Front side of the mast. */
const MAST = 1.02;
const STAGE = 2.5;

/** Axles along z. The wheels at the back steer. */
export const FRONT_AXLE = 0.62;
export const WHEELBASE = 1.6;
export const FRONT_WHEEL = { radius: 0.35, width: 0.25, x: 0.525 };
export const REAR_WHEEL = { radius: 0.27, width: 0.2, x: 0.55 };

/** Tyre with its rim. It turns around the x axis through its origin. */
export function wheel({ radius, width }: typeof FRONT_WHEEL): Model {
  const to = new Builder();
  to.dark.push(cylinder('x', radius, width, [0, 0, 0], 0.6, 20));
  to.color.push(cylinder('x', radius * 0.56, width + 0.02, [0, 0, 0], YELLOW, 16));
  to.dark.push(cylinder('x', radius * 0.2, width + 0.05, [0, 0, 0], 0.9, 10));
  // Holes in the rim, so that the turning can be seen.
  for (let hole = 0; hole < 5; hole += 1) {
    const at = cylinder('x', radius * 0.1, width + 0.03, [0, radius * 0.38, 0], 0.4, 8);
    to.dark.push(at.rotateX((hole * Math.PI * 2) / 5));
  }
  return to.build();
}

export function forklift(): Model {
  const to = new Builder();
  // Body with the battery below the seat, and a round weight at the back.
  to.color.push(
    profile(
      [
        [-1, 0.3],
        [0.72, 0.3],
        [0.72, 0.5],
        [0.3, 0.55],
        [0.2, 0.98],
        [-1, 1.05],
      ],
      1.16,
      YELLOW,
    ),
  );
  const weight = new THREE.CylinderGeometry(0.62, 0.66, 0.82, 24, 1, false, Math.PI / 2, Math.PI);
  to.color.push(finish(weight.scale(1, 1, 0.9).translate(0, 0.72, -0.98), GREY));
  to.color.push(box([0.9, 0.05, 0.36], [0, 1.15, -1.22], YELLOW));
  to.color.push(box([0.5, 0.14, 0.05], [0, 0.72, -1.57], YELLOW));
  // Step, floor plate and fenders above the front wheels.
  to.color.push(box([1.1, 0.06, 0.75], [0, 0.56, 0.45], GREY));
  for (const side of SIDES) {
    to.color.push(
      box([0.24, 0.08, 0.86], [side * 0.55, 0.78, 0.62], YELLOW),
      box([0.24, 0.3, 0.07], [side * 0.55, 0.66, 0.2], YELLOW),
      box([0.05, 0.1, 0.4], [side * 0.6, 0.34, 0.02], GREY),
      box([0.02, 0.3, 0.75], [side * 0.59, 0.72, -0.4], GREY),
    );
  }
  // Seat, wheel, levers and screen.
  to.dark.push(
    box([0.5, 0.13, 0.48], [0, 1.14, -0.42], 1.4),
    box([0.48, 0.58, 0.12], [0, 1.45, -0.7], 1.4),
    box([0.3, 0.16, 0.1], [0, 1.82, -0.73], 1.4),
  );
  for (const side of SIDES) to.dark.push(box([0.07, 0.06, 0.36], [side * 0.29, 1.32, -0.42], 1.2));
  to.color.push(
    profile(
      [
        [0.3, 0.6],
        [0.56, 0.6],
        [0.62, 1.1],
        [0.42, 1.18],
      ],
      0.94,
      GREY,
    ),
  );
  const wheel = new THREE.TorusGeometry(0.17, 0.02, 6, 20)
    .rotateX(-1.05)
    .translate(-0.05, 1.32, 0.26);
  to.dark.push(finish(wheel, 1.2), beam([-0.05, 1.31, 0.26], [-0.05, 1.12, 0.42], 0.05, 1));
  to.color.push(box([0.24, 0.17, 0.03], [0.36, 1.42, 0.42], '#6f93b8'));
  for (const x of [0.2, 0.28, 0.36]) to.dark.push(beam([x, 1.14, 0.4], [x, 1.27, 0.36], 0.025, 1));

  // Guard above the driver: four posts and bars that keep falling goods away.
  for (const side of SIDES) {
    const x = side * 0.5;
    to.color.push(
      beam([x, 1.12, 0.58], [x * 0.94, 2.16, 0.22], 0.07, GREY),
      beam([x, 1, -1.05], [x * 0.94, 2.16, -0.82], 0.07, GREY),
      box([0.07, 0.08, 1.16], [x * 0.94, 2.17, -0.3], GREY),
    );
    // Lights at the front, red and white ones at the back.
    to.lamps.push(box([0.13, 0.13, 0.05], [side * 0.42, 1.98, 0.36]));
    to.color.push(
      box([0.1, 0.12, 0.09], [side * 0.42, 1.98, 0.3], GREY),
      box([0.08, 0.16, 0.05], [side * 0.46, 1.9, -0.92], '#a8474a'),
    );
  }
  for (let i = 0; i < 6; i += 1) {
    to.color.push(box([0.94, 0.05, 0.05], [0, 2.18, -0.84 + i * 0.21], GREY));
  }
  // Warning light on the roof.
  to.color.push(cylinder('y', 0.07, 0.13, [0.3, 2.27, -0.72], '#c98336', 12));

  // Fixed part of the mast with cylinders and hoses.
  for (const side of SIDES) {
    to.color.push(
      box([0.09, STAGE, 0.15], [side * 0.42, 0.1 + STAGE / 2, MAST - 0.08], GREY),
      beam([side * 0.36, 0.72, 0.5], [side * 0.36, 1.15, MAST - 0.14], 0.08, GREY),
    );
    to.dark.push(cylinder('y', 0.045, 2.2, [side * 0.27, 1.25, MAST - 0.12], 1.5, 10));
  }
  for (const y of [0.22, 1.35, 0.05 + STAGE]) {
    to.color.push(box([0.92, 0.1, 0.07], [0, y, MAST - 0.17], GREY));
  }
  return to.build();
}

/** One moving stage of the mast. The inner one is narrower. */
export function mastStage(inner: boolean): THREE.BufferGeometry {
  const x = inner ? 0.26 : 0.34;
  const parts = SIDES.flatMap((side) => [
    box([0.07, STAGE, 0.11], [side * x, 0.1 + STAGE / 2, MAST - 0.03], '#59606c'),
    // Chains.
    box([0.03, STAGE - 0.1, 0.02], [side * (x - 0.1), 0.1 + STAGE / 2, MAST + 0.02], '#23272e'),
  ]);
  for (const y of [0.3, 0.05 + STAGE]) {
    parts.push(box([x * 2, 0.08, 0.06], [0, y, MAST - 0.05], '#59606c'));
  }
  return merge(parts);
}

/** Height of both stages for a height of the forks, so that the mast is only as long as needed. */
export function stageHeights(forks: number): [outer: number, inner: number] {
  const inner = Math.max(0, forks - 1.1);
  return [inner / 2, inner];
}

/** Carriage with a grid that holds the load, and the forks. It moves up and down. */
export function carriage(): THREE.BufferGeometry {
  const parts = [
    box([1.04, 0.1, 0.07], [0, 0.16, MAST + 0.08], GREY),
    box([1.04, 0.1, 0.07], [0, 0.52, MAST + 0.08], GREY),
    box([1.1, 0.05, 0.05], [0, 1.24, MAST + 0.1], GREY),
  ];
  for (let i = 0; i < 7; i += 1) {
    parts.push(box([0.035, 0.72, 0.035], [(i / 6 - 0.5) * 1.06, 0.88, MAST + 0.1], GREY));
  }
  for (const side of SIDES) {
    const x = side * 0.3;
    parts.push(
      box([0.13, 0.62, 0.05], [x, 0.31, MAST + 0.15], '#7b828e'),
      profile(
        [
          [MAST + 0.13, 0],
          [MAST + 1.3, 0],
          [MAST + 1.3, 0.02],
          [MAST + 0.13, 0.06],
        ],
        0.13,
        '#7b828e',
        x,
      ),
    );
  }
  return merge(parts);
}
