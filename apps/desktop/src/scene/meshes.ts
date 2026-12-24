import * as THREE from 'three';
import type { Model } from './shapes';

/** Materials for the parts that all models have in common. */
export interface Paints {
  steel: THREE.Material;
  dark: THREE.Material;
  lamps: THREE.Material;
  color: THREE.Material;
}

export function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  shadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Adds all parts of a model. Its painted parts can have their own material. */
export function addModel(
  parent: THREE.Object3D,
  model: Model,
  paints: Paints,
  paint: THREE.Material = paints.steel,
): void {
  addMesh(parent, model.paint, paint);
  addMesh(parent, model.dark, paints.dark);
  addMesh(parent, model.lamps, paints.lamps, false);
  if (model.color) addMesh(parent, model.color, paints.color);
}

/** Roof and walls that can fade away, so that the inside can be seen. */
export class Cover {
  readonly paints: Paints;
  readonly walls: THREE.Material;
  opacity = 1;
  private readonly pairs: [copy: THREE.Material, source: THREE.Material][];

  constructor(
    private readonly group: THREE.Object3D,
    sources: Paints,
    walls: THREE.Material,
  ) {
    const [steel, dark, lamps, color] = [
      sources.steel.clone(),
      sources.dark.clone(),
      sources.lamps.clone(),
      sources.color.clone(),
    ];
    this.paints = { steel, dark, lamps, color };
    this.walls = walls.clone();
    this.pairs = [
      [steel, sources.steel],
      [dark, sources.dark],
      [lamps, sources.lamps],
      [color, sources.color],
      [this.walls, walls],
    ];
  }

  /** The own materials follow the colours of the shared ones. */
  copyColors(): void {
    for (const [copy, source] of this.pairs) {
      (copy as THREE.MeshBasicMaterial).color.copy((source as THREE.MeshBasicMaterial).color);
    }
  }

  set(opacity: number): void {
    if (opacity === this.opacity) return;
    this.opacity = opacity;
    this.group.visible = opacity > 0;
    for (const [material] of this.pairs) {
      material.transparent = opacity < 1;
      material.opacity = opacity;
    }
    // Let the sun in as soon as the roof opens.
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh) object.castShadow = opacity > 0.6;
    });
  }

  dispose(): void {
    for (const [material] of this.pairs) material.dispose();
  }
}
