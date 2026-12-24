import * as THREE from 'three';
import type { ShipClass, ShipType } from '../model';
import { castleDeck, DECK, FORMS, halfWidth, shipHull, sizesOf } from './hull';
import {
  beam,
  box,
  Builder,
  cylinder,
  finish,
  merge,
  profile,
  railing,
  type Model,
  type Tone,
} from './shapes';

/*
 * Five types of container ships. Lengths, widths and the places of bridge and funnel follow real
 * ships that sailed in 2026 and have called at Hamburg, see the README. Details are simplified.
 * Height zero is the top of the hatch covers.
 */

const SIDES = [-1, 1] as const;
const FLOOR = 2.9;
const CONTAINER_ROW = 2.52;
const ORANGE = '#b56a42';
const SAFETY = '#c9a63f';

interface House {
  /** Middle along the ship, length, floors and their width. */
  z: number;
  depth: number;
  floors: number;
  width: number;
  /** Extra length of the lowest floors, towards the stern. */
  steps: number[];
  /** Closed bridge wings are part of the wheelhouse, open ones are platforms. */
  wings: 'closed' | 'open';
}

interface Funnel {
  z: number;
  /** Distance from the centre line. Zero stands in the middle. */
  x: number;
  depth: number;
  width: number;
  /** Top above the deck, and the height of the engine casing below it. */
  height: number;
  casing: [width: number, height: number];
  pipes: number;
}

interface Look {
  house: House;
  funnel: Funnel;
  /** Levels of the lashing bridges between the containers. */
  lashing: number;
  boats: 'side' | 'stern';
  deck: string;
  /** Colours of the hull. Ships of one type take turns. */
  hulls: string[];
}

const LOOKS: Record<ShipType, Look> = {
  // Two islands: bridge in front of the middle, funnel far behind it.
  megamax: {
    house: { z: 83.5, depth: 13, floors: 13, width: 27, steps: [], wings: 'closed' },
    funnel: { z: -99.5, x: 0, depth: 19, width: 15, height: 34, casing: [44, 11], pipes: 5 },
    lashing: 4,
    boats: 'side',
    deck: '#5b3f3a',
    hulls: ['#3b5779', '#434b58'],
  },
  // Bridge and cabins at the very front, slim funnel at the stern on the left side.
  forward: {
    house: { z: 143, depth: 13, floors: 10, width: 37, steps: [], wings: 'closed' },
    funnel: { z: -150, x: -15, depth: 15, width: 7.5, height: 33, casing: [15, 17], pipes: 3 },
    lashing: 4,
    boats: 'side',
    deck: '#4d5a55',
    hulls: ['#7398ae', '#64879d'],
  },
  // One slim island behind the middle with the funnel directly behind it.
  widebeam: {
    house: { z: -34.5, depth: 11, floors: 11, width: 30, steps: [], wings: 'closed' },
    funnel: { z: -48, x: 0, depth: 12, width: 11, height: 30, casing: [24, 13], pipes: 4 },
    lashing: 2,
    boats: 'side',
    deck: '#5b3f3a',
    hulls: ['#84504a', '#6f4544'],
  },
  // Older shape: broad house that gets narrower with every floor, open wings, high funnel.
  regional: {
    house: { z: -34.5, depth: 12, floors: 8, width: 25, steps: [3, 1.5], wings: 'open' },
    funnel: { z: -49, x: 0, depth: 10, width: 8, height: 25, casing: [18, 9], pipes: 3 },
    lashing: 1,
    boats: 'side',
    deck: '#40594d',
    hulls: ['#4a6b5d', '#43636a', '#58705a'],
  },
  // Everything at the stern. The lifeboat hangs above the water, ready to slide.
  feeder: {
    house: { z: -50, depth: 9.5, floors: 6, width: 17, steps: [], wings: 'open' },
    funnel: { z: -60, x: 4.6, depth: 7, width: 5, height: 16.5, casing: [16, 6], pipes: 2 },
    lashing: 1,
    boats: 'stern',
    deck: '#40594d',
    hulls: ['#5d6a7c', '#8a6650', '#41597a', '#577a74', '#7a4c49'],
  },
};

/** Colour of a ship. Ships of the same type differ. */
export function hullColor(kind: ShipType, number: number): string {
  const { hulls } = LOOKS[kind];
  return hulls[number % hulls.length] ?? '#46556f';
}

type Box = [number, number, number];

/** A row of windows along x or z. Some rooms are lit, always the same ones. */
function windows(to: Builder, from: Box, axis: 'x' | 'z', length: number, seed: number): void {
  const count = Math.max(1, Math.floor(length / 2.1));
  for (let i = 0; i < count; i += 1) {
    const shift = ((i + 0.5) / count - 0.5) * length;
    const at: Box =
      axis === 'x' ? [from[0] + shift, from[1], from[2]] : [from[0], from[1], from[2] + shift];
    const size: Box = axis === 'x' ? [0.95, 0.85, 0.1] : [0.1, 0.85, 0.95];
    const frame: Box = axis === 'x' ? [1.2, 1.1, 0.06] : [0.06, 1.1, 1.2];
    to.paint.push(box(frame, at, 1.15));
    ((i * 7 + seed * 5) % 6 === 0 ? to.lamps : to.dark).push(box(size, at, 0.9));
  }
}

function addHouse(to: Builder, ship: ShipClass, look: Look): void {
  const { z: center, depth, floors, width, steps, wings } = look.house;
  const { beam: beamHalf } = sizesOf(ship);
  const front = center + depth / 2;
  const back = center - depth / 2;
  for (let level = 0; level < floors; level += 1) {
    const y = DECK + level * FLOOR;
    const extra = steps[level] ?? 0;
    const own = Math.min(width + extra * 1.6, beamHalf * 2 - 2.4);
    const [rear, length] = [back - extra, depth + extra];
    const middle = (front + rear) / 2;
    to.paint.push(box([own, FLOOR, length], [0, y + FLOOR / 2, middle], 1.5));
    // Every floor has a narrow gallery with a railing.
    to.paint.push(box([own + 2, 0.16, length + 1.6], [0, y + FLOOR, middle], 1.05));
    windows(to, [0, y + 1.65, front + 0.02], 'x', own - 1.6, level);
    windows(to, [0, y + 1.65, rear - 0.02], 'x', own - 5, level + 3);
    for (const side of SIDES) {
      windows(to, [side * (own / 2 + 0.02), y + 1.65, middle], 'z', length - 4, level + 1);
      const x = side * (own / 2 + 0.92);
      const rail = y + FLOOR + 0.08;
      to.paint.push(...railing([x, rail, front + 0.7], [x, rail, rear - 0.7], 1.25));
      // Doors, and stairs outside from floor to floor.
      to.dark.push(box([0.1, 2, 0.8], [side * (own / 2 + 0.03), y + 1.15, rear + 1], 0.7));
      const [low, high] = level % 2 === 0 ? [rear + 0.6, rear + 4.2] : [rear + 4.2, rear + 0.6];
      if (level > 0) {
        to.paint.push(
          beam([x - side * 0.4, y + 0.1, low], [x - side * 0.4, y + FLOOR, high], 0.55, 0.85),
        );
      }
    }
    to.paint.push(
      ...railing(
        [-own / 2 - 0.92, y + FLOOR + 0.08, rear - 0.7],
        [own / 2 + 0.92, y + FLOOR + 0.08, rear - 0.7],
        1.25,
      ),
    );
  }

  // Wheelhouse: windows lean outwards at the top, all around.
  const top = DECK + floors * FLOOR;
  const wing = beamHalf + 0.3;
  const wide = wings === 'closed' ? wing * 2 : width * 0.8;
  const [nose, tail] = [front + 1.3, front - 5.4];
  const room: [number, number][] = [
    [tail, top + 0.4],
    [nose - 0.7, top + 0.4],
    [nose - 0.55, top + 1.35],
    [nose, top + 2.75],
    [nose, top + 3.3],
    [tail, top + 3.3],
  ];
  const glass: [number, number][] = [
    [tail + 0.3, top + 1.4],
    [nose - 0.5, top + 1.4],
    [nose + 0.05, top + 2.7],
    [tail + 0.3, top + 2.7],
  ];
  to.paint.push(profile(room, wide, 1.5));
  to.dark.push(profile(glass, wide + 0.08, 0.95));
  to.paint.push(box([wide + 0.8, 0.22, nose - tail + 1], [0, top + 3.4, (nose + tail) / 2], 1.15));
  for (let x = -wide / 2; x <= wide / 2 + 0.01; x += wide / Math.round(wide / 1.7)) {
    to.paint.push(beam([x, top + 1.35, nose - 0.5], [x, top + 2.75, nose + 0.07], 0.13, 1.5));
  }
  to.paint.push(box([wing * 2, 0.32, nose - tail], [0, top + 0.25, (nose + tail) / 2], 1.25));
  for (const side of SIDES) {
    if (wings === 'open') {
      // Platforms with a solid wall and a small control stand at their end.
      const inner = wide / 2;
      const middle = side * ((inner + wing) / 2);
      for (const z of [nose - 0.5, nose - 4.2]) {
        to.paint.push(box([wing - inner, 1.15, 0.14], [middle, top + 1, z], 1.45));
      }
      to.paint.push(box([0.14, 1.15, 3.8], [side * wing, top + 1, nose - 2.35], 1.45));
      to.paint.push(box([0.8, 1.2, 0.7], [side * (wing - 0.8), top + 1, nose - 1.3], 0.9));
    }
    // Struts carry the ends of the wings.
    const reach = Math.max(2, (wing - width / 2) * 0.75);
    for (const z of [nose - 1.4, tail + 1]) {
      to.paint.push(
        beam(
          [side * (width / 2), top - reach * 0.8, z],
          [side * (width / 2 + reach), top + 0.1, z],
          0.4,
          1.2,
        ),
      );
    }
    // Position lights: red on the left side of the ship, green on the right one.
    const light = side > 0 ? '#c8464a' : '#43a878';
    to.color.push(box([0.3, 0.4, 0.5], [side * (wing + 0.1), top + 3, nose - 2], light));
    // Rafts in white drums below the bridge.
    for (const z of [back + 1.2, back + 2.6]) {
      const raft = cylinder(
        'z',
        0.42,
        1.1,
        [side * (width / 2 + 0.6), DECK + FLOOR + 0.6, z],
        1.7,
        10,
      );
      to.paint.push(raft);
    }
    if (look.boats === 'side') addBoat(to, side, Math.min(width / 2 + 2.6, beamHalf - 1.2), center);
  }

  // Mast with radars, lights and domes for satellites.
  const roof = top + 3.5;
  const mast = tail + 1.6;
  for (const x of [-1.1, 1.1])
    to.paint.push(beam([x, roof, mast], [x * 0.3, roof + 8, mast], 0.26, 1.2));
  for (let y = 1.4; y < 8; y += 1.3)
    to.paint.push(box([2 - y * 0.18, 0.12, 0.2], [0, roof + y, mast], 1.1));
  to.paint.push(
    box([4.6, 0.3, 0.35], [0, roof + 5.2, mast + 0.5], 1.6),
    box([3, 0.26, 0.3], [0, roof + 7, mast + 0.5], 1.6),
    box([5.4, 0.12, 0.12], [0, roof + 6.2, mast], 1.2),
    cylinder('y', 0.05, 4, [0, roof + 10, mast], 1.2, 6),
  );
  to.lamps.push(box([0.3, 0.35, 0.3], [0, roof + 8.2, mast]));
  for (const side of SIDES) {
    const dome = new THREE.SphereGeometry(0.95, 14, 10).translate(side * 5, roof + 1.5, mast);
    to.paint.push(finish(dome, 1.7), cylinder('y', 0.4, 0.9, [side * 5, roof + 0.4, mast], 1.2));
    to.paint.push(cylinder('y', 0.04, 5, [side * 7, roof + 2.4, mast], 1.2, 6));
  }
  to.paint.push(...railing([-wide * 0.4, roof, nose - 0.4], [wide * 0.4, roof, nose - 0.4], 1.2));
}

/** Closed lifeboat below its davits. */
function addBoat(to: Builder, side: number, x: number, center: number): void {
  const y = DECK + FLOOR * 2 + 1.6;
  const hull = new THREE.CapsuleGeometry(1.25, 5.4, 6, 14).rotateX(Math.PI / 2).scale(1, 0.95, 1);
  to.color.push(finish(hull.translate(side * x, y, center), ORANGE));
  to.color.push(box([1.4, 0.8, 2.6], [side * x, y + 1.1, center - 0.8], ORANGE));
  to.dark.push(box([1.46, 0.35, 2.3], [side * x, y + 1.25, center - 0.8], 0.8));
  for (const z of [-2.7, 2.7]) {
    to.paint.push(
      beam(
        [side * (x - 1.9), y - 1.6, center + z],
        [side * (x - 1.2), y + 2.7, center + z],
        0.34,
        1.2,
      ),
      beam(
        [side * (x - 1.2), y + 2.7, center + z],
        [side * (x + 0.3), y + 2.5, center + z],
        0.3,
        1.2,
      ),
      beam([side * x, y + 2.5, center + z], [side * x, y + 0.9, center + z], 0.07, 0.8),
    );
  }
}

/** Lifeboat on a ramp above the stern. */
function addSternBoat(to: Builder, half: number): void {
  const [x, z, y] = [-4.4, -half + 6.4, DECK + 6.6];
  const tilt = 0.6;
  const boat = new THREE.CapsuleGeometry(1.25, 4.6, 6, 14).rotateX(Math.PI / 2 - tilt);
  to.color.push(finish(boat.translate(x, y, z), ORANGE));
  to.color.push(
    finish(
      new THREE.BoxGeometry(1.5, 0.9, 2.4).rotateX(-tilt).translate(x, y + 1.3, z + 0.8),
      ORANGE,
    ),
  );
  for (const side of SIDES) {
    const rail = x + side * 1.1;
    to.paint.push(
      beam([rail, y - 3.4, z - 3.6], [rail, y + 1.3, z + 3.4], 0.28, 1.2),
      beam([rail, DECK, z + 3], [rail, y + 1, z + 3], 0.3, 1.2),
      beam([rail, DECK, z - 2], [rail, y - 2.3, z - 2], 0.3, 1.2),
    );
  }
}

/** The funnel takes the colour of the hull, its engine casing is white. */
function addFunnel(to: Builder, sides: THREE.BufferGeometry[], funnel: Funnel): void {
  const { z, x, depth, width, height, casing, pipes } = funnel;
  const [wide, base] = casing;
  const roof = DECK + base;
  to.paint.push(box([wide, base, depth], [x, DECK + base / 2, z], 1.4));
  to.paint.push(box([wide + 0.8, 0.2, depth + 0.8], [x, roof, z], 1.05));
  for (const side of SIDES) {
    const edge = x + side * (wide / 2 + 0.3);
    to.paint.push(
      ...railing([edge, roof + 0.1, z - depth / 2], [edge, roof + 0.1, z + depth / 2], 1.2),
    );
    for (let at = z - depth / 2 + 1.8; at < z + depth / 2 - 1; at += 2.4) {
      const grille = [x + side * (wide / 2 + 0.02), DECK + base * 0.62, at] as Box;
      to.dark.push(box([0.1, Math.min(2.4, base * 0.4), 1.6], grille, 0.7));
      for (const y of [-0.5, 0, 0.5]) {
        to.paint.push(box([0.14, 0.08, 1.6], [grille[0], grille[1] + y, at], 0.9));
      }
    }
    // Fans on the roof of the casing.
    to.paint.push(
      cylinder('y', 0.85, 1.5, [x + side * wide * 0.36, roof + 0.8, z + depth * 0.28], 1.3),
      cylinder('y', 1.05, 0.3, [x + side * wide * 0.36, roof + 1.6, z + depth * 0.28], 1),
    );
  }
  const top = DECK + height;
  const [front, back] = [z + depth * 0.3, z - depth * 0.36];
  // Both edges lean, so every band has to follow them.
  const slice = (low: number, high: number, more: number): [number, number][] => {
    const lean = (y: number) => (y - roof) / (top - roof);
    return [
      [back + lean(low) * 0.7 - more, low],
      [front - lean(low) * 1.6 + more, low],
      [front - lean(high) * 1.6 + more, high],
      [back + lean(high) * 0.7 - more, high],
    ];
  };
  sides.push(profile(slice(roof, top, 0), width, 1.15, x));
  to.paint.push(profile(slice(top - 5.4, top - 3.4, 0.05), width + 0.1, 1.5, x));
  to.color.push(profile(slice(top - 1.8, top + 0.2, 0.08), width + 0.16, '#1b1e24', x));
  for (let i = 0; i < pipes; i += 1) {
    const at = x + ((i + 0.5) / pipes - 0.5) * width * 0.8;
    const long = 1.9 + (i % 2) * 0.8;
    to.color.push(cylinder('y', Math.min(0.62, width * 0.07), long, [at, top + 0.6, z], '#2a2e36'));
  }
  for (let y = roof + 1; y < top - 2; y += 0.6) {
    to.paint.push(box([0.6, 0.06, 0.06], [x, y, back - 0.12], 1.3));
  }
}

/** Hatch covers, supports at the sides and the bridges on which the crew lashes containers. */
function addCargoDeck(to: Builder, ship: ShipClass, look: Look): void {
  const pitch = Math.abs((ship.bays[0] ?? 0) - (ship.bays[1] ?? 0));
  const widthOf = (bay: number) => (ship.rows[bay] ?? 0) * CONTAINER_ROW;
  const bridges = new Map<number, number>();
  ship.bays.forEach((z, bay) => {
    const width = widthOf(bay);
    // Every hold has several covers next to each other.
    const covers = Math.max(2, Math.round(width / 11));
    for (let i = 0; i < covers; i += 1) {
      const x = ((i + 0.5) / covers - 0.5) * width;
      to.color.push(box([width / covers - 0.25, 0.75, 12.3], [x, -0.4, z], look.deck));
      for (const at of [-3, 3])
        to.color.push(box([width / covers - 0.8, 0.1, 0.4], [x, -0.02, z + at], look.deck));
    }
    to.paint.push(box([width - 1, 0.6, 12.7], [0, -0.95, z], 0.65));
    for (const side of SIDES) {
      for (const at of [-5.9, 0, 5.9]) {
        to.paint.push(box([0.4, 1.1, 0.4], [side * (width / 2 - 0.3), -0.6, z + at], 1));
      }
    }
    for (const end of SIDES) {
      const at = Math.round((z + (end * pitch) / 2) * 10) / 10;
      bridges.set(at, Math.max(bridges.get(at) ?? 0, width));
    }
  });
  const levels = look.lashing;
  for (const [z, width] of bridges) {
    const top = levels * 2.64;
    for (let level = 1; level <= levels; level += 1) {
      to.paint.push(box([width, 0.14, 1], [0, level * 2.64, z], 0.8));
      for (const at of [-0.48, 0.48])
        to.paint.push(box([width, 0.07, 0.07], [0, level * 2.64 + 1, z + at], 1.1));
    }
    const posts = Math.round(width / (CONTAINER_ROW * 2));
    for (let i = 0; i <= posts; i += 1) {
      const x = (i / posts - 0.5) * width;
      to.paint.push(box([0.3, top + 2.2, 0.7], [x, (top + 1) / 2 - 0.6, z], 0.95));
      if (i === posts || i % 3 !== 1) continue;
      const next = ((i + 1) / posts - 0.5) * width;
      for (let level = 0; level < levels; level += 1) {
        to.paint.push(beam([x, level * 2.64, z], [next, (level + 1) * 2.64, z], 0.14, 0.8));
      }
    }
  }
}

/** Machines for ropes and anchors, a breakwater and masts at both ends of the ship. */
function addEnds(to: Builder, ship: ShipClass): void {
  const { half, beam: side } = sizesOf(ship);
  const [, length] = FORMS[ship.kind].castle;
  const deck = castleDeck(ship);
  const bow = half - length;
  // The breakwater keeps waves away from the first containers.
  const wide = halfWidth(ship, bow) * 1.5;
  const wall = new THREE.BoxGeometry(wide / 2 + 0.6, 2.6, 0.25);
  for (const at of SIDES) {
    const part = wall
      .clone()
      .rotateY(at * 0.25)
      .translate((at * wide) / 4, deck + 1.3, bow + 2.6);
    to.paint.push(finish(part, 1.2));
    winch(to, [at * side * 0.3, deck, half - length * 0.55], 1.1);
    winch(to, [at * side * 0.32, DECK, -half + 6.5], 1);
    // Chain from the winch to the anchor.
    to.dark.push(
      box([0.35, 0.25, length * 0.22], [at * side * 0.17, deck + 0.3, half - length * 0.42], 0.7),
    );
    for (const z of [half - length * 0.3, half - length * 0.75])
      bollard(to, [at * halfWidth(ship, z) * 0.7, deck, z]);
    for (const z of [-half + 3, -half + 10]) bollard(to, [at * side * 0.74, DECK, z]);
  }
  wall.dispose();
  const mast = half - length * 0.72;
  to.paint.push(
    beam([0, deck, mast], [0, deck + 11, mast], 0.5, 1.3),
    box([2.6, 0.2, 0.2], [0, deck + 9, mast], 1.3),
    beam([0, deck + 6, mast], [0, deck, mast - 3], 0.2, 1.1),
  );
  to.lamps.push(box([0.4, 0.5, 0.4], [0, deck + 11.2, mast]));
  to.paint.push(beam([0, DECK, -half + 1.2], [0, DECK + 5.5, -half + 1.2], 0.16, 1.4));
  to.color.push(box([0.05, 1.1, 1.8], [0, DECK + 4.9, -half + 0.2], '#a8474a'));
  // Railings along the sides where no containers stand.
  const rail = 0.5;
  to.paint.push(...railing([-side * 0.9, rail, -half + 0.4], [side * 0.9, rail, -half + 0.4], 1.1));
}

function winch(to: Builder, [x, y, z]: Box, scale: number): void {
  to.paint.push(
    box([3.6 * scale, 0.3, 2 * scale], [x, y + 0.15, z], 0.7),
    cylinder('x', 0.75 * scale, 1.5 * scale, [x - 0.6, y + 1.1, z], 0.8),
    cylinder('x', 0.95 * scale, 0.14, [x - 1.4 * scale, y + 1.1, z], 1.1),
    cylinder('x', 0.95 * scale, 0.14, [x + 0.3 * scale, y + 1.1, z], 1.1),
    box([0.9, 1.1, 1.1], [x + 1.2 * scale, y + 0.8, z], 1),
  );
}

function bollard(to: Builder, [x, y, z]: Box): void {
  for (const at of [-0.45, 0.45]) {
    to.paint.push(
      cylinder('y', 0.24, 0.9, [x, y + 0.45, z + at], 0.8, 10),
      cylinder('y', 0.32, 0.12, [x, y + 0.92, z + at], 0.9, 10),
    );
  }
}

/** Crane for food and spare parts next to the funnel or the house. */
function addStoresCrane(to: Builder, ship: ShipClass, look: Look): void {
  const { z, depth } = look.funnel;
  const x = Math.min(look.funnel.casing[0] / 2 - 1.2, sizesOf(ship).beam - 3);
  const foot = DECK + look.funnel.casing[1];
  const paint: Tone = SAFETY;
  for (const side of look.funnel.x === 0 ? SIDES : ([-1] as const)) {
    const at = look.funnel.x + side * x;
    const back = z - depth * 0.34;
    to.color.push(
      cylinder('y', 0.5, 4, [at, foot + 2, back], paint),
      box([1.3, 1.5, 1.7], [at, foot + 4.3, back], paint),
      beam([at, foot + 4.8, back], [at + side * 1.5, foot + 6.8, back + depth * 0.62], 0.42, paint),
    );
    to.dark.push(
      beam(
        [at + side * 1.5, foot + 6.6, back + depth * 0.6],
        [at + side * 1.5, foot + 4, back + depth * 0.6],
        0.08,
        0.8,
      ),
    );
  }
}

export interface ShipParts {
  /** Takes the colour of the single ship. */
  hull: THREE.BufferGeometry;
  upper: Model;
  /** Ropes that hold the ship at the quay. */
  ropes: THREE.BufferGeometry;
}

export function shipParts(ship: ShipClass): ShipParts {
  const look = LOOKS[ship.kind];
  const to = new Builder();
  const { sides, color, dark } = shipHull(ship, look.deck);
  to.color.push(...color);
  to.dark.push(...dark);
  addCargoDeck(to, ship, look);
  addHouse(to, ship, look);
  addFunnel(to, sides, look.funnel);
  addStoresCrane(to, ship, look);
  addEnds(to, ship);
  if (look.boats === 'stern') addSternBoat(to, sizesOf(ship).half);
  return { hull: merge(sides), upper: to.build(), ropes: ropes(ship) };
}

/** Ropes from both ends to the bollards of the quay, which is at the side of negative x. */
function ropes(ship: ShipClass): THREE.BufferGeometry {
  const { half, beam: side } = sizesOf(ship);
  const quay = -side - 3.8;
  const bollards = -ship.deck + 1;
  const lines: THREE.BufferGeometry[] = [];
  for (const end of SIDES) {
    const from = end > 0 ? half - FORMS[ship.kind].castle[1] * 0.8 : -half + 9;
    const height = end > 0 ? castleDeck(ship) + 0.4 : DECK + 0.6;
    const start = -halfWidth(ship, from);
    for (const reach of [16, 21, -14, -19]) {
      lines.push(beam([start, height, from], [quay, bollards, from + end * reach], 0.13, 1.3));
    }
  }
  return merge(lines);
}

/** Height above the hatch covers at which the name label floats, and its place. */
export function labelPoint(ship: ShipClass): THREE.Vector3 {
  const { house } = LOOKS[ship.kind];
  return new THREE.Vector3(0, DECK + house.floors * FLOOR + 14, house.z);
}
