import * as THREE from 'three';
import type { Outline } from '../site';
import { finish, type Tone } from './shapes';

/** A flat or tall body from its outline on the ground. */
export function prism(
  outline: Outline,
  bottom: number,
  top: number,
  tone: Tone = 1,
  holes: Outline[] = [],
): THREE.BufferGeometry {
  return finish(slab(outline, bottom, top, holes), tone);
}

/** Like `prism`, with metres as texture coordinates on its upper side. */
export function slab(
  outline: Outline,
  bottom: number,
  top: number,
  holes: Outline[] = [],
): THREE.ExtrudeGeometry {
  const points = (line: Outline) => line.map(([x, z]) => new THREE.Vector2(x, z));
  const shape = new THREE.Shape(points(outline));
  shape.holes.push(...holes.map((hole) => new THREE.Path(points(hole))));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false });
  return geometry.rotateX(Math.PI / 2).translate(0, top, 0);
}

/** A strip with the same width along a line, for roads. */
export function ribbon(line: Outline, width: number, height: number): THREE.BufferGeometry {
  const sides = line.map(([x, z], index) => {
    const before = line[index - 1] ?? line[index] ?? [x, z];
    const after = line[index + 1] ?? line[index] ?? [x, z];
    const [first, second] = [normal(before, [x, z]), normal([x, z], after)];
    const a = first ?? second ?? [0, 1];
    const b = second ?? first ?? [0, 1];
    const sum: [number, number] = [a[0] + b[0], a[1] + b[1]];
    const length = Math.hypot(...sum) || 1;
    // In a corner the edges meet, but sharp corners are cut off.
    const reach = width / 2 / Math.max(0.5, length / 2);
    return [(sum[0] / length) * reach, (sum[1] / length) * reach] as const;
  });
  const positions: number[] = [];
  for (let i = 0; i + 1 < line.length; i += 1) {
    const [a, b, na, nb] = [line[i], line[i + 1], sides[i], sides[i + 1]];
    if (!a || !b || !na || !nb) continue;
    const corners = [
      [a[0] + na[0], a[1] + na[1]],
      [a[0] - na[0], a[1] - na[1]],
      [b[0] + nb[0], b[1] + nb[1]],
      [b[0] - nb[0], b[1] - nb[1]],
    ];
    for (const index of [0, 1, 2, 1, 3, 2]) {
      const [x = 0, z = 0] = corners[index] ?? [];
      positions.push(x, height, z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      positions.map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  return finish(geometry, 1);
}

function normal(from: number[], to: number[]): [number, number] | null {
  const [dx, dz] = [(to[0] ?? 0) - (from[0] ?? 0), (to[1] ?? 0) - (from[1] ?? 0)];
  const length = Math.hypot(dx, dz);
  return length < 1e-6 ? null : [dz / length, -dx / length];
}

/** Middle of an outline. */
export function centerOf(outline: Outline): [number, number] {
  const xs = outline.map(([x]) => x);
  const zs = outline.map(([, z]) => z);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
}
