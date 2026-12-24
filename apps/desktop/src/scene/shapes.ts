import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Vec = [number, number, number];

/**
 * Brings every shape into the same form, so that different ones can be merged. The tone is the
 * brightness of this part and is multiplied with the colour of the material.
 */
export function finish(geometry: THREE.BufferGeometry, tone: number): THREE.BufferGeometry {
  const result = geometry.index ? geometry.toNonIndexed() : geometry;
  if (result !== geometry) geometry.dispose();
  result.deleteAttribute('uv');
  const tones = new Float32Array(result.getAttribute('position').count * 3).fill(tone);
  return result.setAttribute('color', new THREE.BufferAttribute(tones, 3));
}

/** A box with its size and centre. */
export function box(size: Vec, center: Vec, tone = 1): THREE.BufferGeometry {
  return finish(new THREE.BoxGeometry(...size).translate(...center), tone);
}

/** A straight bar between two points. */
export function beam(from: Vec, to: Vec, thickness: number, tone = 1): THREE.BufferGeometry {
  const start = new THREE.Vector3(...from);
  const end = new THREE.Vector3(...to);
  const helper = new THREE.Object3D();
  helper.position.copy(start).add(end).multiplyScalar(0.5);
  helper.lookAt(end);
  helper.updateMatrix();
  const geometry = new THREE.BoxGeometry(thickness, thickness, start.distanceTo(end));
  return finish(geometry.applyMatrix4(helper.matrix), tone);
}

/** A round bar along one axis, also used for wheels. */
export function cylinder(
  axis: 'x' | 'y' | 'z',
  radius: number,
  length: number,
  center: Vec,
  tone = 1,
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
  tone = 1,
  x = 0,
): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  return finish(geometry.rotateY(-Math.PI / 2).translate(x + width / 2, 0, 0), tone);
}

/** Railing between two points at the same height. */
export function railing(from: Vec, to: Vec, tone = 1): THREE.BufferGeometry[] {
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

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** Painted steel, dark parts such as tyres and glass, and lamps are drawn with own materials. */
export interface Model {
  paint: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  lamps: THREE.BufferGeometry;
}
