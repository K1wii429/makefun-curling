// HAMMER & HOARFROST — browser entry point and live orchestration.
// Owns the canvas loop, input-to-delivery flow, fixed-step live physics, AI
// turns, sweeping, FGZ/hog adjudication, scoring/measure sequence, Shot Lab,
// overlays, audio and the deterministic ?shot= presentation modes.
import {
  VIEW, LAYOUT, SHEET, RULES, PHYSICS, WEIGHT, PALETTE, TEAMS, DIFFICULTY, UI_TEXT,
  clamp, approach, otherTeam,
} from './config.js';
import { RNG } from './rng.js';
import {
  snapshotWorld, makeStone, makeDeliveredStone, stepPhysicsWorld,
  projectRestPosition, splitTimeForMeter, formatSplitTime,
} from './physics.js';
import {
  scoreEnd, buildMeasureInfo, applyFGZRestore, hogLineViolation,
} from './rules.js';
import {
  createMatch, currentThrower, noteDelivery, recordShotGrade, applyEndResult,
  advanceEnd, concedeMatch, tickClock, matchTeamHuman, endDisplay,
} from './match.js';
import {
  CHALLENGES, createLabState, resetLabAttempt, addRestMarker, evaluateChallenge,
  labProgressSafe, recordChallengeStars, setupStones, nextChallengeIndex, prevChallengeIndex,
} from './challenges.js';
import { searchAIShot, applyExecutionError, describeAISearch } from './ai-shot-search.js';
import {
  createDeliveryState, prepareDelivery, selectCall, setCurl, flipCurl, setTarget,
  beginCharge, updateCharge, cancelCharge, releaseShot, releaseAIShot,
  resetDeliveryToIdle, computePreview,
} from './delivery.js';
import { gradeShot } from './calls.js';
import { SweepSystem, evaluateSkipCallout } from './sweeping.js';
import { Camera } from './camera.js';
import { SheetRenderer } from './render-sheet.js';
import {
  StoneTrails, drawStones, drawPredictedPath, drawBroomTarget, drawGhostRest,
  drawCurlArrowIcon, drawThrower, drawMeasureOverlay, drawShotFeedback,
} from './render-stones.js';
import { drawHouseInset } from './house-inset.js';
import { drawScoreboard } from './scoreboard.js';
import { drawBottomDock } from './hud.js';
import {
  drawTitleOverlay, drawHelpOverlay, drawPauseOverlay, drawConcedeModal,
  drawResultOverlay, drawLabTopBar, drawLabPanel,
} from './overlays.js';
import { Input } from './input.js';
import { ArenaAudio } from './audio.js';
import { isShotModeName, buildShotScene } from './shots.js';

const SETTINGS_KEY = 'hammer-hoarfrost-settings-v1';
const TAU = Math.PI * 2;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
if (!ctx) throw new Error('Canvas 2D is required to run HAMMER & HOARFROST');

const renderer = new SheetRenderer();
const audio = new ArenaAudio();
const stoneTrails = new StoneTrails();

function loadSettings() {
  const base = { muted: false, colorblind: false, followZoom: true };
  try {
    if (typeof localStorage === 'undefined') return base;
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      muted: Boolean(parsed.muted),
      colorblind: Boolean(parsed.colorblind),
      followZoom: parsed.followZoom !== false,
    };
  } catch (_) {
    return base;
  }
}

function saveSettings() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
  } catch (_) { /* storage can be unavailable in private browser contexts */ }
}

function queryParams() {
  try { return new URLSearchParams(window.location.search || ''); } catch (_) { return new URLSearchParams(); }
}

const params = queryParams();
const initialSeed = (() => {
  const parsed = Number(params.get('seed'));
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 20261231;
})();
const requestedShot = params.get('shot');

const ui = {
  regions: [],
  clickMin: 0,
  begin() { this.regions = []; this.clickMin = 0; },
  add(x, y, w, h, action, data = {}) { this.regions.push({ x, y, w, h, action, data }); },
  hit(x, y) {
    for (let i = this.regions.length - 1; i >= 0; i--) {
      if (i < this.clickMin) break;
      const r = this.regions[i];
      if (r.data && r.data.disabled) continue;
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
    }
    return null;
  },
};

const state = {
  screen: 'title',
  shotMode: null,
  shotSeed: initialSeed,
  overlay: null,
  helpReturn: null,
  phase: 'idle',
  time: 0,
  match: null,
  delivery: createDeliveryState(),
  stones: [],
  sweep: new SweepSystem(initialSeed),
  camera: new Camera(),
  pointer: { x: 640, y: 420, down: false, inside: true },
  settings: loadSettings(),
  title: { mode: 'ai', difficulty: 'club', ends: 6 },
  cameraHouse: false,
  lab: null,
  labProgress: labProgressSafe(),
  banner: null,
  feedback: null,
  measureInfo: null,
  measureResult: null,
  activeDeliveryId: null,
  preSnapshot: null,
  shotDeliveredBefore: 0,
  eventsThisShot: [],
  nextDeliveryTimer: 0,
  labNextTimer: 0,
  measureElapsed: 0,
  measureDuration: 4.2,
  slideTime: 0,
  physicsAcc: 0,
  previewAcc: 0,
  skipCalloutTimer: 0,
  sweepMotion: 0,
  chargeSource: null,
  seed: initialSeed,
  rng: new RNG(initialSeed + 97),
  trailPresets: [],
  shotNotes: [],
};

audio.setMuted(state.settings.muted);

function ensureAudio() {
  audio.init();
  audio.resume();
  audio.setMuted(state.settings.muted);
}

function stopAudioLoops() {
  audio.stopRumble();
  audio.stopSweep();
}

function setBanner(text, sub = null, color = PALETTE.goldBright, duration = 2.4) {
  state.banner = { text, sub, color, duration, maxDuration: duration };
}

function updateBanner(dt) {
  if (state.banner && Number.isFinite(state.banner.duration)) {
    state.banner.duration -= dt;
    if (state.banner.duration <= 0) state.banner = null;
  }
  if (state.feedback) {
    state.feedback.time -= dt;
    if (state.feedback.time <= 0) state.feedback = null;
  }
}

function clampAim(point) {
  return {
    x: clamp(point.x, 640, 1160),
    y: clamp(point.y, 186, 682),
  };
}

function activeDeliveryStone() {
  if (!state.activeDeliveryId) return null;
  return state.stones.find((s) => s.id === state.activeDeliveryId) || null;
}

function controlIsHuman(team) {
  if (state.screen === 'lab') return true;
  return state.match ? matchTeamHuman(state.match, team) : true;
}

function currentShotNumber() {
  if (state.screen === 'match' && state.match) return state.match.delivered;
  if (state.screen === 'lab' && state.lab) return state.lab.throwsUsed;
  return 0;
}

function restingCameraName() {
  if (state.cameraHouse) return 'house';
  return state.screen === 'lab' ? 'lab' : 'full';
}

// ------------------------------------------------------------ scene setup

function titlePreviewStones() {
  const defs = [
    ['t-y1', 'yellow', 1018, 453, 1.2], ['t-r1', 'red', 999, 424, 2.7],
    ['t-y2', 'yellow', 1058, 410, 3.9], ['t-r2', 'red', 962, 472, 0.7],
    ['t-yg', 'yellow', 838, 422, 4.6], ['t-rg', 'red', 884, 348, 2.1],
  ];
  return defs.map(([id, team, x, y, rotation]) => makeStone({
    id, team, x, y, spin: 0.35, curlSign: 1, rotation, inplay: true,
    delivered: false, initialSpeed: 0,
  }));
}

function setupTitleScene() {
  state.screen = 'title';
  state.shotMode = null;
  state.overlay = null;
  state.helpReturn = null;
  state.phase = 'idle';
  state.match = null;
  state.lab = null;
  state.measureInfo = null;
  state.measureResult = null;
  state.feedback = null;
  state.banner = null;
  state.activeDeliveryId = null;
  state.stones = titlePreviewStones();
  state.delivery = createDeliveryState();
  state.cameraHouse = false;
  state.camera.houseToggle = false;
  state.camera.goTo('full', { immediate: true });
  state.sweep.resetEnd();
  stoneTrails.reset();
  stopAudioLoops();
}

function startMatch(options = {}) {
  const ends = RULES.allowedEnds.includes(Number(options.ends)) ? Number(options.ends) : state.title.ends;
  const difficulty = ['club', 'provincial', 'worlds'].includes(options.difficulty) ? options.difficulty : state.title.difficulty;
  const hotseat = options.hotseat !== undefined ? Boolean(options.hotseat) : state.title.mode === 'hotseat';
  state.title.ends = ends;
  state.title.difficulty = difficulty;
  state.title.mode = hotseat ? 'hotseat' : 'ai';
  state.match = createMatch({
    id: `match-${Date.now()}-${Math.floor(Math.random() * 99999)}`,
    ends, difficulty, hotseat, hammer: 'red',
  });
  state.screen = 'match';
  state.shotMode = null;
  state.overlay = null;
  state.helpReturn = null;
  state.lab = null;
  state.stones = [];
  state.measureInfo = null;
  state.measureResult = null;
  state.feedback = null;
  state.banner = null;
  state.activeDeliveryId = null;
  state.preSnapshot = null;
  state.nextDeliveryTimer = 0;
  state.labNextTimer = 0;
  state.measureElapsed = 0;
  state.cameraHouse = false;
  state.camera.houseToggle = false;
  state.camera.goTo('full', { immediate: true });
  state.seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
  state.rng = new RNG(state.seed || 20261231);
  state.sweep.seed = state.seed;
  state.sweep.rng = new RNG(state.seed || 1);
  state.sweep.resetEnd();
  stoneTrails.reset();
  resetDeliveryToIdle(state.delivery);
  beginNextDelivery();
}

function startLab(index = 0) {
  const count = CHALLENGES.length;
  const idx = ((Number(index) || 0) % count + count) % count;
  state.labProgress = { ...labProgressSafe(), ...(state.labProgress || {}) };
  state.lab = createLabState(idx, state.labProgress);
  state.lab.placeTeam = 'red';
  state.match = null;
  state.screen = 'lab';
  state.shotMode = null;
  state.overlay = null;
  state.helpReturn = null;
  state.phase = 'aiming';
  state.stones = state.lab.stones;
  state.measureInfo = null;
  state.measureResult = null;
  state.feedback = null;
  state.banner = null;
  state.activeDeliveryId = null;
  state.preSnapshot = null;
  state.labNextTimer = 0;
  state.cameraHouse = false;
  state.camera.houseToggle = false;
  state.camera.goTo('lab', { immediate: true });
  state.sweep.resetEnd();
  stoneTrails.reset();
  resetDeliveryToIdle(state.delivery);
  prepareLabDelivery();
}

function resetLabLane() {
  if (!state.lab) return;
  const lab = state.lab;
  resetLabAttempt(lab, { clearMarkers: false });
  lab.placeTeam = lab.placeTeam || 'red';
  lab.message = '';
  state.stones = lab.stones;
  state.activeDeliveryId = null;
  state.feedback = null;
  state.banner = null;
  state.labNextTimer = 0;
  state.phase = 'aiming';
  state.cameraHouse = false;
  state.camera.houseToggle = false;
  state.camera.goTo('lab', { immediate: false });
  state.sweep.resetEnd();
  stoneTrails.reset();
  resetDeliveryToIdle(state.delivery);
  prepareLabDelivery();
}

function prepareLabDelivery() {
  const lab = state.lab;
  if (!lab) return;
  const challenge = CHALLENGES[lab.challengeIndex];
  if (lab.complete || lab.throwsUsed >= challenge.maxThrows) {
    resetDeliveryToIdle(state.delivery);
    state.phase = 'idle';
    state.delivery.phase = 'idle';
    return;
  }
  let callId = challenge.startCall;
  let target = challenge.startTarget;
  if (challenge.id === 'guard-then-draw' && lab.throwsUsed >= 1) {
    callId = 'draw';
    target = { x: SHEET.houseCx, y: SHEET.houseCy + 42 };
  }
  prepareDelivery(state.delivery, {
    team: 'red', isAI: false, stones: state.stones, challenge,
    preferredCallId: callId, preferredTarget: target,
    seed: state.seed + lab.throwsUsed * 17,
    shotNumber: lab.throwsUsed,
  });
  state.delivery.curlSign = 1;
  computePreview(state.delivery, state.stones, state.seed + lab.throwsUsed * 17, lab.throwsUsed);
  state.activeDeliveryId = null;
  state.phase = 'aiming';
  state.delivery.phase = 'aiming';
  if (state.cameraHouse) state.camera.goTo('house');
  else state.camera.goTo('lab');
  if (lab.throwsUsed === 0 && !state.banner) {
    setBanner(challenge.title, `${challenge.subtitle.toUpperCase()} · PAR ${challenge.par}`, PALETTE.goldBright, 2.2);
  }
}

// ------------------------------------------------------------ match turns

function beginNextDelivery() {
  if (!state.match || state.match.finished) return;
  if (state.match.delivered >= RULES.stonesPerEnd) {
    beginEndScoring();
    return;
  }
  const match = state.match;
  const team = currentThrower(match);
  if (!team) return;
  const shotNumber = match.delivered;
  const isAI = !match.hotseat && team === 'yellow';
  resetDeliveryToIdle(state.delivery);
  state.activeDeliveryId = null;
  state.preSnapshot = null;
  state.nextDeliveryTimer = 0;
  state.phase = 'aiming';
  state.delivery.phase = 'aiming';
  state.sweepMotion = 0;
  state.camera.goTo(restingCameraName());

  if (shotNumber === 0) {
    const ed = endDisplay(match);
    setBanner(ed.extra ? `EXTRA END ${ed.extraNumber}` : `END ${match.end} OF ${match.regulationEnds}`,
      `HAMMER ${TEAMS[match.hammer].name} · ${TEAMS[otherTeam(match.hammer)].name} THROWS FIRST`,
      PALETTE.goldBright, 2.4);
  }

  if (isAI) {
    const before = snapshotWorld(state.stones);
    const rawPlan = searchAIShot({
      stones: before, team, match, difficulty: match.difficulty,
      rng: state.rng, deliveredBefore: shotNumber,
    });
    const plan = applyExecutionError(rawPlan, match.difficulty, state.rng);
    prepareDelivery(state.delivery, {
      team, isAI: true, stones: state.stones, match,
      preferredCallId: plan.call.id, preferredTarget: plan.target,
      seed: state.seed + shotNumber * 13,
      shotNumber,
    });
    state.delivery.curlSign = plan.curlSign >= 0 ? 1 : -1;
    state.delivery.aiPlan = plan;
    state.delivery.plan = plan;
    const visualCall = plan.visualCall || plan.call;
    state.delivery.call = {
      ...visualCall,
      target: { ...plan.target },
      weightMeter: plan.weight,
      weightZone: plan.call ? plan.call.weightZone : state.delivery.call.weightZone,
      weightZoneLabel: plan.call ? plan.call.weightZoneLabel : state.delivery.call.weightZoneLabel,
    };
    state.delivery.selectedCallId = state.delivery.call.id;
    state.delivery.aiPhase = 'thinking';
    state.delivery.aiTimer = DIFFICULTY[match.difficulty].thinkTime;
    computePreview(state.delivery, state.stones, state.seed + shotNumber * 13, shotNumber);
    if (!state.banner || shotNumber > 0) {
      setBanner('YELLOW SKIP IS READING THE HOUSE', describeAISearch(plan).toUpperCase(), '#ffe07d', 1.5);
    }
  } else {
    prepareDelivery(state.delivery, {
      team, isAI: false, stones: state.stones, match,
      seed: state.seed + shotNumber * 13,
      shotNumber,
    });
    state.delivery.curlSign = 1;
    computePreview(state.delivery, state.stones, state.seed + shotNumber * 13, shotNumber);
  }
}

function launchHumanShot() {
  if (state.phase !== 'charging' || state.delivery.isAI) return;
  const shot = releaseShot(state.delivery, {
    shotNumber: currentShotNumber(),
    plannedSweep: 0,
  });
  if (!shot) return;
  launchShot(shot);
}

function launchAIShot() {
  const plan = state.delivery.aiPlan;
  if (!plan) return;
  const shot = releaseAIShot(state.delivery, plan);
  launchShot(shot);
}

function launchShot(shot) {
  const team = shot.team;
  state.preSnapshot = snapshotWorld(state.stones);
  state.eventsThisShot = [];
  state.shotDeliveredBefore = state.screen === 'match' && state.match
    ? state.match.delivered
    : state.lab ? state.lab.throwsUsed : 0;

  if (state.screen === 'match' && state.match) {
    const before = state.match.delivered;
    const index = noteDelivery(state.match, team);
    const seq = index >= 0 ? index + 1 : before + 1;
    state.activeDeliveryId = `m-${state.match.end}-${String(seq).padStart(2, '0')}-${team}`;
  } else if (state.screen === 'lab' && state.lab) {
    state.lab.throwsUsed += 1;
    state.lab.attempts += 1;
    state.lab.stones = state.stones;
    state.activeDeliveryId = `lab-${state.lab.challengeId}-${state.lab.attempts}-${team}`;
  } else {
    state.activeDeliveryId = `shot-${Date.now()}`;
  }

  const delivered = makeDeliveredStone(shot, state.activeDeliveryId);
  state.stones.push(delivered);
  if (state.lab) state.lab.stones = state.stones;

  state.phase = 'sliding';
  state.delivery.phase = 'sliding';
  state.slideTime = 0;
  state.physicsAcc = 0;
  state.skipCalloutTimer = 0.12;
  state.sweepMotion = 0;
  state.sweep.activeStoneId = delivered.id;
  state.sweep.team = team;
  state.sweep.sweeping = shot.isAI && shot.sweep > 0.03;
  state.sweep.intensity = shot.isAI ? clamp(shot.sweep, 0, 1) : 0;
  state.banner = null;
  if (state.settings.followZoom && state.screen === 'match' && !state.cameraHouse) {
    state.camera.goTo('follow');
  }
  audio.whoosh();
}

// ------------------------------------------------------------ physics + sweeping

function spawnCollisionSpray(ev) {
  const base = Math.acos(clamp((ev.vx || -1) / (Math.hypot(ev.vx || 1, ev.vy || 0) || 1), -1, 1));
  const count = clamp(Math.round(4 + ev.impact * 0.045), 4, 18);
  for (let i = 0; i < count; i++) {
    const a = base + (Math.random() - 0.5) * 2.4;
    const speed = 18 + Math.random() * (30 + Math.min(120, ev.impact * 0.42));
    state.sweep.particles.push({
      x: ev.x + (Math.random() - 0.5) * 16,
      y: ev.y + (Math.random() - 0.5) * 16,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 1, maxLife: 1, decay: 1.5 + Math.random() * 1.2,
      size: 1.4 + Math.random() * 2.6, alpha: 0.95,
    });
  }
  if (state.sweep.particles.length > 240) {
    state.sweep.particles.splice(0, state.sweep.particles.length - 240);
  }
}

function handlePhysicsEvents(events) {
  for (const ev of events) {
    state.eventsThisShot.push(ev);
    if (ev.type === 'collision') {
      const pan = clamp((ev.x - VIEW.width * 0.5) / 520, -1, 1);
      audio.clack(ev.impact, pan);
      if (ev.impact > 64) state.camera.pulseShake(clamp(ev.impact / 88, 0.75, 4.6));
      spawnCollisionSpray(ev);
    }
  }
}

function updateSliding(dt) {
  const shot = state.delivery.shot;
  if (!shot) return;
  const delivered = activeDeliveryStone();
  const team = shot.team;
  let desiredSweep = 0;

  if (shot.isAI) {
    if (delivered && delivered.inplay && shot.sweep > 0.02) {
      desiredSweep = clamp(shot.sweep * (0.95 + 0.05 * Math.sin(state.time * 6.2)), 0, 1);
    }
    input.consumeMove();
  } else if (delivered && delivered.inplay && controlIsHuman(team)) {
    const pointerInStage = input.pointer.down
      && input.pointer.y >= LAYOUT.stage.top
      && input.pointer.y <= LAYOUT.stage.bottom;
    const held = pointerInStage || input.isDown('Space');
    const move = input.consumeMove();
    if (held) {
      state.sweepMotion = clamp(
        state.sweepMotion * Math.exp(-2.6 * dt) + Math.min(0.78, move.dist * 0.022),
        0, 1,
      );
      desiredSweep = clamp(0.38 + state.sweepMotion * 0.62, 0.38, 1);
    } else {
      state.sweepMotion *= Math.exp(-5.2 * dt);
      desiredSweep = 0;
    }
  } else {
    input.consumeMove();
  }

  state.sweep.intensity = approach(state.sweep.intensity, desiredSweep, desiredSweep > 0.05 ? 10 : 7, dt);
  const sweepPower = state.sweep.intensity;

  state.physicsAcc = Math.min(state.physicsAcc + dt, PHYSICS.dt * 12);
  const events = [];
  let guard = 0;
  while (state.physicsAcc >= PHYSICS.dt && guard++ < 12) {
    state.physicsAcc -= PHYSICS.dt;
    stepPhysicsWorld(
      { stones: state.stones },
      PHYSICS.dt,
      {
        sweepStoneId: delivered && delivered.inplay ? delivered.id : null,
        sweep: sweepPower,
        events,
      },
    );
  }
  if (events.length) handlePhysicsEvents(events);
  state.slideTime += dt;

  const live = activeDeliveryStone();
  stoneTrails.update(state.stones, dt);
  state.sweep.update(dt, {
    sweeping: sweepPower > 0.04 && Boolean(live && live.inplay),
    intensity: sweepPower,
    activeStoneId: state.activeDeliveryId,
    team,
    stone: live && live.inplay ? live : null,
  });

  if (live && live.inplay) {
    const speed = Math.hypot(live.vx, live.vy);
    audio.setRumble(clamp(speed / 340, 0, 1), sweepPower > 0.1);
  } else {
    audio.stopRumble();
  }
  audio.setSweep(sweepPower);

  state.skipCalloutTimer -= dt;
  if (state.skipCalloutTimer <= 0 && live && live.inplay && !live.touched && shot.call) {
    const target = shot.call.target || { x: SHEET.houseCx, y: SHEET.houseCy };
    const call = evaluateSkipCallout({ stone: live, targetX: target.x, targetY: target.y });
    if (call) {
      const changed = !state.sweep.callout || state.sweep.callout.text !== call.text;
      state.sweep.keepCallout(call.text, call.kind, team);
      if (changed) audio.callout(call.kind);
    }
    state.skipCalloutTimer = 0.27;
  }

  const moving = state.stones.some((s) => s.inplay && Math.hypot(s.vx, s.vy) > PHYSICS.stopSpeed);
  if (!moving || state.slideTime >= PHYSICS.maxSimSeconds) {
    finishSliding();
  }
}

function finishSliding() {
  if (state.phase !== 'sliding') return;
  for (const s of state.stones) {
    if (!s.inplay) continue;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed <= PHYSICS.stopSpeed * 1.25) {
      s.vx = 0; s.vy = 0; s.stopped = true;
    }
  }
  state.phase = 'settling';
  state.sweepMotion = 0;
  state.sweep.sweeping = false;
  state.sweep.activeStoneId = null;
  state.sweep.intensity = 0;
  stopAudioLoops();
  if (state.settings.followZoom && state.screen === 'match' && !state.cameraHouse) {
    state.camera.goTo('full');
  } else if (state.screen === 'lab' && !state.cameraHouse) {
    state.camera.goTo('lab');
  }
  resolveShot();
}

// ------------------------------------------------------------ shot resolution

function resolveShot() {
  const shot = state.delivery.shot;
  if (!shot) return;
  const deliveredBefore = state.shotDeliveredBefore;
  const delivered = activeDeliveryStone();
  const preSnapshot = state.preSnapshot || [];
  const hogRemoved = Boolean(
    delivered && (delivered.removedReason === 'hog' || hogLineViolation(delivered, deliveredBefore)),
  );
  let fgzRestored = false;

  if (state.screen === 'match' && state.match) {
    const outcome = applyFGZRestore({
      preSnapshot,
      finalStones: state.stones,
      shooterTeam: shot.team,
      deliveredBefore,
    });
    if (outcome.restored) {
      fgzRestored = true;
      state.stones = outcome.stones;
    }
  }

  const call = state.delivery.call || shot.call;
  const grade = gradeShot({
    call,
    preSnapshot,
    postStones: state.stones,
    deliveredId: state.activeDeliveryId,
    deliveredBefore,
    fgzRestored,
    hogRemoved,
    events: state.eventsThisShot,
  });

  if (state.screen === 'match' && state.match) {
    const match = state.match;
    recordShotGrade(match, shot.team, grade);
    state.feedback = { grade, time: 2.35, maxTime: 2.35 };

    if (fgzRestored) {
      setBanner(UI_TEXT.fgzRestore, 'FREE GUARD ZONE · PRE-SHOT POSITIONS RESTORED', '#ffd35d', 3.1);
      audio.callout('whoa');
    } else if (hogRemoved) {
      setBanner(UI_TEXT.hogViolation, 'DELIVERED STONE DID NOT CROSS THE FAR HOG', '#ff9185', 2.7);
      audio.callout('whoa');
    } else if (grade.grade === 'made') {
      state.sweep.setCallout('Beautiful!', 'great', 1.5, shot.team);
      audio.callout('great');
    } else if (grade.grade === 'missed') {
      audio.callout('miss');
    }

    if (match.delivered >= RULES.stonesPerEnd) {
      state.nextDeliveryTimer = 0;
      beginEndScoring();
      return;
    }
    state.nextDeliveryTimer = 1.18;
    return;
  }

  if (state.screen === 'lab' && state.lab) {
    const lab = state.lab;
    const challenge = CHALLENGES[lab.challengeIndex];
    if (delivered) addRestMarker(lab, delivered, lab.throwsUsed);
    lab.deliveredId = state.activeDeliveryId;
    const ev = evaluateChallenge(challenge, state.stones, lab.throwsUsed, state.activeDeliveryId);
    lab.lastResult = ev;

    if (ev.done) {
      lab.complete = true;
      lab.stars = ev.stars;
      lab.displayStars = ev.stars;
      lab.bestStars = Math.max(lab.bestStars || 0, ev.stars);
      lab.message = ev.message;
      state.labProgress = recordChallengeStars(challenge.id, ev.stars);
      setBanner('CHALLENGE COMPLETE', `${challenge.title.toUpperCase()} · ${ev.stars} / 3 STARS`, PALETTE.goldBright, 3.0);
      state.sweep.setCallout('Beautiful!', 'great', 2.2, 'red');
      audio.cheer(ev.stars, 'red');
      audio.callout('great');
      state.feedback = { grade: { ...grade, label: 'Made it', grade: 'made', reason: ev.message }, time: 2.2, maxTime: 2.2 };
      state.nextDeliveryTimer = 0;
      state.labNextTimer = 0;
      return;
    }

    lab.message = hogRemoved
      ? 'Hog line violation — the stone was removed. Throw again.'
      : ev.message;
    state.feedback = {
      grade: { ...grade, label: 'Try again', grade: 'half', reason: ev.message },
      time: 1.7, maxTime: 1.7,
    };
    if (lab.throwsUsed < challenge.maxThrows) {
      state.labNextTimer = 1.25;
    } else {
      lab.message = `Out of throws — ${ev.message} Reset the lane to try again.`;
      state.labNextTimer = 0;
      state.phase = 'idle';
    }
  }
}

function beginEndScoring() {
  if (!state.match) return;
  const result = scoreEnd(state.stones);
  const info = buildMeasureInfo(state.stones, result);
  state.measureResult = result;
  state.measureInfo = info;
  const scoring = applyEndResult(state.match, result);
  state.phase = 'measure';
  state.measureElapsed = 0;
  state.measureDuration = 4.25;
  state.activeDeliveryId = null;
  state.delivery.phase = 'idle';
  state.sweep.intensity = 0;
  state.sweep.activeStoneId = null;
  state.feedback = null;
  state.nextDeliveryTimer = 0;
  state.cameraHouse = false;
  state.camera.houseToggle = false;
  const useMeasure = Boolean(result.team && (info.close || info.closeZoom));
  state.camera.goTo(useMeasure ? 'measure' : 'house');

  if (result.blank) {
    setBanner(UI_TEXT.blank, `END ${scoring.end} · NO COUNTING STONES`, '#a9d8ee', 4.4);
  } else {
    const team = TEAMS[result.team];
    setBanner(
      `${team.name} scores ${result.points}`,
      `END ${scoring.end} / ${state.match.regulationEnds} · NEXT HAMMER ${TEAMS[scoring.nextHammer].name}`,
      team.light, 4.4,
    );
    audio.cheer(result.points, result.team);
    state.sweep.setCallout(result.points >= 3 ? 'What an end!' : 'Beautiful!', 'great', 3.0, result.team);
  }
}

function finishMeasure() {
  if (!state.match || state.phase !== 'measure') return;
  const match = state.match;
  state.measureInfo = null;
  state.measureResult = null;
  state.feedback = null;

  if (match.finished) {
    state.phase = 'idle';
    state.overlay = 'result';
    state.camera.goTo('house');
    stopAudioLoops();
    audio.fanfare(match.winner);
    return;
  }

  advanceEnd(match);
  state.sweep.resetEnd();
  stoneTrails.reset();
  state.banner = null;
  state.cameraHouse = false;
  state.camera.houseToggle = false;
  state.camera.goTo('full');
  beginNextDelivery();
}

// ------------------------------------------------------------ live updates

function updateAimFromPointer(pointer = input.pointer) {
  if (state.overlay || state.shotMode || state.phase !== 'aiming' || state.delivery.isAI) return;
  if (!pointer.inside || pointer.y < LAYOUT.stage.top + 2 || pointer.y > LAYOUT.stage.bottom - 2) return;
  const world = state.camera.screenToWorld(pointer.x, pointer.y);
  const next = clampAim(world);
  const d = Math.hypot(next.x - state.delivery.target.x, next.y - state.delivery.target.y);
  if (d > 0.65) {
    setTarget(state.delivery, next, state.stones, state.seed, currentShotNumber());
  }
}

function beginCharging() {
  if (state.overlay || state.shotMode || state.phase !== 'aiming' || state.delivery.isAI) return;
  if (beginCharge(state.delivery)) {
    state.chargeSource = 'pointer';
    state.delivery.phase = 'charging';
    state.phase = 'charging';
    state.previewAcc = 0;
    audio.whoosh();
  }
}

function cancelChargingToAim() {
  if (state.phase !== 'charging') return false;
  state.chargeSource = null;
  cancelCharge(state.delivery);
  state.delivery.phase = 'aiming';
  state.phase = 'aiming';
  return true;
}

function updateAiming(dt) {
  const delivery = state.delivery;
  if (state.match) tickClock(state.match, delivery.team, dt);
  if (delivery.isAI) {
    delivery.aiTimer -= dt;
    if (delivery.aiTimer <= 0) launchAIShot();
  } else if (state.phase === 'charging') {
    updateCharge(delivery, dt);
    state.previewAcc += dt;
    if (state.previewAcc >= 0.055) {
      state.previewAcc = 0;
      computePreview(delivery, state.stones, state.seed, currentShotNumber());
    }
  } else {
    updateAimFromPointer(input.pointer);
  }
  state.camera.update(dt);
  stoneTrails.update(state.stones, dt);
  state.sweep.update(dt, {
    sweeping: false, intensity: 0, activeStoneId: null, team: delivery.team,
  });
  updateBanner(dt);
}

function updateSettling(dt) {
  state.camera.update(dt);
  stoneTrails.update(state.stones, dt);
  state.sweep.update(dt, {
    sweeping: false, intensity: 0, activeStoneId: null, team: state.sweep.team,
  });
  updateBanner(dt);

  if (state.screen === 'match' && state.match) {
    if (state.nextDeliveryTimer > 0) {
      state.nextDeliveryTimer -= dt;
      if (state.nextDeliveryTimer <= 0) {
        state.nextDeliveryTimer = 0;
        beginNextDelivery();
      }
    }
  } else if (state.screen === 'lab' && state.lab) {
    if (state.labNextTimer > 0) {
      state.labNextTimer -= dt;
      if (state.labNextTimer <= 0) {
        state.labNextTimer = 0;
        const lab = state.lab;
        const challenge = CHALLENGES[lab.challengeIndex];
        if (!challenge.keepShot && !lab.complete) {
          lab.stones = setupStones(challenge);
          state.stones = lab.stones;
        }
        prepareLabDelivery();
      }
    }
  }
}

function updateMeasure(dt) {
  state.measureElapsed += dt;
  state.camera.update(dt);
  state.sweep.update(dt, {
    sweeping: false, intensity: 0, activeStoneId: null, team: state.sweep.team,
  });
  updateBanner(dt);
  if (state.measureElapsed >= state.measureDuration) finishMeasure();
}

function updateLive(dt) {
  if (state.shotMode) return;
  if (state.overlay) return;
  if (state.screen === 'title') {
    state.camera.update(dt);
    return;
  }
  if (state.phase === 'aiming' || state.phase === 'charging') updateAiming(dt);
  else if (state.phase === 'sliding') { state.camera.update(dt); updateSliding(dt); updateBanner(dt); }
  else if (state.phase === 'settling') updateSettling(dt);
  else if (state.phase === 'measure') updateMeasure(dt);
  else { state.camera.update(dt); updateBanner(dt); }
}

function updateShotMode(dt) {
  state.time += dt;
  state.camera.update(dt);
  const live = activeDeliveryStone();
  const cover = state.shotMode === 'cover';
  state.sweep.update(dt, {
    sweeping: cover && Boolean(live),
    intensity: cover ? 0.92 : 0,
    activeStoneId: cover && live ? live.id : null,
    team: live ? live.team : state.delivery.team,
    holdCallout: true,
  });
}

// ------------------------------------------------------------ actions

function closeHelp() {
  state.overlay = state.helpReturn || null;
  state.helpReturn = null;
}

function pauseForOverlay(next) {
  cancelChargingToAim();
  state.overlay = next;
  stopAudioLoops();
}

function toggleMute() {
  state.settings.muted = !state.settings.muted;
  audio.setMuted(state.settings.muted);
  saveSettings();
}

function handleAction(action, data = {}) {
  if (!action) return;
  ensureAudio();
  audio.uiClick();
  switch (action) {
    case 'title-mode':
      state.title.mode = data.mode || state.title.mode;
      break;
    case 'title-difficulty':
      state.title.difficulty = data.difficulty || state.title.difficulty;
      break;
    case 'title-ends':
      state.title.ends = RULES.allowedEnds.includes(Number(data.ends)) ? Number(data.ends) : state.title.ends;
      break;
    case 'title-start':
      if (state.title.mode === 'lab') startLab(0);
      else startMatch({ ends: state.title.ends, difficulty: state.title.difficulty, hotseat: state.title.mode === 'hotseat' });
      break;
    case 'call':
      if (data.selectable && state.phase === 'aiming' && !state.delivery.isAI) {
        selectCall(state.delivery, data.id, state.stones, state.seed, currentShotNumber());
        audio.whoosh();
      }
      break;
    case 'zoom':
      if (!state.shotMode && state.phase !== 'measure') {
        state.cameraHouse = state.camera.toggleHouse();
      }
      break;
    case 'mute':
    case 'toggle-mute':
      toggleMute();
      break;
    case 'toggle-colorblind':
      state.settings.colorblind = !state.settings.colorblind;
      saveSettings();
      break;
    case 'toggle-follow':
      state.settings.followZoom = !state.settings.followZoom;
      saveSettings();
      if (!state.settings.followZoom && state.camera.targetName === 'follow') {
        state.camera.goTo(restingCameraName());
      }
      break;
    case 'help':
      if (state.overlay === 'help') closeHelp();
      else {
        state.helpReturn = state.overlay === 'pause' ? 'pause' : null;
        pauseForOverlay('help');
      }
      break;
    case 'close-help':
      closeHelp();
      break;
    case 'pause':
      if (state.overlay === 'pause') state.overlay = null;
      else if (!state.overlay && (state.screen === 'match' || state.screen === 'lab')) pauseForOverlay('pause');
      break;
    case 'pause-resume':
      state.overlay = null;
      break;
    case 'restart-match':
      if (state.screen === 'lab' && state.lab) startLab(state.lab.challengeIndex);
      else if (state.match) startMatch({
        ends: state.match.regulationEnds,
        difficulty: state.match.difficulty,
        hotseat: state.match.hotseat,
      });
      break;
    case 'quit-title':
      state.title.difficulty = state.match ? state.match.difficulty : state.title.difficulty;
      state.title.ends = state.match ? state.match.regulationEnds : state.title.ends;
      state.title.mode = state.match && state.match.hotseat ? 'hotseat' : 'ai';
      setupTitleScene();
      break;
    case 'concede':
      if (state.screen === 'match' && state.match && !state.overlay) pauseForOverlay('concede');
      break;
    case 'concede-no':
      state.overlay = null;
      break;
    case 'concede-yes':
      if (state.match) {
        const team = state.match.hotseat ? state.delivery.team : 'red';
        concedeMatch(state.match, team);
        state.measureInfo = null;
        state.measureResult = null;
        state.phase = 'idle';
        state.overlay = 'result';
        stopAudioLoops();
        audio.fanfare(state.match.winner);
      }
      break;
    case 'result-again':
      if (state.match) startMatch({
        ends: state.match.regulationEnds,
        difficulty: state.match.difficulty,
        hotseat: state.match.hotseat,
      });
      else if (state.lab) startLab(state.lab.challengeIndex);
      break;
    case 'result-lab':
      state.title.mode = 'lab';
      startLab(0);
      break;
    case 'result-title':
      state.title.mode = 'ai';
      setupTitleScene();
      break;
    case 'lab-prev':
      if (state.lab) startLab(prevChallengeIndex(state.lab.challengeIndex));
      break;
    case 'lab-next':
      if (state.lab) startLab(nextChallengeIndex(state.lab.challengeIndex));
      break;
    case 'lab-reset':
      resetLabLane();
      break;
    case 'lab-title':
      state.title.mode = 'lab';
      setupTitleScene();
      break;
    default:
      break;
  }
}

// ------------------------------------------------------------ practice placement

function placePracticeStoneAt(pointer) {
  if (state.screen !== 'lab' || !state.lab || state.overlay || state.shotMode) return;
  if (pointer.y < LAYOUT.stage.top || pointer.y > LAYOUT.stage.bottom) return;
  const world = state.camera.screenToWorld(pointer.x, pointer.y);
  const x = clamp(world.x, SHEET.left + 30, SHEET.right - 30);
  const y = clamp(world.y, SHEET.top + 30, SHEET.backLineX - 30);
  if (x < SHEET.left + 28 || x > SHEET.right - 28) return;
  for (const s of state.stones) {
    if (!s.inplay) continue;
    if (Math.hypot(s.x - x, s.y - y) < SHEET.stoneR * 2 + 3) {
      setBanner('SPACE NEEDED', 'PLACE STONES AT LEAST ONE STONE-GAP APART', '#ffd35d', 1.6);
      return;
    }
  }
  const lab = state.lab;
  const team = lab.placeTeam === 'yellow' ? 'yellow' : 'red';
  const serial = state.stones.filter((s) => s.id.startsWith('practice-')).length + 1;
  const id = `practice-${lab.challengeId}-${serial}-${Date.now() % 100000}`;
  const stone = makeStone({
    id, team, x, y, spin: 0.35, curlSign: 1,
    rotation: (x * 0.017 + y * 0.011) % TAU,
    delivered: false, initialSpeed: 0,
  });
  state.stones.push(stone);
  lab.stones = state.stones;
  lab.placeTeam = otherTeam(team);
  lab.message = `${TEAMS[team].name} practice stone placed. Click again for ${TEAMS[otherTeam(team)].name} — T switches team.`;
  if (state.delivery.callMenu && state.phase === 'aiming') {
    computePreview(state.delivery, state.stones, state.seed, lab.throwsUsed);
  }
  audio.whoosh();
}

function removeLastPracticeStone() {
  if (!state.lab) return;
  for (let i = state.stones.length - 1; i >= 0; i--) {
    if (state.stones[i].id.startsWith('practice-')) {
      const [removed] = state.stones.splice(i, 1);
      state.lab.stones = state.stones;
      state.lab.message = `${removed.team.toUpperCase()} practice stone removed.`;
      if (state.delivery.callMenu && state.phase === 'aiming') {
        computePreview(state.delivery, state.stones, state.seed, state.lab.throwsUsed);
      }
      return;
    }
  }
}

// ------------------------------------------------------------ input callbacks

function onPointerDown(p) {
  ensureAudio();
  const hit = ui.hit(p.x, p.y);
  if (hit) {
    handleAction(hit.action, hit.data);
    return;
  }
  if (state.overlay || state.shotMode || state.screen === 'title') return;
  if (state.screen === 'lab' && (input.isDown('ShiftLeft') || input.isDown('ShiftRight'))) {
    placePracticeStoneAt(p);
    return;
  }
  if (state.phase === 'aiming' && state.delivery.isAI === false) {
    updateAimFromPointer(p);
    beginCharging();
  }
}

function onPointerUp() {
  if (state.phase === 'charging' && state.chargeSource === 'pointer' && !state.overlay && !state.shotMode) {
    launchHumanShot();
  }
}

function onWheel(deltaY) {
  if (state.overlay || state.shotMode || state.phase !== 'aiming' || state.delivery.isAI) return;
  if (state.screen !== 'match' && state.screen !== 'lab') return;
  flipCurl(state.delivery, state.stones, state.seed, currentShotNumber());
  audio.whoosh();
}

function handleNumberCall(n) {
  if (state.phase !== 'aiming' || state.delivery.isAI || !state.delivery.callMenu) return;
  const call = state.delivery.callMenu.calls.find((c) => c.key === n);
  if (!call) return;
  selectCall(state.delivery, call.id, state.stones, state.seed, currentShotNumber());
  audio.uiClick();
}

function handleCurlChoice(sign) {
  if (state.phase !== 'aiming' || state.delivery.isAI) return;
  if (state.delivery.curlSign === sign) return;
  setCurl(state.delivery, sign, state.stones, state.seed, currentShotNumber());
  audio.whoosh();
}

function onKeyDown(code) {
  ensureAudio();
  if (code === 'Digit0' || code === 'KeyM') {
    toggleMute();
    return;
  }

  if (state.overlay === 'help') {
    if (code === 'Escape' || code === 'KeyH') closeHelp();
    return;
  }
  if (state.overlay === 'pause') {
    if (code === 'KeyP' || code === 'Escape') state.overlay = null;
    else if (code === 'KeyH') handleAction('help');
    return;
  }
  if (state.overlay === 'concede') {
    if (code === 'Escape' || code === 'KeyC') state.overlay = null;
    return;
  }
  if (state.overlay === 'result') {
    if (code === 'Enter') handleAction('result-again');
    else if (code === 'Escape') handleAction('result-title');
    return;
  }

  if (state.screen === 'title') {
    if (code === 'Enter') handleAction('title-start');
    else if (code === 'KeyH') handleAction('help');
    else if (code === 'KeyB') handleAction('toggle-colorblind');
    else if (code === 'KeyG') handleAction('toggle-follow');
    return;
  }

  if (state.shotMode) return;

  if (code === 'KeyH') { handleAction('help'); return; }
  if (code === 'KeyP') { handleAction('pause'); return; }
  if (code === 'Escape') {
    if (state.phase === 'charging') {
      cancelChargingToAim();
      audio.whoosh();
    } else {
      handleAction('pause');
    }
    return;
  }
  if (code === 'KeyZ') { handleAction('zoom'); return; }
  if (code === 'KeyG') { handleAction('toggle-follow'); return; }
  if (code === 'KeyB') { handleAction('toggle-colorblind'); return; }
  if (state.screen === 'match' && code === 'KeyC') { handleAction('concede'); return; }
  if (state.phase === 'measure' && code === 'Enter') {
    if (state.measureElapsed > 0.85) finishMeasure();
    return;
  }

  if (state.screen === 'lab') {
    if (code === 'KeyN') { handleAction('lab-next'); return; }
    if (code === 'KeyR') { handleAction('lab-reset'); return; }
    if (code === 'KeyT' && state.lab) {
      state.lab.placeTeam = state.lab.placeTeam === 'yellow' ? 'red' : 'yellow';
      setBanner('PRACTICE PLACE', `${state.lab.placeTeam.toUpperCase()} STONE · SHIFT + CLICK THE ICE · X REMOVES LAST`, '#70e1f1', 1.8);
      return;
    }
    if (code === 'KeyX' && state.lab) { removeLastPracticeStone(); return; }
  }

  if (state.phase === 'aiming' && !state.delivery.isAI) {
    if (code.startsWith('Digit') && code.length === 6) {
      const n = Number(code.slice(-1));
      if (n >= 1 && n <= 6) { handleNumberCall(n); return; }
    }
    if (code === 'KeyQ' || code === 'KeyA') { handleCurlChoice(1); return; }
    if (code === 'KeyE' || code === 'KeyD') { handleCurlChoice(-1); return; }
  }

  if (code === 'Space') {
    if (state.phase === 'aiming' && !state.delivery.isAI) {
      beginCharging();
      if (state.phase === 'charging') state.chargeSource = 'key';
    }
  }
}

function onKeyUp(code) {
  if (code === 'Space' && state.phase === 'charging' && state.chargeSource === 'key' && !state.overlay && !state.shotMode) {
    launchHumanShot();
  }
}

function onBlur() {
  if (state.phase === 'charging') cancelChargingToAim();
  stopAudioLoops();
}

const input = new Input(canvas, {
  onPointerDown,
  onPointerUp,
  onWheel,
  onKeyDown,
  onKeyUp,
  onBlur,
  shouldCaptureKeys: () => true,
});

// ------------------------------------------------------------ rendering

function drawLabMarkers(ctx, markers, time) {
  if (!markers || !markers.length) return;
  ctx.save();
  for (let i = 0; i < markers.length; i++) {
    const m = markers[i];
    const team = TEAMS[m.team === 'yellow' ? 'yellow' : 'red'];
    const pulse = 1 + Math.sin(time * 3.5 + i * 1.2) * 0.06;
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.strokeStyle = 'rgba(5, 23, 38, 0.72)';
    ctx.lineWidth = 5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 17 * pulse, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = team.light;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 17 * pulse, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = team.color;
    ctx.strokeStyle = 'rgba(5, 16, 27, 0.92)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 4.1, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // Label pill sits above the ring so it remains readable under a stone.
    ctx.font = '900 10px "Trebuchet MS", "Arial Black", sans-serif';
    const label = m.label || `P${i + 1}`;
    const tw = Math.max(27, ctx.measureText(label).width + 12);
    ctx.fillStyle = 'rgba(5, 18, 32, 0.9)';
    ctx.beginPath();
    ctx.roundRect(-tw * 0.5, -32, tw, 17, 6);
    ctx.fill();
    ctx.strokeStyle = team.light;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#f4fbff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, -23.2);
    ctx.restore();
  }
  ctx.restore();
}

function drawWorldStack(ctx) {
  renderer.drawStatic(ctx);
  stoneTrails.draw(ctx, state.time);
  state.sweep.drawTrails(ctx);

  if (state.screen === 'lab' && state.lab) {
    drawLabMarkers(ctx, state.lab.markers, state.time);
  }

  let shotStoneId = null;
  if (state.match && state.match.scoring && state.match.scoring.result && state.match.scoring.result.shotStone) {
    shotStoneId = state.match.scoring.result.shotStone.id;
  } else if (state.measureInfo && state.measureInfo.counting.length) {
    shotStoneId = state.measureInfo.counting[0].id;
  }

  drawStones(ctx, state.stones, {
    time: state.time,
    colorblind: state.settings.colorblind,
    shotStoneId,
  });

  if (state.measureInfo) {
    const progress = state.phase === 'measure'
      ? clamp(state.measureElapsed / 0.72, 0, 1)
      : 1;
    drawMeasureOverlay(ctx, state.measureInfo, {
      time: state.time,
      stones: state.stones,
      colorblind: state.settings.colorblind,
      progress,
      teamOverride: (state.measureResult && state.measureResult.team)
        || (state.match && state.match.scoring && state.match.scoring.result.team) || null,
    });
  }

  const delivery = state.delivery;
  const aiming = state.phase === 'aiming' || state.phase === 'charging';
  if (aiming && delivery.preview && state.screen !== 'title') {
    drawPredictedPath(ctx, delivery, { time: state.time });
    drawGhostRest(ctx, delivery, { time: state.time });
    drawBroomTarget(ctx, delivery, { time: state.time });
  }

  if (aiming && state.screen === 'match') {
    drawThrower(ctx, delivery, {
      teamId: delivery.team,
      charging: delivery.charging,
      slide: delivery.slideProgress,
      time: state.time,
    });
  }

  const live = activeDeliveryStone();
  if (live && live.inplay && state.sweep.intensity > 0.025) {
    state.sweep.drawSweepers(ctx, live, live.team, state.sweep.intensity);
  }
  state.sweep.drawParticles(ctx);
  state.sweep.drawCallout(ctx, live && live.inplay ? live : null);
}

function drawStage(ctx, extraWorld = null) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, LAYOUT.stage.top, VIEW.width, LAYOUT.stage.height);
  ctx.clip();
  ctx.save();
  state.camera.apply(ctx);
  drawWorldStack(ctx);
  if (extraWorld) extraWorld(ctx);
  ctx.restore();
  ctx.restore();
  renderer.drawFrostVignette(ctx);
}

function drawCurrentBanner(ctx) {
  if (!state.banner) return;
  renderer.drawSheetBanner(ctx, state.banner.text, {
    sub: state.banner.sub || null,
    color: state.banner.color || PALETTE.goldBright,
    y: 122,
    fontSize: 20 + Math.min(4, (state.banner.text || '').length / 18),
    pulse: state.banner.duration !== undefined ? Math.sin(state.time * 5) * 0.5 + 0.5 : 0,
  });
}

function drawCurlBadge(ctx, x, y) {
  if (state.screen === 'title') return;
  if (state.phase !== 'aiming' && state.phase !== 'charging') return;
  if (!state.delivery.call) return;
  drawCurlArrowIcon(ctx, x, y, state.delivery.curlSign, {
    scale: 0.88, time: state.time, team: state.delivery.team,
  });
}

function renderTitleScene() {
  renderer.drawArenaRim(ctx, state.time);
  drawStage(ctx);
  drawTitleOverlay(ctx, state, ui, state.pointer, state.time);
  if (state.overlay === 'help') {
    ui.clickMin = ui.regions.length;
    drawHelpOverlay(ctx, state, ui, state.pointer, state.time);
  }
}

function renderMatchScene() {
  drawScoreboard(ctx, state, ui, state.pointer, state.time);
  renderer.drawArenaRim(ctx, state.time);
  drawStage(ctx);
  drawCurrentBanner(ctx);
  drawHouseInset(ctx, state.stones, state, { x: 1103, y: 104, w: 170, h: 168 });
  drawCurlBadge(ctx, 82, 188);

  if (state.feedback) {
    const alpha = clamp(state.feedback.time / 0.34, 0, 1);
    drawShotFeedback(ctx, state.feedback.grade, 640, 210, { time: state.time, alpha });
  }

  drawBottomDock(ctx, state, ui, state.pointer);

  if (state.overlay === 'help') {
    ui.clickMin = ui.regions.length;
    drawHelpOverlay(ctx, state, ui, state.pointer, state.time);
  } else if (state.overlay === 'pause') {
    ui.clickMin = ui.regions.length;
    drawPauseOverlay(ctx, state, ui, state.pointer);
  } else if (state.overlay === 'concede') {
    ui.clickMin = ui.regions.length;
    drawConcedeModal(ctx, state, ui, state.pointer);
  } else if (state.overlay === 'result') {
    ui.clickMin = ui.regions.length;
    drawResultOverlay(ctx, state, ui, state.pointer, state.time);
  }
}

function renderLabScene() {
  drawLabTopBar(ctx, state, ui, state.pointer, state.time);
  renderer.drawArenaRim(ctx, state.time);
  drawStage(ctx);
  drawCurrentBanner(ctx);
  drawHouseInset(ctx, state.stones, state, { x: 18, y: 104, w: 170, h: 168 });
  drawCurlBadge(ctx, 244, 191);

  if (state.feedback) {
    const alpha = clamp(state.feedback.time / 0.34, 0, 1);
    drawShotFeedback(ctx, state.feedback.grade, 640, 210, { time: state.time, alpha });
  }

  drawLabPanel(ctx, state, ui, state.pointer, state.time);
  drawBottomDock(ctx, state, ui, state.pointer);

  if (state.overlay === 'help') {
    ui.clickMin = ui.regions.length;
    drawHelpOverlay(ctx, state, ui, state.pointer, state.time);
  } else if (state.overlay === 'pause') {
    ui.clickMin = ui.regions.length;
    drawPauseOverlay(ctx, state, ui, state.pointer);
  } else if (state.overlay === 'result') {
    ui.clickMin = ui.regions.length;
    drawResultOverlay(ctx, state, ui, state.pointer, state.time);
  }
}

function render() {
  const cw = canvas.width;
  const ch = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#050c16';
  ctx.fillRect(0, 0, cw, ch);
  ctx.setTransform(cw / VIEW.width, 0, 0, ch / VIEW.height, 0, 0);
  ui.begin();
  state.pointer.x = input.pointer.x;
  state.pointer.y = input.pointer.y;
  state.pointer.down = input.pointer.down;
  state.pointer.inside = input.pointer.inside;

  if (state.screen === 'title') renderTitleScene();
  else if (state.screen === 'lab') renderLabScene();
  else renderMatchScene();
}

// ------------------------------------------------------------ boot + resize + loop

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(1, rect.width || VIEW.width);
  const cssH = Math.max(1, rect.height || VIEW.height);
  const w = Math.max(1, Math.round(cssW * dpr));
  const h = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function applyShotScene(name) {
  const scene = buildShotScene(name, initialSeed);
  if (!scene) return false;
  Object.assign(state, scene);
  state.shotMode = name;
  state.overlay = null;
  state.settings.muted = true;
  state.settings.colorblind = Boolean(scene.settings && scene.settings.colorblind);
  state.settings.followZoom = Boolean(scene.settings && scene.settings.followZoom);
  audio.setMuted(true);
  state.rng = new RNG(initialSeed + 991);
  state.sweep.rng = new RNG((initialSeed + 991) >>> 0);
  state.cameraHouse = false;
  stoneTrails.reset();
  if (scene.trailPresets) {
    for (const preset of scene.trailPresets) {
      stoneTrails.addPreset(preset.id, preset.points, {
        ageStep: preset.ageStep, ageStart: preset.ageStart,
      });
    }
  }
  resetDeliveryToIdleForScene(scene);
  return true;
}

function resetDeliveryToIdleForScene(scene) {
  if (!scene.delivery) return;
  const phase = scene.delivery.phase;
  const preview = scene.delivery.preview;
  const ghost = scene.delivery.ghost;
  if (phase === 'aiming' || phase === 'charging') {
    // computePreview already ran in shots.js; keep it intact.
    if (!preview && scene.delivery.call) {
      computePreview(scene.delivery, scene.stones, scene.shotSeed + 1, 0);
    }
  }
  if (ghost && scene.delivery.preview === null) scene.delivery.preview = preview;
}

function updateDebug() {
  const match = state.match;
  window.__gameState = {
    end: match ? match.end : null,
    scores: match ? { ...match.scores } : null,
    hammer: match ? match.hammer : null,
    phase: state.phase,
    stones: state.stones,
    screen: state.screen,
    shotMode: state.shotMode,
    camera: state.camera.describeForDebug(),
    match,
    lab: state.lab ? {
      challengeIndex: state.lab.challengeIndex,
      challengeId: state.lab.challengeId,
      throwsUsed: state.lab.throwsUsed,
      complete: state.lab.complete,
    } : null,
  };
}

let lastFrame = 0;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000 || 0));
  lastFrame = now;
  const paused = state.overlay === 'pause' || state.overlay === 'help' || state.overlay === 'concede' || state.overlay === 'result';

  if (state.shotMode) {
    if (!paused) updateShotMode(dt);
  } else {
    if (!paused) state.time += dt;
    if (!paused) updateLive(dt);
    else {
      state.camera.update(dt * 0.35);
      if (state.banner && Number.isFinite(state.banner.duration)) updateBanner(dt);
    }
  }

  if (paused) { audio.stopRumble(); audio.stopSweep(); }
  audio.update(dt, state);
  render();
  updateDebug();
  requestAnimationFrame(frame);
}

function boot() {
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas, { passive: true });
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(canvas);
  }

  if (isShotModeName(requestedShot)) {
    const ok = applyShotScene(requestedShot);
    if (ok) {
      updateDebug();
      requestAnimationFrame((now) => {
        lastFrame = now;
        frame(now);
      });
      return;
    }
  }

  setupTitleScene();
  updateDebug();
  requestAnimationFrame((now) => {
    lastFrame = now;
    frame(now);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
