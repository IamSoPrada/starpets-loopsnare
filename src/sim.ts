/**
 * Pure deterministic physics & topological closure engine (fixed dt = 1/120 s)
 * for LOOP SNARE // DUAL-PIN.
 *
 * ZERO Three.js / DOM dependencies — runs identically in browser runtime
 * and headless Node exploit-scanner & ghost-parity tests.
 */

import {
  DIFFICULTY_SPECS,
  MODE_SPECS,
  createRng,
  getSeedPreset,
  type CoreKind,
  type Difficulty,
  type GameMode,
  type SeedPreset,
} from './seeds.ts';

export const FIXED_DT = 1 / 120;
export const ARENA_HALF = 12.0; // 24 x 24 world units
export const ARENA_SIZE = ARENA_HALF * 2;
export const ARENA_AREA = ARENA_SIZE * ARENA_SIZE; // 576 u^2
export const WALL_MARGIN = 0.55;

export const BAR_HALF_LEN = 1.36; // compass bar half-length (2.72 total)
export const BAR_RADIUS = 0.25; // physical deflection radius of metallic compass bar

// Kinematic tuning: snappy, visceral, readable 2-button rhythm
export const TARGET_OMEGA = 4.85; // rad/s base pivot angular speed (~0.32s per 90 deg)
export const MAX_OMEGA = 6.35; // rad/s charged pivot angular speed
export const OMEGA_ACCEL = 20.0; // rad/s^2 crisp magnetic pivot snap
export const SLINGSHOT_BOOST = 1.34; // clean tangent velocity kick on release (0, 0)
export const OVERDRIVE_BOOST = 1.50; // boosted slingshot when released at high charge (>= 0.62)
export const MAX_GLIDE_SPEED = 14.8; // u/s top slingshot speed
export const GLIDE_DRAG = 0.40; // gentle glide deceleration so slingshots sweep across arena
export const BRAKE_DAMP = 24.0; // instant magnetic dual-pin stop (1, 1)

// Trail & topological closure rules
export const TRAIL_STEP = 0.22; // spatial sampling interval for filament segments
export const TRAIL_HIT_RADIUS = 0.13; // effective half-width for core-vs-trail cut
export const TRAIL_ROOT_SAFE_DIST = 0.72; // collar near metallic bar center immune to cheap hits
export const MAX_TRAIL_PTS = 1400;

/**
 * Anti-Cheese Minimum Seal Area:
 * A lazy stationary 1-pin circle has area pi * BAR_HALF_LEN^2 = 5.81 u^2.
 * Setting MIN_SEAL_AREA = 7.8 u^2 guarantees blind 1-pin holding NEVER farms
 * empty area (it safely trims the tiny curl instead!), unless a Threat Core is boldly trapped inside!
 */
export const MIN_SEAL_AREA = 7.8;

export const COVERAGE_RES = 128; // 128x128 exact non-overlapping area raster grid

export type InputMask = 0 | 1 | 2 | 3; // bit 0 = Left (Cyan), bit 1 = Right (Amber)
export type AnchorMode = 'none' | 'left' | 'right' | 'both';
export type RunPhase = 'playing' | 'snapped' | 'finished';

export interface Vec2 {
  x: number;
  z: number;
}

export interface ThreatCore {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  baseSpeed: number;
  kind: CoreKind;
  pulsePhase: number;
  spawnProtect: number; // > 0 means telegraphing warp-in ring (non-lethal yet)
  hitFlash: number; // decays 1->0 when bouncing off bar/island
}

export interface SealedIsland {
  id: number;
  polygon: Vec2[];
  area: number;
  newAreaPct: number;
  centroid: Vec2;
  spawnTime: number;
  coresCaptured: number;
  overdrive: boolean;
  /** Bounding box for ultra-fast collision broadphase */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface SimEvent {
  type:
    | 'pin_down'
    | 'slingshot'
    | 'brake'
    | 'loop_seal'
    | 'self_cut'
    | 'core_deflect'
    | 'wall_bounce'
    | 'trail_snap'
    | 'wave_clear'
    | 'stage_clear';
  x: number;
  z: number;
  intensity: number;
  coresKilled?: number;
  areaPct?: number;
  islandId?: number;
  pin?: 'left' | 'right' | 'both';
  overdrive?: boolean;
  corePositions?: Vec2[];
}

export interface SimState {
  seed: number;
  preset: SeedPreset;
  mode: GameMode;
  difficulty: Difficulty;
  stage: number;
  wave: number;
  time: number;
  timeRemaining: number; // >0 for timed modes; 0 when finished
  phase: RunPhase;
  snapTimer: number;
  breakPoint: Vec2 | null;
  endReason: 'none' | 'snapped' | 'time_up';

  // Dual-Pin Compass Bar kinematics
  cx: number;
  cz: number;
  vx: number;
  vz: number;
  angle: number;
  omega: number;
  anchorMode: AnchorMode;
  prevInput: InputMask;
  leftPin: Vec2;
  rightPin: Vec2;
  leftPinDown: number; // 0..1 smooth animation height
  rightPinDown: number; // 0..1 smooth animation height
  charge: number; // 0..1 slingshot spin charge (endogenous overdrive feel!)
  overdriveTimer: number; // >0 right after launching a charged slingshot

  // Live Filament Trail
  trail: Vec2[];
  trailLength: number;
  lastTrailX: number;
  lastTrailZ: number;

  // Entities & Sealed World
  cores: ThreatCore[];
  islands: SealedIsland[];
  coverageGrid: Uint8Array;
  coveredCells: number;
  sealedPct: number; // 0..100 exact non-overlapping %

  // Scoring & Telemetry
  score: number;
  coresAnnihilated: number;
  loopsSealed: number;
  selfCuts: number;
  bestSingleLoopPct: number;
  bestMultiKill: number;
  slingshotCount: number;
  maxSpeed: number;
  distanceTraveled: number;

  // Counters & Per-step events
  nextCoreId: number;
  nextIslandId: number;
  rngState: number;
  events: SimEvent[];
}

// ---------- Fast Deterministic Helpers ----------

function nextRand(st: SimState): number {
  let a = (st.rngState >>> 0) || 1;
  a = (a + 0x6d2b79f5) | 0;
  st.rngState = a >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function updatePins(st: SimState): void {
  const cos = Math.cos(st.angle);
  const sin = Math.sin(st.angle);
  st.leftPin.x = st.cx - cos * BAR_HALF_LEN;
  st.leftPin.z = st.cz - sin * BAR_HALF_LEN;
  st.rightPin.x = st.cx + cos * BAR_HALF_LEN;
  st.rightPin.z = st.cz + sin * BAR_HALF_LEN;
}

export function polygonSignedArea(poly: Vec2[]): number {
  const n = poly.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    sum += a.x * b.z - b.x * a.z;
  }
  return sum * 0.5;
}

export function polygonCentroid(poly: Vec2[]): Vec2 {
  const n = poly.length;
  if (n === 0) return { x: 0, z: 0 };
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < n; i++) {
    sx += poly[i].x;
    sz += poly[i].z;
  }
  return { x: sx / n, z: sz / n };
}

export function pointInPolygon(px: number, pz: number, poly: Vec2[]): boolean {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect =
      zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Exact segment-segment intersection on [a1, a2] vs [b1, b2]. */
function intersectSegments(
  a1x: number,
  a1z: number,
  a2x: number,
  a2z: number,
  b1x: number,
  b1z: number,
  b2x: number,
  b2z: number,
): Vec2 | null {
  const dax = a2x - a1x;
  const daz = a2z - a1z;
  const dbx = b2x - b1x;
  const dbz = b2z - b1z;
  const denom = dax * dbz - daz * dbx;
  if (Math.abs(denom) < 1e-9) return null;
  const qpx = b1x - a1x;
  const qpz = b1z - a1z;
  const t = (qpx * dbz - qpz * dbx) / denom;
  const u = (qpx * daz - qpz * dax) / denom;
  if (t > 0.0001 && t <= 1.0 && u >= 0.0 && u <= 1.0) {
    return { x: a1x + t * dax, z: a1z + t * daz };
  }
  return null;
}

/** Closest point & squared distance from point (px, pz) to segment [ax,az]-[bx,bz]. */
function distPointToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { distSq: number; cx: number; cz: number; t: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  let t = 0;
  if (lenSq > 1e-10) {
    t = ((px - ax) * abx + (pz - az) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cx = ax + t * abx;
  const cz = az + t * abz;
  const dx = px - cx;
  const dz = pz - cz;
  return { distSq: dx * dx + dz * dz, cx, cz, t };
}

/** Ramer-Douglas-Peucker simplification for crisp, lightweight 3D polygon extrusion. */
function simplifyClosedPolygon(pts: Vec2[], eps: number): Vec2[] {
  if (pts.length <= 6) return pts.slice();
  const epsSq = eps * eps;

  function rdp(arr: Vec2[], start: number, end: number, out: Vec2[]): void {
    let maxD = -1;
    let idx = -1;
    const a = arr[start];
    const b = arr[end];
    for (let i = start + 1; i < end; i++) {
      const d = distPointToSegmentSq(arr[i].x, arr[i].z, a.x, a.z, b.x, b.z).distSq;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > epsSq && idx !== -1) {
      rdp(arr, start, idx, out);
      out.push(arr[idx]);
      rdp(arr, idx, end, out);
    }
  }

  // Split closed ring at farthest vertex from pts[0]
  let farIdx = Math.floor(pts.length / 2);
  let maxDist = -1;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[0].x;
    const dz = pts[i].z - pts[0].z;
    const d = dx * dx + dz * dz;
    if (d > maxDist) {
      maxDist = d;
      farIdx = i;
    }
  }
  const part1: Vec2[] = [pts[0]];
  rdp(pts, 0, farIdx, part1);
  part1.push(pts[farIdx]);

  const part2Pts = pts.slice(farIdx);
  part2Pts.push(pts[0]);
  const part2: Vec2[] = [];
  rdp(part2Pts, 0, part2Pts.length - 1, part2);

  const combined = [...part1, ...part2];
  return combined.length >= 3 ? combined : pts.slice();
}

/** Rasterize a polygon into the 128x128 coverage grid and return net newly covered %. */
function rasterizeCoverage(st: SimState, poly: Vec2[], minX: number, maxX: number, minZ: number, maxZ: number): number {
  const res = COVERAGE_RES;
  const invSize = res / ARENA_SIZE;
  const gx0 = Math.max(0, Math.floor((minX + ARENA_HALF) * invSize));
  const gx1 = Math.min(res - 1, Math.ceil((maxX + ARENA_HALF) * invSize));
  const gz0 = Math.max(0, Math.floor((minZ + ARENA_HALF) * invSize));
  const gz1 = Math.min(res - 1, Math.ceil((maxZ + ARENA_HALF) * invSize));

  let newlyCovered = 0;
  const cellSize = ARENA_SIZE / res;
  for (let gz = gz0; gz <= gz1; gz++) {
    const pz = -ARENA_HALF + (gz + 0.5) * cellSize;
    const rowOff = gz * res;
    for (let gx = gx0; gx <= gx1; gx++) {
      if (st.coverageGrid[rowOff + gx] !== 0) continue;
      const px = -ARENA_HALF + (gx + 0.5) * cellSize;
      if (pointInPolygon(px, pz, poly)) {
        st.coverageGrid[rowOff + gx] = 1;
        newlyCovered++;
      }
    }
  }
  st.coveredCells += newlyCovered;
  const totalCells = res * res;
  st.sealedPct = (st.coveredCells / totalCells) * 100;
  return (newlyCovered / totalCells) * 100;
}

function isPointInsideAnyIsland(st: SimState, px: number, pz: number, pad = 0): boolean {
  for (let i = 0; i < st.islands.length; i++) {
    const isl = st.islands[i];
    if (
      px < isl.minX - pad ||
      px > isl.maxX + pad ||
      pz < isl.minZ - pad ||
      pz > isl.maxZ + pad
    ) {
      continue;
    }
    if (pointInPolygon(px, pz, isl.polygon)) return true;
    if (pad > 0) {
      const poly = isl.polygon;
      const padSq = pad * pad;
      for (let e = 0; e < poly.length; e++) {
        const a = poly[e];
        const b = poly[(e + 1) % poly.length];
        if (distPointToSegmentSq(px, pz, a.x, a.z, b.x, b.z).distSq < padSq) {
          return true;
        }
      }
    }
  }
  return false;
}

// ---------- Core Spawning ----------

function spawnWave(st: SimState, isInitial: boolean): void {
  const spec = MODE_SPECS[st.mode];
  const diff = DIFFICULTY_SPECS[st.difficulty];
  const waveIdx = st.wave;
  const baseCount = Math.max(2, spec.initialCores + diff.coreCountDelta);
  const count = Math.min(10, baseCount + Math.floor((waveIdx - 1) * 1.2) + (st.stage - 1));
  const speedScale =
    st.preset.coreSpeedScale *
    diff.speedScale *
    (1 + (waveIdx - 1) * 0.08 + (st.stage - 1) * 0.09);

  for (let i = 0; i < count; i++) {
    let x = 0;
    let z = 0;
    let placed = false;

    if (isInitial) {
      // Structured preset placement for fair, readable openings
      const frac = i / count;
      const theta = frac * Math.PI * 2 + st.preset.startAngle;
      if (st.preset.coreLayoutBias === 'ring') {
        x = Math.cos(theta) * 7.8;
        z = Math.sin(theta) * 7.8;
      } else if (st.preset.coreLayoutBias === 'corners') {
        const qx = i % 2 === 0 ? 1 : -1;
        const qz = i % 4 < 2 ? 1 : -1;
        x = qx * (6.2 + nextRand(st) * 3.4);
        z = qz * (6.2 + nextRand(st) * 3.4);
      } else if (st.preset.coreLayoutBias === 'cross') {
        const arm = i % 4;
        const dist = 5.4 + (Math.floor(i / 4) + 0.5) * 3.1;
        const a = arm * (Math.PI / 2) + Math.PI / 4;
        x = Math.cos(a) * dist;
        z = Math.sin(a) * dist;
      } else if (st.preset.coreLayoutBias === 'orbit') {
        const r = 6.0 + (i % 2) * 3.2;
        x = Math.cos(theta) * r;
        z = Math.sin(theta) * r;
      } else {
        x = Math.cos(theta) * (6.5 + nextRand(st) * 3.2) + 1.1;
        z = Math.sin(theta) * (6.5 + nextRand(st) * 3.2) - 0.8;
      }
      x = Math.max(-ARENA_HALF + 1.5, Math.min(ARENA_HALF - 1.5, x));
      z = Math.max(-ARENA_HALF + 1.5, Math.min(ARENA_HALF - 1.5, z));
      placed = true;
    } else {
      // Dynamic open-space rejection sampling away from player & islands
      for (let tries = 0; tries < 60; tries++) {
        const tx = (nextRand(st) * 2 - 1) * (ARENA_HALF - 1.6);
        const tz = (nextRand(st) * 2 - 1) * (ARENA_HALF - 1.6);
        const dp = Math.hypot(tx - st.cx, tz - st.cz);
        if (dp < 4.8) continue;
        if (isPointInsideAnyIsland(st, tx, tz, 0.9)) continue;
        x = tx;
        z = tz;
        placed = true;
        break;
      }
    }
    if (!placed) continue;

    // Pick kind deterministically (scaled by difficulty)
    const roll = nextRand(st);
    const seekerRatio = spec.seekerRatio * diff.seekerRatioScale;
    const splitterRatio = spec.splitterRatio * (st.difficulty === 'chill' ? 0 : 1);
    let kind: CoreKind = 'orbiter';
    if (roll < seekerRatio) kind = 'seeker';
    else if (roll < seekerRatio + splitterRatio) kind = 'splitter';

    const radius = kind === 'splitter' ? 0.56 : kind === 'seeker' ? 0.44 : 0.48;
    const baseSpeed = Math.min(
      spec.maxCoreSpeed * diff.speedScale,
      spec.baseCoreSpeed * speedScale * (kind === 'seeker' ? 0.92 : kind === 'splitter' ? 0.85 : 1.0) * (0.9 + nextRand(st) * 0.22),
    );
    const dir =
      st.preset.coreLayoutBias === 'orbit' && isInitial
        ? Math.atan2(z, x) + Math.PI * 0.52
        : nextRand(st) * Math.PI * 2;

    st.cores.push({
      id: st.nextCoreId++,
      x,
      z,
      vx: Math.cos(dir) * baseSpeed,
      vz: Math.sin(dir) * baseSpeed,
      radius,
      baseSpeed,
      kind,
      pulsePhase: nextRand(st) * Math.PI * 2,
      spawnProtect: isInitial ? diff.initialSpawnProtect : diff.waveSpawnProtect,
      hitFlash: 0,
    });
  }
}

// ---------- State Lifecycle ----------

export function createSimState(
  seed = 1,
  mode: GameMode = 'classic',
  difficulty: Difficulty = 'normal',
): SimState {
  const preset = getSeedPreset(seed);
  const st: SimState = {
    seed,
    preset,
    mode,
    difficulty,
    stage: 1,
    wave: 1,
    time: 0,
    timeRemaining: MODE_SPECS[mode].durationSec,
    phase: 'playing',
    snapTimer: 0,
    breakPoint: null,
    endReason: 'none',

    cx: 0,
    cz: 0,
    vx: 0,
    vz: 0,
    angle: preset.startAngle,
    omega: 0,
    anchorMode: 'none',
    prevInput: 0,
    leftPin: { x: 0, z: 0 },
    rightPin: { x: 0, z: 0 },
    leftPinDown: 0,
    rightPinDown: 0,
    charge: 0,
    overdriveTimer: 0,

    trail: [],
    trailLength: 0,
    lastTrailX: 0,
    lastTrailZ: 0,

    cores: [],
    islands: [],
    coverageGrid: new Uint8Array(COVERAGE_RES * COVERAGE_RES),
    coveredCells: 0,
    sealedPct: 0,

    score: 0,
    coresAnnihilated: 0,
    loopsSealed: 0,
    selfCuts: 0,
    bestSingleLoopPct: 0,
    bestMultiKill: 0,
    slingshotCount: 0,
    maxSpeed: 0,
    distanceTraveled: 0,

    nextCoreId: 1,
    nextIslandId: 1,
    rngState: (seed * 2654435761) >>> 0,
    events: [],
  };
  resetSimState(st, seed, mode, difficulty);
  return st;
}

export function resetSimState(
  st: SimState,
  seed = st.seed,
  mode = st.mode,
  difficulty = st.difficulty,
): void {
  const preset = getSeedPreset(seed);
  st.seed = seed;
  st.preset = preset;
  st.mode = mode;
  st.difficulty = difficulty;
  st.stage = 1;
  st.wave = 1;
  st.time = 0;
  st.timeRemaining = MODE_SPECS[mode].durationSec;
  st.phase = 'playing';
  st.snapTimer = 0;
  st.breakPoint = null;
  st.endReason = 'none';

  st.cx = 0;
  st.cz = 0;
  st.vx = 0;
  st.vz = 0;
  st.angle = preset.startAngle;
  st.omega = 0;
  st.anchorMode = 'none';
  st.prevInput = 0;
  st.leftPinDown = 0;
  st.rightPinDown = 0;
  st.charge = 0;
  st.overdriveTimer = 0;
  updatePins(st);

  st.trail.length = 0;
  st.trail.push({ x: st.cx, z: st.cz });
  st.trailLength = 0;
  st.lastTrailX = st.cx;
  st.lastTrailZ = st.cz;

  st.cores.length = 0;
  st.islands.length = 0;
  st.coverageGrid.fill(0);
  st.coveredCells = 0;
  st.sealedPct = 0;

  st.score = 0;
  st.coresAnnihilated = 0;
  st.loopsSealed = 0;
  st.selfCuts = 0;
  st.bestSingleLoopPct = 0;
  st.bestMultiKill = 0;
  st.slingshotCount = 0;
  st.maxSpeed = 0;
  st.distanceTraveled = 0;

  st.nextCoreId = 1;
  st.nextIslandId = 1;
  // Seed RNG cleanly with Mulberry32 warmup
  const rng = createRng(seed * 9973 + (mode === 'blitz' ? 137 : mode === 'endless' ? 271 : 17));
  st.rngState = Math.floor(rng() * 0xffffffff) >>> 0;
  st.events.length = 0;

  spawnWave(st, true);
}

function advanceEndlessStage(st: SimState): void {
  st.stage++;
  st.wave = 1;
  st.score += 1500 + Math.round(st.sealedPct * 25);
  st.islands.length = 0;
  st.coverageGrid.fill(0);
  st.coveredCells = 0;
  st.sealedPct = 0;
  st.cores.length = 0;
  st.trail.length = 0;
  st.trail.push({ x: st.cx, z: st.cz });
  st.trailLength = 0;
  st.lastTrailX = st.cx;
  st.lastTrailZ = st.cz;
  st.events.push({
    type: 'stage_clear',
    x: st.cx,
    z: st.cz,
    intensity: 1,
  });
  spawnWave(st, true);
}

// ---------- Core Physics Step ----------

function clampBarInsideArena(st: SimState): void {
  const limit = ARENA_HALF - WALL_MARGIN;
  let bounced = false;

  if (st.cx < -limit) {
    st.cx = -limit;
    if (st.vx < 0) {
      st.vx = -st.vx * 0.86;
      bounced = true;
    }
  } else if (st.cx > limit) {
    st.cx = limit;
    if (st.vx > 0) {
      st.vx = -st.vx * 0.86;
      bounced = true;
    }
  }
  if (st.cz < -limit) {
    st.cz = -limit;
    if (st.vz < 0) {
      st.vz = -st.vz * 0.86;
      bounced = true;
    }
  } else if (st.cz > limit) {
    st.cz = limit;
    if (st.vz > 0) {
      st.vz = -st.vz * 0.86;
      bounced = true;
    }
  }

  updatePins(st);
  // Keep pins softly within arena edge too
  const pinLimit = ARENA_HALF - 0.3;
  for (const pin of [st.leftPin, st.rightPin]) {
    if (pin.x < -pinLimit) {
      st.cx += -pinLimit - pin.x;
      if (st.vx < 0) st.vx = -st.vx * 0.78;
      bounced = true;
    } else if (pin.x > pinLimit) {
      st.cx -= pin.x - pinLimit;
      if (st.vx > 0) st.vx = -st.vx * 0.78;
      bounced = true;
    }
    if (pin.z < -pinLimit) {
      st.cz += -pinLimit - pin.z;
      if (st.vz < 0) st.vz = -st.vz * 0.78;
      bounced = true;
    } else if (pin.z > pinLimit) {
      st.cz -= pin.z - pinLimit;
      if (st.vz > 0) st.vz = -st.vz * 0.78;
      bounced = true;
    }
  }
  updatePins(st);

  if (bounced && st.anchorMode === 'none') {
    const spd = Math.hypot(st.vx, st.vz);
    if (spd > 2.5) {
      st.events.push({
        type: 'wall_bounce',
        x: st.cx,
        z: st.cz,
        intensity: Math.min(1, spd / MAX_GLIDE_SPEED),
      });
    }
  }
}

function stepBarKinematics(st: SimState, input: InputMask, dt: number): void {
  const leftHeld = (input & 1) !== 0;
  const rightHeld = (input & 2) !== 0;
  const nextAnchor: AnchorMode =
    leftHeld && rightHeld ? 'both' : leftHeld ? 'left' : rightHeld ? 'right' : 'none';
  const prevAnchor = st.anchorMode;

  // Handle anchor transitions crisply
  if (nextAnchor !== prevAnchor) {
    if (nextAnchor === 'left') {
      // Project incoming center velocity onto CCW pivot tangent around leftPin
      const projOmega = (-st.vx * Math.sin(st.angle) + st.vz * Math.cos(st.angle)) / BAR_HALF_LEN;
      st.omega = Math.max(-MAX_OMEGA * 1.15, Math.min(projOmega, -2.6));
      st.events.push({ type: 'pin_down', x: st.leftPin.x, z: st.leftPin.z, intensity: 0.7, pin: 'left' });
    } else if (nextAnchor === 'right') {
      // Project incoming center velocity onto CW pivot tangent around rightPin
      const projOmega = (st.vx * Math.sin(st.angle) - st.vz * Math.cos(st.angle)) / BAR_HALF_LEN;
      st.omega = Math.min(MAX_OMEGA * 1.15, Math.max(projOmega, 2.6));
      st.events.push({ type: 'pin_down', x: st.rightPin.x, z: st.rightPin.z, intensity: 0.7, pin: 'right' });
    } else if (nextAnchor === 'both') {
      st.events.push({ type: 'brake', x: st.cx, z: st.cz, intensity: 0.85, pin: 'both' });
    } else if (nextAnchor === 'none' && (prevAnchor === 'left' || prevAnchor === 'right')) {
      // SLINGSHOT LAUNCH! Convert stored angular spin + charge into tangent rocket!
      const isOverdrive = st.charge >= 0.62;
      const boost = isOverdrive ? OVERDRIVE_BOOST : SLINGSHOT_BOOST;
      st.vx *= boost;
      st.vz *= boost;
      const spd = Math.hypot(st.vx, st.vz);
      if (spd > MAX_GLIDE_SPEED) {
        const s = MAX_GLIDE_SPEED / spd;
        st.vx *= s;
        st.vz *= s;
      }
      if (spd > 3.2) {
        st.slingshotCount++;
        if (isOverdrive) st.overdriveTimer = 0.65;
        st.events.push({
          type: 'slingshot',
          x: st.cx,
          z: st.cz,
          intensity: Math.min(1, spd / MAX_GLIDE_SPEED),
          overdrive: isOverdrive,
        });
      }
    }
    st.anchorMode = nextAnchor;
  }

  // Smooth visual pin height springs
  const pinRate = 1 - Math.exp(-28 * dt);
  st.leftPinDown += ((leftHeld ? 1 : 0) - st.leftPinDown) * pinRate;
  st.rightPinDown += ((rightHeld ? 1 : 0) - st.rightPinDown) * pinRate;

  if (st.overdriveTimer > 0) {
    st.overdriveTimer = Math.max(0, st.overdriveTimer - dt);
  }

  const prevCx = st.cx;
  const prevCz = st.cz;

  if (nextAnchor === 'left') {
    const pinX = st.leftPin.x;
    const pinZ = st.leftPin.z;
    st.charge = Math.min(1, st.charge + dt * 0.95);
    const targetW = -(TARGET_OMEGA + (MAX_OMEGA - TARGET_OMEGA) * st.charge);
    st.omega += (targetW - st.omega) * Math.min(1, OMEGA_ACCEL * dt);
    st.angle += st.omega * dt;
    st.cx = pinX + Math.cos(st.angle) * BAR_HALF_LEN;
    st.cz = pinZ + Math.sin(st.angle) * BAR_HALF_LEN;
    st.vx = -st.omega * BAR_HALF_LEN * Math.sin(st.angle);
    st.vz = st.omega * BAR_HALF_LEN * Math.cos(st.angle);
  } else if (nextAnchor === 'right') {
    const pinX = st.rightPin.x;
    const pinZ = st.rightPin.z;
    st.charge = Math.min(1, st.charge + dt * 0.95);
    const targetW = TARGET_OMEGA + (MAX_OMEGA - TARGET_OMEGA) * st.charge;
    st.omega += (targetW - st.omega) * Math.min(1, OMEGA_ACCEL * dt);
    st.angle += st.omega * dt;
    st.cx = pinX - Math.cos(st.angle) * BAR_HALF_LEN;
    st.cz = pinZ - Math.sin(st.angle) * BAR_HALF_LEN;
    st.vx = st.omega * BAR_HALF_LEN * Math.sin(st.angle);
    st.vz = -st.omega * BAR_HALF_LEN * Math.cos(st.angle);
  } else if (nextAnchor === 'both') {
    const damp = Math.exp(-BRAKE_DAMP * dt);
    st.vx *= damp;
    st.vz *= damp;
    st.omega *= damp;
    st.charge = Math.max(0, st.charge - dt * 1.4);
    st.cx += st.vx * dt;
    st.cz += st.vz * dt;
    st.angle += st.omega * dt;
  } else {
    // Slingshot ballistic glide!
    const drag = Math.exp(-GLIDE_DRAG * dt);
    st.vx *= drag;
    st.vz *= drag;
    st.omega *= Math.exp(-4.2 * dt);
    st.charge = Math.max(0, st.charge - dt * 0.7);
    st.cx += st.vx * dt;
    st.cz += st.vz * dt;
    st.angle += st.omega * dt;
  }

  // Keep angle normalized
  if (st.angle > Math.PI * 2) st.angle -= Math.PI * 2;
  else if (st.angle < -Math.PI * 2) st.angle += Math.PI * 2;

  clampBarInsideArena(st);

  const stepDist = Math.hypot(st.cx - prevCx, st.cz - prevCz);
  st.distanceTraveled += stepDist;
  const spd = Math.hypot(st.vx, st.vz);
  if (spd > st.maxSpeed) st.maxSpeed = spd;
  st.prevInput = input;
}

function handleLoopClosure(st: SimState, hitIdx: number, ix: number, iz: number): void {
  const rawPoly: Vec2[] = [{ x: ix, z: iz }];
  for (let k = hitIdx + 1; k < st.trail.length; k++) {
    const p = st.trail[k];
    const last = rawPoly[rawPoly.length - 1];
    if ((p.x - last.x) ** 2 + (p.z - last.z) ** 2 > 0.0025) {
      rawPoly.push({ x: p.x, z: p.z });
    }
  }
  if (rawPoly.length < 3) return;

  const absArea = Math.abs(polygonSignedArea(rawPoly));

  // Detect any active threat cores trapped inside the closed polygon!
  const capturedIndices: number[] = [];
  const capturedPositions: Vec2[] = [];
  for (let c = 0; c < st.cores.length; c++) {
    const core = st.cores[c];
    if (pointInPolygon(core.x, core.z, rawPoly)) {
      capturedIndices.push(c);
      capturedPositions.push({ x: core.x, z: core.z });
    }
  }

  // Anti-Cheese Check: tiny empty circles trim cleanly without sealing!
  // If the tiny curl happened at the corner of a longer outbound trail (hitIdx >= 4),
  // snip ONLY the tiny corner curl so the player's big sweeping loop stays intact!
  // If hitIdx < 4 (stationary spin or intentional emergency self-cut), drop the tail cleanly.
  if (absArea < MIN_SEAL_AREA && capturedIndices.length === 0) {
    st.selfCuts++;
    if (hitIdx >= 4) {
      st.trail.length = hitIdx + 1;
      st.trail.push({ x: ix, z: iz });
      st.trail.push({ x: st.cx, z: st.cz });
    } else {
      st.trail.length = 0;
      st.trail.push({ x: st.cx, z: st.cz });
      st.trailLength = 0;
    }
    st.lastTrailX = st.cx;
    st.lastTrailZ = st.cz;
    st.events.push({
      type: 'self_cut',
      x: ix,
      z: iz,
      intensity: 0.45,
    });
    return;
  }

  // REAL SEAL! Simplify polygon cleanly for 3D extrusion & physics walls
  const cleanPoly = simplifyClosedPolygon(rawPoly, 0.14);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let k = 0; k < cleanPoly.length; k++) {
    const p = cleanPoly[k];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  const newAreaPct = rasterizeCoverage(st, cleanPoly, minX, maxX, minZ, maxZ);
  // Avoid stacking duplicate 3D islands on top of already-sealed territory with 0 new area & 0 kills
  if (newAreaPct < 0.2 && capturedIndices.length === 0) {
    st.selfCuts++;
    st.trail.length = 0;
    st.trail.push({ x: st.cx, z: st.cz });
    st.trailLength = 0;
    st.lastTrailX = st.cx;
    st.lastTrailZ = st.cz;
    st.events.push({
      type: 'self_cut',
      x: ix,
      z: iz,
      intensity: 0.4,
    });
    return;
  }
  const centroid = polygonCentroid(cleanPoly);

  // Remove captured cores (descending order to keep indices valid)
  // Splitter cores only split if killed alone with <2 total kills? No: trapping a splitter cleanly annihilates it!
  for (let i = capturedIndices.length - 1; i >= 0; i--) {
    st.cores.splice(capturedIndices[i], 1);
  }

  const kills = capturedIndices.length;
  st.coresAnnihilated += kills;
  st.loopsSealed++;
  if (newAreaPct > st.bestSingleLoopPct) st.bestSingleLoopPct = newAreaPct;
  if (kills > st.bestMultiKill) st.bestMultiKill = kills;

  const isOverdrive = st.overdriveTimer > 0 || kills >= 2 || newAreaPct >= 8.0;
  const diffMult = DIFFICULTY_SPECS[st.difficulty].scoreMultiplier;
  const areaPts = Math.round(newAreaPct * 125 * diffMult);
  const corePts = Math.round((kills * 450 + (kills >= 2 ? kills * kills * 200 : 0)) * diffMult);
  const overdriveBonus = isOverdrive ? Math.round((areaPts + corePts) * 0.2) : 0;
  st.score += areaPts + corePts + overdriveBonus;

  const island: SealedIsland = {
    id: st.nextIslandId++,
    polygon: cleanPoly,
    area: absArea,
    newAreaPct,
    centroid,
    spawnTime: st.time,
    coresCaptured: kills,
    overdrive: isOverdrive,
    minX,
    maxX,
    minZ,
    maxZ,
  };
  st.islands.push(island);

  // Cleanly reset live filament from current center
  st.trail.length = 0;
  st.trail.push({ x: st.cx, z: st.cz });
  st.trailLength = 0;
  st.lastTrailX = st.cx;
  st.lastTrailZ = st.cz;

  st.events.push({
    type: 'loop_seal',
    x: centroid.x,
    z: centroid.z,
    intensity: Math.min(1, 0.35 + newAreaPct / 12 + kills * 0.25),
    coresKilled: kills,
    areaPct: newAreaPct,
    islandId: island.id,
    overdrive: isOverdrive,
    corePositions: capturedPositions,
  });

  // Endless stage progression
  const spec = MODE_SPECS[st.mode];
  if (st.mode === 'endless' && st.sealedPct >= spec.stageSealTargetPct) {
    advanceEndlessStage(st);
    return;
  }

  // Wave clear bonus & fresh wave spawn
  if (st.cores.length === 0) {
    st.wave++;
    st.score += 650 * st.wave;
    st.events.push({
      type: 'wave_clear',
      x: st.cx,
      z: st.cz,
      intensity: 1,
    });
    spawnWave(st, false);
  }
}

function stepTrailAndClosure(st: SimState): void {
  const dx = st.cx - st.lastTrailX;
  const dz = st.cz - st.lastTrailZ;
  const dist = Math.hypot(dx, dz);
  if (dist < TRAIL_STEP) return;

  const prevX = st.lastTrailX;
  const prevZ = st.lastTrailZ;
  const newX = st.cx;
  const newZ = st.cz;

  // Test newest segment [prev -> new] against non-adjacent earlier segments
  const n = st.trail.length;
  if (n >= 4) {
    for (let i = n - 4; i >= 0; i--) {
      const a = st.trail[i];
      const b = st.trail[i + 1];
      const hit = intersectSegments(prevX, prevZ, newX, newZ, a.x, a.z, b.x, b.z);
      if (hit) {
        handleLoopClosure(st, i, hit.x, hit.z);
        return;
      }
    }
  }

  st.trail.push({ x: newX, z: newZ });
  st.trailLength += dist;
  st.lastTrailX = newX;
  st.lastTrailZ = newZ;

  // Safety trim oldest segment if trail somehow exceeds extreme length
  if (st.trail.length > MAX_TRAIL_PTS) {
    st.trail.shift();
  }
}

function stepThreatCores(st: SimState, dt: number): void {
  const spec = MODE_SPECS[st.mode];
  const diff = DIFFICULTY_SPECS[st.difficulty];
  // Organic compression escalation: shrinking free space subtly energizes cores!
  const compressionBoost = 1 + Math.min(0.65, (st.sealedPct / 100) * 0.85) * diff.compressionScale;

  // Midpoint of exposed trail for Seeker Cores
  let seekX = st.cx;
  let seekZ = st.cz;
  const hasLongTrail = st.trail.length >= 6;
  if (hasLongTrail) {
    const mid = st.trail[Math.floor(st.trail.length * 0.55)];
    seekX = mid.x;
    seekZ = mid.z;
  }

  for (let i = 0; i < st.cores.length; i++) {
    const core = st.cores[i];
    core.pulsePhase += dt * (core.kind === 'seeker' ? 6.5 : 4.2);
    if (core.hitFlash > 0) core.hitFlash = Math.max(0, core.hitFlash - dt * 3.8);
    if (core.spawnProtect > 0) {
      core.spawnProtect = Math.max(0, core.spawnProtect - dt);
    }

    const desiredSpeed = Math.min(spec.maxCoreSpeed * diff.speedScale, core.baseSpeed * compressionBoost);

    // Seeker steering toward exposed trail midpoint (subtle, fair, scaled by difficulty!)
    if (core.kind === 'seeker' && core.spawnProtect <= 0 && hasLongTrail && diff.seekerSteerScale > 0) {
      const toX = seekX - core.x;
      const toZ = seekZ - core.z;
      const d = Math.hypot(toX, toZ);
      if (d > 1.2 && d < 12.0) {
        const steer = 1.65 * diff.seekerSteerScale * dt;
        core.vx += (toX / d) * desiredSpeed * steer;
        core.vz += (toZ / d) * desiredSpeed * steer;
      }
    }

    // Maintain clean target speed magnitude
    const curSpd = Math.hypot(core.vx, core.vz);
    if (curSpd > 0.01) {
      const nextSpd = curSpd + (desiredSpeed - curSpd) * Math.min(1, 3.0 * dt);
      const s = nextSpd / curSpd;
      core.vx *= s;
      core.vz *= s;
    }

    core.x += core.vx * dt;
    core.z += core.vz * dt;

    // 1. Arena rim reflection
    const lim = ARENA_HALF - core.radius - 0.12;
    if (core.x < -lim) {
      core.x = -lim;
      core.vx = Math.abs(core.vx);
      core.hitFlash = 0.5;
    } else if (core.x > lim) {
      core.x = lim;
      core.vx = -Math.abs(core.vx);
      core.hitFlash = 0.5;
    }
    if (core.z < -lim) {
      core.z = -lim;
      core.vz = Math.abs(core.vz);
      core.hitFlash = 0.5;
    } else if (core.z > lim) {
      core.z = lim;
      core.vz = -Math.abs(core.vz);
      core.hitFlash = 0.5;
    }

    // 2. Solid bounce off Sealed Island walls (Technique #4: Island Shields!)
    const r = core.radius;
    const rSq = r * r;
    for (let k = 0; k < st.islands.length; k++) {
      const isl = st.islands[k];
      if (
        core.x < isl.minX - r ||
        core.x > isl.maxX + r ||
        core.z < isl.minZ - r ||
        core.z > isl.maxZ + r
      ) {
        continue;
      }
      const poly = isl.polygon;
      let bestDistSq = Infinity;
      let bestCx = core.x;
      let bestCz = core.z;
      for (let e = 0; e < poly.length; e++) {
        const a = poly[e];
        const b = poly[(e + 1) % poly.length];
        const hit = distPointToSegmentSq(core.x, core.z, a.x, a.z, b.x, b.z);
        if (hit.distSq < bestDistSq) {
          bestDistSq = hit.distSq;
          bestCx = hit.cx;
          bestCz = hit.cz;
        }
      }
      const inside = pointInPolygon(core.x, core.z, poly);
      if (bestDistSq < rSq || inside) {
        let nx = core.x - bestCx;
        let nz = core.z - bestCz;
        let len = Math.hypot(nx, nz);
        if (inside) {
          // Push back outside through nearest boundary
          nx = -nx;
          nz = -nz;
        }
        if (len < 1e-6) {
          nx = core.x - isl.centroid.x;
          nz = core.z - isl.centroid.z;
          len = Math.hypot(nx, nz) || 1;
        }
        nx /= len;
        nz /= len;
        core.x = bestCx + nx * (r + 0.03);
        core.z = bestCz + nz * (r + 0.03);
        const dot = core.vx * nx + core.vz * nz;
        if (dot < 0) {
          core.vx -= 2 * dot * nx;
          core.vz -= 2 * dot * nz;
        }
        core.hitFlash = 0.7;
      }
    }

    // 3. Elastic deflection off the metallic Compass Bar body (invulnerable!)
    const barHit = distPointToSegmentSq(
      core.x,
      core.z,
      st.leftPin.x,
      st.leftPin.z,
      st.rightPin.x,
      st.rightPin.z,
    );
    const barMinDist = core.radius + BAR_RADIUS + (st.overdriveTimer > 0 ? 0.25 : 0);
    if (barHit.distSq < barMinDist * barMinDist) {
      let nx = core.x - barHit.cx;
      let nz = core.z - barHit.cz;
      const len = Math.hypot(nx, nz) || 1;
      nx /= len;
      nz /= len;
      core.x = barHit.cx + nx * (barMinDist + 0.04);
      core.z = barHit.cz + nz * (barMinDist + 0.04);
      const dot = core.vx * nx + core.vz * nz;
      if (dot < 0) {
        core.vx -= 2 * dot * nx;
        core.vz -= 2 * dot * nz;
      }
      // Impart crisp metallic bat-kick from bar velocity
      core.vx += st.vx * 0.35 + nx * 1.8;
      core.vz += st.vz * 0.35 + nz * 1.8;
      core.hitFlash = 1.0;
      st.events.push({
        type: 'core_deflect',
        x: barHit.cx,
        z: barHit.cz,
        intensity: 0.75,
      });
    }

    // 4. Lethal Check against unclosed Live Filament Trail!
    if (core.spawnProtect <= 0 && st.trail.length >= 3) {
      const hitRad = core.radius + diff.trailHitRadius;
      const hitRadSq = hitRad * hitRad;
      const safeRootSq = TRAIL_ROOT_SAFE_DIST * TRAIL_ROOT_SAFE_DIST;

      for (let t = 0; t < st.trail.length - 1; t++) {
        const p0 = st.trail[t];
        const p1 = st.trail[t + 1];
        const seg = distPointToSegmentSq(core.x, core.z, p0.x, p0.z, p1.x, p1.z);
        if (seg.distSq < hitRadSq) {
          // Ignore tiny collar immediately attached to metallic bar center
          const dBarSq = (seg.cx - st.cx) ** 2 + (seg.cz - st.cz) ** 2;
          if (dBarSq < safeRootSq) continue;

          // SNAP! Instant, zero-HP, crystal-clear loss at exact cut point!
          st.phase = 'snapped';
          st.endReason = 'snapped';
          st.snapTimer = 0.45;
          st.breakPoint = { x: seg.cx, z: seg.cz };
          st.events.push({
            type: 'trail_snap',
            x: seg.cx,
            z: seg.cz,
            intensity: 1.0,
          });
          return;
        }
      }
    }
  }

  // 5. Crisp elastic core-to-core separation so cores don't stack into one blob
  for (let i = 0; i < st.cores.length; i++) {
    for (let j = i + 1; j < st.cores.length; j++) {
      const a = st.cores[i];
      const b = st.cores[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const minD = a.radius + b.radius + 0.08;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 1e-8) {
        const d = Math.sqrt(dSq);
        const nx = dx / d;
        const nz = dz / d;
        const overlap = (minD - d) * 0.5;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;
        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const sep = rvx * nx + rvz * nz;
        if (sep < 0) {
          a.vx += sep * nx;
          a.vz += sep * nz;
          b.vx -= sep * nx;
          b.vz -= sep * nz;
        }
      }
    }
  }
}

/** Advance simulation by one fixed step (default dt = 1/120 s). */
export function stepSim(st: SimState, input: InputMask, dt = FIXED_DT): void {
  st.events.length = 0;

  if (st.phase === 'snapped') {
    st.snapTimer = Math.max(0, st.snapTimer - dt);
    if (st.snapTimer <= 0) {
      st.phase = 'finished';
    }
    return;
  }
  if (st.phase === 'finished') return;

  st.time += dt;
  const spec = MODE_SPECS[st.mode];
  if (spec.durationSec > 0) {
    st.timeRemaining = Math.max(0, spec.durationSec - st.time);
    if (st.timeRemaining <= 0) {
      st.phase = 'finished';
      st.endReason = 'time_up';
      return;
    }
  }

  stepBarKinematics(st, input, dt);
  stepTrailAndClosure(st);
  stepThreatCores(st, dt);
}
