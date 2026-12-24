import * as THREE from 'three';
import { box, cylinder, finish, merge } from './shapes';

/*
 * Goods on pallets. The origin is the bottom centre, the size stays below 1.2 × 1.2 × 1.75 m, the
 * space in the racks. The tone is multiplied with the colour of the goods.
 */

function base(): THREE.BufferGeometry[] {
  const wood = '#8d7458';
  const parts = [box([1.2, 0.04, 1.2], [0, 0.16, 0], wood)];
  for (const x of [-0.54, 0, 0.54]) parts.push(box([0.11, 0.14, 1.2], [x, 0.07, 0], wood));
  return parts;
}

/** Cartons in layers, held by straps. */
function cartons(): THREE.BufferGeometry {
  const parts = base();
  const tones = [1, 0.86, 1.1, 0.94];
  for (let layer = 0; layer < 3; layer += 1) {
    for (let i = 0; i < 4; i += 1) {
      const [x, z] = [(i % 2) * 0.56 - 0.28, Math.floor(i / 2) * 0.56 - 0.28];
      const tone = tones[(i + layer * 3) % 4] ?? 1;
      parts.push(box([0.54, 0.47, 0.54], [x, 0.43 + layer * 0.49, z], tone));
      if (layer === 2) parts.push(box([0.09, 0.01, 0.54], [x, 0.43 + 0.98 + 0.24, z], 1.3));
    }
  }
  return merge(parts);
}

/** Load below stretch film. */
function wrapped(): THREE.BufferGeometry {
  const parts = [...base(), box([1.1, 1.42, 1.1], [0, 0.9, 0], 1)];
  for (const y of [0.4, 0.75, 1.1, 1.45]) parts.push(box([1.12, 0.05, 1.12], [0, y, 0], 1.18));
  parts.push(box([0.3, 0.4, 0.01], [0.2, 1, 0.565], 1.5), box([1, 0.03, 1], [0, 1.63, 0], 1.3));
  return merge(parts);
}

/** Rolls of paper standing upright. */
function rolls(): THREE.BufferGeometry {
  const parts = base();
  for (const x of [-0.285, 0.285]) {
    for (const z of [-0.285, 0.285]) {
      parts.push(cylinder('y', 0.275, 1.3, [x, 0.83, z], x * z > 0 ? 1 : 0.9, 16));
      parts.push(cylinder('y', 0.05, 0.02, [x, 1.49, z], 0.3, 8));
    }
  }
  return merge(parts);
}

/** Sacks in crossed layers. */
function sacks(): THREE.BufferGeometry {
  const parts = base();
  for (let layer = 0; layer < 6; layer += 1) {
    for (const side of [-0.28, 0.28]) {
      const sack = new THREE.SphereGeometry(1, 10, 6).scale(0.33, 0.15, 0.62);
      if (layer % 2 === 1) sack.rotateY(Math.PI / 2);
      sack.translate(layer % 2 === 0 ? side : 0, 0.3 + layer * 0.2, layer % 2 === 0 ? 0 : side);
      parts.push(finish(sack, layer % 2 === 0 ? 1 : 0.84));
    }
  }
  return merge(parts);
}

/** Wooden crate for machines. */
function crate(): THREE.BufferGeometry {
  const parts = [...base(), box([1.04, 1.2, 1.04], [0, 0.78, 0], 0.75)];
  for (const y of [0.26, 0.78, 1.32]) parts.push(box([1.12, 0.14, 1.12], [0, y, 0], 1.05));
  for (const x of [-0.5, 0.5]) {
    for (const z of [-0.5, 0.5]) parts.push(box([0.13, 1.2, 0.13], [x, 0.78, z], 1.15));
  }
  return merge(parts);
}

/** Flat packs, for example tiles or furniture. */
function packs(): THREE.BufferGeometry {
  const parts = base();
  for (let layer = 0; layer < 5; layer += 1) {
    const tone = layer % 2 === 0 ? 1 : 0.88;
    parts.push(box([1.08, 0.17, 1.14], [0, 0.28 + layer * 0.19, 0], tone));
  }
  for (const z of [-0.35, 0.35]) parts.push(box([1.1, 0.98, 0.04], [0, 0.67, z], 0.5));
  return merge(parts);
}

const SHAPES = [cartons, wrapped, rolls, sacks, crate, packs];
/** Calm natural colours of the shapes. */
const COLORS = ['#a8947a', '#94a3b5', '#bdbab2', '#9c866a', '#94805f', '#87919f'];
/** Shape of every kind of goods, in the order of their names in the texts of the interface. */
const KINDS = [5, 0, 1, 4, 0, 4, 3, 2, 5, 1, 0, 0];

export function goodsShapes(): THREE.BufferGeometry[] {
  return SHAPES.map((create) => create());
}

export function shapeOf(goods: number): number {
  return KINDS[goods % KINDS.length] ?? 0;
}

/** Goods of different receivers differ slightly. */
export function goodsColor(goods: number, lot: number): THREE.Color {
  return new THREE.Color(COLORS[shapeOf(goods)]).multiplyScalar(0.8 + ((lot * 7) % 5) * 0.1);
}
