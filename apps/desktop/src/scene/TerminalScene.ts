import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  jobGroup,
  slotPoint,
  type ContainerInfo,
  type JobGroup,
  type Selection,
  type Slot,
} from '../model';
import type { Theme } from '../preferences';
import { sample, type Playback, type Pose, type ShipStatus, type Summary } from '../playback';
import { glowing, PALETTES, type Palette } from './palette';
import * as cranes from './cranes';
import { RouteLines } from './RouteLines';
import { box, merge, type Model } from './shapes';
import { shipHull, shipRim, shipUpper } from './ship';
import * as textures from './textures';
import { carrier, truck } from './vehicles';
import { yardEquipment } from './yard';

export interface Layers {
  free: boolean;
  problems: boolean;
}

export type Focus =
  | { type: 'overview' | 'quay' | 'yard' | 'gate' | 'top' }
  | { type: 'block'; block: number }
  | { type: 'selection'; selection: Selection };

export interface SceneEvents {
  onPick: (selection: Selection | null) => void;
  /** Called a few times per second while time passes, and after every jump. */
  onTick: (summary: Summary) => void;
}

const BOX = { width: 2.44, height: 2.59, twenty: 6.06, forty: 12.19 } as const;
const PLATE = 0.18;
const FLIGHT_MS = 900;
const TICK_MS = 250;
const WATER_LEVEL = -4;
const TRUCK_POOL = 40;
const JOB_GROUPS: JobGroup[] = ['import', 'export', 'truck', 'rehandle'];
/** The left panel covers part of the picture, so the middle of the scene moves to the right. */
const PANEL_SHIFT = 120;

interface View {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

interface GlowSet {
  edge: THREE.LineBasicMaterial;
  ghost: THREE.MeshBasicMaterial;
  halo: THREE.MeshBasicMaterial;
}

/** All containers that look the same, drawn in one go. */
interface BoxSet {
  mesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  indexes: number[];
}

type BoxStyle = `${ContainerInfo['size']}-${textures.ContainerStyle}`;

function styleOf(info: ContainerInfo): BoxStyle {
  return `${info.size}-${info.kind === 'reefer' ? 'reefer' : 'steel'}`;
}

/** The glowing container of a job and the marked place it is going to. */
interface JobMark {
  body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  /** Light that falls on the ground below the container. */
  halo: THREE.Mesh;
  target: THREE.Group | null;
}

interface Crane {
  frame: THREE.Object3D;
  trolley: THREE.Object3D;
  spreader: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  cables: THREE.Mesh;
  /** Height of the rail that the cables hang from. */
  top: number;
}

interface Vehicle {
  group: THREE.Group;
  material: THREE.MeshStandardMaterial;
}

interface ShipModel {
  group: THREE.Group;
  rim: LineMaterial;
  name: THREE.MeshBasicMaterial;
  label: HTMLDivElement;
  status: ShipStatus | null;
  aboard: Set<number>;
  drawnAt: string;
}

export class TerminalScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  /** Soft light from all sides, reflected by metal and glass. */
  private readonly surroundings: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 5, 4000);
  private readonly controls: OrbitControls;
  private readonly observer: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly sun = new THREE.DirectionalLight('#ffffff', 1);
  private readonly sky = new THREE.HemisphereLight('#b9ccff', '#0a0f1c', 1);
  private readonly materials = {
    // Without reflections, so the sea stays black from every side.
    water: new THREE.MeshLambertMaterial(),
    ground: new THREE.MeshStandardMaterial({ roughness: 0.92 }),
    quay: new THREE.MeshStandardMaterial({ roughness: 0.95 }),
    marking: new THREE.MeshStandardMaterial({ roughness: 0.8 }),
    steel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
    /** Tyres, glass and vents. */
    dark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.4 }),
    ship: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    hull: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2 }),
    rim: new THREE.LineBasicMaterial(),
    lamps: new THREE.MeshBasicMaterial(),
    cable: new THREE.MeshBasicMaterial(),
    free: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75 }),
    selected: new THREE.LineBasicMaterial({ depthTest: false }),
    selectedFill: new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.12,
      depthTest: false,
    }),
  };
  private readonly glow: Record<JobGroup, GlowSet>;
  private readonly unit = new THREE.BoxGeometry(1, 1, 1);
  private readonly unitEdges = new THREE.EdgesGeometry(this.unit);
  private readonly labels: {
    mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    text: string;
  }[] = [];
  private readonly boxes = new Map<BoxStyle, BoxSet>();
  private readonly halo = textures.haloTexture();
  private readonly haloPlane = new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2);
  /** Place of every container in its instanced mesh. */
  private readonly instances: number[] = [];
  private readonly plates: THREE.InstancedMesh;
  private plateSlots: Slot[] = [];
  private readonly marker = new THREE.Group();
  private readonly routes = new RouteLines();
  private readonly marks = new Map<number, JobMark>();
  private readonly ships: ShipModel[];
  private readonly trucks: Vehicle[] = [];
  private readonly truckJobs = new Map<number, number>();
  private readonly shownTrucks = new Map<number, Vehicle>();
  private readonly vehicles: Vehicle[];
  private readonly quayCranes: Crane[];
  private readonly blockCranes: Crane[];
  private readonly labelLayer = document.createElement('div');

  private palette: Palette = PALETTES.dark;
  private theme: Theme = 'dark';
  private layers: Layers = { free: false, problems: false };
  private selection: Selection | null = null;
  private speed = 0;
  private frame = 0;
  private lastFrame = 0;
  private lastTick = 0;
  private yardDirty = true;
  private animation = 0;
  private flight: { start: number; from: View; to: View } | null = null;
  private following: THREE.Vector3 | null = null;
  private pointerStart: { x: number; y: number } | null = null;
  private statusText: (status: ShipStatus) => string = (status) => status;

  constructor(
    private readonly host: HTMLElement,
    private readonly playback: Playback,
    private readonly events: SceneEvents,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    host.append(this.renderer.domElement);
    this.labelLayer.className = 'ship-labels';
    host.append(this.labelLayer);

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.27, 0.25, 1.2);
    // Decide by the strongest colour instead of the brightness, otherwise blue would hardly glow.
    const filter = this.bloom.materialHighPassFilter;
    filter.fragmentShader = filter.fragmentShader.replace(
      'luminance( texel.xyz )',
      'max( texel.r, max( texel.g, texel.b ) )',
    );
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    const { width, road } = this.geometry;
    this.materials.water.normalMap = textures.waveTexture();
    this.materials.water.normalMap.repeat.set(60, 50);
    this.materials.water.normalScale.set(0.5, 0.5);
    this.materials.ground.map = textures.concreteTexture(width + 68, road + 20);
    const room = new RoomEnvironment();
    const generator = new THREE.PMREMGenerator(this.renderer);
    this.surroundings = generator.fromScene(room, 0.04);
    this.scene.environment = this.surroundings.texture;
    room.dispose();
    generator.dispose();
    this.glow = this.createGlow();

    this.addGround();
    for (const size of ['twenty', 'forty'] as const) {
      for (const surface of ['steel', 'reefer'] as const) this.createBoxes(size, surface);
    }
    this.plates = this.createPlates();
    this.addMarker();
    this.quayCranes = playback.demo.day.quayCranes.map(() => this.createQuayCrane());
    this.blockCranes = playback.demo.day.blockCranes.map((_, i) => this.createBlockCrane(i));
    const carrierModel = carrier();
    this.vehicles = playback.demo.day.vehicles.map(() => this.createVehicle(carrierModel));
    const truckModel = truck();
    for (let i = 0; i < TRUCK_POOL; i += 1) {
      const vehicle = this.createVehicle(truckModel);
      vehicle.group.visible = false;
      this.trucks.push(vehicle);
    }
    playback.demo.day.moves.forEach((move, index) => {
      if (move.from.type === 'truck') this.truckJobs.set(move.from.truck, index);
      if (move.to.type === 'truck') this.truckJobs.set(move.to.truck, index);
    });
    const hull = shipHull();
    const upper = shipUpper();
    this.ships = playback.demo.day.ships.map((ship) => this.createShip(ship.name, hull, upper));
    this.scene.add(this.routes.group, this.sun, this.sun.target, this.sky);
    this.placeSun();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 40;
    this.controls.maxDistance = 1300;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.addEventListener('change', this.requestRender);
    this.controls.addEventListener('start', this.stopFlight);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointerup', this.handlePointerUp);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.applyView(this.viewFor({ type: 'overview' }));
    this.reload();
  }

  // --- Settings from the interface ------------------------------------------------------------

  setTheme(theme: Theme): void {
    this.theme = theme;
    this.palette = PALETTES[theme];
    const { palette, materials } = this;
    this.scene.background = new THREE.Color(palette.background);
    this.scene.fog = new THREE.Fog(palette.background, 620, 1250);
    materials.water.color.set(palette.water);
    materials.ground.color.set(palette.ground);
    materials.quay.color.set(palette.quay);
    materials.marking.color.set(palette.marking);
    materials.steel.color.set(palette.steel);
    materials.dark.color.set(palette.glass);
    materials.ship.color.set(palette.ship);
    materials.hull.color.set(palette.hull);
    materials.rim.color.set(palette.rim);
    materials.lamps.color.set('#fff0d2').multiplyScalar(theme === 'dark' ? 1.5 : 1);
    materials.cable.color.set(palette.cable);
    materials.selected.color.copy(glowing(palette.selected, palette, 0.7));
    materials.selectedFill.color.set(palette.selected);
    for (const group of JOB_GROUPS) {
      const color = palette.jobs[group];
      this.glow[group].edge.color.copy(glowing(color, palette));
      this.glow[group].ghost.color.copy(glowing(color, palette, 0.45));
      this.glow[group].halo.color.set(color);
      this.glow[group].halo.opacity = palette.halo;
    }
    this.sky.intensity = palette.sky;
    this.sun.intensity = palette.sun;
    this.scene.environmentIntensity = palette.surroundings;
    // Marks take their colours when they are created.
    for (const move of [...this.marks.keys()]) this.removeMark(move);
    this.routes.setPalette(palette);
    for (const { mesh, text } of this.labels) {
      mesh.material.map?.dispose();
      mesh.material.map = textures.labelTexture(text, palette.label);
      mesh.material.needsUpdate = true;
    }
    this.colorBoxes();
    this.colorPlates();
    this.updateMoving();
    this.requestRender();
  }

  setLayers(layers: Layers): void {
    this.layers = layers;
    this.plates.visible = layers.free;
    this.colorBoxes();
    this.fillPlates();
    this.requestRender();
  }

  setSelection(selection: Selection | null): void {
    this.selection = selection;
    this.following = null;
    this.updateMarker();
    this.requestRender();
  }

  /** Simulated seconds per real second. Zero pauses. */
  setSpeed(speed: number): void {
    this.speed = speed;
    this.lastFrame = 0;
    // The panels are updated less often than the scene. After a pause both have to match.
    if (speed === 0) this.tick();
    this.requestRender();
  }

  setStatusText(text: (status: ShipStatus) => string): void {
    this.statusText = text;
    for (const ship of this.ships) this.writeLabel(ship);
  }

  /** Jumps forward by some simulated seconds. Used by the interface tests. */
  skip(seconds: number): void {
    this.step(seconds);
    this.tick();
    this.requestRender();
  }

  restart(): void {
    this.playback.restart();
    this.reload();
    this.requestRender();
  }

  focusOn(focus: Focus): void {
    const to = this.viewFor(focus);
    this.following = null;
    if (focus.type === 'selection') this.following = this.selectionPoint();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.applyView(to);
      return;
    }
    const from = { position: this.camera.position.clone(), target: this.controls.target.clone() };
    this.flight = { start: performance.now(), from, to };
    this.requestRender();
  }

  /** Position of a selection on the canvas in CSS pixels. Used by the interface tests. */
  screenPosition(selection: Selection): { x: number; y: number } | null {
    const point = this.pointOf(selection);
    if (!point) return null;
    const height = selection.type === 'free' ? PLATE : BOX.height;
    return this.project(new THREE.Vector3(point.x, point.y + height, point.z));
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    this.routes.dispose();
    this.scene.traverse((object) => {
      if (
        object instanceof THREE.Mesh ||
        object instanceof THREE.LineSegments ||
        object instanceof THREE.LineLoop
      ) {
        (object.geometry as THREE.BufferGeometry).dispose();
      }
      if (object instanceof THREE.InstancedMesh) object.dispose();
    });
    for (const { mesh } of this.boxes.values()) {
      mesh.material.map?.dispose();
      mesh.material.normalMap?.dispose();
      mesh.material.dispose();
    }
    for (const move of [...this.marks.keys()]) this.removeMark(move);
    this.halo.dispose();
    this.haloPlane.dispose();
    this.surroundings.dispose();
    this.unit.dispose();
    this.unitEdges.dispose();
    for (const { mesh } of this.labels) {
      mesh.material.map?.dispose();
      mesh.material.dispose();
    }
    this.materials.water.normalMap?.dispose();
    this.materials.ground.map?.dispose();
    for (const material of Object.values(this.materials)) material.dispose();
    for (const set of Object.values(this.glow)) {
      for (const material of Object.values(set)) (material as THREE.Material).dispose();
    }
    for (const { material } of [...this.trucks, ...this.vehicles]) material.dispose();
    for (const { spreader } of [...this.quayCranes, ...this.blockCranes])
      spreader.material.dispose();
    for (const { rim, name } of this.ships) {
      rim.dispose();
      name.map?.dispose();
      name.dispose();
    }
    this.sun.dispose();
    this.composer.dispose();
    this.bloom.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelLayer.remove();
  }

  // --- Building the scene ---------------------------------------------------------------------

  private get geometry() {
    return this.playback.demo.start.geometry;
  }

  private get layout() {
    return this.playback.demo.start.layout;
  }

  private createGlow(): Record<JobGroup, GlowSet> {
    const create = (): GlowSet => ({
      edge: new THREE.LineBasicMaterial({ depthTest: false, transparent: true }),
      ghost: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false }),
      halo: new THREE.MeshBasicMaterial({
        map: this.halo,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    });
    return { import: create(), export: create(), truck: create(), rehandle: create() };
  }

  private placeSun(): void {
    const { width, road } = this.geometry;
    const center = road / 2;
    this.sun.position.set(width * 0.62, 270, center - 120);
    this.sun.target.position.set(0, 0, center);
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.2;
    const reach = 235;
    Object.assign(this.sun.shadow.camera, {
      left: -reach,
      right: reach,
      top: reach,
      bottom: -reach,
      near: 10,
      far: 900,
    });
  }

  private addMesh(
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

  private addGround(): void {
    const { width, road, yardStart, yardEnd, blockCenters, waterside, landside } = this.geometry;
    const { water, ground, marking, rim } = this.materials;
    const half = width / 2 + 34;
    const depth = road + 20;

    const sea = this.addMesh(this.scene, new THREE.PlaneGeometry(6000, 5000), water, false);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, WATER_LEVEL, 0);

    // The upper side has its own surface, so it is a separate plane.
    this.addMesh(
      this.scene,
      new THREE.BoxGeometry(half * 2, 10, depth).translate(0, -5.05, depth / 2),
      this.materials.quay,
    );
    const floor = this.addMesh(this.scene, new THREE.PlaneGeometry(half * 2, depth), ground, false);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, depth / 2);
    const outline = new THREE.BufferGeometry().setFromPoints(
      [
        [-half, 0],
        [half, 0],
        [half, depth],
        [-half, depth],
      ].map(([x = 0, z = 0]) => new THREE.Vector3(x, 0.1, z)),
    );
    this.scene.add(new THREE.LineLoop(outline, rim));

    // Road outside the terminal.
    for (const side of [-1, 1]) {
      this.addMesh(
        this.scene,
        new THREE.BoxGeometry(400, 1, 18).translate(side * (half + 200), -0.52, road + 3.5),
        this.materials.quay,
        false,
      );
    }
    this.addModel(this.scene, yardEquipment(this.geometry, half, depth), this.materials.steel);

    const lines: THREE.BufferGeometry[] = [];
    const line = (length: number, z: number) => lines.push(box([length, 0.04, 0.3], [0, 0.03, z]));
    for (const z of [5, 29]) lines.push(box([half * 2, 0.08, 0.35], [0, 0.04, z], 0.45));
    for (const z of [32.5, 37.5, 42.5]) line(width + 30, z);
    for (const z of [road - 3.5, road + 10.5]) line(half * 2 + 800, z);
    for (let x = -half - 380; x < half + 380; x += 9) {
      lines.push(box([4, 0.04, 0.25], [x, 0.03, road + 3.5]));
    }
    blockCenters.forEach((x, index) => {
      const blockWidth = (this.layout.blocks[index]?.rows ?? 0) * this.geometry.row;
      const length = yardEnd - yardStart;
      for (const side of [-1, 1]) {
        const railX = x + side * (blockWidth / 2 + 2.4);
        const railLength = landside - waterside + 26;
        lines.push(box([0.3, 0.06, railLength], [railX, 0.04, (landside + waterside) / 2]));
        lines.push(
          box(
            [0.15, 0.04, length + 1],
            [x + side * (blockWidth / 2 + 0.5), 0.03, (yardStart + yardEnd) / 2],
          ),
        );
      }
      for (const end of [waterside, landside]) {
        for (const lane of [-10.5, -3.5, 3.5, 10.5]) {
          lines.push(box([0.2, 0.04, 16], [x + lane, 0.03, end]));
        }
      }
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(9, 9),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
      );
      mesh.rotation.set(-Math.PI / 2, 0, Math.PI);
      mesh.position.set(x - blockWidth / 2 - 6.4, 0.12, waterside - 2);
      this.labels.push({ mesh, text: this.layout.blocks[index]?.name ?? '' });
      this.scene.add(mesh);
    });
    this.addMesh(this.scene, merge(lines), marking, false);
  }

  private createBoxes(size: ContainerInfo['size'], surface: textures.ContainerStyle): void {
    const style: BoxStyle = `${size}-${surface}`;
    const indexes = this.playback.containers.flatMap((info, index) =>
      styleOf(info) === style ? [index] : [],
    );
    indexes.forEach((container, instance) => {
      this.instances[container] = instance;
    });
    const mesh = new THREE.InstancedMesh(
      textures.containerGeometry(BOX.width, BOX.height, BOX[size]),
      new THREE.MeshStandardMaterial({
        ...textures.containerSurface(BOX[size], surface),
        // Rough enough that sunlight on white roofs is never as bright as a glowing container.
        roughness: 0.9,
      }),
      indexes.length,
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.boxes.set(style, { mesh, indexes });
  }

  private createPlates(): THREE.InstancedMesh {
    const stacks = this.layout.blocks.reduce((sum, block) => sum + block.bays * block.rows, 0);
    const geometry = new THREE.BoxGeometry(BOX.width * 0.72, PLATE, BOX.twenty * 0.86);
    const mesh = new THREE.InstancedMesh(geometry, this.materials.free, stacks);
    mesh.frustumCulled = false;
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }

  private addMarker(): void {
    const fill = new THREE.Mesh(this.unit, this.materials.selectedFill);
    const edges = new THREE.LineSegments(this.unitEdges, this.materials.selected);
    fill.renderOrder = 4;
    edges.renderOrder = 5;
    this.marker.add(fill, edges);
    this.marker.visible = false;
    this.scene.add(this.marker);
  }

  /** Adds a model and returns nothing but the scene content, painted with the given material. */
  private addModel(parent: THREE.Object3D, model: Model, paint: THREE.Material): void {
    this.addMesh(parent, model.paint, paint);
    this.addMesh(parent, model.dark, this.materials.dark);
    this.addMesh(parent, model.lamps, this.materials.lamps, false);
  }

  private createCrane(frameModel: Model, trolleyModel: Model, top: number): Crane {
    const frame = new THREE.Group();
    this.addModel(frame, frameModel, this.materials.steel);
    const trolley = new THREE.Group();
    this.addModel(trolley, trolleyModel, this.materials.steel);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    const spreader = new THREE.Mesh(cranes.spreader(), material);
    spreader.castShadow = true;
    const cable = [-1, 1].flatMap((x) => [-2, 2].map((z) => box([0.1, 1, 0.1], [x, 0.5, z])));
    const cables = new THREE.Mesh(merge(cable), this.materials.cable);
    this.scene.add(frame, trolley, spreader, cables);
    return { frame, trolley, spreader, cables, top };
  }

  private createQuayCrane(): Crane {
    return this.createCrane(cranes.quayCraneFrame(), cranes.quayTrolley(), cranes.QUAY_TROLLEY);
  }

  private createBlockCrane(index: number): Crane {
    const block = this.layout.blocks[index];
    const span = (block?.rows ?? 0) * this.geometry.row + 4.8;
    const top = ((block?.tiers ?? 0) + 1) * this.geometry.tier + 4;
    return this.createCrane(cranes.blockCraneFrame(span, top), cranes.blockTrolley(top), top);
  }

  private createVehicle(model: Model): Vehicle {
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 });
    this.addModel(group, model, material);
    this.scene.add(group);
    return { group, material };
  }

  private createShip(name: string, hull: THREE.BufferGeometry, model: Model): ShipModel {
    const group = new THREE.Group();
    const body = new THREE.Group();
    body.position.y = this.geometry.deck;
    this.addMesh(body, hull, this.materials.hull);
    this.addModel(body, model, this.materials.ship);
    const lettering = new THREE.MeshBasicMaterial({
      map: textures.nameTexture(name),
      color: '#c9d2e0',
      transparent: true,
      depthWrite: false,
    });
    for (const side of [-1, 1]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(26, 3.25), lettering);
      plane.position.set(side * 12.62, -2.1, 24);
      plane.rotation.y = (side * Math.PI) / 2;
      body.add(plane);
    }
    const rim = new LineMaterial({ linewidth: 2 });
    body.add(new Line2(new LineGeometry().setPositions(shipRim()), rim));
    group.add(body);
    group.visible = false;
    this.scene.add(group);

    const label = document.createElement('div');
    label.className = 'ship-label';
    const title = document.createElement('strong');
    title.textContent = name;
    label.append(title, document.createElement('span'));
    label.hidden = true;
    this.labelLayer.append(label);
    return { group, rim, name: lettering, label, status: null, aboard: new Set(), drawnAt: '' };
  }

  private writeLabel(ship: ShipModel): void {
    const text = ship.label.querySelector('span');
    if (text && ship.status) text.textContent = this.statusText(ship.status);
  }

  // --- Moving the scene -----------------------------------------------------------------------

  /** Draws everything new for the current time. */
  private reload(): void {
    for (const move of [...this.marks.keys()]) this.removeMark(move);
    this.routes.update([], 0, 0);
    for (const ship of this.ships) {
      ship.aboard.clear();
      ship.drawnAt = '';
    }
    this.playback.containers.forEach((_, index) => {
      this.noteAboard(index);
      this.placeBox(index);
    });
    this.colorBoxes();
    this.step(0);
    this.tick();
  }

  private noteAboard(container: number): void {
    const place = this.playback.place(container);
    for (const [index, ship] of this.ships.entries()) {
      if (
        place.type === 'ship' &&
        place.ship === index &&
        this.playback.moveOf(container) === null
      ) {
        ship.aboard.add(container);
      } else {
        ship.aboard.delete(container);
      }
    }
  }

  private step(seconds: number): void {
    for (const container of this.playback.advance(seconds)) {
      this.noteAboard(container);
      this.placeBox(container);
      this.yardDirty = true;
    }
    this.updateMoving();
  }

  /** Resting containers. Moving ones are drawn as glowing marks instead. */
  private placeBox(container: number): void {
    const info = this.playback.containers[container];
    const instance = this.instances[container];
    if (!info || instance === undefined) return;
    const mesh = this.boxes.get(styleOf(info))?.mesh;
    if (!mesh) return;
    const pose = this.playback.moveOf(container) === null ? this.playback.pose(container) : null;
    const matrix = new THREE.Matrix4();
    if (pose) {
      matrix
        .makeRotationY(pose.heading)
        .setPosition(pose.x, pose.y + BOX.height / 2 + 0.08, pose.z);
    } else {
      matrix.makeScale(0, 0, 0);
    }
    mesh.setMatrixAt(instance, matrix);
    mesh.instanceMatrix.needsUpdate = true;
    // Needed for picking, which first checks this sphere.
    mesh.boundingSphere = null;
  }

  private updateMoving(): void {
    this.updateShips();
    this.updateMarks();
    this.updateTrucks();
    this.updateMachines();
    this.updateMarker();
  }

  private updateShips(): void {
    this.ships.forEach((ship, index) => {
      const pose = this.playback.shipPose(index);
      const status = this.playback.shipStatus(index);
      ship.group.visible = pose !== null;
      if (status !== ship.status) {
        ship.status = status;
        this.writeLabel(ship);
      }
      if (pose) this.applyPose(ship.group, pose);
      const drawnAt = pose ? `${pose.x} ${pose.z}` : 'away';
      if (drawnAt !== ship.drawnAt) {
        ship.drawnAt = drawnAt;
        for (const container of ship.aboard) this.placeBox(container);
      }
      const job = this.playback.active.findLast((move) => {
        const { from, to } = this.playback.move(move);
        return (
          (from.type === 'ship' && from.ship === index) || (to.type === 'ship' && to.ship === index)
        );
      });
      const { palette } = this;
      if (job === undefined) ship.rim.color.copy(glowing(palette.rim, palette, 0.6));
      else
        ship.rim.color.copy(glowing(palette.jobs[jobGroup(this.playback.move(job).kind)], palette));
    });
  }

  private applyPose(object: THREE.Object3D, pose: Pose): void {
    object.position.set(pose.x, pose.y, pose.z);
    object.rotation.y = pose.heading;
  }

  private updateMarks(): void {
    const { playback } = this;
    for (const move of this.marks.keys()) {
      if (!playback.active.includes(move)) this.removeMark(move);
    }
    for (const index of playback.active) {
      const move = playback.move(index);
      const mark = this.marks.get(index) ?? this.addMark(index);
      const pose = sample(move.keys, playback.time);
      mark.body.position.set(pose.x, pose.y + BOX.height / 2 + 0.08, pose.z);
      mark.body.rotation.y = pose.heading;
      mark.halo.position.set(pose.x, 0.2, pose.z);
      // There is no ground beyond the quay.
      mark.halo.visible = pose.z > 0;
    }
    this.routes.update(playback.active, playback.time, this.animation);
  }

  private addMark(index: number): JobMark {
    const move = this.playback.move(index);
    const info = this.playback.containers[move.container];
    const group = jobGroup(move.kind);
    const length = BOX[info?.size ?? 'twenty'];
    const set = this.glow[group];
    const body = this.createGlowingBox(info, group);
    const outline = new THREE.LineSegments(this.unitEdges, set.edge);
    outline.scale.set(BOX.width + 0.06, BOX.height + 0.06, length + 0.06);
    outline.renderOrder = 3;
    body.add(outline);
    body.userData.container = move.container;
    const halo = new THREE.Mesh(this.haloPlane, set.halo);
    this.scene.add(body, halo);

    let target: THREE.Group | null = null;
    if (move.to.type !== 'truck') {
      const last = move.keys[move.keys.length - 1];
      target = new THREE.Group();
      const edges = new THREE.LineSegments(this.unitEdges, set.edge);
      edges.renderOrder = 3;
      target.add(new THREE.Mesh(this.unit, set.ghost), edges);
      target.scale.set(BOX.width + 0.1, BOX.height + 0.1, length + 0.1);
      if (last) {
        target.position.set(last[1], last[2] + BOX.height / 2 + 0.08, last[3]);
        target.rotation.y = last[4];
      }
      this.scene.add(target);
    }
    this.routes.add(index, group, move.keys);
    const mark = { body, halo, target };
    this.marks.set(index, mark);
    return mark;
  }

  /** The surface stays visible, so a glowing container still looks like a container. */
  private createGlowingBox(info: ContainerInfo | undefined, group: JobGroup): JobMark['body'] {
    const set = info && this.boxes.get(styleOf(info));
    if (!set) throw new Error('Every container needs a model');
    const material = set.mesh.material.clone();
    const color = this.palette.jobs[group];
    material.color.set(color);
    material.emissive.copy(glowing(color, this.palette, 0.75));
    material.emissiveMap = material.map;
    material.emissiveIntensity = this.theme === 'dark' ? 1 : 0.35;
    return new THREE.Mesh(set.mesh.geometry, material);
  }

  private removeMark(move: number): void {
    const mark = this.marks.get(move);
    if (!mark) return;
    this.scene.remove(mark.body, mark.halo);
    mark.body.material.dispose();
    if (mark.target) this.scene.remove(mark.target);
    this.marks.delete(move);
  }

  private setGlow(
    material: THREE.MeshStandardMaterial,
    group: JobGroup | null,
    base: string,
  ): void {
    const { palette } = this;
    material.color.set(group ? palette.jobs[group] : base);
    if (group) material.emissive.copy(glowing(palette.jobs[group], palette, 0.3));
    else material.emissive.set('#000000');
    material.emissiveIntensity = group ? (this.theme === 'dark' ? 0.7 : 0.25) : 0;
  }

  private updateTrucks(): void {
    const { playback } = this;
    const visible = new Map<number, Pose>();
    playback.demo.day.trucks.forEach((_, index) => {
      const pose = playback.truckPose(index);
      if (pose) visible.set(index, pose);
    });
    for (const [index, truck] of this.shownTrucks) {
      if (visible.has(index)) continue;
      truck.group.visible = false;
      this.trucks.push(truck);
      this.shownTrucks.delete(index);
    }
    for (const [index, pose] of visible) {
      const truck = this.shownTrucks.get(index) ?? this.trucks.pop();
      if (!truck) continue;
      this.shownTrucks.set(index, truck);
      truck.group.visible = true;
      this.applyPose(truck.group, pose);
      const job = this.truckJobs.get(index);
      const active = job !== undefined && playback.active.includes(job);
      truck.group.userData.container = active ? playback.move(job).container : undefined;
      this.setGlow(truck.material, active ? 'truck' : null, this.palette.vehicle);
    }
  }

  /** Cranes and transport vehicles glow in the colour of the job they work on. */
  private updateMachines(): void {
    const { day } = this.playback.demo;
    const { time } = this.playback;
    const loads = this.playback.active.map((index) => {
      const move = this.playback.move(index);
      return { group: jobGroup(move.kind), pose: sample(move.keys, time) };
    });
    const loadAt = (pose: Pose, height: number) =>
      loads.find(
        ({ pose: load }) =>
          Math.abs(load.x - pose.x) < 1 &&
          Math.abs(load.z - pose.z) < 1 &&
          Math.abs(load.y - height) < 0.6,
      )?.group ?? null;

    this.vehicles.forEach((vehicle, index) => {
      const pose = sample(day.vehicles[index] ?? [], time);
      this.applyPose(vehicle.group, pose);
      this.setGlow(vehicle.material, loadAt(pose, 1.4), this.palette.vehicle);
    });
    const moveCrane = (crane: Crane, pose: Pose, alongQuay: boolean, center: number) => {
      crane.frame.position.set(alongQuay ? pose.x : center, 0, alongQuay ? 0 : pose.z);
      crane.trolley.position.set(pose.x, 0, pose.z);
      const height = pose.y + BOX.height + 0.35;
      crane.spreader.position.set(pose.x, height, pose.z);
      crane.spreader.rotation.y = alongQuay ? Math.PI / 2 : 0;
      crane.cables.position.set(pose.x, height, pose.z);
      crane.cables.scale.y = Math.max(0.1, crane.top - height);
      this.setGlow(crane.spreader.material, loadAt(pose, pose.y), this.palette.steel);
    };
    this.quayCranes.forEach((crane, i) =>
      moveCrane(crane, sample(day.quayCranes[i] ?? [], time), true, 0),
    );
    this.blockCranes.forEach((crane, i) =>
      moveCrane(
        crane,
        sample(day.blockCranes[i] ?? [], time),
        false,
        this.geometry.blockCenters[i] ?? 0,
      ),
    );
  }

  private updateMarker(): void {
    const { selection, playback } = this;
    const pose = selection && this.pointOf(selection);
    this.marker.visible = Boolean(pose);
    if (!selection || !pose) return;
    const info = selection.type === 'container' ? playback.containers[selection.index] : undefined;
    this.marker.position.set(pose.x, pose.y + BOX.height / 2 + 0.08, pose.z);
    this.marker.rotation.y = pose.heading;
    this.marker.scale.set(BOX.width + 0.25, BOX.height + 0.25, BOX[info?.size ?? 'twenty'] + 0.25);
  }

  /** Updates that do not have to happen in every frame. */
  private tick(): void {
    if (this.yardDirty) {
      this.yardDirty = false;
      if (this.layers.problems) this.colorBoxes();
      this.fillPlates();
    }
    this.events.onTick(this.playback.summary());
  }

  private colorBoxes(): void {
    const greys = this.palette.containers.map((value) => new THREE.Color(value));
    const white = new THREE.Color(this.palette.reefer);
    const problem = new THREE.Color(this.palette.problem);
    for (const [style, { mesh, indexes }] of this.boxes) {
      indexes.forEach((container, instance) => {
        const marked = this.layers.problems && this.playback.isUrgent(container);
        const grey = style.endsWith('reefer')
          ? white
          : (greys[(container * 5 + (container >> 3)) % greys.length] ?? white);
        mesh.setColorAt(instance, marked ? problem : grey);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private fillPlates(): void {
    if (!this.layers.free) return;
    this.plateSlots = this.playback.yard().freeSlots;
    this.plates.count = this.plateSlots.length;
    const matrix = new THREE.Matrix4();
    this.plateSlots.forEach((slot, index) => {
      const point = slotPoint(this.playback.demo.start, slot, 1);
      this.plates.setMatrixAt(
        index,
        matrix.makeTranslation(point.x, point.y + PLATE / 2 + 0.1, point.z),
      );
    });
    this.plates.instanceMatrix.needsUpdate = true;
    this.plates.boundingSphere = null;
    this.colorPlates();
  }

  /** The more tiers are still free in a stack, the stronger the colour. */
  private colorPlates(): void {
    const full = new THREE.Color(this.palette.free);
    const pale = full.clone().lerp(new THREE.Color(this.palette.containers[1]), 0.8);
    this.plateSlots.forEach((slot, index) => {
      const tiers = this.layout.blocks[slot.block]?.tiers ?? 1;
      this.plates.setColorAt(
        index,
        pale.clone().lerp(full, (tiers - slot.tier - 1) / (tiers - 1 || 1)),
      );
    });
    if (this.plates.instanceColor) this.plates.instanceColor.needsUpdate = true;
  }

  // --- View -----------------------------------------------------------------------------------

  private pointOf(selection: Selection): Pose | null {
    if (selection.type === 'container') return this.playback.pose(selection.index);
    return { ...slotPoint(this.playback.demo.start, selection.slot, 1), heading: 0 };
  }

  private selectionPoint(): THREE.Vector3 | null {
    const pose = this.selection && this.pointOf(this.selection);
    return pose && new THREE.Vector3(pose.x, pose.y, pose.z);
  }

  private viewFor(focus: Focus): View {
    const { road, blockCenters, yardStart, yardEnd, landside } = this.geometry;
    // Step back far enough for narrow windows.
    const fit = Math.max(1, 1.6 / this.camera.aspect);
    const from = (target: Point3, x: number, y: number, z: number): View => {
      const point = new THREE.Vector3(...target);
      return {
        target: point,
        position: point.clone().add(new THREE.Vector3(x, y, z).multiplyScalar(fit)),
      };
    };
    switch (focus.type) {
      case 'overview':
        return from([-6, 0, 92], -300, 400, -500);
      case 'quay':
        return from([-20, 0, 8], -130, 105, -210);
      case 'yard':
        return from([0, 0, (yardStart + yardEnd) / 2], -170, 150, -190);
      case 'gate':
        return from([0, 0, landside], -120, 100, 190);
      case 'top':
        return from([0, 0, road / 2 - 20], 0, 720, -1);
      case 'block': {
        const x = blockCenters[focus.block] ?? 0;
        return from([x, 0, (yardStart + yardEnd) / 2 - 20], -95, 120, -190);
      }
      case 'selection': {
        const pose = this.pointOf(focus.selection);
        if (!pose)
          return { position: this.camera.position.clone(), target: this.controls.target.clone() };
        // Step back far enough to show a moving container together with its target.
        const move =
          focus.selection.type === 'container' ? this.playback.moveOf(focus.selection.index) : null;
        const end = move === null ? undefined : this.playback.move(move).keys.at(-1);
        const way = end ? Math.hypot(end[1] - pose.x, end[3] - pose.z) : 0;
        const scale = THREE.MathUtils.clamp(way / 60, 1, 3.4);
        return from([pose.x, pose.y, pose.z], -58 * scale, 62 * scale, -92 * scale);
      }
    }
  }

  private applyView(view: View): void {
    this.flight = null;
    this.camera.position.copy(view.position);
    this.controls.target.copy(view.target);
    this.controls.update();
    this.requestRender();
  }

  private readonly stopFlight = (): void => {
    this.flight = null;
  };

  private readonly requestRender = (): void => {
    if (this.frame === 0) this.frame = requestAnimationFrame(this.render);
  };

  private readonly render = (now: number): void => {
    this.frame = 0;
    // A long pause, for example a hidden window, must not cause a jump.
    const elapsed = this.lastFrame === 0 ? 0 : Math.min((now - this.lastFrame) / 1000, 0.1);
    this.lastFrame = now;
    if (this.speed > 0 && !this.playback.finished) {
      this.animation += elapsed;
      this.materials.water.normalMap?.offset.set(this.animation * 0.012, this.animation * 0.02);
      this.step(elapsed * this.speed);
      if (now - this.lastTick >= TICK_MS || this.playback.finished) {
        this.lastTick = now;
        this.tick();
      }
      this.requestRender();
    }
    this.moveCamera(now);
    if (this.theme === 'dark') this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    this.placeLabels();
  };

  private moveCamera(now: number): void {
    // Follow the selected container while it moves.
    const point = this.following && this.selectionPoint();
    if (this.following && point) {
      const way = point.clone().sub(this.following);
      this.following.copy(point);
      for (const vector of this.flight
        ? [this.flight.to.position, this.flight.to.target]
        : [this.camera.position, this.controls.target]) {
        vector.add(way);
      }
    }
    if (this.flight) {
      const { start, from, to } = this.flight;
      const progress = THREE.MathUtils.clamp((now - start) / FLIGHT_MS, 0, 1);
      const eased = 1 - (1 - progress) ** 3;
      this.camera.position.lerpVectors(from.position, to.position, eased);
      this.controls.target.lerpVectors(from.target, to.target, eased);
      if (progress === 1) this.flight = null;
      this.requestRender();
    }
    // Reports "change" while the movement fades out, which requests the next frame.
    this.controls.update();
  }

  private project(point: THREE.Vector3): { x: number; y: number } {
    this.camera.updateMatrixWorld();
    const projected = point.project(this.camera);
    return {
      x: ((projected.x + 1) / 2) * this.host.clientWidth,
      y: ((1 - projected.y) / 2) * this.host.clientHeight,
    };
  }

  private placeLabels(): void {
    for (const { group, label } of this.ships) {
      const point = new THREE.Vector3(0, 31, -54).applyMatrix4(group.matrixWorld);
      const inFront = point.clone().applyMatrix4(this.camera.matrixWorldInverse).z < 0;
      label.hidden = !group.visible || !inFront;
      if (label.hidden) continue;
      const { x, y } = this.project(point);
      label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    }
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.host;
    if (clientWidth === 0 || clientHeight === 0) return;
    this.renderer.setSize(clientWidth, clientHeight);
    this.composer.setSize(clientWidth, clientHeight);
    this.routes.setSize(clientWidth, clientHeight);
    for (const { rim } of this.ships) rim.resolution.set(clientWidth, clientHeight);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.setViewOffset(
      clientWidth,
      clientHeight,
      -PANEL_SHIFT,
      0,
      clientWidth,
      clientHeight,
    );
    this.requestRender();
  }

  // --- Picking --------------------------------------------------------------------------------

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.pointerStart = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const start = this.pointerStart;
    this.pointerStart = null;
    // A longer movement rotates the view and is not a click.
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return;
    this.host.focus({ preventScroll: true });
    this.events.onPick(this.pick(event));
  };

  private pick(event: PointerEvent): Selection | null {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      1 - ((event.clientY - bounds.top) / bounds.height) * 2,
    );
    this.raycaster.setFromCamera(pointer, this.camera);
    const targets: THREE.Object3D[] = [
      ...[...this.boxes.values()].map(({ mesh }) => mesh),
      ...[...this.marks.values()].map(({ body }) => body),
      ...[...this.shownTrucks.values()].map(({ group }) => group),
    ];
    if (this.plates.visible) targets.push(this.plates);
    const hit = this.raycaster.intersectObjects(targets, true)[0];
    if (!hit) return null;
    if (hit.object === this.plates) {
      const slot = this.plateSlots[hit.instanceId ?? -1];
      return slot ? { type: 'free', slot } : null;
    }
    const boxes = [...this.boxes.values()].find(({ mesh }) => mesh === hit.object);
    const container: unknown = boxes
      ? boxes.indexes[hit.instanceId ?? -1]
      : (hit.object.userData.container ?? hit.object.parent?.userData.container);
    return typeof container === 'number' ? { type: 'container', index: container } : null;
  }
}

type Point3 = [number, number, number];
