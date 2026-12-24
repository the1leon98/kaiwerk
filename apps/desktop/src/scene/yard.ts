import type { Geometry } from '../model';
import { SITE, type Outline, type SiteBuilding } from '../site';
import { car, park } from './cars';
import { centerOf, prism } from './outline';
import { box, Builder, cylinder, flatRoof, place, type Model } from './shapes';

/** Half the length of the straight quay without its ends. */
const QUAY_END = 8;
const LARGE = 3000;

/** Quay edge, light masts and all buildings that are only seen from outside. */
export function yardEquipment(geometry: Geometry): Model {
  const { blockCenters, craneTrack, quayHalf, tracks } = geometry;
  const to = new Builder();
  const { paint, dark, lamps } = to;

  // Quay edge with bollards and fenders.
  paint.push(box([quayHalf * 2, 0.5, 1.2], [0, 0.12, 0.6], 1.15));
  for (let x = QUAY_END - quayHalf; x < quayHalf; x += 14) {
    paint.push(
      cylinder('y', 0.42, 0.8, [x, 0.75, 0.8], 0.7),
      box([1.2, 0.3, 0.6], [x, 1.15, 0.8], 0.7),
    );
    dark.push(box([2, 4, 1.1], [x + 7, -2.4, -0.55], 0.55));
  }

  // Light masts at both ends of the blocks, behind the railway and at the gates.
  const centers = [...blockCenters].sort((a, b) => a - b);
  const masts: [number, number][] = [
    [-400, 425],
    [-446, 310],
    [-505, 420],
    [-545, 470],
    [-575, 330],
    [-660, 70],
    [-540, 250],
  ];
  centers.slice(1).forEach((right, index) => {
    const left = centers[index] ?? right;
    if (index % 3 === 1) masts.push([(left + right) / 2, craneTrack[0] - 4]);
    if (index % 3 === 0) masts.push([(left + right) / 2, craneTrack[1] + 4]);
  });
  const behind = (tracks.at(-1) ?? 0) + 12;
  for (let x = -120; x <= 560; x += 136) masts.push([x, behind]);
  for (const [x, z] of masts) {
    paint.push(box([1.6, 1, 1.6], [x, 0.5, z], 0.8), cylinder('y', 0.28, 34, [x, 17, z], 0.95));
    paint.push(box([4.4, 0.3, 1.8], [x, 34, z], 0.8));
    for (const offset of [-1.6, -0.55, 0.55, 1.6]) {
      lamps.push(box([0.8, 0.35, 1.5], [x + offset, 33.7, z]));
    }
  }

  for (const building of SITE.buildings) addBuilding(to, building);

  // Cars of the staff beside the offices.
  const colors = ['#59626f', '#8d949f', '#4a5a72', '#7a4c49', '#2f343c', '#c3cad4'];
  for (let row = 0; row < 3; row += 1) {
    for (let i = 0; i < 12; i += 1) {
      if ((i * 7 + row * 5) % 6 === 0) continue;
      const at = [-444 - i * 2.8, 0, 694 + row * 17] as const;
      park(to, car(colors[(i * 5 + row) % 6] ?? '#59626f'), [...at], row % 2 === 0 ? 0 : Math.PI);
    }
  }
  return to.build();
}

function areaOf(outline: Outline): number {
  let sum = 0;
  outline.forEach(([x, z], index) => {
    const [nx, nz] = outline[(index + 1) % outline.length] ?? [x, z];
    sum += x * nz - nx * z;
  });
  return Math.abs(sum) / 2;
}

function isInside(outline: Outline, x: number, z: number): boolean {
  let inside = false;
  outline.forEach(([ax, az], index) => {
    const [bx, bz] = outline[(index + 1) % outline.length] ?? [ax, az];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  });
  return inside;
}

interface Wall {
  middle: [number, number];
  length: number;
  /** Turns a part along x into the direction of the wall. */
  heading: number;
}

function wallsOf(outline: Outline): Wall[] {
  return outline.map(([ax, az], index) => {
    const [bx, bz] = outline[(index + 1) % outline.length] ?? [ax, az];
    return {
      middle: [(ax + bx) / 2, (az + bz) / 2],
      length: Math.hypot(bx - ax, bz - az),
      heading: Math.atan2(az - bz, bx - ax),
    };
  });
}

function addBuilding(to: Builder, { name, outline, height }: SiteBuilding): void {
  const area = areaOf(outline);
  const large = area > LARGE;
  const top = height ?? (large ? 11 : 6);
  if (name === 'wash' || name === 'spreaders' || name === 'railGate') {
    addShelter(to, outline, top);
    return;
  }
  const { paint, dark, lamps } = to;
  // The neighbours of the terminal stay in the background.
  const shade = name ? 0.85 : 0.6;
  paint.push(prism(outline, -0.4, top, shade * 1.3), prism(outline, top, top + 0.25, shade));
  const walls = wallsOf(outline);
  for (const { middle, length, heading } of walls) {
    // Low wall around the roof.
    const edge = box([length, 0.7, 0.4], [0, top + 0.4, 0], shade * 1.4);
    paint.push(...place([edge], [middle[0], 0, middle[1]], heading));
    if (length < 7) continue;
    const at = (parts: ReturnType<typeof box>[]) =>
      place(parts, [middle[0], 0, middle[1]], heading);
    if (large || name === 'service') {
      // Doors for trucks, and a band of windows above them.
      const count = Math.floor((length - 6) / (name === 'service' ? 9 : 12));
      const doors = [];
      for (let i = 0; i < count; i += 1) {
        const x = (i - (count - 1) / 2) * (name === 'service' ? 9 : 12);
        doors.push(box([4, 4.4, 0.24], [x, 2.2, 0], 1));
      }
      dark.push(...at(doors), ...at([box([length - 4, 0.8, 0.2], [0, top - 1.8, 0], 0.9)]));
      continue;
    }
    const floors = Math.max(1, Math.floor(top / 3.5));
    const count = Math.floor((length - 1.5) / 3);
    for (let floor = 0; floor < floors; floor += 1) {
      const [lit, off] = [[], []] as [ReturnType<typeof box>[], ReturnType<typeof box>[]];
      for (let i = 0; i < count; i += 1) {
        const window = box([2.1, 1.5, 0.2], [(i - (count - 1) / 2) * 3, 2 + floor * 3.5, 0], 0.9);
        ((i * 5 + floor * 7 + Math.round(length)) % 7 < 2 ? lit : off).push(window);
      }
      lamps.push(...at(lit));
      dark.push(...at(off));
    }
  }
  const [x, z] = centerOf(outline);
  if (large) {
    // Rows of roof lights.
    const xs = outline.map(([value]) => value);
    const zs = outline.map(([, value]) => value);
    for (let i = Math.min(...xs) + 12; i < Math.max(...xs) - 8; i += 16) {
      for (let j = Math.min(...zs) + 14; j < Math.max(...zs) - 10; j += 24) {
        const corners = [-8, 8].every((dz) =>
          [-3, 3].every((dx) => isInside(outline, i + dx, j + dz)),
        );
        if (!corners) continue;
        paint.push(box([4.6, 0.7, 15], [i, top + 0.5, j], shade * 0.95));
        paint.push(box([3.9, 0.1, 14.2], [i, top + 0.9, j], shade * 0.7));
      }
    }
  } else if (area > 250 && isInside(outline, x, z)) {
    paint.push(...flatRoof([x, top - 0.3, z], [9, 6], 2));
  }
}

/** Roof on columns, open at the sides. */
function addShelter({ paint, lamps }: Builder, outline: Outline, height: number): void {
  paint.push(prism(outline, height - 0.7, height, 1.1));
  const [cx, cz] = centerOf(outline);
  for (const [x, z] of outline) {
    const [px, pz] = [x + (cx - x) * 0.08, z + (cz - z) * 0.08];
    paint.push(box([0.6, height - 0.6, 0.6], [px, (height - 0.6) / 2, pz], 1));
  }
  lamps.push(box([6, 0.1, 0.4], [cx, height - 0.8, cz]));
}
