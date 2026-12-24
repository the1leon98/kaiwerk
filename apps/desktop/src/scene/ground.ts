import * as THREE from 'three';
import type { Geometry, Layout } from '../model';
import { addMesh } from './meshes';
import { box, finish, merge } from './shapes';
import { concreteTexture } from './textures';
import { BEHIND, MARGIN } from './yard';

/** Height of the sea below the quay. */
export const WATER_LEVEL = -4;
/** The concrete surface repeats after this distance, a multiple of its slabs. */
const TILE = 288;
/** Trucks and trains drive up to this distance. */
const FAR = 1320;

export interface GroundPaints {
  water: THREE.Material;
  ground: THREE.MeshStandardMaterial;
  quay: THREE.Material;
  marking: THREE.Material;
  rim: THREE.Material;
}

/** Half width and depth of the terminal. */
export function groundSize({ quayHalf, tracks, road }: Geometry): [number, number] {
  return [quayHalf + MARGIN, (tracks.at(-1) ?? road) + BEHIND];
}

export function addGround(
  scene: THREE.Scene,
  geometry: Geometry,
  layout: Layout,
  paints: GroundPaints,
): void {
  const { road, tracks } = geometry;
  const [half, depth] = groundSize(geometry);

  const sea = addMesh(scene, new THREE.PlaneGeometry(9000, 9000), paints.water, false);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = WATER_LEVEL;

  // The upper side has its own surface, so it is a separate plane.
  addMesh(
    scene,
    new THREE.BoxGeometry(half * 2, 10, depth).translate(0, -5.05, depth / 2),
    paints.quay,
  );
  const map = concreteTexture(TILE, TILE);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set((half * 2) / TILE, depth / TILE);
  paints.ground.map = map;
  const floor = addMesh(scene, new THREE.PlaneGeometry(half * 2, depth), paints.ground, false);
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = depth / 2;
  const outline = new THREE.BufferGeometry().setFromPoints(
    [
      [-half, 0],
      [half, 0],
      [half, depth],
      [-half, depth],
    ].map(([x = 0, z = 0]) => new THREE.Vector3(x, 0.1, z)),
  );
  scene.add(new THREE.LineLoop(outline, paints.rim));

  // The road leaves the port on one side, the railway on the other.
  const outside = FAR - half;
  const middleTrack = tracks[Math.floor(tracks.length / 2)] ?? road;
  for (const [side, z, width] of [
    [-1, road, 18],
    [1, middleTrack, 20],
  ] as const) {
    const shape = new THREE.BoxGeometry(outside, 1, width);
    addMesh(scene, shape.translate(side * (half + outside / 2), -0.52, z), paints.quay, false);
  }
  addMesh(scene, merge(markings(geometry, layout, half)), paints.marking, false);
}

function markings(geometry: Geometry, layout: Layout, half: number): THREE.BufferGeometry[] {
  const { yardStart, yardEnd, blockCenters, waterside, landside, road, gate } = geometry;
  const { scanner, scannerLane, warehouse, warehouseDoors, warehouseDock } = geometry;
  const lines: THREE.BufferGeometry[] = [];
  /** A line along the quay from one place to another. */
  const along = (from: number, to: number, z: number, width = 0.3) =>
    lines.push(box([Math.abs(to - from), 0.04, width], [(from + to) / 2, 0.03, z]));
  const across = (x: number, from: number, to: number, width = 0.2) =>
    lines.push(box([width, 0.04, Math.abs(to - from)], [x, 0.03, (from + to) / 2]));
  const dashes = (from: number, to: number, z: number) => {
    for (let x = from; x < to; x += 9) along(x, x + 4, z, 0.25);
  };

  // Rails of the quay cranes and driving lanes behind them.
  for (const z of [5, 29]) lines.push(box([half * 2, 0.08, 0.35], [0, 0.04, z], 0.45));
  for (const z of [31.4, 36.6, 49.4]) along(-half + 14, half - 14, z);
  dashes(-half + 14, half - 14, 44);
  // Waiting places of the transport vehicles.
  for (const x of geometry.parking) {
    for (const side of [-1, 1]) across(x + side * 2.2, waterside - 7, waterside + 7.5, 0.15);
  }

  // Main road with arrows for the direction.
  const roadEnd = warehouse[1] + 20;
  for (const z of [road - 7, road + 7]) along(gate + 70, roadEnd, z);
  for (const z of [road - 7, road + 7]) along(-FAR, gate - 130, z);
  dashes(-FAR, gate - 130, road);
  dashes(gate + 70, roadEnd, road);
  for (let x = gate + 110; x < roadEnd; x += 120) {
    for (const direction of [1, -1]) {
      const z = road + direction * 3.5;
      along(x, x + 5, z, 0.3);
      for (const side of [-1, 1]) {
        const tip = new THREE.BoxGeometry(2.4, 0.04, 0.3).translate(-direction * 1.1, 0, 0);
        tip.rotateY(side * direction * 0.6);
        lines.push(finish(tip.translate(direction > 0 ? x + 5 : x, 0.03, z), 1));
      }
    }
  }

  blockCenters.forEach((x, index) => {
    const blockWidth = (layout.blocks[index]?.rows ?? 0) * geometry.row;
    for (const side of [-1, 1]) {
      across(x + side * (blockWidth / 2 + 2.4), waterside - 13, landside + 13, 0.3);
      across(x + side * (blockWidth / 2 + 0.5), yardStart - 0.5, yardEnd + 0.5, 0.15);
    }
    for (const end of [waterside, landside]) {
      for (const lane of [-10.5, -3.5, 3.5, 10.5]) across(x + lane, end - 8, end + 8);
    }
  });

  // Way to customs and stopping place in front of the scanner.
  for (const x of [293.5, 302.5]) across(x, scannerLane + 14, road - 9);
  for (const z of [scannerLane - 3.4, scannerLane + 3.4]) along(scanner[1] + 2, 474, z);
  lines.push(box([0.6, 0.04, 6], [scanner[0] - 9, 0.03, scannerLane]));
  // Places in front of the warehouse doors.
  for (const x of warehouseDoors) {
    for (const side of [-1, 1]) across(x + side * 2.4, warehouseDock - 7, warehouseDock + 9);
  }
  // Parking places of the tractors.
  for (const [x, z] of geometry.depot) {
    for (const side of [-2.5, 2.5]) across(x + side, z - 8, z + 10);
  }
  // Bays for turning around.
  for (const x of geometry.turningBays) {
    for (const side of [-1, 1]) across(x + side * 2.2, landside - 7, landside + 10, 0.3);
    along(x - 2.2, x + 2.2, landside - 7, 0.3);
  }
  return lines;
}
