import type { Geometry } from '../model';
import { car, customsCar, customsLettering, customsVan, park } from './cars';
import {
  beam,
  box,
  Builder,
  cylinder,
  flatRoof,
  merge,
  place,
  railing,
  type Model,
} from './shapes';

const SIDES = [-1, 1] as const;

export interface Barrier {
  /** Foot of the arm, which reaches over the lane towards smaller `x`. */
  x: number;
  z: number;
  /** Where trucks stop in front of it, as z. */
  gate: number;
  lane: number;
  inbound: boolean;
}

/** Distance of a barrier from the place where trucks stop. */
const BARRIER = 10.9;

export function barriers({ gates, lanesIn, lanesOut }: Geometry): Barrier[] {
  const create = (lane: number, gate: number, inbound: boolean): Barrier => ({
    x: lane + 2.7,
    z: gate + (inbound ? BARRIER : -BARRIER),
    gate,
    lane,
    inbound,
  });
  return [
    ...lanesIn.map((lane) => create(lane, gates[0], true)),
    ...lanesOut.map((lane) => create(lane, gates[1], false)),
  ];
}

const YELLOW = '#a89152';
const RED = '#a8474a';
const GREEN = '#4f9a72';
const BLACK = '#1b1e24';
const SCREEN = '#6f93b8';

/** Lanes of one roof, given as z in its own directions: trucks drive in along x, or out against it. */
interface Checkgate {
  lanes: number[];
  inbound: boolean;
  /** Number of the first lane. */
  first: number;
}

/** Both gates with roofs across their lanes, and the house of guards and customs. */
export function gateSite({ gates, lanesIn, lanesOut }: Geometry): Model {
  const to = new Builder();
  const spacing = Math.abs((lanesIn[1] ?? 0) - (lanesIn[0] ?? 0));
  // The roof of the entrance covers one more lane, which is closed.
  const entrance = [Math.max(...lanesIn) + spacing, ...lanesIn];
  for (const [index, xs] of [entrance, lanesOut].entries()) {
    const inbound = index === 0;
    const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
    const own = new Builder();
    const lanes = xs.map((x) => middle - x).sort((a, b) => a - b);
    addCheckgate(own, { lanes, inbound, first: inbound ? 1 : 5 });
    if (inbound) {
      const side = Math.max(...lanes) + 16.5;
      addHouse(own, 2, side);
      addParking(own, -14, side - 1.5);
    }
    // Turned, so that the own x runs inland.
    for (const kind of ['paint', 'dark', 'lamps', 'color'] as const) {
      to[kind].push(...place(own[kind], [middle, 0, gates[index] ?? 0], -Math.PI / 2));
    }
  }
  return to.build();
}

function addCheckgate(to: Builder, { lanes, inbound, first }: Checkgate): void {
  const [low, high] = [Math.min(...lanes) - 4, Math.max(...lanes) + 4];
  const spacing = (lanes[1] ?? 0) - (lanes[0] ?? 0);
  for (const x of inbound ? [-52, -46] : [34]) addPortal(to, x, low, high, lanes);
  lanes.forEach((lane, index) => {
    addLane(to, 0, lane, inbound, first + index, inbound && index === 0);
  });
  const islands = [low - 0.2, ...lanes.slice(1).map((lane) => lane - spacing / 2), high + 0.2];
  for (const z of islands) addIsland(to, 0, z);
  for (const z of islands.slice(1, -1)) addBooth(to, 6, z);
  addRoof(to, 0, low, high, islands[Math.floor(islands.length / 2)] ?? 0, lanes);
}

/** Lattice girder with cameras that read numbers and record the condition of containers. */
function addPortal(to: Builder, x: number, low: number, high: number, lanes: number[]): void {
  const [from, until] = [low - 0.6, high + 0.6];
  for (const z of [from, until]) {
    for (const dx of [-0.45, 0.45]) to.paint.push(box([0.18, 7.6, 0.18], [x + dx, 3.8, z], 1.15));
    for (let y = 0.4; y < 7; y += 1.1) {
      const turn = Math.round(y / 1.1) % 2 === 0 ? 0.45 : -0.45;
      to.paint.push(beam([x - turn, y, z], [x + turn, y + 1.1, z], 0.09, 1));
    }
    to.paint.push(box([2, 0.5, 1.6], [x, 0.25, z], 0.8));
    for (const dx of [-1.3, 1.3]) {
      to.color.push(cylinder('y', 0.13, 1.1, [x + dx, 0.55, z], YELLOW, 10));
      to.color.push(cylinder('y', 0.135, 0.16, [x + dx, 0.8, z], BLACK, 10));
    }
  }
  // Cabinet with the computers of the cameras.
  to.paint.push(box([0.7, 1.7, 1], [x + 0.2, 0.95, until + 1.5], 1.35));
  to.dark.push(box([0.02, 0.5, 0.7], [x - 0.16, 1.3, until + 1.5], 0.8));
  for (const dx of [-0.45, 0.45]) {
    for (const y of [6.7, 7.6]) {
      to.paint.push(box([0.14, 0.14, until - from], [x + dx, y, (from + until) / 2], 1.15));
    }
  }
  const step = (until - from) / Math.round((until - from) / 1.2);
  for (let i = 0; i * step < until - from - 0.1; i += 1) {
    const [a, b] = i % 2 === 0 ? [6.7, 7.6] : [7.6, 6.7];
    for (const dx of [-0.45, 0.45]) {
      to.paint.push(
        beam([x + dx, a, from + i * step], [x + dx, b, from + (i + 1) * step], 0.07, 1),
      );
    }
    to.paint.push(box([0.9, 0.06, 0.06], [x, 7.6, from + i * step], 1));
  }
  for (const z of lanes) {
    for (const side of SIDES) {
      // Camera in its housing with a hood, tilted down, and a lamp beside it.
      const camera = [
        box([0.55, 0.22, 0.22], [0, 0, 0], '#b5bcc7'),
        box([0.62, 0.03, 0.28], [-0.05, 0.13, 0], '#b5bcc7'),
        box([0.04, 0.16, 0.16], [-0.29, 0, 0], BLACK),
      ].map((part) => part.rotateZ(0.5));
      to.color.push(...place(camera, [x - 0.4, 6.25, z + side * 1.2]));
      to.paint.push(box([0.06, 0.4, 0.06], [x - 0.35, 6.5, z + side * 1.2], 1));
      to.lamps.push(box([0.07, 0.1, 0.5], [x - 0.6, 6.62, z + side * 0.45]));
    }
    to.dark.push(box([0.3, 0.3, 0.5], [x, 6.45, z], 0.9));
  }
}

/** Markings, scales, lights and signs of one lane. */
function addLane(
  to: Builder,
  gate: number,
  z: number,
  inbound: boolean,
  number: number,
  closed: boolean,
): void {
  const ahead = inbound ? 1 : -1;
  const line = gate + ahead * 10.2;
  to.color.push(box([0.45, 0.03, 3.6], [line, 0.03, z], '#c3cad4'));
  // Scales in the ground, with their edges.
  to.dark.push(box([17, 0.04, 3], [gate - ahead * 1.5, 0.02, z], 1.8));
  for (const side of SIDES) {
    to.color.push(box([17, 0.05, 0.08], [gate - ahead * 1.5, 0.03, z + side * 1.5], YELLOW));
  }
  // Loops in the ground that notice a truck.
  for (const x of [gate - ahead * 13, line + ahead * 3]) {
    to.dark.push(
      box([1.8, 0.03, 0.06], [x, 0.02, z - 0.9]),
      box([1.8, 0.03, 0.06], [x, 0.02, z + 0.9]),
    );
    to.dark.push(
      box([0.06, 0.03, 1.8], [x - 0.9, 0.02, z]),
      box([0.06, 0.03, 1.8], [x + 0.9, 0.02, z]),
    );
  }
  // Sign above the lane: arrow for the own direction, cross for the other one.
  for (const face of SIDES) {
    const x = gate + 2 + face * 14.3;
    to.color.push(box([0.12, 1.25, 1.25], [x, 7.9, z], BLACK));
    const open = !closed && face === -ahead;
    const at = x + face * 0.08;
    if (open) {
      to.color.push(box([0.05, 0.75, 0.13], [at, 7.95, z], GREEN));
      for (const side of SIDES) {
        to.color.push(beam([at, 7.55, z], [at, 7.85, z + side * 0.32], 0.12, GREEN));
      }
    } else {
      for (const side of SIDES) {
        to.color.push(beam([at, 7.55, z - side * 0.35], [at, 8.25, z + side * 0.35], 0.12, RED));
      }
    }
    // Number of the lane as dots.
    for (let i = 0; i < number; i += 1) {
      to.color.push(
        box([0.05, 0.12, 0.12], [at, 7.12, z + (i - (number - 1) / 2) * 0.24], '#c3cad4'),
      );
    }
  }
}

/** Raised island beside a lane. The driver reaches the terminal from the cab. */
function addIsland(to: Builder, gate: number, z: number): void {
  to.paint.push(box([25, 0.2, 1.4], [gate + 2, 0.1, z], 1.25));
  for (const end of SIDES) {
    const tip = gate + 2 + end * 12.5;
    to.paint.push(cylinder('y', 0.7, 0.2, [tip, 0.1, z], 1.25, 20));
    // Protection in front of the island.
    for (const side of SIDES) {
      const x = tip - end * 0.5;
      to.color.push(cylinder('y', 0.13, 1.15, [x, 0.7, z + side * 0.42], YELLOW, 12));
      for (const y of [0.55, 0.95]) {
        to.color.push(cylinder('y', 0.135, 0.17, [x, y, z + side * 0.42], BLACK, 12));
      }
    }
    // Traffic light.
    const post = gate + 2 + end * 10.6;
    to.paint.push(cylinder('y', 0.07, 3.2, [post, 1.8, z], 1.1, 10));
    to.color.push(box([0.2, 0.78, 0.32], [post, 3.6, z], BLACK));
    for (const [y, tone] of [
      [3.82, RED],
      [3.6, '#5e512a'],
      [3.38, '#2c4a3a'],
    ] as const) {
      to.color.push(cylinder('x', 0.085, 0.06, [post + end * 0.11, y, z], tone, 14));
      to.color.push(box([0.12, 0.02, 0.2], [post + end * 0.15, y + 0.1, z], BLACK));
    }
  }
  // Terminal with two screens, for cars and for trucks.
  const x = gate - 3;
  to.color.push(box([0.5, 2.35, 0.42], [x, 1.38, z], '#8b939f'));
  to.color.push(box([0.8, 0.06, 0.8], [x - 0.05, 2.62, z], '#5c6470'));
  for (const y of [1.15, 2.1]) {
    to.color.push(
      box([0.02, 0.4, 0.32], [x - 0.26, y, z], BLACK),
      box([0.02, 0.24, 0.26], [x - 0.27, y + 0.05, z], SCREEN),
    );
    for (let key = 0; key < 6; key += 1) {
      to.color.push(
        box(
          [0.02, 0.03, 0.05],
          [x - 0.27, y - 0.12 - Math.floor(key / 3) * 0.05, z - 0.08 + (key % 3) * 0.08],
          '#c3cad4',
        ),
      );
    }
  }
  to.paint.push(cylinder('y', 0.09, 1, [gate + 10.4, 0.6, z], 1, 10));
  to.dark.push(box([0.7, 0.12, 0.5], [gate + 0.6, 0.24, z], 1));
}

/** Small house for one person on an island. */
function addBooth(to: Builder, x: number, z: number): void {
  to.paint.push(box([3.3, 1, 1.35], [x, 0.7, z], 1.45), box([3.3, 0.35, 1.35], [x, 2.65, z], 1.45));
  to.dark.push(box([3.2, 1.3, 1.25], [x, 1.85, z], 1.2));
  for (const dx of [-1.6, -0.55, 0.55, 1.6]) {
    for (const side of SIDES)
      to.paint.push(box([0.09, 1.35, 0.09], [x + dx, 1.85, z + side * 0.63], 1.5));
  }
  // Door, roof with air conditioning, window for papers and a lamp inside.
  to.color.push(box([0.04, 2, 0.75], [x + 1.66, 1.22, z], '#7d8794'));
  to.dark.push(
    box([0.05, 0.8, 0.5], [x + 1.67, 1.75, z], 1.3),
    box([0.08, 0.04, 0.12], [x + 1.7, 1.15, z - 0.26], 1),
  );
  to.paint.push(
    box([3.9, 0.14, 1.9], [x, 2.9, z], 1),
    box([0.9, 0.42, 0.7], [x - 0.8, 3.18, z], 1.3),
  );
  to.dark.push(cylinder('y', 0.24, 0.05, [x - 0.8, 3.41, z], 0.9));
  for (const side of SIDES)
    to.paint.push(box([0.6, 0.05, 0.25], [x - 0.4, 1.2, z + side * 0.78], 1.5));
  to.lamps.push(box([1.4, 0.05, 0.12], [x, 2.44, z]));
}

/** Roof of slats, so the trucks below can be seen from above. */
function addRoof(
  to: Builder,
  gate: number,
  low: number,
  high: number,
  middleColumn: number,
  lanes: number[],
): void {
  const [middle, depth] = [(low + high) / 2, high - low];
  for (const x of [gate - 8, gate + 12]) {
    for (const z of [low - 0.4, middleColumn, high + 0.4]) {
      to.paint.push(
        cylinder('y', 0.24, 7.6, [x, 3.8, z], 1.1, 18),
        box([0.9, 0.7, 0.9], [x, 0.35, z], 0.9),
      );
      // Struts spread like branches.
      for (const dx of SIDES) {
        for (const dz of SIDES)
          to.paint.push(beam([x, 5.7, z], [x + dx * 2.4, 7.7, z + dz * 1.9], 0.15, 1.05));
      }
    }
  }
  for (const x of [gate - 11.6, gate - 5, gate + 2, gate + 9, gate + 15.6]) {
    to.paint.push(
      box([0.3, 0.7, depth + 6], [x, 8.1, middle], 1.1),
      box([0.55, 0.08, depth + 6], [x, 8.45, middle], 1.2),
    );
  }
  for (const z of [low - 2.6, high + 2.6]) {
    to.paint.push(box([28.4, 0.9, 0.3], [gate + 2, 8.15, z], 1.45));
    to.color.push(box([28.5, 0.14, 0.33], [gate + 2, 7.85, z], '#54677f'));
  }
  for (const x of [gate - 12.1, gate + 16.1]) {
    to.paint.push(box([0.3, 0.9, depth + 5.4], [x, 8.6, middle], 1.45));
  }
  for (let z = low - 1.7; z < high + 2.4; z += 1.15) {
    to.paint.push(box([27.4, 0.2, 0.07], [gate + 2, 8.55, z], 0.95));
  }
  for (const z of lanes) {
    for (const x of [gate - 6, gate + 1, gate + 8]) {
      to.paint.push(box([3, 0.1, 0.32], [x, 7.68, z], 1.2));
      to.lamps.push(box([2.8, 0.05, 0.16], [x, 7.61, z]));
    }
  }
}

/** Two floors: guards below, customs above. */
function addHouse(to: Builder, x: number, z: number): void {
  const { paint, dark, lamps, color } = to;
  paint.push(box([20, 0.3, 13], [x, 0.15, z], 0.9), box([17, 3.5, 9], [x, 2.05, z], 1.4));
  color.push(box([17.1, 0.5, 9.1], [x, 0.55, z], '#5c6470'));
  paint.push(box([18, 0.28, 10.4], [x, 3.94, z], 1), box([10, 3.2, 8], [x - 2.6, 5.7, z], 1.45));
  paint.push(box([12, 0.35, 10], [x - 2.6, 7.5, z], 1));
  // Glass all around the upper floor, with frames and blinds.
  dark.push(box([10.08, 1.8, 8.08], [x - 2.6, 6, z], 1));
  for (let dx = -7.6; dx <= 2.5; dx += 1.25) {
    for (const side of SIDES)
      paint.push(box([0.08, 1.85, 0.12], [x + dx, 6, z + side * 4.06], 1.5));
  }
  for (let dz = -4; dz <= 4; dz += 1.33) {
    for (const side of SIDES)
      paint.push(box([0.12, 1.85, 0.08], [x - 2.6 + side * 5.06, 6, z + dz], 1.5));
  }
  for (const side of SIDES) {
    paint.push(box([10.3, 0.12, 0.3], [x - 2.6, 5.05, z + side * 4.1], 1.5));
    for (let i = 0; i < 4; i += 1) {
      if (i === 1) continue;
      const at = x - 6.35 + i * 2.5;
      for (let slat = 0; slat < 4; slat += 1) {
        paint.push(box([2.3, 0.03, 0.07], [at, 6.8 - slat * 0.12, z + side * 4.09], 1.6));
      }
    }
    // Windows of the lower floor with frame, sill and a bar in the middle.
    for (let dx = -6.6; dx <= 7; dx += 2.7) {
      const face = z + side * 4.52;
      const lit = side < 0 ? dx < 0 : Math.abs(dx) < 3;
      paint.push(box([1.9, 1.45, 0.08], [x + dx, 2.4, face], 1.7));
      (lit ? lamps : dark).push(box([1.7, 1.25, 0.1], [x + dx, 2.4, face], 1));
      paint.push(
        box([0.06, 1.25, 0.13], [x + dx, 2.4, face], 1.7),
        box([2, 0.07, 0.3], [x + dx, 1.66, face + side * 0.08], 1.2),
      );
    }
  }
  // Signs of the customs office.
  color.push(
    box(
      [4.6, 0.95, 0.1],
      [x - 9.2, 3.2, z - 4.58].map((v, i) => (i === 0 ? v + 3.4 : v)) as [number, number, number],
      '#c9ced6',
    ),
  );
  color.push(...place(customsLettering(0.62, '#3f7d5c'), [x - 5.8, 3.2, z - 4.66], Math.PI));
  color.push(box([0.1, 1.05, 4.4], [x - 8.56, 2.7, z], '#c9ced6'));
  color.push(...place(customsLettering(0.75, '#3f7d5c'), [x - 8.64, 2.7, z], -Math.PI / 2));

  // Entrance with canopy, steps and railing.
  color.push(box([0.12, 2.3, 1.3], [x + 8.52, 1.5, z - 2], '#54677f'));
  dark.push(box([0.14, 1.5, 0.85], [x + 8.53, 1.75, z - 2], 1.3));
  paint.push(
    box([2, 0.14, 2.8], [x + 9.4, 3, z - 2], 1.3),
    box([1.2, 0.16, 2.2], [x + 10.2, 0.1, z - 2], 1.1),
  );
  for (const side of SIDES)
    paint.push(
      beam([x + 10.3, 3, z - 2 + side * 1.3], [x + 8.5, 3.8, z - 2 + side * 1.3], 0.05, 1.2),
    );
  // Outside stairs to the upper floor and a walkway with railing.
  for (let step = 0; step < 18; step += 1) {
    paint.push(box([0.36, 0.05, 1.2], [x + 9.4 - step * 0.39, 0.4 + step * 0.21, z + 5.3], 1.1));
  }
  for (const side of [4.7, 5.9]) {
    paint.push(beam([x + 9.6, 0.3, z + side], [x + 2.6, 4.06, z + side], 0.12, 1));
    paint.push(beam([x + 9.6, 1.35, z + side], [x + 2.6, 5.1, z + side], 0.06, 1.4));
  }
  paint.push(
    ...railing([x - 8.8, 4.08, z - 5], [x + 8.8, 4.08, z - 5], 1.4),
    ...railing([x + 8.8, 4.08, z - 5], [x + 8.8, 4.08, z + 5], 1.4),
    ...flatRoof([x - 2.6, 7.65, z], [11.8, 9.8], 0),
  );
  // Roof: air conditioning, solar panels, antennas, search lights and cameras.
  for (const [dx, y, dz] of [
    [-6.6, 7.7, 2.6],
    [5.6, 4.1, 2],
    [7.2, 4.1, 2],
  ] as const) {
    paint.push(box([1.3, 0.85, 1], [x + dx, y + 0.5, z + dz], 1.4));
    dark.push(
      cylinder('z', 0.33, 0.05, [x + dx, y + 0.5, z + dz + 0.51], 1),
      cylinder('y', 0.3, 0.05, [x + dx, y + 0.94, z + dz], 1),
    );
  }
  for (let i = 0; i < 6; i += 1) {
    const panel = box([1.5, 0.05, 2.2], [0, 0, 0], '#2f4560').rotateX(0.3);
    color.push(
      ...place([panel], [x - 6.4 + (i % 3) * 1.65, 8.15, z - 2.6 + Math.floor(i / 3) * 2.6]),
    );
  }
  for (const [dx, long] of [
    [0.6, 6.5],
    [1.6, 4.5],
  ] as const) {
    paint.push(cylinder('y', 0.05, long, [x + dx, 7.6 + long / 2, z + 2.6], 1.4, 8));
    for (let i = 0; i < 3; i += 1)
      paint.push(box([1.1 - i * 0.25, 0.04, 0.04], [x + dx, 6.6 + long + i * 0.35, z + 2.6], 1.4));
  }
  lamps.push(box([0.14, 0.18, 0.14], [x + 0.6, 14.2, z + 2.6]));
  for (const dx of [-7.9, 2.7]) {
    color.push(
      box([0.24, 0.22, 0.55], [x + dx, 7.05, z - 4.9], '#b5bcc7'),
      box([0.18, 0.16, 0.03], [x + dx, 7.05, z - 5.19], BLACK),
    );
    lamps.push(box([0.5, 0.3, 0.12], [x + dx + 0.8, 7.85, z - 4.8]));
  }
  // Bench, bins, a bicycle stand and flag poles.
  color.push(
    box([2.2, 0.07, 0.5], [x + 4, 0.76, z - 5.9], '#a08c74'),
    box([2.2, 0.4, 0.06], [x + 4, 1.05, z - 5.65], '#a08c74'),
  );
  for (const [i, tone] of ['#54677f', '#a89152', '#5c6470'].entries()) {
    color.push(
      box([0.6, 1.05, 0.7], [x + 7 + i * 0.75, 0.83, z + 3 + 4], tone),
      box([0.64, 0.07, 0.76], [x + 7 + i * 0.75, 1.38, z + 7], BLACK),
    );
  }
  for (let i = 0; i < 5; i += 1)
    paint.push(...railing([x + 11 + i * 0.7, 0, z + 1], [x + 11 + i * 0.7, 0, z + 2.2], 1.2));
  for (const dz of [-1.6, 0.4]) {
    paint.push(cylinder('y', 0.06, 9, [x + 12.6, 4.5, z - 5 + dz], 1.6, 10));
  }
  color.push(
    // Germany and Europe.
    box([1.9, 0.38, 0.03], [x + 13.6, 8.6, z - 6.6], BLACK),
    box([1.9, 0.38, 0.03], [x + 13.6, 8.22, z - 6.6], '#a03f3f'),
    box([1.9, 0.38, 0.03], [x + 13.6, 7.84, z - 6.6], '#c0a04a'),
    box([1.9, 1.14, 0.03], [x + 13.6, 8.22, z - 4.6], '#35518f'),
  );
}

/** Places for the vehicles of the customs office beside the house. */
function addParking(to: Builder, x: number, z: number): void {
  for (let i = 0; i <= 5; i += 1) {
    to.color.push(box([0.12, 0.03, 5.8], [x + 1.6 - i * 3.3, 0.03, z], '#c3cad4'));
  }
  park(to, customsVan(), [x, 0, z], Math.PI);
  park(to, customsVan(), [x - 3.3, 0, z + 0.2], Math.PI);
  park(to, customsCar(), [x - 6.6, 0, z - 0.2], Math.PI);
  park(to, customsCar(), [x - 9.9, 0, z], 0);
  park(to, car('#59626f'), [x - 13.2, 0, z + 0.2], Math.PI);
  // Sign, lamp and rubber stops.
  to.paint.push(cylinder('y', 0.05, 2.4, [x + 1.4, 1.2, z + 3.4], 1.2, 8));
  to.color.push(box([1.5, 0.55, 0.05], [x + 0.9, 2.2, z + 3.4], '#c9ced6'));
  to.color.push(...place(customsLettering(0.32, '#3f7d5c'), [x + 0.9, 2.2, z + 3.36], Math.PI));
  for (let i = 0; i < 5; i += 1)
    to.dark.push(box([1.7, 0.11, 0.16], [x - i * 3.3, 0.06, z + 2.85], 1.2));
}

/** Arm of a barrier. It turns around its origin. */
export function barrierArm(): Model {
  const paint = [box([0.12, 0.16, 5.2], [0, 0, 2.6], 1.7), box([0.4, 0.4, 0.8], [0, 0, -0.5], 0.8)];
  const dark = [0.8, 2.2, 3.6].map((z) => box([0.14, 0.18, 0.6], [0, 0, z], 0.9));
  return {
    paint: merge(paint),
    dark: merge(dark),
    lamps: merge([box([0.2, 0.2, 0.2], [0, 0.1, 5.1])]),
  };
}
