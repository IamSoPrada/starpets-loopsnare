/**
 * Deterministic arena seed presets, PRNG (Mulberry32), and game-mode specs
 * for LOOP SNARE // DUAL-PIN.
 */

export type GameMode = 'classic' | 'blitz' | 'endless';
export type Difficulty = 'chill' | 'normal' | 'hard';
export type CoreKind = 'orbiter' | 'seeker' | 'splitter';

export interface DifficultySpec {
  id: Difficulty;
  label: string;
  subtitle: string;
  coreCountDelta: number; // applied to initialCores (min 2)
  speedScale: number;
  seekerRatioScale: number;
  seekerSteerScale: number;
  compressionScale: number;
  initialSpawnProtect: number;
  waveSpawnProtect: number;
  trailHitRadius: number;
  scoreMultiplier: number;
}

export const DIFFICULTY_SPECS: Record<Difficulty, DifficultySpec> = {
  chill: {
    id: 'chill',
    label: 'ЛАЙТ',
    subtitle: 'Спокойный темп · без охотников',
    coreCountDelta: -2,
    speedScale: 0.58,
    seekerRatioScale: 0.0,
    seekerSteerScale: 0.0,
    compressionScale: 0.45,
    initialSpawnProtect: 1.5,
    waveSpawnProtect: 1.75,
    trailHitRadius: 0.09,
    scoreMultiplier: 0.8,
  },
  normal: {
    id: 'normal',
    label: 'НОРМА',
    subtitle: 'Сбалансированный драйв · умеренные ядра',
    coreCountDelta: -1,
    speedScale: 0.76,
    seekerRatioScale: 0.5,
    seekerSteerScale: 0.55,
    compressionScale: 0.72,
    initialSpawnProtect: 1.2,
    waveSpawnProtect: 1.45,
    trailHitRadius: 0.11,
    scoreMultiplier: 1.0,
  },
  hard: {
    id: 'hard',
    label: 'ЭКСТРИМ',
    subtitle: 'Максимальный темп · агрессивные охотники',
    coreCountDelta: 0,
    speedScale: 1.0,
    seekerRatioScale: 1.0,
    seekerSteerScale: 1.0,
    compressionScale: 1.0,
    initialSpawnProtect: 0.85,
    waveSpawnProtect: 1.25,
    trailHitRadius: 0.13,
    scoreMultiplier: 1.25,
  },
};

export interface ModeSpec {
  id: GameMode;
  label: string;
  durationSec: number; // 0 = endless (stage-based)
  initialCores: number;
  baseCoreSpeed: number;
  maxCoreSpeed: number;
  seekerRatio: number;
  splitterRatio: number;
  stageSealTargetPct: number; // used in endless
}

export const MODE_SPECS: Record<GameMode, ModeSpec> = {
  classic: {
    id: 'classic',
    label: 'КЛАССИКА 180С',
    durationSec: 180,
    initialCores: 5,
    baseCoreSpeed: 4.3,
    maxCoreSpeed: 7.4,
    seekerRatio: 0.2,
    splitterRatio: 0.0,
    stageSealTargetPct: 100,
  },
  blitz: {
    id: 'blitz',
    label: 'ОХОТНИКИ 90С',
    durationSec: 90,
    initialCores: 6,
    baseCoreSpeed: 5.2,
    maxCoreSpeed: 8.6,
    seekerRatio: 0.45,
    splitterRatio: 0.25,
    stageSealTargetPct: 100,
  },
  endless: {
    id: 'endless',
    label: 'ДЗЕН-ПОЛИГОН',
    durationSec: 0,
    initialCores: 4,
    baseCoreSpeed: 4.0,
    maxCoreSpeed: 8.8,
    seekerRatio: 0.25,
    splitterRatio: 0.15,
    stageSealTargetPct: 62,
  },
};

export interface SeedPreset {
  seed: number;
  name: string;
  subtitle: string;
  startAngle: number;
  coreSpeedScale: number;
  coreLayoutBias: 'ring' | 'corners' | 'cross' | 'asymmetric' | 'orbit';
}

export const SEED_PRESETS: SeedPreset[] = [
  {
    seed: 1,
    name: 'Арена #1 · Резонанс',
    subtitle: 'Сбалансированное кольцо из 5 ядер',
    startAngle: 0,
    coreSpeedScale: 1.0,
    coreLayoutBias: 'ring',
  },
  {
    seed: 2,
    name: 'Арена #2 · Бастион',
    subtitle: 'Угловые фланги · широкие пращи',
    startAngle: 0.35,
    coreSpeedScale: 1.06,
    coreLayoutBias: 'corners',
  },
  {
    seed: 3,
    name: 'Арена #3 · Перекрёсток',
    subtitle: 'Диагональные векторы · быстрые петли',
    startAngle: -0.4,
    coreSpeedScale: 1.1,
    coreLayoutBias: 'cross',
  },
  {
    seed: 4,
    name: 'Арена #4 · Асимметрия',
    subtitle: 'Смещённый центр тяжести · хитрые углы',
    startAngle: 0.78,
    coreSpeedScale: 1.12,
    coreLayoutBias: 'asymmetric',
  },
  {
    seed: 5,
    name: 'Арена #5 · Вихрь',
    subtitle: 'Тангенциальная орбита · высокий темп',
    startAngle: -0.2,
    coreSpeedScale: 1.16,
    coreLayoutBias: 'orbit',
  },
];

export function getSeedPreset(seed: number): SeedPreset {
  const found = SEED_PRESETS.find((p) => p.seed === seed);
  if (found) return found;
  const idx = Math.abs(seed - 1) % SEED_PRESETS.length;
  return {
    ...SEED_PRESETS[idx],
    seed,
    name: `Арена #${seed}`,
  };
}

/** Deterministic fast 32-bit PRNG (Mulberry32). */
export function createRng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
