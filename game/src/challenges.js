// Shot Lab: eight named practice puzzles, their setups, goal checks, par/stars
// and local-best persistence. Rest stones are built with the same schema as play.
import { SHEET, RULES, clamp } from './config.js';
import { isInHouse, isInFGZ, distanceFromButton, scoreEnd, houseZone } from './rules.js';
import { makeStone } from './physics.js';

const DEF = (id, team, x, y) => ({ id, team, x, y });

export const CHALLENGES = Object.freeze([
  {
    id: 'draw-behind-guard', number: 1, title: 'Draw to the button behind the guard',
    subtitle: 'Thread the needle', par: 1, maxThrows: 3, keepShot: false,
    startCall: 'draw', startTarget: { x: 1005, y: 433 },
    goalText: 'Rest your red stone on the button while the centre guard stays in the free guard zone.',
    tip: 'Carry the guard and let the in-turn curl settle on the button.',
    setup: [
      DEF('y-guard', 'yellow', 828, 433),
      DEF('y-wing', 'yellow', 1078, 365),
      DEF('r-anchor', 'red', 944, 500),
    ],
    exampleMarkers: [{ x: 1004, y: 433, label: 'P1' }, { x: 986, y: 458, label: 'P2' }],
    goal: { type: 'draw-button', radius: 36, guardId: 'y-guard' },
  },
  {
    id: 'double-takeout', number: 2, title: 'Double takeout for the win',
    subtitle: 'Clear the four-foot', par: 1, maxThrows: 3, keepShot: false,
    startCall: 'hitroll', startTarget: { x: 1012, y: 426 },
    goalText: 'Remove both yellow stones from play and leave a RED stone in the house.',
    tip: 'Hit the high yellow into its partner; the red anchor is already in the house.',
    setup: [
      DEF('y-high', 'yellow', 995, 414),
      DEF('y-low', 'yellow', 1028, 438),
      DEF('r-anchor', 'red', 946, 478),
      DEF('y-guard', 'yellow', 806, 306),
      DEF('r-wing', 'red', 900, 558),
    ],
    exampleMarkers: [{ x: 1030, y: 486, label: 'P1' }, { x: 960, y: 386, label: 'P2' }, { x: 1062, y: 370, label: 'P3' }],
    goal: { type: 'double-takeout', targetIds: ['y-high', 'y-low'] },
  },
  {
    id: 'freeze-shot-stone', number: 3, title: 'Freeze to shot stone',
    subtitle: 'Nestle on the button', par: 1, maxThrows: 3, keepShot: false,
    startCall: 'freeze', startTarget: null,
    goalText: 'Draw your red stone into the house and finish stone-on-stone with the yellow shot rock.',
    tip: 'Soft weight: kiss the front edge of the yellow stone and stop dead.',
    setup: [
      DEF('y-shot', 'yellow', 1004, 433),
      DEF('r-anchor', 'red', 1059, 469),
      DEF('y-wing', 'yellow', 1072, 385),
      DEF('y-guard', 'yellow', 823, 560),
    ],
    exampleMarkers: [{ x: 958, y: 433, label: 'P1' }, { x: 962, y: 405, label: 'P2' }],
    goal: { type: 'freeze', targetId: 'y-shot', maxGap: 54 },
  },
  {
    id: 'peel-guard', number: 4, title: 'Peel the guard',
    subtitle: 'Open the house', par: 1, maxThrows: 3, keepShot: false,
    startCall: 'peel', startTarget: { x: 822, y: 433 },
    goalText: 'Remove the yellow centre guard from play completely.',
    tip: 'Peel weight, dead centre. The guard must leave the sheet.',
    setup: [
      DEF('y-guard', 'yellow', 822, 433),
      DEF('y-shot', 'yellow', 1012, 432),
      DEF('y-back', 'yellow', 1062, 382),
      DEF('r-anchor', 'red', 956, 482),
    ],
    exampleMarkers: [{ x: 824, y: 446, label: 'P1' }, { x: 812, y: 424, label: 'P2' }],
    goal: { type: 'peel-guard', guardId: 'y-guard' },
  },
  {
    id: 'raise-own-stone', number: 5, title: 'Raise your own stone in',
    subtitle: 'Use the angle', par: 2, maxThrows: 3, keepShot: false,
    startCall: 'raise', startTarget: null,
    goalText: 'Hit your own stone and carry it into the four-foot (within 102 px of the button).',
    tip: 'Control weight, straight on. Your stone becomes the projectile.',
    setup: [
      DEF('r-target', 'red', 858, 433),
      DEF('y-shot', 'yellow', 1010, 370),
      DEF('y-cover', 'yellow', 1056, 486),
      DEF('y-guard', 'yellow', 812, 286),
    ],
    exampleMarkers: [{ x: 972, y: 433, label: 'P1' }, { x: 1004, y: 420, label: 'P2' }, { x: 990, y: 448, label: 'P3' }],
    goal: { type: 'raise-own', targetId: 'r-target', maxDist: 102 },
  },
  {
    id: 'hit-roll-cover', number: 6, title: 'Hit and roll behind cover',
    subtitle: 'Hide the shooter', par: 2, maxThrows: 3, keepShot: false,
    startCall: 'hitroll', startTarget: { x: 985, y: 435 },
    goalText: 'Remove the yellow target, keep your shooter in the house and roll within 85 px of the cover spot.',
    tip: 'Cut the target on its high edge so the shooter rolls down behind your cover stone.',
    setup: [
      DEF('y-target', 'yellow', 985, 435),
      DEF('r-cover', 'red', 955, 350),
      DEF('y-wing', 'yellow', 1080, 393),
      DEF('y-guard', 'yellow', 806, 300),
    ],
    exampleMarkers: [{ x: 1024, y: 498, label: 'P1' }, { x: 1038, y: 512, label: 'P2' }],
    goal: { type: 'hit-roll', targetId: 'y-target', rollTarget: { x: 1024, y: 498 }, radius: 85 },
  },
  {
    id: 'guard-then-draw', number: 7, title: 'Corner guard then draw',
    subtitle: 'Build the end', par: 2, maxThrows: 3, keepShot: true,
    startCall: 'guard', startTarget: { x: 832, y: 292 },
    goalText: 'Finish with a red corner guard in the free guard zone and a red stone in the four-foot.',
    tip: 'First set the corner guard, then draw around the house to the open four-foot.',
    setup: [
      DEF('y-shot', 'yellow', 1010, 431),
      DEF('y-cover', 'yellow', 1058, 490),
      DEF('y-guard', 'yellow', 806, 574),
    ],
    exampleMarkers: [{ x: 832, y: 291, label: 'P1' }, { x: 1005, y: 433, label: 'P2' }],
    goal: { type: 'guard-then-draw', houseRadius: 86 },
  },
  {
    id: 'last-stone-draw-two', number: 8, title: 'Last-stone draw for two',
    subtitle: 'The perfect finish', par: 1, maxThrows: 2, keepShot: false,
    startCall: 'draw', startTarget: { x: 1008, y: 460 },
    goalText: 'With your final draw, finish with RED counting two stones in the house.',
    tip: 'Curl under your own stone into the open lower button; then two reds count.',
    setup: [
      DEF('y-left', 'yellow', 953, 419),
      DEF('y-right', 'yellow', 1051, 461),
      DEF('r-close', 'red', 1011, 404),
    ],
    exampleMarkers: [{ x: 1007, y: 462, label: 'P1' }, { x: 1016, y: 450, label: 'P2' }],
    goal: { type: 'score-at-least', team: 'red', points: 2 },
  },
]);

export const CHALLENGE_TOTAL_STARS = CHALLENGES.length * 3;
export const LAB_STORAGE_KEY = 'hammer-hoarfrost-lab-v1';

function seededRotation(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return (h % 360) * Math.PI / 180;
}

export function challengeById(id) {
  return CHALLENGES.find((c) => c.id === id) || CHALLENGES[0];
}

export function challengeIndexById(id) {
  return Math.max(0, CHALLENGES.findIndex((c) => c.id === id));
}

export function setupStones(challenge) {
  return challenge.setup.map((d) => makeStone({
    id: d.id, team: d.team, x: d.x, y: d.y,
    spin: 0.35, curlSign: 1, rotation: seededRotation(d.id),
    inplay: true, delivered: false, initialSpeed: 0,
  }));
}

export function createLabState(challengeOrIndex = 0, progress = {}) {
  const index = typeof challengeOrIndex === 'number' ? challengeOrIndex : challengeIndexById(challengeOrIndex.id);
  const challenge = CHALLENGES[clamp(index, 0, CHALLENGES.length - 1)];
  return {
    challengeIndex: CHALLENGES.indexOf(challenge),
    challengeId: challenge.id,
    throwsUsed: 0,
    stones: setupStones(challenge),
    markers: [],
    complete: false,
    stars: 0,
    bestStars: progress[challenge.id] || 0,
    attempts: 0,
    lastResult: null,
    message: '',
    keepShot: challenge.keepShot,
    deliveredId: null,
    startedAt: Date.now(),
  };
}

export function resetLabAttempt(lab, { clearMarkers = false } = {}) {
  const challenge = CHALLENGES[lab.challengeIndex];
  lab.stones = setupStones(challenge);
  lab.throwsUsed = 0;
  lab.complete = false;
  lab.stars = 0;
  lab.lastResult = null;
  lab.message = '';
  lab.deliveredId = null;
  if (clearMarkers) lab.markers = [];
  return lab;
}

export function addRestMarker(lab, stone, throwsUsed) {
  if (!stone) return;
  const x = clamp(stone.x, SHEET.left + 30, SHEET.right - 30);
  const y = clamp(stone.y, SHEET.top + 30, SHEET.bottom - 30);
  lab.markers.push({ x, y, label: `P${throwsUsed}`, team: stone.team, inplay: stone.inplay, time: Date.now() });
  if (lab.markers.length > 14) lab.markers.shift();
}

function findStone(stones, id) {
  return stones.find((s) => s.id === id) || null;
}

function activeRedInHouse(stones) {
  return stones.filter((s) => s.inplay && s.team === 'red' && isInHouse(s));
}

export function evaluateChallenge(challenge, stones, throwsUsed, deliveredId = null) {
  const active = stones.filter((s) => s.inplay);
  const shooter = deliveredId ? findStone(stones, deliveredId) : null;
  const g = challenge.goal;
  let done = false;
  let message = '';
  let progress = '';

  if (g.type === 'draw-button') {
    const reds = active.filter((s) => s.team === 'red' && isInHouse(s));
    const button = reds.find((s) => distanceFromButton(s) <= g.radius);
    const guard = findStone(stones, g.guardId);
    const guardOK = Boolean(guard && guard.inplay && guard.x > SHEET.farHogX + guard.radius * 0.5 && guard.x < SHEET.teeX && !isInHouse(guard));
    done = Boolean(button && guardOK);
    message = done ? 'Stone on the button, guard intact.' : !button ? 'Need a red stone resting on the button.' : 'Keep the guard in the free guard zone.';
    progress = `Closest red: ${reds.length ? Math.round(distanceFromButton(reds[0])) : '—'} px from button`;
  } else if (g.type === 'double-takeout') {
    const gone = g.targetIds.filter((id) => {
      const s = findStone(stones, id);
      return !s || !s.inplay;
    });
    const reds = activeRedInHouse(stones);
    done = gone.length === g.targetIds.length && reds.length >= 1;
    message = done ? 'Both yellow stones cleared — red stays in the house.' : `${gone.length}/${g.targetIds.length} yellow targets removed${reds.length ? '' : ' · no red in house'}`;
    progress = `Targets cleared ${gone.length}/${g.targetIds.length}`;
  } else if (g.type === 'freeze') {
    const target = findStone(stones, g.targetId);
    const gap = shooter && target && shooter.inplay && target.inplay ? Math.hypot(shooter.x - target.x, shooter.y - target.y) : Infinity;
    done = Boolean(shooter && shooter.inplay && shooter.team === 'red' && isInHouse(shooter) && target && target.inplay && gap <= g.maxGap);
    message = done ? 'Perfect freeze — stone on stone.' : !shooter || !shooter.inplay ? 'Shooter is out of play.' : `Finish within ${g.maxGap}px of the yellow shot stone.`;
    progress = Number.isFinite(gap) ? `Gap to target: ${Math.round(gap)} px` : 'No freeze contact';
  } else if (g.type === 'peel-guard') {
    const guard = findStone(stones, g.guardId);
    done = Boolean(!guard || !guard.inplay);
    message = done ? 'Guard cleared completely out of play.' : 'The yellow guard is still on the sheet.';
    progress = done ? 'Guard removed' : 'Guard remains in play';
  } else if (g.type === 'raise-own') {
    const target = findStone(stones, g.targetId);
    const dist = target ? distanceFromButton(target) : Infinity;
    done = Boolean(target && target.inplay && isInHouse(target) && dist <= g.maxDist);
    message = done ? 'Your raised stone settled in the four-foot.' : target && target.inplay ? `Raised stone is ${Math.round(dist)}px from the button; need ${g.maxDist} or less.` : 'Your raised stone is out of play.';
    progress = target ? `Raised stone: ${houseZone(target).toUpperCase()} · ${Math.round(dist)} px` : 'No raised stone';
  } else if (g.type === 'hit-roll') {
    const target = findStone(stones, g.targetId);
    const rolled = shooter && shooter.inplay && shooter.team === 'red' && isInHouse(shooter) ? Math.hypot(shooter.x - g.rollTarget.x, shooter.y - g.rollTarget.y) : Infinity;
    done = Boolean((!target || !target.inplay) && shooter && shooter.inplay && shooter.team === 'red' && isInHouse(shooter) && rolled <= g.radius);
    message = done ? 'Target removed, shooter hidden behind cover.' : !target || !target.inplay ? 'Target cleared — finish the roll in the house.' : 'Remove the yellow target first.';
    progress = Number.isFinite(rolled) ? `Roll to cover spot: ${Math.round(rolled)} px` : 'Shooter not in house';
  } else if (g.type === 'guard-then-draw') {
    const reds = active.filter((s) => s.team === 'red');
    const guards = reds.filter((s) => isInFGZ(s) && Math.abs(s.y - SHEET.centerY) >= 70);
    const inFour = reds.filter((s) => isInHouse(s) && distanceFromButton(s) <= g.houseRadius);
    done = guards.length > 0 && inFour.length > 0;
    message = done ? 'Corner guard set and a red stone sits in the four-foot.' : !guards.length ? 'Set a red corner guard in the free guard zone.' : 'Now draw a red stone into the four-foot.';
    progress = `Corner guard: ${guards.length ? 'set' : 'missing'} · House draw: ${inFour.length ? 'set' : 'missing'}`;
  } else if (g.type === 'score-at-least') {
    const result = scoreEnd(stones);
    done = result.team === g.team && result.points >= g.points;
    message = done ? `RED counts ${result.points} — the perfect finish.` : result.team === 'red' ? `RED counts ${result.points}; need ${g.points}.` : `Yellow is lying shot — RED needs ${g.points}.`;
    progress = `RED ${result.team === 'red' ? result.points : 0} · YELLOW ${result.team === 'yellow' ? result.points : 0}`;
  }

  let stars = 0;
  if (done) {
    stars = throwsUsed <= challenge.par ? 3 : throwsUsed <= challenge.par + 1 ? 2 : 1;
    stars = clamp(stars, 1, 3);
  }
  return { done, stars, message, progress, throwsUsed, par: challenge.par };
}

export function labProgressSafe() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LAB_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

export function saveLabProgress(progress) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LAB_STORAGE_KEY, JSON.stringify(progress));
  } catch (_) { /* storage unavailable: lab still works in memory */ }
}

export function recordChallengeStars(challengeId, stars) {
  const progress = labProgressSafe();
  const previous = Number(progress[challengeId]) || 0;
  if (stars > previous) {
    progress[challengeId] = stars;
    saveLabProgress(progress);
  }
  return progress;
}

export function totalStars(progress = null) {
  const p = progress || labProgressSafe();
  return CHALLENGES.reduce((sum, c) => sum + (Number(p[c.id]) || 0), 0);
}

export function nextChallengeIndex(index) {
  return (index + 1) % CHALLENGES.length;
}

export function prevChallengeIndex(index) {
  return (index - 1 + CHALLENGES.length) % CHALLENGES.length;
}

export function challengeOperationHint(challenge, throwsUsed) {
  if (challenge.id === 'guard-then-draw') {
    return throwsUsed === 0 ? 'Throw 1 — set the corner guard' : 'Throw 2 — draw around to the four-foot';
  }
  if (challenge.id === 'double-takeout') return throwsUsed === 0 ? 'One shot can clear both — find the gap' : 'Retry the double';
  if (challenge.id === 'raise-own-stone') return 'Hit the back of your stone with control weight';
  return challenge.tip;
}

export const CHALLENGE_RULES = Object.freeze({
  note: 'Shot Lab ignores the five-rock free guard restriction so every puzzle is solvable.',
  maxThrows: RULES.stonesPerTeam,
});
