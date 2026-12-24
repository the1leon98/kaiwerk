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
import { areaOf, AREAS, type Area } from '../journey';
import { trackPoint } from '../site';
import {
  isAtWarehouse,
  JOB_GROUPS,
  jobGroup,
  perJobGroup,
  slotPoint,
  type ContainerInfo,
  type JobGroup,
  type Key,
  type Selection,
  type ShipClass,
  type ShipType,
  type Place,
  type Slot,
  type Suggestion,
} from '../model';
import type { Theme } from '../preferences';
import {
  JOINT,
  jointAngle,
  sample,
  type Playback,
  type Pose,
  type ShipStatus,
  type Summary,
  type Translation,
} from '../playback';
import { glowing, PALETTES, type Palette } from './palette';
import * as cranes from './cranes';
import { customsSite, inspectionRoof } from './customs';
import { barrierArm, barriers, gateSite, type Barrier } from './gate';
import { addGround, WATER_LEVEL } from './ground';
import { addMesh, addModel, Cover } from './meshes';
import {
  ENGINE,
  engine,
  RAIL_CRANE_FRONT,
  RAIL_CRANE_SPAN,
  railwaySite,
  wagon as wagonModel,
} from './railway';
import { RouteLines } from './RouteLines';
import { box, merge, type Model } from './shapes';
import { sizesOf } from './hull';
import { hullColor, labelPoint, shipParts, type ShipParts } from './ship';
import { tug } from './tug';
import { WarehouseView } from './WarehouseView';
import * as textures from './textures';
import { carrier, tractor, trailer } from './vehicles';
import { areaCenter, areaGround, areaView, viewFrom, type View } from './views';
import { yardEquipment } from './yard';

export interface Layers {
  free: boolean;
  problems: boolean;
}

export type Focus =
  /** With `building` the building was clicked, so only the camera moves. */
  | { type: Area; building?: boolean }
  | { type: 'block'; block: number }
  | { type: 'selection'; selection: Selection }
  | { type: 'suggestion'; suggestion: Suggestion };

export interface SceneEvents {
  onPick: (selection: Selection | null) => void;
  /** A building was clicked. */
  onArea: (area: Area) => void;
  /** Called a few times per second while time passes, and after every jump. */
  onTick: (summary: Summary) => void;
}

const BOX = { width: 2.44, height: 2.59, twenty: 6.06, forty: 12.19 } as const;
const PLATE = 0.18;
const FLIGHT_MS = 1300;
/** Zooming into a building takes longer, so the way there can be followed. */
const ZOOM_MS = 2200;
/** Part of a flight after which roofs start to disappear. */
const ROOF = 0.45;
const TICK_MS = 250;
const TRUCK_POOL = 70;
/** Signs with the names of the areas appear when the camera is further away than this. */
const SIGN_DISTANCE = 420;
const SIGNS = AREAS.filter((area) => !['overview', 'top', 'quay'].includes(area));
const AREA_GROUPS: [Area, JobGroup][] = [
  ['customs', 'customs'],
  ['warehouse', 'warehouse'],
  ['rail', 'rail'],
  ['gate', 'truck'],
];
const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
/** Direction of the sunlight. */
const SUN = new THREE.Vector3(0.62, 0.95, -0.42).normalize();
/** Height of the containers that the railway cranes carry, and of their girders above. */
const RAIL_CRANE_TOP = 17;
/** Distance at which tugs wait beside a ship that is still sailing. */
const TUG_WAY = 140;
/** Seconds in which tugs go back after a ship has berthed. */
const TUG_RETURN = 420;
/** The left panel covers part of the picture, so the middle of the scene moves to the right. */
const PANEL_SHIFT = 140;
const PANEL_WIDTH = 370;
const TOP_HEIGHT = 100;
/** Play bar and hints at the bottom. */
const BOTTOM_HEIGHT = 80;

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
  /** Only trucks have one. It turns against the trailer. */
  tractor: THREE.Group | null;
  material: THREE.MeshStandardMaterial;
}

interface ShipModel {
  shipClass: ShipClass;
  tugs: THREE.Group[];
  group: THREE.Group;
  hull: THREE.MeshStandardMaterial;
  ropes: THREE.Mesh;
  name: THREE.MeshBasicMaterial;
  label: HTMLSpanElement;
  status: ShipStatus | null;
  aboard: Set<number>;
  drawnAt: string;
}

interface TrainModel {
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
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 5, 6000);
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
    grass: new THREE.MeshStandardMaterial({ roughness: 1 }),
    road: new THREE.MeshStandardMaterial({ roughness: 0.95 }),
    marking: new THREE.MeshStandardMaterial({ roughness: 0.8 }),
    steel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
    building: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    /** Tyres, glass and vents. */
    dark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.4 }),
    ship: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    /** Parts that bring their own colours. */
    color: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }),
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
  private readonly proposalFill = {
    import: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthTest: false }),
    rehandle: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthTest: false }),
  };
  /** The suggested position and the one of the simple rule. */
  private readonly proposal: Record<'planned' | 'simple', THREE.Group>;
  private readonly routes = new RouteLines();
  private readonly marks = new Map<number, JobMark>();
  private ships: ShipModel[] = [];
  private trains: TrainModel[] = [];
  private readonly shipShapes = new Map<ShipType, ShipParts>();
  private readonly tugShape = tug();
  /** All wagons and engines, one mesh for every part. */
  private readonly rolling = { wagons: new THREE.Group(), engines: new THREE.Group() };
  private wagonsPerTrain = 0;
  private readonly storehouse: WarehouseView;
  private readonly hallRoof = new THREE.Group();
  private readonly hallCover: Cover;
  /** Buildings that can be clicked, with their area in `userData`. */
  private readonly buildings: THREE.Object3D[] = [];
  /** Area that the view shows. */
  private area: Area | null = null;
  /** The numbers of the area are shown at the right side. */
  private hasPanel = false;
  private planning = false;
  /** Edges of the areas in the colour of their jobs. */
  private readonly edges: { material: LineMaterial; group: JobGroup }[];
  private readonly barriers: (Barrier & { arm: THREE.Group })[];
  private readonly signs: { area: Area; label: HTMLSpanElement; point: THREE.Vector3 }[];
  /** The selected container as a glowing body in its own colour. */
  private chosen: JobMark['body'] | null = null;
  private readonly trucks: Vehicle[] = [];
  private readonly truckJobs = new Map<number, number>();
  private readonly shownTrucks = new Map<number, Vehicle>();
  private readonly vehicles: Vehicle[];
  private readonly tractors: Vehicle[];
  private readonly railCranes: Crane[];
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
  private flight: { start: number; length: number; from: View; to: View } | null = null;
  private following: THREE.Vector3 | null = null;
  private pointerStart: { x: number; y: number } | null = null;
  private shadowReach = 0;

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
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.14, 0.2, 1.05);
    // Decide by the strongest colour instead of the brightness, otherwise blue would hardly glow.
    const filter = this.bloom.materialHighPassFilter;
    filter.fragmentShader = filter.fragmentShader.replace(
      'luminance( texel.xyz )',
      'max( texel.r, max( texel.g, texel.b ) )',
    );
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.materials.water.normalMap = textures.waveTexture();
    this.materials.water.normalMap.repeat.set(90, 90);
    this.materials.water.normalScale.set(0.5, 0.5);
    const room = new RoomEnvironment();
    const generator = new THREE.PMREMGenerator(this.renderer);
    this.surroundings = generator.fromScene(room, 0.04);
    this.scene.environment = this.surroundings.texture;
    room.dispose();
    generator.dispose();
    this.glow = this.createGlow();

    this.hallCover = this.addSites();
    this.storehouse = new WarehouseView(
      this.scene,
      this.geometry,
      playback,
      this.materials,
      this.materials.building,
    );
    this.addBuilding(this.storehouse.shell, 'warehouse');
    for (const size of ['twenty', 'forty'] as const) {
      for (const surface of ['steel', 'reefer'] as const) this.createBoxes(size, surface);
    }
    this.fillBoxes();
    this.plates = this.createPlates();
    this.addMarker();
    this.proposal = {
      planned: this.createProposal('import'),
      simple: this.createProposal('rehandle'),
    };
    this.quayCranes = playback.demo.day.quayCranes.map(() => this.createQuayCrane());
    this.blockCranes = playback.demo.day.blockCranes.map((_, i) => this.createBlockCrane(i));
    const carrierModel = carrier();
    this.vehicles = playback.demo.day.vehicles.map(() => this.createVehicle(carrierModel));
    const [trailerModel, tractorModel] = [trailer(), tractor()];
    for (let i = 0; i < TRUCK_POOL; i += 1) {
      const vehicle = this.createVehicle(trailerModel, tractorModel);
      vehicle.group.visible = false;
      this.trucks.push(vehicle);
    }
    this.noteTruckJobs();
    this.tractors = playback.demo.day.tractors.map(() =>
      this.createVehicle(trailerModel, tractorModel),
    );
    this.railCranes = playback.demo.day.railCranes.map(() => this.createRailCrane());
    this.ships = this.createShips();
    for (const group of [this.rolling.wagons, this.rolling.engines]) {
      this.scene.add(group);
      this.addBuilding(group, 'rail');
    }
    this.trains = this.createTrains();
    const arm = barrierArm();
    this.barriers = barriers(this.geometry).map((barrier) => this.createBarrier(barrier, arm));
    this.edges = AREA_GROUPS.map(([area, group]) => this.createEdge(area, group));
    this.signs = SIGNS.map((area) => this.createSign(area));
    this.scene.add(this.routes.group, this.sun, this.sun.target, this.sky);
    this.sun.shadow.mapSize.set(4096, 4096);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 25;
    this.controls.maxDistance = 2700;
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
    playback.onReplaced = this.replaceDay;
  }

  // --- Settings from the interface ------------------------------------------------------------

  setTheme(theme: Theme): void {
    this.theme = theme;
    this.palette = PALETTES[theme];
    const { palette, materials } = this;
    this.scene.background = new THREE.Color(palette.background);
    this.scene.fog = new THREE.Fog(palette.background, 1900, 3700);
    materials.water.color.set(palette.water);
    materials.ground.color.set(palette.ground);
    materials.quay.color.set(palette.quay);
    materials.grass.color.set(palette.grass);
    materials.road.color.set(palette.road);
    materials.marking.color.set(palette.marking);
    materials.steel.color.set(palette.steel);
    materials.building.color.set(palette.building);
    materials.dark.color.set(palette.glass);
    materials.ship.color.set(palette.ship);
    materials.rim.color.set(palette.rim);
    materials.lamps.color.set('#fff0d2');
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
    for (const { material, group } of this.edges) material.color.set(palette.jobs[group]);
    for (const job of ['import', 'rehandle'] as const) {
      this.proposalFill[job].color.set(palette.jobs[job]);
    }
    this.sky.intensity = palette.sky;
    this.sun.intensity = palette.sun;
    this.scene.environmentIntensity = palette.surroundings;
    this.storehouse.setPalette(palette, theme === 'dark');
    this.hallCover.copyColors();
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
    this.showSelection();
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
    this.storehouse.setSelected(selection?.type === 'lot' ? selection.lot : null);
    this.showSelection();
    this.updateMarker();
    this.requestRender();
  }

  /** Shows where a container would go with and without the planner. */
  setProposal(suggestion: Suggestion | null): void {
    for (const kind of ['planned', 'simple'] as const) {
      const group = this.proposal[kind];
      group.visible = suggestion !== null;
      if (!suggestion) continue;
      const info = this.playback.containers[suggestion.container];
      const size = info?.size ?? 'twenty';
      const { x, y, z } = slotPoint(
        this.playback.demo.start,
        suggestion[kind].slot,
        size === 'forty' ? 2 : 1,
      );
      group.position.set(x, y + BOX.height / 2 + 0.08, z);
      group.children[0]?.scale.set(BOX.width + 0.1, BOX.height + 0.1, BOX[size] + 0.1);
      group.children[1]?.scale.set(BOX.width + 0.1, BOX.height + 0.1, BOX[size] + 0.1);
    }
    this.requestRender();
  }

  /** The panel of the planner covers part of the picture at the right side. */
  setPlanning(open: boolean): void {
    this.planning = open;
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

  setTexts(area: (area: Area) => string): void {
    for (const sign of this.signs) sign.label.textContent = area(sign.area);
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
    const building = isBuilding(focus);
    this.following = null;
    this.area = this.areaFor(focus);
    this.hasPanel =
      !building && !['overview', 'top', 'block', 'selection', 'suggestion'].includes(focus.type);
    this.storehouse.setOpen(this.area === 'warehouse');
    this.updateMarker();
    if (focus.type === 'selection') this.following = this.selectionPoint();
    // A click on a building asks for the zoom, so it is shown in any case.
    if (!building && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.applyView(to);
      this.coverRoofs(1);
      return;
    }
    const from = { position: this.camera.position.clone(), target: this.controls.target.clone() };
    const length = building ? ZOOM_MS : FLIGHT_MS;
    this.flight = { start: performance.now(), length, from, to };
    this.requestRender();
  }

  /** Opens and closes the roofs during a flight, from 0 to 1. */
  private coverRoofs(progress: number): void {
    for (const [cover, area] of [
      [this.storehouse.cover, 'warehouse'],
      [this.hallCover, 'customs'],
    ] as const) {
      // A roof opens when the camera is near and closes as soon as it leaves.
      const open = this.area === area;
      const share = open ? (progress - ROOF) / (1 - ROOF) : progress / ROOF;
      const eased = THREE.MathUtils.smoothstep(share, 0, 1);
      cover.set(open ? Math.min(cover.opacity, 1 - eased) : Math.max(cover.opacity, eased));
    }
    if (progress === 1) this.storehouse.update();
  }

  /** Position of a selection on the canvas in CSS pixels. Used by the interface tests. */
  screenPosition(selection: Selection | Area): { x: number; y: number } | null {
    if (typeof selection === 'string') {
      return this.project(new THREE.Vector3(...areaCenter(selection, this.geometry)));
    }
    const point = this.pointOf(selection);
    if (!point) return null;
    const height = { free: PLATE, container: BOX.height, lot: 0 }[selection.type];
    return this.project(new THREE.Vector3(point.x, point.y + height, point.z));
  }

  dispose(): void {
    this.playback.onReplaced = null;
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
    this.chosen?.material.dispose();
    this.storehouse.dispose();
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
    for (const { material } of [...this.trucks, ...this.vehicles, ...this.tractors])
      material.dispose();
    for (const { spreader } of [...this.quayCranes, ...this.blockCranes, ...this.railCranes])
      spreader.material.dispose();
    for (const { name, hull } of this.ships) {
      name.map?.dispose();
      name.dispose();
      hull.dispose();
    }
    for (const { material } of this.edges) material.dispose();
    for (const material of Object.values(this.proposalFill)) material.dispose();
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
      edge: new THREE.LineBasicMaterial({
        depthTest: false,
        transparent: true,
        opacity: 0.6,
      }),
      ghost: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.18, depthWrite: false }),
      halo: new THREE.MeshBasicMaterial({
        map: this.halo,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    });
    return perJobGroup(create);
  }

  /** The sharp shadows follow the view, because the port is too large for one picture. */
  private placeSun(): void {
    const { target } = this.controls;
    const distance = this.camera.position.distanceTo(target);
    const wanted = THREE.MathUtils.clamp(distance * 0.62, 120, 900);
    const moved = this.sun.target.position.distanceTo(target);
    const known = this.shadowReach;
    if (known > 0 && Math.abs(wanted / known - 1) < 0.15 && moved < known * 0.12) return;
    this.shadowReach = wanted;
    this.sun.target.position.copy(target);
    this.sun.position.copy(target).addScaledVector(SUN, 1100);
    // The part of the picture near the camera has to be covered, too.
    Object.assign(this.sun.shadow.camera, {
      left: -wanted,
      right: wanted,
      top: wanted,
      bottom: -wanted,
      near: 50,
      far: 2400,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
    const texel = (wanted * 2) / 4096;
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.05 + texel * 1.2;
  }

  /** Everything that never moves. */
  private addSites(): Cover {
    const { geometry, layout, materials, scene } = this;
    addGround(scene, geometry, layout, materials);
    for (const site of [
      [null, yardEquipment(geometry), materials.building],
      ['customs', customsSite(geometry), materials.building],
      ['gate', gateSite(geometry), materials.building],
      ['rail', railwaySite(geometry), materials.steel],
    ] as const) {
      const [area, model, paint] = site;
      const group = new THREE.Group();
      addModel(group, model, materials, paint);
      scene.add(group);
      if (area) this.addBuilding(group, area);
    }
    const cover = new Cover(this.hallRoof, materials, materials.building);
    addModel(this.hallRoof, inspectionRoof(geometry), cover.paints, cover.walls);
    scene.add(this.hallRoof);
    this.addBuilding(this.hallRoof, 'customs');

    geometry.blockCenters.forEach((x, index) => {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(9, 9),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
      );
      mesh.rotation.set(-Math.PI / 2, 0, Math.PI);
      mesh.position.set(x, 0.12, geometry.waterside - 18);
      this.labels.push({ mesh, text: layout.blocks[index]?.name ?? '' });
      scene.add(mesh);
    });
    return cover;
  }

  private addBuilding(object: THREE.Object3D, area: Area): void {
    object.userData.area = area;
    this.buildings.push(object);
  }

  private createBoxes(size: ContainerInfo['size'], surface: textures.ContainerStyle): void {
    const style: BoxStyle = `${size}-${surface}`;
    const mesh = new THREE.InstancedMesh(
      textures.containerGeometry(BOX.width, BOX.height, BOX[size]),
      new THREE.MeshStandardMaterial({
        ...textures.containerSurface(BOX[size], surface),
        // Rough enough that sunlight on white roofs is never as bright as a glowing container.
        roughness: 0.9,
      }),
      0,
    );
    this.boxes.set(style, { mesh, indexes: [] });
  }

  /** One instance for every container of the day. */
  private fillBoxes(): void {
    const members = new Map<BoxStyle, number[]>();
    this.instances.length = 0;
    this.playback.containers.forEach((info, container) => {
      const style = styleOf(info);
      const list = members.get(style) ?? [];
      this.instances[container] = list.length;
      list.push(container);
      members.set(style, list);
    });
    for (const [style, { mesh: before }] of [...this.boxes]) {
      const indexes = members.get(style) ?? [];
      const mesh = new THREE.InstancedMesh(before.geometry, before.material, indexes.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.scene.remove(before);
      before.dispose();
      this.scene.add(mesh);
      this.boxes.set(style, { mesh, indexes });
    }
  }

  private noteTruckJobs(): void {
    this.truckJobs.clear();
    this.playback.demo.day.moves.forEach(({ from, to }, index) => {
      if (from.type === 'truck') this.truckJobs.set(from.truck, index);
      if (to.type === 'truck') this.truckJobs.set(to.truck, index);
    });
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

  private createProposal(job: 'import' | 'rehandle'): THREE.Group {
    const { edge, halo } = this.glow[job];
    // Stronger than the target of a job and visible through other stacks.
    const ghost = this.proposalFill[job];
    const group = new THREE.Group();
    const edges = new THREE.LineSegments(this.unitEdges, edge);
    edges.renderOrder = 4;
    group.add(new THREE.Mesh(this.unit, ghost), edges, new THREE.Mesh(this.haloPlane, halo));
    group.visible = false;
    this.scene.add(group);
    return group;
  }

  private createCrane(frameModel: Model, trolleyModel: Model, top: number): Crane {
    const frame = new THREE.Group();
    addModel(frame, frameModel, this.materials);
    const trolley = new THREE.Group();
    addModel(trolley, trolleyModel, this.materials);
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
    const top = ((block?.tiers ?? 0) + 1) * this.geometry.tier + 4;
    return this.createCrane(
      cranes.blockCraneFrame(this.geometry.craneGauge, top),
      cranes.blockTrolley(top),
      top,
    );
  }

  private createRailCrane(): Crane {
    const front = this.geometry.railLane + RAIL_CRANE_FRONT;
    const crane = this.createCrane(
      cranes.railCraneFrame(RAIL_CRANE_SPAN, RAIL_CRANE_TOP),
      cranes.railTrolley(RAIL_CRANE_TOP),
      RAIL_CRANE_TOP,
    );
    crane.frame.position.z = front + RAIL_CRANE_SPAN / 2;
    return crane;
  }

  private createBarrier(barrier: Barrier, model: Model): Barrier & { arm: THREE.Group } {
    const arm = new THREE.Group();
    addModel(arm, model, this.materials);
    arm.position.set(barrier.x, 1.1, barrier.z);
    // It opens around its own axis after it was turned across the lane.
    arm.rotation.set(0, -Math.PI / 2, 0, 'YXZ');
    this.scene.add(arm);
    return { ...barrier, arm };
  }

  private createEdge(area: Area, group: JobGroup) {
    const [x0 = 0, x1 = 0, z0 = 0, z1 = 0] = areaGround(area, this.geometry) ?? [];
    const material = new LineMaterial({ linewidth: 1.5, transparent: true, opacity: 0.4 });
    const points = [x0, 0.15, z0, x1, 0.15, z0, x1, 0.15, z1, x0, 0.15, z1, x0, 0.15, z0];
    this.scene.add(new Line2(new LineGeometry().setPositions(points), material));
    return { material, group };
  }

  /** Only the name, without a frame. Clicks go through to the building below it. */
  private createSign(area: Area) {
    const label = document.createElement('span');
    label.className = 'sign';
    // The same names are in the bar at the top.
    label.setAttribute('aria-hidden', 'true');
    this.labelLayer.append(label);
    const [x, , z] = areaCenter(area, this.geometry);
    const height = { warehouse: 20, yard: 24, depot: 28 }[area as string] ?? 14;
    return { area, label, point: new THREE.Vector3(x, height, z) };
  }

  private createTrains(): TrainModel[] {
    const { day } = this.playback.demo;
    const { wagon } = this.geometry;
    let furthest = 0;
    const note = (place: Place) => {
      if (place.type === 'train') furthest = Math.max(furthest, Math.abs(place.at.x));
    };
    for (const { from } of day.arrivals) note(from);
    for (const { from, to } of day.moves) {
      note(from);
      note(to);
    }
    this.wagonsPerTrain = Math.max(2, Math.round((furthest * 2) / wagon) + 1);
    for (const [group, model, count] of [
      [this.rolling.wagons, wagonModel(wagon), day.trains.length * this.wagonsPerTrain],
      [this.rolling.engines, engine(), day.trains.length],
    ] as const) {
      const { steel, dark, lamps } = this.materials;
      for (const [part, material] of [
        [model.paint, steel],
        [model.dark, dark],
        [model.lamps, lamps],
      ] as const) {
        if (part.getAttribute('position').count === 0) continue;
        const mesh = new THREE.InstancedMesh(part, material, count);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        group.add(mesh);
      }
    }
    return day.trains.map(() => ({ aboard: new Set(), drawnAt: '' }));
  }

  private createShips(): ShipModel[] {
    const { ships, shipClasses } = this.playback.demo.day;
    const parts = this.shipShapes;
    const known: string[] = [];
    return ships.map(({ name, kind }) => {
      if (!known.includes(name)) known.push(name);
      const shipClass = shipClasses.find((item) => item.kind === kind);
      if (!shipClass) throw new Error(`Unknown type of ship ${kind}`);
      const shape = parts.get(kind) ?? shipParts(shipClass);
      parts.set(kind, shape);
      // The same ship keeps its colour on every visit.
      const sisters = known.filter((other) => ships.find((s) => s.name === other)?.kind === kind);
      const color = hullColor(kind, sisters.indexOf(name));
      return this.createShip(name, shipClass, shape, color, this.tugShape);
    });
  }

  private createVehicle(model: Model, front?: Model): Vehicle {
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 });
    addModel(group, model, this.materials, material);
    const tractor = front ? new THREE.Group() : null;
    if (tractor && front) {
      addModel(tractor, front, this.materials, material);
      tractor.position.z = JOINT;
      group.add(tractor);
    }
    this.scene.add(group);
    return { group, tractor, material };
  }

  private createShip(
    name: string,
    shipClass: ShipClass,
    shape: ShipParts,
    color: string,
    tugModel: Model,
  ): ShipModel {
    const group = new THREE.Group();
    const body = new THREE.Group();
    body.position.y = shipClass.deck;
    const hull = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color,
      roughness: 0.55,
      metalness: 0.1,
    });
    addMesh(body, shape.hull, hull);
    const ropes = addMesh(body, shape.ropes, this.materials.steel, false);
    addModel(body, shape.upper, this.materials, this.materials.ship);
    const lettering = new THREE.MeshBasicMaterial({
      map: textures.nameTexture(name),
      color: '#c9d2e0',
      transparent: true,
      depthWrite: false,
    });
    // The name stands on both sides of the bow and at the stern, as on real ships.
    const { half, beam } = sizesOf(shipClass);
    const height = Math.max(1.7, shipClass.deck * 0.42);
    const write = (size: number, x: number, y: number, z: number, turn: number) => {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(size * 8, size), lettering);
      plane.position.set(x, y, z);
      plane.rotation.y = turn;
      body.add(plane);
    };
    for (const side of [-1, 1]) {
      write(
        height * 1.9,
        side * (beam + 0.12),
        -shipClass.deck * 0.5,
        half * 0.33,
        (side * Math.PI) / 2,
      );
    }
    write(height * 0.9, 0, -shipClass.deck * 0.32, -half - 0.08, Math.PI);
    group.add(body);
    group.visible = false;
    this.scene.add(group);
    const tugs = [-0.3, 0.3].map(() => {
      const boat = new THREE.Group();
      addModel(boat, tugModel, this.materials, this.materials.ship);
      boat.visible = false;
      this.scene.add(boat);
      return boat;
    });

    const label = document.createElement('span');
    label.className = 'sign';
    label.textContent = name;
    label.hidden = true;
    this.labelLayer.append(label);
    return {
      shipClass,
      tugs,
      group,
      hull,
      ropes,
      name: lettering,
      label,
      status: null,
      aboard: new Set(),
      drawnAt: '',
    };
  }

  // --- Moving the scene -----------------------------------------------------------------------

  /** Shows another plan for the same time. Camera, buildings and machines stay as they are. */
  private readonly replaceDay = (translate: Translation): void => {
    this.selection = this.selection && translate(this.selection);
    for (const move of [...this.marks.keys()]) this.removeMark(move);
    this.fillBoxes();
    this.noteTruckJobs();
    for (const { group, tugs, hull, name, label } of this.ships) {
      this.scene.remove(group, ...tugs);
      name.map?.dispose();
      name.dispose();
      hull.dispose();
      label.remove();
    }
    this.ships = this.createShips();
    for (const group of [this.rolling.wagons, this.rolling.engines]) {
      for (const mesh of group.children as THREE.InstancedMesh[]) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      group.clear();
    }
    this.trains = this.createTrains();
    this.storehouse.fill();
    this.storehouse.setPalette(this.palette, this.theme === 'dark');
    this.setProposal(null);
    this.yardDirty = true;
    this.reload();
    this.setSelection(this.selection);
  };

  /** Draws everything new for the current time. */
  private reload(): void {
    for (const move of [...this.marks.keys()]) this.removeMark(move);
    this.routes.update([], 0, 0);
    for (const carrier of [...this.ships, ...this.trains]) {
      carrier.aboard.clear();
      carrier.drawnAt = '';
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
    const rests = this.playback.moveOf(container) === null;
    this.ships.forEach(({ aboard }, index) => {
      if (rests && place.type === 'ship' && place.ship === index) aboard.add(container);
      else aboard.delete(container);
    });
    this.trains.forEach(({ aboard }, index) => {
      if (rests && place.type === 'train' && place.train === index) aboard.add(container);
      else aboard.delete(container);
    });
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
    mesh.setColorAt(instance, this.boxColor(container));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    // Needed for picking, which first checks this sphere.
    mesh.boundingSphere = null;
  }

  private updateMoving(): void {
    this.updateShips();
    this.updateTrains();
    this.updateMarks();
    this.updateTrucks();
    this.updateMachines();
    this.updateBarriers();
    this.storehouse.update();
    this.updateMarker();
  }

  private updateShips(): void {
    this.ships.forEach((ship, index) => {
      const pose = this.playback.shipPose(index);
      const status = this.playback.shipStatus(index);
      ship.group.visible = pose !== null;
      ship.ropes.visible = status === 'working';
      ship.status = status;
      if (pose) this.applyPose(ship.group, pose);
      this.updateTugs(ship, index, pose);
      this.moveLoad(ship, pose);
    });
  }

  /** Containers on ships and trains move together with them. */
  private moveLoad(carrier: { aboard: Set<number>; drawnAt: string }, pose: Pose | null): void {
    const now = drawnAt(pose);
    if (now === carrier.drawnAt) return;
    carrier.drawnAt = now;
    for (const container of carrier.aboard) this.placeBox(container);
  }

  private updateTrains(): void {
    this.trains.forEach((train, index) => {
      const pose = this.playback.trainPose(index);
      if (train.drawnAt !== drawnAt(pose)) this.placeTrain(index, pose);
      this.moveLoad(train, pose);
    });
  }

  /** Every wagon follows the curve of the track on its own. */
  private placeTrain(index: number, pose: Pose | null): void {
    const { wagon } = this.geometry;
    const count = this.wagonsPerTrain;
    const half = (count * wagon) / 2;
    const matrix = new THREE.Matrix4();
    const put = (group: THREE.Group, instance: number, offset: number) => {
      if (pose) {
        const { x, z, turn } = trackPoint(pose.z, pose.x + offset);
        matrix.makeRotationY(turn).setPosition(x, 0, z);
      } else {
        matrix.makeScale(0, 0, 0);
      }
      for (const mesh of group.children as THREE.InstancedMesh[]) {
        mesh.setMatrixAt(instance, matrix);
        mesh.instanceMatrix.needsUpdate = true;
        // Needed for picking, which first checks this sphere.
        mesh.boundingSphere = null;
      }
    };
    for (let i = 0; i < count; i += 1) {
      put(this.rolling.wagons, index * count + i, (i + 0.5) * wagon - half);
    }
    // The engine is at the open end of the tracks.
    put(this.rolling.engines, index, -half - ENGINE / 2 - 0.5);
  }

  /** Tugs sail beside a ship, turn at the berth, push it to the quay and go back. */
  private updateTugs(ship: ShipModel, index: number, pose: Pose | null): void {
    const plan = this.playback.demo.day.ships[index];
    const { time } = this.playback;
    const after = plan ? time - plan.berthed : 0;
    const leaving = ship.status === 'leaving';
    const active = pose !== null && plan !== undefined && (leaving || after < TUG_RETURN);
    ship.tugs.forEach((boat, side) => {
      boat.visible = active;
      if (!active) return;
      const berth = sample(plan.keys, plan.berthed);
      const near = THREE.MathUtils.clamp(1 - Math.abs(pose.x - berth.x) / TUG_WAY, 0, 1);
      const back = leaving ? 0 : Math.max(0, after);
      const distance = ship.shipClass.beam / 2 + 10 + near * 7 + back * 0.9;
      const along = (side === 0 ? -0.3 : 0.3) * ship.shipClass.length;
      boat.position.set(pose.x + along, WATER_LEVEL - 0.6, pose.z - distance);
      boat.rotation.y = (1 - near) * (Math.PI / 2);
    });
  }

  /** A barrier is open while a truck passes. */
  private updateBarriers(): void {
    const poses = [...this.shownTrucks.values()].map(({ group }) => group.position);
    for (const { arm, gate, lane, inbound } of this.barriers) {
      let open = 0;
      for (const truck of poses) {
        if (Math.abs(truck.x - lane) > 1.5) continue;
        const passed = (truck.z - gate) * (inbound ? 1 : -1);
        const share = Math.min(passed / 1.5, (24 - passed) / 4);
        open = Math.max(open, THREE.MathUtils.clamp(share, 0, 1));
      }
      arm.rotation.x = -open * 1.45;
    }
  }

  private applyPose(object: THREE.Object3D, pose: Pose): void {
    object.position.set(pose.x, pose.y, pose.z);
    object.rotation.y = pose.heading;
  }

  private steer(vehicle: Vehicle, keys: Key[]): void {
    if (vehicle.tractor) vehicle.tractor.rotation.y = jointAngle(keys, this.playback.time);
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
      mark.body.visible = move.container !== this.chosenContainer;
    }
    this.routes.update(playback.active, playback.time, this.animation);
  }

  private addMark(index: number): JobMark {
    const move = this.playback.move(index);
    const info = this.playback.containers[move.container];
    const group = jobGroup(move.kind);
    const length = BOX[info?.size ?? 'twenty'];
    const set = this.glow[group];
    const body = this.createGlowingBox(info, this.palette.jobs[group]);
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
  private createGlowingBox(info: ContainerInfo | undefined, color: string): JobMark['body'] {
    const set = info && this.boxes.get(styleOf(info));
    if (!set) throw new Error('Every container needs a model');
    const material = set.mesh.material.clone();
    material.color.set(color);
    material.emissive.set(color);
    material.emissiveMap = material.map;
    material.emissiveIntensity = this.theme === 'dark' ? 0.55 : 0.35;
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

  private get chosenContainer(): number | null {
    return this.selection?.type === 'container' ? this.selection.index : null;
  }

  /** Lets the selected container glow in yellow, no matter where it is. */
  private showSelection(): void {
    if (this.chosen) {
      this.scene.remove(this.chosen);
      this.chosen.material.dispose();
      this.chosen = null;
    }
    const container = this.chosenContainer;
    if (container === null) return;
    const info = this.playback.containers[container];
    this.chosen = this.createGlowingBox(info, this.palette.selected);
    // Yellow is bright already. With less light the ribs of the container stay visible.
    this.chosen.material.emissiveIntensity *= 0.7;
    // Slightly larger, so it covers the container that rests at the same place.
    this.chosen.scale.setScalar(1.012);
    this.chosen.userData.container = container;
    this.scene.add(this.chosen);
  }

  /** Machines at work take a tint of their job. Only containers and their ways glow. */
  private setTint(
    material: THREE.MeshStandardMaterial,
    group: JobGroup | null,
    base: string,
  ): void {
    material.color.set(base);
    if (group) material.color.lerp(colorOf(this.palette.jobs[group]), 0.35);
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
      this.steer(truck, playback.demo.day.trucks[index] ?? []);
      const job = this.truckJobs.get(index);
      const active = job !== undefined && playback.active.includes(job);
      truck.group.userData.container = active ? playback.move(job).container : undefined;
      this.setTint(
        truck.material,
        active ? jobGroup(playback.move(job).kind) : null,
        this.palette.vehicle,
      );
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
      this.setTint(vehicle.material, loadAt(pose, 1.4), this.palette.vehicle);
    });
    this.tractors.forEach((vehicle, index) => {
      const keys = day.tractors[index] ?? [];
      const pose = sample(keys, time);
      this.applyPose(vehicle.group, pose);
      this.steer(vehicle, keys);
      this.setTint(vehicle.material, loadAt(pose, 1.4), this.palette.tractor);
    });
    const moveCrane = (crane: Crane, pose: Pose, alongQuay: boolean, center: number) => {
      // Cranes at the quay and the railway drive along x, those over the blocks along z.
      if (alongQuay) crane.frame.position.x = pose.x;
      else crane.frame.position.set(center, 0, pose.z);
      crane.trolley.position.set(pose.x, 0, pose.z);
      const height = pose.y + BOX.height + 0.35;
      crane.spreader.position.set(pose.x, height, pose.z);
      crane.spreader.rotation.y = alongQuay ? Math.PI / 2 : 0;
      crane.cables.position.set(pose.x, height, pose.z);
      crane.cables.scale.y = Math.max(0.1, crane.top - height);
      this.setTint(crane.spreader.material, loadAt(pose, pose.y), this.palette.steel);
    };
    this.quayCranes.forEach((crane, i) =>
      moveCrane(crane, sample(day.quayCranes[i] ?? [], time), true, 0),
    );
    this.railCranes.forEach((crane, i) =>
      moveCrane(crane, sample(day.railCranes[i] ?? [], time), true, 0),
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
    if (selection?.type === 'lot') {
      const bounds = this.storehouse.open ? this.storehouse.bounds(selection.lot) : null;
      this.marker.visible = bounds !== null;
      if (!bounds) return;
      bounds.getCenter(this.marker.position);
      bounds.getSize(this.marker.scale);
      this.marker.rotation.y = 0;
      return;
    }
    const pose = selection && this.pointOf(selection);
    this.marker.visible = Boolean(pose);
    if (this.chosen) this.chosen.visible = Boolean(pose);
    if (!selection || !pose) return;
    const info = selection.type === 'container' ? playback.containers[selection.index] : undefined;
    this.marker.position.set(pose.x, pose.y + BOX.height / 2 + 0.08, pose.z);
    this.marker.rotation.y = pose.heading;
    this.marker.scale.set(BOX.width + 0.25, BOX.height + 0.25, BOX[info?.size ?? 'twenty'] + 0.25);
    if (this.chosen) {
      this.chosen.position.copy(this.marker.position);
      this.chosen.rotation.y = pose.heading;
    }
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
    for (const { mesh, indexes } of this.boxes.values()) {
      indexes.forEach((container, instance) => {
        mesh.setColorAt(instance, this.boxColor(container));
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  /** Containers at customs and at the warehouse keep the colour of their job while they wait. */
  private boxColor(container: number): THREE.Color {
    const { palette, playback } = this;
    if (this.layers.problems && playback.isUrgent(container)) return colorOf(palette.problem);
    const place = playback.place(container);
    if (place.type === 'area') {
      const warehouse = isAtWarehouse(this.geometry, place.at);
      return colorOf(palette.jobs[warehouse ? 'warehouse' : 'customs']);
    }
    if (playback.containers[container]?.kind === 'reefer') return colorOf(palette.reefer);
    const greys = palette.containers;
    return colorOf(greys[(container * 5 + (container >> 3)) % greys.length] ?? palette.reefer);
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
    if (selection.type === 'lot') {
      const center = this.storehouse.bounds(selection.lot)?.getCenter(new THREE.Vector3());
      return center ? { x: center.x, y: center.y, z: center.z, heading: 0 } : null;
    }
    return { ...slotPoint(this.playback.demo.start, selection.slot, 1), heading: 0 };
  }

  private selectionPoint(): THREE.Vector3 | null {
    const pose = this.selection && this.pointOf(this.selection);
    return pose && new THREE.Vector3(pose.x, pose.y, pose.z);
  }

  /** Area whose buildings are opened in a view. */
  private areaFor(focus: Focus): Area | null {
    if (focus.type === 'block') return null;
    if (focus.type === 'suggestion') return null;
    if (focus.type !== 'selection') return focus.type;
    if (focus.selection.type === 'lot') return 'warehouse';
    if (focus.selection.type === 'free') return null;
    const area = areaOf(this.playback, focus.selection.index);
    return area === 'road' || area === 'warehouse' ? null : area;
  }

  private viewFor(focus: Focus): View {
    const { blockCenters, yardStart, yardEnd } = this.geometry;
    const { aspect } = this.camera;
    if (focus.type === 'block') {
      const x = blockCenters[focus.block] ?? 0;
      return viewFrom([x, 0, (yardStart + yardEnd) / 2 - 20], [-140, 180, -280], aspect);
    }
    if (focus.type === 'suggestion') {
      const [a, b] = (['planned', 'simple'] as const).map((kind) =>
        slotPoint(this.playback.demo.start, focus.suggestion[kind].slot, 1),
      );
      if (!a || !b) return areaView('yard', this.geometry, aspect);
      // Both positions if they are close to each other, otherwise only the better one.
      const way = Math.hypot(a.x - b.x, a.z - b.z);
      const both = way < 150;
      const point: [number, number, number] = both
        ? [(a.x + b.x) / 2, 0, (a.z + b.z) / 2]
        : [a.x, a.y, a.z];
      const scale = both ? THREE.MathUtils.clamp(way / 60, 1, 2.6) : 1;
      const view = viewFrom(point, [-74 * scale, 96 * scale, -118 * scale], aspect);
      // The positions move to the free part of the picture, left of the planner.
      const look = view.target.clone().sub(view.position);
      const height = 2 * look.length() * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      const aside = look.cross(this.camera.up).setLength((height / this.host.clientHeight) * 210);
      view.position.add(aside);
      view.target.add(aside);
      return view;
    }
    if (focus.type !== 'selection') return areaView(focus.type, this.geometry, aspect);
    const { selection } = focus;
    const pose = this.pointOf(selection);
    if (!pose)
      return { position: this.camera.position.clone(), target: this.controls.target.clone() };
    const point: [number, number, number] = [pose.x, pose.y, pose.z];
    if (selection.type === 'lot') return viewFrom(point, [-22, 31, 42], aspect);
    // Step back far enough to show a moving container together with its target.
    const move = selection.type === 'container' ? this.playback.moveOf(selection.index) : null;
    const end = move === null ? undefined : this.playback.move(move).keys.at(-1);
    const way = end ? Math.hypot(end[1] - pose.x, end[3] - pose.z) : 0;
    const scale = THREE.MathUtils.clamp(way / 60, 1, 3.4);
    // Behind the yard, buildings and trains are seen best from the land side.
    const side = pose.z > this.geometry.landside + 6 ? 1 : -1;
    return viewFrom(point, [-74 * scale, 80 * scale, side * 118 * scale], aspect);
  }

  private applyView(view: View): void {
    this.flight = null;
    this.camera.position.copy(view.position);
    this.controls.target.copy(view.target);
    this.controls.update();
    this.requestRender();
  }

  private readonly stopFlight = (): void => {
    if (this.flight) this.coverRoofs(1);
    this.flight = null;
  };

  private readonly requestRender = (): void => {
    if (this.frame === 0) this.frame = requestAnimationFrame(this.render);
  };

  private readonly render = (now: number): void => {
    this.frame = 0;
    // A long pause, for example a hidden window, must not cause a jump. Slow computers with two
    // or more pictures per second still show the right time.
    const elapsed = this.lastFrame === 0 ? 0 : Math.min((now - this.lastFrame) / 1000, 0.5);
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
      const { start, length, from, to } = this.flight;
      const progress = THREE.MathUtils.clamp((now - start) / length, 0, 1);
      const eased = THREE.MathUtils.smootherstep(progress, 0, 1);
      const before = from.position.clone().sub(from.target);
      const after = to.position.clone().sub(to.target);
      const [far, near] = [before.length(), after.length()];
      // Every moment of a zoom shrinks the distance by the same share. The target moves along
      // with it, so the place to look at stays in the picture.
      const distance = far * (near / far) ** eased;
      const share = Math.abs(far / near - 1) < 0.05 ? eased : (far - distance) / (far - near);
      const direction = before.divideScalar(far).lerp(after.divideScalar(near), eased);
      this.controls.target.lerpVectors(from.target, to.target, share);
      this.camera.position
        .copy(this.controls.target)
        .addScaledVector(direction.normalize(), distance);
      this.coverRoofs(progress);
      if (progress === 1) this.flight = null;
      this.requestRender();
    }
    // Reports "change" while the movement fades out, which requests the next frame.
    this.controls.update();
    this.placeSun();
  }

  private project(point: THREE.Vector3): { x: number; y: number } {
    this.camera.updateMatrixWorld();
    const projected = point.project(this.camera);
    return {
      x: ((projected.x + 1) / 2) * this.host.clientWidth,
      y: ((1 - projected.y) / 2) * this.host.clientHeight,
    };
  }

  /** The panels at the sides and at the top must stay readable. */
  private isCovered(x: number, y: number): boolean {
    const right =
      this.hasPanel || this.planning ? this.host.clientWidth - PANEL_WIDTH - 30 : Infinity;
    const bottom = this.host.clientHeight - BOTTOM_HEIGHT;
    return x < PANEL_WIDTH || y < TOP_HEIGHT || y > bottom || (x > right && y < 720);
  }

  private placeLabels(): void {
    for (const { group, label, shipClass } of this.ships) {
      const point = labelPoint(shipClass);
      point.y += shipClass.deck;
      point.applyMatrix4(group.matrixWorld);
      const inFront = point.clone().applyMatrix4(this.camera.matrixWorldInverse).z < 0;
      label.hidden = !group.visible || !inFront;
      if (label.hidden) continue;
      const { x, y } = this.project(point);
      label.hidden = this.isCovered(x, y);
      label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    }
    const far = this.camera.position.distanceTo(this.controls.target) > SIGN_DISTANCE;
    for (const { label, point } of this.signs) {
      const { x, y } = this.project(point.clone());
      label.hidden = !far || this.isCovered(x, y);
      if (label.hidden) continue;
      label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    }
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.host;
    if (clientWidth === 0 || clientHeight === 0) return;
    this.renderer.setSize(clientWidth, clientHeight);
    this.composer.setSize(clientWidth, clientHeight);
    this.routes.setSize(clientWidth, clientHeight);
    for (const { material } of this.edges) material.resolution.set(clientWidth, clientHeight);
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
    const picked = this.pick(event);
    if (typeof picked === 'string') this.events.onArea(picked);
    else this.events.onPick(picked);
  };

  /** What was clicked: a container or goods, a building, or nothing. The first thing counts. */
  private pick(event: PointerEvent): Selection | Area | null {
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
      ...this.storehouse.targets,
      ...this.buildings.filter((building) => building.userData.area !== this.area),
    ];
    if (this.chosen?.visible) targets.push(this.chosen);
    if (this.plates.visible) targets.push(this.plates);
    const hit = this.raycaster
      .intersectObjects(targets, true)
      .find(({ object }) => isShown(object));
    if (!hit) return this.groundAt();
    const area = this.buildings.find((building) => isPart(hit.object, building));
    if (area) return area.userData.area as Area;
    const lot = this.storehouse.lotAt(hit);
    if (lot !== null) return { type: 'lot', lot };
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

  /** From far away, the marked ground of an area counts as a part of its building. */
  private groundAt(): Area | null {
    if (this.camera.position.distanceTo(this.controls.target) < SIGN_DISTANCE) return null;
    const point = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(GROUND, point)) return null;
    const found = AREA_GROUPS.find(([area]) => {
      const [x0 = 0, x1 = 0, z0 = 0, z1 = 0] = areaGround(area, this.geometry) ?? [];
      return point.x > x0 && point.x < x1 && point.z > z0 && point.z < z1;
    });
    return found?.[0] ?? null;
  }
}

function drawnAt(pose: Pose | null): string {
  return pose ? `${pose.x} ${pose.z}` : 'away';
}

/** Areas are reached by a click on their building, or with the bar at the top. */
function isBuilding(focus: Focus): boolean {
  return 'building' in focus && focus.building === true;
}

function isPart(object: THREE.Object3D | null, parent: THREE.Object3D): boolean {
  return object !== null && (object === parent || isPart(object.parent, parent));
}

/** The raycaster also finds objects in hidden groups. */
function isShown(object: THREE.Object3D | null): boolean {
  return object === null || (object.visible && isShown(object.parent));
}

const COLORS = new Map<string, THREE.Color>();

/** The same colours are needed for thousands of containers. */
function colorOf(value: string): THREE.Color {
  const known = COLORS.get(value) ?? new THREE.Color(value);
  COLORS.set(value, known);
  return known;
}
