import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { JobGroup, Key } from '../model';
import { glowing, type Palette } from './palette';

/** Long parts are split, so the line can end close to the moving container. */
const STEP = 2.5;
const HALF_HEIGHT = 1.3;

interface Route {
  line: Line2;
  /** Time at which the container passes the start of every segment, counted from the target. */
  times: number[];
}

/** Glowing lines from every moving container along the rest of its way to the target. */
export class RouteLines {
  readonly group = new THREE.Group();
  private readonly routes = new Map<number, Route>();
  private readonly materials: Record<JobGroup, LineMaterial>;

  constructor() {
    const material = () =>
      new LineMaterial({
        linewidth: 2.6,
        dashed: true,
        dashSize: 5,
        gapSize: 2.2,
        transparent: true,
        depthTest: false,
      });
    this.materials = {
      import: material(),
      export: material(),
      truck: material(),
      rehandle: material(),
    };
  }

  setPalette(palette: Palette): void {
    for (const [group, material] of Object.entries(this.materials)) {
      material.color.copy(glowing(palette.jobs[group as JobGroup], palette, 0.8));
    }
  }

  setSize(width: number, height: number): void {
    for (const material of Object.values(this.materials)) material.resolution.set(width, height);
  }

  add(move: number, group: JobGroup, keys: Key[]): void {
    if (this.routes.has(move)) return;
    // The line starts at the target. Hiding its last segments removes the part already done.
    const points: number[] = [];
    const times: number[] = [];
    for (let i = keys.length - 1; i > 0; i -= 1) {
      const [a, b] = [keys[i], keys[i - 1]];
      if (!a || !b) continue;
      const length = Math.hypot(a[1] - b[1], a[2] - b[2], a[3] - b[3]);
      const steps = Math.ceil(length / STEP);
      for (let step = 0; step < steps; step += 1) {
        const share = step / steps;
        const mix = (axis: 0 | 1 | 2 | 3) => a[axis] + (b[axis] - a[axis]) * share;
        points.push(mix(1), mix(2) + HALF_HEIGHT, mix(3));
        times.push(mix(0));
      }
    }
    const first = keys[0];
    if (first) points.push(first[1], first[2] + HALF_HEIGHT, first[3]);
    const line = new Line2(new LineGeometry().setPositions(points), this.materials[group]);
    line.computeLineDistances();
    line.frustumCulled = false;
    line.renderOrder = 3;
    this.routes.set(move, { line, times });
    this.group.add(line);
  }

  /** Shows the rest of the way and removes finished routes. */
  update(active: number[], time: number, animation: number): void {
    const current = new Set(active);
    for (const [move, { line, times }] of this.routes) {
      if (!current.has(move)) {
        this.group.remove(line);
        line.geometry.dispose();
        this.routes.delete(move);
        continue;
      }
      let ahead = 0;
      while (ahead < times.length && (times[ahead] ?? 0) > time) ahead += 1;
      line.geometry.instanceCount = Math.max(0, ahead - 1);
    }
    for (const material of Object.values(this.materials)) material.dashOffset = animation * 9;
  }

  dispose(): void {
    this.update([], 0, 0);
    for (const material of Object.values(this.materials)) material.dispose();
  }
}
