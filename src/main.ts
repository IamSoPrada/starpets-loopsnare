/**
 * Main runtime orchestrator for LOOP SNARE // DUAL-PIN 3D Arena.
 * Wires deterministic 120 Hz simulation, Three.js renderer, procedural Web Audio,
 * split keyboard + touch controls, compact URL ghost replay, and instant <0.3s restarts.
 */

import './style.css';
import { LoopSnareAudio, MUSIC_TRACK_INFO, type MusicTrack } from './audio.ts';
import {
  GhostRecorder,
  bakeGhostTrack,
  buildGhostUrl,
  readGhostFromHash,
  sampleBakedGhost,
  type BakedGhostTrack,
  type GhostData,
} from './ghost.ts';
import {
  LoopSnareRenderer,
  THEME_PALETTES,
  type ArenaTheme,
  type CameraMode,
} from './renderer.ts';
import {
  DIFFICULTY_SPECS,
  SEED_PRESETS,
  getSeedPreset,
  type Difficulty,
  type GameMode,
} from './seeds.ts';
import { FIXED_DT, createSimState, resetSimState, stepSim, type InputMask } from './sim.ts';

type AppState = 'title' | 'playing' | 'finished';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('game');
const touchLeft = $('touch-left');
const touchRight = $('touch-right');

const hud = $('hud');
const hudTimerTile = $('hud-timer-tile');
const hudTimeTag = $('hud-time-tag');
const hudTime = $('hud-time');
const hudTimeUnit = $('hud-time-unit');
const hudArea = $('hud-area');
const hudCores = $('hud-cores');
const hudScore = $('hud-score');
const indLeft = $('ind-left');
const indCenter = $('ind-center');
const indRight = $('ind-right');
const chargeFill = $('charge-fill');

const btnMenu = $('btn-menu');
const btnDiffHud = $('btn-diff-hud');
const diffHudLabel = $('diff-hud-label');
const btnThemeHud = $('btn-theme-hud');
const themeHudLabel = $('theme-hud-label');
const btnCam = $('btn-cam');
const camLabel = $('cam-label');
const btnAudio = $('btn-audio');
const audioLabel = $('audio-label');
const btnTrackHud = $('btn-track-hud');
const trackHudLabel = $('track-hud-label');
const btnRestartTop = $('btn-restart-top');

const eventBanner = $('event-banner');
const eventTitle = $('event-title');
const eventSub = $('event-sub');
const firstHint = $('first-hint');

const overlayStart = $('overlay-start');
const ghostBadge = $('ghost-badge');
const menuDrawer = $('menu-drawer');
const btnDrawerTab = $('btn-drawer-tab');
const drawerTabArrow = $('drawer-tab-arrow');
const btnDrawerClose = $('btn-drawer-close');
const btnStart = $('btn-start');

const btnModeClassic = $('btn-mode-classic');
const btnModeBlitz = $('btn-mode-blitz');
const btnModeEndless = $('btn-mode-endless');
const btnDiffChill = $('btn-diff-chill');
const btnDiffNormal = $('btn-diff-normal');
const btnDiffHard = $('btn-diff-hard');
const btnLobbyDiffChill = $('btn-lobby-diff-chill');
const btnLobbyDiffNormal = $('btn-lobby-diff-normal');
const btnLobbyDiffHard = $('btn-lobby-diff-hard');
const diffActiveName = $('diff-active-name');
const lobbyDiffSub = $('lobby-diff-sub');
const btnSeed = $('btn-seed');
const seedSubtitle = $('seed-subtitle');

const btnThemeObsidian = $('btn-theme-obsidian');
const btnThemeAlabaster = $('btn-theme-alabaster');
const btnThemeJade = $('btn-theme-jade');
const themeActiveName = $('theme-active-name');

const btnCamTactical = $('btn-cam-tactical');
const btnCamTopdown = $('btn-cam-topdown');
const btnCamDynamic = $('btn-cam-dynamic');
const camActiveName = $('cam-active-name');
const btnTrackNeon = $('btn-track-neon');
const btnTrackWave = $('btn-track-wave');
const trackActiveName = $('track-active-name');

const overlayFinish = $('overlay-finish');
const debriefCard = $('debrief-card');
const finishEyebrow = $('finish-eyebrow');
const finishMainVal = $('finish-main-val');
const finishMainUnit = $('finish-main-unit');
const finishSubline = $('finish-subline');
const finScore = $('fin-score');
const finCores = $('fin-cores');
const finLoops = $('fin-loops');
const finTime = $('fin-time');
const finishPb = $('finish-pb');
const finishBestLoop = $('finish-best-loop');
const btnRetry = $('btn-retry');
const btnNextSeed = $('btn-next-seed');
const btnFinishMenu = $('btn-finish-menu');
const btnCopyUrl = $('btn-copy-url');
const urlMeta = $('url-meta');

// ---------- Core Subsystems ----------

const renderer = new LoopSnareRenderer(canvas);
const audio = new LoopSnareAudio();
const recorder = new GhostRecorder();

let appState: AppState = 'title';
let gameMode: GameMode = 'classic';
let difficulty: Difficulty = (() => {
  try {
    const saved = localStorage.getItem('loopsnare_diff_v1');
    if (saved === 'chill' || saved === 'normal' || saved === 'hard') return saved;
  } catch {
    // ignore storage errors
  }
  return 'normal';
})();
let seed = 1;
let sim = createSimState(seed, gameMode, difficulty);

let activeGhostData: GhostData | null = null;
let bakedGhost: BakedGhostTrack | null = null;
let lastFinishedGhost: GhostData | null = null;

// Input flags
let keyLeft = false;
let keyRight = false;
let touchLeftDown = false;
let touchRightDown = false;
let userPickedTrack = false;
let hasMovedThisRun = false;
let finishCooldown = 0;

// Banner timer
let bannerTimer = 0;

function pbKey(s: number, m: GameMode, d: Difficulty): string {
  return `loopsnare_pb_v2_${m}_${d}_${s}`;
}

function getPersonalBest(s: number, m: GameMode, d: Difficulty): number {
  try {
    return Number(localStorage.getItem(pbKey(s, m, d)) || '0');
  } catch {
    return 0;
  }
}

function savePersonalBest(s: number, m: GameMode, d: Difficulty, score: number): boolean {
  const prev = getPersonalBest(s, m, d);
  if (score > prev) {
    try {
      localStorage.setItem(pbKey(s, m, d), String(score));
    } catch {
      // ignore storage quota errors
    }
    return true;
  }
  return false;
}

function showBanner(title: string, sub: string, style: 'cyan' | 'gold' | 'danger' = 'cyan', sec = 1.45): void {
  eventTitle.textContent = title;
  eventSub.textContent = sub;
  eventBanner.classList.remove('gold', 'danger');
  if (style === 'gold') eventBanner.classList.add('gold');
  else if (style === 'danger') eventBanner.classList.add('danger');
  eventBanner.hidden = false;
  bannerTimer = sec;
}

function setDrawerOpen(open: boolean): void {
  menuDrawer.classList.toggle('open', open);
  btnDrawerTab.setAttribute('aria-expanded', String(open));
  drawerTabArrow.textContent = open ? '◂' : '▸';
}

function syncSettingsUI(): void {
  btnModeClassic.classList.toggle('active', gameMode === 'classic');
  btnModeBlitz.classList.toggle('active', gameMode === 'blitz');
  btnModeEndless.classList.toggle('active', gameMode === 'endless');

  const dSpec = DIFFICULTY_SPECS[difficulty];
  diffHudLabel.textContent = dSpec.label;
  diffActiveName.textContent = dSpec.label;
  lobbyDiffSub.textContent = dSpec.subtitle;
  btnDiffChill.classList.toggle('active', difficulty === 'chill');
  btnDiffNormal.classList.toggle('active', difficulty === 'normal');
  btnDiffHard.classList.toggle('active', difficulty === 'hard');
  btnLobbyDiffChill.classList.toggle('active', difficulty === 'chill');
  btnLobbyDiffNormal.classList.toggle('active', difficulty === 'normal');
  btnLobbyDiffHard.classList.toggle('active', difficulty === 'hard');

  const preset = getSeedPreset(seed);
  btnSeed.textContent = preset.name;
  seedSubtitle.textContent = preset.subtitle;

  const th = renderer.getTheme();
  const thLabel = THEME_PALETTES[th].name;
  themeHudLabel.textContent = thLabel;
  themeActiveName.textContent = thLabel;
  btnThemeObsidian.classList.toggle('active', th === 'obsidian');
  btnThemeAlabaster.classList.toggle('active', th === 'alabaster');
  btnThemeJade.classList.toggle('active', th === 'jade');

  const cm = renderer.getCameraMode();
  const cmLabel = cm === 'topdown' ? 'TOP-DOWN' : cm.toUpperCase();
  camLabel.textContent = cmLabel;
  camActiveName.textContent = cmLabel;
  btnCamTactical.classList.toggle('active', cm === 'tactical');
  btnCamTopdown.classList.toggle('active', cm === 'topdown');
  btnCamDynamic.classList.toggle('active', cm === 'dynamic');

  audioLabel.textContent = audio.isEnabled ? 'ВКЛ' : 'MUTE';
  const tr = audio.currentTrack;
  const trLabel = MUSIC_TRACK_INFO[tr].label;
  trackHudLabel.textContent = trLabel;
  trackActiveName.textContent = trLabel;
  btnTrackNeon.classList.toggle('active', tr === 'neon');
  btnTrackWave.classList.toggle('active', tr === 'wave');
}

function getCurrentInput(): InputMask {
  const l = keyLeft || touchLeftDown ? 1 : 0;
  const r = keyRight || touchRightDown ? 2 : 0;
  return (l | r) as InputMask;
}

function startRun(): void {
  audio.enableAutoIfUnset();
  renderer.clearWorld();
  resetSimState(sim, seed, gameMode, difficulty);
  recorder.reset();

  if (
    activeGhostData &&
    activeGhostData.seed === seed &&
    activeGhostData.mode === gameMode &&
    activeGhostData.difficulty === difficulty
  ) {
    bakedGhost = bakeGhostTrack(activeGhostData);
  } else {
    bakedGhost = null;
  }

  hasMovedThisRun = false;
  appState = 'playing';
  document.body.classList.add('is-playing');
  setDrawerOpen(false);
  overlayStart.hidden = true;
  overlayFinish.hidden = true;
  hud.hidden = false;
  firstHint.hidden = false;
  eventBanner.hidden = true;
  bannerTimer = 0;
  syncSettingsUI();
}

function returnToMenu(): void {
  appState = 'title';
  document.body.classList.remove('is-playing');
  overlayFinish.hidden = true;
  hud.hidden = true;
  firstHint.hidden = true;
  eventBanner.hidden = true;
  overlayStart.hidden = false;
  renderer.clearWorld();
  resetSimState(sim, seed, gameMode, difficulty);
  syncSettingsUI();
}

function openDebrief(): void {
  appState = 'finished';
  finishCooldown = 0.28; // brief guard so held key at death doesn't accidentally skip debrief
  document.body.classList.remove('is-playing');
  firstHint.hidden = true;

  lastFinishedGhost = recorder.finish(
    seed,
    gameMode,
    difficulty,
    sim.score,
    sim.sealedPct,
    sim.coresAnnihilated,
  );
  const isNewPb = sim.score > 0 && savePersonalBest(seed, gameMode, difficulty, sim.score);
  if (isNewPb) {
    activeGhostData = lastFinishedGhost;
  }

  const wasSnapped = sim.endReason === 'snapped';
  debriefCard.classList.toggle('snapped', wasSnapped);
  finishEyebrow.textContent = wasSnapped
    ? 'НИТЬ ПОРВАНА!'
    : sim.mode === 'endless'
      ? `ЭТАП ${sim.stage}`
      : 'ЦИКЛ ЗАВЕРШЁН!';

  if (sim.mode === 'endless') {
    finishMainVal.textContent = String(sim.stage);
    finishMainUnit.textContent = ' ЭТАП';
    finishSubline.textContent = `ТЕКУЩЕЕ ПОЛЕ: ${sim.sealedPct.toFixed(1)}%`;
  } else {
    finishMainVal.textContent = sim.sealedPct.toFixed(1);
    finishMainUnit.textContent = '%';
    finishSubline.textContent = 'ЗАПЕЧАТАНО ПОЛЯ';
  }

  finScore.textContent = sim.score.toLocaleString('ru-RU');
  finCores.textContent = String(sim.coresAnnihilated);
  finLoops.textContent = String(sim.loopsSealed);
  finTime.textContent = `${sim.time.toFixed(1)}s`;
  finishPb.hidden = !isNewPb;
  finishBestLoop.textContent =
    sim.bestSingleLoopPct > 0
      ? `Макс. петля: ${sim.bestSingleLoopPct.toFixed(1)}% · Макс. залп: ×${sim.bestMultiKill}`
      : 'Замкни петлю побольше, чтобы запечатать остров';

  urlMeta.textContent = '';
  overlayFinish.hidden = false;
}

// ---------- UI Event Bindings ----------

btnStart.addEventListener('click', () => startRun());
btnRetry.addEventListener('click', () => startRun());
btnRestartTop.addEventListener('click', () => startRun());
btnMenu.addEventListener('click', () => returnToMenu());
btnFinishMenu.addEventListener('click', () => returnToMenu());

btnNextSeed.addEventListener('click', () => {
  seed = (seed % SEED_PRESETS.length) + 1;
  startRun();
});

btnDrawerTab.addEventListener('click', () => setDrawerOpen(!menuDrawer.classList.contains('open')));
btnDrawerClose.addEventListener('click', () => setDrawerOpen(false));

const setMode = (m: GameMode) => {
  gameMode = m;
  if (!userPickedTrack) {
    audio.setTrack(m === 'blitz' ? 'wave' : 'neon');
  }
  renderer.clearWorld();
  resetSimState(sim, seed, gameMode, difficulty);
  syncSettingsUI();
};
btnModeClassic.addEventListener('click', () => setMode('classic'));
btnModeBlitz.addEventListener('click', () => setMode('blitz'));
btnModeEndless.addEventListener('click', () => setMode('endless'));

const setDifficulty = (d: Difficulty, restartIfPlaying = false) => {
  difficulty = d;
  try {
    localStorage.setItem('loopsnare_diff_v1', d);
  } catch {
    // ignore storage errors
  }
  if (restartIfPlaying && appState === 'playing') {
    startRun();
    showBanner(`СЛОЖНОСТЬ: ${DIFFICULTY_SPECS[d].label}`, DIFFICULTY_SPECS[d].subtitle, 'cyan', 1.2);
    return;
  }
  renderer.clearWorld();
  resetSimState(sim, seed, gameMode, difficulty);
  syncSettingsUI();
};
const cycleDifficulty = (restartIfPlaying = true) => {
  const order: Difficulty[] = ['chill', 'normal', 'hard'];
  const next = order[(order.indexOf(difficulty) + 1) % order.length];
  setDifficulty(next, restartIfPlaying);
};
btnDiffChill.addEventListener('click', () => setDifficulty('chill'));
btnDiffNormal.addEventListener('click', () => setDifficulty('normal'));
btnDiffHard.addEventListener('click', () => setDifficulty('hard'));
btnLobbyDiffChill.addEventListener('click', () => setDifficulty('chill'));
btnLobbyDiffNormal.addEventListener('click', () => setDifficulty('normal'));
btnLobbyDiffHard.addEventListener('click', () => setDifficulty('hard'));
btnDiffHud.addEventListener('click', () => cycleDifficulty(true));

btnSeed.addEventListener('click', () => {
  seed = (seed % SEED_PRESETS.length) + 1;
  renderer.clearWorld();
  resetSimState(sim, seed, gameMode, difficulty);
  syncSettingsUI();
});

const applyTheme = (th: ArenaTheme) => {
  renderer.setTheme(th);
  syncSettingsUI();
};
btnThemeObsidian.addEventListener('click', () => applyTheme('obsidian'));
btnThemeAlabaster.addEventListener('click', () => applyTheme('alabaster'));
btnThemeJade.addEventListener('click', () => applyTheme('jade'));
btnThemeHud.addEventListener('click', () => {
  renderer.cycleTheme();
  syncSettingsUI();
});

const applyCam = (cm: CameraMode) => {
  while (renderer.getCameraMode() !== cm) renderer.cycleCamera();
  syncSettingsUI();
};
btnCamTactical.addEventListener('click', () => applyCam('tactical'));
btnCamTopdown.addEventListener('click', () => applyCam('topdown'));
btnCamDynamic.addEventListener('click', () => applyCam('dynamic'));
btnCam.addEventListener('click', () => {
  renderer.cycleCamera();
  syncSettingsUI();
});

btnAudio.addEventListener('click', () => {
  audio.toggle();
  syncSettingsUI();
});

const pickTrack = (tr: MusicTrack) => {
  userPickedTrack = true;
  audio.setTrack(tr);
  audio.enableAutoIfUnset();
  syncSettingsUI();
};
btnTrackNeon.addEventListener('click', () => pickTrack('neon'));
btnTrackWave.addEventListener('click', () => pickTrack('wave'));
btnTrackHud.addEventListener('click', () => {
  userPickedTrack = true;
  audio.cycleTrack();
  audio.enableAutoIfUnset();
  syncSettingsUI();
});

btnCopyUrl.addEventListener('click', async () => {
  if (!lastFinishedGhost) return;
  const url = buildGhostUrl(lastFinishedGhost);
  try {
    await navigator.clipboard.writeText(url);
    urlMeta.textContent = `Скопировано (${url.length} симв.)`;
  } catch {
    window.location.hash = url.slice(url.indexOf('#') + 1);
    urlMeta.textContent = `Добавлено в адресную строку`;
  }
});

// Keyboard Controls (zero-lag dual-pin + instant restart)
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const code = e.code;

  if (code === 'KeyA' || code === 'ArrowLeft') {
    keyLeft = true;
    if (appState === 'finished' && finishCooldown <= 0) startRun();
    return;
  }
  if (code === 'KeyD' || code === 'ArrowRight') {
    keyRight = true;
    if (appState === 'finished' && finishCooldown <= 0) startRun();
    return;
  }
  if (code === 'KeyR' || code === 'Space') {
    if (appState === 'playing' || (appState === 'finished' && finishCooldown <= 0) || appState === 'title') {
      e.preventDefault();
      startRun();
    }
    return;
  }
  if (code === 'Escape') {
    if (appState === 'playing' || appState === 'finished') returnToMenu();
    else setDrawerOpen(!menuDrawer.classList.contains('open'));
    return;
  }
  if (code === 'KeyV') {
    renderer.cycleCamera();
    syncSettingsUI();
    return;
  }
  if (code === 'KeyB') {
    renderer.cycleTheme();
    syncSettingsUI();
    return;
  }
  if (code === 'KeyK') {
    cycleDifficulty(true);
    return;
  }
  if (code === 'KeyT') {
    userPickedTrack = true;
    audio.cycleTrack();
    audio.enableAutoIfUnset();
    syncSettingsUI();
    return;
  }
  if (code === 'KeyM') {
    audio.toggle();
    syncSettingsUI();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') keyLeft = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') keyRight = false;
});

window.addEventListener('blur', () => {
  keyLeft = false;
  keyRight = false;
  touchLeftDown = false;
  touchRightDown = false;
});

// Multi-touch split zones for mobile / trackpad play (both thumbs = Dual Brake!)
const bindTouchZone = (el: HTMLElement, side: 'left' | 'right') => {
  const activeIds = new Set<number>();
  const sync = () => {
    if (side === 'left') touchLeftDown = activeIds.size > 0;
    else touchRightDown = activeIds.size > 0;
  };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    activeIds.add(e.pointerId);
    sync();
  });
  const end = (e: PointerEvent) => {
    activeIds.delete(e.pointerId);
    sync();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
};
bindTouchZone(touchLeft, 'left');
bindTouchZone(touchRight, 'right');

// Load shared Ghost Challenge from URL hash if present
const urlGhost = readGhostFromHash();
if (urlGhost) {
  activeGhostData = urlGhost;
  seed = urlGhost.seed;
  gameMode = urlGhost.mode;
  difficulty = urlGhost.difficulty;
  resetSimState(sim, seed, gameMode, difficulty);
  ghostBadge.textContent = `👻 ВЫЗОВ ПРИЗРАКА (${DIFFICULTY_SPECS[difficulty].label}) · ${urlGhost.score.toLocaleString('ru-RU')} PTS · ${(urlGhost.sealedPctTenths / 10).toFixed(1)}% ПОЛЯ`;
  ghostBadge.hidden = false;
}

syncSettingsUI();

// ---------- Fixed-Timestep 120 Hz Game Loop ----------

let lastTs = performance.now();
let acc = 0;

function updateHud(): void {
  if (sim.mode === 'endless') {
    hudTimeTag.textContent = 'ЭТАП';
    hudTime.textContent = String(sim.stage);
    hudTimeUnit.textContent = `(${sim.sealedPct.toFixed(0)}/62%)`;
    hudTimerTile.classList.remove('urgent');
  } else {
    hudTimeTag.textContent = 'ЦИКЛ';
    hudTime.textContent = sim.timeRemaining.toFixed(sim.timeRemaining < 10 ? 1 : 0);
    hudTimeUnit.textContent = 's';
    hudTimerTile.classList.toggle('urgent', sim.timeRemaining <= 15);
  }

  hudArea.textContent = sim.sealedPct.toFixed(1);
  hudCores.textContent = String(sim.coresAnnihilated);
  hudScore.textContent = sim.score.toLocaleString('ru-RU');

  indLeft.classList.toggle('active', sim.anchorMode === 'left' || sim.anchorMode === 'both');
  indRight.classList.toggle('active', sim.anchorMode === 'right' || sim.anchorMode === 'both');

  indCenter.classList.remove('overdrive', 'brake');
  if (sim.anchorMode === 'both') {
    indCenter.textContent = 'ТОРМОЗ';
    indCenter.classList.add('brake');
  } else if (sim.overdriveTimer > 0) {
    indCenter.textContent = '⚡ OVERDRIVE';
    indCenter.classList.add('overdrive');
  } else if (sim.anchorMode === 'none') {
    indCenter.textContent = 'ПРАЩА';
  } else {
    indCenter.textContent = sim.charge >= 0.62 ? '⚡ ЗАРЯД!' : 'ДУГА';
    if (sim.charge >= 0.62) indCenter.classList.add('overdrive');
  }

  chargeFill.style.width = `${Math.round(Math.max(sim.charge, sim.overdriveTimer > 0 ? 1 : 0) * 100)}%`;
}

function handleHudEvents(): void {
  for (let i = 0; i < sim.events.length; i++) {
    const ev = sim.events[i];
    if (ev.type === 'loop_seal') {
      const kills = ev.coresKilled ?? 0;
      const pct = (ev.areaPct ?? 0).toFixed(1);
      if (kills >= 2) {
        showBanner(`✦ МУЛЬТИ-СХЛОП ×${kills}!`, `+${pct}% поля · OVERDRIVE`, 'gold', 1.6);
      } else if (kills === 1) {
        showBanner(`✦ ЯДРО УНИЧТОЖЕНО!`, `+${pct}% поля`, 'cyan', 1.25);
      } else if ((ev.areaPct ?? 0) >= 6.0) {
        showBanner(`◆ БОЛЬШОЙ ОСТРОВ +${pct}%`, 'Защитный барьер возведён', 'gold', 1.3);
      }
    } else if (ev.type === 'self_cut') {
      showBanner('✂ СРЕЗ ХВОСТА', 'Нить безопасно сброшена', 'cyan', 0.85);
    } else if (ev.type === 'wave_clear') {
      showBanner(`★ ВОЛНА ${sim.wave - 1} ЗАЧИЩЕНА!`, 'Новые ядра входят на арену', 'gold', 1.65);
    } else if (ev.type === 'stage_clear') {
      showBanner(`★ ЭТАП ${sim.stage}!`, 'Арена расширена · темп повышен', 'gold', 1.8);
    } else if (ev.type === 'trail_snap') {
      showBanner('✕ НИТЬ ПОРВАНА!', 'Жадность перевесила — ещё разок?', 'danger', 1.2);
    }
  }
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastTs) / 1000);
  lastTs = now;

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) eventBanner.hidden = true;
  }
  if (finishCooldown > 0) {
    finishCooldown = Math.max(0, finishCooldown - dt);
  }

  if (appState === 'playing') {
    const inp = getCurrentInput();
    if (inp !== 0 && !hasMovedThisRun) {
      hasMovedThisRun = true;
      firstHint.hidden = true;
    }

    acc += dt;
    let steps = 0;
    while (acc >= FIXED_DT && steps < 8) {
      if (sim.phase === 'playing') {
        recorder.record(inp);
      }
      stepSim(sim, inp, FIXED_DT);
      audio.update(sim, true);
      handleHudEvents();
      acc -= FIXED_DT;
      steps++;
      if (sim.phase === 'finished') {
        openDebrief();
        break;
      }
    }
    updateHud();
  } else {
    audio.update(sim, false);
  }

  const ghostPose =
    bakedGhost && appState === 'playing' ? sampleBakedGhost(bakedGhost, sim.time) : null;
  renderer.render(sim, dt, appState === 'title', ghostPose);
}

requestAnimationFrame(frame);
