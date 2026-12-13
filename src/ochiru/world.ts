/**
 * The 3D world: a night-time shrine path lined with torii gates, stone
 * lanterns and cedars, and the low-poly yokai that drift along it.
 *
 * Rendered N64-style: a ~240-line framebuffer, heavy distance fog, simple
 * Lambert shading, small blurry textures, and a final pass that quantises to
 * 16-bit colour with ordered dithering. The canvas is then upscaled by CSS.
 */
import * as THREE from "three";

const FOG = 0x1a1430;
const LOW_HEIGHT = 240;
export const ENEMY_KINDS = ["chochin", "kasa", "wisp", "mask"] as const;
export type EnemyKind = (typeof ENEMY_KINDS)[number];

const rand = (a = 0, b = 1) => a + Math.random() * (b - a);

// Textures ---------------------------------------------------------------------

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, repeat = 1) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.magFilter = THREE.LinearFilter; // N64 textures were bilinear-filtered: soft, not crunchy
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

const speckle = (g: CanvasRenderingContext2D, s: number, base: string, colors: string[], n: number, size = 2) => {
  g.fillStyle = base;
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[i % colors.length];
    g.fillRect(Math.floor(rand(0, s)), Math.floor(rand(0, s)), size, size);
  }
};

function stoneTexture() {
  return canvasTexture(64, (g, s) => {
    speckle(g, s, "#6d6878", ["#5e596a", "#7b7787", "#57525f"], 500);
    g.strokeStyle = "#3b3744";
    g.lineWidth = 2;
    // Flagstones: two rows of offset slabs.
    for (let row = 0; row < 2; row++) {
      const y = row * 32;
      g.strokeRect(0, y, s, 32);
      const off = row ? 20 : 8;
      g.beginPath();
      g.moveTo(off, y);
      g.lineTo(off, y + 32);
      g.moveTo(off + 30, y);
      g.lineTo(off + 30, y + 32);
      g.stroke();
    }
  });
}

function grassTexture() {
  return canvasTexture(64, (g, s) => speckle(g, s, "#1f3a26", ["#284a2f", "#17301e", "#2f5536", "#1a2a1c"], 900), 1);
}

function lanternTexture() {
  return canvasTexture(32, (g, s) => {
    g.fillStyle = "#d8402c";
    g.fillRect(0, 0, s, s);
    g.fillStyle = "#b02a1c";
    for (let y = 2; y < s; y += 5) g.fillRect(0, y, s, 1); // paper ribs
    g.fillStyle = "#1b1418";
    g.fillRect(0, 0, s, 4);
    g.fillRect(0, s - 4, s, 4);
  });
}

// Models -----------------------------------------------------------------------

const lambert = (color: number, opts: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

function torii() {
  const g = new THREE.Group();
  const red = lambert(0xc8371e);
  const black = lambert(0x1c1418);
  const pillar = new THREE.CylinderGeometry(0.16, 0.2, 4.2, 6);
  g.add(mesh(pillar, red, -2.6, 2.1, 0), mesh(pillar, red, 2.6, 2.1, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.3, 6), black, -2.6, 0.15, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.3, 6), black, 2.6, 0.15, 0));
  g.add(mesh(new THREE.BoxGeometry(6.0, 0.22, 0.28), red, 0, 3.4, 0)); // nuki
  g.add(mesh(new THREE.BoxGeometry(6.8, 0.26, 0.4), red, 0, 4.15, 0)); // shimaki
  const kasagi = mesh(new THREE.BoxGeometry(7.4, 0.24, 0.5), black, 0, 4.4, 0);
  g.add(kasagi);
  // Upturned ends of the top beam.
  const tip = new THREE.BoxGeometry(0.7, 0.24, 0.5);
  const l = mesh(tip, black, -3.75, 4.52, 0);
  l.rotation.z = 0.35;
  const r = mesh(tip, black, 3.75, 4.52, 0);
  r.rotation.z = -0.35;
  g.add(l, r);
  g.add(mesh(new THREE.BoxGeometry(0.18, 0.75, 0.12), black, 0, 3.78, 0.05)); // gakuzuka
  return g;
}

function stoneLantern(glow: THREE.Material) {
  const g = new THREE.Group();
  const stone = lambert(0x8a8794);
  g.add(mesh(new THREE.BoxGeometry(0.6, 0.2, 0.6), stone, 0, 0.1, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.8, 6), stone, 0, 0.6, 0));
  g.add(mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), stone, 0, 1.05, 0));
  g.add(mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), glow, 0, 1.28, 0));
  const roof = mesh(new THREE.ConeGeometry(0.5, 0.35, 4), stone, 0, 1.62, 0);
  roof.rotation.y = Math.PI / 4;
  g.add(roof);
  g.add(mesh(new THREE.OctahedronGeometry(0.08, 0), stone, 0, 1.84, 0));
  return g;
}

function cedar() {
  const g = new THREE.Group();
  const h = rand(5, 9);
  const green = lambert(new THREE.Color().setHSL(rand(0.36, 0.42), 0.35, rand(0.1, 0.16)).getHex());
  g.add(mesh(new THREE.CylinderGeometry(0.15, 0.25, h * 0.4, 5), lambert(0x3a2a22), 0, h * 0.2, 0));
  for (let i = 0; i < 3; i++) {
    const r = (1.3 - i * 0.3) * rand(0.9, 1.2);
    g.add(mesh(new THREE.ConeGeometry(r, h * 0.45, 6), green, 0, h * (0.35 + i * 0.2), 0));
  }
  g.rotation.y = rand(0, Math.PI);
  return g;
}

/** Hit-flash and colour info for an enemy model. */
export interface EnemyModel extends THREE.Group {
  userData: {
    kind: EnemyKind;
    mats: THREE.MeshLambertMaterial[];
    height: number;
    labelY: number;
    phase: number;
    flashT?: number;
  };
}

function eye(white: THREE.Material, pupil: THREE.Material, r: number) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(r, 7, 5), white));
  g.add(mesh(new THREE.SphereGeometry(r * 0.45, 6, 4), pupil, 0, 0, r * 0.7));
  return g;
}

function makeEnemy(kind: EnemyKind, tex: { lantern: THREE.Texture }, golden = false): EnemyModel {
  const g = new THREE.Group() as EnemyModel;
  const white = lambert(0xf4f0e6, { emissive: 0x222222 });
  const pupil = lambert(0x120c10);
  const tongue = lambert(0xe2607a);
  const mats: THREE.MeshLambertMaterial[] = [white, pupil, tongue];
  let height = 1.6;
  let labelY = 1.0;

  if (kind === "chochin") {
    const paper = lambert(0xffffff, { map: tex.lantern, emissive: 0x5a1408 });
    const cap = lambert(0x1b1418);
    mats.push(paper, cap);
    g.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 8), paper));
    g.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 8), cap, 0, 0.52, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 8), cap, 0, -0.52, 0));
    const e = eye(white, pupil, 0.16);
    e.position.set(0.05, 0.15, 0.36);
    g.add(e);
    const t = mesh(new THREE.BoxGeometry(0.16, 0.5, 0.06), tongue, 0, -0.32, 0.43);
    t.rotation.x = 0.35;
    g.add(t);
    height = 1.7;
    labelY = 0.95;
  } else if (kind === "kasa") {
    const paper = lambert(0x7b4fa8);
    const wood = lambert(0x8a6a3a);
    mats.push(paper, wood);
    g.add(mesh(new THREE.ConeGeometry(0.75, 0.85, 8), paper, 0, 0.35, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 4), wood, 0, -0.45, 0));
    g.add(mesh(new THREE.BoxGeometry(0.22, 0.06, 0.34), wood, 0, -0.88, 0.04));
    const e = eye(white, pupil, 0.15);
    e.position.set(0, 0.3, 0.44);
    g.add(e);
    const t = mesh(new THREE.BoxGeometry(0.14, 0.42, 0.05), tongue, 0, 0.0, 0.52);
    t.rotation.x = 0.5;
    g.add(t);
    height = 1.45;
    labelY = 1.05;
  } else if (kind === "wisp") {
    // A golden wisp is a lucky spirit that grants a life.
    const fire = golden ? lambert(0xffd36b, { emissive: 0xc08010 }) : lambert(0x6fd8ff, { emissive: 0x2a7fd0 });
    const core = golden ? lambert(0xfffbe8, { emissive: 0xffe9a0 }) : lambert(0xe8fbff, { emissive: 0x9fdcff });
    mats.push(fire, core);
    g.add(mesh(new THREE.IcosahedronGeometry(0.38, 0), fire));
    g.add(mesh(new THREE.IcosahedronGeometry(0.2, 0), core, 0, 0, 0.22));
    const tail = mesh(new THREE.ConeGeometry(0.26, 0.9, 5), fire, 0, 0.55, -0.15);
    tail.rotation.x = -0.5;
    g.add(tail);
    for (const x of [-0.12, 0.12]) g.add(mesh(new THREE.SphereGeometry(0.06, 5, 4), pupil, x, 0.05, 0.36));
    height = 1.9;
    labelY = 0.9;
  } else {
    const red = lambert(0xb8262a);
    const horn = lambert(0xe8d9a8);
    const gold = lambert(0xf2c14e, { emissive: 0x4a3008 });
    mats.push(red, horn, gold);
    g.add(mesh(new THREE.BoxGeometry(0.8, 0.9, 0.35), red));
    g.add(mesh(new THREE.BoxGeometry(0.9, 0.18, 0.4), red, 0, 0.32, 0.03)); // brow
    for (const x of [-0.26, 0.26]) {
      const h = mesh(new THREE.ConeGeometry(0.1, 0.45, 5), horn, x, 0.62, 0);
      h.rotation.z = -x * 0.9;
      g.add(h);
      g.add(mesh(new THREE.BoxGeometry(0.2, 0.12, 0.05), gold, x * 0.85, 0.12, 0.19));
    }
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.14, 0.05), pupil, 0, -0.25, 0.19));
    for (const x of [-0.18, 0, 0.18]) g.add(mesh(new THREE.BoxGeometry(0.08, 0.1, 0.06), white, x, -0.2, 0.2));
    height = 1.75;
    labelY = 1.0;
  }

  const scale = 1.5;
  g.scale.setScalar(scale);
  g.userData = { kind, mats, height, labelY: labelY * scale, phase: rand(0, Math.PI * 2) };
  return g;
}

// Effects ----------------------------------------------------------------------

interface Shard {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
}

interface Tracer {
  line: THREE.Line;
  life: number;
}

// Post-processing: 16-bit colour with 4x4 ordered dither.
const POST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const POST_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float flash;
  uniform vec3 flashColor;
  varying vec2 vUv;
  float b2(vec2 p) { return mod(2.0 * p.x + 3.0 * p.y, 4.0); }
  float bayer4(vec2 p) {
    p = floor(mod(p, 4.0));
    return 4.0 * b2(mod(p, 2.0)) + b2(floor(p / 2.0));
  }
  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    c = pow(max(c, 0.0), vec3(1.0 / 2.2));          // linear -> display
    vec2 d = vUv - 0.5;
    c *= 1.0 - dot(d, d) * 0.9;                      // soft vignette
    c = mix(c, flashColor, flash * (0.25 + dot(d, d) * 1.6));
    float t = (bayer4(gl_FragCoord.xy) + 0.5) / 16.0 - 0.5;
    c = floor(c * 31.0 + t + 0.5) / 31.0;            // 5 bits per channel
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 4 / 3, 0.1, 80);

  private target: THREE.WebGLRenderTarget;
  private post: THREE.ShaderMaterial;
  private postScene = new THREE.Scene();
  private postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  private ground: THREE.Mesh;
  private path: THREE.Mesh;
  private grassTex: THREE.Texture;
  private stoneTex: THREE.Texture;
  private props: { obj: THREE.Object3D; spacing: number; count: number }[] = [];
  private petals: THREE.Points;
  private petalVel: Float32Array;
  private moon: THREE.Mesh;
  private torch: THREE.PointLight;
  private lanternTex: THREE.Texture;

  private shards: Shard[] = [];
  private tracers: Tracer[] = [];
  private shakeAmount = 0;
  private flashAmount = 0;
  private time = 0;
  /** Distance travelled along the path (camera moves towards -z). */
  travelled = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "low-power" });
    this.renderer.setPixelRatio(1);
    this.renderer.setClearColor(FOG);

    this.target = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true });
    this.target.texture.minFilter = THREE.NearestFilter;
    this.target.texture.magFilter = THREE.NearestFilter;
    this.post = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: this.target.texture }, flash: { value: 0 }, flashColor: { value: new THREE.Color(0.85, 0.08, 0.1) } },
      vertexShader: POST_VERT,
      fragmentShader: POST_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post));

    const s = this.scene;
    s.background = new THREE.Color(FOG);
    s.fog = new THREE.Fog(FOG, 6, 34);

    s.add(new THREE.HemisphereLight(0x8a90ff, 0x1a1208, 1.6));
    const moonLight = new THREE.DirectionalLight(0xb8c4ff, 1.4);
    moonLight.position.set(4, 10, -6);
    s.add(moonLight);
    this.torch = new THREE.PointLight(0xffb070, 18, 11, 1.6);
    s.add(this.torch);

    // Ground and path: planes that travel with the camera, with scrolling textures.
    this.grassTex = grassTexture();
    this.grassTex.repeat.set(24, 32);
    this.ground = mesh(new THREE.PlaneGeometry(60, 80), lambert(0xffffff, { map: this.grassTex, flatShading: false }));
    this.ground.rotation.x = -Math.PI / 2;
    s.add(this.ground);
    this.stoneTex = stoneTexture();
    this.stoneTex.repeat.set(2, 32);
    this.path = mesh(new THREE.PlaneGeometry(4.4, 80), lambert(0xffffff, { map: this.stoneTex, flatShading: false }));
    this.path.rotation.x = -Math.PI / 2;
    this.path.position.y = 0.01;
    s.add(this.path);

    this.lanternTex = lanternTexture();
    const glow = lambert(0xffe2a0, { emissive: 0xffb050 });

    // Recycled scenery along the path.
    const addRow = (count: number, spacing: number, make: (i: number) => THREE.Object3D) => {
      for (let i = 0; i < count; i++) {
        const obj = make(i);
        obj.position.z = -i * spacing;
        s.add(obj);
        this.props.push({ obj, spacing, count });
      }
    };
    addRow(5, 9, () => torii());
    for (const side of [-1, 1]) {
      addRow(9, 4.5, () => {
        const l = stoneLantern(glow);
        l.position.x = side * 3.5;
        return l;
      });
    }
    addRow(48, 0.9, (i) => {
      const t = cedar();
      const side = i % 2 ? 1 : -1;
      t.position.x = side * rand(5.5, 14);
      return t;
    });

    // Moon, which ignores fog.
    this.moon = new THREE.Mesh(
      new THREE.CircleGeometry(3, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff2d0, fog: false }),
    );
    s.add(this.moon);

    // Falling sakura petals around the camera.
    const N = 260;
    const pos = new Float32Array(N * 3);
    this.petalVel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = rand(-10, 10);
      pos[i * 3 + 1] = rand(0, 8);
      pos[i * 3 + 2] = rand(-30, 2);
      this.petalVel[i * 3] = rand(-0.3, 0.3);
      this.petalVel[i * 3 + 1] = -rand(0.4, 0.9);
      this.petalVel[i * 3 + 2] = rand(-0.2, 0.2);
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.petals = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffb7d0, size: 0.07 }));
    s.add(this.petals);

    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const lowH = LOW_HEIGHT;
    const lowW = Math.round((LOW_HEIGHT * w) / h);
    this.renderer.setSize(lowW, lowH, false);
    this.target.setSize(lowW, lowH);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  makeEnemy(kind: EnemyKind, golden = false) {
    const m = makeEnemy(golden ? "wisp" : kind, { lantern: this.lanternTex }, golden);
    this.scene.add(m);
    return m;
  }

  removeEnemy(m: EnemyModel) {
    this.scene.remove(m);
  }

  /** Break a model into falling shards. */
  shatter(m: EnemyModel, push = 1) {
    const origin = new THREE.Vector3();
    m.getWorldPosition(origin);
    const geos = [new THREE.TetrahedronGeometry(0.13, 0), new THREE.BoxGeometry(0.14, 0.14, 0.14)];
    for (const mat of m.userData.mats) mat.emissive.setHex(mat.userData.base ?? mat.emissive.getHex());
    const mats = m.userData.mats.filter((x) => x.color.getHex() !== 0x120c10);
    for (let i = 0; i < 26; i++) {
      const mat = mats[i % mats.length];
      const shard = mesh(geos[i % 2], mat);
      shard.position.copy(origin).add(new THREE.Vector3(rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-0.3, 0.3)));
      shard.scale.setScalar(rand(0.6, 1.5));
      this.scene.add(shard);
      this.shards.push({
        mesh: shard,
        v: new THREE.Vector3(rand(-2.5, 2.5), rand(1, 4.5), rand(-3, 0.5) * push),
        spin: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)),
        life: rand(2, 3.2),
      });
    }
    this.scene.remove(m);
  }

  /** A short tracer line from the player to a model, plus a hit flash. */
  hit(m: EnemyModel) {
    const to = new THREE.Vector3();
    m.getWorldPosition(to);
    const from = this.camera.position.clone().add(new THREE.Vector3(rand(-0.3, 0.3), -0.5, -0.4));
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xfff0b0, transparent: true }));
    this.scene.add(line);
    this.tracers.push({ line, life: 0.12 });
    for (const mat of m.userData.mats) {
      mat.userData.base ??= mat.emissive.getHex();
      mat.emissive.setHex(0xffffff);
    }
    m.userData.flashT = 0.08;
  }

  shake(amount: number) {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  /** Tint the screen: red for damage by default, or any colour (r, g, b in 0..1). */
  flash(amount: number, color: [number, number, number] = [0.85, 0.08, 0.1]) {
    (this.post.uniforms.flashColor.value as THREE.Color).setRGB(...color);
    this.flashAmount = Math.max(this.flashAmount, amount);
  }

  /** Animate an enemy model in place (bobbing etc). */
  animateEnemy(m: EnemyModel, x: number, dist: number, dt: number) {
    const t = this.time + m.userData.phase;
    const ud = m.userData;
    let y = ud.height;
    let rotY = Math.sin(t * 0.9) * 0.3;
    if (ud.kind === "chochin") {
      y += Math.sin(t * 1.6) * 0.12;
      m.rotation.z = Math.sin(t * 1.3) * 0.12;
    } else if (ud.kind === "kasa") {
      y += Math.abs(Math.sin(t * 3.2)) * 0.45;
    } else if (ud.kind === "wisp") {
      y += Math.sin(t * 2.1) * 0.25;
      x += Math.sin(t * 1.4) * 0.35;
    } else {
      y += Math.sin(t * 1.1) * 0.1;
      rotY = Math.sin(t * 0.6) * 0.5;
    }
    m.position.set(x, y, this.camera.position.z - dist);
    // Face the player (yaw only), with a little personality.
    m.rotation.y = Math.atan2(this.camera.position.x - x, dist) + rotY;

    const ft = ud.flashT ?? 0;
    if (ft > 0) {
      ud.flashT = ft - dt;
      if (ft - dt <= 0) for (const mat of ud.mats) mat.emissive.setHex(mat.userData.base ?? 0);
    }
  }

  /** Screen position (CSS px) of a point above the model, or null if behind. */
  project(m: EnemyModel, out: { x: number; y: number }) {
    const v = new THREE.Vector3(0, m.userData.labelY, 0);
    v.add(m.position);
    v.project(this.camera);
    if (v.z > 1) return false;
    out.x = (v.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-v.y * 0.5 + 0.5) * window.innerHeight;
    return true;
  }

  update(dt: number, speed: number) {
    this.time += dt;
    this.travelled += speed * dt;
    const z = -this.travelled;

    const cam = this.camera;
    const bob = Math.sin(this.travelled * 2.2) * 0.04 * Math.min(1, speed);
    cam.position.set(Math.sin(this.time * 0.3) * 0.15, 1.6 + bob, z);
    if (this.shakeAmount > 0) {
      cam.position.x += rand(-1, 1) * this.shakeAmount;
      cam.position.y += rand(-1, 1) * this.shakeAmount;
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.5);
    }
    cam.lookAt(cam.position.x * 0.5, 1.45, z - 10);
    this.torch.position.set(0.4, 2.2, z - 1.5);

    // Scroll the ground with the camera.
    this.ground.position.z = z - 30;
    this.path.position.z = z - 30;
    this.grassTex.offset.y = (this.travelled / 80) * 32;
    this.stoneTex.offset.y = (this.travelled / 80) * 32;

    // Recycle scenery that has passed behind the camera.
    for (const p of this.props) {
      if (p.obj.position.z > z + 3) p.obj.position.z -= p.spacing * p.count;
    }
    this.moon.position.set(10, 16, z - 70);

    // Petals.
    const pos = this.petals.geometry.attributes.position as THREE.BufferAttribute;
    const a = pos.array as Float32Array;
    for (let i = 0; i < a.length; i += 3) {
      a[i] += (this.petalVel[i] + Math.sin(this.time + i) * 0.3) * dt;
      a[i + 1] += this.petalVel[i + 1] * dt;
      a[i + 2] += this.petalVel[i + 2] * dt;
      if (a[i + 1] < 0 || a[i + 2] > z + 2) {
        a[i] = rand(-10, 10);
        a[i + 1] = rand(4, 8);
        a[i + 2] = z - rand(0, 30);
      }
    }
    pos.needsUpdate = true;

    // Shards fall (ochiru) and settle.
    this.shards = this.shards.filter((s) => {
      s.life -= dt;
      s.v.y -= 9.8 * dt;
      s.mesh.position.addScaledVector(s.v, dt);
      if (s.mesh.position.y < 0.06) {
        s.mesh.position.y = 0.06;
        s.v.multiplyScalar(0.4);
        s.v.y = Math.abs(s.v.y) * 0.3;
        s.spin.multiplyScalar(0.5);
      }
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      s.mesh.rotation.z += s.spin.z * dt;
      if (s.life < 0.5) s.mesh.scale.multiplyScalar(Math.max(0, 1 - dt * 4));
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        return false;
      }
      return true;
    });

    this.tracers = this.tracers.filter((t) => {
      t.life -= dt;
      (t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.life / 0.12);
      if (t.life <= 0) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        return false;
      }
      return true;
    });

    this.flashAmount = Math.max(0, this.flashAmount - dt * 1.8);
  }

  render() {
    this.post.uniforms.flash.value = this.flashAmount;
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCam);
  }

  dispose() {
    this.renderer.dispose();
    this.target.dispose();
  }
}
