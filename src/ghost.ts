/**
 * Compact binary base64url ghost recorder & URL hash encoder/decoder
 * for LOOP SNARE // DUAL-PIN (mirrors freeride-mvp architecture).
 *
 * Encodes 2-bit input states (0..3) using RLE at 120 Hz:
 * a full 180-second run typically compresses into ~180–450 chars base64url!
 */

import { FIXED_DT, createSimState, stepSim, type InputMask, type Vec2 } from './sim.ts';
import type { Difficulty, GameMode } from './seeds.ts';

const MAGIC = 0x4c; // 'L' for Loop Snare
const VERSION = 1;

const MODE_TO_BYTE: Record<GameMode, number> = {
  classic: 0,
  blitz: 1,
  endless: 2,
};
const BYTE_TO_MODE: GameMode[] = ['classic', 'blitz', 'endless'];

const DIFF_TO_BITS: Record<Difficulty, number> = {
  normal: 0,
  chill: 1,
  hard: 2,
};
const BITS_TO_DIFF: Difficulty[] = ['normal', 'chill', 'hard'];

export interface GhostRunSegment {
  input: InputMask;
  ticks: number;
}

export interface GhostData {
  seed: number;
  mode: GameMode;
  difficulty: Difficulty;
  score: number;
  sealedPctTenths: number; // e.g. 642 -> 64.2%
  coresKilled: number;
  segments: GhostRunSegment[];
}

export interface GhostPose {
  cx: number;
  cz: number;
  angle: number;
  active: boolean;
}

export class GhostRecorder {
  private segments: GhostRunSegment[] = [];
  private totalTicks = 0;

  reset(): void {
    this.segments.length = 0;
    this.totalTicks = 0;
  }

  record(input: InputMask): void {
    this.totalTicks++;
    const last = this.segments[this.segments.length - 1];
    if (last && last.input === input && last.ticks < 65535) {
      last.ticks++;
    } else {
      this.segments.push({ input, ticks: 1 });
    }
  }

  get ticks(): number {
    return this.totalTicks;
  }

  finish(
    seed: number,
    mode: GameMode,
    difficulty: Difficulty,
    score: number,
    sealedPct: number,
    coresKilled: number,
  ): GhostData {
    return {
      seed,
      mode,
      difficulty,
      score: Math.max(0, Math.min(0xffffff, Math.round(score))),
      sealedPctTenths: Math.max(0, Math.min(1000, Math.round(sealedPct * 10))),
      coresKilled: Math.max(0, Math.min(65535, Math.round(coresKilled))),
      segments: this.segments.map((s) => ({ ...s })),
    };
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(bin)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padLen = (4 - (str.length % 4)) % 4;
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  } catch {
    return null;
  }
}

export function encodeGhost(data: GhostData): string {
  // Header: 10 bytes + variable RLE stream (1 byte if ticks <= 31, else 2 bytes)
  const modeAndDiff = ((DIFF_TO_BITS[data.difficulty] ?? 0) << 2) | (MODE_TO_BYTE[data.mode] ?? 0);
  const out: number[] = [
    MAGIC,
    VERSION,
    data.seed & 0xff,
    modeAndDiff & 0xff,
    (data.score >> 16) & 0xff,
    (data.score >> 8) & 0xff,
    data.score & 0xff,
    (data.sealedPctTenths >> 8) & 0xff,
    data.sealedPctTenths & 0xff,
    data.coresKilled & 0xff,
  ];

  for (const seg of data.segments) {
    let rem = seg.ticks;
    while (rem > 0) {
      if (rem <= 31) {
        // Short form: 0 | input(2b) | ticks(5b)
        out.push(((seg.input & 3) << 5) | (rem & 0x1f));
        rem = 0;
      } else {
        // Long form: 1 | input(2b) | hi(5b), lo(8b) -> up to 8191 ticks (~68s)
        const chunk = Math.min(8191, rem);
        out.push(0x80 | ((seg.input & 3) << 5) | ((chunk >> 8) & 0x1f));
        out.push(chunk & 0xff);
        rem -= chunk;
      }
    }
  }
  return toBase64Url(new Uint8Array(out));
}

export function decodeGhost(encoded: string): GhostData | null {
  const bytes = fromBase64Url(encoded.trim());
  if (!bytes || bytes.length < 10) return null;
  if (bytes[0] !== MAGIC || bytes[1] !== VERSION) return null;

  const seed = bytes[2];
  const mode = BYTE_TO_MODE[bytes[3] & 3] ?? 'classic';
  const difficulty = BITS_TO_DIFF[(bytes[3] >> 2) & 3] ?? 'normal';
  const score = (bytes[4] << 16) | (bytes[5] << 8) | bytes[6];
  const sealedPctTenths = (bytes[7] << 8) | bytes[8];
  const coresKilled = bytes[9];

  const segments: GhostRunSegment[] = [];
  let i = 10;
  while (i < bytes.length) {
    const b = bytes[i++];
    const isLong = (b & 0x80) !== 0;
    const input = ((b >> 5) & 3) as InputMask;
    let ticks = b & 0x1f;
    if (isLong) {
      if (i >= bytes.length) return null;
      ticks = (ticks << 8) | bytes[i++];
    }
    if (ticks <= 0) return null;
    segments.push({ input, ticks });
  }

  return { seed, mode, difficulty, score, sealedPctTenths, coresKilled, segments };
}

export function buildGhostUrl(data: GhostData): string {
  const encoded = encodeGhost(data);
  if (typeof window === 'undefined') return `#g=${encoded}`;
  const url = new URL(window.location.href);
  url.hash = `g=${encoded}`;
  return url.toString();
}

export function readGhostFromHash(): GhostData | null {
  if (typeof window === 'undefined') return null;
  const h = window.location.hash;
  if (!h.startsWith('#g=')) return null;
  return decodeGhost(h.slice(3));
}

/** Pre-bake ghost poses at 15 Hz for ultra-cheap holographic replay rendering. */
export interface BakedGhostTrack {
  sampleDt: number;
  poses: Vec2[];
  angles: number[];
  score: number;
  sealedPct: number;
}

export function bakeGhostTrack(data: GhostData): BakedGhostTrack {
  const st = createSimState(data.seed, data.mode, data.difficulty);
  const poses: Vec2[] = [{ x: st.cx, z: st.cz }];
  const angles: number[] = [st.angle];
  const stride = 8; // 120 Hz / 8 = 15 Hz
  let tick = 0;

  for (const seg of data.segments) {
    for (let k = 0; k < seg.ticks; k++) {
      if (st.phase !== 'playing') break;
      stepSim(st, seg.input, FIXED_DT);
      tick++;
      if (tick % stride === 0) {
        poses.push({ x: st.cx, z: st.cz });
        angles.push(st.angle);
      }
    }
    if (st.phase !== 'playing') break;
  }

  return {
    sampleDt: FIXED_DT * stride,
    poses,
    angles,
    score: data.score,
    sealedPct: data.sealedPctTenths / 10,
  };
}

export function sampleBakedGhost(track: BakedGhostTrack, time: number): GhostPose {
  if (track.poses.length === 0) return { cx: 0, cz: 0, angle: 0, active: false };
  const f = time / track.sampleDt;
  const idx = Math.floor(f);
  if (idx < 0 || idx >= track.poses.length - 1) {
    return { cx: 0, cz: 0, angle: 0, active: false };
  }
  const frac = f - idx;
  const a = track.poses[idx];
  const b = track.poses[idx + 1];
  const angA = track.angles[idx];
  let angDiff = track.angles[idx + 1] - angA;
  while (angDiff > Math.PI) angDiff -= Math.PI * 2;
  while (angDiff < -Math.PI) angDiff += Math.PI * 2;
  return {
    cx: a.x + (b.x - a.x) * frac,
    cz: a.z + (b.z - a.z) * frac,
    angle: angA + angDiff * frac,
    active: true,
  };
}
