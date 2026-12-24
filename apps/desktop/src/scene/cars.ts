import * as THREE from 'three';
import {
  beam,
  box,
  Builder,
  cylinder,
  finish,
  place,
  profile,
  type Tone,
  type Vec,
} from './shapes';

/*
 * Cars and vans in their real size. The front points to +z, the origin is on the ground.
 */

const SIDES = [-1, 1] as const;
const WHITE = '#c9ced6';
const GREEN = '#3f7d5c';
const BLUE = '#3f70c0';
const TRIM = '#23272e';

type Side = [z: number, y: number][];

/** Body with round edges, given by its side view. */
function body(points: Side, width: number, tone: Tone, round = 0.07): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width - round * 2,
    bevelThickness: round,
    bevelSize: round,
    bevelOffset: -round,
    bevelSegments: 3,
  });
  return finish(geometry.rotateY(-Math.PI / 2).translate(width / 2 - round, 0, 0), tone);
}

interface Shape {
  width: number;
  wheels: [rear: number, front: number];
  radius: number;
  outline: Side;
  windows: Side[];
  /** Lower and upper end of the windscreen and of the rear window. */
  screens: [from: [number, number], until: [number, number]][];
  front: number;
  back: number;
  /** Height of the lights. */
  light: number;
  roof: [height: number, from: number, until: number];
  mirror: [number, number];
  doors: number[];
}

const VAN: Shape = {
  width: 1.95,
  wheels: [-1.65, 1.62],
  radius: 0.35,
  outline: [
    [-2.65, 0.36],
    [2.5, 0.36],
    [2.64, 0.6],
    [2.56, 0.98],
    [1.86, 1.2],
    [1.06, 1.94],
    [0.7, 2.02],
    [-2.45, 2.02],
    [-2.65, 1.7],
  ],
  windows: [
    [
      [0.62, 1.22],
      [1.62, 1.22],
      [1, 1.8],
      [0.62, 1.84],
    ],
  ],
  screens: [
    [
      [1.85, 1.24],
      [1.12, 1.92],
    ],
  ],
  front: 2.62,
  back: -2.65,
  light: 0.84,
  roof: [2.02, -2.3, 0.7],
  mirror: [1.5, 1.28],
  doors: [0.5, 1.62, -0.75],
};

const ESTATE: Shape = {
  width: 1.84,
  wheels: [-1.4, 1.36],
  radius: 0.33,
  outline: [
    [-2.3, 0.3],
    [2.2, 0.3],
    [2.34, 0.5],
    [2.22, 0.78],
    [1.08, 0.94],
    [0.3, 1.42],
    [-0.2, 1.48],
    [-1.75, 1.44],
    [-2.28, 0.95],
  ],
  windows: [
    [
      [-0.28, 0.95],
      [0.9, 0.95],
      [0.28, 1.35],
      [-0.28, 1.4],
    ],
    [
      [-1.86, 0.98],
      [-0.36, 0.95],
      [-0.36, 1.4],
      [-1.64, 1.36],
    ],
  ],
  screens: [
    [
      [1.06, 0.97],
      [0.36, 1.4],
    ],
    [
      [-2.24, 1],
      [-1.82, 1.4],
    ],
  ],
  front: 2.32,
  back: -2.3,
  light: 0.66,
  roof: [1.46, -1.6, 0],
  mirror: [0.86, 0.98],
  doors: [0.98, -0.32, -1.32],
};

function vehicle(shape: Shape, paint: string): Builder {
  const to = new Builder();
  const { width, wheels, radius, outline, windows, screens, front, back, light, mirror } = shape;
  const half = width / 2;
  to.color.push(body(outline, width, paint));
  for (const window of windows) to.dark.push(profile(window, width + 0.012, 1.3));
  for (const [[z0, y0], [z1, y1]] of screens) {
    const [length, turn] = [Math.hypot(z1 - z0, y1 - y0), Math.atan2(y1 - y0, z1 - z0)];
    const glass = new THREE.BoxGeometry(width - 0.3, 0.03, length).rotateX(-turn);
    to.dark.push(finish(glass.translate(0, (y0 + y1) / 2 + 0.012, (z0 + z1) / 2), 1.3));
  }
  for (const z of wheels) {
    for (const side of SIDES) {
      to.dark.push(
        cylinder('x', radius + 0.07, 0.3, [side * (half - 0.14), radius + 0.02, z], 0.3, 22),
      );
      const x = side * (half - 0.1);
      to.dark.push(cylinder('x', radius, 0.22, [x, radius, z], 1, 22));
      to.color.push(cylinder('x', radius * 0.64, 0.235, [x, radius, z], '#8d949f', 18));
      for (let spoke = 0; spoke < 5; spoke += 1) {
        const arm = new THREE.BoxGeometry(0.25, radius * 1.1, 0.045);
        arm.rotateX((spoke * Math.PI) / 5).translate(x, radius, z);
        to.dark.push(finish(arm, 1.2));
      }
    }
  }
  // Bumpers, grille, number plates and lights.
  to.color.push(
    box([width - 0.1, 0.2, 0.1], [0, 0.42, front - 0.05], TRIM),
    box([width - 0.1, 0.2, 0.1], [0, 0.42, back + 0.05], TRIM),
    box([width * 0.45, 0.16, 0.05], [0, light - 0.08, front - 0.02], TRIM),
    box([0.5, 0.11, 0.03], [0, 0.46, front + 0.02], '#dfe3e9'),
    box([0.5, 0.11, 0.03], [0, 0.62, back - 0.02], '#dfe3e9'),
  );
  for (const side of SIDES) {
    to.lamps.push(box([0.34, 0.12, 0.07], [side * (half - 0.26), light, front - 0.07]));
    to.color.push(
      box([0.14, 0.32, 0.05], [side * (half - 0.14), light + 0.1, back - 0.005], '#a03f3f'),
    );
    to.color.push(
      box([0.2, 0.15, 0.1], [side * (half + 0.12), mirror[1], mirror[0]], paint),
      box([0.16, 0.05, 0.05], [side * (half + 0.02), mirror[1] - 0.05, mirror[0]], TRIM),
    );
    // Gaps of the doors, handles and a guard along the side.
    const [roof] = shape.roof;
    for (const z of shape.doors) {
      const top = Math.min(roof - 0.18, z > 1 ? roof * 0.62 : roof - 0.18);
      to.dark.push(
        box([0.01, top - 0.42, 0.018], [side * (half + 0.002), (top + 0.42) / 2, z], 0.6),
      );
      to.dark.push(box([0.03, 0.035, 0.16], [side * (half + 0.01), roof * 0.54, z - 0.16], 1));
    }
    to.color.push(box([0.03, 0.09, wheels[1] - wheels[0] - 0.9], [side * half, 0.4, 0], TRIM));
  }
  return to;
}

const STROKES: Record<string, [x0: number, y0: number, x1: number, y1: number][]> = {
  Z: [
    [0, 1, 0.62, 1],
    [0.62, 1, 0, 0],
    [0, 0, 0.62, 0],
  ],
  O: [
    [0, 0, 0, 1],
    [0.62, 0, 0.62, 1],
    [0, 1, 0.62, 1],
    [0, 0, 0.62, 0],
  ],
  L: [
    [0, 0, 0, 1],
    [0, 0, 0.56, 0],
  ],
};

/** The word ZOLL (customs) made of bars. It faces +z, its middle is the origin. */
export function customsLettering(height: number, tone: Tone): THREE.BufferGeometry[] {
  const width = height * 0.95;
  const bar = height * 0.17;
  return [...'ZOLL'].flatMap((letter, index) =>
    (STROKES[letter] ?? []).map(([x0, y0, x1, y1]) => {
      const left = (index - 2) * width + width * 0.16;
      const point = (x: number, y: number): Vec => [left + x * height, (y - 0.5) * height, 0];
      const [from, until] = [point(x0, y0), point(x1, y1)];
      const long = Math.hypot(until[0] - from[0], until[1] - from[1]) + bar;
      const turn = Math.atan2(until[1] - from[1], until[0] - from[0]);
      const shape = new THREE.BoxGeometry(long, bar, 0.03).rotateZ(turn);
      return finish(shape.translate((from[0] + until[0]) / 2, (from[1] + until[1]) / 2, 0), tone);
    }),
  );
}

/** White with a green stripe, lettering and blue lights, as German customs drives. */
function addCustomsMarks(
  to: Builder,
  shape: Shape,
  letters: [size: number, z: number, y: number, tone: string],
  stripe: number,
): void {
  const half = shape.width / 2;
  const [size, z, y, tone] = letters;
  const [roof, from, until] = shape.roof;
  const line = shape.light + 0.02;
  for (const side of SIDES) {
    to.color.push(
      box(
        [0.012, stripe, shape.front - shape.back - 0.75],
        [side * (half + 0.006), line, -0.12],
        GREEN,
      ),
    );
    to.color.push(
      ...place(customsLettering(size, tone), [side * (half + 0.012), y, z], (side * Math.PI) / 2),
    );
  }
  to.color.push(
    ...place(customsLettering(0.2, GREEN), [0, line + 0.42, shape.back - 0.02], Math.PI),
  );
  // Light bar with loudspeaker, antennas.
  const bar = until - 0.35;
  to.color.push(
    box([1.3, 0.05, 0.3], [0, roof + 0.06, bar], TRIM),
    box([0.3, 0.12, 0.24], [0, roof + 0.13, bar], '#aab1bc'),
  );
  for (const side of SIDES) {
    to.color.push(box([0.46, 0.14, 0.28], [side * 0.4, roof + 0.14, bar], BLUE));
    to.color.push(
      box([0.12, 0.05, 0.03], [side * 0.3, shape.light - 0.06, shape.front + 0.01], BLUE),
    );
  }
  to.color.push(cylinder('y', 0.012, 0.6, [0.5, roof + 0.3, from + 0.4], TRIM, 6));
  to.color.push(box([0.4, 0.16, 0.2], [0, roof + 0.07, from + 0.12], BLUE));
}

export function customsVan(): Builder {
  const to = vehicle(VAN, WHITE);
  addCustomsMarks(to, VAN, [0.46, -1.2, 1.46, GREEN], 0.15);
  // Lines of the rear doors and rails on the roof.
  to.dark.push(box([0.02, 1.4, 0.01], [0, 1.15, VAN.back - 0.005], 0.6));
  for (const side of SIDES) {
    to.color.push(beam([side * 0.8, 2.08, -2.3], [side * 0.8, 2.08, 0.2], 0.05, TRIM));
    to.dark.push(box([0.62, 0.42, 0.02], [side * 0.42, 1.52, VAN.back + 0.03], 1.3));
  }
  return to;
}

export function customsCar(): Builder {
  const to = vehicle(ESTATE, WHITE);
  addCustomsMarks(to, ESTATE, [0.2, 0.32, 0.68, '#e4e8ee'], 0.3);
  return to;
}

export function car(paint: string): Builder {
  return vehicle(ESTATE, paint);
}

/** Adds a finished vehicle to a site. */
export function park(site: Builder, vehicle: Builder, at: Vec, heading = 0): void {
  for (const kind of ['paint', 'dark', 'lamps', 'color'] as const) {
    site[kind].push(...place(vehicle[kind], at, heading));
  }
}
