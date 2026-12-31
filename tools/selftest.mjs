#!/usr/bin/env node
// Node-runnable verification for the pure curling simulation, rules, AI search
// and deterministic presentation scenes. No browser or DOM is required.
import { SHEET, PHYSICS, RULES, WEIGHT } from '../game/src/config.js';
import {
  simulateShot, makeStone, stepStone, travelDistance,
} from '../game/src/physics.js';
import {
  scoreEnd, distanceFromButton, applyFGZRestore, hogLineViolation,
  nextHammerAfterEnd, isInHouse,
} from '../game/src/rules.js';
import { createMatch } from '../game/src/match.js';
import { searchAIShot } from '../game/src/ai-shot-search.js';
import { CHALLENGES } from '../game/src/challenges.js';
import { buildShotScene } from '../game/src/shots.js';
import { auditModuleImports } from './import-audit.mjs';

const results = [];
let failed = 0;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function check(name, fn) {
  try {
    const detail = fn();
    results.push({ ok: true, name, detail });
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (error) {
    failed++;
    results.push({ ok: false, name, detail: error.message });
    console.log(`FAIL  ${name} — ${error.message}`);
  }
}

function stone(id, team, x, y) {
  return makeStone({ id, team, x, y, spin: 0.35, curlSign: 1, delivered: false });
}

const drawResult = simulateShot([], {
  team: 'red', target: { x: SHEET.houseCx, y: SHEET.houseCy }, weight: WEIGHT.drawMeter,
  curlSign: 1, sweep: 0, mode: 'rest',
}, { deliveredId: 'draw-check' });

function curlPath(sign) {
  const probe = makeStone({
    id: 'curl', team: 'red', x: SHEET.releaseX, y: SHEET.centerY,
    vx: 245, vy: 0, spin: 1, curlSign: sign, delivered: true, initialSpeed: 245,
  });
  for (let i = 0; i < 2400; i++) {
    stepStone(probe, PHYSICS.dt, {});
    if (Math.hypot(probe.vx, probe.vy) <= PHYSICS.stopSpeed) break;
  }
  return probe;
}

check('physics: draw weight settles on the house', () => {
  const d = distanceFromButton(drawResult.delivered);
  assert(drawResult.delivered.inplay, 'draw stone left play');
  assert(d < 42, `rested ${d.toFixed(1)}px from button`);
  return `${drawResult.delivered.x.toFixed(1)}, ${drawResult.delivered.y.toFixed(1)} · ${d.toFixed(1)}px from button`;
});

check('physics: in-turn and out-turn curl opposite ways as the stone slows', () => {
  const inTurn = curlPath(1);
  const outTurn = curlPath(-1);
  assert(inTurn.y - SHEET.centerY > 45, 'in-turn did not curl right/down');
  assert(SHEET.centerY - outTurn.y > 45, 'out-turn did not curl left/up');
  assert(inTurn.x > SHEET.farHogX, 'curling probe stopped short of the house end');
  assert(Math.abs(inTurn.x - outTurn.x) < 2, 'curl directions should share forward travel');
  return `in-turn y=${inTurn.y.toFixed(1)}, out-turn y=${outTurn.y.toFixed(1)}, bend=${(inTurn.y - outTurn.y).toFixed(1)}px`;
});

check('physics: sweeping extends travel', () => {
  const noSweep = travelDistance(246, 0);
  const fullSweep = travelDistance(246, 1);
  assert(fullSweep - noSweep > 55, `gain only ${(fullSweep - noSweep).toFixed(1)}px`);
  return `${noSweep.toFixed(1)}px → ${fullSweep.toFixed(1)}px (+${(fullSweep - noSweep).toFixed(1)}px)`;
});

check('physics: head-on takeout removes the target stone', () => {
  const pre = [stone('yellow-target', 'yellow', 920, SHEET.centerY)];
  const result = simulateShot(pre, {
    team: 'red', target: { x: 920, y: SHEET.centerY }, weight: 1.02,
    curlSign: 1, sweep: 0, mode: 'hit',
  }, { deliveredId: 'red-hitter' });
  const target = result.stones.find((s) => s.id === 'yellow-target');
  assert(target && !target.inplay, 'target remained in play');
  assert(target.removedReason === 'backline', `removed by ${target.removedReason}`);
  return `target removed at x=${target.x.toFixed(1)} (${target.removedReason})`;
});

check('physics/rules: light untouched delivery is removed on the hog line', () => {
  const result = simulateShot([], {
    team: 'red', target: { x: 820, y: SHEET.centerY }, weight: 0.08,
    curlSign: 1, sweep: 0, mode: 'rest',
  }, { deliveredId: 'hog-check' });
  const d = result.delivered;
  assert(!d.inplay, 'short stone stayed in play');
  assert(d.removedReason === 'hog', `removedReason=${d.removedReason}`);
  assert(hogLineViolation(d, 0), 'hogLineViolation did not flag the stone');
  return `rested at x=${d.x.toFixed(1)}, removed as hog violation`;
});

check('rules: scoring counts closer stones and blanks when the house is empty', () => {
  const stones = [
    stone('r1', 'red', SHEET.houseCx, SHEET.houseCy),
    stone('r2', 'red', SHEET.houseCx + 60, SHEET.houseCy),
    stone('y1', 'yellow', SHEET.houseCx + 85, SHEET.houseCy),
    stone('y2', 'yellow', SHEET.houseCx + 118, SHEET.houseCy),
  ];
  assert(stones.every(isInHouse), 'setup stones must be in the house');
  const scored = scoreEnd(stones);
  assert(scored.team === 'red' && scored.points === 2, `got ${scored.team} ${scored.points}`);
  const blank = scoreEnd([stone('out', 'yellow', 610, 433), stone('out2', 'red', 720, 300)]);
  assert(blank.blank && blank.team === null && blank.points === 0, 'empty house was not blank');
  return 'RED 2 from four stones · empty house = blank end';
});

check('rules: hammer rotates to loser and stays put on a blank end', () => {
  const redScore = { team: 'red', points: 1, blank: false };
  const yellowScore = { team: 'yellow', points: 2, blank: false };
  const blankScore = { team: null, points: 0, blank: true };
  assert(nextHammerAfterEnd('red', redScore) === 'yellow', 'red scorer kept hammer');
  assert(nextHammerAfterEnd('yellow', yellowScore) === 'red', 'yellow scorer kept hammer');
  assert(nextHammerAfterEnd('red', blankScore) === 'red', 'blank end moved hammer');
  return 'scorer loses hammer · blank retains hammer';
});

check('rules: free guard zone restores protected opponent guards before five stones', () => {
  const pre = [
    stone('yellow-guard', 'yellow', 850, 300),
    stone('red-anchor', 'red', 930, 520),
  ];
  const finalStones = [pre[1]];
  const early = applyFGZRestore({
    preSnapshot: pre, finalStones, shooterTeam: 'red', deliveredBefore: 2,
  });
  assert(early.restored, 'FGZ restore did not trigger before five deliveries');
  assert(early.stones.length === pre.length, 'pre-shot snapshot was not restored');
  assert(early.stones.some((s) => s.id === 'yellow-guard' && s.inplay), 'guard not restored');
  const late = applyFGZRestore({
    preSnapshot: pre, finalStones, shooterTeam: 'red', deliveredBefore: RULES.freeGuardCount,
  });
  assert(!late.restored, 'FGZ restore should end after five deliveries');
  return 'restored at delivery 2 · allowed at delivery 5';
});

check('AI: real-physics search returns a legal shot that improves or holds position', () => {
  const pre = [
    stone('yellow-shot', 'yellow', SHEET.houseCx - 10, SHEET.houseCy),
    stone('red-anchor', 'red', SHEET.houseCx + 92, SHEET.houseCy - 70),
  ];
  const match = createMatch({ ends: 6, difficulty: 'worlds', hammer: 'red' });
  match.delivered = 2;
  const plan = searchAIShot({
    stones: pre, team: 'red', match, difficulty: 'worlds', deliveredBefore: 2,
  });
  assert(plan && plan.candidate, 'no candidate returned');
  assert(plan.candidatesTested >= 40, `only ${plan.candidatesTested} candidates simulated`);
  assert(plan.improvement >= 0, `best chosen plan worsened position (${plan.improvement.toFixed(2)})`);
  assert(plan.candidate.target.x >= 620 && plan.candidate.target.x <= 1160, 'target x outside legal aim zone');
  assert(plan.candidate.target.y >= 184 && plan.candidate.target.y <= 684, 'target y outside legal aim zone');
  assert(plan.candidate.weight >= 0.08 && plan.candidate.weight <= 1.36, 'weight outside legal range');
  return `${plan.candidate.intent} · +${plan.improvement.toFixed(2)} value · ${plan.candidatesTested} simulations`;
});

check('challenges: eight named puzzles are registered', () => {
  assert(CHALLENGES.length === 8, `found ${CHALLENGES.length}`);
  const double = CHALLENGES.find((c) => c.id === 'double-takeout');
  assert(double && double.title === 'Double takeout for the win', 'double takeout puzzle missing');
  assert(CHALLENGES.every((c) => c.par >= 1 && c.goal && Array.isArray(c.setup)), 'malformed challenge');
  return `${CHALLENGES.length} puzzles · ${double.title}`;
});

check('shot modes: cover, delivery, house and lab compose deterministic scenes', () => {
  const cover = buildShotScene('cover', 1);
  assert(cover.screen === 'match' && cover.phase === 'sliding', 'cover phase/screen wrong');
  assert(cover.match.end === 5 && cover.match.hammer === 'red', 'cover end/hammer wrong');
  assert(cover.match.scores.red === 4 && cover.match.scores.yellow === 3, 'cover totals wrong');
  assert(cover.sweep.trails.length > 300, 'cover frost trail too short');
  assert(cover.stones.some((s) => s.id === 'cover-r-slide' && Math.hypot(s.vx, s.vy) > 10), 'cover moving stone missing');
  assert(cover.banner.text.includes('hurry hard'), 'cover call banner missing');

  const delivery = buildShotScene('delivery', 1);
  assert(delivery.phase === 'charging' && delivery.delivery.charging, 'delivery is not a charged moment');
  assert(delivery.delivery.preview && delivery.delivery.preview.path.length > 10, 'delivery preview missing');
  assert(delivery.delivery.callMenu && delivery.delivery.callMenu.calls.length === 6, 'call menu missing');
  assert(delivery.delivery.meter >= 0.34 && delivery.delivery.meter < 0.68, 'meter not in draw zone');

  const house = buildShotScene('house', 1);
  assert(house.phase === 'measure' && house.measureInfo, 'house measure state missing');
  assert(house.match.scoring.result.points === 3 && house.match.scoring.result.team === 'red', 'house result not RED 3');
  assert(house.camera.targetName === 'measure', 'house camera not in measure close-up');
  assert(house.match.hammer === 'yellow', 'next hammer not moved to yellow');

  const lab = buildShotScene('lab', 1);
  assert(lab.screen === 'lab' && lab.lab, 'lab state missing');
  assert(CHALLENGES[lab.lab.challengeIndex].title === 'Double takeout for the win', 'lab challenge wrong');
  assert(lab.lab.markers.length === 3, 'lab rest markers missing');
  return 'cover, delivery, house and lab states verified';
});

check('module graph: every browser import resolves to a real export', () => {
  const report = auditModuleImports(new URL('../game/src', import.meta.url));
  assert(report.errors.length === 0, report.errors.join('; '));
  return `${report.files} modules · ${report.edges} edges · ${report.namedImports} named imports verified`;
});

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} checks passed${failed ? ` — ${failed} failed` : ''}`);
if (failed > 0) process.exitCode = 1;
