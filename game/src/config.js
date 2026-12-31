// HAMMER & HOARFROST — central geometry, physics tuning, weight zones and palette.
// All positions are logical 1280x800 canvas pixels; +x runs from hack to house.

export const VIEW = Object.freeze({ width: 1280, height: 800 });

export const LAYOUT = Object.freeze({
  topBar: 96,
  rim: { top: 96, bottom: 150, height: 54 },
  stage: { top: 150, bottom: 714, height: 564, cx: 640, cy: 432 },
  dock: { top: 714, height: 86 },
});

// Curling sheet: stylised length so eight ends feel tactical at a glance.
export const SHEET = Object.freeze({
  left: 42,
  right: 1238,
  top: 156,
  bottom: 710,
  centerY: 433,
  centerX: 640,
  hackX: 104,
  hackHalfHeight: 62,
  releaseX: 176,
  nearHogX: 292,
  farHogX: 718,
  teeX: 1005,
  backLineX: 1135,
  houseR: 130,
  houseCx: 1005,
  houseCy: 433,
  stoneR: 22.5,
  sideOutInset: 12,
  fgzMinX: 718,
  fgzMaxX: 1005,
});

export const RULES = Object.freeze({
  stonesPerTeam: 8,
  stonesPerEnd: 16,
  freeGuardCount: 5,
  houseTouch: 12,            // extra centre margin in px for a stone touching the house
  measureCloseMargin: 18,    // px between last counting stone and opponent best
  defaultEnds: 6,
  allowedEnds: [4, 6, 8],
  clockSeconds: 300,
});

export const PHYSICS = Object.freeze({
  dt: 1 / 90,
  maxSimSeconds: 22,
  friction: 36,
  drag: 0.0018,
  stopSpeed: 3.2,
  curlAccel: 27,
  curlBase: 0.10,
  curlGrowth: 1.45,
  sweepFrictionReduction: 0.10,
  sweepCurlReduction: 0.58,
  restitution: 0.92,
  collisionFriction: 0.07,
  spinTransfer: 0.18,
  spinDecay: 0.035,
  angularRate: 9.5,
  minSpin: 0.22,
  minCollisionSpeed: 1.2,
});

// Weight is an absolute throw speed, independent of aiming line. Real shot names
// map to the distance a stone travels from the release point.
export const WEIGHT = Object.freeze({
  min: 0.02,
  max: 1.40,
  chargeRate: 0.90,
  bounceFloor: 0.03,
  drawMeter: 0.58,
  teeMeter: 0.58,
  points: [
    [0.00, 118], [0.05, 158], [0.12, 187], [0.20, 213],
    [0.34, 230], [0.46, 239], [0.58, 246], [0.68, 255],
    [0.76, 270], [0.84, 279], [0.90, 291], [0.96, 302],
    [1.04, 320], [1.12, 337], [1.26, 366], [1.40, 398],
  ],
  zones: [
    { id: 'guard',   label: 'GUARD',   start: 0.05, end: 0.34, color: '#2f95b8', hint: 0.20 },
    { id: 'draw',    label: 'DRAW',    start: 0.34, end: 0.68, color: '#2eb872', hint: 0.58 },
    { id: 'hack',    label: 'HACK',    start: 0.68, end: 0.84, color: '#d6a324', hint: 0.76 },
    { id: 'control', label: 'CONTROL', start: 0.84, end: 0.96, color: '#e2772e', hint: 0.90 },
    { id: 'normal',  label: 'NORMAL',  start: 0.96, end: 1.12, color: '#d94c3d', hint: 1.04 },
    { id: 'peel',    label: 'PEEL',    start: 1.12, end: 1.40, color: '#9b4cc2', hint: 1.26 },
  ],
});

export const DIFFICULTY = Object.freeze({
  club: {
    id: 'club', label: 'CLUB', blurb: 'Forgiving skip, readable lines',
    aimNoise: 22, weightNoise: 0.060, sweepNoise: 0.12, blunderChance: 0.16,
    topChoices: 4, thinkTime: 0.55, searchSweep: [0, 0.45],
  },
  provincial: {
    id: 'provincial', label: 'PROVINCIAL', blurb: 'Sharp tactics, honest mistakes',
    aimNoise: 10, weightNoise: 0.032, sweepNoise: 0.055, blunderChance: 0.055,
    topChoices: 2, thinkTime: 0.78, searchSweep: [0, 0.55],
  },
  worlds: {
    id: 'worlds', label: 'WORLDS', blurb: 'Relentless search, clinical weight',
    aimNoise: 3.6, weightNoise: 0.013, sweepNoise: 0.018, blunderChance: 0,
    topChoices: 1, thinkTime: 0.96, searchSweep: [0, 0.62],
  },
});

export const TEAMS = Object.freeze({
  red: {
    id: 'red', name: 'RED', short: 'RED', shape: 'circle',
    color: '#e43d36', light: '#ff8a7e', dark: '#8f1e1c', deep: '#5b1110',
    jacket: '#c92d2a', jacketDark: '#651411', board: '#8f1e1c',
  },
  yellow: {
    id: 'yellow', name: 'YELLOW', short: 'YEL', shape: 'triangle',
    color: '#f5ca35', light: '#fff09a', dark: '#a87508', deep: '#5f4505',
    jacket: '#d7a91f', jacketDark: '#6e570d', board: '#9b720b',
  },
});

export const PALETTE = Object.freeze({
  ink: '#f4f8fc',
  muted: '#9db4c9',
  navy0: '#07111f',
  navy1: '#0c1a2d',
  navy2: '#132a46',
  navy3: '#1c3b5f',
  gold: '#f3c34f',
  goldBright: '#ffdf85',
  cyan: '#6ed7ee',
  iceBlue: '#7ec5df',
  green: '#52d39a',
  coral: '#ff7468',
  panel: 'rgba(7, 17, 31, 0.88)',
  panelSoft: 'rgba(9, 23, 41, 0.78)',
  glass: 'rgba(19, 42, 70, 0.82)',
  line: 'rgba(160, 200, 228, 0.32)',
  white: '#ffffff',
});

export const CALLOUTS = Object.freeze({
  hurry: 'Hurry hard!',
  whoa: 'Whoa!',
  right: 'Right there!',
  sweep: 'Sweep! Sweep!',
  great: 'Beautiful!',
});

export const UI_TEXT = Object.freeze({
  fgzRestore: 'Free guard zone — stones restored',
  hogViolation: 'Hog line — stone removed',
  blank: 'Blank end — hammer holds',
});

export const clamp = (n, lo, hi) => (n < lo ? lo : n > hi ? hi : n);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));
export const smoothstep = (t) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
export const approach = (current, target, rate, dt) => lerp(current, target, 1 - Math.exp(-rate * dt));
export const formatClock = (seconds) => {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const otherTeam = (team) => (team === 'red' ? 'yellow' : 'red');
export const fmtPct = (v) => `${Math.round(clamp(v, 0, 1) * 100)}%`;

export function zoneAt(meter) {
  const zones = WEIGHT.zones;
  for (const z of zones) if (meter >= z.start && meter < z.end) return z;
  if (meter < zones[0].start) return { ...zones[0], label: 'LIGHT', id: 'light' };
  return zones[zones.length - 1];
}
