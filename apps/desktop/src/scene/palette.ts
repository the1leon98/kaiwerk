import * as THREE from 'three';
import type { JobGroup } from '../model';
import type { Theme } from '../preferences';

export interface Palette {
  background: string;
  water: string;
  ground: string;
  /** Walls of the quay and the road outside. */
  quay: string;
  /** Edge of the terminal. */
  rim: string;
  marking: string;
  /** Paint of cranes and buildings. */
  steel: string;
  glass: string;
  cable: string;
  ship: string;
  hull: string;
  vehicle: string;
  label: string;
  containers: string[];
  /** Refrigerated containers are always white. */
  reefer: string;
  jobs: Record<JobGroup, string>;
  free: string;
  problem: string;
  selected: string;
  /** Strength of the light from the sky, the sun and the surroundings. */
  sky: number;
  sun: number;
  surroundings: number;
  /** Brightness of glowing colours. Values above 1 bloom in the dark appearance. */
  glow: number;
  /** Strength of the coloured light below moving containers. */
  halo: number;
}

export const PALETTES: Record<Theme, Palette> = {
  dark: {
    background: '#020306',
    water: '#070b13',
    ground: '#4a5261',
    quay: '#3a414e',
    rim: '#3560c0',
    marking: '#aab4c6',
    steel: '#b9c3d2',
    glass: '#1a2230',
    cable: '#aab4c6',
    ship: '#a4aebd',
    hull: '#46556f',
    vehicle: '#c3ccd9',
    label: '#d5deee',
    containers: ['#8f9cb0', '#5f6d83', '#b3bdcc', '#414c5e', '#77859b', '#2b3442', '#9ba7b9'],
    reefer: '#e6ebf2',
    jobs: { import: '#2492ff', export: '#a259ff', truck: '#12c987', rehandle: '#ff3b50' },
    free: '#3f74ff',
    problem: '#ff3346',
    selected: '#ffc34d',
    sky: 0.55,
    sun: 2.5,
    surroundings: 0.32,
    glow: 3.2,
    halo: 0.5,
  },
  light: {
    background: '#e4e6e9',
    water: '#b4b9c1',
    ground: '#d6d8dc',
    quay: '#a9adb5',
    rim: '#8d929b',
    marking: '#ffffff',
    steel: '#5b606a',
    glass: '#2a2e36',
    cable: '#33363c',
    ship: '#c9ccd2',
    hull: '#59606c',
    vehicle: '#6b7079',
    label: '#17181a',
    containers: ['#ffffff', '#e4e6e9', '#c3c6cb', '#8f939a', '#d3d6db', '#6c7079', '#f0f1f2'],
    reefer: '#ffffff',
    jobs: { import: '#1767d8', export: '#7a2fd0', truck: '#00875a', rehandle: '#c8202f' },
    free: '#5595f2',
    problem: '#dc2435',
    selected: '#f56a00',
    sky: 1.1,
    sun: 2.4,
    surroundings: 0.5,
    glow: 1,
    halo: 0,
  },
};

/**
 * Colour of something that glows. Green looks brighter to the eye than blue, so every colour is
 * adjusted to glow about equally strong.
 */
export function glowing(color: string, palette: Palette, factor = 1): THREE.Color {
  const result = new THREE.Color(color);
  const seen = 0.2126 * result.r + 0.7152 * result.g + 0.0722 * result.b;
  const balance = Math.sqrt(0.28 / Math.max(seen, 0.05));
  return result.multiplyScalar(Math.max(1, palette.glow * factor * balance));
}
