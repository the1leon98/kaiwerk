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
  /** Walls of buildings, calmer than the machines. */
  building: string;
  glass: string;
  cable: string;
  ship: string;
  hull: string;
  vehicle: string;
  tractor: string;
  forklift: string;
  label: string;
  containers: string[];
  /** Goods in the warehouse. */
  goods: string[];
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
    rim: '#2f3d5c',
    marking: '#aab4c6',
    steel: '#b9c3d2',
    building: '#66738c',
    glass: '#141b28',
    cable: '#aab4c6',
    ship: '#a4aebd',
    hull: '#46556f',
    vehicle: '#c3ccd9',
    tractor: '#8d9bb3',
    forklift: '#dfe6f1',
    label: '#d5deee',
    containers: ['#8f9cb0', '#5f6d83', '#b3bdcc', '#414c5e', '#77859b', '#2b3442', '#9ba7b9'],
    goods: ['#a9b5c8', '#7d8aa0', '#c6cfdc', '#64718a', '#919eb3'],
    reefer: '#e6ebf2',
    jobs: {
      import: '#3d8bf0',
      export: '#9468e0',
      truck: '#35c08c',
      rehandle: '#e04f60',
      customs: '#e58a3c',
      rail: '#3fb6d6',
      warehouse: '#d267b4',
    },
    free: '#4a74d8',
    problem: '#e8495a',
    selected: '#f2cd2e',
    sky: 0.55,
    sun: 2.3,
    surroundings: 0.32,
    glow: 1.35,
    halo: 0.2,
  },
  light: {
    background: '#e4e6e9',
    water: '#b4b9c1',
    ground: '#d6d8dc',
    quay: '#a9adb5',
    rim: '#8d929b',
    marking: '#ffffff',
    steel: '#5b606a',
    building: '#a4a9b2',
    glass: '#2a2e36',
    cable: '#33363c',
    ship: '#c9ccd2',
    hull: '#59606c',
    vehicle: '#6b7079',
    tractor: '#82878f',
    forklift: '#4c5058',
    label: '#17181a',
    containers: ['#ffffff', '#e4e6e9', '#c3c6cb', '#8f939a', '#d3d6db', '#6c7079', '#f0f1f2'],
    goods: ['#f4f5f6', '#d3d6db', '#b9bdc4', '#e6e8eb', '#c6cad0'],
    reefer: '#ffffff',
    jobs: {
      import: '#1767d8',
      export: '#7a2fd0',
      truck: '#00875a',
      rehandle: '#c8202f',
      customs: '#c45500',
      rail: '#007f9e',
      warehouse: '#b81d8c',
    },
    free: '#5595f2',
    problem: '#dc2435',
    selected: '#f2b600',
    sky: 1.1,
    sun: 2.4,
    surroundings: 0.5,
    glow: 1,
    halo: 0,
  },
};

/** Colour of something that glows. */
export function glowing(color: string, palette: Palette, factor = 1): THREE.Color {
  return new THREE.Color(color).multiplyScalar(Math.max(1, palette.glow * factor));
}
