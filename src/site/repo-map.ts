/**
 * The repository map: a picture of a review's swarm at work, drawn on a 2D canvas.
 *
 * The wall on the left is a repository as an editor's minimap shows one: file after file, each
 * line a few short bars. Every agent is a cursor in it. A reader takes a stretch of a file, reads
 * it line by line, and jumps to the next stretch nobody has taken; what has been read stays darker,
 * so the wall fills in. A line a reader distrusts turns gold. A red-team cursor flies to it and
 * runs a test: a test that fails turns the line red (a proved bug), one that cannot be made to fail
 * clears it. A fixer then patches a proved line until its test passes, and the line turns green.
 * The column on the right is the swarm's Room, in the words a review's Room really uses
 * (`CLAIM`, `SUSPECT`, `PROVED`, `DISMISSED`).
 *
 * It is an illustration, not a reading of any run: files, lines and bugs come from a seeded
 * generator, at the rates a real review shows (about one suspect in three is proved). In a real
 * review, fixes are started one at a time by the person; here they follow on their own so the
 * whole path is on one screen.
 *
 * The moment a test fails is given weight the way a game gives a hit weight: the line is drawn for
 * one beat as a solid bar of the failing colour (an impact frame), and the whole picture holds
 * still for a moment (a hitstop) before the work goes on. At most one such beat in a while, so a
 * large swarm does not stutter. Framework-free: a mount takes a canvas and gives back `destroy`,
 * which undoes everything it did.
 */

export type MapCounts = { agents: number; lines: number; read: number; suspects: number; proved: number; dismissed: number; fixed: number };
export type MapOptions = {
  /** How many agents to draw. */
  agents?: number;
  /** Told the tallies each time one changes. */
  onCount?: (counts: MapCounts) => void;
  /** Draw the tallies inside the picture too, for a recording that has no page around it. */
  hud?: boolean;
  /** Leave the Room column out: the wall alone. */
  room?: boolean;
};
export type RepoMap = { destroy(): void };

/** The margin inside the picture. */
const PAD = 16;
/** A failing test holds the picture this long (seconds), the first part of it as the impact frame. */
const HIT_HOLD = 0.11;
const HIT_FLASH = 0.05;
/** The shortest time between two holds, on the picture's own clock. */
const HIT_EVERY = 1.6;
const UNREAD = 0;
const READ = 1;
const SUSPECT = 2;
const PROVED = 3;
const FIXED = 4;

type Line = { x: number; y: number; w: number; bars: number[]; state: number; file: number; no: number; blank: boolean };
type FileBox = { name: string; x: number; y: number };
type Chunk = { first: number; count: number; taken: boolean };
type Flight = { x0: number; y0: number; x1: number; y1: number; from: number; until: number };
type Role = "read" | "red" | "fix";
type Agent = {
  role: Role; name: string; x: number; y: number; line: number; left: number; scan: number; speed: number;
  flight: Flight | null; then: (() => void) | null; busyUntil: number; idle: boolean; tag: boolean;
};
type Case = { id: string; line: number; what: string; fails: string; stage: "raised" | "testing" | "proved" | "patching" | "done"; red: number; fix: number; until: number };
type Chip = { x: number; y: number; text: string; colour: string; from: number; until: number };
type Said = { who: string; role: Role; verb: string; rest: string; at: number };

const DIRS = ["src/api", "src/services", "src/jobs", "src/pages", "src/db", "src/auth", "src/lib", "src/queue", "src/billing", "src/cache", "test", "scripts"];
const NAMES = ["export", "wallet", "import", "dashboard", "session", "ledger", "invoice", "webhook", "retry", "tenant", "upload", "search", "rates", "migrate", "tokens", "mailer", "locks", "paging", "schema", "router", "worker", "refund", "audit", "limits"];
const BUGS = [
  ["tenant filter missing on export", "expected 403, got 200"],
  ["balance checked before the lock", "two withdrawals both pass"],
  ["retry writes the import twice", "expected 1 row, got 2"],
  ["a query per invoice inside the loop", "201 queries, expected 2"],
  ["token compared with ==", "timing differs by prefix"],
  ["offset wraps after 2^31 rows", "expected 2147483648, got -2147483648"],
  ["cache key ignores the locale", "expected fr, got en"],
  ["file handle leaks on the error path", "1024 handles open after 1024 errors"],
  ["timeout swallowed, job marked done", "expected failed, got done"],
  ["path joined before it is normalised", "read outside the upload folder"],
  ["pagination skips the last page", "expected 41 items, got 40"],
  ["signature checked after parsing", "unsigned body reached the handler"],
  ["stale read between check and write", "expected conflict, got overwrite"],
  ["queue grows without bound", "9 GB held by a slow consumer"],
] as const;
const CLEARED = ["validated by the caller", "handled two lines above", "guarded upstream", "the test passes as written", "unreachable from any route"];

/** A small seeded generator, so the map is the same picture each time it is opened. */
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

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function mountRepoMap(canvas: HTMLCanvasElement, options: MapOptions = {}): RepoMap {
  const context = canvas.getContext("2d");
  const host = canvas.parentElement;
  if (!context || !host) return { destroy() {} };
  const ctx = context;
  const total = Math.max(4, Math.min(1024, Math.floor(options.agents ?? 128)));
  const withRoom = options.room !== false;
  const reduce = prefersReducedMotion();

  // The page's own colours, read once from the style sheet's tokens.
  const style = window.getComputedStyle(canvas);
  const token = (name: string, fallback: string): string => style.getPropertyValue(name).trim() || fallback;
  const C = {
    ink: token("--ink", "#0b1b33"), soft: token("--soft", "#3d4d64"), faint: token("--faint", "#56667c"), tint: token("--tint", "#1b4f8a"),
    brand: token("--brand", "#1f6fbf"), gold: token("--gold", "#8c600f"), crit: token("--crit", "#c2362b"), ok: token("--ok", "#187550"),
    deep: token("--deep", "#ffffff"), night: token("--night", "#f5f7fa"), line: token("--line", "rgba(11,27,51,0.12)"),
    mono: token("--mono", "ui-monospace, Menlo, monospace"),
  };

  let W = 0;
  let H = 0;
  let wallW = 0;
  let pitch = 4;
  let lines: Line[] = [];
  let files: FileBox[] = [];
  let chunks: Chunk[] = [];
  let agents: Agent[] = [];
  let cases: Case[] = [];
  let waiting: Case[] = [];
  let chips: Chip[] = [];
  let said: Said[] = [];
  let random = generator(1);
  let round = 0;
  let t = 0;
  let unread = 0;
  let chance = 0;
  let endAt = 0;
  let fade = 0;
  /** The last line a test just proved, and how much of the hold is left, in real seconds. */
  let hit = -1;
  let hold = 0;
  let lastHit = -HIT_EVERY;
  /** Fast-forwarding the first frame: nothing holds. */
  let priming = false;
  let wall: HTMLCanvasElement | null = null;
  let wallCtx: CanvasRenderingContext2D | null = null;
  let dpr = 1;
  const counts: MapCounts = { agents: total, lines: 0, read: 0, suspects: 0, proved: 0, dismissed: 0, fixed: 0 };
  let told = "";
  let raf = 0;
  let last = 0;
  let visible = true;
  let destroyed = false;

  function tell(): void {
    const now = `${Math.floor((counts.read / Math.max(1, counts.lines)) * 100)}/${counts.suspects}/${counts.proved}/${counts.dismissed}/${counts.fixed}`;
    if (now === told) return;
    told = now;
    options.onCount?.({ ...counts });
  }

  /** A line drawn onto the wall in the colours of its state. The wall is redrawn a line at a time, never whole. */
  function paint(index: number): void {
    const line = lines[index];
    if (!line || !wallCtx || line.blank) return;
    const g = wallCtx;
    const h = Math.max(1.5, pitch - 2);
    g.clearRect(line.x - 2, line.y - 1, line.w + 4, pitch + 1);
    if (line.state >= SUSPECT) {
      g.fillStyle = line.state === SUSPECT ? C.gold : line.state === PROVED ? C.crit : C.ok;
      g.globalAlpha = 0.2;
      g.fillRect(line.x - 2, line.y - 0.5, line.w + 4, pitch);
      // A mark in the gutter, so a found line is seen from across the wall.
      g.globalAlpha = 1;
      g.fillRect(line.x - 2, line.y - 1, 2, pitch + 1);
    }
    for (let i = 0; i < line.bars.length; i += 3) {
      const kind = line.bars[i + 2]!;
      if (line.state === UNREAD) { g.globalAlpha = 0.2; g.fillStyle = C.faint; }
      else if (line.state === READ) { g.globalAlpha = kind === 0 ? 0.62 : 0.8; g.fillStyle = kind === 1 ? C.brand : kind === 2 ? C.gold : C.soft; }
      else { g.globalAlpha = 0.95; g.fillStyle = line.state === SUSPECT ? C.gold : line.state === PROVED ? C.crit : C.ok; }
      g.fillRect(line.x + line.bars[i]!, line.y, line.bars[i + 1]!, h);
    }
    g.globalAlpha = 1;
  }

  function setState(index: number, state: number): void {
    const line = lines[index];
    if (!line) return;
    if (line.state === UNREAD && state !== UNREAD) { unread -= 1; counts.read += 1; }
    line.state = state;
    paint(index);
  }

  function build(): void {
    random = generator(20261207 + round * 7919);
    const rnd = random;
    lines = []; files = []; chunks = []; agents = []; cases = []; waiting = []; chips = []; said = [];
    t = 0; endAt = 0; hit = -1; hold = 0; lastHit = -HIT_EVERY;
    counts.read = 0; counts.suspects = 0; counts.proved = 0; counts.dismissed = 0; counts.fixed = 0;

    // More agents, a larger repository: finer lines and narrower files.
    pitch = total > 512 ? 3 : total > 96 ? 4 : total > 32 ? 5 : 6;
    const colW = total > 512 ? 46 : total > 96 ? 76 : total > 32 ? 96 : 120;
    const gap = total > 512 ? 9 : 14;
    wallW = withRoom && W >= 720 ? Math.floor(W * 0.7) : W;
    const cols = Math.max(2, Math.floor((wallW + gap) / (colW + gap)));
    const span = (wallW - 3 - gap * (cols - 1)) / cols;
    const head = total > 512 ? 9 : 12;
    let fileNo = 0;
    for (let col = 0; col < cols; col += 1) {
      const x = 3 + col * (span + gap);
      let y = 4;
      while (y + head + pitch * 6 < H - 4) {
        const room = Math.floor((H - 4 - y - head) / pitch);
        const want = 10 + Math.floor(rnd() * (total > 512 ? 60 : 44));
        const count = room - want < 10 ? room : want;
        const name = `${DIRS[Math.floor(rnd() * DIRS.length)]}/${NAMES[Math.floor(rnd() * NAMES.length)]}.ts`;
        files.push({ name, x, y });
        const first = lines.length;
        let indent = 0;
        for (let no = 0; no < count; no += 1) {
          const blank = no > 0 && rnd() < 0.09;
          const r = rnd();
          indent = Math.max(0, Math.min(4, indent + (r < 0.22 ? 1 : r < 0.42 ? -1 : 0)));
          const bars: number[] = [];
          const start = indent * (span * 0.06);
          const width = Math.max(span * 0.22, (span - start) * (0.3 + rnd() * 0.68));
          let at = start;
          while (at < start + width - 3) {
            const len = Math.min(start + width - at, 4 + rnd() * span * 0.3);
            const k = rnd();
            bars.push(at, len, k < 0.12 ? 1 : k < 0.18 ? 2 : 0);
            at += len + 2.5;
          }
          lines.push({ x, y: y + head + no * pitch, w: span, bars, state: UNREAD, file: fileNo, no: no + 1, blank });
        }
        // A file is read in stretches, each taken by one agent.
        const readers = Math.max(1, total - Math.round(total / 5) - Math.max(1, Math.round(total / 16)));
        const stretch = Math.max(4, Math.min(16, Math.round(((H / pitch) * cols) / (readers * 2.3))));
        for (let at = 0; at < count; at += stretch) chunks.push({ first: first + at, count: Math.min(stretch, count - at), taken: false });
        y += head + count * pitch + (total > 512 ? 6 : 9);
        fileNo += 1;
      }
    }
    unread = lines.filter((line) => !line.blank).length;
    counts.lines = unread;

    wall = document.createElement("canvas");
    wall.width = Math.max(1, Math.round(wallW * dpr));
    wall.height = Math.max(1, Math.round(H * dpr));
    wallCtx = wall.getContext("2d");
    if (wallCtx) {
      wallCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      wallCtx.font = `${total > 512 ? 7 : 8.5}px ${C.mono}`;
      wallCtx.textBaseline = "top";
      for (const file of files) {
        wallCtx.globalAlpha = 0.7;
        wallCtx.fillStyle = C.faint;
        wallCtx.fillText(file.name, file.x, file.y, span);
      }
      wallCtx.globalAlpha = 1;
      for (let i = 0; i < lines.length; i += 1) paint(i);
    }

    const reds = Math.max(1, Math.round(total / 5));
    const fixers = Math.max(1, Math.round(total / 16));
    const readers = Math.max(1, total - reds - fixers);
    // The whole repository is read in about this many seconds, whatever the size of the swarm.
    const seconds = total > 512 ? 16 : 20;
    const speed = Math.max(0.3, Math.min(2.4, counts.lines / (readers * seconds)));
    chance = Math.max(6, Math.min(64, Math.round(total / 5.5))) / Math.max(1, counts.lines);
    const tagEvery = total > 512 ? 0 : total > 96 ? 9 : 4;
    const make = (role: Role, n: number): Agent => ({
      role, name: `${role}-${String(n + 1).padStart(total > 99 ? 3 : 2, "0")}`, x: rnd() * wallW, y: rnd() * H, line: -1, left: 0, scan: rnd(), speed: speed * (0.7 + rnd() * 0.6),
      flight: null, then: null, busyUntil: 0, idle: true, tag: tagEvery > 0 && n % tagEvery === 0,
    });
    for (let n = 0; n < readers; n += 1) agents.push(make("read", n));
    for (let n = 0; n < reds; n += 1) agents.push(make("red", n));
    for (let n = 0; n < fixers; n += 1) agents.push(make("fix", n));
    // Readers begin spread over the wall, each in a stretch of its own.
    for (const agent of agents) if (agent.role === "read") claim(agent, true);
  }

  function say(agent: Agent, verb: string, rest: string): void {
    said.push({ who: agent.name, role: agent.role, verb, rest, at: t });
    if (said.length > 40) said.splice(0, said.length - 40);
  }

  function fly(agent: Agent, x: number, y: number, then: () => void, quick = false): void {
    const distance = Math.hypot(x - agent.x, y - agent.y);
    const seconds = quick ? 0 : Math.min(0.95, 0.28 + distance / 900);
    agent.flight = { x0: agent.x, y0: agent.y, x1: x, y1: y, from: t, until: t + seconds };
    agent.then = then;
    agent.idle = false;
  }

  /** A reader takes a stretch nobody has: one near it most of the time, so the wall fills in patches, not at random. */
  function claim(agent: Agent, first = false): void {
    let pick = -1;
    if (first) {
      const open = chunks.filter((chunk) => !chunk.taken);
      if (open.length) pick = chunks.indexOf(open[Math.floor(random() * open.length)]!);
    } else {
      let best = Infinity;
      for (let i = 0; i < chunks.length; i += 1) {
        const chunk = chunks[i]!;
        if (chunk.taken) continue;
        const line = lines[chunk.first]!;
        const d = Math.hypot(line.x - agent.x, line.y - agent.y) * (0.6 + random() * 0.9);
        if (d < best) { best = d; pick = i; }
      }
    }
    if (pick < 0) { agent.idle = true; agent.line = -1; return; }
    const chunk = chunks[pick]!;
    chunk.taken = true;
    const line = lines[chunk.first]!;
    if (!first && random() < 0.16) say(agent, "CLAIM", `${files[line.file]!.name}:${line.no}-${line.no + chunk.count - 1}`);
    fly(agent, line.x, line.y, () => { agent.line = chunk.first; agent.left = chunk.count; agent.scan = 0; }, first);
  }

  function chip(line: Line, text: string, colour: string, seconds: number): void {
    chips.push({ x: line.x, y: line.y, text, colour, from: t, until: t + seconds });
  }

  function nearest(role: Role, line: Line): number {
    let pick = -1;
    let best = Infinity;
    for (let i = 0; i < agents.length; i += 1) {
      const agent = agents[i]!;
      if (agent.role !== role || !agent.idle || agent.flight) continue;
      const d = Math.hypot(agent.x - line.x, agent.y - line.y);
      if (d < best) { best = d; pick = i; }
    }
    return pick;
  }

  function raise(agent: Agent, index: number): void {
    const line = lines[index]!;
    const bug = BUGS[Math.floor(random() * BUGS.length)]!;
    counts.suspects += 1;
    const found: Case = { id: `F-${String(counts.suspects).padStart(2, "0")}`, line: index, what: bug[0], fails: bug[1], stage: "raised", red: -1, fix: -1, until: 0 };
    cases.push(found);
    waiting.push(found);
    setState(index, SUSPECT);
    say(agent, "SUSPECT", `${found.id} ${files[line.file]!.name}:${line.no} ${bug[0]}`);
  }

  /** Suspects wait for a red seat, proved bugs for a fixer: each goes to the nearest one that is free. */
  function assign(): void {
    for (let i = 0; i < waiting.length; i += 1) {
      const found = waiting[i]!;
      const line = lines[found.line]!;
      const role: Role = found.stage === "raised" ? "red" : "fix";
      const who = nearest(role, line);
      if (who < 0) continue;
      waiting.splice(i, 1);
      i -= 1;
      const agent = agents[who]!;
      if (role === "red") {
        found.red = who;
        found.stage = "testing";
        fly(agent, line.x + line.w * 0.5, line.y, () => {
          agent.busyUntil = t + 1.25 + random() * 0.7;
          found.until = agent.busyUntil;
          chip(line, "run test …", C.soft, agent.busyUntil - t);
        });
      } else {
        found.fix = who;
        found.stage = "patching";
        fly(agent, line.x + line.w * 0.5, line.y, () => {
          agent.busyUntil = t + 1.5 + random() * 0.8;
          found.until = agent.busyUntil;
          chip(line, "patch …", C.ok, agent.busyUntil - t);
        });
      }
    }
  }

  function settle(): void {
    for (const found of cases) {
      if (found.until === 0 || t < found.until) continue;
      const line = lines[found.line]!;
      if (found.stage === "testing") {
        const red = agents[found.red]!;
        red.idle = true;
        found.until = 0;
        if (random() < 0.36) {
          found.stage = "proved";
          counts.proved += 1;
          setState(found.line, PROVED);
          chip(line, "FAIL", C.crit, 1.5);
          if (!priming && t - lastHit >= HIT_EVERY) { hit = found.line; hold = HIT_HOLD; lastHit = t; }
          say(red, "PROVED", `${found.id} test fails: ${found.fails}`);
          waiting.push(found);
        } else {
          found.stage = "done";
          counts.dismissed += 1;
          setState(found.line, READ);
          chip(line, "pass", C.faint, 1.1);
          say(red, "DISMISSED", `${found.id} ${CLEARED[Math.floor(random() * CLEARED.length)]}`);
        }
      } else if (found.stage === "patching") {
        const fixer = agents[found.fix]!;
        fixer.idle = true;
        found.until = 0;
        found.stage = "done";
        counts.fixed += 1;
        setState(found.line, FIXED);
        chip(line, "PASS", C.ok, 1.5);
        say(fixer, "PATCH", `${found.id} its test passes, suite green`);
      }
    }
  }

  function step(dt: number): void {
    t += dt;
    for (const agent of agents) {
      if (agent.flight) {
        if (t >= agent.flight.until) {
          agent.x = agent.flight.x1; agent.y = agent.flight.y1;
          agent.flight = null;
          const then = agent.then;
          agent.then = null;
          then?.();
        }
        continue;
      }
      if (agent.role !== "read" || agent.line < 0) continue;
      const line = lines[agent.line]!;
      agent.scan += agent.speed * dt * (line.blank ? 6 : 1);
      agent.x = line.x + Math.min(1, agent.scan) * line.w * 0.92;
      agent.y = line.y;
      if (agent.scan < 1) continue;
      if (!line.blank && line.state === UNREAD) {
        setState(agent.line, READ);
        if (random() < chance) raise(agent, agent.line);
      }
      agent.scan = 0;
      agent.left -= 1;
      if (agent.left > 0) agent.line += 1;
      else { agent.line = -1; claim(agent); }
    }
    assign();
    settle();
    chips = chips.filter((item) => item.until > t);
    // Every line read and every case closed: hold the finished wall a moment, then a new repository.
    if (!endAt && unread <= 0 && waiting.length === 0 && cases.every((found) => found.stage === "done")) endAt = t + 3.2;
    if (endAt && t >= endAt) { round += 1; build(); fade = 1; prime(1.2); }
    tell();
  }

  /** The picture never opens empty: this much of the review has already happened when it is first seen. */
  function prime(seconds: number): void {
    priming = true;
    for (let i = 0; i < seconds * 20; i += 1) step(0.05);
    priming = false;
  }

  const ROLE_COLOUR: Record<Role, string> = { read: C.tint, red: C.crit, fix: C.ok };
  const VERB_COLOUR: Record<string, string> = { CLAIM: C.faint, SUSPECT: C.gold, PROVED: C.crit, DISMISSED: C.faint, PATCH: C.ok };

  function draw(): void {
    // Everything is drawn inside a margin, so no file touches the picture's edge.
    ctx.setTransform(dpr, 0, 0, dpr, PAD * dpr, PAD * dpr);
    ctx.clearRect(-PAD, -PAD, W + PAD * 2, H + PAD * 2);
    if (wall) ctx.drawImage(wall, 0, 0, wallW, H);

    // The impact frame: for the first beat of a hold, the proved line is one solid bar, wider than
    // the line itself, with the code knocked out of it in the ground's colour.
    const struck = hold > HIT_HOLD - HIT_FLASH ? lines[hit] : undefined;
    if (struck) {
      const reach = 18;
      ctx.globalAlpha = 1;
      ctx.fillStyle = C.crit;
      ctx.fillRect(struck.x - 2 - reach, struck.y - 1.5, struck.w + 4 + reach * 2, pitch + 2);
      ctx.fillStyle = C.deep;
      const h = Math.max(1.5, pitch - 2);
      for (let i = 0; i < struck.bars.length; i += 3) ctx.fillRect(struck.x + struck.bars[i]!, struck.y, struck.bars[i + 1]!, h);
    }

    // Flights: a thin thread from where an agent was to where it is going.
    ctx.lineCap = "round";
    for (const agent of agents) {
      const flight = agent.flight;
      if (!flight || flight.until <= flight.from) continue;
      const p = Math.min(1, (t - flight.from) / (flight.until - flight.from));
      const e = p * p * (3 - 2 * p);
      const mx = (flight.x0 + flight.x1) / 2;
      const my = (flight.y0 + flight.y1) / 2 - Math.min(60, Math.hypot(flight.x1 - flight.x0, flight.y1 - flight.y0) * 0.18);
      const at = (u: number): [number, number] => [(1 - u) * (1 - u) * flight.x0 + 2 * (1 - u) * u * mx + u * u * flight.x1, (1 - u) * (1 - u) * flight.y0 + 2 * (1 - u) * u * my + u * u * flight.y1];
      const tail = Math.max(0, e - 0.42);
      ctx.strokeStyle = ROLE_COLOUR[agent.role];
      ctx.lineWidth = agent.role === "read" ? 1 : 1.5;
      for (let k = 0; k < 7; k += 1) {
        const a = at(tail + ((e - tail) * k) / 7);
        const b = at(tail + ((e - tail) * (k + 1)) / 7);
        ctx.globalAlpha = (agent.role === "read" ? 0.3 : 0.7) * ((k + 1) / 7);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      [agent.x, agent.y] = at(e);
    }
    ctx.globalAlpha = 1;

    // Cursors: a band over the line an agent is on, and its caret.
    const h = Math.max(1.5, pitch - 2);
    for (const agent of agents) {
      const colour = ROLE_COLOUR[agent.role];
      if (agent.role === "read" && agent.line >= 0 && !agent.flight) {
        const line = lines[agent.line]!;
        ctx.globalAlpha = 0.13;
        ctx.fillStyle = colour;
        ctx.fillRect(line.x - 2, line.y - 1, line.w + 4, pitch + 1);
      }
      const working = agent.role !== "read" && !agent.idle && !agent.flight;
      const size = agent.role === "read" ? 1 : 1.35;
      ctx.globalAlpha = agent.idle && agent.role !== "read" ? 0.5 : 1;
      ctx.fillStyle = colour;
      ctx.fillRect(agent.x - 0.75 * size, agent.y - 2, 1.5 * size, h + 4);
      if (working) {
        const pulse = 3 + 2.5 * (0.5 + 0.5 * Math.sin(t * 9 + agent.x));
        ctx.globalAlpha = 0.35;
        ctx.beginPath(); ctx.arc(agent.x, agent.y + h / 2, pulse, 0, Math.PI * 2); ctx.fill();
      }
      if (agent.tag && (agent.role !== "read" || !agent.idle)) {
        ctx.globalAlpha = 0.92;
        ctx.font = `8.5px ${C.mono}`;
        const width = ctx.measureText(agent.name).width + 6;
        const tx = Math.min(wallW - width, agent.x + 2);
        ctx.fillRect(tx, agent.y - 13, width, 11);
        ctx.fillStyle = C.deep;
        ctx.textBaseline = "middle";
        ctx.fillText(agent.name, tx + 3, agent.y - 7.2);
      }
    }
    ctx.globalAlpha = 1;

    // What a test or a patch said, beside its line.
    ctx.font = `9.5px ${C.mono}`;
    ctx.textBaseline = "middle";
    for (const item of chips) {
      const life = Math.min(1, (t - item.from) / 0.15, (item.until - t) / 0.3);
      const width = ctx.measureText(item.text).width + 12;
      const x = Math.max(2, Math.min(wallW - width - 2, item.x + 6));
      const y = Math.max(2, item.y - 19);
      ctx.globalAlpha = Math.max(0, life);
      ctx.fillStyle = C.deep;
      ctx.strokeStyle = item.colour;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y, width, 15, 3);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = item.colour;
      ctx.fillText(item.text, x + 6, y + 8);
    }
    ctx.globalAlpha = 1;

    if (wallW < W) drawRoom();
    if (fade > 0) {
      ctx.globalAlpha = fade;
      ctx.fillStyle = C.deep;
      ctx.fillRect(-PAD, -PAD, W + PAD * 2, H + PAD * 2);
      ctx.globalAlpha = 1;
    }
  }

  /** The Room: who said what, newest at the bottom, in the words a review's Room uses. */
  function drawRoom(): void {
    const x = wallW + 22;
    const width = W - x;
    ctx.fillStyle = C.line;
    ctx.fillRect(wallW + 10, -PAD, 1, H + PAD * 2);
    ctx.textBaseline = "middle";
    let top = 8;
    if (options.hud) {
      ctx.font = `10.5px ${C.mono}`;
      const pct = Math.floor((counts.read / Math.max(1, counts.lines)) * 100);
      const parts: Array<[string, string]> = [[`${total} agents`, C.ink], [`${pct}% read`, C.soft], [`${counts.suspects} suspects`, C.gold], [`${counts.proved} proved`, C.crit], [`${counts.fixed} fixed`, C.ok]];
      let hx = x;
      let hy = 12;
      for (const [text, colour] of parts) {
        const w = ctx.measureText(text).width;
        if (hx + w > W - 2) { hx = x; hy += 15; }
        ctx.fillStyle = colour;
        ctx.fillText(text, hx, hy);
        hx += w + 12;
      }
      top = hy + 16;
      ctx.fillStyle = C.line;
      ctx.fillRect(x, top - 5, width, 1);
    }
    const row = 17;
    const fits = Math.floor((H - top - 6) / row);
    const shown = said.slice(-fits);
    // A new line pushes the others up over a fifth of a second.
    const newest = shown.at(-1);
    const slide = newest ? Math.max(0, 1 - (t - newest.at) / 0.2) * row : 0;
    ctx.save();
    ctx.beginPath(); ctx.rect(x - 2, top, width + 2, H - top); ctx.clip();
    ctx.font = `10.5px ${C.mono}`;
    for (let i = 0; i < shown.length; i += 1) {
      const item = shown[i]!;
      const y = H - 10 - (shown.length - 1 - i) * row + slide;
      const age = shown.length - 1 - i;
      ctx.globalAlpha = Math.max(0.28, 1 - age * 0.045) * (i === shown.length - 1 ? 1 - slide / row : 1);
      let at = x;
      ctx.fillStyle = ROLE_COLOUR[item.role];
      ctx.fillText(item.who, at, y);
      at += Math.max(54, ctx.measureText(item.who).width + 8);
      ctx.fillStyle = VERB_COLOUR[item.verb] ?? C.soft;
      ctx.fillText(item.verb, at, y);
      at += ctx.measureText(item.verb).width + 7;
      ctx.fillStyle = C.soft;
      let rest = item.rest;
      while (rest.length > 4 && ctx.measureText(rest).width > W - at - 4) rest = `${rest.slice(0, -2).trimEnd()}…`;
      ctx.fillText(rest, at, y);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function size(): void {
    const width = Math.max(280, Math.floor(host!.clientWidth));
    const height = Math.round(Math.max(320, Math.min(620, width * (width < 720 ? 0.95 : 0.52))));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (width - PAD * 2 === W && height - PAD * 2 === H) return;
    W = width - PAD * 2; H = height - PAD * 2;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.height = `${height}px`;
    build();
    prime(reduce ? 14 : 7);
    draw();
  }

  function frame(now: number): void {
    raf = 0;
    if (destroyed) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    // A hold stops the clock, not the drawing: every cursor stays where it was when the test failed.
    if (hold > 0) hold = Math.max(0, hold - dt);
    else step(dt);
    if (fade > 0) fade = Math.max(0, fade - dt * 1.6);
    draw();
    if (visible) raf = window.requestAnimationFrame(frame);
  }
  function run(): void {
    if (reduce || raf || destroyed || !visible) return;
    last = performance.now();
    raf = window.requestAnimationFrame(frame);
  }

  const resize = new ResizeObserver(size);
  resize.observe(host);
  // Off the screen, nothing is drawn.
  const seen = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    if (visible) run();
  }, { rootMargin: "120px" });
  seen.observe(canvas);
  size();
  run();

  return {
    destroy() {
      destroyed = true;
      if (raf) window.cancelAnimationFrame(raf);
      resize.disconnect();
      seen.disconnect();
    },
  };
}
