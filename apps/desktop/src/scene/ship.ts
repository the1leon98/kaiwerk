import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { beam, box, cylinder, finish, merge, profile, railing, type Model } from './shapes';

/*
 * Container ship along z with the bow in front. Height zero is the top of the hatch covers, on
 * which the lowest containers stand.
 */

const BACK = -73;
const FRONT = 73;
const HALF_WIDTH = 12.5;
const KEEL = -10;
const DECK = -1.2;
/** Centres of the container bays along the ship, as used by the simulation. */
const BAYS = Array.from({ length: 8 }, (_, index) => -38.15 + index * 12.9);
const SIDES = [-1, 1] as const;

/** Outline of the hull at one height. Every outline has the same number of points. */
function outline(height: number): THREE.Vector3[] {
  const depth = THREE.MathUtils.clamp(height / KEEL, 0, 1);
  const front = FRONT - 9 * depth ** 0.8;
  const back = BACK + 6 * depth ** 2;
  const half = HALF_WIDTH * (1 - 0.1 * depth ** 2);
  const bow = new THREE.SplineCurve([
    new THREE.Vector2(half, front - 28 - 10 * depth),
    new THREE.Vector2(half * (0.84 - 0.2 * depth), front - 14 - 3 * depth),
    new THREE.Vector2(half * (0.45 - 0.25 * depth), front - 4),
    new THREE.Vector2(0, front),
  ]).getPoints(16);
  const right = [new THREE.Vector2(half * 0.88, back), new THREE.Vector2(half, back + 6), ...bow];
  const left = right
    .slice(0, -1)
    .reverse()
    .map((point) => new THREE.Vector2(-point.x, point.y));
  return [...right, ...left].map(({ x, y: z }) => {
    // The upper edge rises towards the bow.
    const rise = THREE.MathUtils.clamp((z - 50) / 23, 0, 1) ** 1.6 * 4 * (1 - depth);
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

export function shipHull(): THREE.BufferGeometry {
  const heights: [number, number][] = [
    [0.5, 0.92],
    [-1.6, 0.92],
    [-3.4, 0.9],
    [-5.3, 2.2],
    [-6.1, 0.55],
    [KEEL, 0.55],
  ];
  const parts: THREE.BufferGeometry[] = [];
  heights.slice(0, -1).forEach(([height, tone], index) => {
    parts.push(band(outline(height), outline(heights[index + 1]?.[0] ?? KEEL), tone));
  });
  const upper = outline(0.5);
  // Inner side of the wall around the deck.
  const inner = upper.map((point) => new THREE.Vector3(point.x * 0.975, point.y, point.z * 0.995));
  const foot = inner.map((point) => new THREE.Vector3(point.x, DECK, point.z));
  parts.push(band(inner, upper, 1.3), band(foot, inner, 0.7));
  parts.push(plate(inner, DECK, 0.75));
  return merge(parts);
}

/** Edge of the deck, drawn as a glowing line. */
export function shipRim(): number[] {
  const points = outline(0.5);
  const first = points[0];
  return [...points, ...(first ? [first] : [])].flatMap(({ x, y, z }) => [x, y + 0.12, z]);
}

/** Everything above the deck: hatch covers, lashing bridges, bow and accommodation. */
export function shipUpper(): Model {
  const paint = [];
  const dark = [];
  const lamps = [];

  for (const z of BAYS) {
    paint.push(box([23.6, 1.1, 12.3], [0, DECK + 0.62, z], 0.62));
  }
  for (let index = 0; index <= BAYS.length; index += 1) {
    const z = -38.15 - 6.45 + index * 12.9;
    for (const y of [2.7, 5.5]) paint.push(box([23.8, 0.22, 0.42], [0, y, z], 0.95));
    for (let x = -11.7; x <= 11.8; x += 2.6) {
      paint.push(box([0.22, 6.8, 0.36], [x, DECK + 3.3, z], 0.85));
    }
  }

  // Raised deck at the bow with breakwater, winches and a mast.
  paint.push(
    profile(
      [
        [60, DECK],
        [69, DECK],
        [69, 2.2],
        [60, 1.4],
      ],
      11,
      0.8,
    ),
  );
  paint.push(box([19, 4.2, 0.4], [0, 0.9, 60], 1.05));
  for (const side of SIDES) {
    paint.push(cylinder('x', 0.7, 2, [side * 2.6, 2.6, 64], 0.6));
    paint.push(...railing([side * 4.8, 1.8, 61], [side * 3.4, 1.8, 69], 1.1));
  }
  paint.push(beam([0, 2, 67], [0, 12, 67], 0.4, 1.2), box([2.4, 0.25, 0.25], [0, 10.6, 67], 1.2));
  lamps.push(box([0.5, 0.4, 0.4], [0, 12.1, 67]));

  // Accommodation: one floor above the other, each with a walkway.
  const [front, depth] = [-46.6, 9];
  const center = front - depth / 2;
  const floors = 6;
  const floor = 2.9;
  for (let level = 0; level < floors; level += 1) {
    const y = DECK + level * floor;
    const width = level < 2 ? 23 : 20;
    paint.push(box([width, floor, depth], [0, y + floor / 2, center], 1.5));
    paint.push(box([width + 1.6, 0.2, depth + 1.8], [0, y + floor, center], 1.15));
    for (const face of [front + 0.03, front - depth - 0.03]) {
      for (let x = -width / 2 + 1.4; x < width / 2 - 1; x += 2.2) {
        // Some rooms are lit, always the same ones.
        const lit = (Math.round(x * 7) + level * 5) % 3 === 0;
        (lit ? lamps : dark).push(box([1.1, 0.95, 0.08], [x, y + 1.6, face], 0.9));
      }
    }
    for (const side of SIDES) {
      for (let z = center - 3; z <= center + 3; z += 2) {
        dark.push(box([0.08, 0.95, 1], [side * (width / 2 + 0.02), y + 1.6, z], 0.9));
      }
      const x = side * (width / 2 + 0.75);
      paint.push(...railing([x, y + floor, front + 0.8], [x, y + floor, front - depth - 0.8], 1.3));
    }
  }
  // Bridge over the full width of the ship.
  const top = DECK + floors * floor;
  paint.push(box([26, 0.35, 7.4], [0, top + 0.25, center + 1], 1.3));
  paint.push(box([14, 3.1, 6.4], [0, top + 1.9, center + 1], 1.5));
  paint.push(box([15, 0.3, 7.4], [0, top + 3.6, center + 1], 1.2));
  dark.push(box([14.1, 1.3, 6.5], [0, top + 2.3, center + 1], 0.9));
  for (const side of SIDES) {
    paint.push(
      ...railing(
        [side * 7.2, top + 0.4, center + 4.5],
        [side * 12.8, top + 0.4, center + 4.5],
        1.3,
      ),
    );
    paint.push(
      ...railing(
        [side * 12.8, top + 0.4, center + 4.5],
        [side * 12.8, top + 0.4, center - 2.5],
        1.3,
      ),
    );
    lamps.push(box([0.3, 0.4, 0.4], [side * 12.9, top + 0.9, center + 4]));
    // Lifeboats with their davits.
    const boat = new THREE.CapsuleGeometry(1.15, 4.6, 6, 12).rotateX(Math.PI / 2);
    paint.push(finish(boat.translate(side * 12.6, 6.4, center - 1), 1.7));
    for (const z of [-3.6, 1.6]) {
      paint.push(beam([side * 10.4, 4.6, center + z], [side * 12.7, 8.8, center + z], 0.3, 1));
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

  // Engine casing and funnel.
  paint.push(
    box([13, 9, 8], [0, DECK + 4.5, -62.6], 1.4),
    box([14, 0.25, 9], [0, 7.9, -62.6], 1.1),
  );
  paint.push(
    profile(
      [
        [-66, 7.9],
        [-59.6, 7.9],
        [-60.4, 16.4],
        [-65.4, 15.6],
      ],
      5.4,
      1.1,
    ),
  );
  dark.push(
    profile(
      [
        [-65.5, 13.8],
        [-60.1, 14.1],
        [-60.35, 16.5],
        [-65.45, 15.7],
      ],
      5.5,
      0.6,
    ),
  );
  for (const x of [-1.3, 0, 1.3]) dark.push(cylinder('y', 0.36, 2, [x, 16.8, -63], 0.8));
  // Winches and bollards on the aft deck.
  for (const side of SIDES) {
    paint.push(cylinder('x', 0.8, 2.4, [side * 5, DECK + 1, -69.4], 0.6));
    paint.push(cylinder('y', 0.35, 1, [side * 9, DECK + 0.6, -70], 0.6));
  }
  return { paint: merge(paint), dark: merge(dark), lamps: merge(lamps) };
}
