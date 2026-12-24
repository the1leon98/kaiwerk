import * as THREE from 'three';
import type { Geometry, Layout } from '../model';
import { SITE, type Outline } from '../site';
import { addMesh } from './meshes';
import { ribbon, slab } from './outline';
import { box, finish, merge } from './shapes';
import { concreteTexture } from './textures';

/** Height of the sea below the quay. */
export const WATER_LEVEL = -4;
/** The concrete surface repeats after this distance, a multiple of its slabs. */
const TILE = 288;
/** Land outside of the terminal is a little lower, so the surfaces never flicker. */
const LAND = -0.3;

export interface GroundPaints {
  water: THREE.Material;
  ground: THREE.MeshStandardMaterial;
  /** Land around the terminal and the walls of the quay. */
  quay: THREE.Material;
  grass: THREE.Material;
  road: THREE.Material;
  marking: THREE.Material;
  rim: THREE.Material;
}

export function addGround(
  scene: THREE.Scene,
  geometry: Geometry,
  layout: Layout,
  paints: GroundPaints,
): void {
  const sea = addMesh(scene, new THREE.PlaneGeometry(12000, 12000), paints.water, false);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = WATER_LEVEL;

  for (const { outline, holes } of SITE.land) {
    addMesh(scene, slab(outline, -10, LAND, holes), paints.quay, false);
  }
  const map = concreteTexture(TILE, TILE);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1 / TILE, 1 / TILE);
  paints.ground.map = map;
  addMesh(scene, slab(SITE.terminal, -9, 0), paints.ground, false);
  const outline = new THREE.BufferGeometry().setFromPoints(
    SITE.terminal.map(([x, z]) => new THREE.Vector3(x, 0.1, z)),
  );
  scene.add(new THREE.LineLoop(outline, paints.rim));

  for (const area of SITE.green) addMesh(scene, slab(area, -5, -0.12), paints.grass, false);
  const roads = [
    ...SITE.roads.map((line) => ribbon(line, 6.5, 0.02)),
    ...ways(geometry).map(([line, width]) => ribbon(line, width, 0.03)),
  ];
  addMesh(scene, merge(roads), paints.road, false);
  addMesh(scene, merge(markings(geometry, layout)), paints.marking, false);
}

/** Middle lines and widths of all roads that the simulated trucks use. */
function ways(geometry: Geometry): [Outline, number][] {
  const { road, lane, lanesIn, lanesOut, publicRoad, publicWay, publicEnd } = geometry;
  const { pregateLoop, pregate, forecourt, aroundRail, behindRail, betweenHalls } = geometry;
  const { behindHall, warehouse, railLane, scanner, scannerLane, blockCenters } = geometry;
  const [down, up] = pregateLoop;
  const edge = Math.max(...blockCenters) + 22;
  const publicLane = (index: 0 | 1, until: number): Outline => [
    [until, publicRoad[index]],
    [publicWay[index][0], publicRoad[index]],
    [publicWay[index][1], publicEnd],
  ];
  const south = Math.max(...aroundRail);
  const single = lane * 2 + 0.6;
  return [
    [
      [
        [Math.min(...lanesIn) - 4, road],
        [edge, road],
      ],
      16,
    ],
    ...aroundRail.map((x): [Outline, number] => [
      [
        [x, road],
        [x, behindRail],
      ],
      15,
    ]),
    [
      [
        [south + lane, behindRail],
        [betweenHalls, behindRail],
      ],
      15,
    ],
    [
      [
        [betweenHalls, behindRail],
        [betweenHalls, behindHall],
      ],
      15,
    ],
    [
      [
        [betweenHalls + lane, behindHall],
        [warehouse[0] - 24, behindHall],
      ],
      15,
    ],
    [
      [
        [-125, railLane],
        [545, railLane],
      ],
      7,
    ],
    [
      [
        [-140, road + 10],
        [scanner[0] + 14, scannerLane],
        [scanner[1] - 100, scannerLane],
      ],
      8,
    ],
    [publicLane(0, down), single],
    [publicLane(1, Math.max(...lanesOut)), single],
    [
      [
        [down, publicRoad[0]],
        [down, pregate],
        [up, pregate],
        [up, forecourt],
        [Math.max(...lanesIn), forecourt],
      ],
      single,
    ],
    ...lanesIn.map((x): [Outline, number] => [
      [
        [x, forecourt],
        [x, road],
      ],
      8,
    ]),
    ...lanesOut.map((x): [Outline, number] => [
      [
        [x, publicRoad[1]],
        [x, road],
      ],
      8,
    ]),
  ];
}

function markings(geometry: Geometry, layout: Layout): THREE.BufferGeometry[] {
  const { yardStart, yardEnd, blockCenters, waterside, landside, road, lane } = geometry;
  const { scanner, scannerLane, warehouseDoors, warehouseDock, quayRails, quayHalf } = geometry;
  const { transferLanes, craneGauge, craneTrack, driveLanes, parkingZ, quayLane } = geometry;
  const { aroundRail, behindRail, betweenHalls, behindHall, inspectionDoors, resultZ } = geometry;
  const lines: THREE.BufferGeometry[] = [];
  /** A line along the quay from one place to another. */
  const along = (from: number, to: number, z: number, width = 0.3) =>
    lines.push(box([Math.abs(to - from), 0.04, width], [(from + to) / 2, 0.06, z]));
  const across = (x: number, from: number, to: number, width = 0.2) =>
    lines.push(box([width, 0.04, Math.abs(to - from)], [x, 0.06, (from + to) / 2]));
  const dashes = (from: number, to: number, z: number) => {
    for (let x = from; x < to; x += 9) along(x, Math.min(to, x + 4), z, 0.25);
  };
  const dashesAcross = (x: number, from: number, to: number) => {
    for (let z = from; z < to; z += 9) across(x, z, Math.min(to, z + 4), 0.25);
  };
  const arrow = (x: number, z: number, heading: number) => {
    const parts = [new THREE.BoxGeometry(0.3, 0.04, 5).translate(0, 0, -2.5)];
    for (const side of [-1, 1]) {
      const tip = new THREE.BoxGeometry(0.3, 0.04, 2.4).translate(0, 0, -1.1);
      parts.push(tip.rotateY(side * 0.6));
    }
    for (const part of parts) lines.push(finish(part.rotateY(heading).translate(x, 0.06, z), 1));
  };

  // Rails of the quay cranes and driving lanes behind them.
  for (const z of quayRails) {
    lines.push(box([quayHalf * 2 - 24, 0.08, 0.35], [0, 0.04, z], 0.45));
  }
  const ends = quayHalf - 24;
  for (const z of [quayLane - 3, quayLane + 3, driveLanes[0] - 2.8, driveLanes[1] + 2.8]) {
    along(-ends, ends, z);
  }
  dashes(-ends, ends, (driveLanes[0] + driveLanes[1]) / 2);
  // Waiting places of the transport vehicles.
  for (const x of geometry.parking) {
    for (const side of [-1, 1]) across(x + side * 2.2, parkingZ - 8, parkingZ + 8, 0.15);
  }

  // Road behind the yard with arrows for the direction.
  const south = Math.max(...blockCenters) + 18;
  for (const z of [road - 2 * lane, road + 2 * lane]) along(-405, south, z);
  dashes(-405, south, road);
  for (let x = -330; x < south; x += 126) {
    arrow(x, road + lane, Math.PI / 2);
    arrow(x, road - lane, -Math.PI / 2);
  }
  // Lanes of the gates.
  const { lanesIn, lanesOut, gates, forecourt, publicRoad } = geometry;
  for (const [index, lanes] of [lanesIn, lanesOut].entries()) {
    const start = index === 0 ? forecourt + 16 : (publicRoad[1] ?? 0) + 16;
    for (const x of lanes) {
      for (const side of [-1, 1]) {
        across(x + side * 2.6, start, (gates[index] ?? 0) - 16);
        across(x + side * 2.6, (gates[index] ?? 0) + 19, road - 14);
      }
      arrow(x, start + (index === 0 ? 14 : 12), index === 0 ? 0 : Math.PI);
    }
  }
  // Roads to the warehouse.
  for (const x of aroundRail) dashesAcross(x, road + 12, behindRail - 9);
  dashes(betweenHalls + 9, Math.max(...aroundRail) - 9, behindRail);
  dashesAcross(betweenHalls, behindRail + 9, behindHall - 9);
  dashes(Math.min(...warehouseDoors) - 30, betweenHalls - 9, behindHall);
  arrow(aroundRail[0] - lane, 560, 0);
  arrow(aroundRail[0] + lane, 540, Math.PI);
  arrow(betweenHalls - lane, 690, 0);
  arrow(betweenHalls + lane, 670, Math.PI);

  blockCenters.forEach((x, index) => {
    const width = (layout.blocks[index]?.rows ?? 0) * geometry.row;
    for (const side of [-1, 1]) {
      lines.push(
        box(
          [0.35, 0.1, craneTrack[1] - craneTrack[0]],
          [x + (side * craneGauge) / 2, 0.05, (craneTrack[0] + craneTrack[1]) / 2],
          0.45,
        ),
      );
      across(x + side * (width / 2 + 0.5), yardStart - 0.5, yardEnd + 0.5, 0.15);
    }
    const lanes = [...transferLanes].sort((a, b) => a - b);
    const first = (lanes[0] ?? 0) - 2;
    for (let i = 0; i <= lanes.length; i += 1) {
      for (const [from, to] of [
        [waterside - 9, waterside + 8],
        [landside - 8, landside + 22],
      ] as const) {
        across(x + first + i * 4, from, to, 0.18);
      }
    }
  });

  // Stopping place in front of the scanner, and the bays and doors behind it.
  lines.push(box([0.6, 0.04, 6], [scanner[0] + 8, 0.06, scannerLane]));
  for (const x of inspectionDoors) {
    for (const side of [-1, 1]) across(x + side * 2.6, resultZ - 9, resultZ + 7.5, 0.15);
  }
  // Places in front of the warehouse doors.
  for (const x of warehouseDoors) {
    for (const side of [-1, 1]) across(x + side * 2.4, warehouseDock - 7, warehouseDock + 9);
  }
  // Parking places of the tractors.
  for (const [x, z] of geometry.depot) {
    for (const side of [-2.5, 2.5]) across(x + side, z - 9, z + 9, 0.15);
  }
  // Gap for turning around.
  const turn = geometry.turningBay;
  for (const side of [-1, 1]) across(turn + side * 2.2, landside - 7, landside + 10, 0.3);
  along(turn - 2.2, turn + 2.2, landside - 7, 0.3);
  return lines;
}
