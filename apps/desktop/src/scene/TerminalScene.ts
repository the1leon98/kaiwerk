import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  baysOf,
  isUrgent,
  type Container,
  type Selection,
  type Slot,
  type TerminalSnapshot,
} from '../model';
import type { Theme } from '../preferences';
import {
  blockCenterX,
  blockWidth,
  CONTAINER,
  PITCH,
  slotPoint,
  YARD_START,
  yardSize,
} from './positions';

export interface Layers {
  free: boolean;
  problems: boolean;
}

export type Focus =
  | { type: 'overview' | 'top' | 'quay' }
  | { type: 'block'; block: number }
  | { type: 'selection'; selection: Selection };

const PALETTES = {
  light: {
    sky: '#e4e6e9',
    water: '#b4b9c1',
    ground: '#dcdee1',
    pad: '#cbced2',
    steel: '#4b4e55',
    label: '#17181a',
    containers: ['#ffffff', '#f0f1f2', '#dfe1e4', '#c3c6cb', '#8f939a'],
    free: ['#c3d9f8', '#8fb9f5', '#5595f2', '#1c6be0'],
    selected: '#f56a00',
    problem: '#dc2435',
    ambient: 1.7,
    sun: 2.4,
  },
  dark: {
    sky: '#0f1012',
    water: '#050506',
    ground: '#1b1c1f',
    pad: '#242629',
    steel: '#8b8f97',
    label: '#d5d7db',
    containers: ['#7d8188', '#6b6f76', '#5b5e65', '#4a4d53', '#3a3d42'],
    free: ['#2b3f5e', '#2f5590', '#3572c9', '#4a95ff'],
    selected: '#ff8a2b',
    problem: '#ff4757',
    ambient: 1.5,
    sun: 2.2,
  },
} as const;

type Palette = (typeof PALETTES)[Theme];

/** Height of the thin plate that marks a free position. */
const PLATE = 0.18;
const FLIGHT_MS = 700;

/**
 * Draws the terminal. It renders only when something changes, so the graphics card
 * rests while nobody moves the view.
 */
export class TerminalScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, 1, 2, 3000);
  private readonly controls: OrbitControls;
  private readonly observer: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly sun = new THREE.DirectionalLight('#ffffff', 1);
  private readonly ambient = new THREE.HemisphereLight('#ffffff', '#9a9da3', 1);
  private readonly materials = {
    water: new THREE.MeshStandardMaterial({ roughness: 1 }),
    ground: new THREE.MeshStandardMaterial({ roughness: 1 }),
    pad: new THREE.MeshStandardMaterial({ roughness: 1 }),
    steel: new THREE.MeshStandardMaterial({ roughness: 0.7 }),
    container: new THREE.MeshStandardMaterial({ roughness: 0.75 }),
    free: new THREE.MeshBasicMaterial(),
    marker: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthTest: false }),
    outline: new THREE.LineBasicMaterial({ depthTest: false }),
  };
  private readonly labels: {
    mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    text: string;
  }[] = [];
  private readonly boxes: { mesh: THREE.InstancedMesh; containers: Container[] }[] = [];
  private readonly plates: THREE.InstancedMesh;
  private readonly marker = new THREE.Group();
  private palette: Palette = PALETTES.light;
  private layers: Layers = { free: true, problems: false };
  private frame = 0;
  private flight: { start: number; from: View; to: View } | null = null;
  private pointerStart: { x: number; y: number } | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly snapshot: TerminalSnapshot,
    private readonly onPick: (selection: Selection | null) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    host.append(this.renderer.domElement);

    this.materials.container.map = containerTexture();
    this.addLight();
    this.addGround();
    this.addCranes();
    for (const size of ['twenty', 'forty'] as const) this.addContainers(size);
    this.plates = this.addFreeSlots();
    this.addMarker();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 15;
    this.controls.maxDistance = 900;
    this.controls.maxPolarAngle = Math.PI * 0.48;
    this.controls.zoomToCursor = true;
    this.controls.addEventListener('change', this.requestRender);
    this.controls.addEventListener('start', this.cancelFlight);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointerup', this.handlePointerUp);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.applyView(this.viewFor({ type: 'overview' }));
  }

  setTheme(theme: Theme): void {
    this.palette = PALETTES[theme];
    const { palette, materials } = this;
    this.scene.background = new THREE.Color(palette.sky);
    this.scene.fog = new THREE.Fog(palette.sky, 700, 1800);
    materials.water.color.set(palette.water);
    materials.ground.color.set(palette.ground);
    materials.pad.color.set(palette.pad);
    materials.steel.color.set(palette.steel);
    materials.marker.color.set(palette.selected);
    materials.outline.color.set(palette.selected);
    this.ambient.intensity = palette.ambient;
    this.sun.intensity = palette.sun;
    for (const { mesh, text } of this.labels) {
      mesh.material.map?.dispose();
      mesh.material.map = labelTexture(text, palette.label);
      mesh.material.needsUpdate = true;
    }
    this.colorFreeSlots();
    this.colorContainers();
  }

  setLayers(layers: Layers): void {
    this.layers = layers;
    this.plates.visible = layers.free;
    this.colorContainers();
  }

  setSelection(selection: Selection | null): void {
    const target = selection && this.locate(selection);
    this.marker.visible = target !== null;
    if (target) {
      const { slot, bays } = target;
      const point = slotPoint(this.snapshot.layout, slot, bays);
      const length = bays === 2 ? CONTAINER.forty : CONTAINER.twenty;
      this.marker.position.set(point.x, point.y + CONTAINER.height / 2, point.z);
      this.marker.scale.set(CONTAINER.width + 0.1, CONTAINER.height + 0.1, length + 0.1);
    }
    this.requestRender();
  }

  focusOn(focus: Focus): void {
    const to = this.viewFor(focus);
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
    const target = this.locate(selection);
    if (!target) return null;
    const point = slotPoint(this.snapshot.layout, target.slot, target.bays);
    const height = selection.type === 'free' ? PLATE : CONTAINER.height;
    this.camera.updateMatrixWorld();
    const projected = new THREE.Vector3(point.x, point.y + height, point.z).project(this.camera);
    return {
      x: ((projected.x + 1) / 2) * this.host.clientWidth,
      y: ((1 - projected.y) / 2) * this.host.clientHeight,
    };
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
        object.geometry.dispose();
      }
      if (object instanceof THREE.InstancedMesh) object.dispose();
    });
    for (const { mesh } of this.labels) {
      mesh.material.map?.dispose();
      mesh.material.dispose();
    }
    this.materials.container.map?.dispose();
    for (const material of Object.values(this.materials)) material.dispose();
    this.sun.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // --- Building the scene -------------------------------------------------------------------

  private addLight(): void {
    const { width, depth } = yardSize(this.snapshot.layout);
    const center = YARD_START + depth / 2;
    this.sun.position.set(width * 0.5, 230, center - depth * 0.55);
    this.sun.target.position.set(0, 0, center);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.12;
    const reach = Math.max(width, depth) * 0.72;
    Object.assign(this.sun.shadow.camera, {
      left: -reach,
      right: reach,
      top: reach,
      bottom: -reach,
      near: 10,
      far: 900,
    });
    this.scene.add(this.sun, this.sun.target, this.ambient);
  }

  private addGround(): void {
    const { layout } = this.snapshot;
    const { depth } = yardSize(layout);
    const { water, ground, pad } = this.materials;
    this.addBox(water, [4000, 1, 2000], [0, -6, -1000]);
    this.addBox(ground, [4000, 8, 2000], [0, -4, 1000]);
    layout.blocks.forEach((block, index) => {
      const x = blockCenterX(layout, index);
      const width = blockWidth(layout, index);
      const length = block.bays * PITCH.bay;
      this.addBox(pad, [width + 1.5, 0.1, length + 1.5], [x, 0.02, YARD_START + length / 2]);

      for (const z of [YARD_START - 12, YARD_START + depth + 12]) {
        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(16, 16),
          new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
        );
        mesh.rotation.set(-Math.PI / 2, 0, Math.PI);
        mesh.position.set(x, 0.15, z);
        this.labels.push({ mesh, text: block.name });
        this.scene.add(mesh);
      }
    });
  }

  private addCranes(): void {
    const { layout } = this.snapshot;
    const { width } = yardSize(layout);
    const { steel } = this.materials;
    for (let i = 0; i < layout.quayCranes; i += 1) {
      const x = ((i + 0.5) / layout.quayCranes - 0.5) * width;
      for (const side of [-9, 9]) {
        for (const z of [4, 30]) this.addBox(steel, [1.4, 42, 1.4], [x + side, 21, z]);
        this.addBox(steel, [1.4, 1.6, 27], [x + side, 14, 17]);
      }
      for (const z of [4, 30]) this.addBox(steel, [19, 1.8, 1.4], [x, 40, z]);
      // Boom over the water, tower and stays.
      for (const side of [-2.6, 2.6]) this.addBox(steel, [1, 2, 100], [x + side, 42, -12]);
      this.addBox(steel, [6, 22, 1.2], [x, 53, 4]);
      this.addBox(steel, [9, 5, 11], [x, 45.5, 27]);
      this.addBeam([x, 63, 4], [x, 43, -55]);
      this.addBeam([x, 63, 4], [x, 43, 34]);
    }
    layout.blocks.forEach((block, index) => {
      const x = blockCenterX(layout, index);
      const half = blockWidth(layout, index) / 2 + 2.4;
      const top = (block.tiers + 1) * PITCH.tier + 2.5;
      const length = block.bays * PITCH.bay;
      const z = YARD_START + length * (0.2 + 0.6 * ((index * 0.37) % 1));
      for (const side of [-half, half]) {
        this.addBox(steel, [0.35, 0.3, length + 24], [x + side, 0.1, YARD_START + length / 2]);
        for (const offset of [-4, 4])
          this.addBox(steel, [0.8, top, 0.8], [x + side, top / 2, z + offset]);
        this.addBox(steel, [0.9, 1, 10], [x + side, 0.9, z]);
      }
      for (const offset of [-4, 4])
        this.addBox(steel, [half * 2 + 2, 1.5, 0.9], [x, top, z + offset]);
      this.addBox(steel, [4, 1.6, 9], [x + half * 0.3, top + 1.5, z]);
    });
  }

  private addBox(
    material: THREE.Material,
    size: [number, number, number],
    position: [number, number, number],
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position);
    mesh.castShadow = material === this.materials.steel;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  private addBeam(from: [number, number, number], to: [number, number, number]): void {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const mesh = this.addBox(this.materials.steel, [0.5, 0.5, start.distanceTo(end)], from);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.lookAt(end);
  }

  private addContainers(size: Container['size']): void {
    const containers = this.snapshot.containers.filter((container) => container.size === size);
    const geometry = new THREE.BoxGeometry(CONTAINER.width, CONTAINER.height, CONTAINER[size]);
    const mesh = new THREE.InstancedMesh(geometry, this.materials.container, containers.length);
    const matrix = new THREE.Matrix4();
    containers.forEach((container, index) => {
      const point = slotPoint(this.snapshot.layout, container.slot, baysOf(container));
      matrix.setPosition(point.x, point.y + CONTAINER.height / 2 + 0.08, point.z);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.boxes.push({ mesh, containers });
    this.scene.add(mesh);
  }

  private addFreeSlots(): THREE.InstancedMesh {
    const { layout, freeSlots } = this.snapshot;
    const geometry = new THREE.BoxGeometry(CONTAINER.width * 0.72, PLATE, CONTAINER.twenty * 0.86);
    const mesh = new THREE.InstancedMesh(geometry, this.materials.free, freeSlots.length);
    const matrix = new THREE.Matrix4();
    freeSlots.forEach((slot, index) => {
      const point = slotPoint(layout, slot, 1);
      matrix.setPosition(point.x, point.y + PLATE / 2 + 0.1, point.z);
      mesh.setMatrixAt(index, matrix);
    });
    this.scene.add(mesh);
    return mesh;
  }

  private addMarker(): void {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const fill = new THREE.Mesh(box, this.materials.marker);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), this.materials.outline);
    fill.renderOrder = 1;
    edges.renderOrder = 2;
    this.marker.add(fill, edges);
    this.marker.visible = false;
    this.scene.add(this.marker);
  }

  /** The more tiers are still free in a stack, the stronger the colour. */
  private colorFreeSlots(): void {
    const { layout, freeSlots } = this.snapshot;
    const shades = this.palette.free.map((value) => new THREE.Color(value));
    freeSlots.forEach((slot, index) => {
      const tiers = layout.blocks[slot.block]?.tiers ?? 1;
      const share = (tiers - slot.tier) / tiers;
      const shade = shades[Math.ceil(share * shades.length) - 1];
      if (shade) this.plates.setColorAt(index, shade);
    });
    if (this.plates.instanceColor) this.plates.instanceColor.needsUpdate = true;
  }

  private colorContainers(): void {
    const { palette } = this;
    const greys = palette.containers.map((value) => new THREE.Color(value));
    const problem = new THREE.Color(palette.problem);
    for (const { mesh, containers } of this.boxes) {
      containers.forEach((container, index) => {
        const grey = greys[Number(container.id.slice(4, 10)) % greys.length] ?? problem;
        const marked = this.layers.problems && isUrgent(container);
        mesh.setColorAt(index, marked ? problem : grey);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  // --- View ---------------------------------------------------------------------------------

  private locate(selection: Selection): { slot: Slot; bays: number } | null {
    if (selection.type === 'free') return { slot: selection.slot, bays: 1 };
    const container = this.snapshot.containers.find((item) => item.id === selection.id);
    return container ? { slot: container.slot, bays: baysOf(container) } : null;
  }

  private viewFor(focus: Focus): View {
    const { layout } = this.snapshot;
    const { width, depth } = yardSize(layout);
    const center = new THREE.Vector3(0, 0, YARD_START + depth / 2);
    // Step back far enough for narrow windows.
    const fit = Math.max(1, 1.55 / this.camera.aspect);
    const from = (target: THREE.Vector3, x: number, y: number, z: number): View => ({
      target,
      position: target.clone().add(new THREE.Vector3(x, y, z)),
    });
    switch (focus.type) {
      case 'overview':
        return from(center.setZ(center.z - 30), width * 0.5 * fit, 260 * fit, -depth * 1.2 * fit);
      case 'top':
        return from(center, 0, 430 * fit, -1);
      case 'quay':
        return from(center.setZ(YARD_START + 30), 0, 75 * fit, -210 * fit);
      case 'block': {
        const block = layout.blocks[focus.block];
        const length = (block?.bays ?? 0) * PITCH.bay;
        const target = new THREE.Vector3(
          blockCenterX(layout, focus.block),
          0,
          YARD_START + length / 2,
        );
        return from(target, 70 * fit, 105 * fit, -length * 0.62 * fit);
      }
      case 'selection': {
        const place = this.locate(focus.selection);
        if (!place)
          return { position: this.camera.position.clone(), target: this.controls.target.clone() };
        const point = slotPoint(layout, place.slot, place.bays);
        return from(new THREE.Vector3(point.x, point.y, point.z), 26, 34, -40);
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

  private readonly cancelFlight = (): void => {
    this.flight = null;
  };

  private readonly requestRender = (): void => {
    if (this.frame === 0) this.frame = requestAnimationFrame(this.render);
  };

  private readonly render = (now: number): void => {
    this.frame = 0;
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
    this.renderer.render(this.scene, this.camera);
  };

  private resize(): void {
    const { clientWidth, clientHeight } = this.host;
    if (clientWidth === 0 || clientHeight === 0) return;
    this.renderer.setSize(clientWidth, clientHeight);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  // --- Picking ------------------------------------------------------------------------------

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.pointerStart = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const start = this.pointerStart;
    this.pointerStart = null;
    // A longer movement rotates the view and is not a click.
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return;
    this.host.focus({ preventScroll: true });
    this.onPick(this.pick(event));
  };

  private pick(event: PointerEvent): Selection | null {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      1 - ((event.clientY - bounds.top) / bounds.height) * 2,
    );
    this.raycaster.setFromCamera(pointer, this.camera);
    const targets: THREE.Object3D[] = this.boxes.map(({ mesh }) => mesh);
    if (this.plates.visible) targets.push(this.plates);
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    if (hit?.instanceId === undefined) return null;
    if (hit.object === this.plates) {
      const slot = this.snapshot.freeSlots[hit.instanceId];
      return slot ? { type: 'free', slot } : null;
    }
    const container = this.boxes.find(({ mesh }) => mesh === hit.object)?.containers[
      hit.instanceId
    ];
    return container ? { type: 'container', id: container.id } : null;
  }
}

interface View {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

/** Grey ribs and a darker frame, multiplied with the colour of each container. */
function containerTexture(): THREE.CanvasTexture {
  const { canvas, context } = createCanvas(256, 128);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, 256, 128);
  context.fillStyle = '#dedede';
  for (let x = 8; x < 248; x += 12) context.fillRect(x, 8, 5, 112);
  context.strokeStyle = '#8c8c8c';
  context.lineWidth = 8;
  context.strokeRect(2, 2, 252, 124);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function labelTexture(text: string, color: string): THREE.CanvasTexture {
  const { canvas, context } = createCanvas(128, 128);
  context.fillStyle = color;
  context.font = "700 104px 'Segoe UI', system-ui, sans-serif";
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, 64, 70);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  return { canvas, context };
}
