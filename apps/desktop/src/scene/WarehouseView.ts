import * as THREE from 'three';
import type { Carry, Geometry, Warehouse } from '../model';
import { sample, Wheels, type Playback } from '../playback';
import { addMesh, addModel, Cover, type Paints } from './meshes';
import { glowing, type Palette } from './palette';
import {
  carriage,
  forklift,
  FRONT_AXLE,
  FRONT_WHEEL,
  mastStage,
  REAR_WHEEL,
  stageHeights,
  wheel,
  WHEELBASE,
} from './forklift';
import { goodsColor, goodsShapes, shapeOf } from './goods';
import { offices, officeShell } from './offices';
import type { Vec } from './shapes';
import { storehouseInside, storehouseShell } from './storehouse';

/** Distance from the front axle of a forklift to the middle of a pallet, see warehouse.rs. */
const FORKS = 1.38;
const GLOW_LIMIT = 80;

interface Forklift {
  body: THREE.Group;
  forks: THREE.Mesh;
  stages: [outer: THREE.Mesh, inner: THREE.Mesh];
  front: THREE.Group;
  /** The wheels at the back also turn to the side. */
  rear: THREE.Group[];
  wheels: Wheels;
}

type Pallets = THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

/** The warehouse: closed from outside, open with racks, goods and forklifts from inside. */
export class WarehouseView {
  readonly shell = new THREE.Group();
  readonly cover: Cover;
  private readonly inside = new THREE.Group();
  private data: Warehouse;
  /** One mesh for every shape of goods. */
  private goods: Pallets[] = [];
  /** Goods on forklifts and the selected goods glow. */
  private moved: Pallets[] = [];
  private chosen: Pallets[] = [];
  private forklifts: Forklift[] = [];
  /** Goods and forklifts, which depend on the day. */
  private readonly contents = new THREE.Group();
  private readonly shapes = goodsShapes();
  private readonly models = {
    truck: forklift(),
    forks: carriage(),
    outer: mastStage(false),
    inner: mastStage(true),
    big: wheel(FRONT_WHEEL),
    small: wheel(REAR_WHEEL),
  };
  /** First pallet of every lot, the lot of every pallet and its place in the mesh of its shape. */
  private first: number[] = [];
  private owners: number[] = [];
  private places: number[] = [];
  /** Pallets of every shape. */
  private members: number[][] = [];
  private selected: number | null = null;
  open = false;

  constructor(
    scene: THREE.Scene,
    geometry: Geometry,
    private readonly playback: Playback,
    private readonly paints: Paints,
    walls: THREE.Material,
  ) {
    this.data = playback.demo.day.warehouse;
    this.cover = new Cover(this.shell, paints, walls);
    for (const model of [storehouseShell(geometry), officeShell(geometry)]) {
      addModel(this.shell, model, this.cover.paints, this.cover.walls);
    }
    for (const model of [storehouseInside(geometry, this.data.racks), offices(geometry)]) {
      addModel(this.inside, model, paints, walls);
    }
    scene.add(this.shell, this.inside);
    this.inside.visible = false;
    this.inside.add(this.contents);
    this.fill();
  }

  /** Goods and forklifts of the current day. Colours have to be set afterwards. */
  fill(): void {
    this.empty();
    this.data = this.playback.demo.day.warehouse;
    this.first = [];
    this.owners = [];
    this.places = [];
    this.data.lots.forEach((lot, index) => {
      this.first.push(this.owners.length);
      for (let pallet = 0; pallet < lot.at.length; pallet += 1) this.owners.push(index);
    });
    const { shapes, paints, models } = this;
    this.members = shapes.map(() => []);
    this.owners.forEach((lot, pallet) => {
      const own = this.members[this.shape(lot)] ?? [];
      this.places[pallet] = own.length;
      own.push(pallet);
    });
    const create = (count: (shape: number) => number) =>
      shapes.map((shape, index) => {
        const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
        const mesh = new THREE.InstancedMesh(shape, material, count(index));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.contents.add(mesh);
        return mesh;
      });
    this.goods = create((shape) => this.members[shape]?.length ?? 0);
    this.moved = create(() => GLOW_LIMIT);
    this.chosen = create(() => GLOW_LIMIT);

    const { truck, forks, outer, inner, big, small } = models;
    this.forklifts = this.data.forklifts.map((keys) => {
      // The position of a forklift is its front axle.
      const vehicle = new THREE.Group();
      const body = new THREE.Group();
      body.position.z = -FRONT_AXLE;
      vehicle.add(body);
      addModel(body, truck, paints);
      const front = new THREE.Group();
      front.position.y = FRONT_WHEEL.radius;
      vehicle.add(front);
      const rear: THREE.Group[] = [];
      for (const side of [-1, 1]) {
        const own = new THREE.Group();
        own.position.x = side * FRONT_WHEEL.x;
        front.add(own);
        addModel(own, big, paints);
        const steered = new THREE.Group();
        steered.position.set(side * REAR_WHEEL.x, REAR_WHEEL.radius, -WHEELBASE);
        steered.rotation.order = 'YXZ';
        vehicle.add(steered);
        addModel(steered, small, paints);
        rear.push(steered);
      }
      const lift: Forklift = {
        body: vehicle,
        front,
        rear,
        wheels: new Wheels(keys),
        forks: addMesh(body, forks, paints.color),
        stages: [addMesh(body, outer, paints.color), addMesh(body, inner, paints.color)],
      };
      this.contents.add(vehicle);
      return lift;
    });
  }

  private shape(lot: number): number {
    return shapeOf(this.data.lots[lot]?.goods ?? 0);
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
    this.goods.forEach((mesh, shape) => {
      this.members[shape]?.forEach((pallet, place) => {
        const lot = this.owners[pallet] ?? 0;
        mesh.setColorAt(place, goodsColor(this.data.lots[lot]?.goods ?? 0, lot));
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
    for (const [meshes, color, light] of [
      [this.moved, palette.jobs.warehouse, 0.45],
      [this.chosen, palette.selected, 0.3],
    ] as const) {
      for (const { material } of meshes) {
        material.color.set(color);
        material.emissive.copy(glowing(color, palette, 0.6));
        material.emissiveIntensity = dark ? light : 0.3;
      }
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
      const way = lift.wheels.distance(time);
      lift.front.rotation.x = (way / FRONT_WHEEL.radius) % (Math.PI * 2);
      const steer = -Math.atan(WHEELBASE * lift.wheels.curve(time));
      for (const own of lift.rear) {
        own.rotation.y = steer;
        own.rotation.x = (way / REAR_WHEEL.radius) % (Math.PI * 2);
      }
      const height = Math.max(0.05, pose.y - 0.1);
      lift.forks.position.y = height;
      stageHeights(height).forEach((stage, index) => {
        lift.stages[index]?.position.setY(stage);
      });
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
    const moved = this.moved.map(() => 0);
    const chosen = this.chosen.map(() => 0);
    /** Adds a glowing pallet while there is space for one. */
    const show = (meshes: Pallets[], counts: number[], shape: number) => {
      const count = counts[shape] ?? GLOW_LIMIT;
      if (count >= GLOW_LIMIT) return;
      meshes[shape]?.setMatrixAt(count, matrix);
      counts[shape] = count + 1;
    };
    this.owners.forEach((lotIndex, pallet) => {
      const lot = this.data.lots[lotIndex];
      const at = lot?.at[pallet - (this.first[lotIndex] ?? 0)];
      if (!lot || !at) return;
      const shape = this.shape(lotIndex);
      const carry = last.get(pallet);
      const carried = carry !== undefined && time < carry.drop;
      const inRack = carry ? !carry.out && !carried : lot.container === null;
      const glows = lotIndex === this.selected;
      if (carried) {
        this.placeOnForks(matrix, carry, time);
        if (glows) show(this.chosen, chosen, shape);
        else show(this.moved, moved, shape);
      } else if (inRack && glows) {
        this.placeInRack(matrix, at);
        show(this.chosen, chosen, shape);
      }
      const rests = inRack && !glows;
      if (rests) this.placeInRack(matrix, at);
      this.goods[shape]?.setMatrixAt(this.places[pallet] ?? 0, rests ? matrix : hidden);
    });
    this.moved.forEach((mesh, shape) => (mesh.count = moved[shape] ?? 0));
    this.chosen.forEach((mesh, shape) => (mesh.count = chosen[shape] ?? 0));
    for (const mesh of [...this.goods, ...this.moved, ...this.chosen]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
    }
  }

  /** Pallets stand as the forklift has left them, their front points to the aisle. */
  private placeInRack(matrix: THREE.Matrix4, at: Vec): void {
    const { first, pitch } = this.data.racks;
    const side = (at[0] - first) / pitch;
    matrix.makeRotationY(side < Math.round(side) ? Math.PI / 2 : -Math.PI / 2).setPosition(...at);
  }

  private placeOnForks(matrix: THREE.Matrix4, carry: Carry, time: number): void {
    const { x, y, z, heading } = sample(this.data.forklifts[carry.forklift] ?? [], time);
    matrix
      .makeRotationY(heading)
      .setPosition(x + Math.sin(heading) * FORKS, y, z + Math.cos(heading) * FORKS);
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
    return this.open ? [...this.goods, ...this.chosen] : [];
  }

  /** Lot that was hit by the pointer. */
  lotAt(hit: THREE.Intersection): number | null {
    const shape = this.goods.findIndex((mesh) => mesh === hit.object);
    const pallet = this.members[shape]?.[hit.instanceId ?? -1];
    if (pallet !== undefined) return this.owners[pallet] ?? null;
    return this.chosen.some((mesh) => mesh === hit.object) ? this.selected : null;
  }

  /** Shapes are used again for the next day. */
  private empty(): void {
    for (const mesh of [...this.goods, ...this.moved, ...this.chosen]) {
      mesh.material.dispose();
      mesh.dispose();
    }
    this.contents.clear();
  }

  dispose(): void {
    this.cover.dispose();
    this.empty();
    for (const shape of this.shapes) shape.dispose();
  }
}
