import * as THREE from 'three';
import type { Carry, Geometry, Warehouse } from '../model';
import { sample, type Playback } from '../playback';
import { addModel, Cover, type Paints } from './meshes';
import { glowing, type Palette } from './palette';
import { box, type Vec } from './shapes';
import * as storehouse from './storehouse';

/** Distance of the forks from the middle of a forklift. */
const FORKS = 2;
/** Seconds in which the forks reach into a rack or a container. */
const REACH = 2.5;
const GLOW_LIMIT = 80;

interface Forklift {
  body: THREE.Group;
  forks: THREE.Mesh;
  mast: THREE.Mesh;
}

/** The warehouse: closed from outside, open with racks, goods and forklifts from inside. */
export class WarehouseView {
  readonly shell = new THREE.Group();
  readonly cover: Cover;
  private readonly inside = new THREE.Group();
  private readonly data: Warehouse;
  private readonly goods: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  /** Goods on forklifts and the selected goods glow. */
  private readonly moved: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly chosen: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly forklifts: Forklift[];
  /** First instance of every lot, and the lot of every instance. */
  private readonly first: number[] = [];
  private readonly owners: number[] = [];
  private readonly forkMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
  });
  private selected: number | null = null;
  open = false;

  constructor(
    scene: THREE.Scene,
    geometry: Geometry,
    private readonly playback: Playback,
    paints: Paints,
    walls: THREE.Material,
  ) {
    this.data = playback.demo.day.warehouse;
    this.cover = new Cover(this.shell, paints, walls);
    addModel(this.shell, storehouse.storehouseShell(geometry), this.cover.paints, this.cover.walls);
    addModel(this.inside, storehouse.storehouseInside(geometry, this.data.racks), paints, walls);
    scene.add(this.shell, this.inside);
    this.inside.visible = false;

    this.data.lots.forEach((lot, index) => {
      this.first.push(this.owners.length);
      for (let pallet = 0; pallet < lot.at.length; pallet += 1) this.owners.push(index);
    });
    const shape = storehouse.pallet();
    const create = (count: number) => {
      const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
      const mesh = new THREE.InstancedMesh(shape, material, count);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.inside.add(mesh);
      return mesh;
    };
    this.goods = create(this.owners.length);
    this.moved = create(GLOW_LIMIT);
    this.chosen = create(GLOW_LIMIT);

    const model = storehouse.forklift();
    const forks = storehouse.forks();
    const mast = box([0.8, 1, 0.1], [0, 0.5, 1.12], 0.9);
    this.forklifts = this.data.forklifts.map(() => {
      const lift = {
        body: new THREE.Group(),
        forks: new THREE.Mesh(forks, this.forkMaterial),
        mast: new THREE.Mesh(mast, this.forkMaterial),
      };
      addModel(lift.body, model, paints, this.forkMaterial);
      lift.body.add(lift.forks, lift.mast);
      this.inside.add(lift.body);
      return lift;
    });
  }

  /** The view goes inside. The roof opens on the way, see `cover`. */
  setOpen(open: boolean): void {
    this.open = open;
    this.update();
  }

  setSelected(lot: number | null): void {
    this.selected = lot;
    this.update();
  }

  setPalette(palette: Palette, dark: boolean): void {
    this.cover.copyColors();
    const tones = palette.goods.map((value) => new THREE.Color(value));
    this.owners.forEach((lot, instance) => {
      const kind = this.data.lots[lot]?.goods ?? 0;
      this.goods.setColorAt(instance, tones[(kind * 5 + lot) % tones.length] ?? new THREE.Color());
    });
    if (this.goods.instanceColor) this.goods.instanceColor.needsUpdate = true;
    this.forkMaterial.color.set(palette.forklift);
    for (const [mesh, color, light] of [
      [this.moved, palette.jobs.warehouse, 0.45],
      [this.chosen, palette.selected, 0.3],
    ] as const) {
      mesh.material.color.set(color);
      mesh.material.emissive.copy(glowing(color, palette, 0.6));
      mesh.material.emissiveIntensity = dark ? light : 0.3;
    }
  }

  /** Places goods and forklifts for the current time. Nothing to do while nobody looks inside. */
  update(): void {
    this.inside.visible = this.open || this.cover.opacity < 1;
    if (!this.inside.visible) return;
    const { time } = this.playback;
    this.data.forklifts.forEach((keys, index) => {
      const lift = this.forklifts[index];
      if (!lift) return;
      const pose = sample(keys, time);
      lift.body.position.set(pose.x, 0.1, pose.z);
      lift.body.rotation.y = pose.heading;
      const height = Math.max(0.05, pose.y - 0.1);
      lift.forks.position.y = height;
      lift.mast.scale.y = Math.max(2.4, height + 1.2);
    });

    const last = new Map<number, Carry>();
    for (const carry of this.data.carries) {
      if (carry.pick > time) continue;
      const instance = (this.first[carry.lot] ?? 0) + carry.pallet;
      const known = last.get(instance);
      if (!known || known.pick < carry.pick) last.set(instance, carry);
    }
    const matrix = new THREE.Matrix4();
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    let moved = 0;
    let chosen = 0;
    this.owners.forEach((lotIndex, instance) => {
      const lot = this.data.lots[lotIndex];
      const at = lot?.at[instance - (this.first[lotIndex] ?? 0)];
      if (!lot || !at) return;
      const carry = last.get(instance);
      const carried = carry !== undefined && time < carry.drop;
      const inRack = carry ? !carry.out && !carried : lot.container === null;
      const glows = lotIndex === this.selected;
      if (carried) {
        this.placeOnForks(matrix, carry, at, time);
        if (glows && chosen < GLOW_LIMIT) this.chosen.setMatrixAt(chosen++, matrix);
        else if (moved < GLOW_LIMIT) this.moved.setMatrixAt(moved++, matrix);
      } else if (inRack && glows && chosen < GLOW_LIMIT) {
        this.chosen.setMatrixAt(chosen++, matrix.makeTranslation(...at));
      }
      const rests = inRack && !glows;
      this.goods.setMatrixAt(instance, rests ? matrix.makeTranslation(...at) : hidden);
    });
    this.moved.count = moved;
    this.chosen.count = chosen;
    for (const mesh of [this.goods, this.moved, this.chosen]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
    }
  }

  private placeOnForks(matrix: THREE.Matrix4, carry: Carry, at: Vec, time: number): void {
    const pose = sample(this.data.forklifts[carry.forklift] ?? [], time);
    // Goods slide between the rack and the forks.
    const away = carry.out ? time - carry.pick : carry.drop - time;
    const share = THREE.MathUtils.clamp(away / REACH, 0, 1);
    const forks = new THREE.Vector3(
      pose.x + Math.sin(pose.heading) * FORKS,
      pose.y + 0.05,
      pose.z + Math.cos(pose.heading) * FORKS,
    );
    const point = new THREE.Vector3(...at).lerp(forks, share);
    matrix.makeRotationY(pose.heading).setPosition(point);
  }

  /** Middle and size of the goods of one receiver, or null if none are left. */
  bounds(lot: number): THREE.Box3 | null {
    const info = this.data.lots[lot];
    if (!info || info.at.length === 0) return null;
    const bounds = new THREE.Box3().setFromPoints(info.at.map((at) => new THREE.Vector3(...at)));
    bounds.min.x -= 0.6;
    bounds.min.z -= 0.6;
    bounds.max.x += 0.6;
    bounds.max.z += 0.6;
    bounds.max.y += 1.7;
    return bounds;
  }

  get targets(): THREE.Object3D[] {
    return this.open ? [this.goods, this.chosen] : [];
  }

  /** Lot that was hit by the pointer. */
  lotAt(hit: THREE.Intersection): number | null {
    if (hit.object === this.goods) return this.owners[hit.instanceId ?? -1] ?? null;
    return hit.object === this.chosen ? this.selected : null;
  }

  dispose(): void {
    this.forkMaterial.dispose();
    this.cover.dispose();
    for (const mesh of [this.goods, this.moved, this.chosen]) mesh.material.dispose();
  }
}
