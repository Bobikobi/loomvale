/**
 * The painted scene behind the skill tree (public #920; the owner's picks of 28.11, hub answers `skill-tree-scene` and
 * `skill-tree-motion`): a race's own world, with its air moving: wind in grass and cloth, light that shifts, mist and cloud that drift,
 * dust in a ray, embers and fireflies that rise, stars that turn, a spark that runs along a line of the tree to a node.
 *
 * Nothing is redrawn. Each moving thing is a cut out of the picture (a patch with its position, made by trial 2's masks), moved over the
 * clean plate; a thing that cannot be cut is moved by strips. The picture and its cuts come from the picture store
 * (game/painted/skill-tree-scenes.json) and only the player's race's scene is fetched, when the tree opens. When they are missing the
 * tree is drawn as it always was.
 */
import { TREE_SCENES_BASE } from '../treelook';
import { withAlpha } from './tree-paint';

export type LayerKind = 'wind' | 'drift' | 'flicker' | 'candle' | 'light' | 'rise' | 'dust' | 'turn' | 'comet';

export interface SceneLayer {
  id: string;
  kind: LayerKind;
  /** where the patch sits on the plate, in plate pixels */
  x: number;
  y: number;
  /** the patch's file, and for a detached highlight the plate with it taken out */
  image: string;
  base: string | null;
  /** how far or how strongly it moves; the unit depends on the kind */
  amount: number;
  /** a candle's glow radius, in plate pixels */
  glow?: number;
}

export interface SceneDef {
  /** the clean plate's file */
  plate: string;
  layers: SceneLayer[];
}

export interface SceneFile {
  format: 1;
  id: string;
  scenes: Record<string, SceneDef>;
}

interface Piece extends SceneLayer {
  img: HTMLImageElement;
  baseImg: HTMLImageElement | null;
  phase: number;
}

export interface LoadedScene {
  key: string;
  plate: HTMLImageElement;
  pieces: Piece[];
}

const TAU = Math.PI * 2;
/** One clock for every screen drawn in this page, so a page drawn again after a learn goes on where the air was, with no jump. */
const T0 = typeof performance === 'undefined' ? 0 : performance.now();
/** A spark runs along the tree every this many seconds. */
export const SPARK_PERIOD = 8;

let file: Promise<SceneFile> | undefined;
const scenes = new Map<string, Promise<LoadedScene>>();

const image = (url: string): Promise<HTMLImageElement> => {
  const img = new Image();
  img.src = url;
  return img.decode().then(() => img);
};

/** The scene's file, read once. */
function sceneFile(): Promise<SceneFile> {
  file ??= fetch(`${TREE_SCENES_BASE}/scene.json`).then((r) => {
    if (!r.ok) throw new Error(`the scene file answered ${r.status}`);
    return r.json() as Promise<SceneFile>;
  });
  file.catch(() => (file = undefined));
  return file;
}

/** One scene's plate and cuts, read once; a failure is forgotten so the next opening tries again. */
export function loadScene(key: string): Promise<LoadedScene> {
  let p = scenes.get(key);
  if (!p) {
    p = sceneFile().then(async (f) => {
      const def = f.scenes[key];
      if (!def) throw new Error(`no scene ${key}`);
      const at = (n: string) => `${TREE_SCENES_BASE}/${n}`;
      const [plate, pieces] = await Promise.all([
        image(at(def.plate)),
        Promise.all(
          def.layers.map(async (l, i): Promise<Piece> => {
            const [img, baseImg] = await Promise.all([image(at(l.image)), l.base ? image(at(l.base)) : Promise.resolve(null)]);
            return { ...l, img, baseImg, phase: i * 1.618 };
          }),
        ),
      ]);
      return { key, plate, pieces };
    });
    scenes.set(key, p);
    p.catch(() => scenes.delete(key));
  }
  return p;
}

/** A candle's light: never still, a few waves that do not line up and now and then a gust that dips it. 0.2 to 1. */
export function candleLight(t: number, phase: number): number {
  const waves = 0.6 + 0.16 * Math.sin(t * 7.1 + phase) + 0.1 * Math.sin(t * 11.3 + phase * 1.7) + 0.07 * Math.sin(t * 17.9 + phase * 0.6);
  const gust = Math.max(0, Math.sin(t * 0.83 + phase * 3.1)) ** 14;
  return Math.min(1, Math.max(0.2, waves - 0.3 * gust));
}

/** The cover fit of a plate into a view (the plate fills it, centred a little above the middle, as trial 2's preview did). */
export function coverCrop(vw: number, vh: number, pw: number, ph: number): { scale: number; x: number; y: number } {
  const scale = Math.max(vw / pw, vh / ph);
  return { scale, x: (vw - pw * scale) * 0.5, y: (vh - ph * scale) * 0.52 };
}

/** A point on a path of points, a fraction of its length along. */
export function onPath(path: readonly (readonly [number, number])[], fraction: number): [number, number] {
  const legs = path.slice(1).map(([x, y], i) => Math.hypot(x - path[i]![0], y - path[i]![1]));
  let walk = Math.min(1, Math.max(0, fraction)) * legs.reduce((a, l) => a + l, 0);
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i]!;
    if (walk <= leg || i === legs.length - 1) {
      const t = leg > 0 ? Math.min(1, walk / leg) : 0;
      return [path[i]![0] + (path[i + 1]![0] - path[i]![0]) * t, path[i]![1] + (path[i + 1]![1] - path[i]![1]) * t];
    }
    walk -= leg;
  }
  return [path[0]![0], path[0]![1]];
}

/** A soft warm disc, drawn once, that a candle's glow stretches. */
function glowSprite(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,190,110,1)');
  grad.addColorStop(0.35, 'rgba(255,140,60,0.45)');
  grad.addColorStop(1, 'rgba(255,100,30,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return c;
}

export interface SceneRun {
  /** the view changed size: lay the plate again */
  resize(): void;
  /** the line a spark follows, in the spark canvas's own pixels, or undefined for none */
  setPath(path: readonly (readonly [number, number])[] | undefined, colour: string): void;
}

/**
 * Starts a scene in a host that holds two canvases (the plate and the moving cuts) and a third for the spark. It stops by itself when the
 * host leaves the page, so a page drawn again simply starts its own.
 */
export function runScene(host: HTMLElement, plateCanvas: HTMLCanvasElement, effectsCanvas: HTMLCanvasElement, sparkCanvas: HTMLCanvasElement, scene: LoadedScene, shade: string): SceneRun {
  const still = plateCanvas.getContext('2d', { alpha: false })!;
  const fx = effectsCanvas.getContext('2d')!;
  const sp = sparkCanvas.getContext('2d')!;
  const glow = scene.pieces.some((p) => p.kind === 'candle') ? glowSprite() : undefined;
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let crop = { scale: 1, x: 0, y: 0 };
  let w = 0;
  let h = 0;
  let path: readonly (readonly [number, number])[] | undefined;
  let spark = '#ffffff';
  let sparkDirty = false;

  const lay = () => {
    const f = Math.min(window.devicePixelRatio || 1, 1.5);
    w = Math.max(1, Math.round(host.clientWidth * f));
    h = Math.max(1, Math.round(host.clientHeight * f));
    for (const c of [plateCanvas, effectsCanvas]) {
      if (c.width !== w) c.width = w;
      if (c.height !== h) c.height = h;
    }
    crop = coverCrop(w, h, scene.plate.width, scene.plate.height);
    still.setTransform(crop.scale, 0, 0, crop.scale, crop.x, crop.y);
    still.drawImage(scene.plate, 0, 0);
    // a cut that is lifted off the picture (a firefly, a star, a falling star, a mote) leaves its place bare while it moves
    if (!calm) for (const p of scene.pieces) if (p.baseImg) still.drawImage(p.baseImg, p.x, p.y);
    // a gentle darkening, deepest behind the tree's middle, so the graph reads on any part of any scene
    still.setTransform(1, 0, 0, 1, 0, 0);
    const g = still.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.12, w / 2, h / 2, Math.max(w, h) * 0.72);
    g.addColorStop(0, withAlpha(shade, 0.5));
    g.addColorStop(1, withAlpha(shade, 0.12));
    still.fillStyle = g;
    still.fillRect(0, 0, w, h);
  };
  lay();

  const wind = (p: Piece, t: number) => {
    // a few horizontal strips keep the top fixed and move the tips
    const strip = 16;
    for (let row = 0; row < p.img.height; row += strip) {
      const hh = Math.min(strip, p.img.height - row);
      const fall = row / p.img.height;
      const envelope = p.id === 'grass' ? (1 - fall) ** 2 : p.id === 'warp-threads' ? Math.sin(Math.PI * fall) : fall * fall;
      const offset = p.amount * envelope * Math.sin(t * 1.32 - fall * 1.5 + p.phase);
      fx.drawImage(p.img, 0, row, p.img.width, hh, p.x + offset, p.y + row, p.img.width, hh);
    }
  };
  const put = (p: Piece, dx = 0, dy = 0, alpha = 1) => {
    fx.globalAlpha = Math.max(0, Math.min(1, alpha));
    fx.drawImage(p.img, p.x + dx, p.y + dy);
  };

  const paint = (t: number, pulse: number) => {
    fx.setTransform(1, 0, 0, 1, 0, 0);
    fx.clearRect(0, 0, w, h);
    fx.setTransform(crop.scale, 0, 0, crop.scale, crop.x, crop.y);
    fx.globalCompositeOperation = 'source-over';
    for (const p of scene.pieces) {
      if (p.kind === 'wind') wind(p, t);
      else if (p.kind === 'drift') {
        put(p, p.amount * Math.sin(t * 0.25 + p.phase), 2.6 * Math.cos(t * 0.26 + p.phase), 0.72);
      }
    }
    fx.globalCompositeOperation = 'lighter';
    for (const p of scene.pieces) {
      const k = p.kind;
      if (k === 'flicker') {
        const f = 0.5 + 0.28 * Math.sin(t * (5.8 + p.phase / 4) + p.phase) + 0.16 * Math.sin(t * 12.7 + p.phase * 2.6);
        put(p, Math.sin(t * 5.3 + p.phase) * 0.35, 0, f * p.amount);
      } else if (k === 'candle') {
        // the flame itself stays where it was painted, only its light lives: the glow breathes round it and the wood, wax and cloth near it
        const f = candleLight(t, p.phase);
        put(p, 0, 0, (0.2 + 0.5 * f) * p.amount);
        if (glow) {
          const r = (p.glow ?? 140) * (0.9 + 0.14 * f);
          fx.globalAlpha = Math.min(1, 0.55 * f * (0.5 + p.amount));
          fx.drawImage(glow, p.x + p.img.width / 2 - r, p.y + p.img.height * 0.6 - r, r * 2, r * 2);
        }
      } else if (k === 'light') {
        put(p, 13 * Math.sin(t * 0.37), 0, p.amount * (0.5 + 0.5 * Math.sin(t * 0.55)));
      } else if (k === 'rise' || k === 'dust') {
        const age = (t / (k === 'rise' ? 5.4 : 8.5) + p.phase / 8) % 1;
        const opacity = (k === 'rise' ? 0.98 : 0.67) * Math.sin(Math.PI * age) ** 2;
        put(p, (k === 'rise' ? 17 : 8) * Math.sin(age * TAU + p.phase), -age * p.amount, opacity);
      } else if (k === 'turn') {
        // the stars turn slowly about a point high in the sky
        fx.save();
        fx.translate(845, 112);
        fx.rotate(Math.sin(t * 0.065) * p.amount);
        fx.translate(-845, -112);
        put(p, 0, 0, 0.93);
        fx.restore();
      } else if (k === 'comet' && pulse > 0.94 && pulse < 2.05) {
        const age = (pulse - 0.94) / 1.11;
        put(p, -age * p.amount, age * p.amount * 0.46, Math.sin(age * Math.PI) ** 1.5);
      }
    }
    fx.globalAlpha = 1;
    fx.globalCompositeOperation = 'source-over';
  };

  /** The spark: a bright head and a short tail run along the path, then a ring where it lands. */
  const paintSpark = (pulse: number) => {
    const live = path !== undefined && path.length > 1 && pulse < 1.9;
    if (!live && !sparkDirty) return;
    sp.setTransform(1, 0, 0, 1, 0, 0);
    sp.clearRect(0, 0, sparkCanvas.width, sparkCanvas.height);
    sparkDirty = false;
    if (!live || !path) return;
    sparkDirty = true;
    const progress = Math.min(1, pulse / 1.34);
    const gain = Math.min(1, progress * 9, (1.9 - pulse) * 3);
    for (let dot = 8; dot >= 0; dot--) {
      const [x, y] = onPath(path, Math.max(0, progress - (0.06 * dot) / 8));
      sp.beginPath();
      sp.shadowBlur = dot === 0 ? 12 : 0;
      sp.shadowColor = spark;
      sp.globalAlpha = (1 - dot / 9) * gain;
      sp.fillStyle = spark;
      sp.arc(x, y, 2.2 * (1 - dot / 12), 0, TAU);
      sp.fill();
    }
    sp.shadowBlur = 0;
    sp.globalAlpha = 1;
    if (progress === 1) {
      const [x, y] = path[path.length - 1]!;
      const age = (pulse - 1.34) / 0.56;
      sp.beginPath();
      sp.strokeStyle = spark;
      sp.globalAlpha = Math.max(0, 0.56 * (1 - age));
      sp.arc(x, y, 12 + age * 14, 0, TAU);
      sp.stroke();
      sp.globalAlpha = 1;
    }
  };

  let last = 0;
  let painted = 0;
  let slow = 16;
  const tick = (now: number) => {
    if (!host.isConnected) return;
    const t = (now - T0) / 1000;
    const pulse = (t + 5) % SPARK_PERIOD;
    // the screen's own rate: a slow wind and a candle read the same at 30 a second; a device whose frames run long paints the scene less often,
    // and one that crawls (software drawing, a very weak phone) lets it rest between long gaps, so the scene never takes the frames the rest of
    // the game needs (the motion keeps its time, only its steps get fewer)
    if (last > 0) slow = slow * 0.9 + Math.min(now - last, 2000) * 0.1;
    last = now;
    const crawling = slow > 120;
    const gap = crawling ? slow * 8 : slow > 40 ? 100 : slow > 24 ? 66 : 30;
    if (!calm && now - painted >= gap) {
      painted = now;
      paint(t, pulse);
    }
    if (!crawling && !calm) paintSpark(pulse);
    else if (sparkDirty) {
      sp.setTransform(1, 0, 0, 1, 0, 0);
      sp.clearRect(0, 0, sparkCanvas.width, sparkCanvas.height);
      sparkDirty = false;
    }
    requestAnimationFrame(tick);
  };
  // a page that asks for calm keeps the plate and no motion
  requestAnimationFrame(tick);
  return {
    resize: lay,
    setPath(next, colour) {
      path = next;
      spark = colour;
    },
  };
}
