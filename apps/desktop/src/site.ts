import data from './data/altenwerder.json';

export type Outline = [x: number, z: number][];

export type BuildingName =
  | 'wash'
  | 'battery'
  | 'service'
  | 'spreaders'
  | 'operations'
  | 'pregate'
  | 'office'
  | 'railGate'
  | 'hall';

export interface SiteBuilding {
  name?: BuildingName;
  outline: Outline;
  /** Metres, if it is known. */
  height?: number;
}

/** Surroundings of the terminal, taken from a map. See data/README.md. */
export interface Site {
  land: { outline: Outline; holes: Outline[] }[];
  terminal: Outline;
  green: Outline[];
  buildings: SiteBuilding[];
  roads: Outline[];
  rails: Outline[];
  yardRails: Outline[];
  tracks: Outline[];
}

export const SITE = data as unknown as Site;

/** Way of a track from its straight part to the north, with the length until every point. */
interface Way {
  points: Outline;
  lengths: number[];
}

const WAYS: Way[] = SITE.tracks.map((points) => {
  const lengths = [0];
  points.slice(1).forEach(([x, z], index) => {
    const [px, pz] = points[index] ?? [x, z];
    lengths.push((lengths[index] ?? 0) + Math.hypot(x - px, z - pz));
  });
  return { points, lengths };
});

function wayOf(z: number): Way | undefined {
  return WAYS.find(({ points }) => Math.abs((points[0]?.[1] ?? 0) - z) < 0.3);
}

function pointOn(way: Way, x: number): [number, number] {
  const [startX, startZ] = way.points[0] ?? [0, 0];
  if (x >= startX) return [x, startZ];
  const length = startX - x;
  let index = way.lengths.findIndex((until) => until >= length);
  // Behind the last point it goes straight on.
  if (index < 0) index = way.points.length - 1;
  const a = way.points[index - 1] ?? [startX, startZ];
  const b = way.points[index] ?? [startX, startZ];
  const [from, until] = [way.lengths[index - 1] ?? 0, way.lengths[index] ?? 1];
  const share = (length - from) / (until - from);
  return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
}

/** Half the distance between the two bogies of a wagon. */
const BOGIE = 4.6;

/**
 * Place on a railway track. The simulation knows every track as a straight line along `x` with
 * the same length as the real one, which leaves to the north in a curve.
 */
export function trackPoint(z: number, x: number): { x: number; z: number; turn: number } {
  const way = wayOf(z);
  if (!way || x - BOGIE >= (way.points[0]?.[0] ?? 0)) return { x, z, turn: 0 };
  const [north, south] = [pointOn(way, x - BOGIE), pointOn(way, x + BOGIE)];
  return {
    x: (north[0] + south[0]) / 2,
    z: (north[1] + south[1]) / 2,
    turn: Math.atan2(north[1] - south[1], south[0] - north[0]),
  };
}
