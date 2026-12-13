/**
 * A generative garden of light, loosely inspired by teamLab Borderless.
 *
 * - "Motes" stream along a slowly shifting flow field, leaving light trails,
 *   and swirl around the cursor like water around someone's feet.
 * - Flowers bloom around the cursor while it is held still, and scatter into
 *   petals when it moves quickly through them.
 * - Clicking plants a large flower and sends a ripple through the light.
 * - The palette drifts through four seasons.
 */

const TAU = Math.PI * 2;
const BG = "4, 4, 10";

type Season = { hue: number; spread: number; sat: number; light: number };

const SEASONS: Season[] = [
  { hue: 335, spread: 28, sat: 85, light: 72 }, // spring: sakura
  { hue: 185, spread: 55, sat: 85, light: 62 }, // summer: hydrangea and sea
  { hue: 22, spread: 26, sat: 92, light: 58 }, // autumn: maple
  { hue: 215, spread: 22, sat: 40, light: 86 }, // winter: snow
];
const SEASON_MS = 32_000;

interface Mote {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  tone: number;
  speed: number;
}

interface Flower {
  x: number;
  y: number;
  size: number;
  n: number;
  rot: number;
  spin: number;
  hue: number;
  sat: number;
  light: number;
  age: number;
  life: number;
  bloom: number;
  /** Planted by a click: it already made its sound. */
  sounded: boolean;
  /** 1 right after its note plays, fading to 0. */
  flash: number;
}

interface Petal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  hue: number;
  sat: number;
  light: number;
  age: number;
  life: number;
}

interface Ripple {
  x: number;
  y: number;
  age: number;
}

const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => v * v * (3 - 2 * v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutBack = (t: number) => {
  const c = 1.6;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};

function lerpHue(a: number, b: number, t: number) {
  const d = ((b - a + 540) % 360) - 180;
  return (a + d * t + 360) % 360;
}

function seasonAt(t: number): Season {
  const p = t / SEASON_MS;
  const n = SEASONS.length;
  // Positive modulo: t can be slightly negative on the first frame.
  const i = ((Math.floor(p) % n) + n) % n;
  const f = smooth(clamp01((p - Math.floor(p) - 0.7) / 0.3));
  const a = SEASONS[i];
  const b = SEASONS[(i + 1) % SEASONS.length];
  return {
    hue: lerpHue(a.hue, b.hue, f),
    spread: lerp(a.spread, b.spread, f),
    sat: lerp(a.sat, b.sat, f),
    light: lerp(a.light, b.light, f),
  };
}

/** A cheap, smooth flow field built from layered sines. Returns an angle. */
function field(x: number, y: number, t: number) {
  const s = 0.0017;
  return (
    (Math.sin(x * s + t * 0.00011) +
      Math.cos(y * s * 1.3 - t * 0.00007) +
      Math.sin((x + y) * s * 0.55 + t * 0.00005) * 0.8) *
    Math.PI *
    0.55
  );
}

const hsla = (h: number, s: number, l: number, a: number) =>
  `hsla(${h.toFixed(1)}, ${s.toFixed(1)}%, ${l.toFixed(1)}%, ${a.toFixed(3)})`;

function petalPath(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, ang: number) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const w = len * 0.62;
  const mx = x + c * len * 0.55;
  const my = y + s * len * 0.55;
  const tx = x + c * len;
  const ty = y + s * len;
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(mx - s * w, my + c * w, tx, ty);
  ctx.quadraticCurveTo(mx + s * w, my - c * w, x, y);
}

/** Hooks for sound. Positions are fractions of the viewport (0..1), y from the top. */
export interface GardenHooks {
  /** A flower has opened. Return true if it played a note, to make it glow. */
  onBloom?: (x: number, y: number) => boolean;
  /** The visitor clicked or tapped to plant a flower. */
  onPlant?: (x: number, y: number) => void;
  /** The visitor swept through a flower and scattered it. */
  onScatter?: (x: number, y: number) => void;
}

export function startGarden(canvas: HTMLCanvasElement, hooks: GardenHooks = {}): () => void {
  const ctx = canvas.getContext("2d", { alpha: false });
  // Light streams are drawn on their own layer, which fades slowly to leave
  // trails. Flowers and petals are redrawn crisply on top every frame.
  const trailCanvas = document.createElement("canvas");
  const tctx = trailCanvas.getContext("2d", { alpha: false });
  if (!ctx || !tctx) return () => {};

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const motion = reduced ? 0.4 : 1;
  const forced = Number.parseInt(new URLSearchParams(window.location.search).get("season") ?? "", 10);
  const startSeason = forced >= 0 && forced < SEASONS.length ? forced : Math.floor(rand(0, SEASONS.length));
  const seasonOffset = startSeason * SEASON_MS - performance.now();

  let w = 0;
  let h = 0;
  let maxFlowers = 80;
  let motes: Mote[] = [];
  let flowers: Flower[] = [];
  let petals: Petal[] = [];
  let ripples: Ripple[] = [];

  const pointer = {
    x: 0,
    y: 0,
    lastX: 0,
    lastY: 0,
    vx: 0,
    vy: 0,
    speed: 0,
    active: false,
    still: 0,
    spawnClock: 0,
  };
  let ambientClock = 0;

  const resetMote = (m: Mote, x = rand(0, w), y = rand(0, h)) => {
    m.x = m.px = x;
    m.y = m.py = y;
    m.vx = m.vy = 0;
    m.age = 0;
    m.life = rand(4000, 12000);
    m.tone = rand(-1, 1);
    m.speed = rand(0.5, 1.7);
    return m;
  };

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    for (const [c, x] of [
      [canvas, ctx],
      [trailCanvas, tctx],
    ] as const) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.fillStyle = `rgb(${BG})`;
      x.fillRect(0, 0, w, h);
    }
    tctx.lineCap = "round";

    const count = Math.min(2200, Math.floor((w * h) / 750));
    motes = motes.slice(0, count);
    while (motes.length < count) {
      const m = resetMote({} as Mote);
      m.age = rand(0, m.life);
      motes.push(m);
    }
    maxFlowers = Math.max(30, Math.min(90, Math.floor((w * h) / 22000)));
  };

  const spawnFlower = (x: number, y: number, t: number, size = rand(12, 34), planted = false) => {
    if (flowers.length >= maxFlowers && !planted) return;
    const s = seasonAt(t);
    flowers.push({
      x,
      y,
      size,
      n: 5 + Math.floor(rand(0, 4)),
      rot: rand(0, TAU),
      spin: rand(-0.00025, 0.00025),
      hue: (s.hue + rand(-1, 1) * s.spread + 360) % 360,
      sat: s.sat,
      light: s.light,
      age: 0,
      life: rand(9000, 18000),
      bloom: 0,
      sounded: planted,
      flash: planted ? 1 : 0,
    });
  };

  const scatter = (f: Flower, force: number, vx: number, vy: number) => {
    const count = f.n * 2;
    for (let i = 0; i < count; i++) {
      const ang = f.rot + (i * TAU) / f.n + rand(-0.4, 0.4);
      const sp = force * rand(0.4, 1.2);
      const r = f.size * f.bloom * rand(0.2, 0.9);
      petals.push({
        x: f.x + Math.cos(ang) * r,
        y: f.y + Math.sin(ang) * r,
        vx: Math.cos(ang) * sp + vx * 0.35,
        vy: Math.sin(ang) * sp + vy * 0.35,
        rot: ang,
        vr: rand(-0.08, 0.08),
        size: Math.max(3, f.size * f.bloom * rand(0.3, 0.5)),
        hue: f.hue + rand(-8, 8),
        sat: f.sat,
        light: f.light,
        age: 0,
        life: rand(2500, 5500),
      });
    }
    if (petals.length > 1400) petals.splice(0, petals.length - 1400);
  };

  // Pointer handling ---------------------------------------------------------

  const setPointer = (e: PointerEvent) => {
    if (!pointer.active) {
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
      pointer.speed = 0;
    }
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
  };
  const onMove = (e: PointerEvent) => setPointer(e);
  const onDown = (e: PointerEvent) => {
    setPointer(e);
    const t = performance.now() + seasonOffset;
    spawnFlower(e.clientX, e.clientY, t, rand(42, 62), true);
    hooks.onPlant?.(e.clientX / w, e.clientY / h);
    ripples.push({ x: e.clientX, y: e.clientY, age: 0 });
    if (ripples.length > 6) ripples.shift();
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") pointer.active = false;
  };
  const onOut = (e: PointerEvent) => {
    if (!e.relatedTarget) pointer.active = false;
  };

  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", onDown, { passive: true });
  window.addEventListener("pointerup", onUp, { passive: true });
  window.addEventListener("pointercancel", onUp, { passive: true });
  window.addEventListener("pointerout", onOut, { passive: true });

  resize();

  // Seed a few flowers so the page is never empty on arrival.
  const start = performance.now() + seasonOffset;
  for (let i = 0; i < 10; i++) {
    spawnFlower(rand(0.1, 0.9) * w, rand(0.1, 0.9) * h, start);
    const f = flowers[flowers.length - 1];
    if (f) f.age = rand(0, 6000);
  }

  // Frame loop ---------------------------------------------------------------

  const HUE_BUCKETS = 8;
  const ALPHA_BUCKETS = 3;
  let raf = 0;
  let last = performance.now();

  const frame = (now: number) => {
    const dt = Math.max(0, Math.min(50, now - last));
    last = now;
    const k = (dt / 16.667) * motion;
    const t = now + seasonOffset;
    const season = seasonAt(t);

    // Pointer velocity, smoothed.
    if (pointer.active) {
      pointer.vx = (pointer.x - pointer.lastX) / Math.max(k, 0.1);
      pointer.vy = (pointer.y - pointer.lastY) / Math.max(k, 0.1);
      pointer.lastX = pointer.x;
      pointer.lastY = pointer.y;
      const inst = Math.hypot(pointer.vx, pointer.vy);
      pointer.speed = lerp(pointer.speed, inst, 0.2);
      if (pointer.speed < 0.9) pointer.still += dt;
      else pointer.still = Math.max(0, pointer.still - dt * 4);
    } else {
      pointer.vx = pointer.vy = pointer.speed = pointer.still = 0;
    }

    // Flowers bloom outward around a still visitor ...
    if (pointer.active && pointer.still > 250) {
      pointer.spawnClock += dt;
      const interval = Math.max(70, 420 - pointer.still * 0.08);
      if (pointer.spawnClock > interval) {
        pointer.spawnClock = 0;
        const reach = Math.min(380, 70 + pointer.still * 0.07);
        const ang = rand(0, TAU);
        const dist = 36 + Math.sqrt(Math.random()) * reach;
        spawnFlower(pointer.x + Math.cos(ang) * dist, pointer.y + Math.sin(ang) * dist, t);
      }
    }

    // ... and a few appear on their own when nobody is around.
    ambientClock += dt;
    const ambientTarget = pointer.active ? 6 : 16;
    if (ambientClock > 650 && flowers.length < ambientTarget) {
      ambientClock = 0;
      spawnFlower(rand(0.05, 0.95) * w, rand(0.05, 0.95) * h, t);
    }

    // Fast movement scatters nearby flowers.
    // Speed is in px per frame (smoothed); casual movement stays well below this.
    const SCATTER_SPEED = 16;
    const scatterR =
      pointer.speed > SCATTER_SPEED ? Math.min(260, 50 + (pointer.speed - SCATTER_SPEED) * 6) : 0;

    for (const r of ripples) r.age += dt;
    ripples = ripples.filter((r) => r.age < 2200);

    // Fade the previous frame to leave soft light trails.
    tctx.globalCompositeOperation = "source-over";
    tctx.fillStyle = `rgba(${BG}, ${reduced ? 0.25 : 0.13})`;
    tctx.fillRect(0, 0, w, h);
    tctx.globalCompositeOperation = "lighter";

    // Motes --------------------------------------------------------------------
    const paths: Path2D[] = [];
    for (let i = 0; i < HUE_BUCKETS * ALPHA_BUCKETS; i++) paths.push(new Path2D());
    const R = 170;
    const R2 = R * R;

    for (const m of motes) {
      const a = field(m.x, m.y, t);
      const tx = Math.cos(a) * m.speed;
      const ty = Math.sin(a) * m.speed;
      m.vx += (tx - m.vx) * 0.05 * k;
      m.vy += (ty - m.vy) * 0.05 * k;

      if (pointer.active) {
        const dx = m.x - pointer.x;
        const dy = m.y - pointer.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < R2 && d2 > 1) {
          const d = Math.sqrt(d2);
          let f = 1 - d / R;
          f *= f;
          const nx = dx / d;
          const ny = dy / d;
          m.vx += (nx * 1.3 - ny * 0.9) * f * k + pointer.vx * f * 0.05;
          m.vy += (ny * 1.3 + nx * 0.9) * f * k + pointer.vy * f * 0.05;
        }
      }

      for (const r of ripples) {
        const radius = r.age * 0.45;
        const dx = m.x - r.x;
        const dy = m.y - r.y;
        const d = Math.hypot(dx, dy);
        const band = 1 - Math.abs(d - radius) / 40;
        if (band > 0 && d > 1) {
          const f = band * (1 - r.age / 2200) * 2.2 * k;
          m.vx += (dx / d) * f;
          m.vy += (dy / d) * f;
        }
      }

      m.px = m.x;
      m.py = m.y;
      m.x += m.vx * k;
      m.y += m.vy * k;
      m.age += dt;

      if (m.age > m.life || m.x < -20 || m.x > w + 20 || m.y < -20 || m.y > h + 20) {
        resetMote(m);
        continue;
      }

      const alpha = Math.sin((Math.PI * m.age) / m.life);
      const ab = Math.max(0, Math.min(ALPHA_BUCKETS - 1, Math.floor(alpha * ALPHA_BUCKETS)));
      const hb = Math.min(HUE_BUCKETS - 1, Math.floor(((m.tone + 1) / 2) * HUE_BUCKETS));
      const p = paths[ab * HUE_BUCKETS + hb];
      p.moveTo(m.px, m.py);
      p.lineTo(m.x, m.y);
    }

    tctx.lineWidth = 1.5;
    for (let ab = 0; ab < ALPHA_BUCKETS; ab++) {
      for (let hb = 0; hb < HUE_BUCKETS; hb++) {
        const tone = ((hb + 0.5) / HUE_BUCKETS) * 2 - 1;
        tctx.strokeStyle = hsla(
          season.hue + tone * season.spread,
          season.sat,
          Math.min(92, season.light + 8),
          ((ab + 0.5) / ALPHA_BUCKETS) * 0.5,
        );
        tctx.stroke(paths[ab * HUE_BUCKETS + hb]);
      }
    }

    // Composite the trail layer, then draw flowers and petals crisply on top.
    ctx.globalCompositeOperation = "copy";
    ctx.drawImage(trailCanvas, 0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";

    // Flowers ------------------------------------------------------------------
    const survivors: Flower[] = [];
    for (const f of flowers) {
      f.age += dt * motion;
      f.rot += f.spin * dt;
      f.bloom = clamp01(f.age / 1800);
      f.flash = Math.max(0, f.flash - dt / 1600);
      if (!f.sounded && f.bloom > 0.35) {
        f.sounded = true;
        if (hooks.onBloom?.(f.x / w, f.y / h)) f.flash = 1;
      }

      if (scatterR) {
        const dx = f.x - pointer.x;
        const dy = f.y - pointer.y;
        if (dx * dx + dy * dy < scatterR * scatterR) {
          scatter(f, 1.2 + pointer.speed * 0.12, pointer.vx, pointer.vy);
          hooks.onScatter?.(f.x / w, f.y / h);
          continue;
        }
      }
      if (f.age > f.life) {
        scatter(f, 0.6, 0, 0);
        continue;
      }
      survivors.push(f);

      const b = easeOutBack(f.bloom);
      const s = f.size * b;
      if (s <= 0.5) continue;
      const breathe = 1 + Math.sin(t * 0.002 + f.x) * 0.04;

      const haloR = s * (2.6 + f.flash * 1.2);
      const halo = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, haloR);
      halo.addColorStop(0, hsla(f.hue, f.sat, f.light, 0.3 * f.bloom + 0.35 * f.flash));
      halo.addColorStop(1, hsla(f.hue, f.sat, f.light, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(f.x, f.y, haloR, 0, TAU);
      ctx.fill();

      ctx.fillStyle = hsla(f.hue, f.sat, f.light, 0.42);
      for (let i = 0; i < f.n; i++) {
        ctx.beginPath();
        petalPath(ctx, f.x, f.y, s * breathe, f.rot + (i * TAU) / f.n);
        ctx.fill();
      }
      ctx.fillStyle = hsla(f.hue + 12, f.sat, Math.min(95, f.light + 14), 0.4);
      for (let i = 0; i < f.n; i++) {
        ctx.beginPath();
        petalPath(ctx, f.x, f.y, s * 0.58, f.rot + ((i + 0.5) * TAU) / f.n);
        ctx.fill();
      }
      ctx.fillStyle = hsla(f.hue + 40, 100, 92, 0.85 * f.bloom);
      ctx.beginPath();
      ctx.arc(f.x, f.y, Math.max(1, s * 0.09), 0, TAU);
      ctx.fill();
    }
    flowers = survivors;

    // Petals -------------------------------------------------------------------
    const drag = Math.pow(0.975, k);
    petals = petals.filter((p) => {
      p.age += dt;
      if (p.age > p.life) return false;
      const a = field(p.x, p.y, t);
      p.vx = (p.vx + Math.cos(a) * 0.04 * k) * drag;
      p.vy = (p.vy + Math.sin(a) * 0.04 * k + 0.012 * k) * drag;
      if (pointer.active) {
        const dx = p.x - pointer.x;
        const dy = p.y - pointer.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < R2 && d2 > 1) {
          const d = Math.sqrt(d2);
          const f = (1 - d / R) * 0.25 * k;
          p.vx += (dx / d) * f;
          p.vy += (dy / d) * f;
        }
      }
      p.x += p.vx * k;
      p.y += p.vy * k;
      p.rot += p.vr * k;

      const life = 1 - p.age / p.life;
      ctx.fillStyle = hsla(p.hue, p.sat, p.light, 0.6 * life);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.size, p.size * 0.42, p.rot, 0, TAU);
      ctx.fill();
      return true;
    });

    raf = requestAnimationFrame(frame);
  };

  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    window.removeEventListener("pointerout", onOut);
  };
}
