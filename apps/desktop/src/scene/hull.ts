import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ShipClass, ShipType } from '../model';
import { box, cylinder, finish, type Tone } from './shapes';

/*
 * Hulls along z with the bow in front. Height zero is the top of the hatch covers, on which the
 * lowest containers stand.
 */

/** Height of the deck below the hatch covers. */
export const DECK = -1.2;
/** Height of the quay above the water. */
const QUAY = 4;
const SIDES = [-1, 1] as const;

interface Form {
  /** Length of the bow, from the full width to the tip. */
  entry: number;
  /** Way by which the stem leans forward. Modern bows are upright. */
  rake: number;
  /** Height and length of the raised deck at the bow. */
  castle: [height: number, length: number];
  /** Older ships have a bulb at the waterline. */
  bulb: boolean;
}

export const FORMS: Record<ShipType, Form> = {
  megamax: { entry: 75, rake: 1, castle: [4.2, 30], bulb: false },
  forward: { entry: 45, rake: -1.5, castle: [3, 24], bulb: false },
  widebeam: { entry: 60, rake: 9, castle: [4.4, 26], bulb: true },
  regional: { entry: 52, rake: 10, castle: [4.2, 21], bulb: true },
  feeder: { entry: 42, rake: 6, castle: [4, 16], bulb: true },
};

export interface Sizes {
  half: number;
  beam: number;
  keel: number;
  /** Height of the waterline. */
  water: number;
}

export function sizesOf(ship: ShipClass): Sizes {
  const water = -(ship.deck + QUAY);
  return { half: ship.length / 2, beam: ship.beam / 2, keel: water - 3, water };
}

const { lerp, clamp, smoothstep } = THREE.MathUtils;

/** Ends of the hull at a depth, from 0 at the deck to 1 at the waterline. */
function ends(ship: ShipClass, depth: number): [stern: number, tip: number] {
  const { half, beam } = sizesOf(ship);
  return [-half + beam * 0.4 * depth ** 2, half - FORMS[ship.kind].rake * depth ** 0.8];
}

/** Half of the width at a place along the ship. */
export function halfWidth(ship: ShipClass, z: number, depth = 0): number {
  const { half, beam } = sizesOf(ship);
  const [stern, tip] = ends(ship, depth);
  const shoulder = half - FORMS[ship.kind].entry * (1 + 0.3 * depth);
  if (z > shoulder) {
    const share = clamp((z - shoulder) / (tip - shoulder), 0, 1);
    return beam * (1 - share ** lerp(2.8, 1.7, depth)) ** 0.8;
  }
  const transom = lerp(0.95, 0.55, depth ** 1.5);
  const share = clamp((z - stern) / (beam * lerp(0.7, 2.2, depth)), 0, 1);
  return beam * lerp(transom, 1, Math.sin((share * Math.PI) / 2));
}

/** Upper edge of the hull. It rises to the deck at the bow. */
export function edgeHeight(ship: ShipClass, z: number): number {
  const [height, length] = FORMS[ship.kind].castle;
  const { half } = sizesOf(ship);
  const start = half - length;
  return 0.5 + height * smoothstep(z, start - 7, start) + 1.2 * smoothstep(z, start, half);
}

/** Outline of the hull at a depth. Every outline has the same number of points. */
function outline(ship: ShipClass, depth: number, height: number): THREE.Vector3[] {
  const [stern, tip] = ends(ship, depth);
  const { half, beam } = sizesOf(ship);
  const shoulder = half - FORMS[ship.kind].entry * (1 + 0.3 * depth);
  const places: number[] = [];
  for (let i = 0; i <= 8; i += 1) places.push(stern + (beam * 2.2 * i) / 8);
  // More points where the bow is round.
  for (let i = 0; i <= 30; i += 1) places.push(lerp(shoulder, tip, 1 - (1 - i / 30) ** 1.7));
  const right = places.map((z) => {
    const top = depth === 0 ? edgeHeight(ship, z) - 0.5 : 0;
    return new THREE.Vector3(halfWidth(ship, z, depth), height + top, z);
  });
  const left = right
    .slice(0, -1)
    .reverse()
    .map(({ x, y, z }) => new THREE.Vector3(-x, y, z));
  return [...right, ...left];
}

function band(top: THREE.Vector3[], bottom: THREE.Vector3[], tone: Tone): THREE.BufferGeometry {
  const positions: number[] = [];
  top.forEach((a, index) => {
    const next = (index + 1) % top.length;
    const [b, c, d] = [top[next], bottom[index], bottom[next]];
    if (!b || !c || !d) return;
    for (const point of [a, b, c, b, d, c]) positions.push(point.x, point.y, point.z);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return finish(toCreasedNormals(geometry, 0.6), tone);
}

/** Part of the deck between two places along the ship. */
function deckPlate(ship: ShipClass, from: number, to: number, y: number, tone: Tone) {
  const right: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i += 1) {
    const z = lerp(from, to, i / 24);
    right.push(new THREE.Vector2(Math.max(0.02, halfWidth(ship, z) - 0.45), -z));
  }
  const left = right.map(({ x, y: z }) => new THREE.Vector2(-x, z)).reverse();
  const shape = new THREE.Shape([...right, ...left]);
  return finish(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0), tone);
}

/** Height of the raised deck at the bow. */
export function castleDeck(ship: ShipClass): number {
  return 0.5 + FORMS[ship.kind].castle[0] - 1.1;
}

export interface Hull {
  /** Takes the colour of the ship. */
  sides: THREE.BufferGeometry[];
  /** Paint below the waterline, decks and marks with their own colours. */
  color: THREE.BufferGeometry[];
  dark: THREE.BufferGeometry[];
}

export function shipHull(ship: ShipClass, deckColor: string): Hull {
  const { half, beam, water, keel } = sizesOf(ship);
  const depthOf = (height: number) => clamp((height - 0.5) / (water - 0.5), 0, 1);
  const sides: THREE.BufferGeometry[] = [];
  const color: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];

  const line = water + 1.5;
  const heights = [0.5, ...[0.12, 0.3, 0.5, 0.72, 1].map((share) => lerp(0.5, line, share))];
  heights.slice(0, -1).forEach((height, index) => {
    const next = heights[index + 1] ?? line;
    sides.push(band(outline(ship, depthOf(height), height), outline(ship, depthOf(next), next), 1));
  });
  const at = (height: number) => outline(ship, depthOf(height), height);
  color.push(
    band(at(line), at(line - 0.35), '#c3c9d1'),
    band(at(line - 0.35), at(keel), '#6d332d'),
  );
  if (FORMS[ship.kind].bulb) {
    const [, tip] = ends(ship, 1);
    const bulb = new THREE.SphereGeometry(1, 20, 12).scale(beam * 0.13, 2.1, beam * 0.42);
    color.push(finish(bulb.translate(0, water - 0.9, tip + beam * 0.1), '#6d332d'));
  }

  // Inner side of the wall around the deck, and the decks.
  const upper = at(0.5);
  const inner = upper.map(({ x, y, z }) => new THREE.Vector3(x * 0.98, y, z * 0.997));
  const foot = inner.map(({ x, z }) => new THREE.Vector3(x, DECK, z));
  sides.push(band(inner, upper, 1.2), band(foot, inner, 0.7));
  const [, length] = FORMS[ship.kind].castle;
  const bow = half - length;
  color.push(deckPlate(ship, -half + 0.4, bow, DECK, deckColor));
  color.push(deckPlate(ship, bow, half - 0.8, castleDeck(ship), deckColor));
  const wide = halfWidth(ship, bow) * 2 - 0.9;
  const step = castleDeck(ship) - DECK;
  color.push(box([wide, step, 0.2], [0, DECK + step / 2, bow], deckColor));

  // Rows of plates, openings for water and doors for the pilot.
  const flat: [number, number] = [-half + beam * 1.6, half - FORMS[ship.kind].entry - 2];
  for (const side of SIDES) {
    const x = side * (beam + 0.02);
    for (let z = flat[0]; z < flat[1]; z += 7.2) {
      dark.push(box([0.06, 0.28, 1.5], [x, -0.75, z], 0.6));
    }
    sides.push(box([0.35, 0.3, flat[1] - flat[0]], [x, -1.35, (flat[0] + flat[1]) / 2], 1.25));
    dark.push(box([0.08, 2.2, 1.6], [x, water * 0.55, -half * 0.12], 0.6));
    color.push(box([0.06, 0.35, 1.9], [x, water * 0.55 + 1.35, -half * 0.12], '#d8c25a'));
    // Marks: load line and places where tugs may push.
    for (const z of [-half * 0.52, half * 0.4]) {
      if (z > flat[1]) continue;
      color.push(
        box([0.06, 0.25, 2], [x, line + 1.6, z], '#dfe3e9'),
        box([0.06, 0.9, 0.25], [x, line + 1.05, z], '#dfe3e9'),
      );
    }
    for (let mark = 0; mark < 5; mark += 1) {
      color.push(box([0.06, 0.16, 0.5], [x, line + 0.6 + mark * 0.55, 0], '#dfe3e9'));
    }
    // Anchor in its pocket.
    const place = half - length * 0.55;
    const low = -0.9;
    const width = halfWidth(ship, place, depthOf(low));
    dark.push(
      cylinder('x', 1.05, 0.5, [side * (width - 0.05), low, place], 0.5),
      box([0.5, 2.1, 0.4], [side * (width + 0.12), low - 0.6, place], 0.8),
      box([0.5, 0.45, 2], [side * (width + 0.12), low - 1.6, place], 0.8),
    );
    // Openings for mooring ropes at both ends.
    for (const z of [half - length * 0.8, -half + 4, -half + 9]) {
      const own = halfWidth(ship, z);
      dark.push(box([0.7, 0.55, 1.3], [side * (own - 0.1), edgeHeight(ship, z) - 0.55, z], 0.5));
    }
  }
  for (const x of [-0.4, 0.4]) {
    dark.push(box([1.3, 0.55, 0.5], [x * beam, -0.1, -half - 0.02], 0.5));
  }
  return { sides, color, dark };
}
