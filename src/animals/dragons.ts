/**
 * Dragons, winding along the course. Click, and they breathe fire at you.
 *
 * Seen from above, like the cranes: a follow-the-leader spine runs from the
 * head down the neck and body to a spade-tipped tail, with a wave travelling
 * along it that grows toward the tail. Bat wings beat from the shoulders: an
 * arm to the wrist, fingers fanning out from there, and a thin membrane
 * scalloped between their tips. They come in six coats and every size from
 * hatchling to giant.
 *
 * Fire: only on a click. The dragons near it look round, draw breath (the
 * throat lights up), open their jaws and sweep a jet of flame at the spot. The
 * jet is a stream of puffs that leave the mouth fast, slow down, swell and
 * rise; where they overlap it burns white-hot, and it cools through yellow and
 * orange to red at the edges, throwing off sparks and smoke.
 */
import { SHARED_TUNING, type Animal, type Creature, type Flock } from "../flock";
import { INK_BODY, INK_DARK, INK_LIT, INK_SCALE, INK_SHIMMER, ink, type RGB } from "../ink";
import { angleDiff, clamp, hash3, lerp, rand, smoothstep, TAU } from "../math";
import type { Pen } from "../renderer";
import { seg, toSegment } from "./shapes";

const NODES = 18;
/** Spine nodes from the head to the base of the neck, which bend when it looks round. */
const NECK = 6;
/** The node the wings grow from. */
const SHOULDER = 6;

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  /** A spark instead of flame: a single bright glyph that flies farther. */
  spark: boolean;
}

/** A colouring: scales, the plates down the back, wing bones, wing membrane and eyes. */
interface Coat {
  scales: RGB;
  ridge: RGB;
  bone: RGB;
  membrane: RGB;
  eye: RGB;
}

interface Dragon extends Creature {
  /** The spine as it flies along, head first: [x0, y0, x1, y1, …]. */
  nodes: Float32Array;
  /** The spine as drawn: nodes plus the travelling wave, and the neck turned to look. */
  spine: Float32Array;
  coat: Coat;
  /** Its own size, whatever its distance: hatchlings around a half, giants near one and a half. */
  build: number;
  phase: number;
  /** Its own wingbeat pace, around 1. */
  pace: number;
  /** How far the head is turned from the heading, radians. */
  look: number;
  /** 0 mouth shut → 1 wide open. */
  jaw: number;
  /** When the breath being drawn turns to fire, and when that ends. */
  fireAt: number;
  fireUntil: number;
  /** What it's breathing at. */
  target: { x: number; y: number };
  fire: Puff[];
  /** Puffs owed, so the jet is as dense whatever the step size. */
  owed: number;
}

const DEFAULTS = {
  ...SHARED_TUNING,
  detail: 1.7,
  speed: 1.2,
  sway: 0.03,
  spread: 0.1,
  farthest: 0.42,
  farBias: 1.2,
  grip: 2,
  separation: 260,
  fog: 0.6,
  trail: 1,
  trailFade: 1.6,
  shimmer: 0.4,
  sparkle: 0.05,
  wingbeat: 1,
  weave: 1,
  flame: 1,
};

const coat = (scales: RGB, membrane: RGB, eye: RGB): Coat => ({
  scales,
  membrane,
  eye,
  ridge: scales.map((c) => c * 0.48) as RGB,
  bone: scales.map((c) => lerp(c, 255, 0.42)) as RGB,
});
const GOLD: RGB = [255, 214, 74];
/** Amethyst, emerald, crimson, frost, gold, obsidian. */
const COATS = [
  coat([146, 92, 238], [128, 58, 190], GOLD),
  coat([44, 188, 108], [22, 128, 88], GOLD),
  coat([224, 50, 62], [158, 26, 44], GOLD),
  coat([92, 184, 240], [48, 104, 200], [255, 246, 214]),
  coat([240, 184, 62], [184, 104, 26], [120, 236, 255]),
  coat([112, 116, 138], [176, 34, 46], [255, 86, 52]),
];
const HORN: RGB = [226, 214, 244];
const PUPIL: RGB = [30, 10, 24];
const SPARK: RGB = [255, 190, 90];
const SMOKE: RGB = [120, 112, 124];

/** Seconds of drawing breath before the fire comes. */
const INHALE = 0.35;
const PUFFS_PER_SECOND = 54;
/** Head length ahead of the neck, fraction of span. */
const SNOUT = 0.17;
/** Everyone this close to a click breathes at it, px. */
const EARSHOT = 420;

/** Half-width at s (0 head → 1 tail tip), as a fraction of length. */
function halfWidth(s: number) {
  if (s < 0.16) return 0.034;
  if (s < 0.36) return lerp(0.034, 0.078, smoothstep(0.16, 0.36, s));
  if (s < 0.9) return lerp(0.078, 0.014, smoothstep(0.4, 0.86, s));
  // The spade: flares out, then comes to a point.
  const q = (s - 0.9) / 0.1;
  return q < 0.3 ? lerp(0.014, 0.055, q / 0.3) : lerp(0.055, 0, (q - 0.3) / 0.7);
}

// The wing laid flat, in body coordinates (u forward, v out from the spine), fractions of span.
const ROOT = 0.03;
const SHOULDER_JOINT = [0.05, ROOT] as const;
const WRIST = [0.17, 0.25] as const;
/** Finger tips from the leading one back, then where the membrane meets the flank. */
const TIPS = [[0.02, 0.58], [-0.15, 0.47], [-0.23, 0.31], [-0.21, 0.15], [-0.15, ROOT]] as const;

const NOTHING = 0;
const BONES = 1;
const SKIN = 2;
const FINGER = 3;

/** What's at this point of the flat wing. `thin` is the least half-width a bone may have, so it always shows. */
function onWing(u: number, v: number, thin: number) {
  if (v < ROOT || v > 0.62 || u > 0.21 || u < -0.26) return NOTHING;
  const [wu, wv] = WRIST;
  if (toSegment(u, v, SHOULDER_JOINT[0], SHOULDER_JOINT[1], wu, wv) < Math.max(0.016, thin)) return BONES;
  if (toSegment(u, v, wu, wv, TIPS[0][0], TIPS[0][1]) < Math.max(0.012 * (1 - 0.6 * seg.t), thin)) return BONES;
  // The membrane, one panel at a time: a triangle from the wrist to each pair of tips.
  for (let i = -1; i < TIPS.length - 1; i++) {
    const [au, av] = i < 0 ? SHOULDER_JOINT : TIPS[i];
    const [bu, bv] = i < 0 ? TIPS[TIPS.length - 1] : TIPS[i + 1];
    const det = (av - bv) * (wu - bu) + (bu - au) * (wv - bv);
    const w = ((av - bv) * (u - bu) + (bu - au) * (v - bv)) / det;
    const a = ((bv - wv) * (u - bu) + (wu - bu) * (v - bv)) / det;
    const b = 1 - w - a;
    if (w < 0 || a < 0 || b < 0) continue;
    // Scalloped: the edge between two tips bows in toward the wrist.
    const across = a / (a + b || 1);
    if (i >= 0 && w < 0.2 * 4 * across * (1 - across)) return NOTHING;
    if (i > 0 && toSegment(u, v, wu, wv, au, av) < thin * 0.8) return FINGER;
    return SKIN;
  }
  return NOTHING;
}

/** The drawn spine: a wave that grows toward the tail, and the neck curving round to where the head looks. */
function bend(d: Dragon, weave: number) {
  const { nodes: n, spine: p } = d;
  for (let i = 0; i < NODES; i++) {
    const s = i / (NODES - 1);
    const a = Math.max(0, i - 1) * 2;
    const b = Math.min(NODES - 1, i + 1) * 2;
    const tx = n[a] - n[b];
    const ty = n[a + 1] - n[b + 1];
    const tl = Math.hypot(tx, ty) || 1;
    const off = d.span * 0.075 * weave * Math.pow(s, 1.5) * Math.sin(d.phase * 0.5 - s * 6);
    p[i * 2] = n[i * 2] - (ty / tl) * off;
    p[i * 2 + 1] = n[i * 2 + 1] + (tx / tl) * off;
  }
  // Rebuild the neck forward from its base, each joint turning a little more.
  const step = d.span / (NODES - 1);
  for (let i = NECK - 1; i >= 0; i--) {
    const back = (i + 1) * 2;
    const along = Math.atan2(n[i * 2 + 1] - n[back + 1], n[i * 2] - n[back]);
    const angle = along + d.look * ((NECK - i) / NECK);
    p[i * 2] = p[back] + Math.cos(angle) * step;
    p[i * 2 + 1] = p[back + 1] + Math.sin(angle) * step;
  }
}

/** Move the flames on: they slow down, and heat rises. */
function burn(d: Dragon, dt: number) {
  const drag = Math.exp(-dt * 1.7);
  for (const f of d.fire) {
    f.age += dt;
    f.vx *= drag;
    f.vy = f.vy * drag - 46 * d.depth * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
  }
  d.fire = d.fire.filter((f) => f.age < f.life);
}

/** Let new flames out of its mouth. */
function breathe(d: Dragon, dt: number, reach: number) {
  const facing = d.heading + d.look;
  const x = d.spine[0] + Math.cos(facing) * SNOUT * d.span;
  const y = d.spine[1] + Math.sin(facing) * SNOUT * d.span;
  for (d.owed += dt * PUFFS_PER_SECOND; d.owed >= 1; d.owed--) {
    const spark = Math.random() < 0.16;
    const a = facing + rand(-1, 1) * (spark ? 0.42 : 0.17);
    const v = d.span * 2.6 * reach * rand(0.8, 1.12);
    const life = spark ? rand(0.7, 1.4) : rand(0.55, 0.95);
    d.fire.push({ x, y, vx: d.vx + Math.cos(a) * v, vy: d.vy + Math.sin(a) * v, age: 0, life, spark });
  }
}

export const dragons: Animal<Dragon> = {
  key: "dragons",
  label: "Dragon",
  swatch: [158, 104, 255],
  defaults: DEFAULTS,
  controls: [
    ["Flight", [
      { key: "wingbeat", label: "Wingbeat", min: 0.3, max: 2.5, step: 0.05, hint: "How fast they flap." },
      { key: "weave", label: "Weave", min: 0, max: 2, step: 0.05, hint: "How much the body and tail snake from side to side." },
    ]],
    ["Fire", [
      { key: "flame", label: "Flame length", min: 0.4, max: 2, step: 0.05, hint: "How far the flames reach when you click and they breathe fire." },
    ]],
  ],
  area: 95000,
  max: 40,
  scale: 1.9,
  speed: 70,
  // Embers.
  trail: { light: [214, 104, 40], dark: [255, 122, 44] },

  create(c) {
    const build = lerp(0.5, 1.45, hash3(c.id, 11, 4));
    return {
      ...c,
      span: c.span * build,
      build,
      nodes: new Float32Array(NODES * 2),
      spine: new Float32Array(NODES * 2),
      coat: COATS[c.id % COATS.length],
      phase: rand(0, TAU),
      // Small ones flap faster.
      pace: (0.85 + 0.3 * hash3(c.id, 5, 9)) / Math.sqrt(build),
      look: 0,
      jaw: 0,
      fireAt: -1,
      fireUntil: 0,
      target: { x: 0, y: 0 },
      fire: [],
      owed: 0,
    };
  },

  /** Lay the spine out straight behind the head. */
  enter(d) {
    const step = d.span / (NODES - 1);
    for (let i = 0; i < NODES; i++) {
      d.nodes[i * 2] = d.x - Math.cos(d.heading) * step * i;
      d.nodes[i * 2 + 1] = d.y - Math.sin(d.heading) * step * i;
    }
    d.fire = [];
    d.fireUntil = 0;
    bend(d, 0);
  },

  /** The flock sizes everyone by distance; each dragon has its own build on top. */
  prepare(flock) {
    for (const d of flock.creatures) d.span *= d.build;
  },

  /** Click: everyone in earshot, or failing that the nearest, breathes fire at it. */
  tap(x, y, flock) {
    flock.events.push({ x, y, radius: 2, amount: 0.9 });
    const t = flock.time;
    const away = (d: Dragon) => Math.hypot(d.x - x, d.y - y);
    const reach = Math.max(EARSHOT, Math.min(...flock.creatures.map(away)));
    for (const d of flock.creatures) {
      if (away(d) > reach) continue;
      // Already breathing? Swing the jet round without stopping for breath.
      if (t >= d.fireUntil) d.fireAt = t + INHALE;
      d.fireUntil = Math.max(t, d.fireAt) + rand(1.1, 1.8);
      d.target = { x, y };
    }
  },

  update(d, flock, dt) {
    const k = flock.tuning as typeof DEFAULTS;
    const t = flock.time;
    const cruise = flock.cruise(d);
    const course = flock.heading + d.bias * k.spread + 0.16 * k.weave * Math.sin(t * 0.6 + d.id * 1.7);
    flock.begin();
    flock.steer(d, course, cruise, k.grip);
    flock.separate(d, k.separation, 0.45);
    flock.move(d, dt, cruise * 1.5);
    flock.face(d, dt, 1.2, course);
    d.phase += dt * TAU * 0.8 * k.wingbeat * d.pace;

    // Follow-the-leader spine with a stiffness limit per joint.
    const n = d.nodes;
    const step = d.span / (NODES - 1);
    n[0] = d.x;
    n[1] = d.y;
    let prev = d.heading + Math.PI;
    for (let i = 1; i < NODES; i++) {
      let a = Math.atan2(n[i * 2 + 1] - n[i * 2 - 1], n[i * 2] - n[i * 2 - 2]);
      a = prev + clamp(angleDiff(prev, a), -0.16, 0.16);
      n[i * 2] = n[i * 2 - 2] + Math.cos(a) * step;
      n[i * 2 + 1] = n[i * 2 - 1] + Math.sin(a) * step;
      prev = a;
    }

    burn(d, dt);
    const active = t < d.fireUntil;
    const breathing = active && t >= d.fireAt;
    // The jet sweeps from side to side around the click; otherwise the head idly looks about.
    const aim = Math.atan2(d.target.y - d.spine[1], d.target.x - d.spine[0]);
    const want = active
      ? clamp(angleDiff(d.heading, aim), -2, 2) + 0.14 * Math.sin((t - d.fireAt) * 5)
      : 0.14 * Math.sin(t * 0.8 + d.id);
    d.look += (want - d.look) * Math.min(1, dt * 8);
    d.jaw += ((breathing ? 1 : 0) - d.jaw) * Math.min(1, dt * 14);
    if (breathing) breathe(d, dt, k.flame);
    bend(d, k.weave);
    if (flock.passed(d)) flock.reenter(d);
  },

  drawAll(flock, pen) {
    for (const d of flock.creatures) {
      drawFire(d, pen);
      drawDragon(d, pen, flock);
    }
  },
};

/** Hottest first: the least heat, the colour of the block and its glyph, and which glyphs. The coolest is a bare glyph. */
const FLAMES: [least: number, fill: RGB, glyph: RGB, glyphs: string][] = [
  [2.1, [255, 244, 196], [190, 120, 30], "*%#"],
  [1.15, [255, 204, 72], [150, 70, 12], "*+%"],
  [0.55, [255, 128, 28], [110, 34, 4], "*^+"],
  [0.25, [140, 34, 12], [255, 120, 60], "^'*"],
  [0, [0, 0, 0], [255, 96, 32], "'^."],
];

/** Heat per cell, added up puff by puff; reused by every dragon. */
let heat = new Float32Array(0);

/** The flames: every puff heats the cells around it, and the total decides the colour. */
function drawFire(d: Dragon, pen: Pen) {
  if (d.fire.length === 0) return;
  const { cw, ch, cols, rows } = pen;
  if (heat.length !== cols * rows) heat = new Float32Array(cols * rows);
  else heat.fill(0);
  const fog = pen.fogFor(d.depth) * 0.5;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const f of d.fire) {
    const q = f.age / f.life;
    if (f.spark) {
      pen.dot(f.x, f.y, q < 0.4 ? "*" : q < 0.75 ? "+" : ".", SPARK, d.depth, clamp(fog + q * 0.7, 0, 1));
      continue;
    }
    if (q > 0.8) {
      pen.dot(f.x, f.y - ch, "~", SMOKE, d.depth, clamp(fog + 0.35, 0, 1));
      pen.shed(f.x, f.y, 0.05 * d.depth);
    }
    // Swells as it goes, and burns out over its last half.
    const r = Math.max(cw * 1.5, d.span * lerp(0.03, 0.15, q));
    const power = 1 - smoothstep(0.45, 1, q);
    for (let row = Math.max(0, Math.floor((f.y - r) / ch)); row <= Math.min(rows - 1, (f.y + r) / ch); row++) {
      for (let col = Math.max(0, Math.floor((f.x - r) / cw)); col <= Math.min(cols - 1, (f.x + r) / cw); col++) {
        const near = 1 - (((col + 0.5) * cw - f.x) ** 2 + ((row + 0.5) * ch - f.y) ** 2) / (r * r);
        if (near > 0) heat[row * cols + col] += near * power;
      }
    }
    x0 = Math.min(x0, f.x - r);
    y0 = Math.min(y0, f.y - r);
    x1 = Math.max(x1, f.x + r);
    y1 = Math.max(y1, f.y + r);
  }
  if (x0 > x1) return;

  // Light carries: flames fade into the distance half as much as the dragon does.
  const near = (1 + d.depth) / 2;
  const flicker = Math.floor(pen.t * 14);
  for (let row = Math.max(0, Math.floor(y0 / ch)); row <= Math.min(rows - 1, y1 / ch); row++) {
    for (let col = Math.max(0, Math.floor(x0 / cw)); col <= Math.min(cols - 1, x1 / cw); col++) {
      const i = row * cols + col;
      if (heat[i] < 0.12) continue;
      // Licks of flame: each cell runs hotter or cooler from one moment to the next.
      const lick = hash3(col, row, flicker);
      const h = heat[i] * (0.7 + 0.6 * lick);
      const x = (col + 0.5) * cw;
      const y = (row + 0.5) * ch;
      const [least, fill, glyph, glyphs] = FLAMES.find((f) => h > f[0])!;
      const g = glyphs[Math.floor(lick * glyphs.length)];
      if (least > 0) pen.spot(x, y, g, glyph, fill, near);
      else pen.dot(x, y, g, glyph, near);
    }
  }
}

const at = { x: 0, y: 0 };

function drawDragon(d: Dragon, pen: Pen, flock: Flock<Dragon>) {
  const L = d.span;
  const p = d.spine;
  const out = pen.ink;
  const thin = (pen.cw * 0.5) / L;
  const { scales, ridge, bone, membrane } = d.coat;

  // ── wings: they foreshorten toward the body and sweep back as they rise ──
  const beat = 0.5 + 0.5 * Math.cos(d.phase);
  const open = 0.34 + 0.66 * Math.pow(beat, 0.8);
  const si = SHOULDER * 2;
  const wings = {
    x: p[si], y: p[si + 1],
    heading: Math.atan2(p[si - 3] - p[si + 5], p[si - 4] - p[si + 4]),
    span: L, depth: d.depth, id: d.id,
  };
  pen.shape(wings, 0.64, (u, v) => {
    const fv = ROOT + (Math.abs(v) - ROOT) / open;
    const fu = u + (1 - open) * 0.3 * (fv - ROOT);
    const hit = onWing(fu, fv, thin);
    if (hit === NOTHING) return false;
    out.au = fu;
    out.av = fv * Math.sign(v || 1);
    if (hit === BONES) return ink(out, ...bone, INK_BODY, "#=%");
    // Thinner, and paler, toward the edge; the fingers show through a little brighter.
    const k = (0.75 + 0.7 * fv) * (hit === FINGER ? 1.35 : 1);
    return ink(out, membrane[0] * k, membrane[1] * k, membrane[2] * k, INK_LIT, ".:'");
  }, { light: 0.72 + 0.28 * open });

  // ── tail, body, then neck: in stretches, so each only samples the cells around it ──
  const throat = Math.max(0, 1 - Math.abs(flock.time - d.fireAt) / INHALE);
  const stretch = (from: number, to: number) => {
    const ax = p[from * 2];
    const ay = p[from * 2 + 1];
    const bx = p[to * 2];
    const by = p[to * 2 + 1];
    const pose = { x: (ax + bx) / 2, y: (ay + by) / 2, heading: d.heading, span: L, depth: d.depth, id: d.id };
    pen.shape(pose, ((to - from) / (NODES - 1)) * 0.5 + 0.1, (_u, _v, px, py) => {
      let best = Infinity;
      let s = 0;
      let side = 1;
      for (let i = from; i < to; i++) {
        const j = i * 2;
        const dist = toSegment(px, py, p[j], p[j + 1], p[j + 2], p[j + 3]);
        if (dist >= best) continue;
        best = dist;
        s = (i + seg.t) / (NODES - 1);
        side = (p[j + 2] - p[j]) * (py - p[j + 1]) - (p[j + 3] - p[j + 1]) * (px - p[j]) >= 0 ? 1 : -1;
      }
      const a = best / L;
      const w = s < 0.97 ? Math.max(halfWidth(s), thin) : halfWidth(s);
      if (a > w) return false;
      out.au = s;
      out.av = a * side;
      // Breath on its way up the neck glows through.
      if (throat > 0 && s < 0.24 && a < w * 0.8) return ink(out, 255, 120 + 90 * throat, 50, INK_LIT);
      // A row of dark plates down the back.
      if (a < w * 0.34 && s > 0.03 && Math.floor(s * 34) % 2 === 0) return ink(out, ...ridge, INK_DARK, "^A");
      const k = 1.1 - 0.35 * (a / w);
      return ink(out, scales[0] * k, scales[1] * k, scales[2] * k, INK_SHIMMER);
    });
  };
  stretch(11, NODES - 1);
  stretch(NECK, 11);
  stretch(0, NECK);
  drawHead(d, pen, thin);
}

/** A wedge with horns swept back, and jaws that part around the fire. */
function drawHead(d: Dragon, pen: Pen, thin: number) {
  const L = d.span;
  const out = pen.ink;
  const { scales, eye } = d.coat;
  const head = { x: d.spine[0], y: d.spine[1], heading: d.heading + d.look, span: L, depth: d.depth, id: d.id };
  pen.shape(head, 0.24, (u, v) => {
    const av = Math.abs(v);
    if (toSegment(u, av, 0.01, 0.036, -0.12, 0.095) < Math.max(0.018 * (1 - 0.7 * seg.t), thin * 0.8)) return ink(out, ...HORN, INK_BODY, "/=");
    if (u < -0.04 || u > SNOUT) return false;
    const q = (u + 0.04) / (SNOUT + 0.04);
    // Broad at the jaw, narrowing to a blunt snout, which flares as the mouth opens.
    const w = lerp(0.062, 0.032, smoothstep(0.3, 0.85, q)) * (1 + 0.45 * d.jaw * smoothstep(0.4, 1, q));
    if (av > w) return false;
    if (d.jaw > 0.2 && u > 0.07 && av < w * 0.62 * d.jaw) return ink(out, 255, 226, 130, INK_SCALE, "*#");
    const k = 1.18 - 0.2 * (av / w);
    return ink(out, scales[0] * k, scales[1] * k, scales[2] * k, INK_SCALE);
  });

  // Burning eyes, one cell each, only where there's room for two.
  if (0.062 * L >= pen.cw) {
    const eyeV = Math.max(0.038, (pen.cw * 0.9) / L);
    for (const side of [-1, 1]) {
      pen.toWorld(head, 0.045, eyeV * side, at);
      pen.spot(at.x, at.y, "●", PUPIL, eye, d.depth);
    }
  }
}
