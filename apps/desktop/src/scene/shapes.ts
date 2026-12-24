import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Vec = [number, number, number];

/** Brightness of a part, multiplied with the colour of its material, or an own colour. */
export type Tone = number | string;

/** Brings every shape into the same form, so that different ones can be merged. */
export function finish(geometry: THREE.BufferGeometry, tone: Tone): THREE.BufferGeometry {
  const result = geometry.index ? geometry.toNonIndexed() : geometry;
  if (result !== geometry) geometry.dispose();
  result.deleteAttribute('uv');
  const tones = new Float32Array(result.getAttribute('position').count * 3);
  if (typeof tone === 'number') tones.fill(tone);
  else {
    const { r, g, b } = new THREE.Color(tone);
    for (let i = 0; i < tones.length; i += 3) tones.set([r, g, b], i);
  }
  return result.setAttribute('color', new THREE.BufferAttribute(tones, 3));
}

/** Triangles of a box with the edge length 1. Thousands of boxes are made from it at the start. */
const UNIT = (() => {
  const unit = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  return {
    corners: unit.getAttribute('position').array,
    normals: unit.getAttribute('normal').array as Float32Array,
  };
})();

/** A box with its size and centre. */
export function box(size: Vec, center: Vec, tone: Tone = 1): THREE.BufferGeometry {
  const corners = new Float32Array(UNIT.corners.length);
  for (let i = 0; i < corners.length; i += 3) {
    corners[i] = (UNIT.corners[i] ?? 0) * size[0] + center[0];
    corners[i + 1] = (UNIT.corners[i + 1] ?? 0) * size[1] + center[1];
    corners[i + 2] = (UNIT.corners[i + 2] ?? 0) * size[2] + center[2];
  }
  const geometry = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(corners, 3))
    .setAttribute('normal', new THREE.BufferAttribute(UNIT.normals.slice(), 3));
  return finish(geometry, tone);
}

/** A straight bar between two points. */
export function beam(from: Vec, to: Vec, thickness: number, tone: Tone = 1): THREE.BufferGeometry {
  const start = new THREE.Vector3(...from);
  const end = new THREE.Vector3(...to);
  const helper = new THREE.Object3D();
  helper.position.copy(start).add(end).multiplyScalar(0.5);
  helper.lookAt(end);
  helper.updateMatrix();
  const bar = box([thickness, thickness, start.distanceTo(end)], [0, 0, 0], tone);
  return bar.applyMatrix4(helper.matrix);
}

/** A round bar along one axis, also used for wheels. */
export function cylinder(
  axis: 'x' | 'y' | 'z',
  radius: number,
  length: number,
  center: Vec,
  tone: Tone = 1,
  sides = 14,
): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radius, radius, length, sides);
  if (axis === 'x') geometry.rotateZ(Math.PI / 2);
  if (axis === 'z') geometry.rotateX(Math.PI / 2);
  return finish(geometry.translate(...center), tone);
}

/** A side view, given as points in z and y, with a width along x. */
export function profile(
  points: [number, number][],
  width: number,
  tone: Tone = 1,
  x = 0,
): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  return finish(geometry.rotateY(-Math.PI / 2).translate(x + width / 2, 0, 0), tone);
}

/** Railing between two points at the same height. */
export function railing(from: Vec, to: Vec, tone: Tone = 1): THREE.BufferGeometry[] {
  const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const posts = Math.max(1, Math.round(length / 3));
  const parts = [0.55, 1.1].map((height) =>
    beam([from[0], from[1] + height, from[2]], [to[0], to[1] + height, to[2]], 0.09, tone),
  );
  for (let i = 0; i <= posts; i += 1) {
    const x = from[0] + ((to[0] - from[0]) * i) / posts;
    const z = from[2] + ((to[2] - from[2]) * i) / posts;
    parts.push(box([0.09, 1.1, 0.09], [x, from[1] + 0.55, z], tone));
  }
  return parts;
}

/** Low wall around a flat roof, with ventilation units and pipes on it. */
export function flatRoof(
  [x, y, z]: Vec,
  [width, depth]: [number, number],
  units: number,
): THREE.BufferGeometry[] {
  const parts = [-1, 1].flatMap((side) => [
    box([width, 0.7, 0.3], [x, y + 0.35, z + side * (depth / 2 - 0.15)], 1.35),
    box([0.3, 0.7, depth], [x + side * (width / 2 - 0.15), y + 0.35, z], 1.35),
  ]);
  for (let i = 0; i < units; i += 1) {
    const at = x + ((i + 0.5) / units - 0.5) * (width - 3);
    const shift = (i % 2 === 0 ? 1 : -1) * depth * 0.16;
    parts.push(
      box([2.6, 1.3, 1.9], [at, y + 0.65, z + shift], 1.3),
      cylinder('y', 0.62, 0.2, [at - 0.4, y + 1.4, z + shift], 0.5),
      box([0.3, 0.3, depth * 0.3], [at + 1.8, y + 0.2, z], 0.75),
    );
  }
  return parts;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // Some models have no parts of one kind.
  if (parts.length === 0) {
    return new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute([], 3),
    );
  }
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** Painted steel, dark parts such as tyres and glass, and lamps are drawn with own materials. */
export interface Model {
  /** Parts with their own colours, the same in both appearances. */
  color?: THREE.BufferGeometry;
  paint: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  lamps: THREE.BufferGeometry;
}

/** Collects the parts of a model. */
export class Builder {
  readonly paint: THREE.BufferGeometry[] = [];
  readonly dark: THREE.BufferGeometry[] = [];
  readonly lamps: THREE.BufferGeometry[] = [];
  readonly color: THREE.BufferGeometry[] = [];

  build(): Model {
    const { paint, dark, lamps, color } = this;
    return {
      paint: merge(paint),
      dark: merge(dark),
      lamps: merge(lamps),
      ...(color.length > 0 && { color: merge(color) }),
    };
  }
}

/** Moves and turns finished parts, for example a whole car. */
export function place(
  parts: THREE.BufferGeometry[],
  [x, y, z]: Vec,
  heading = 0,
): THREE.BufferGeometry[] {
  return parts.map((part) => part.rotateY(heading).translate(x, y, z));
}
