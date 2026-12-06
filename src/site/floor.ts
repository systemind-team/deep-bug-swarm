/**
 * The floor: a picture of a review's swarm at work, drawn on a 2D canvas. Every agent is a small
 * robot at a device: a laptop it types on, a tall screen of code it reads line by line, or a phone
 * it taps. They run tests, talk to each other, raise suspects (gold) and send them to the red team
 * (red antennas), who run a test for each one: a test that fails proves the bug (red), and a
 * suspect that cannot be made to fail is dismissed (grey).
 *
 * It is an illustration, not a reading of any run: the events are drawn from a seeded generator at
 * the rates a real review shows (about one suspect in four is proved). Framework-free, like
 * `flock.ts`: a mount takes a canvas and gives back `destroy`, which undoes everything it did.
 */

export type FloorCounts = { agents: number; suspects: number; proved: number; dismissed: number; messages: number };
export type FloorOptions = {
  /** How many agents to draw. */
  agents?: number;
  /** Told the tallies each time one changes. */
  onCount?: (counts: FloorCounts) => void;
  /** Start again from zero once this many bugs are proved; 0 never does. */
  loopAt?: number;
};
export type Floor = { destroy(): void };

type Device = "laptop" | "reader" | "phone";
type Agent = {
  x: number; y: number; seed: number; device: Device; red: boolean; shade: number;
  /** Until when the agent is busy with a suspect of its own, or with a test. */
  busy: number;
  testFrom: number; testUntil: number;
  /** A colour its screen shows until a time: a test's result, a suspect's line. */
  flash: string | null; flashUntil: number;
  /** A glyph rising from its antenna. */
  glyph: Glyph | null; glyphColour: string; glyphFrom: number;
  speakUntil: number;
  /** Bugs of its own that were proved: a red flag on its device. */
  flags: number;
  nextTest: number;
};
type Glyph = "?" | "!" | "x" | "ok" | "dots";
type Message = { from: number; to: number; start: number; end: number; colour: string; size: number; arrive?: () => void };

const GLYPHS: Record<Glyph, readonly string[]> = {
  "?": ["111", "001", "011", "000", "010"],
  "!": ["010", "010", "010", "000", "010"],
  x: ["101", "010", "101"],
  ok: ["001", "101", "010"],
  dots: ["10101"],
};

/** A small seeded generator, so the floor is the same picture each time it is opened. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (a: number, b: number): number => {
  let h = (a * 374761393 + b * 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
};

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function mountFloor(canvas: HTMLCanvasElement, options: FloorOptions = {}): Floor {
  const context = canvas.getContext("2d");
  const host = canvas.parentElement;
  if (!context || !host) return { destroy() {} };
  const ctx = context;
  const total = Math.max(1, Math.min(512, Math.floor(options.agents ?? 128)));
  const loopAt = options.loopAt ?? 9;
  const reduce = prefersReducedMotion();

  // The page's own colours, read once from the style sheet's tokens.
  const style = window.getComputedStyle(canvas);
  const token = (name: string, fallback: string): string => style.getPropertyValue(name).trim() || fallback;
  const C = {
    tint: token("--tint", "#b9d9eb"), gold: token("--gold", "#e9b44c"), crit: token("--crit", "#ff6b5e"), ok: token("--ok", "#57c794"),
    soft: token("--soft", "#a7b8cb"), faint: token("--faint", "#6d8098"), ink: token("--ink", "#eef4fa"), deep: token("--deep", "#081325"), night: token("--night", "#040a15"),
    line: token("--line-strong", "rgba(185,217,235,0.26)"),
  };

  let W = 0;
  let H = 0;
  let U = 4;
  let cols = 16;
  let cellW = 0;
  let cellH = 0;
  let padTop = 0;
  let agents: Agent[] = [];
  let reds: number[] = [];
  let builders: number[] = [];
  let messages: Message[] = [];
  let random = generator(20261206);
  let t = 0;
  let nextTalk = 0;
  let nextSuspect = 0;
  let restartAt = 0;
  const counts: FloorCounts = { agents: total, suspects: 0, proved: 0, dismissed: 0, messages: 0 };
  let said = "";
  let raf = 0;
  let last = 0;
  let visible = true;
  let destroyed = false;

  function tell(): void {
    const now = `${counts.suspects}/${counts.proved}/${counts.dismissed}/${Math.floor(counts.messages / 5)}`;
    if (now === said) return;
    said = now;
    options.onCount?.({ ...counts });
  }

  function seed(): void {
    random = generator(20261206);
    agents = [];
    reds = [];
    builders = [];
    messages = [];
    events.length = 0;
    t = 0;
    nextTalk = 0;
    nextSuspect = 0.4;
    restartAt = 0;
    counts.suspects = counts.proved = counts.dismissed = counts.messages = 0;
    for (let index = 0; index < total; index += 1) {
      // One seat in eight is the red team, spread over the floor and not in a row of its own.
      const red = hash(index, 7) % 8 === 0;
      const pick = random();
      const device: Device = red ? "laptop" : pick < 0.45 ? "laptop" : pick < 0.78 ? "reader" : "phone";
      agents.push({ x: 0, y: 0, seed: hash(index, 99), device, red, shade: 0.62 + 0.38 * random(), busy: 0, testFrom: 0, testUntil: 0, flash: null, flashUntil: 0, glyph: null, glyphColour: C.tint, glyphFrom: 0, speakUntil: 0, flags: 0, nextTest: 1 + random() * 6 });
      (red ? reds : builders).push(index);
    }
    if (!reds.length) reds.push(0);
    if (!builders.length) builders.push(0);
    place();
  }

  function place(): void {
    agents.forEach((agent, index) => {
      agent.x = (index % cols) * cellW + (cellW - 16 * U) / 2;
      agent.y = padTop + Math.floor(index / cols) * cellH;
    });
  }

  function measure(): void {
    const width = Math.max(240, Math.floor(host!.clientWidth));
    cols = width >= 900 ? 16 : width >= 520 ? 12 : 8;
    cols = Math.min(cols, total);
    cellW = width / cols;
    U = Math.max(2, Math.floor(cellW / 16.4));
    cellH = U * 16;
    padTop = U * 5;
    const rows = Math.ceil(total / cols);
    W = width;
    H = padTop + rows * cellH + U;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    place();
  }

  /** Where an agent speaks from and is spoken to: the tip of its antenna. */
  const tipX = (agent: Agent): number => agent.x + 4.5 * U;
  const tipY = (agent: Agent): number => agent.y + 1.5 * U;

  function say(index: number, glyph: Glyph, colour: string): void {
    const agent = agents[index]!;
    agent.glyph = glyph;
    agent.glyphColour = colour;
    agent.glyphFrom = t;
    agent.speakUntil = t + 0.45;
  }

  function send(from: number, to: number, colour: string, size: number, arrive?: () => void): void {
    if (from === to) return arrive?.();
    const a = agents[from]!;
    const b = agents[to]!;
    const distance = Math.hypot(tipX(b) - tipX(a), tipY(b) - tipY(a));
    messages.push({ from, to, start: t, end: t + 0.7 + distance / 360, colour, size, arrive });
    counts.messages += 1;
  }

  /** Someone near `index`, or anyone: agents mostly talk to those reading the code next to theirs. */
  function partner(index: number): number {
    if (random() < 0.25) return Math.floor(random() * total);
    const col = (index % cols) + Math.round((random() - 0.5) * 6);
    const row = Math.floor(index / cols) + Math.round((random() - 0.5) * 4);
    const other = Math.max(0, Math.min(Math.ceil(total / cols) - 1, row)) * cols + Math.max(0, Math.min(cols - 1, col));
    return other < total ? other : index;
  }

  function raiseSuspect(): void {
    const free = builders.filter((index) => agents[index]!.busy <= t);
    const judges = reds.filter((index) => agents[index]!.busy <= t);
    if (!free.length || !judges.length) return;
    const finder = free[Math.floor(random() * free.length)]!;
    const judge = judges[Math.floor(random() * judges.length)]!;
    const proved = random() < 0.25;
    const takes = 1.5 + random() * 1.4;
    counts.suspects += 1;
    agents[finder]!.busy = t + 8;
    agents[finder]!.flash = C.gold;
    agents[finder]!.flashUntil = t + 1.4;
    agents[judge]!.busy = t + 8;
    say(finder, "?", C.gold);
    send(finder, judge, C.gold, 1.25, () => {
      const red = agents[judge]!;
      red.testFrom = t;
      red.testUntil = t + takes;
      red.busy = t + takes + 0.9;
      events.push({ at: t + takes, run: () => {
        red.flash = proved ? C.crit : C.faint;
        red.flashUntil = t + 0.9;
        say(judge, proved ? "x" : "ok", proved ? C.crit : C.soft);
        send(judge, finder, proved ? C.crit : C.faint, proved ? 1.35 : 0.9, () => {
          const builder = agents[finder]!;
          builder.busy = t + 0.6;
          if (proved) {
            counts.proved += 1;
            builder.flags += 1;
            builder.flash = C.crit;
            builder.flashUntil = t + 1.1;
            say(finder, "!", C.crit);
          } else counts.dismissed += 1;
        });
      } });
    });
  }

  const events: Array<{ at: number; run: () => void }> = [];

  function step(dt: number): void {
    t += dt;
    if (restartAt) {
      if (t >= restartAt) seed();
      return settle();
    }
    while (t >= nextTalk) {
      const from = Math.floor(random() * total);
      const to = partner(from);
      if (to !== from) {
        say(from, "dots", C.tint);
        send(from, to, C.tint, 0.9);
      }
      nextTalk += (0.05 + random() * 0.11) * Math.max(0.35, 128 / total);
    }
    while (t >= nextSuspect) {
      raiseSuspect();
      nextSuspect += (0.55 + random() * 0.8) * Math.max(0.5, 128 / total);
    }
    // Everyone tests their own work now and then: a pass most times, a failure sometimes.
    for (const agent of agents) {
      if (t < agent.nextTest) continue;
      agent.nextTest = t + 3 + random() * 7;
      if (agent.flashUntil > t || agent.testUntil > t) continue;
      agent.flash = random() < 0.82 ? C.ok : C.crit;
      agent.flashUntil = t + 0.5;
    }
    settle();
    if (loopAt && counts.proved >= loopAt && !messages.length && !events.length) restartAt = t + 4;
  }

  function settle(): void {
    for (let index = events.length - 1; index >= 0; index -= 1) {
      if (events[index]!.at <= t) events.splice(index, 1)[0]!.run();
    }
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index]!.end <= t) messages.splice(index, 1)[0]!.arrive?.();
    }
    tell();
  }

  const px = (agent: Agent, x: number, y: number, w: number, h: number, colour: string, alpha = 1): void => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = colour;
    ctx.fillRect(Math.round(agent.x + x * U), Math.round(agent.y + y * U), Math.round(w * U), Math.round(h * U));
  };

  /** Lines of code on a screen: each row's length comes from the agent's seed and how far it has scrolled. */
  function code(agent: Agent, x: number, y: number, width: number, rows: number, speed: number, typed: boolean): void {
    const scrolled = t * speed + (agent.seed % 97);
    const whole = Math.floor(scrolled);
    const highlight = agent.flash === C.gold && agent.flashUntil > t;
    for (let row = 0; row < rows; row += 1) {
      const key = hash(agent.seed, whole + row);
      let length = 1 + (key % width);
      const indent = key % 5 === 0 && width > 3 ? 1 : 0;
      length = Math.max(1, Math.min(width - indent, length));
      // The last row is the one being typed: it grows to its length, then the screen scrolls.
      if (typed && row === rows - 1) length = Math.max(1, Math.ceil(length * (scrolled - whole)));
      const gold = highlight && row === Math.floor(rows / 2);
      px(agent, x + indent, y + row, length, 0.55, gold ? C.gold : key % 7 === 0 ? C.soft : C.faint, gold ? 1 : 0.9);
    }
  }

  function screen(agent: Agent, x: number, y: number, w: number, h: number): boolean {
    px(agent, x, y, w, h, C.deep);
    if (agent.flash && agent.flash !== C.gold && agent.flashUntil > t) {
      px(agent, x, y, w, h, agent.flash, 0.3 + 0.55 * Math.min(1, (agent.flashUntil - t) / 0.4));
      return true;
    }
    return false;
  }

  function drawAgent(agent: Agent): void {
    const tick = t + (agent.seed % 1000) / 250;
    const body = agent.red ? C.soft : C.tint;
    const blink = tick % 4.3 < 0.12;
    const speaking = agent.speakUntil > t;
    const testing = agent.testUntil > t;
    const busyHands = agent.device === "laptop" ? Math.floor(tick * 7) % 2 : agent.device === "phone" ? Math.floor(tick * 3.1) % 3 === 0 ? 1 : 0 : Math.floor(tick * 0.7) % 4 === 0 ? 1 : 0;

    // The desk.
    px(agent, 1, 12, 14, 0.3, C.line, 1);

    // Antenna, head, eyes, neck, body, arm.
    px(agent, 4, 2, 1, 1, body, agent.shade * 0.75);
    px(agent, 4, 1, 1, 1, agent.red ? C.crit : speaking ? C.ink : body, agent.red || speaking ? 1 : agent.shade);
    px(agent, 2, 3, 5, 4, body, agent.shade);
    if (agent.red) px(agent, 2, 3, 5, 1, C.crit, 0.95);
    if (!blink) {
      px(agent, 4, 5, 1, 1, C.night, 0.95);
      px(agent, 6, 5, 1, 1, C.night, 0.95);
    }
    px(agent, 4, 7, 1, 1, body, agent.shade * 0.7);
    px(agent, 2, 8, 5, 4, body, agent.shade * 0.82);

    if (agent.device === "laptop") {
      px(agent, 7, 9 - busyHands * 0.5, 2, 1, body, agent.shade * 0.82);
      px(agent, 8, 4, 7, 6, C.line, 1);
      if (!screen(agent, 9, 5, 5, 4)) {
        if (testing) {
          // A test under way: the lines it has run so far, and a bar that fills.
          const done = (t - agent.testFrom) / (agent.testUntil - agent.testFrom);
          code(agent, 9.4, 5.4, 4, 2, 5, false);
          px(agent, 9.4, 8, 4.2, 0.6, C.faint, 0.5);
          px(agent, 9.4, 8, 4.2 * done, 0.6, C.gold, 1);
        } else code(agent, 9.4, 5.5, 4, 3, 1.6, true);
      }
      px(agent, 7, 10, 9, 1, C.line, 1);
      px(agent, 7, 11, 9, 0.5, C.faint, 0.5);
    } else if (agent.device === "reader") {
      px(agent, 7, 10, 1.5, 1, body, agent.shade * 0.82);
      px(agent, 9, 1, 6, 9, C.line, 1);
      if (!screen(agent, 10, 2, 4, 7)) code(agent, 10.3, 2.5, 3.4, 6, 0.9, false);
      px(agent, 11, 10, 2, 1, C.line, 1);
      px(agent, 10, 11, 4, 0.6, C.line, 1);
    } else {
      // A phone, held up; the thumb comes down on it.
      px(agent, 7, 8 - busyHands * 0.6, 3, 1, body, agent.shade * 0.82);
      px(agent, 10, 4, 4, 7, C.line, 1);
      if (!screen(agent, 11, 5, 2, 5)) {
        const page = Math.floor(tick * 0.8);
        for (let row = 0; row < 3; row += 1) {
          const key = hash(agent.seed, page + row);
          px(agent, 11.3, 5.4 + row * 1.5, key % 2 ? 1.4 : 0.9, 0.9, [C.tint, C.faint, C.soft][key % 3]!, 0.9);
        }
        if (busyHands) px(agent, 11.6, 8.6, 0.8, 0.8, C.ink, 0.9);
      }
    }

    // A bug of this agent's that was proved: a small red flag on its device.
    for (let flag = 0; flag < Math.min(3, agent.flags); flag += 1) {
      px(agent, 14.6 - flag * 1.6, agent.device === "reader" ? -0.6 : agent.device === "phone" ? 2.4 : 2.4, 0.4, 1.8, C.crit);
      px(agent, 13.4 - flag * 1.6, agent.device === "reader" ? -0.6 : 2.4, 1.2, 0.9, C.crit);
    }

    // What it is saying, rising from its antenna.
    if (agent.glyph) {
      const age = (t - agent.glyphFrom) / 1.1;
      if (age >= 1) agent.glyph = null;
      else {
        const rows = GLYPHS[agent.glyph];
        const size = 0.62;
        const width = rows[0]!.length * size;
        const lift = -0.5 - age * 1.3;
        rows.forEach((row, r) => {
          for (let c = 0; c < row.length; c += 1) if (row[c] === "1") px(agent, 4.5 - width / 2 + c * size, lift - (rows.length - r) * size, size, size, agent.glyphColour, 1 - age * age);
        });
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawMessage(message: Message): void {
    const a = agents[message.from]!;
    const b = agents[message.to]!;
    const x0 = tipX(a);
    const y0 = tipY(a);
    const x1 = tipX(b);
    const y1 = tipY(b);
    const distance = Math.hypot(x1 - x0, y1 - y0);
    // The path bows upward, more for a longer way, like something thrown.
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2 - Math.min(110, 18 + distance * 0.22);
    const progress = Math.min(1, (t - message.start) / (message.end - message.start));
    const eased = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
    const at = (p: number): [number, number] => [(1 - p) * (1 - p) * x0 + 2 * (1 - p) * p * cx + p * p * x1, (1 - p) * (1 - p) * y0 + 2 * (1 - p) * p * cy + p * p * y1];
    ctx.strokeStyle = message.colour;
    ctx.lineCap = "round";
    const tail = 14;
    for (let piece = 0; piece < tail; piece += 1) {
      const from = Math.max(0, eased - (piece + 1) * 0.03);
      const to = Math.max(0, eased - piece * 0.03);
      if (to <= 0) break;
      const [fx, fy] = at(from);
      const [tx, ty] = at(to);
      ctx.globalAlpha = 0.7 * (1 - piece / tail);
      ctx.lineWidth = Math.max(1, U * 0.32 * message.size * (1 - piece / tail));
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    const [hx, hy] = at(eased);
    ctx.globalAlpha = 1;
    ctx.fillStyle = message.colour;
    const r = Math.max(1.5, U * 0.42 * message.size);
    ctx.fillRect(Math.round(hx - r), Math.round(hy - r), Math.round(r * 2), Math.round(r * 2));
  }

  function draw(): void {
    ctx.clearRect(0, 0, W, H);
    for (const agent of agents) drawAgent(agent);
    for (const message of messages) drawMessage(message);
    ctx.globalAlpha = 1;
  }

  function frame(now: number): void {
    raf = 0;
    if (destroyed || !visible) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    step(dt);
    draw();
    raf = window.requestAnimationFrame(frame);
  }

  function run(): void {
    if (reduce || raf || destroyed || !visible) return;
    last = 0;
    raf = window.requestAnimationFrame(frame);
  }

  measure();
  seed();
  // The first frame is never an empty floor: the picture starts some seconds into the work.
  for (let warm = 0; warm < 280; warm += 1) step(0.033);
  draw();
  run();

  const resized = typeof ResizeObserver === "function" ? new ResizeObserver(() => { measure(); draw(); }) : null;
  resized?.observe(host);
  const seen = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting) && !document.hidden;
    if (visible) run();
  }) : null;
  seen?.observe(canvas);
  const hidden = () => {
    visible = !document.hidden;
    if (visible) run();
  };
  document.addEventListener("visibilitychange", hidden);

  return {
    destroy() {
      destroyed = true;
      if (raf) window.cancelAnimationFrame(raf);
      resized?.disconnect();
      seen?.disconnect();
      document.removeEventListener("visibilitychange", hidden);
    },
  };
}
