// Tactical calls, suggested shots, broom targets, weight hints and shot grading.
// Pure logic: the menu is computed from the house, then shared by humans and AI.
import { SHEET, TEAMS, WEIGHT, zoneAt, clamp, otherTeam } from './config.js';
import {
  isInHouse, isInFGZ, distanceFromButton, scoreEnd, houseStoneOrder,
} from './rules.js';
import { meterForDistance, speedForMeter } from './physics.js';

export const CALL_ORDER = ['draw', 'guard', 'hitroll', 'peel', 'freeze', 'raise'];

export const CALL_META = Object.freeze({
  draw: {
    id: 'draw', key: 1, short: 'DRAW', label: 'Draw to the button', type: 'draw',
    blurb: 'Curl onto the four-foot.', help: 'A weight-controlled draw to score or build the house.',
  },
  guard: {
    id: 'guard', key: 2, short: 'GUARD', label: 'Corner guard', type: 'draw',
    blurb: 'Set a protector in front of the house.', help: 'A light stone between the hog line and tee, outside the house.',
  },
  hitroll: {
    id: 'hitroll', key: 3, short: 'HIT+ROLL', label: 'Hit and roll', type: 'takeout',
    blurb: 'Remove a counting stone and hide behind cover.', help: 'Takeout weight with a controlled roll to a safer spot.',
  },
  peel: {
    id: 'peel', key: 4, short: 'PEEL', label: 'Peel', type: 'takeout',
    blurb: 'Blast a guard out of play.', help: 'Heavy weight removes a guard or open stone, clearing the house.',
  },
  freeze: {
    id: 'freeze', key: 5, short: 'FREEZE', label: 'Freeze', type: 'draw',
    blurb: 'Stop stone-on-stone at the house.', help: 'A soft draw that kisses the shot stone and stops dead.',
  },
  raise: {
    id: 'raise', key: 6, short: 'RAISE', label: 'Raise', type: 'takeout',
    blurb: 'Drive your own stone into the house.', help: 'Hit a friendly stone to carry it into a counting position.',
  },
});

const RELEASE = Object.freeze({ x: SHEET.releaseX, y: SHEET.centerY });

function clampAim(point) {
  return {
    x: clamp(point.x, 620, 1160),
    y: clamp(point.y, 184, 684),
  };
}

function unitFromRelease(point) {
  const dx = point.x - RELEASE.x;
  const dy = point.y - RELEASE.y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: dx / d, y: dy / d, d };
}

function openHouseSpot(stones, prefer = 'center') {
  const spots = [
    { x: SHEET.houseCx, y: SHEET.houseCy }, { x: SHEET.houseCx, y: SHEET.houseCy - 42 },
    { x: SHEET.houseCx, y: SHEET.houseCy + 42 }, { x: SHEET.houseCx + 42, y: SHEET.houseCy },
    { x: SHEET.houseCx - 42, y: SHEET.houseCy }, { x: SHEET.houseCx - 55, y: SHEET.houseCy - 55 },
    { x: SHEET.houseCx + 55, y: SHEET.houseCy - 55 }, { x: SHEET.houseCx + 55, y: SHEET.houseCy + 55 },
    { x: SHEET.houseCx - 55, y: SHEET.houseCy + 55 }, { x: SHEET.houseCx - 82, y: SHEET.houseCy },
    { x: SHEET.houseCx + 82, y: SHEET.houseCy }, { x: SHEET.houseCx, y: SHEET.houseCy - 82 },
    { x: SHEET.houseCx, y: SHEET.houseCy + 82 },
  ];
  let best = spots[0];
  let bestScore = -Infinity;
  for (const s of spots) {
    let minD = 999;
    for (const st of stones) {
      if (!st.inplay) continue;
      minD = Math.min(minD, Math.hypot(st.x - s.x, st.y - s.y));
    }
    const clear = minD > SHEET.stoneR * 2 + 3;
    const centerBias = (s.x === SHEET.houseCx && s.y === SHEET.houseCy && prefer === 'center') ? 18 : 0;
    const score = (clear ? 100 : minD) + centerBias - Math.hypot(s.x - SHEET.houseCx, s.y - SHEET.houseCy) * 0.08;
    if (score > bestScore) { bestScore = score; best = s; }
  }
  return { x: best.x, y: best.y };
}

function bestGuardSpot(stones) {
  const corners = [
    { x: SHEET.houseCx - 174, y: SHEET.houseCy - 142 },
    { x: SHEET.houseCx - 174, y: SHEET.houseCy + 142 },
    { x: SHEET.houseCx - 142, y: SHEET.houseCy - 82 },
    { x: SHEET.houseCx - 142, y: SHEET.houseCy + 82 },
    { x: SHEET.houseCx - 192, y: SHEET.houseCy },
  ];
  let best = corners[0];
  let bestScore = -Infinity;
  for (let i = 0; i < corners.length; i++) {
    const c = corners[i];
    let minD = 999;
    for (const s of stones) {
      if (!s.inplay) continue;
      minD = Math.min(minD, Math.hypot(s.x - c.x, s.y - c.y));
    }
    const score = minD - i * 6;
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best;
}

function weightHintForTarget(target, bonus = 0) {
  const d = Math.hypot(target.x - RELEASE.x, target.y - RELEASE.y);
  return clamp(meterForDistance(d) + bonus, WEIGHT.min, WEIGHT.max);
}

function rollSpotFor(target, stones) {
  const dx = target.x - SHEET.houseCx;
  const dy = target.y - SHEET.houseCy;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  const side = dx >= 0 ? 1 : -1;
  const options = [
    { x: target.x + px * 46 * side, y: target.y + py * 46 * side },
    { x: target.x - px * 46 * side, y: target.y - py * 46 * side },
    { x: target.x + 34, y: target.y + 38 },
    { x: target.x - 34, y: target.y - 38 },
  ];
  for (const o of options) {
    const d = Math.hypot(o.x - SHEET.houseCx, o.y - SHEET.houseCy);
    if (d <= SHEET.houseR - 12) return { x: o.x, y: o.y };
  }
  return openHouseSpot(stones);
}

function makeCall(id, ctx, overrides = {}) {
  const meta = CALL_META[id];
  const call = {
    ...meta,
    target: { x: SHEET.houseCx, y: SHEET.houseCy },
    weightMeter: WEIGHT.drawMeter,
    weightZone: 'draw',
    weightZoneLabel: 'DRAW',
    contact: false,
    targetStoneId: null,
    rollTarget: null,
    available: true,
    suggested: false,
    reason: meta.blurb,
    ...overrides,
  };
  call.weightMeter = clamp(call.weightMeter, WEIGHT.min, WEIGHT.max);
  const z = zoneAt(call.weightMeter);
  call.weightZone = z.id;
  call.weightZoneLabel = z.label;
  call.target = clampAim(call.target);
  if (call.rollTarget) call.rollTarget = clampAim(call.rollTarget);
  return call;
}

function chooseTargetStone(context, team) {
  const opp = otherTeam(team);
  const active = context.stones.filter((s) => s.inplay);
  const oppInHouse = active.filter((s) => s.team === opp && isInHouse(s))
    .sort((a, b) => distanceFromButton(a) - distanceFromButton(b));
  if (oppInHouse.length) return oppInHouse[0];
  const oppGuards = active.filter((s) => s.team === opp && isInFGZ(s))
    .sort((a, b) => Math.abs(b.x - SHEET.houseCx) - Math.abs(a.x - SHEET.houseCx));
  if (oppGuards.length) return oppGuards[0];
  const oppAny = active.filter((s) => s.team === opp)
    .sort((a, b) => distanceFromButton(a) - distanceFromButton(b));
  return oppAny[0] || null;
}

function buildSuggestedCall(ctx) {
  const { stones, team } = ctx;
  const opp = otherTeam(team);
  const active = stones.filter((s) => s.inplay);
  const result = scoreEnd(stones);
  const ownCount = result.team === team ? result.points : 0;
  const oppCount = result.team === opp ? result.points : 0;
  const ownIn = active.filter((s) => s.team === team && isInHouse(s)).sort((a, b) => distanceFromButton(a) - distanceFromButton(b));
  const oppIn = active.filter((s) => s.team === opp && isInHouse(s)).sort((a, b) => distanceFromButton(a) - distanceFromButton(b));
  const oppGuards = active.filter((s) => s.team === opp && isInFGZ(s));
  const ownGuards = active.filter((s) => s.team === team && isInFGZ(s));
  const match = ctx.match || {};
  const ends = match.ends || 6;
  const end = match.end || 1;
  const delivered = (match.deliveredBy ? (match.deliveredBy.red + match.deliveredBy.yellow) : (ctx.delivered || 0));
  const late = end >= ends - 1;
  const finalEnd = end >= ends;
  const diff = match.scores ? (match.scores[team] - match.scores[opp]) : 0;
  const hammer = match.hammer === team;
  let id = 'draw';

  if (finalEnd && !hammer && diff > 0 && oppGuards.length > 0) {
    id = 'peel';
  } else if (finalEnd && !hammer && diff > 0 && oppIn.length > 0) {
    id = 'hitroll';
  } else if (ownCount >= 2) {
    id = (late || delivered >= 10) ? 'guard' : 'draw';
  } else if (ownCount === 1) {
    if (oppIn.length === 0) id = (late) ? 'guard' : 'draw';
    else if (ownIn[0] && ownIn[0].dist > 78) id = 'draw';
    else if (ownGuards.length === 0) id = 'guard';
    else id = 'freeze';
  } else if (oppCount >= 2) {
    id = 'hitroll';
  } else if (oppCount === 1) {
    if (oppIn[0] && oppIn[0].dist < 46 && ownIn.length > 0) id = 'freeze';
    else if (oppGuards.length > 0 && late && !hammer) id = 'peel';
    else id = 'hitroll';
  } else {
    if (delivered >= 3 && delivered <= 9 && ownGuards.length === 0) id = 'guard';
    else id = 'draw';
  }
  return { id, ownCount, oppCount, ownIn, oppIn, oppGuards, ownGuards, late, finalEnd, diff, hammer, delivered };
}

export function callReason(id, info, team) {
  if (id === 'draw') return info.ownCount > 0 ? 'Add a second counter and build a big end.' : 'Apply pressure with a stone on the four-foot.';
  if (id === 'guard') return info.ownCount > 0 ? 'Protect the counting stone with a corner guard.' : 'Build cover before the next draw.';
  if (id === 'hitroll') return 'Remove the counting stone and roll behind cover.';
  if (id === 'peel') return 'Take the guard out and open the house.';
  if (id === 'freeze') return 'Nestle onto the shot stone to steal or protect.';
  if (id === 'raise') return 'Use your own stone as a moving target.';
  return CALL_META[id].help;
}

export function buildCallMenu(context, options = {}) {
  const stones = context.stones.filter((s) => s.inplay);
  const team = context.team;
  const opp = otherTeam(team);
  const info = buildSuggestedCall({ ...context, stones });
  const active = stones;
  const calls = [];

  // 1 — Draw to the button, or the most open four-foot spot if the button is occupied.
  {
    const buttonClear = active.every((s) => Math.hypot(s.x - SHEET.houseCx, s.y - SHEET.houseCy) > SHEET.stoneR * 2 + 4);
    const spot = buttonClear ? { x: SHEET.houseCx, y: SHEET.houseCy } : openHouseSpot(active);
    const target = clampAim(spot);
    const hint = clamp(weightHintForTarget(target, 0), 0.50, 0.64);
    const label = buttonClear ? 'Draw to the button' : 'Draw to the open four-foot';
    calls.push(makeCall('draw', context, {
      label, target, weightMeter: hint, contact: false,
      description: buttonClear ? 'Broom on the button; stop in the white.' : 'Button occupied — draw to the open side.',
    }));
  }

  // 2 — Corner guard.
  {
    const target = clampAim(bestGuardSpot(active));
    const hint = clamp(weightHintForTarget(target, 0), 0.16, 0.30);
    calls.push(makeCall('guard', context, {
      target, weightMeter: hint, contact: false,
      description: 'Broom in the free guard zone; let the stone finish short of the house.',
    }));
  }

  // 3 — Hit and roll.
  {
    const targetStone = chooseTargetStone(context, team);
    if (targetStone) {
      const rollTarget = rollSpotFor(targetStone, active);
      calls.push(makeCall('hitroll', context, {
        target: { x: targetStone.x, y: targetStone.y },
        weightMeter: 0.90, contact: true, targetStoneId: targetStone.id, rollTarget,
        description: targetStone.team === opp ? 'Hit the counting stone and roll behind the cover.' : 'Make a firm hit and roll to the open side.',
      }));
    } else {
      calls.push(makeCall('hitroll', context, {
        target: { x: SHEET.houseCx - 20, y: SHEET.houseCy }, weightMeter: 0.90, contact: true,
        description: 'No opposing stone yet — firm weight through the house.',
      }));
    }
  }

  // 4 — Peel the guard (or peel the nearest open stone).
  {
    const guard = active.filter((s) => s.team === opp && isInFGZ(s))
      .sort((a, b) => Math.abs(a.x - SHEET.houseCx) - Math.abs(b.x - SHEET.houseCx))[0];
    const targetStone = guard || chooseTargetStone(context, team);
    if (targetStone) {
      calls.push(makeCall('peel', context, {
        label: guard ? 'Peel the guard' : 'Peel',
        target: { x: targetStone.x, y: targetStone.y },
        weightMeter: guard ? 1.20 : 1.12, contact: true, targetStoneId: targetStone.id,
        description: guard ? 'Heavy weight through the guard, out of play.' : 'Firm takeout weight through the house.',
      }));
    } else {
      calls.push(makeCall('peel', context, { weightMeter: 1.16, contact: true, description: 'Blast through the house at peel weight.' }));
    }
  }

  // 5 — Freeze onto the shot stone.
  {
    const targetStone = active.filter((s) => s.team === opp && isInHouse(s))
      .sort((a, b) => distanceFromButton(a) - distanceFromButton(b))[0];
    if (targetStone) {
      const u = unitFromRelease(targetStone);
      const rest = clampAim({ x: targetStone.x - u.x * (SHEET.stoneR * 2 + 3), y: targetStone.y - u.y * (SHEET.stoneR * 2 + 3) });
      const hint = clamp(weightHintForTarget(rest, 0.012), 0.50, 0.66);
      calls.push(makeCall('freeze', context, {
        target: rest, weightMeter: hint, contact: false, targetStoneId: targetStone.id,
        label: targetStone.team === opp ? 'Freeze to shot stone' : 'Freeze',
        description: 'Soft draw; stop stone-on-stone against the shot rock.',
      }));
    } else {
      calls.push(makeCall('freeze', context, {
        target: openHouseSpot(active), weightMeter: 0.56, contact: false,
        description: 'No enemy stone in the house — draw softly to the four-foot.',
      }));
    }
  }

  // 6 — Raise a friendly stone.
  {
    const own = active.filter((s) => s.team === team);
    const outside = own.filter((s) => !isInHouse(s)).sort((a, b) => distanceFromButton(a) - distanceFromButton(b));
    const inside = own.filter((s) => isInHouse(s)).sort((a, b) => distanceFromButton(b) - distanceFromButton(a));
    const targetStone = outside[0] || inside[0] || null;
    if (targetStone) {
      calls.push(makeCall('raise', context, {
        target: { x: targetStone.x, y: targetStone.y },
        weightMeter: targetStone.x < SHEET.houseCx - SHEET.houseR ? 0.92 : 0.98,
        contact: true, targetStoneId: targetStone.id,
        label: targetStone.y < SHEET.centerY - 60 || targetStone.y > SHEET.centerY + 60 ? 'Raise your own stone' : 'Raise',
        description: 'Hit the back of your stone and carry it into the house.',
      }));
    } else {
      calls.push(makeCall('raise', context, {
        target: openHouseSpot(active), weightMeter: 0.96, contact: false,
        description: 'No friendly stone to raise — firm weight through the house.',
      }));
    }
  }

  const suggestedId = options.preferred || info.id;
  for (const c of calls) {
    c.suggested = c.id === suggestedId;
    c.reason = c.suggested ? callReason(c.id, info, team) : c.blurb;
  }
  calls.sort((a, b) => a.key - b.key);
  return { calls, suggestedId, info };
}

export function callFromMenu(menu, id) {
  return menu.calls.find((c) => c.id === id) || menu.calls[0];
}

export function callSummary(call) {
  if (!call) return 'Awaiting call';
  return `${call.label} — ${call.weightZoneLabel} zone`;
}

export function callTypeForGrade(call) {
  return call ? call.type : 'draw';
}

export function makeLabCall(menu, challenge) {
  const preferred = challenge && challenge.startCall;
  if (preferred && menu.calls.some((c) => c.id === preferred)) {
    const picked = callFromMenu(menu, preferred);
    picked.suggested = true;
    return picked;
  }
  return callFromMenu(menu, menu.suggestedId);
}

// Grade a settled shot against the called plan and the pre-shot snapshot.
export function gradeShot({
  call, preSnapshot, postStones, deliveredId, deliveredBefore = 0,
  fgzRestored = false, hogRemoved = false, events = [],
}) {
  const base = {
    callId: call ? call.id : 'draw',
    type: call ? call.type : 'draw',
    isDraw: call ? call.type === 'draw' : true,
    isTakeout: call ? (call.id === 'hitroll' || call.id === 'peel') : false,
  };
  if (!call) return { ...base, grade: 'missed', label: 'Missed', score: 0, reason: 'No call recorded' };
  if (fgzRestored) {
    return { ...base, grade: 'missed', label: 'Missed', score: 0, reason: 'Free guard zone — stone restored' };
  }
  if (hogRemoved) {
    return { ...base, grade: 'missed', label: 'Missed', score: 0, reason: 'Hog line violation' };
  }
  const byId = new Map(postStones.map((s) => [s.id, s]));
  const shooter = byId.get(deliveredId);
  const preTarget = call.targetStoneId ? preSnapshot.find((s) => s.id === call.targetStoneId) : null;
  const postTarget = call.targetStoneId ? byId.get(call.targetStoneId) : null;
  const targetMoved = preTarget && postTarget ? Math.hypot(postTarget.x - preTarget.x, postTarget.y - preTarget.y) : 0;
  const targetRemoved = Boolean(preTarget && (!postTarget || !postTarget.inplay));
  const targetGone = targetRemoved;
  const shooterInPlay = Boolean(shooter && shooter.inplay);
  const shooterInHouse = Boolean(shooter && shooter.inplay && isInHouse(shooter));
  const callPoint = call.target || { x: SHEET.houseCx, y: SHEET.houseCy };
  let grade = 'missed';
  let score = 0;
  let reason = '';

  if (call.id === 'draw') {
    if (!shooterInPlay) {
      reason = shooter && shooter.removedReason === 'backline' ? 'Too heavy — through the back line' : 'Stone did not finish in play';
    } else {
      const d = Math.hypot(shooter.x - callPoint.x, shooter.y - callPoint.y);
      const buttonD = distanceFromButton(shooter);
      if (shooterInHouse && (d <= 44 || buttonD <= 30)) { grade = 'made'; score = 1; reason = 'On the broom — weights paid.'; }
      else if (shooterInHouse && d <= 78) { grade = 'half'; score = 0.5; reason = 'Weight is close; line leaked off the broom.'; }
      else if (shooterInHouse) { grade = 'half'; score = 0.5; reason = 'In the house, but not the called shot.'; }
      else { reason = 'Short of the house — weight came up light.'; }
    }
  } else if (call.id === 'guard') {
    if (!shooterInPlay) reason = 'Guard ran out of play';
    else if (isInFGZ(shooter)) {
      const d = Math.hypot(shooter.x - callPoint.x, shooter.y - callPoint.y);
      if (d <= 52) { grade = 'made'; score = 1; reason = 'Guard set on the broom.'; }
      else if (d <= 92) { grade = 'half'; score = 0.5; reason = 'Guard is in the zone, slightly off target.'; }
      else reason = 'Guard drifted too far from the called line.';
    } else reason = shooterInHouse ? 'Too heavy — carried into the house' : 'Not in the free guard zone';
  } else if (call.id === 'hitroll') {
    if (!preTarget) {
      if (shooterInHouse && targetMoved) { grade = 'made'; score = 1; reason = 'Firm hit into the house.'; }
      else if (shooterInHouse) { grade = 'half'; score = 0.5; reason = 'Reached the house at hit weight.'; }
      else reason = 'Did not reach the house.';
    } else if (targetGone && shooterInPlay) {
      const rollDist = call.rollTarget ? Math.hypot(shooter.x - call.rollTarget.x, shooter.y - call.rollTarget.y) : 0;
      if (shooterInHouse || rollDist <= 78) { grade = 'made'; score = 1; reason = 'Target moved and the shooter rolled into cover.'; }
      else { grade = 'half'; score = 0.5; reason = 'Takeout made, but the roll ran out of the house.'; }
    } else if (shooterInPlay && (targetMoved > 42 || shooterInHouse)) {
      grade = 'half'; score = 0.5; reason = 'Made contact, but the target stayed in play.';
    } else if (targetMoved > 20) {
      grade = 'half'; score = 0.5; reason = 'Target moved, shooter was lost.';
    } else reason = 'Missed the target stone';
  } else if (call.id === 'peel') {
    if (targetGone) { grade = 'made'; score = 1; reason = shooterInPlay ? 'Guard peeled clean out of play.' : 'Guard peeled out, shooter followed through.'; }
    else if (shooterInPlay && targetMoved > 34) { grade = 'half'; score = 0.5; reason = 'Moved the guard, but did not clear it.'; }
    else if (targetMoved > 12) { grade = 'half'; score = 0.5; reason = 'Glancing peel — guard remains in play.'; }
    else reason = 'Peel missed the guard';
  } else if (call.id === 'freeze') {
    if (shooterInPlay && shooterInHouse && preTarget && postTarget) {
      const gap = Math.hypot(shooter.x - postTarget.x, shooter.y - postTarget.y);
      if (!postTarget.inplay) reason = 'Target was knocked out — no freeze';
      else if (gap <= SHEET.stoneR * 2 + 16) { grade = 'made'; score = 1; reason = 'Frozen onto the shot stone.'; }
      else if (gap <= SHEET.stoneR * 2 + 44) { grade = 'half'; score = 0.5; reason = 'Close freeze, small gap left.'; }
      else reason = 'Stopped short or wide of the freeze.';
    } else if (shooterInHouse) { grade = 'half'; score = 0.5; reason = 'In the four-foot, but no freeze.'; }
    else reason = 'Freeze did not reach the house';
  } else if (call.id === 'raise') {
    if (preTarget && postTarget) {
      const before = distanceFromButton(preTarget);
      const after = postTarget.inplay ? distanceFromButton(postTarget) : 999;
      if (postTarget.inplay && after <= before - 26) { grade = 'made'; score = 1; reason = 'Raised your stone into a better spot.'; }
      else if (postTarget.inplay && after <= before - 9) { grade = 'half'; score = 0.5; reason = 'Nudged it closer, not quite in.'; }
      else if (!postTarget.inplay) reason = 'Raised stone ran out of play';
      else reason = 'Did not move the target enough';
    } else {
      if (shooterInHouse) { grade = 'made'; score = 1; reason = 'No stone to raise — firm draw to the house.'; }
      else if (shooterInPlay) { grade = 'half'; score = 0.5; reason = 'Weight was in the right area.'; }
      else reason = 'Raise missed the house';
    }
  }
  const label = grade === 'made' ? 'Made it' : grade === 'half' ? 'Half' : 'Missed';
  return { ...base, grade, label, score, reason };
}
