import * as THREE from 'three';

function canvasTexture(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Small, repeatable random numbers, so that textures always look the same. */
function randomizer(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

export type ContainerStyle = 'steel' | 'reefer';

const SIZE = 1024;
/** Areas of the container texture: x, y, width and height in pixels. */
const AREAS = {
  side: [0, 0, 1024, 320],
  roof: [0, 320, 1024, 320],
  door: [0, 640, 384, 384],
  front: [400, 640, 384, 384],
} as const;
type Area = keyof typeof AREAS;

/** A container whose faces use their own part of the texture. The door is at the end in +z. */
export function containerGeometry(
  width: number,
  height: number,
  length: number,
): THREE.BoxGeometry {
  const geometry = new THREE.BoxGeometry(width, height, length);
  const uv = geometry.getAttribute('uv');
  const faces: Area[] = ['side', 'side', 'roof', 'roof', 'door', 'front'];
  faces.forEach((area, face) => {
    const [x, y, w, h] = AREAS[area];
    for (let corner = face * 4; corner < face * 4 + 4; corner += 1) {
      const across = area === 'roof' ? uv.getY(corner) : uv.getX(corner);
      const up = area === 'roof' ? uv.getX(corner) : uv.getY(corner);
      // One pixel of distance keeps neighbouring areas from showing at the edges.
      uv.setXY(corner, (x + 1 + across * (w - 2)) / SIZE, 1 - (y + 1 + (1 - up) * (h - 2)) / SIZE);
    }
  });
  return geometry;
}

export interface ContainerSurface {
  /** Brightness, multiplied with the colour of each container. */
  map: THREE.CanvasTexture;
  /** Ribs, frame and locks as bumps. */
  normalMap: THREE.DataTexture;
}

/** Paints the brightness and the height of all faces at the same time. */
export function containerSurface(length: number, style: ContainerStyle): ContainerSurface {
  const height = document.createElement('canvas');
  height.width = SIZE;
  height.height = SIZE;
  const bump = height.getContext('2d', { willReadFrequently: true });
  if (!bump) throw new Error('2D canvas is not available');
  bump.fillStyle = '#808080';
  bump.fillRect(0, 0, SIZE, SIZE);

  const map = canvasTexture(SIZE, SIZE, (paint) => {
    const random = randomizer(Math.round(length * 100) + (style === 'reefer' ? 7 : 3));
    const fill = (tone: number, level: number, x: number, y: number, w: number, h: number) => {
      paint.fillStyle = `rgb(${tone} ${tone} ${tone})`;
      paint.fillRect(x, y, w, h);
      bump.fillStyle = `rgb(${level} ${level} ${level})`;
      bump.fillRect(x, y, w, h);
    };
    const ribs = (area: Area, pitch: number) => {
      const [x, y, w, h] = AREAS[area];
      fill(228, 128, x, y, w, h);
      for (let at = x + 16; at < x + w - 16; at += pitch) {
        for (const [target, high, low] of [
          [paint, 232, 150],
          [bump, 150, 60],
        ] as const) {
          const slope = target.createLinearGradient(at, 0, at + pitch, 0);
          const color = (value: number) => `rgb(${value} ${value} ${value})`;
          slope.addColorStop(0, color(high));
          slope.addColorStop(0.3, color(high));
          slope.addColorStop(0.5, color(low));
          slope.addColorStop(0.8, color(low));
          slope.addColorStop(1, color(high));
          target.fillStyle = slope;
          target.fillRect(at, y, Math.min(pitch, x + w - 16 - at), h);
        }
      }
    };
    /** Outer frame with the corner castings that cranes grip. */
    const frame = (area: Area, thickness: number, casting: number) => {
      const [x, y, w, h] = AREAS[area];
      fill(250, 190, x, y, w, thickness);
      fill(205, 190, x, y + h - thickness, w, thickness);
      fill(245, 190, x, y, casting, h);
      fill(245, 190, x + w - casting, y, casting, h);
      for (const left of [x, x + w - casting]) {
        for (const upper of [y, y + h - casting * 1.4]) {
          fill(255, 220, left, upper, casting, casting * 1.4);
          fill(
            40,
            20,
            left + casting * 0.28,
            upper + casting * 0.35,
            casting * 0.44,
            casting * 0.7,
          );
        }
      }
    };

    const pitch = (SIZE * 0.29) / length;
    if (style === 'steel') {
      ribs('side', pitch);
      ribs('roof', pitch);
      ribs('front', 34);
    } else {
      // Refrigerated containers have smooth walls and a cooling unit in front.
      for (const area of ['side', 'roof', 'front'] as const) {
        const [x, y, w, h] = AREAS[area];
        fill(244, 128, x, y, w, h);
        for (let at = x + 60; area !== 'front' && at < x + w; at += pitch * 3)
          fill(222, 112, at, y, 2, h);
      }
      const [x, y] = AREAS.front;
      fill(200, 90, x + 40, y + 40, 304, 304);
      fill(236, 150, x + 52, y + 190, 280, 142);
      for (const left of [70, 210]) {
        for (const [radius, tone] of [
          [52, 60],
          [40, 105],
          [12, 190],
        ] as const) {
          paint.fillStyle = `rgb(${tone} ${tone} ${tone})`;
          paint.beginPath();
          paint.arc(x + left + 52, y + 112, radius, 0, Math.PI * 2);
          paint.fill();
        }
      }
      for (let row = 0; row < 6; row += 1) fill(120, 80, x + 70, y + 210 + row * 18, 150, 8);
      fill(70, 80, x + 250, y + 214, 62, 40);
    }
    frame('side', 14, 18);
    frame('roof', 16, 20);
    frame('front', 20, 26);

    // Door: two wings with locking bars and hinges.
    {
      const [x, y, w, h] = AREAS.door;
      fill(226, 128, x, y, w, h);
      for (const wing of [0, 1]) {
        const left = x + 28 + wing * 166;
        for (let row = 0; row < 5; row += 1) fill(200, 96, left + 8, y + 34 + row * 66, 146, 42);
        for (const bar of [44, 112]) {
          fill(255, 235, left + bar, y + 16, 9, h - 32);
          fill(120, 60, left + bar + 9, y + 16, 4, h - 32);
          fill(255, 240, left + bar - 14, y + 236, 38, 10);
        }
        for (let hinge = 0; hinge < 4; hinge += 1) {
          fill(140, 220, wing === 0 ? left - 6 : left + 152, y + 40 + hinge * 90, 12, 20);
        }
      }
      fill(60, 30, x + w / 2 - 2, y + 14, 4, h - 28);
      frame('door', 18, 26);
    }

    // Marking: owner code of the invented terminal.
    const [x, y, w, h] = AREAS.side;
    paint.save();
    paint.translate(x + w, y);
    // Letters keep their shape on short and on long containers.
    paint.scale(SIZE / length / (h / 2.59), 1);
    paint.fillStyle = style === 'steel' ? 'rgb(255 255 255 / 85%)' : 'rgb(60 70 90 / 85%)';
    paint.font = "800 118px 'Segoe UI', system-ui, sans-serif";
    paint.textAlign = 'right';
    paint.textBaseline = 'middle';
    paint.fillText('KW', -70, h * 0.4);
    paint.restore();

    // Dirt runs down from the roof and collects at the bottom.
    for (let i = 0; i < 90; i += 1) {
      const left = random() * w;
      const long = h * (0.2 + random() * 0.6);
      const streak = paint.createLinearGradient(0, y + 14, 0, y + 14 + long);
      streak.addColorStop(0, `rgb(30 32 38 / ${8 + random() * 14}%)`);
      streak.addColorStop(1, 'rgb(30 32 38 / 0%)');
      paint.fillStyle = streak;
      paint.fillRect(left, y + 14, 2 + random() * 7, long);
    }
    for (const area of ['side', 'front', 'door'] as const) {
      const [ax, ay, aw, ah] = AREAS[area];
      const shade = paint.createLinearGradient(0, ay, 0, ay + ah);
      shade.addColorStop(0.55, 'rgb(12 15 22 / 0%)');
      shade.addColorStop(1, 'rgb(12 15 22 / 45%)');
      paint.fillStyle = shade;
      paint.fillRect(ax, ay, aw, ah);
    }
  });
  return { map, normalMap: normalsFrom(bump.getImageData(0, 0, SIZE, SIZE), 2.2) };
}

/** Turns a picture of heights into directions, which the light needs for bumps. */
function normalsFrom(image: ImageData, strength: number): THREE.DataTexture {
  const { width, height, data } = image;
  const result = new Uint8Array(width * height * 4);
  const level = (x: number, y: number) =>
    (data[
      (Math.min(Math.max(y, 0), height - 1) * width + Math.min(Math.max(x, 0), width - 1)) * 4
    ] ?? 0) / 255;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = (level(x - 1, y) - level(x + 1, y)) * strength;
      const dy = (level(x, y + 1) - level(x, y - 1)) * strength;
      const size = Math.hypot(dx, dy, 1);
      // Data textures start at the bottom, canvases at the top.
      const index = ((height - 1 - y) * width + x) * 4;
      result[index] = (dx / size + 1) * 127.5;
      result[index + 1] = (dy / size + 1) * 127.5;
      result[index + 2] = (1 / size + 1) * 127.5;
      result[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(result, width, height);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Concrete with joints, stains and tyre marks. */
export function concreteTexture(width: number, depth: number): THREE.CanvasTexture {
  const size = 2048;
  return canvasTexture(size, size, (context) => {
    const random = randomizer(11);
    context.fillStyle = '#c4c4c4';
    context.fillRect(0, 0, size, size);
    const [slabX, slabY] = [(size / width) * 9, (size / depth) * 9];
    for (let x = 0; x < size; x += slabX) {
      for (let y = 0; y < size; y += slabY) {
        const tone = 190 + random() * 20;
        context.fillStyle = `rgb(${tone} ${tone} ${tone})`;
        context.fillRect(x + 0.7, y + 0.7, slabX - 1.4, slabY - 1.4);
      }
    }
    for (let i = 0; i < 500; i += 1) {
      const [x, y, radius] = [random() * size, random() * size, 6 + random() * 50];
      const stain = context.createRadialGradient(x, y, 0, x, y, radius);
      stain.addColorStop(0, `rgb(40 44 52 / ${4 + random() * 14}%)`);
      stain.addColorStop(1, 'rgb(40 44 52 / 0%)');
      context.fillStyle = stain;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    // Tyre marks along the driving lanes at the quay. The upper edge of the picture is the land side.
    context.lineWidth = 2;
    for (let i = 0; i < 70; i += 1) {
      const y = size - ((14 + random() * 30) / depth) * size;
      const x = random() * size;
      context.strokeStyle = `rgb(25 28 34 / ${8 + random() * 16}%)`;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + 200 + random() * 700, y + random() * 6 - 3);
      context.stroke();
    }
  });
}

/** Soft round light. */
export function haloTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 128, (context) => {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgb(255 255 255 / 90%)');
    gradient.addColorStop(0.4, 'rgb(255 255 255 / 30%)');
    gradient.addColorStop(1, 'rgb(255 255 255 / 0%)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  });
}

/** Name of a ship for both sides of its hull. */
export function nameTexture(name: string): THREE.CanvasTexture {
  return canvasTexture(1024, 128, (context) => {
    context.fillStyle = '#ffffff';
    context.font = "800 104px 'Segoe UI', system-ui, sans-serif";
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    // Long names get a smaller font, so they are never cut off.
    const width = context.measureText(name.toUpperCase()).width;
    const scale = Math.min(1, 1000 / width);
    context.translate(512, 68);
    context.scale(scale, scale);
    context.fillText(name.toUpperCase(), 0, 0);
  });
}

export function labelTexture(text: string, color: string): THREE.CanvasTexture {
  return canvasTexture(128, 128, (context) => {
    context.fillStyle = color;
    context.font = "700 104px 'Segoe UI', system-ui, sans-serif";
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, 64, 70);
  });
}

/** Repeating waves for the water surface. */
export function waveTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const turn = (Math.PI * 2) / size;
  const waves = [
    [2, 1, 1],
    [-1, 3, 0.8],
    [4, -3, 0.5],
    [5, 6, 0.35],
    [-9, 4, 0.25],
  ] as const;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let dx = 0;
      let dy = 0;
      for (const [kx, ky, height] of waves) {
        const slope = Math.cos((x * kx + y * ky) * turn + kx) * height;
        dx += (slope * kx) / 6;
        dy += (slope * ky) / 6;
      }
      const index = (y * size + x) * 4;
      data[index] = 128 + dx * 60;
      data[index + 1] = 128 + dy * 60;
      data[index + 2] = 255;
      data[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
