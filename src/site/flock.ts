/**
 * The homepage's flock: a murmuration drawn on a 2D canvas, and three small studies of it.
 * Each bird steers by at most seven neighbours; nothing leads.
 *
 * Framework-free on purpose: a mount takes a canvas and gives back `refresh` and `destroy`, and
 * `destroy` undoes everything the mount did (listeners, the frame it asked for, its observers), so a
 * component can mount it in an effect and unmount it cleanly. The simulation's numbers are the
 * design's own and are not tuned here.
 *
 * Its colours are the page's: pale birds on the night sky, navy birds on the day's. The style sheet
 * says which (`--sw-flock` and `--sw-flock-gold` in `app/swarm-site.css`), and a flock reads them
 * when it mounts and again whenever the page changes theme.
 */

/** The night's colours, as "r,g,b". What a flock is drawn in where no style sheet says otherwise. */
const NIGHT = { tint: "185,217,235", gold: "233,180,76" } as const;
/** The attribute the page's root carries its theme on (`src/swarm-site/theme.ts`). */
const THEME_ATTRIBUTE = "data-sw-theme";
const RGB = /^\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}$/;

type Colours = { tint: string; gold: string };

/** The colours this canvas inherits. A property that is missing, or is not three numbers, falls back to the night's. */
function coloursOf(canvas: HTMLCanvasElement): Colours {
  const style = typeof window.getComputedStyle === "function" ? window.getComputedStyle(canvas) : null;
  const read = (name: string, fallback: string): string => {
    const value = style?.getPropertyValue(name).trim() ?? "";
    return RGB.test(value) ? value.replace(/\s+/g, "") : fallback;
  };
  return { tint: read("--sw-flock", NIGHT.tint), gold: read("--sw-flock-gold", NIGHT.gold) };
}

/**
 * Calls `changed` each time the page this canvas is on changes theme. Gives back what stops it.
 * A canvas on no themed page has nothing to watch.
 */
function watchTheme(canvas: HTMLCanvasElement, changed: () => void): () => void {
  const root = canvas.closest(`[${THEME_ATTRIBUTE}]`);
  if (!root || typeof MutationObserver !== "function") return () => {};
  const observer = new MutationObserver(changed);
  observer.observe(root, { attributes: true, attributeFilter: [THEME_ATTRIBUTE] });
  return () => observer.disconnect();
}

/** How many neighbours a bird steers by. Starlings use about seven, whatever the flock's size. */
export const NEIGHBOURS = 7;
/** The fewest and the most birds the hero ever draws; between them, one per 400 square pixels. */
export const FEWEST_BIRDS = 600;
export const MOST_BIRDS = 3400;
/** Simulated steps taken before the first frame is drawn, so it already flows. */
const HERO_WARM_STEPS = 90;
const STUDY_WARM_STEPS = 240;
const TABLE = 4096;
const MASK = TABLE - 1;

export type Flock = {
  /** Measure the canvas again and start or stop as its visibility says. */
  refresh(): void;
  /** Stop for good: listeners removed, the pending frame cancelled, the observers disconnected. */
  destroy(): void;
};
export type HeroOptions = {
  /** Told how many birds there are, each time the flock is seeded. */
  onCount?: (birds: number) => void;
};
export type StudyMode = "spread" | "pass" | "close";

/** How many birds a hero of this size holds. */
export function birdsFor(width: number, height: number): number {
  return Math.max(FEWEST_BIRDS, Math.min(MOST_BIRDS, Math.round((width * height) / 400)));
}

/** A reader who asked for less motion gets one still frame, already warmed up, and no animation. */
function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Point3 = { x: number; y: number; z: number };

export function mountHeroFlock(canvas: HTMLCanvasElement, options: HeroOptions = {}): Flock {
  const context = canvas.getContext("2d");
  const host = canvas.parentElement;
  // No 2D canvas (or a canvas outside a document): nothing to draw on, and nothing to undo.
  if (!context || !host) return { refresh() {}, destroy() {} };
  const ctx = context;
  const reduce = prefersReducedMotion();
  let colours = coloursOf(canvas);

  let W = 0;
  let H = 0;
  let dpr = 1;
  let U = 1;
  let N = 0;
  let px = new Float32Array(0);
  let py = new Float32Array(0);
  let pz = new Float32Array(0);
  let vx = new Float32Array(0);
  let vy = new Float32Array(0);
  let vz = new Float32Array(0);
  let cellOf = new Int32Array(0);
  let order = new Int32Array(0);
  const cellStart = new Int32Array(TABLE + 1);
  // How many birds of each cell are placed so far, in the counting sort. One table for the life of
  // the flock, cleared each step, rather than a new one sixty times a second.
  const filled = new Int32Array(TABLE);
  let t = 0;
  let running = false;
  let visible = true;
  let raf = 0;
  let last = 0;
  let destroyed = false;
  const pointer = { x: -1e5, y: -1e5, on: false };
  const falcon = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, life: 0, next: 5 };
  let narrow = false;
  const tg: Point3 = { x: 0, y: 0, z: 0 };

  function target(time: number, out: Point3): Point3 {
    if (narrow) {
      out.x = W * (0.5 + 0.2 * Math.sin(time * 0.13));
      out.y = H * (0.3 + 0.07 * Math.sin(time * 0.19 + 1.3));
    } else {
      out.x = W * (0.61 + 0.17 * Math.sin(time * 0.13));
      out.y = H * (0.38 + 0.09 * Math.sin(time * 0.19 + 1.3));
    }
    out.z = 110 * U * Math.sin(time * 0.09);
    return out;
  }

  function seed(): void {
    px = new Float32Array(N);
    py = new Float32Array(N);
    pz = new Float32Array(N);
    vx = new Float32Array(N);
    vy = new Float32Array(N);
    vz = new Float32Array(N);
    cellOf = new Int32Array(N);
    order = new Int32Array(N);
    target(0, tg);
    const ex = Math.min(0.34 * W, 620 * U);
    const ey = 0.25 * H;
    const ez = 300 * U;
    for (let i = 0; i < N; i++) {
      // A filled ellipsoid, denser toward the middle.
      const u = Math.random();
      const th = Math.random() * 6.283;
      const ph = Math.acos(2 * Math.random() - 1);
      const r = Math.pow(u, 0.5);
      px[i] = tg.x + ex * r * Math.sin(ph) * Math.cos(th);
      py[i] = tg.y + ey * r * Math.cos(ph);
      pz[i] = tg.z + ez * r * Math.sin(ph) * Math.sin(th);
      // Wheel around the vertical axis so the first frame already flows.
      const sp = (150 + 40 * Math.random()) * U;
      vx[i] = -Math.sin(th) * sp;
      vz[i] = Math.cos(th) * sp;
      vy[i] = (Math.random() - 0.5) * 30 * U;
    }
  }

  function step(dt: number): void {
    t += dt;
    target(t, tg);
    const R = Math.max(22, 42 * U);
    const R2 = R * R;
    const RS = R * 0.52;
    const RS2 = RS * RS;
    const inv = 1 / R;
    const ex = Math.min(0.34 * W, 620 * U);
    const ey = 0.25 * H;
    const ez = 300 * U;
    const vmin = 115 * U;
    const vmax = 215 * U;
    const fr = 170 * U;
    const fr2 = fr * fr;
    const pr = 150 * U;
    const pr2 = pr * pr;
    const f = 800 * U;
    const cx0 = W / 2;
    const cy0 = H / 2;

    // The falcon: now and then something fast crosses the flock, and it splits.
    falcon.next -= dt;
    if (falcon.life <= 0 && falcon.next <= 0) {
      const a = Math.random() * 6.283;
      const sp = 620 * U;
      falcon.dx = Math.cos(a) * sp;
      falcon.dy = Math.sin(a) * sp * 0.45;
      falcon.dz = (Math.random() - 0.5) * sp * 0.6;
      falcon.x = tg.x - falcon.dx * 1.1;
      falcon.y = tg.y - falcon.dy * 1.1;
      falcon.z = tg.z - falcon.dz * 1.1;
      falcon.life = 2.2;
      falcon.next = 7 + Math.random() * 7;
    }
    if (falcon.life > 0) {
      falcon.life -= dt;
      falcon.x += falcon.dx * dt;
      falcon.y += falcon.dy * dt;
      falcon.z += falcon.dz * dt;
    }

    // Counting sort into a hashed grid.
    cellStart.fill(0);
    for (let i = 0; i < N; i++) {
      const hx = Math.floor(px[i] * inv);
      const hy = Math.floor(py[i] * inv);
      const hz = Math.floor(pz[i] * inv);
      const c = ((hx * 73856093) ^ (hy * 19349663) ^ (hz * 83492791)) & MASK;
      cellOf[i] = c;
      cellStart[c + 1]++;
    }
    for (let k = 0; k < TABLE; k++) cellStart[k + 1] += cellStart[k];
    filled.fill(0);
    for (let i = 0; i < N; i++) {
      const c = cellOf[i];
      order[cellStart[c] + filled[c]++] = i;
    }

    for (let i = 0; i < N; i++) {
      const x = px[i];
      const y = py[i];
      const z = pz[i];
      let cxs = 0;
      let cys = 0;
      let czs = 0;
      let avx = 0;
      let avy = 0;
      let avz = 0;
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let n = 0;
      const bx = Math.floor(x * inv);
      const by = Math.floor(y * inv);
      const bz = Math.floor(z * inv);
      // The first seven birds found in the 27 cells around this one, and no more.
      scan: for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          for (let oz = -1; oz <= 1; oz++) {
            const c = (((bx + ox) * 73856093) ^ ((by + oy) * 19349663) ^ ((bz + oz) * 83492791)) & MASK;
            for (let k = cellStart[c]; k < cellStart[c + 1]; k++) {
              const j = order[k];
              if (j === i) continue;
              const dx = px[j] - x;
              const dy = py[j] - y;
              const dz = pz[j] - z;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 > R2 || d2 < 1e-6) continue;
              cxs += dx;
              cys += dy;
              czs += dz;
              avx += vx[j];
              avy += vy[j];
              avz += vz[j];
              if (d2 < RS2) {
                const w = 1 / d2;
                sx -= dx * w;
                sy -= dy * w;
                sz -= dz * w;
              }
              if (++n >= NEIGHBOURS) break scan;
            }
          }
        }
      }
      let ax = 0;
      let ay = 0;
      let az = 0;
      if (n) {
        const q = 1 / n;
        ax += cxs * q * 0.55 + (avx * q - vx[i]) * 2.2 + sx * 3400 * U;
        ay += cys * q * 0.55 + (avy * q - vy[i]) * 2.2 + sy * 3400 * U;
        az += czs * q * 0.55 + (avz * q - vz[i]) * 2.2 + sz * 3400 * U;
      }
      // Stay with the roaming roost, and wheel around it.
      const hx2 = (x - tg.x) / ex;
      const hy2 = (y - tg.y) / ey;
      const hz2 = (z - tg.z) / ez;
      const qd = Math.sqrt(hx2 * hx2 + hy2 * hy2 + hz2 * hz2);
      const pull = 16 * U + (qd > 0.85 ? (qd - 0.85) * 760 * U : 0);
      ax -= hx2 * pull;
      ay -= hy2 * pull;
      az -= hz2 * pull;
      const sw = 70 * U * (0.6 + 0.4 * Math.sin(t * 0.21));
      ax += -hz2 * sw;
      az += hx2 * sw;
      // A slow billow, so the cloud keeps changing shape.
      const kf = 0.0058 / U;
      ax += 44 * U * Math.sin(y * kf + t * 0.31);
      ay += 40 * U * Math.sin(z * kf * 1.2 + t * 0.27 + 1.7) + 30 * U * Math.sin(x * kf * 0.8 - t * 0.19);
      az += 44 * U * Math.sin(x * kf + t * 0.23 + 0.6);

      if (falcon.life > 0) {
        const dx = x - falcon.x;
        const dy = y - falcon.y;
        const dz = z - falcon.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < fr2) {
          const d = Math.sqrt(d2) + 1;
          const g = ((1 - d / fr) * 2600 * U) / d;
          ax += dx * g;
          ay += dy * g;
          az += dz * g;
        }
      }
      if (pointer.on) {
        const s = f / (f + z);
        const X = cx0 + (x - cx0) * s;
        const Y = cy0 + (y - cy0) * s;
        const dx = X - pointer.x;
        const dy = Y - pointer.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < pr2) {
          const d = Math.sqrt(d2) + 1;
          const g = ((1 - d / pr) * 2400 * U) / d;
          ax += dx * g;
          ay += dy * g;
        }
      }
      ax += (Math.random() - 0.5) * 60 * U;
      ay += (Math.random() - 0.5) * 60 * U;
      az += (Math.random() - 0.5) * 60 * U;

      const nvx = vx[i] + ax * dt;
      const nvy = vy[i] + ay * dt;
      const nvz = vz[i] + az * dt;
      const sp2 = Math.sqrt(nvx * nvx + nvy * nvy + nvz * nvz) || 1;
      const cl = sp2 > vmax ? vmax / sp2 : sp2 < vmin ? vmin / sp2 : 1;
      vx[i] = nvx * cl;
      vy[i] = nvy * cl;
      vz[i] = nvz * cl;
    }
    for (let i = 0; i < N; i++) {
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
      pz[i] += vz[i] * dt;
    }
  }

  function draw(): void {
    if (!N) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = "round";
    const f = 800 * U;
    const cx0 = W / 2;
    const cy0 = H / 2;
    const L = 0.03;
    const k = Math.max(0.8, Math.min(1.25, U * 1.1));
    // Far, middle, near: three strokes, so depth reads without sorting a bird.
    const bands = [
      { lo: 0, hi: 0.86, a: 0.3, w: 1.0 * k },
      { lo: 0.86, hi: 1.1, a: 0.58, w: 1.4 * k },
      { lo: 1.1, hi: 9, a: 0.92, w: 1.9 * k },
    ];
    for (const band of bands) {
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        const s = f / (f + pz[i]);
        if (s < band.lo || s >= band.hi) continue;
        const X = cx0 + (px[i] - cx0) * s;
        const Y = cy0 + (py[i] - cy0) * s;
        ctx.moveTo(X, Y);
        ctx.lineTo(X - vx[i] * L * s, Y - vy[i] * L * s);
      }
      ctx.strokeStyle = `rgba(${colours.tint},${band.a})`;
      ctx.lineWidth = band.w;
      ctx.stroke();
    }
  }

  function resize(): void {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const first = !N;
    const changed = Math.abs(w - W) > 40 || Math.abs(h - H) > 80;
    W = w;
    H = h;
    narrow = W < 720;
    U = Math.max(0.5, Math.min(W, H * 1.7) / 1440);
    const want = birdsFor(W, H);
    if (first || (changed && Math.abs(want - N) / N > 0.2)) {
      N = want;
      seed();
      for (let k = 0; k < HERO_WARM_STEPS; k++) step(1 / 40);
      options.onCount?.(N);
    }
    draw();
  }

  function frame(now: number): void {
    raf = 0;
    if (!running) return;
    const dt = Math.min(0.04, (now - last) / 1000 || 0.016);
    last = now;
    step(dt);
    draw();
    raf = requestAnimationFrame(frame);
  }

  function play(): void {
    const should = !destroyed && visible && !document.hidden && !reduce && canvas.clientWidth > 0;
    if (should && !running) {
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
    if (!should) {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  const onPointerMove = (event: PointerEvent): void => {
    const rect = canvas.getBoundingClientRect();
    pointer.x = event.clientX - rect.left;
    pointer.y = event.clientY - rect.top;
    pointer.on = true;
  };
  const onPointerLeave = (): void => {
    pointer.on = false;
  };

  host.addEventListener("pointermove", onPointerMove);
  host.addEventListener("pointerleave", onPointerLeave);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", play);
  let observer: IntersectionObserver | null = null;
  if ("IntersectionObserver" in window) {
    observer = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? visible;
      play();
    });
    observer.observe(canvas);
  }
  // A new theme is new colours. Drawn at once, since a flock that is paused or still would otherwise keep the old ones.
  const unwatchTheme = watchTheme(canvas, () => {
    colours = coloursOf(canvas);
    draw();
  });
  resize();
  play();

  return {
    refresh() {
      if (destroyed) return;
      resize();
      play();
    },
    destroy() {
      destroyed = true;
      play();
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", play);
      observer?.disconnect();
      observer = null;
      unwatchTheme();
    },
  };
}

type Dart = { x: number; y: number; a: number; vx: number; vy: number; src: boolean; trail: number[]; tick: number };

function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= 6.283185;
  while (a < -Math.PI) a += 6.283185;
  return a;
}

/** Three small studies, one per rule. Outlined darts, the way a field notebook would draw them. */
export function mountStudyFlock(canvas: HTMLCanvasElement, mode: StudyMode): Flock {
  const context = canvas.getContext("2d");
  if (!context) return { refresh() {}, destroy() {} };
  const ctx = context;
  const reduce = prefersReducedMotion();
  let colours = coloursOf(canvas);

  let W = 0;
  let H = 0;
  let dpr = 1;
  let t = 0;
  let last = 0;
  let running = false;
  let visible = true;
  let raf = 0;
  let destroyed = false;
  const n = mode === "pass" ? 35 : 26;
  /** In "pass", the one dart that has the result: the others turn to face the way it faces. */
  const SOURCE = 17;
  let P: Dart[] = [];
  const goal = { x: 0, y: 0, a: 0, hop: 0 };

  function seed(): void {
    P = [];
    if (mode === "pass") {
      const cols = 7;
      const rows = 5;
      for (let i = 0; i < n; i++) {
        const c = i % cols;
        const r = Math.floor(i / cols);
        P.push({
          x: W * (0.12 + (0.76 * c) / (cols - 1)) + (Math.random() - 0.5) * 8,
          y: H * (0.16 + (0.68 * r) / (rows - 1)) + (Math.random() - 0.5) * 8,
          a: Math.random() * 6.283,
          vx: 0,
          vy: 0,
          src: i === SOURCE,
          trail: [],
          tick: 0,
        });
      }
      goal.a = -0.5;
      goal.hop = 3.2;
    } else {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283;
        P.push({ x: W * (0.2 + 0.6 * Math.random()), y: H * (0.2 + 0.6 * Math.random()), a, vx: Math.cos(a) * 26, vy: Math.sin(a) * 26, src: false, trail: [], tick: 0 });
      }
      goal.x = W * 0.56;
      goal.y = H * 0.48;
      goal.hop = 6;
    }
  }

  function step(dt: number): void {
    t += dt;
    if (mode === "pass") {
      goal.hop -= dt;
      if (goal.hop <= 0) {
        goal.a = wrapAngle(goal.a + 1.2 + Math.random() * 2.4);
        goal.hop = 4.6;
      }
      for (let i = 0; i < n; i++) {
        const p = P[i]!;
        if (p.src) {
          p.a = wrapAngle(p.a + wrapAngle(goal.a - p.a) * Math.min(1, dt * 7));
          continue;
        }
        let sx = 0;
        let sy = 0;
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          const q = P[j]!;
          const dx = q.x - p.x;
          const dy = q.y - p.y;
          if (dx * dx + dy * dy < W * 0.2 * (W * 0.2)) {
            const weight = q.src ? 3 : 1;
            sx += Math.cos(q.a) * weight;
            sy += Math.sin(q.a) * weight;
          }
        }
        if (sx || sy) p.a = wrapAngle(p.a + wrapAngle(Math.atan2(sy, sx) - p.a) * Math.min(1, dt * 2.1));
      }
      return;
    }
    if (mode === "close") {
      goal.hop -= dt;
      if (goal.hop <= 0) {
        goal.x = W * (0.24 + 0.52 * Math.random());
        goal.y = H * (0.26 + 0.48 * Math.random());
        goal.hop = 6.5;
      }
    }
    for (let i = 0; i < n; i++) {
      const p = P[i]!;
      let ax = 0;
      let ay = 0;
      const rs = mode === "spread" ? W * 0.24 : 20;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const q = P[j]!;
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        const d = Math.sqrt(dx * dx + dy * dy) + 0.01;
        if (d < rs) {
          const g = ((1 - d / rs) * (mode === "spread" ? 90 : 420)) / d;
          ax += dx * g;
          ay += dy * g;
        }
      }
      if (mode === "close") {
        const dx = goal.x - p.x;
        const dy = goal.y - p.y;
        const d = Math.sqrt(dx * dx + dy * dy) + 0.01;
        const pull = Math.min(80, Math.max(0, d - 26) * 2.4);
        ax += (dx / d) * pull - (dy / d) * 30;
        ay += (dy / d) * pull + (dx / d) * 30;
      } else {
        // Wander.
        p.a += (Math.random() - 0.5) * 2.4 * dt;
        ax += Math.cos(p.a) * 16;
        ay += Math.sin(p.a) * 16;
      }
      const m = 0.1;
      if (p.x < W * m) ax += (W * m - p.x) * 4;
      if (p.x > W * (1 - m)) ax -= (p.x - W * (1 - m)) * 4;
      if (p.y < H * m) ay += (H * m - p.y) * 4;
      if (p.y > H * (1 - m)) ay -= (p.y - H * (1 - m)) * 4;
      p.vx += ax * dt;
      p.vy += ay * dt;
      const sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy) || 1;
      const lo = mode === "close" ? 14 : 10;
      const hi = mode === "close" ? 62 : 26;
      const cl = sp > hi ? hi / sp : sp < lo ? lo / sp : 1;
      p.vx *= cl;
      p.vy *= cl;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (mode === "spread" && (!p.tick || t - p.tick > 0.16)) {
        p.tick = t;
        p.trail.push(p.x, p.y);
        if (p.trail.length > 60) p.trail.splice(0, 2);
      }
    }
  }

  function dart(x: number, y: number, a: number, size: number, stroke: string, fillStyle: string | null): void {
    const c = Math.cos(a);
    const s = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(x + c * size, y + s * size);
    ctx.lineTo(x - c * size * 0.7 - s * size * 0.52, y - s * size * 0.7 + c * size * 0.52);
    ctx.lineTo(x - c * size * 0.3, y - s * size * 0.3);
    ctx.lineTo(x - c * size * 0.7 + s * size * 0.52, y - s * size * 0.7 - c * size * 0.52);
    ctx.closePath();
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.15;
    ctx.lineJoin = "round";
    ctx.stroke();
  }

  function draw(): void {
    if (!W) return;
    const { tint, gold } = colours;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (mode === "pass") {
      const src = P[SOURCE]!;
      for (let i = 0; i < n; i++) {
        const p = P[i]!;
        if (p.src) continue;
        const agree = 1 - Math.min(1, Math.abs(wrapAngle(p.a - src.a)) / 1.2);
        dart(p.x, p.y, p.a, 7.5, `rgba(${tint},${0.32 + 0.6 * agree})`, agree > 0.8 ? `rgba(${tint},0.16)` : null);
      }
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(src.x, src.y, W * 0.2, 0, 6.283);
      ctx.strokeStyle = `rgba(${gold},0.4)`;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
      dart(src.x, src.y, src.a, 9, `rgb(${gold})`, `rgba(${gold},0.9)`);
      return;
    }
    if (mode === "spread") {
      ctx.lineWidth = 1;
      ctx.setLineDash([1.5, 4]);
      for (let i = 0; i < n; i++) {
        const p = P[i]!;
        if (p.trail.length < 4) continue;
        ctx.beginPath();
        ctx.moveTo(p.trail[0]!, p.trail[1]!);
        for (let k = 2; k < p.trail.length; k += 2) ctx.lineTo(p.trail[k]!, p.trail[k + 1]!);
        ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = `rgba(${tint},0.3)`;
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    if (mode === "close") {
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(goal.x, goal.y, 40, 0, 6.283);
      ctx.strokeStyle = `rgba(${gold},0.55)`;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(goal.x, goal.y, 3, 0, 6.283);
      ctx.fillStyle = `rgb(${gold})`;
      ctx.fill();
    }
    for (let i = 0; i < n; i++) {
      const p = P[i]!;
      let near = false;
      if (mode === "close") {
        const dx = goal.x - p.x;
        const dy = goal.y - p.y;
        near = dx * dx + dy * dy < 46 * 46;
      }
      dart(p.x, p.y, Math.atan2(p.vy, p.vx), 7.5, `rgba(${tint},${near ? 0.95 : 0.7})`, near ? `rgba(${tint},0.18)` : null);
    }
  }

  function resize(): void {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const first = !W;
    W = w;
    H = h;
    if (first) {
      seed();
      for (let k = 0; k < STUDY_WARM_STEPS; k++) step(1 / 40);
    }
    draw();
  }

  function frame(now: number): void {
    raf = 0;
    if (!running) return;
    const dt = Math.min(0.04, (now - last) / 1000 || 0.016);
    last = now;
    step(dt);
    draw();
    raf = requestAnimationFrame(frame);
  }

  function play(): void {
    const should = !destroyed && visible && !document.hidden && !reduce && canvas.clientWidth > 0;
    if (should && !running) {
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
    if (!should) {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", play);
  let observer: IntersectionObserver | null = null;
  if ("IntersectionObserver" in window) {
    observer = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? visible;
      play();
    });
    observer.observe(canvas);
  }
  const unwatchTheme = watchTheme(canvas, () => {
    colours = coloursOf(canvas);
    draw();
  });
  resize();
  play();

  return {
    refresh() {
      if (destroyed) return;
      resize();
      play();
    },
    destroy() {
      destroyed = true;
      play();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", play);
      observer?.disconnect();
      observer = null;
      unwatchTheme();
    },
  };
}
