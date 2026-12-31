// AI skip: enumerates legal draws, guards, takeouts, freezes, raises and peels,
// simulates each with the real fixed-step physics, scores the resulting house
// with hammer/end/score context, then applies difficulty-scaled execution noise.
import { SHEET, DIFFICULTY, RULES, clamp, otherTeam, zoneAt } from './config.js';
import { RNG } from './rng.js';
import {
  simulateShot, snapshotWorld, meterForDistance, speedForMeter,
} from './physics.js';
import {
  isInHouse, isInFGZ, distanceFromButton, scoreEnd, applyFGZRestore, houseZone,
} from './rules.js';
import { buildCallMenu, callFromMenu } from './calls.js';

const RELEASE = Object.freeze({ x: SHEET.releaseX, y: SHEET.centerY });

function clampTarget(target) {
  return {
    x: clamp(target.x, 640, 1160),
    y: clamp(target.y, 186, 682),
  };
}

function distanceFromRelease(target) {
  return Math.hypot(target.x - RELEASE.x, target.y - RELEASE.y);
}

function drawWeightFor(target, bonus = 0) {
  return clamp(meterForDistance(distanceFromRelease(target)) + bonus, 0.46, 0.70);
}

function contactPointForFreeze(oppStone) {
  const dx = oppStone.x - RELEASE.x;
  const dy = oppStone.y - RELEASE.y;
  const d = Math.hypot(dx, dy) || 1;
  return {
    x: oppStone.x - (dx / d) * (SHEET.stoneR * 2 + 2),
    y: oppStone.y - (dy / d) * (SHEET.stoneR * 2 + 2),
  };
}

function pickAttackTargets(active, opp) {
  const inHouse = active.filter((s) => s.team === opp && isInHouse(s))
    .sort((a, b) => distanceFromButton(a) - distanceFromButton(b));
  const guards = active.filter((s) => s.team === opp && isInFGZ(s))
    .sort((a, b) => Math.abs(a.x - SHEET.farHogX) - Math.abs(b.x - SHEET.farHogX));
  const other = active.filter((s) => s.team === opp && !isInHouse(s) && !isInFGZ(s))
    .sort((a, b) => distanceFromButton(a) - distanceFromButton(b));
  const merged = [...inHouse, ...guards, ...other];
  const seen = new Set();
  return merged.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true))).slice(0, 2);
}

function generateCandidates({ stones, team, match, difficulty, baseMenu }) {
  const cfg = DIFFICULTY[difficulty] || DIFFICULTY.club;
  const opp = otherTeam(team);
  const active = stones.filter((s) => s.inplay);
  const hard = difficulty !== 'club';
  const worldClass = difficulty === 'worlds';
  const candidates = [];

  const add = (intent, target, weight, curlSign, sweep, options = {}) => {
    const base = callFromMenu(baseMenu, intent);
    const t = clampTarget(target);
    const callTarget = clampTarget(options.callTarget || target);
    const z = zoneAt(weight);
    const contact = options.contact !== undefined ? options.contact : base.contact;
    const label = options.label || base.label;
    const call = {
      ...base,
      label,
      target: callTarget,
      weightMeter: weight,
      weightZone: z.id,
      weightZoneLabel: z.label,
      targetStoneId: options.targetStoneId || null,
      rollTarget: options.rollTarget || null,
      contact,
      suggested: false,
    };
    candidates.push({
      intent, callId: intent, call,
      target: t,
      weight: clamp(weight, 0.08, 1.36),
      curlSign: curlSign >= 0 ? 1 : -1,
      sweep: clamp(sweep, 0, 1),
      mode: contact ? 'hit' : 'rest',
      targetStoneId: options.targetStoneId || null,
      rollTarget: options.rollTarget || null,
      label,
    });
  };

  // Draws: button plus the open quadrants of the house.
  const drawSpots = [
    { x: SHEET.houseCx, y: SHEET.houseCy },
    { x: SHEET.houseCx, y: SHEET.houseCy - 42 },
    { x: SHEET.houseCx, y: SHEET.houseCy + 42 },
    { x: SHEET.houseCx - 42, y: SHEET.houseCy },
    { x: SHEET.houseCx + 42, y: SHEET.houseCy },
    { x: SHEET.houseCx - 54, y: SHEET.houseCy - 48 },
    { x: SHEET.houseCx + 54, y: SHEET.houseCy + 48 },
    { x: SHEET.houseCx + 54, y: SHEET.houseCy - 48 },
  ];
  for (let i = 0; i < drawSpots.length; i++) {
    const spot = drawSpots[i];
    const baseW = drawWeightFor(spot, 0);
    const weights = [baseW];
    if (hard && i < 2) weights.push(baseW - 0.014, baseW + 0.014);
    for (const w of weights) {
      for (const curl of [-1, 1]) {
        for (const sw of cfg.searchSweep) {
          const dButton = Math.hypot(spot.x - SHEET.houseCx, spot.y - SHEET.houseCy);
          add('draw', spot, w, curl, sw, {
            label: dButton < 35 ? 'Draw to the button' : 'Draw to open ice',
          });
        }
      }
    }
  }

  // Guards: both corners, both wings and the centre guard.
  const guardSpots = [
    { x: SHEET.houseCx - 174, y: SHEET.houseCy - 142 },
    { x: SHEET.houseCx - 174, y: SHEET.houseCy + 142 },
    { x: SHEET.houseCx - 192, y: SHEET.houseCy },
  ];
  for (let gi = 0; gi < guardSpots.length; gi++) {
    const spot = guardSpots[gi];
    const baseW = clamp(drawWeightFor(spot, 0), 0.16, 0.32);
    const weights = (hard && gi < 2) ? [baseW, baseW + 0.022] : [baseW + 0.01];
    for (const w of weights) {
      for (const curl of [-1, 1]) {
        for (const sw of cfg.searchSweep) add('guard', spot, w, curl, sw);
      }
    }
  }

  // Hit and roll: every useful opponent target, cut at several aim offsets.
  const attackTargets = pickAttackTargets(active, opp);
  const hitOffsets = worldClass ? [-11, 0, 11] : hard ? [-9, 0, 9] : [-9, 9];
  const hitSweeps = [0];
  for (const target of attackTargets) {
    const inHouseTarget = isInHouse(target);
    const guardTarget = isInFGZ(target);
    const dx = target.x - RELEASE.x;
    const dy = target.y - RELEASE.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    const weights = guardTarget ? [1.04, 1.16] : inHouseTarget ? [0.86, 0.95] : [0.98, 1.08];
    const label = inHouseTarget ? 'Hit and roll' : guardTarget ? 'Hit the guard' : 'Hit and roll';
    for (const off of hitOffsets) {
      const aim = { x: target.x + px * off, y: target.y + py * off };
      for (const w of weights) {
        for (const curl of [-1, 1]) {
          for (const sw of hitSweeps) {
            add('hitroll', aim, w, curl, sw, {
              callTarget: { x: target.x, y: target.y },
              targetStoneId: target.id, contact: true, label,
            });
          }
        }
      }
    }
  }

  // Freezes against the closest opposing house stones.
  const freezeTargets = active.filter((s) => s.team === opp && isInHouse(s))
    .sort((a, b) => distanceFromButton(a) - distanceFromButton(b)).slice(0, 2);
  const freezeOffsets = [-7, 7];
  for (const target of freezeTargets) {
    const rest = contactPointForFreeze(target);
    const baseW = clamp(drawWeightFor(rest, 0.008), 0.50, 0.67);
    const weights = hard ? [baseW - 0.012, baseW + 0.012] : [baseW];
    const dx = rest.x - RELEASE.x;
    const dy = rest.y - RELEASE.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    for (const off of freezeOffsets) {
      const aim = { x: rest.x + px * off, y: rest.y + py * off };
      for (const w of weights) {
        for (const curl of [-1, 1]) {
          for (const sw of cfg.searchSweep) {
            add('freeze', aim, w, curl, sw, {
              callTarget: rest, targetStoneId: target.id, contact: false, label: 'Freeze to shot stone',
            });
          }
        }
      }
    }
  }

  // Raises: carry a friendly stone outside the house toward the button.
  const raiseTargets = active.filter((s) => s.team === team)
    .sort((a, b) => {
      const ao = isInHouse(a) ? 1 : 0;
      const bo = isInHouse(b) ? 1 : 0;
      if (ao !== bo) return ao - bo;
      return distanceFromButton(a) - distanceFromButton(b);
    }).slice(0, 2);
  const raiseOffsets = hard ? [-8, 0, 8] : [-7, 7];
  for (const target of raiseTargets) {
    const dx = target.x - RELEASE.x;
    const dy = target.y - RELEASE.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    const weights = [0.86, 0.96];
    for (const off of raiseOffsets) {
      const aim = { x: target.x + px * off, y: target.y + py * off };
      for (const w of weights) {
        for (const curl of [-1, 1]) {
          add('raise', aim, w, curl, 0, {
            callTarget: { x: target.x, y: target.y },
            targetStoneId: target.id, contact: true,
            label: 'Raise your own stone',
          });
        }
      }
    }
  }

  // Peels: clear opposing free guard zone stones at peel weight.
  const peelTargets = active.filter((s) => s.team === opp && isInFGZ(s)).slice(0, 2);
  for (const target of peelTargets) {
    const dx = target.x - RELEASE.x;
    const dy = target.y - RELEASE.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    for (const off of raiseOffsets) {
      const aim = { x: target.x + px * off, y: target.y + py * off };
      for (const w of [1.10, 1.22]) {
        for (const curl of [-1, 1]) {
          add('peel', aim, w, curl, 0, {
            callTarget: { x: target.x, y: target.y },
            targetStoneId: target.id, contact: true, label: 'Peel the guard',
          });
        }
      }
    }
  }

  return candidates;
}

// The house evaluation balances points, shot stone, proximity, guards, the
// hammer, end number and score differential.
export function evaluateHouse(stones, team, context = {}) {
  const opp = otherTeam(team);
  const active = stones.filter((s) => s.inplay);
  const result = scoreEnd(stones);
  const ownCount = result.team === team ? result.points : 0;
  const oppCount = result.team === opp ? result.points : 0;
  const ownHouse = active.filter((s) => s.team === team && isInHouse(s))
    .sort((a, b) => distanceFromButton(a) - distanceFromButton(b));
  const oppHouse = active.filter((s) => s.team === opp && isInHouse(s))
    .sort((a, b) => distanceFromButton(a) - distanceFromButton(b));
  const ownGuards = active.filter((s) => s.team === team && isInFGZ(s));
  const oppGuards = active.filter((s) => s.team === opp && isInFGZ(s));
  const ownShot = result.shotTeam === team;
  const oppShot = result.shotTeam === opp;
  const myBest = ownHouse.length ? distanceFromButton(ownHouse[0]) : Infinity;
  const oppBest = oppHouse.length ? distanceFromButton(oppHouse[0]) : Infinity;
  const reg = context.regulationEnds || context.ends || 6;
  const end = context.end || 1;
  const progress = clamp((end - 1) / Math.max(1, reg - 1), 0, 1);
  const finalEnd = end >= reg;
  const scores = context.scores || { red: 0, yellow: 0 };
  const diff = context.scoreDiff !== undefined ? context.scoreDiff : ((scores[team] || 0) - (scores[opp] || 0));
  const hasHammer = context.hammer === team;
  const importance = 0.76 + 0.48 * progress;

  let value = (ownCount * 2.35 - oppCount * 2.05) * importance;
  if (ownShot) value += 1.35;
  else if (oppShot) value -= 1.0;

  if (ownHouse.length) value += 0.70 * (1 - clamp(myBest / SHEET.houseR, 0, 1));
  else if (oppHouse.length) value -= 0.34 * (1 - clamp(oppBest / SHEET.houseR, 0, 1));

  value += Math.min(2, ownGuards.length) * 0.16;
  value -= Math.min(2, oppGuards.length) * 0.10;
  const centreGuardFactor = (g) => 1 - clamp(Math.abs(g.y - SHEET.centerY) / 190, 0, 1);
  if (ownShot && ownGuards.length) value += 0.34 * Math.max(...ownGuards.map(centreGuardFactor));
  if (oppShot && oppGuards.length) value -= 0.30 * Math.max(...oppGuards.map(centreGuardFactor));
  value += Math.min(6, active.filter((s) => s.team === team).length) * 0.02;

  if (hasHammer) {
    value += Math.max(0, ownCount - 1) * 0.28 * (0.45 + 0.55 * progress);
    if (finalEnd && diff > 0 && result.blank) value += 0.90;
    if (finalEnd && diff > 0 && ownCount === 1) value += 0.20;
    if (finalEnd && diff < 0) value += Math.min(3, ownCount) * 0.18;
  } else {
    if (ownCount > 0) value += ownCount * 0.42;
    if (progress > 0.55 && diff >= 0 && result.blank) value += 0.62 * progress;
    if (finalEnd && diff > 0 && oppCount === 0) value += 0.45;
  }
  if (ownCount === 0 && oppCount === 0) value += 0.10;

  return {
    total: value, ownCount, oppCount, shotTeam: result.shotTeam,
    blank: result.blank, ownBest: Number.isFinite(myBest) ? myBest : null,
    oppBest: Number.isFinite(oppBest) ? oppBest : null,
    ownGuards: ownGuards.length, oppGuards: oppGuards.length,
    ownInHouse: ownHouse.length, oppInHouse: oppHouse.length,
    hammer: hasHammer, end, regulationEnds: reg, scoreDiff: diff,
    zone: result.shotStone ? houseZone(result.shotStone) : 'out',
  };
}

function candidateShot(team, cand) {
  return {
    team, target: cand.target, weight: cand.weight,
    curlSign: cand.curlSign, sweep: cand.sweep, mode: cand.mode,
    callId: cand.callId,
  };
}

function evaluateCandidate({ snapshot, team, candidate, ctx }) {
  const shot = candidateShot(team, candidate);
  const sim = simulateShot(snapshot, shot, { deliveredId: 'ai-preview' });
  let finalStones = sim.stones;
  let fgzRestored = false;
  if (ctx.deliveredBefore < RULES.freeGuardCount) {
    const restored = applyFGZRestore({
      preSnapshot: snapshot, finalStones, shooterTeam: team, deliveredBefore: ctx.deliveredBefore,
    });
    if (restored.restored) {
      finalStones = restored.stones;
      fgzRestored = true;
    }
  }
  const evalResult = evaluateHouse(finalStones, team, ctx);
  const penalty = fgzRestored ? 0.95 : 0;
  const delivered = sim.delivered;
  const hogRemoved = Boolean(delivered && delivered.removedReason === 'hog');
  const value = evalResult.total - penalty;
  return {
    candidate, value, evaluation: { ...evalResult, total: value, rawTotal: evalResult.total },
    fgzRestored, hogRemoved, finalStones,
    finalScore: scoreEnd(finalStones),
  };
}

export function searchAIShot(options) {
  const {
    stones, team, match = null, difficulty = 'club', rng = null,
    deliveredBefore: deliveredOverride = null,
  } = options;
  const cfg = DIFFICULTY[difficulty] || DIFFICULTY.club;
  const rngLocal = rng || new RNG((match && match.id ? match.id.length : 7) * 977 + stones.length * 31 + 5);
  const snapshot = snapshotWorld(stones);
  const deliveredBefore = deliveredOverride !== null ? deliveredOverride : (match && Number.isFinite(match.delivered) ? match.delivered : 0);
  const ctx = {
    deliveredBefore,
    end: match ? match.end : 1,
    regulationEnds: match ? match.ends : 6,
    scores: match ? match.scores : { red: 0, yellow: 0 },
    hammer: match ? match.hammer : team,
  };
  const before = evaluateHouse(snapshot, team, ctx);
  const menu = buildCallMenu({ stones: snapshot, team, match, delivered: deliveredBefore });
  const candidates = generateCandidates({ stones: snapshot, team, match, difficulty, baseMenu: menu });
  const graded = [];
  for (const cand of candidates) {
    const result = evaluateCandidate({ snapshot, team, candidate: cand, ctx });
    graded.push(result);
  }
  graded.sort((a, b) => b.value - a.value);

  // Club and Provincial skips occasionally see a lower-ranked plan; Worlds
  // always takes the top simulated option.
  const ranked = graded.slice();
  const selectionNoise = difficulty === 'club' ? 0.44 : difficulty === 'provincial' ? 0.16 : 0.0;
  if (selectionNoise > 0) {
    for (const g of ranked) g.selectionValue = g.value + rngLocal.gaussian() * selectionNoise;
    ranked.sort((a, b) => b.selectionValue - a.selectionValue);
  }
  let pickIndex = 0;
  if (difficulty === 'club') {
    if (rngLocal.chance(cfg.blunderChance)) {
      pickIndex = Math.min(ranked.length - 1, 4 + Math.floor(rngLocal.next() * Math.max(1, Math.min(8, ranked.length - 4))));
    } else {
      pickIndex = Math.min(ranked.length - 1, Math.floor(Math.pow(rngLocal.next(), 1.5) * Math.min(cfg.topChoices, ranked.length)));
    }
  } else if (difficulty === 'provincial') {
    pickIndex = Math.min(ranked.length - 1, Math.floor(rngLocal.next() * Math.min(cfg.topChoices, ranked.length)));
  }
  const chosen = ranked[pickIndex] || graded[0];
  return {
    candidate: chosen.candidate,
    evaluation: chosen.evaluation,
    idealEvaluation: graded[0] ? graded[0].evaluation : chosen.evaluation,
    before,
    improvement: chosen.value - before.total,
    bestImprovement: graded[0] ? graded[0].value - before.total : 0,
    candidatesTested: graded.length,
    fgzPlanned: chosen.fgzRestored,
    top: graded.slice(0, 8).map((g) => ({
      intent: g.candidate.intent, label: g.candidate.label,
      value: g.value, ownCount: g.evaluation.ownCount, oppCount: g.evaluation.oppCount,
      weight: g.candidate.weight, curlSign: g.candidate.curlSign, sweep: g.candidate.sweep,
    })),
  };
}

// Apply difficulty noise at delivery time. The call remains the AI's intended
// plan while the broom target and meter receive execution error.
export function applyExecutionError(plan, difficulty = 'club', rng = new RNG(1234)) {
  const cfg = DIFFICULTY[difficulty] || DIFFICULTY.club;
  const base = plan.candidate || plan;
  const ax = rng.gaussian() * cfg.aimNoise;
  const ay = rng.gaussian() * cfg.aimNoise;
  const aw = rng.gaussian() * cfg.weightNoise;
  const swErr = rng.gaussian() * cfg.sweepNoise;
  const target = clampTarget({ x: base.target.x + ax, y: base.target.y + ay });
  const weight = clamp(base.weight + aw, 0.12, 1.35);
  const sweep = clamp(base.sweep + swErr, 0, 1);
  const call = { ...base.call, target: { ...base.call.target } };
  return {
    ...base,
    target,
    weight,
    sweep,
    call,
    visualCall: { ...base.call, target: { ...target }, weightMeter: weight, weightZone: zoneAt(weight).id, weightZoneLabel: zoneAt(weight).label },
    execution: { aimX: ax, aimY: ay, weight: aw, sweep: swErr },
    ideal: base,
  };
}

export function describeAISearch(plan) {
  if (!plan) return '';
  const c = plan.candidate || plan;
  const e = plan.evaluation || {};
  return `${c.label} · ${c.curlSign > 0 ? 'in-turn' : 'out-turn'} · ${(searchWeightLabel(c.weight))} · ${c.sweep > 0.1 ? 'planned sweep' : 'no sweep'}`;
}

function searchWeightLabel(meter) {
  const z = zoneAt(meter);
  return z.label.charAt(0) + z.label.slice(1).toLowerCase();
}

export function weightForAICandidate(weight) {
  return speedForMeter(weight);
}
