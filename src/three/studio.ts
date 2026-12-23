import {
  BackSide, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, NoToneMapping, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, Quaternion, Scene, ShadowMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3, WebGLRenderer, type BufferGeometry, type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { productById, type MaterialId, type ProductId } from '../engine/catalog';
import { arrange, measure, MODELS, type Dims, type Mat, type Part, type Side } from './furniture';

export interface Look {
  id: ProductId;
  material?: MaterialId;
  size?: string;
  qty?: number;
  /** Доля готовности. Без неё предмет собран целиком. */
  progress?: number;
}
/** Свободное место для предмета, в пикселях от краёв сцены. */
export interface Pad { t: number; r: number; b: number; l: number }
export interface Label { text: string; x: number; y: number }

const TONES: Record<MaterialId, [light: string, dark: string]> = { oak: ['#D9AE78', '#B98247'], walnut: ['#8A5A3A', '#5A3521'], ash: ['#EAD9BC', '#CDB38A'] };
const SOLID: Partial<Record<Mat, [color: string, rough: number, metal?: number]>> = {
  steel: ['#1C1D20', 0.4, 0.4], white: ['#F4F1EA', 0.4], cream: ['#F0EADD', 0.55], red: ['#D6452B', 0.5], yellow: ['#F6C445', 0.5], blue: ['#1F4FD8', 0.6], green: ['#24685A', 0.65],
  fabric: ['#F2EBDD', 0.95], greenFabric: ['#24685A', 0.95], blueFabric: ['#2B57C9', 0.95], whiteFabric: ['#F9F7F2', 0.92],
};
const HALF = Math.atan(18 / 62);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const rad = (v: number) => (v * Math.PI) / 180;

/** Пружина: помнит скорость, поэтому движение можно прервать в любой момент. */
class Spring {
  target: number;
  velocity = 0;
  delay = 0;
  value: number;
  private k: number;
  private c: number;
  constructor(value: number, k = 90, damping = 0.85) {
    this.value = this.target = value;
    this.k = k;
    this.c = 2 * damping * Math.sqrt(k);
  }
  to(v: number, delay = 0) {
    if (v !== this.target) this.delay = delay;
    this.target = v;
  }
  jump(v: number) {
    this.value = this.target = v;
    this.velocity = this.delay = 0;
  }
  step(dt: number) {
    if (this.delay > 0) {
      this.delay -= dt;
      return true;
    }
    for (let left = dt; left > 0; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.velocity += ((this.target - this.value) * this.k - this.velocity * this.c) * h;
      this.value += this.velocity * h;
    }
    if (Math.abs(this.target - this.value) < 5e-4 && Math.abs(this.velocity) < 5e-3) {
      this.value = this.target;
      this.velocity = 0;
      return false;
    }
    return true;
  }
}

const NOISE = /* glsl */ `
varying vec3 vGrain; varying float vSide;
uniform vec3 uLightA, uDarkA, uLightB, uDarkB; uniform float uFront;
float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * n3(p); p = p * 2.03 + 7.1; a *= .5; } return s; }`;

interface Seat { part: Part; geometry: BufferGeometry; key: string; at: Spring }
interface Copy { root: Group; meshes: Mesh[]; ghosts: Mesh[]; grow: Spring; x: Spring; y: Spring }
interface Piece { id: ProductId; seats: Seat[]; copies: Copy[]; root: Group }

/** Одна студия на всю страницу: холст переезжает туда, где сейчас нужен предмет. Кадр рисуется, только пока что-то движется. */
class Studio {
  readonly canvas = document.createElement('canvas');
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(30, 1, 0.1, 60);
  private world = new Group();
  private key = new DirectionalLight('#fff4e6', 2.3);
  private top = new DirectionalLight('#ffffff', 0.55);
  private shade = new ShadowMaterial({ color: '#000', opacity: 0.36 });
  private mats = new Map<Mat, Material>();
  private ghost = new MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.17, depthWrite: false });
  private ruler: MeshBasicMaterial;
  private lines: Mesh[] = [];
  private piece: Piece | null = null;
  private look: Look | null = null;
  private sides: Side[] = [];
  private dims = [new Spring(1, 70, 0.72), new Spring(1, 70, 0.72), new Spring(1, 70, 0.72)];
  private reach = new Spring(1, 40, 1);
  private ruled = new Spring(0, 60, 1);
  private front = new Spring(1, 16, 1);
  private turn = new Spring(0, 30, 0.95);
  private tilt = new Spring(0, 40, 1);
  private swayX = new Spring(0, 24, 1);
  private swayY = new Spring(0, 24, 1);
  private tone = { uLightA: { value: new Color() }, uDarkA: { value: new Color() }, uLightB: { value: new Color() }, uDarkB: { value: new Color() }, uFront: { value: 1 } };
  private wood: MaterialId | null = null;
  private bounce = new HemisphereLight('#000', '#fff', 0.9);
  private pad: Pad = { t: 0, r: 0, b: 0, l: 0 };
  private size = [0, 0];
  private host: HTMLElement | null = null;
  private frame = 0;
  private last = 0;
  private dragging = false;
  private seen = true;
  private watch = new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; if (this.seen) this.wake(); });
  private fit = new ResizeObserver(() => this.resize());
  private report: ((labels: Label[]) => void) | null = null;

  constructor() {
    this.renderer = new WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, failIfMajorPerformanceCaveat: true, powerPreference: 'high-performance' });
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.ruler = new MeshBasicMaterial({ color: '#fff', transparent: true });
    // Детали описаны в осях, где Z смотрит вверх
    this.world.rotation.x = -Math.PI / 2;
    this.scene.add(this.world, this.bounce);
    for (const [light, map, radius] of [[this.key, 2048, 7], [this.top, 1024, 14]] as const) {
      light.castShadow = true;
      light.shadow.mapSize.set(map, map);
      light.shadow.radius = radius;
      light.shadow.bias = -0.0005;
      light.shadow.normalBias = 0.02;
      this.scene.add(light, light.target);
    }
    const floor = new Mesh(new PlaneGeometry(60, 60), this.shade);
    floor.receiveShadow = true;
    this.world.add(floor);
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.addEventListener('webglcontextrestored', () => this.wake());
    this.drag();
  }

  private material(m: Mat): Material {
    const old = this.mats.get(m);
    if (old) return old;
    let made: MeshStandardMaterial;
    if (m === 'woodX' || m === 'woodZ') {
      made = new MeshStandardMaterial({ roughness: 0.46 });
      // На торцах волокна идут вглубь детали, иначе бок комода покрылся бы пятнами
      const stretch = m === 'woodX' ? '(abs(normal.x) > .7 ? vec3(7., .5, 7.) : vec3(.5, 7., 7.))' : 'vec3(7., 7., .5)';
      made.customProgramCacheKey = () => m;
      made.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, this.tone);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrain; varying float vSide;').replace('#include <project_vertex>', `#include <project_vertex>\nvGrain = (position + modelMatrix[3].xyz * .37) * ${stretch} * 3.2;\nvSide = (modelMatrix * vec4(transformed, 1.)).x;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`).replace('#include <color_fragment>', /* glsl */ `
          vec3 g = vGrain + .8 * vec3(n3(vGrain * 1.3), n3(vGrain * 1.3 + 9.), n3(vGrain * 1.3 + 21.));
          float grain = smoothstep(.26, .68, fbm(g));
          float pore = smoothstep(.62, .8, n3(vGrain * vec3(${m === 'woodX' ? '1.6, 6., 6.' : '6., 6., 1.6'})));
          float wave = smoothstep(uFront - .25, uFront + .25, vSide);
          vec3 light = mix(uLightB, uLightA, wave), dark = mix(uDarkB, uDarkA, wave);
          diffuseColor.rgb = mix(dark, light, grain) * (1. - .13 * pore);`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness + .14 * (1. - grain);');
      };
    } else {
      const [color, roughness, metalness = 0] = SOLID[m]!;
      made = new MeshStandardMaterial({ color, roughness, metalness });
      if (roughness > 0.9) {
        made.customProgramCacheKey = () => 'fabric';
        made.onBeforeCompile = (s) => {
          Object.assign(s.uniforms, this.tone);
          s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrain; varying float vSide;').replace('#include <project_vertex>', '#include <project_vertex>\nvGrain = position; vSide = 0.;');
          // Буклированная ткань: мелкие петли чуть наклоняют нормаль
          s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`).replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
            vec3 q = vGrain * 95.; float fade = clamp(1.6 - fwidth(q.x) - fwidth(q.y), 0., 1.);
            normal = normalize(normal + fade * .34 * (vec3(n3(q), n3(q + 31.), n3(q + 57.)) - .5));`);
        };
      }
    }
    this.mats.set(m, made);
    return made;
  }

  private shape(p: Part): BufferGeometry {
    if (p.k === 'box') return new RoundedBoxGeometry(...p.s, p.soft ? 5 : 2, Math.min(p.r, ...p.s.map((v) => v * 0.499)));
    if (p.k === 'ring') return new TorusGeometry(p.r, p.t, 10, 64);
    if (p.k === 'rod') return new CylinderGeometry(p.r2 ?? p.r, p.r, new Vector3(...p.b).distanceTo(new Vector3(...p.a)), 20).rotateX(Math.PI / 2);
    const { r, r2 = r, h, round = 0.005 } = p;
    const b = Math.min(round, r * 0.6, r2 * 0.6, h * 0.45);
    const pts = [new Vector2(0, -h / 2), new Vector2(r - b * 1.05, -h / 2)];
    for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * (Math.PI / 2); pts.push(new Vector2(r - b + Math.cos(a) * b, -h / 2 + b + Math.sin(a) * b)); }
    for (let i = 0; i <= 6; i++) { const a = (i / 6) * (Math.PI / 2); pts.push(new Vector2(r2 - b + Math.cos(a) * b, h / 2 - b + Math.sin(a) * b)); }
    pts.push(new Vector2(r2 - b * 1.05, h / 2), new Vector2(0, h / 2));
    return new LatheGeometry(pts, 56).rotateX(Math.PI / 2);
  }

  private pose(p: Part, mesh: Mesh, lift: number) {
    if (p.k === 'rod') {
      const [a, b] = [new Vector3(...p.a), new Vector3(...p.b)];
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), b.sub(a).normalize()));
    } else {
      mesh.position.set(...p.c);
      if (p.k !== 'ring' && p.rot) mesh.rotation.set(...p.rot);
    }
    mesh.position.z += lift;
  }

  /** Новый вид предмета. Меняется только то, что действительно другое: порода перекрашивается волной, размер растягивается. */
  show(look: Look) {
    const still = calm();
    const same = this.piece?.id === look.id;
    const { dims, sides } = measure(look.id, look.size);
    const spec = MODELS[look.id];
    const before = this.look;
    this.look = look;
    this.sides = sides;

    const wood = look.material ?? 'oak';
    if (wood !== this.wood) {
      const [light, dark] = TONES[wood];
      if (!this.wood || !same || still) {
        this.tone.uLightA.value.set(light); this.tone.uDarkA.value.set(dark);
        this.front.jump(-6);
      } else {
        this.tone.uLightA.value.copy(this.tone.uLightB.value); this.tone.uDarkA.value.copy(this.tone.uDarkB.value);
        this.front.jump(-2.4);
        this.front.to(3);
      }
      this.tone.uLightB.value.set(light); this.tone.uDarkB.value.set(dark);
      if (!same || still) this.front.jump(6);
      this.wood = wood;
    }
    this.dims.forEach((s, i) => (same && !still ? s.to(dims[i]) : s.jump(dims[i])));
    const spots = arrange(look.qty ?? 1, dims);
    const wide = Math.max(...spots.map(([x]) => Math.abs(x))) * 2 + dims[0];
    const deep = Math.max(...spots.map(([, y]) => Math.abs(y))) * 2 + dims[1];
    const far = (w: number, d: number, h: number) => Math.hypot(w, d * 0.8, h * 0.9);
    const reach = Math.max(0.86, far(wide, deep, dims[2]) / far(...spec.dims));
    if (same && !still) this.reach.to(reach ** 0.94); else this.reach.jump(reach ** 0.94);
    if (still) this.ruled.jump(sides.length ? 1 : 0);
    else this.ruled.to(sides.length ? 1 : 0, same ? 0.15 : 0.9);

    if (!same) {
      this.clear();
      const parts = spec.build(dims);
      const piece: Piece = { id: look.id, root: new Group(), copies: [], seats: parts.map((part) => ({ part, geometry: this.shape(part), key: JSON.stringify(part), at: new Spring(still ? 1 : 0, 130, 0.7) })) };
      this.piece = piece;
      this.world.add(piece.root);
      this.light(look.id);
      this.turn.jump(still ? 0 : -0.55);
      this.turn.to(0);
      this.tilt.to(0);
    }
    this.seat(before, same, still);
    this.place(spots, still, same);
    this.wake();
  }

  private seat(before: Look | null, same: boolean, still: boolean) {
    const { seats } = this.piece!;
    const p = this.look!.progress;
    const n = p === undefined ? seats.length : Math.max(p > 0 ? 1 : 0, Math.floor(p * seats.length));
    seats.forEach((s, i) => {
      const on = i < n ? 1 : 0;
      if (still) s.at.jump(on);
      else s.at.to(on, same ? (before?.progress !== p ? i * 0.03 : 0) : 0.05 + (i / seats.length) * 0.55);
    });
  }

  private place(spots: [number, number][], still: boolean, same: boolean) {
    const piece = this.piece!;
    while (piece.copies.length > spots.length) piece.root.remove(piece.copies.pop()!.root);
    spots.forEach(([x, y], i) => {
      let c = piece.copies[i];
      if (!c) {
        const root = new Group();
        const meshes = piece.seats.map((s) => {
          const mesh = new Mesh(s.geometry, this.material(s.part.m));
          mesh.castShadow = mesh.receiveShadow = true;
          return mesh;
        });
        const ghosts = piece.seats.map((s) => new Mesh(s.geometry, this.ghost));
        root.add(...meshes, ...ghosts);
        c = { root, meshes, ghosts, grow: new Spring(still || !same ? 1 : 0, 110, 0.68), x: new Spring(x, 70, 0.8), y: new Spring(y, 70, 0.8) };
        c.grow.to(1, i * 0.06);
        piece.copies.push(c);
        piece.root.add(root);
      }
      if (still) { c.x.jump(x); c.y.jump(y); } else { c.x.to(x); c.y.to(y); }
    });
  }

  private clear() {
    if (!this.piece) return;
    this.piece.seats.forEach((s) => s.geometry.dispose());
    this.world.remove(this.piece.root);
    this.piece = null;
  }

  /** Пол цвета фона подсвечивает предмет снизу, тень темнее того же цвета. */
  private light(id: ProductId) {
    const { color, dark } = productById(id);
    this.bounce.groundColor.set(color);
    this.shade.color.set(color).multiplyScalar(0.1);
    this.shade.opacity = dark ? 0.62 : 0.5;
    this.ruler.color.set(dark ? '#ffffff' : '#14151a');
  }

  /** Свет и шейдеры готовятся заранее и в фоне. Иначе первая же смена предмета остановила бы страницу на секунду. */
  async warm() {
    const room = new Scene();
    room.add(new Mesh(new SphereGeometry(12, 24, 16), new MeshBasicMaterial({ color: new Color(0.5, 0.5, 0.5), side: BackSide })));
    for (const [x, y, z, w, h, power, tint] of [[-6, 7, 3, 5, 4, 3.4, '#fff8ee'], [7, 4, 5, 6, 5, 1.1, '#fff'], [1, 3, -8, 12, 1, 1.6, '#fff']] as const) {
      const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(power) }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      room.add(m);
    }
    const pm = new PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(room, 0.03).texture;
    this.scene.environmentIntensity = 0.74;
    pm.dispose();
    room.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as Material).dispose(); } });

    const all = new Group();
    const speck = new PlaneGeometry(0.01, 0.01);
    for (const m of ['woodX', 'woodZ', 'fabric', ...Object.keys(SOLID)] as Mat[]) all.add(new Mesh(speck, this.material(m)));
    all.add(new Mesh(speck, this.ghost), new Mesh(speck, this.ruler));
    all.children.forEach((m) => { m.castShadow = m.receiveShadow = true; });
    this.scene.add(all);
    await this.renderer.compileAsync(this.scene, this.camera);
    // Один невидимый кадр: карты теней тоже должны быть готовы
    this.renderer.setSize(32, 32, false);
    this.renderer.render(this.scene, this.camera);
    this.scene.remove(all);
    speck.dispose();
    return this;
  }

  attach(host: HTMLElement, pad: Pad, report: (l: Label[]) => void) {
    this.detach(this.host);
    this.host = host;
    this.report = report;
    this.pad = pad;
    host.append(this.canvas);
    this.watch.observe(host);
    this.fit.observe(host);
    this.seen = true;
    this.resize();
  }
  detach(host: HTMLElement | null) {
    if (!host || host !== this.host) return;
    this.watch.disconnect();
    this.fit.disconnect();
    this.canvas.remove();
    this.host = this.report = null;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
  setPad(pad: Pad) {
    this.pad = pad;
    this.wake();
  }
  private resize() {
    if (!this.host) return;
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.size = [w, h];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, w < 700 ? 2 : 1.75));
    this.renderer.setSize(w, h, false);
    this.draw();
    this.wake();
  }

  /** Поворот пальцем или мышью. Вертикальный жест на телефоне остаётся прокруткой. */
  private drag() {
    let x = 0;
    let y = 0;
    const el = this.canvas;
    el.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      [x, y] = [e.clientX, e.clientY];
      el.setPointerCapture(e.pointerId);
      this.host?.classList.add('is-turning');
    });
    el.addEventListener('pointermove', (e) => {
      if (this.dragging) {
        const dx = (e.clientX - x) * 0.0085;
        this.turn.jump(this.turn.value - dx);
        if (e.pointerType === 'mouse') this.tilt.jump(Math.min(0.55, Math.max(-0.18, this.tilt.value + (e.clientY - y) * 0.004)));
        this.turn.velocity = -dx * 60;
        [x, y] = [e.clientX, e.clientY];
        this.wake();
      } else if (e.pointerType === 'mouse' && !calm()) {
        const r = el.getBoundingClientRect();
        this.swayX.to(((e.clientX - r.left) / r.width - 0.5) * -0.16);
        this.swayY.to(((e.clientY - r.top) / r.height - 0.5) * 0.07);
        this.wake();
      }
    });
    const end = () => {
      if (!this.dragging) return;
      this.dragging = false;
      this.host?.classList.remove('is-turning');
      // Предмет докручивается по инерции и возвращается к ближайшему целому обороту
      const v = Math.max(-6, Math.min(6, this.turn.velocity));
      this.turn.velocity = v;
      const full = Math.PI * 2;
      this.turn.to(Math.round((this.turn.value + v * 0.25) / full) * full);
      this.tilt.to(0);
      this.wake();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', () => { this.swayX.to(0); this.swayY.to(0); this.wake(); });
  }
  nudge(by: number) {
    this.turn.to(this.turn.target + by);
    this.wake();
  }

  wake() {
    if (this.frame || !this.host || !this.look) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.tick);
  }
  private tick = (t: number) => {
    this.frame = 0;
    if (!this.host || !this.seen) return;
    const dt = this.last ? Math.min(0.05, (t - this.last) / 1000) : 1 / 60;
    this.last = t;
    let moving = this.dragging;
    const live = (s: Spring) => { if (s.step(dt)) moving = true; };
    this.dims.forEach(live);
    [this.reach, this.ruled, this.front, this.swayX, this.swayY].forEach(live);
    if (!this.dragging) { live(this.turn); live(this.tilt); }
    this.piece?.seats.forEach((s) => live(s.at));
    this.piece?.copies.forEach((c) => { live(c.grow); live(c.x); live(c.y); });
    this.draw();
    if (moving) this.frame = requestAnimationFrame(this.tick);
  };

  private draw() {
    const { piece, look } = this;
    if (!piece || !look || !this.size[0]) return;
    const spec = MODELS[look.id];
    const dims = this.dims.map((s) => s.value) as Dims;
    const ghosts = look.progress !== undefined;
    spec.build(dims).forEach((part, i) => {
      const s = piece.seats[i];
      if (!s) return;
      const key = JSON.stringify(part);
      if (key !== s.key) {
        s.geometry.dispose();
        s.geometry = this.shape(part);
        s.key = key;
        s.part = part;
        piece.copies.forEach((c) => { c.meshes[i].geometry = c.ghosts[i].geometry = s.geometry; });
      }
      const at = s.at.value;
      piece.copies.forEach((c) => {
        const mesh = c.meshes[i];
        mesh.visible = at > 0.02;
        this.pose(part, mesh, (1 - at) * 0.5);
        mesh.scale.setScalar(Math.min(1, 0.35 + at * 0.65 + Math.max(0, at - 1) * 0.2));
        const ghost = c.ghosts[i];
        ghost.visible = ghosts && at < 0.5;
        if (ghost.visible) this.pose(part, ghost, 0);
      });
    });
    piece.copies.forEach((c) => {
      c.root.position.set(c.x.value, c.y.value, 0);
      c.root.scale.setScalar(Math.max(0.001, c.grow.value));
    });
    this.tone.uFront.value = this.front.value;

    const [W, H] = this.size;
    const { t, r, b, l } = this.pad;
    const [sw, sh] = [Math.max(60, W - l - r), Math.max(60, H - t - b)];
    const [fw, fh] = (look.qty ?? 1) > 1 ? [0.96, 0.8] : spec.fill;
    const box = Math.min(sw / fw, sh / fh);
    const dist = spec.dist * 1.2 * this.reach.value;
    const az = rad(spec.az) + this.turn.value + this.swayX.value;
    const el = Math.max(0.03, rad(spec.el) + this.tilt.value + this.swayY.value);
    const aim = new Vector3(0, dims[2] * spec.aim, 0);
    this.camera.position.set(dist * Math.sin(az) * Math.cos(el), aim.y + dist * Math.sin(el), dist * Math.cos(az) * Math.cos(el));
    this.camera.lookAt(aim);
    this.camera.fov = (2 * Math.atan((Math.tan(HALF) * H) / box) * 180) / Math.PI;
    this.camera.aspect = W / H;
    this.camera.setViewOffset(W, H, W / 2 - (l + sw / 2), H / 2 - (t + sh / 2), W, H);
    this.camera.updateMatrixWorld();

    // Свет стоит относительно зрителя: тень всегда падает в одну сторону, как бы ни вертели предмет
    const k = (spec.dist / 3) * this.reach.value;
    const side = new Vector3(-3.2, 4.2, 2.2).multiplyScalar(k);
    this.key.position.copy(side).add(aim);
    this.key.target.position.copy(aim);
    this.top.position.set(0.3 * k, 6 * k, 0.4 * k);
    this.top.target.position.set(0, 0, 0);
    for (const light of [this.key, this.top]) {
      const c = light.shadow.camera;
      const s = 2 * k;
      if (c.right !== s) { c.left = c.bottom = -s; c.right = c.top = s; c.near = 0.5; c.far = 14 * k; c.updateProjectionMatrix(); }
      light.target.updateMatrixWorld();
    }
    this.rule(dims, piece);
    this.renderer.render(this.scene, this.camera);
  }

  /** Размерные линии с подписями: то, что клиент назвал в письме, видно прямо на предмете. */
  private rule([w, d, h]: Dims, piece: Piece) {
    const show = this.ruled.value;
    const labels: Label[] = [];
    this.lines.forEach((m) => (m.visible = false));
    if (show > 0.02 && this.sides.length) {
      const near = piece.copies.reduce((a, c) => (c.y.value - c.x.value * 0.4 < a.y.value - a.x.value * 0.4 ? c : a), piece.copies[0]);
      const [ox, oy] = [near.x.value, near.y.value];
      const z = 0.012;
      let used = 0;
      const line = (a: Vector3, b: Vector3) => {
        const m = (this.lines[used] ??= (() => { const x = new Mesh(new CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2), this.ruler); this.world.add(x); return x; })());
        used++;
        m.visible = true;
        const dir = b.clone().sub(a);
        const t = 0.0042 * this.reach.value * (MODELS[piece.id].dist / 3);
        m.scale.set(t, t, dir.length());
        m.position.copy(a).add(b).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), dir.normalize());
      };
      for (const { side, text } of this.sides) {
        const gap = 0.16;
        const [a, b, tick] = side === 'w'
          ? [new Vector3(ox - w / 2, oy - d / 2 - gap, z), new Vector3(ox + w / 2, oy - d / 2 - gap, z), new Vector3(0, 0.05, 0)]
          : side === 'd'
            ? [new Vector3(ox + w / 2 + gap, oy - d / 2, z), new Vector3(ox + w / 2 + gap, oy + d / 2, z), new Vector3(0.05, 0, 0)]
            : [new Vector3(ox + w / 2 + gap, oy - d / 2, 0), new Vector3(ox + w / 2 + gap, oy - d / 2, h), new Vector3(0.05, 0, 0)];
        const mid = a.clone().add(b).multiplyScalar(0.5);
        const [p, q] = [mid.clone().lerp(a, show), mid.clone().lerp(b, show)];
        line(p, q);
        line(p.clone().sub(tick), p.clone().add(tick));
        line(q.clone().sub(tick), q.clone().add(tick));
        if (show > 0.6) {
          const v = this.world.localToWorld(mid.clone()).project(this.camera);
          labels.push({ text, x: ((v.x + 1) / 2) * this.size[0], y: ((1 - v.y) / 2) * this.size[1] });
        }
      }
    }
    this.report?.(labels);
  }
}

/** Студия создаётся один раз. null означает, что видеокарта недоступна и остаётся готовая картинка. */
export async function openStudio(): Promise<Studio | null> {
  try {
    return await new Studio().warm();
  } catch {
    return null;
  }
}
export type { Studio };
