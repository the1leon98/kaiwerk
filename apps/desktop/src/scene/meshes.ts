import * as THREE from 'three';
import type { Model } from './shapes';

/** Materials for the parts that all models have in common. */
export interface Paints {
  steel: THREE.Material;
  dark: THREE.Material;
  lamps: THREE.Material;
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
}
