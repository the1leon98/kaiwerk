import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Vec = [number, number, number];

/** A box as geometry: size and centre. */
export function box(size: Vec, center: Vec): THREE.BufferGeometry {
  return new THREE.BoxGeometry(...size).translate(...center);
}

function beam(from: Vec, to: Vec, thickness: number): THREE.BufferGeometry {
  const start = new THREE.Vector3(...from);
  const end = new THREE.Vector3(...to);
  const helper = new THREE.Object3D();
  helper.position.copy(start).add(end).multiplyScalar(0.5);
  helper.lookAt(end);
  helper.updateMatrix();
  return new THREE.BoxGeometry(thickness, thickness, start.distanceTo(end)).applyMatrix4(
    helper.matrix,
  );
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** Crane at the quay. It drives along x, its boom reaches over the ship. */
export function quayCraneFrame(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-9, 9]) {
    for (const z of [5, 29]) parts.push(box([1.1, 40, 1.1], [x, 20, z]));
    parts.push(box([1.1, 1.3, 25], [x, 13, 17]));
    parts.push(box([1.6, 1.2, 27], [x, 0.8, 17]));
  }
  for (const z of [5, 29]) parts.push(box([19, 1.4, 1.1], [0, 39, z]));
  for (const x of [-2.4, 2.4]) parts.push(box([0.8, 1.6, 82], [x, 41, 0]));
  for (const x of [-3, 3]) parts.push(beam([x, 41, 5], [0, 58, 5], 0.8));
  parts.push(box([7, 4, 9], [0, 44, 28]));
  parts.push(beam([0, 58, 5], [0, 42, -39], 0.35), beam([0, 58, 5], [0, 42, 31], 0.35));
  return merge(parts);
}

/** Crane over a block. It drives along z. */
export function blockCraneFrame(span: number, height: number): THREE.BufferGeometry {
  const half = span / 2;
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-half, half]) {
    for (const z of [-4, 4]) parts.push(box([0.7, height, 0.7], [x, height / 2, z]));
    parts.push(box([0.9, 0.9, 10], [x, 0.8, 0]));
  }
  for (const z of [-4, 4]) parts.push(box([span + 1.4, 1.2, 0.8], [0, height, z]));
  return merge(parts);
}

/** Truck with a chassis for one container. Its origin is the centre of the container. */
export function truckBody(): THREE.BufferGeometry {
  return merge([
    box([2.4, 0.5, 13], [0, 1.05, 0.2]),
    box([2.5, 2.9, 2.4], [0, 1.95, 8.2]),
    box([2.3, 0.9, 2], [0, 0.5, -4.6]),
    box([2.3, 0.9, 1.6], [0, 0.5, 5]),
  ]);
}

/** Flat driverless transport vehicle. */
export function vehicleBody(): THREE.BufferGeometry {
  return merge([
    box([2.9, 0.7, 14], [0, 0.95, 0]),
    box([2.6, 0.7, 2], [0, 0.4, 4.6]),
    box([2.6, 0.7, 2], [0, 0.4, -4.6]),
  ]);
}

export function lamps(z: number, y: number): THREE.BufferGeometry {
  return merge([box([0.5, 0.25, 0.1], [-0.85, y, z]), box([0.5, 0.25, 0.1], [0.85, y, z])]);
}

const HULL_LENGTH = 146;
const HULL_WIDTH = 25;

function hullOutline(): THREE.Vector2[] {
  const back = -HULL_LENGTH / 2;
  const front = HULL_LENGTH / 2;
  const half = HULL_WIDTH / 2;
  const curve = new THREE.SplineCurve([
    new THREE.Vector2(half, front - 26),
    new THREE.Vector2(half * 0.82, front - 13),
    new THREE.Vector2(half * 0.4, front - 3.5),
    new THREE.Vector2(0, front),
  ]).getPoints(12);
  const right = [new THREE.Vector2(half * 0.86, back), new THREE.Vector2(half, back + 5), ...curve];
  const left = right
    .slice(0, -1)
    .reverse()
    .map((point) => new THREE.Vector2(-point.x, point.y));
  return [...right, ...left];
}

/** Hull along z with the bow in front. The top is the deck at height zero. */
export function shipHull(): THREE.BufferGeometry {
  const shape = new THREE.Shape(hullOutline());
  // The shape lies in x and y and is extruded downwards after the rotation.
  return new THREE.ExtrudeGeometry(shape, { depth: 9, bevelEnabled: false }).rotateX(Math.PI / 2);
}

export function shipRim(): THREE.BufferGeometry {
  const points = hullOutline().map((point) => new THREE.Vector3(point.x, 0.25, point.y));
  return new THREE.BufferGeometry().setFromPoints(points);
}

/** Bridge at the back of the ship. */
export function shipBridge(): THREE.BufferGeometry {
  return merge([
    box([22, 11, 9], [0, 5.5, -60]),
    box([24, 3, 6], [0, 12.5, -59]),
    box([5, 7, 5], [0, 14, -66]),
    box([0.4, 8, 0.4], [0, 18, -59]),
    box([14, 2.4, 6], [0, 1.2, 60]),
  ]);
}

export function shipWindows(): THREE.BufferGeometry {
  const parts = [box([23, 1, 0.1], [0, 12.9, -55.9])];
  for (const y of [3, 5.6, 8.2]) {
    for (let x = -9; x <= 9; x += 3) parts.push(box([1.3, 0.7, 0.1], [x, y, -55.4]));
  }
  return merge(parts);
}

function canvasTexture(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Ribs and a darker frame, multiplied with the colour of each container. */
export function containerTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 128, (context) => {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, 256, 128);
    context.fillStyle = '#d4d4d4';
    for (let x = 8; x < 248; x += 12) context.fillRect(x, 8, 5, 112);
    context.strokeStyle = '#8c8c8c';
    context.lineWidth = 8;
    context.strokeRect(2, 2, 252, 124);
  });
}

/** Thin blue light on the edges of every container in the dark appearance. */
export function containerLightTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 128, (context) => {
    context.fillStyle = '#000000';
    context.fillRect(0, 0, 256, 128);
    context.strokeStyle = '#3a5fa8';
    context.lineWidth = 3;
    context.strokeRect(2, 2, 252, 124);
  });
}

/** Light pool on the ground: bright in the middle, black at the edges. */
export function poolTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (context) => {
    context.fillStyle = '#000000';
    context.fillRect(0, 0, 256, 256);
    const gradient = context.createRadialGradient(128, 110, 0, 128, 110, 128);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.45, '#6b6b6b');
    gradient.addColorStop(1, '#000000');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 256, 256);
  });
}

export function labelTexture(text: string, color: string): THREE.CanvasTexture {
  return canvasTexture(128, 128, (context) => {
    context.fillStyle = color;
    context.font = "700 104px 'Segoe UI', system-ui, sans-serif";
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, 64, 70);
  });
}

/** Repeating waves for the water surface. */
export function waveTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const turn = (Math.PI * 2) / size;
  const waves = [
    [2, 1, 1],
    [-1, 3, 0.8],
    [4, -3, 0.5],
    [5, 6, 0.35],
    [-9, 4, 0.25],
  ] as const;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let dx = 0;
      let dy = 0;
      for (const [kx, ky, height] of waves) {
        const slope = Math.cos((x * kx + y * ky) * turn + kx) * height;
        dx += (slope * kx) / 6;
        dy += (slope * ky) / 6;
      }
      const index = (y * size + x) * 4;
      data[index] = 128 + dx * 60;
      data[index + 1] = 128 + dy * 60;
      data[index + 2] = 255;
      data[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
