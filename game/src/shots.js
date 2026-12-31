// Deterministic presentation scenes for the four URL screenshot modes:
// ?shot=cover, ?shot=delivery, ?shot=house and ?shot=lab. Each scene builds a
// complete, fixed game state through the same data shapes used in live play.
import {
  SHEET, WEIGHT, TEAMS, DIFFICULTY, RULES, clamp,
} from './config.js';
import { makeStone, makeDeliveredStone, splitTimeForMeter, formatSplitTime } from './physics.js';
import { createMatch, applyEndResult, noteDelivery } from './match.js';
import { buildMeasureInfo, scoreEnd } from './rules.js';
import {
  createDeliveryState, prepareDelivery, setMeterForShotMode, computePreview,
} from './delivery.js';
import { buildCallMenu, callFromMenu } from './calls.js';
import { Camera } from './camera.js';
import { SweepSystem } from './sweeping.js';
import { CHALLENGES, createLabState, setupStones, challengeIndexById } from './challenges.js';
import { RNG } from './rng.js';

const DEFAULT_SETTINGS = Object.freeze({
  muted: true, colorblind: false, followZoom: true,
});

function baseScene(name, seed) {
  return {
    shotMode: name,
    shotSeed: seed >>> 0,
    screen: 'match',
    overlay: null,
    phase: 'aiming',
    time: 1.4,
    match: null,
    delivery: createDeliveryState(),
    stones: [],
    sweep: new SweepSystem((seed >>> 0) + 4881),
    camera: new Camera(),
    pointer: { x: 640, y: 420, down: false, inside: true },
    settings: { ...DEFAULT_SETTINGS },
    title: { mode: 'ai', difficulty: 'provincial', ends: 6 },
    cameraHouse: false,
    lab: null,
    labProgress: {},
    banner: null,
    feedback: null,
    measureInfo: null,
    measureResult: null,
    activeDeliveryId: null,
    trailPresets: [],
    eventsThisShot: [],
    messages: [],
    shotNotes: [],
  };
}

function staticStone(id, team, x, y, rotation = 0) {
  return makeStone({
    id, team, x, y, vx: 0, vy: 0, spin: 0, curlSign: 1,
    rotation, inplay: true, delivered: false, initialSpeed: 0,
  });
}

function row(end, red, yellow, blank = false) {
  const team = red > 0 ? 'red' : yellow > 0 ? 'yellow' : null;
  return { end, red, yellow, team, points: red + yellow, blank, extra: false };
}

function fillScoreRows(match, rows) {
  match.endScores = rows.map((r) => ({ ...r }));
  match.scores = {
    red: rows.reduce((sum, r) => sum + r.red, 0),
    yellow: rows.reduce((sum, r) => sum + r.yellow, 0),
  };
}

function sampleCoverPath() {
  const path = [];
  const startX = SHEET.nearHogX + 4;
  const endX = SHEET.centerY + 401;
  for (let x = startX; x <= endX; x += 7) {
    const t = (x - startX) / (endX - startX);
    const y = 451 - t * 19 + Math.sin(t * Math.PI * 2.2) * 3.2;
    path.push({ x, y });
  }
  return path;
}

function buildCover(seed) {
  const state = baseScene('cover', seed);
  const match = createMatch({ id: 'cover-frostfall', ends: 6, difficulty: 'worlds', hammer: 'red' });
  match.end = 5;
  match.delivered = 12;
  match.deliveredBy = { red: 6, yellow: 6 };
  match.totalShots = 84;
  match.clocks = { red: 147.4, yellow: 173.8 };
  fillScoreRows(match, [
    row(1, 2, 0), row(2, 0, 2), row(3, 1, 0), row(4, 1, 1),
  ]);
  state.match = match;
  state.screen = 'match';
  state.phase = 'sliding';
  state.time = 2.8;
  state.camera.goTo('full', { immediate: true });

  const stationary = [
    staticStone('cover-r-shot', 'red', 1005, 433, 0.35),
    staticStone('cover-r-left', 'red', 955, 432, 1.8),
    staticStone('cover-r-low', 'red', 975, 492, 2.6),
    staticStone('cover-r-high', 'red', 1068, 410, 4.1),
    staticStone('cover-r-guard', 'red', 850, 558, 0.9),
    staticStone('cover-y-close', 'yellow', 1056, 466, 0.7),
    staticStone('cover-y-high', 'yellow', 1032, 382, 2.1),
    staticStone('cover-y-left', 'yellow', 934, 377, 3.4),
    staticStone('cover-y-back', 'yellow', 1080, 506, 4.9),
    staticStone('cover-y-top', 'yellow', 1008, 342, 5.6),
    staticStone('cover-y-guard', 'yellow', 850, 314, 1.3),
  ];

  const path = sampleCoverPath();
  const endPoint = path[path.length - 1];
  const moving = makeStone({
    id: 'cover-r-slide', team: 'red', x: endPoint.x, y: endPoint.y,
    vx: 205, vy: -7.5, spin: 0.88, curlSign: 1,
    rotation: 1.35, inplay: true, delivered: true, initialSpeed: 238,
  });
  moving.meta = { callId: 'draw', weight: WEIGHT.drawMeter, sweep: 0.92 };
  state.stones = [...stationary, moving];
  state.activeDeliveryId = moving.id;

  // A long, layered frost trail runs from the near hog to the moving stone.
  state.sweep.resetEnd();
  state.sweep.time = 1.15;
  state.sweep.intensity = 0.92;
  state.sweep.activeStoneId = moving.id;
  state.sweep.team = 'red';
  state.sweep.sweeping = true;
  state.sweep.addTrailFromPath(path, 'red', {
    strength: 0.98,
    bands: [-33, -25, -17, -9, -2, 5, 13, 21, 29, 34],
  });
  state.sweep.setCallout('Hurry hard!', 'hurry', 60, 'red');

  state.trailPresets = [{
    id: moving.id,
    points: path.filter((_, i) => i % 3 === 0),
    ageStep: 0.85,
    ageStart: 0,
  }];

  const menu = buildCallMenu({ stones: stationary, team: 'red', match, delivered: 12 });
  const drawCall = callFromMenu(menu, 'draw');
  const call = {
    ...drawCall,
    label: 'Draw to the button',
    target: { x: SHEET.houseCx, y: SHEET.houseCy },
    weightMeter: WEIGHT.drawMeter,
    weightZone: 'draw',
    weightZoneLabel: 'DRAW',
    suggested: true,
  };
  state.delivery = createDeliveryState();
  state.delivery.team = 'red';
  state.delivery.isAI = false;
  state.delivery.phase = 'sliding';
  state.delivery.callMenu = menu;
  state.delivery.selectedCallId = 'draw';
  state.delivery.call = call;
  state.delivery.target = { ...call.target };
  state.delivery.curlSign = 1;
  state.delivery.meter = WEIGHT.drawMeter;
  state.delivery.launchWeight = WEIGHT.drawMeter;
  state.delivery.slideProgress = 1;
  state.delivery.shot = {
    team: 'red', callId: 'draw', call, callTarget: { ...call.target },
    label: call.label, target: { ...call.target }, weight: WEIGHT.drawMeter,
    curlSign: 1, sweep: 0, mode: 'rest', contact: false, isAI: false,
  };

  state.banner = {
    text: 'Draw to the button — hurry hard!',
    sub: 'RED HAMMER · CALLED DRAW · END 5 / 6',
    color: '#ffd35b',
  };
  state.shotNotes = ['red stone sliding with live sweeping', 'END 5/6', 'hammer RED', 'score 4–3'];
  return state;
}

function buildDelivery(seed) {
  const state = baseScene('delivery', seed);
  const match = createMatch({ id: 'delivery-frostfall', ends: 6, difficulty: 'provincial', hammer: 'red' });
  match.end = 3;
  match.delivered = 5;
  match.deliveredBy = { red: 2, yellow: 3 };
  match.totalShots = 32;
  match.clocks = { red: 208.6, yellow: 191.2 };
  fillScoreRows(match, [row(1, 1, 0), row(2, 0, 1)]);
  state.match = match;
  state.phase = 'charging';
  state.camera.goTo('full', { immediate: true });

  const stones = [
    staticStone('del-y-guard', 'yellow', 834, 436, 1.1),
    staticStone('del-r-guard', 'red', 886, 330, 2.8),
    staticStone('del-y-wing', 'yellow', 1072, 468, 4.2),
    staticStone('del-r-anchor', 'red', 936, 432, 0.6),
    staticStone('del-y-shot', 'yellow', 1024, 402, 3.5),
  ];
  state.stones = stones;

  const delivery = state.delivery;
  prepareDelivery(delivery, {
    team: 'red', isAI: false, stones, match,
    preferredCallId: 'draw',
    preferredTarget: { x: 1008, y: 443 },
    seed: seed + 31,
    shotNumber: 5,
  });
  delivery.curlSign = 1;
  setMeterForShotMode(delivery, WEIGHT.drawMeter);
  delivery.meter = WEIGHT.drawMeter;
  delivery.launchWeight = null;
  delivery.meterDir = 1;
  delivery.charging = true;
  delivery.phase = 'charging';
  delivery.slideProgress = 0.52;
  delivery.call = {
    ...delivery.call,
    label: 'Draw to the button',
    weightMeter: WEIGHT.drawMeter,
    weightZone: 'draw',
    weightZoneLabel: 'DRAW',
    target: { x: 1008, y: 443 },
  };
  delivery.target = { x: 1008, y: 443 };
  computePreview(delivery, stones, seed + 31, 5);

  state.sweep.intensity = 0;
  state.banner = {
    text: 'Draw to the button',
    sub: `IN-TURN · ${formatSplitTime(WEIGHT.drawMeter)} HOG-TO-HOG · RED HAMMER`,
    color: '#70e1f1',
  };
  state.shotNotes = ['aim / charging moment', 'split time in draw zone', 'call menu visible'];
  return state;
}

function buildHouse(seed) {
  const state = baseScene('house', seed);
  const match = createMatch({ id: 'house-frostfall', ends: 6, difficulty: 'worlds', hammer: 'red' });
  match.end = 6;
  match.delivered = 16;
  match.deliveredBy = { red: 8, yellow: 8 };
  match.totalShots = 93;
  match.clocks = { red: 126.2, yellow: 139.5 };
  fillScoreRows(match, [
    row(1, 2, 0), row(2, 0, 2), row(3, 0, 0, true), row(4, 1, 0), row(5, 0, 1),
  ]);
  state.match = match;

  const stones = [
    staticStone('house-r-button', 'red', 1005, 433, 0.4),
    staticStone('house-r-four', 'red', 944, 433, 2.2),
    staticStone('house-r-count', 'red', 1024, 485, 4.0),
    staticStone('house-y-best', 'yellow', 1066, 460, 1.3),
    staticStone('house-y-wing', 'yellow', 1082, 405, 3.1),
    staticStone('house-y-left', 'yellow', 970, 500, 5.2),
    staticStone('house-r-guard', 'red', 838, 522, 0.8),
    staticStone('house-y-guard', 'yellow', 820, 330, 2.7),
  ];
  state.stones = stones;

  const result = scoreEnd(stones);
  state.measureResult = result;
  state.measureInfo = buildMeasureInfo(stones, result);
  applyEndResult(match, result);
  state.phase = 'measure';

  prepareDelivery(state.delivery, {
    team: 'red', isAI: false, stones, match,
    preferredCallId: 'draw', seed: seed + 71, shotNumber: 15,
  });
  state.delivery.phase = 'idle';
  state.delivery.team = 'red';
  state.delivery.charging = false;
  state.camera.goTo('measure', { immediate: true });

  const margin = state.measureInfo.margin;
  state.banner = {
    text: `RED scores ${result.points}`,
    sub: `END 6 / 6 · MEASURE +${Number(margin).toFixed(1)} px · NEXT HAMMER YELLOW`,
    color: '#ff9c8f',
  };
  state.shotNotes = ['zoomed house', 'counting stones ring-highlighted', 'RED scores 3'];
  return state;
}

function buildLab(seed) {
  const state = baseScene('lab', seed);
  state.screen = 'lab';
  state.match = null;
  state.phase = 'aiming';
  state.time = 1.8;

  const index = challengeIndexById('double-takeout');
  const challenge = CHALLENGES[index];
  const progress = {
    'draw-behind-guard': 3,
    'double-takeout': 3,
    'freeze-shot-stone': 2,
    'peel-guard': 2,
    'raise-own-stone': 1,
  };
  const lab = createLabState(index, progress);
  lab.bestStars = 3;
  lab.displayStars = 3;
  lab.attempts = 3;
  lab.throwsUsed = 0;
  lab.markers = challenge.exampleMarkers.map((m, i) => ({
    x: m.x, y: m.y, label: m.label || `P${i + 1}`,
    team: i % 2 === 0 ? 'red' : 'yellow', inplay: true, time: i * 1200,
  }));
  lab.message = 'Hit the high yellow into its partner — both must leave the sheet.';
  state.lab = lab;
  state.labProgress = progress;
  state.stones = lab.stones;

  const delivery = state.delivery;
  prepareDelivery(delivery, {
    team: 'red', isAI: false, stones: state.stones,
    challenge, preferredTarget: challenge.startTarget,
    seed: seed + 97, shotNumber: 0,
  });
  delivery.curlSign = 1;
  computePreview(delivery, state.stones, seed + 97, 0);
  state.camera.goTo('lab', { immediate: true });
  state.banner = {
    text: 'Double takeout for the win',
    sub: 'CLEAR BOTH YELLOWS · LEAVE A RED IN THE HOUSE',
    color: '#ffd35b',
  };
  state.shotNotes = ['challenge 02 double takeout', 'goal panel and star ratings', 'rest markers P1–P3'];
  return state;
}

export function isShotModeName(name) {
  return name === 'cover' || name === 'delivery' || name === 'house' || name === 'lab';
}

export function buildShotScene(name, seed = 1) {
  const s = Number.isFinite(Number(seed)) ? Number(seed) : 1;
  switch (name) {
    case 'cover': return buildCover(s);
    case 'delivery': return buildDelivery(s);
    case 'house': return buildHouse(s);
    case 'lab': return buildLab(s);
    default: return null;
  }
}
