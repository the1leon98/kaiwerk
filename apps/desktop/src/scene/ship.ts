import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ShipClass, ShipType } from '../model';
import { beam, box, cylinder, finish, merge, profile, railing, type Model } from './shapes';

/*
 * Container ships along z with the bow in front. Height zero is the top of the hatch covers, on
 * which the lowest containers stand. The three types follow real ships that call at Hamburg:
 * two separate islands on the largest one, one deckhouse on the others.
 */

/** Height of the deck below the hatch covers. */
const DECK = -1.2;
/** Height of the quay above the water. */
const QUAY = 4;
const SIDES = [-1, 1] as const;

interface House {
  /** Middle along the ship, length, floors and their width. */
  z: number;
  depth: number;
  floors: number;
  width: number;
}

interface Funnel {
  z: number;
  depth: number;
  height: number;
  width: number;
}

const ISLANDS: Record<ShipType, { house: House; funnel: Funnel }> = {
  megamax: {
    house: { z: 82, depth: 13, floors: 11, width: 34 },
    funnel: { z: -99.5, depth: 23, height: 24, width: 20 },
  },
  panamax: {
    house: { z: -51.5, depth: 11, floors: 9, width: 28 },
    funnel: { z: -63.5, depth: 11, height: 21, width: 12 },
  },
  feeder: {
    house: { z: -53, depth: 9, floors: 6, width: 20 },
    funnel: { z: -64.5, depth: 9, height: 13, width: 9 },
  },
};

interface Sizes {
  half: number;
  beam: number;
  keel: number;
  /** Height of the waterline. */
  water: number;
}

function sizesOf(ship: ShipClass): Sizes {
  const water = -(ship.deck + QUAY);
  return { half: ship.length / 2, beam: ship.beam / 2, keel: water - 3, water };
}

/** Outline of the hull at one height. Every outline has the same number of points. */
function outline(height: number, { half: end, beam: side, keel }: Sizes): THREE.Vector3[] {
  const depth = THREE.MathUtils.clamp(height / keel, 0, 1);
  const front = end - side * 0.75 * depth ** 0.8;
  const back = -end + side * 0.5 * depth ** 2;
  const half = side * (1 - 0.1 * depth ** 2);
  const bow = new THREE.SplineCurve([
    new THREE.Vector2(half, front - side * (2.3 + 0.8 * depth)),
    new THREE.Vector2(half * (0.84 - 0.2 * depth), front - side * (1.15 + 0.25 * depth)),
    new THREE.Vector2(half * (0.45 - 0.25 * depth), front - side * 0.32),
    new THREE.Vector2(0, front),
  ]).getPoints(16);
  const right = [
    new THREE.Vector2(half * 0.9, back),
    new THREE.Vector2(half, back + side * 0.45),
    ...bow,
  ];
  const left = right
    .slice(0, -1)
    .reverse()
    .map((point) => new THREE.Vector2(-point.x, point.y));
  const rising = side * 1.9;
  return [...right, ...left].map(({ x, y: z }) => {
    // The upper edge rises towards the bow.
    const share = THREE.MathUtils.clamp((z - end + rising) / rising, 0, 1);
    const rise = share ** 1.6 * 4.4 * (1 - depth);
    return new THREE.Vector3(x, height + (height > -3 ? rise : 0), z);
  });
}

function band(top: THREE.Vector3[], bottom: THREE.Vector3[], tone: number): THREE.BufferGeometry {
  const positions: number[] = [];
  top.forEach((a, index) => {
    const next = (index + 1) % top.length;
    const [b, c, d] = [top[next], bottom[index], bottom[next]];
    if (!b || !c || !d) return;
    for (const point of [a, b, c, b, d, c]) positions.push(point.x, point.y, point.z);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return finish(toCreasedNormals(geometry, 0.5), tone);
}

function plate(points: THREE.Vector3[], height: number, tone: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(({ x, z }) => new THREE.Vector2(x, -z)));
  const geometry = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, height, 0);
  return finish(geometry, tone);
}

export function shipHull(ship: ShipClass): THREE.BufferGeometry {
  const sizes = sizesOf(ship);
  const { water, keel } = sizes;
  // The bright line marks the waterline, the feeder also has a bright upper edge.
  const edge = ship.kind === 'feeder' ? 1.7 : 0.92;
  const heights: [number, number][] = [
    [0.5, edge],
    [-1.6, 0.92],
    [water * 0.55, 0.9],
    [water + 1.7, 2.1],
    [water + 0.9, 0.55],
    [keel, 0.55],
  ];
  const parts: THREE.BufferGeometry[] = [];
  heights.slice(0, -1).forEach(([height, tone], index) => {
    const next = heights[index + 1]?.[0] ?? keel;
    parts.push(band(outline(height, sizes), outline(next, sizes), tone));
  });
  const upper = outline(0.5, sizes);
  // Inner side of the wall around the deck.
  const inner = upper.map((point) => new THREE.Vector3(point.x * 0.982, point.y, point.z * 0.996));
  const foot = inner.map((point) => new THREE.Vector3(point.x, DECK, point.z));
  parts.push(band(inner, upper, 1.3), band(foot, inner, 0.7));
  parts.push(plate(inner, DECK, 0.75));
  return merge(parts);
}

/** Edge of the deck, drawn as a glowing line. */
export function shipRim(ship: ShipClass): number[] {
  const points = outline(0.5, sizesOf(ship));
  const first = points[0];
  return [...points, ...(first ? [first] : [])].flatMap(({ x, y, z }) => [x, y + 0.12, z]);
}

interface Parts {
  paint: THREE.BufferGeometry[];
  dark: THREE.BufferGeometry[];
  lamps: THREE.BufferGeometry[];
}

/** One floor above the other with walkways, the bridge over the full width on top. */
function addHouse({ paint, dark, lamps }: Parts, house: House, beamHalf: number): void {
  const floor = 2.9;
  const { z: center, depth, floors, width } = house;
  const front = center + depth / 2;
  const back = center - depth / 2;
  for (let level = 0; level < floors; level += 1) {
    const y = DECK + level * floor;
    const own = level < 2 ? Math.min(width + 3, beamHalf * 2 - 2) : width;
    paint.push(box([own, floor, depth], [0, y + floor / 2, center], 1.5));
    paint.push(box([own + 1.6, 0.2, depth + 1.8], [0, y + floor, center], 1.15));
    for (const face of [front + 0.03, back - 0.03]) {
      for (let x = -own / 2 + 1.4; x < own / 2 - 1; x += 2.2) {
        // Some rooms are lit, always the same ones.
        const lit = (Math.round(x * 7) + level * 5) % 4 === 0;
        (lit ? lamps : dark).push(box([1.1, 0.95, 0.08], [x, y + 1.6, face], 0.9));
      }
    }
    for (const side of SIDES) {
      for (let z = back + 1.5; z <= front - 1.4; z += 2) {
        dark.push(box([0.08, 0.95, 1], [side * (own / 2 + 0.02), y + 1.6, z], 0.9));
      }
      const x = side * (own / 2 + 0.75);
      paint.push(...railing([x, y + floor, front + 0.8], [x, y + floor, back - 0.8], 1.3));
      // Outside stairs from floor to floor.
      const [low, high] = level % 2 === 0 ? [back - 1.4, front - 2] : [front - 2, back - 1.4];
      paint.push(beam([x, y + 0.2, low], [x, y + floor, high], 0.3, 1));
    }
  }
  const top = DECK + floors * floor;
  const wing = beamHalf + 0.4;
  paint.push(box([wing * 2, 0.35, 6.4], [0, top + 0.25, center + 1], 1.3));
  paint.push(box([width * 0.72, 3.1, 6.4], [0, top + 1.9, center + 1], 1.5));
  paint.push(box([width * 0.72 + 1, 0.3, 7.4], [0, top + 3.6, center + 1], 1.2));
  dark.push(box([width * 0.72 + 0.1, 1.3, 6.5], [0, top + 2.3, center + 1], 0.9));
  for (const side of SIDES) {
    const inner = side * width * 0.36;
    paint.push(
      ...railing([inner, top + 0.4, center + 4.1], [side * wing, top + 0.4, center + 4.1], 1.3),
      ...railing(
        [side * wing, top + 0.4, center + 4.1],
        [side * wing, top + 0.4, center - 2.1],
        1.3,
      ),
    );
    // Closed end of the bridge wing.
    paint.push(box([2, 2.4, 2.6], [side * (wing - 1), top + 1.6, center + 1], 1.4));
    dark.push(box([2.06, 1, 2.66], [side * (wing - 1), top + 2, center + 1], 0.9));
    lamps.push(box([0.3, 0.4, 0.4], [side * wing, top + 3.1, center + 1]));
    // Lifeboats with their davits.
    const x = side * Math.min(width / 2 + 2.3, beamHalf - 0.6);
    const boat = new THREE.CapsuleGeometry(1.15, 4.6, 6, 12).rotateX(Math.PI / 2);
    paint.push(finish(boat.translate(x, 8.6, center - 1), 1.7));
    for (const z of [-3.6, 1.6]) {
      paint.push(beam([x - side * 2, 6.8, center + z], [x + side * 0.2, 11, center + z], 0.3, 1));
    }
  }
  // Mast with radar and antennas.
  const roof = top + 3.7;
  paint.push(beam([-1.4, roof, center], [0, roof + 6, center], 0.35, 1.2));
  paint.push(beam([1.4, roof, center], [0, roof + 6, center], 0.35, 1.2));
  paint.push(box([5, 0.35, 0.4], [0, roof + 4.4, center + 0.3], 1.5));
  paint.push(box([3.4, 0.3, 0.35], [0, roof + 6.2, center], 1.5));
  for (const side of SIDES) {
    const dome = new THREE.SphereGeometry(0.85, 12, 8).translate(side * 4.4, roof + 0.8, center);
    paint.push(finish(dome, 1.7));
  }
}

function addFunnel({ paint, dark }: Parts, funnel: Funnel): void {
  const { z, depth, height, width } = funnel;
  const base = height * 0.45;
  paint.push(box([width * 1.6, base, depth], [0, DECK + base / 2, z], 1.4));
  paint.push(box([width * 1.6 + 1, 0.25, depth + 0.8], [0, DECK + base, z], 1.1));
  for (const side of SIDES) {
    for (let at = z - depth / 2 + 2; at < z + depth / 2 - 1; at += 2.6) {
      dark.push(box([0.1, 1.6, 1.7], [side * (width * 0.8 + 0.02), DECK + base * 0.6, at], 0.7));
    }
  }
  const [low, top] = [DECK + base, DECK + height];
  const reach = depth * 0.36;
  const shape = (from: number, to: number): [number, number][] => [
    [z - reach, from],
    [z + reach, from],
    [z + reach * 0.86, to],
    [z - reach * 0.9, to - 0.8],
  ];
  paint.push(profile(shape(low, top), width * 0.62, 1.1));
  dark.push(profile(shape(top - 3, top + 0.1), width * 0.63, 0.6));
  for (const x of [-0.2, 0, 0.2]) {
    dark.push(cylinder('y', width * 0.045, 2.4, [x * width, top + 0.6, z], 0.8));
  }
}

/** Everything above the deck: hatch covers, lashing bridges, bow and accommodation. */
export function shipUpper(ship: ShipClass): Model {
  const parts: Parts = { paint: [], dark: [], lamps: [] };
  const { paint, dark, lamps } = parts;
  const { half, beam: side } = sizesOf(ship);
  const width = side * 2 - 1.2;
  const pitch = Math.abs((ship.bays[0] ?? 0) - (ship.bays[1] ?? 0));

  const bridges = new Set<number>();
  for (const z of ship.bays) {
    paint.push(box([width, 1.1, 12.4], [0, DECK + 0.62, z], 0.62));
    for (const end of SIDES) bridges.add(Math.round((z + (end * pitch) / 2) * 10) / 10);
  }
  const levels = ship.kind === 'feeder' ? 1 : ship.kind === 'panamax' ? 2 : 3;
  for (const z of bridges) {
    for (let level = 1; level <= levels; level += 1) {
      paint.push(box([width, 0.22, 0.62], [0, level * 2.75, z], 0.95));
    }
    for (let x = -width / 2; x <= width / 2 + 0.1; x += width / Math.round(width / 5)) {
      paint.push(box([0.26, levels * 2.75 + 1.3, 0.5], [x, (levels * 2.75 - 1.1) / 2, z], 0.85));
    }
  }

  // Raised deck at the bow with breakwater, winches and a mast.
  const bow = half - side * 0.9;
  paint.push(box([side * 1.35, 4.6, 0.4], [0, 1, bow - 3], 1.05));
  paint.push(
    profile(
      [
        [bow - 3, DECK],
        [half - 4, DECK],
        [half - 4, 2.4],
        [bow - 3, 1.5],
      ],
      side * 0.72,
      0.8,
    ),
  );
  for (const at of SIDES) {
    paint.push(cylinder('x', 0.8, 2.2, [at * side * 0.2, 2.8, bow + 1], 0.6));
    paint.push(...railing([at * side * 0.34, 1.9, bow - 2], [at * side * 0.3, 1.9, half - 5], 1.1));
  }
  paint.push(beam([0, 2, bow + 3], [0, 15, bow + 3], 0.45, 1.2));
  paint.push(box([2.6, 0.25, 0.25], [0, 13, bow + 3], 1.2));
  lamps.push(box([0.6, 0.5, 0.5], [0, 15.2, bow + 3]));

  const { house, funnel } = ISLANDS[ship.kind];
  addHouse(parts, house, side);
  addFunnel(parts, funnel);

  // Winches and bollards on the aft deck.
  for (const at of SIDES) {
    paint.push(cylinder('x', 0.8, 2.4, [at * side * 0.4, DECK + 1, -half + 3.6], 0.6));
    paint.push(cylinder('y', 0.35, 1, [at * side * 0.72, DECK + 0.6, -half + 3], 0.6));
  }
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}

/** Height above the hatch covers at which the name label floats, and its place. */
export function labelPoint(ship: ShipClass): THREE.Vector3 {
  const { house } = ISLANDS[ship.kind];
  return new THREE.Vector3(0, DECK + house.floors * 2.9 + 12, house.z);
}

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
