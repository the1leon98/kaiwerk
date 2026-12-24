import * as THREE from 'three';
import type { JobGroup } from '../model';
import type { Theme } from '../preferences';

export interface Palette {
  background: string;
  water: string;
  ground: string;
  pool: string;
  rim: string;
  marking: string;
  steel: string;
  edge: string;
  hull: string;
  vehicle: string;
  label: string;
  containers: string[];
  containerLight: number;
  jobs: Record<JobGroup, string>;
  free: string;
  problem: string;
  selected: string;
  sky: number;
  sun: number;
  /** Brightness of glowing colours. Values above 1 bloom in the dark appearance. */
  glow: number;
}

export const PALETTES: Record<Theme, Palette> = {
  dark: {
    background: '#020306',
    water: '#03050b',
    ground: '#090d16',
    pool: '#24458f',
    rim: '#3560c0',
    marking: '#27406f',
    steel: '#26314a',
    edge: '#3c5c9c',
    hull: '#121a2a',
    vehicle: '#33415f',
    label: '#8fa6d6',
    containers: ['#34466d', '#415684', '#2a3857', '#53699c', '#212c46'],
    containerLight: 0.55,
    jobs: { import: '#2f8bff', export: '#a259ff', truck: '#12c987', rehandle: '#ff3b50' },
    free: '#2a55d8',
    problem: '#e02a40',
    selected: '#ffd27a',
    sky: 1.3,
    sun: 1.9,
    glow: 2.2,
  },
  light: {
    background: '#e4e6e9',
    water: '#b4b9c1',
    ground: '#dcdee1',
    pool: '#ffffff',
    rim: '#8d929b',
    marking: '#a9adb5',
    steel: '#4b4e55',
    edge: '#33363c',
    hull: '#6b7079',
    vehicle: '#6b7079',
    label: '#17181a',
    containers: ['#ffffff', '#f0f1f2', '#dfe1e4', '#c3c6cb', '#8f939a'],
    containerLight: 0,
    jobs: { import: '#1767d8', export: '#7a2fd0', truck: '#00875a', rehandle: '#c8202f' },
    free: '#5595f2',
    problem: '#dc2435',
    selected: '#f56a00',
    sky: 1.7,
    sun: 2.4,
    glow: 1,
  },
};

export function glowing(color: string, palette: Palette, factor = 1): THREE.Color {
  return new THREE.Color(color).multiplyScalar(Math.max(1, palette.glow * factor));
}
