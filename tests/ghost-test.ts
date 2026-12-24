/**
 * Headless Node deterministic Ghost encode/decode & replay parity test.
 * Run: npm run test:ghost
 */

import { FIXED_DT, createSimState, stepSim, type InputMask } from '../src/sim.ts';
import {
  GhostRecorder,
  bakeGhostTrack,
  decodeGhost,
  encodeGhost,
  sampleBakedGhost,
} from '../src/ghost.ts';

const seed = 1;
const mode = 'classic' as const;
for (const difficulty of ['chill', 'normal', 'hard'] as const) {
  const st = createSimState(seed, mode, difficulty);
  const rec = new GhostRecorder();

  // Record 20 seconds of rhythmic 90-deg pivot + slingshot loop play
  const ticks = 20 * 120;
  for (let i = 0; i < ticks; i++) {
    if (st.phase !== 'playing') break;
    const leg = st.time % 0.76;
    const inp: InputMask = leg < 0.34 ? 1 : 0;
    rec.record(inp);
    stepSim(st, inp, FIXED_DT);
  }

  const data = rec.finish(seed, mode, difficulty, st.score, st.sealedPct, st.coresAnnihilated);
  const encoded = encodeGhost(data);
  const decoded = decodeGhost(encoded);

  if (!decoded) {
    throw new Error(`Failed to decode ghost payload (${difficulty})`);
  }
  if (decoded.difficulty !== difficulty) {
    throw new Error(`Difficulty roundtrip mismatch: expected ${difficulty}, got ${decoded.difficulty}`);
  }
  if (encoded.length > 500) {
    throw new Error(`Ghost URL payload unexpectedly large: ${encoded.length} chars`);
  }

  // Replay decoded segments and verify BIT-EXACT parity
  const replay = createSimState(decoded.seed, decoded.mode, decoded.difficulty);
  for (const seg of decoded.segments) {
    for (let k = 0; k < seg.ticks; k++) {
      if (replay.phase !== 'playing') break;
      stepSim(replay, seg.input, FIXED_DT);
    }
  }

  if (
    replay.cx !== st.cx ||
    replay.cz !== st.cz ||
    replay.angle !== st.angle ||
    replay.score !== st.score ||
    replay.sealedPct !== st.sealedPct ||
    replay.loopsSealed !== st.loopsSealed
  ) {
    throw new Error(
      `Replay parity mismatch (${difficulty}): orig=(${st.cx},${st.cz},score=${st.score}) vs replay=(${replay.cx},${replay.cz},score=${replay.score})`,
    );
  }

  const baked = bakeGhostTrack(decoded);
  const midPose = sampleBakedGhost(baked, Math.min(3.0, st.time * 0.5));
  if (!midPose.active || !Number.isFinite(midPose.cx) || !Number.isFinite(midPose.angle)) {
    throw new Error(`Baked ghost pose sampling invalid (${difficulty})`);
  }

  console.log(
    `GHOST TEST PASSED [${difficulty}] | ticks=${rec.ticks} | encoded=${encoded.length} chars | ` +
      `score=${replay.score} | sealed=${replay.sealedPct.toFixed(2)}%`,
  );
}
