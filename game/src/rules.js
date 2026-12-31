// Pure curling rules: free guard zone, hog line, house membership, scoring,
// measure margin and hammer rotation. Nothing here depends on the DOM.
import { SHEET, RULES } from './config.js';

export const TEAM_OF = (team) => team;

export function isInHouse(stone, extra = RULES.houseTouch) {
  if (!stone || !stone.inplay) return false;
  const d = Math.hypot(stone.x - SHEET.houseCx, stone.y - SHEET.houseCy);
  return d <= SHEET.houseR + (extra || 0);
}

export function distanceFromButton(stone) {
  return Math.hypot(stone.x - SHEET.houseCx, stone.y - SHEET.houseCy);
}

export function houseZone(stone) {
  const d = distanceFromButton(stone);
  if (d <= 42) return 'button';
  if (d <= 82) return 'four';
  if (d <= 112) return 'eight';
  if (d <= 130 + RULES.houseTouch) return 'twelve';
  return 'out';
}

export function isInFGZ(stone) {
  if (!stone || !stone.inplay) return false;
  if (stone.x <= SHEET.farHogX + stone.radius * 0.25) return false;
  if (stone.x >= SHEET.teeX) return false;
  return !isInHouse(stone, stone.radius * 0.15);
}

export function protectedGuardIds(snapshot, shooterTeam) {
  return snapshot
    .filter((s) => s.inplay && s.team !== shooterTeam && isInFGZ(s))
    .map((s) => s.id);
}

// The exercise is over when the delivered stone has completely passed the far
// hog line, touched another stone, or been removed. This is used by both live
// play and headless simulation for consistent calls.
export function isHogSafe(stone) {
  return stone.touched || stone.x - stone.radius > SHEET.farHogX;
}

// Five-rock free guard zone: before the fifth stone of the end has been
// delivered (total delivered before this shot < 5), an opponent stone in the
// FGZ may not be removed from play. We restore the entire pre-shot snapshot.
export function applyFGZRestore({ preSnapshot, finalStones, shooterTeam, deliveredBefore }) {
  if (deliveredBefore >= RULES.freeGuardCount) {
    return { restored: false, removedProtected: [], stones: finalStones };
  }
  const protectedIds = protectedGuardIds(preSnapshot, shooterTeam);
  if (protectedIds.length === 0) return { restored: false, removedProtected: [], stones: finalStones };
  const byId = new Map(finalStones.map((s) => [s.id, s]));
  const removedProtected = protectedIds.filter((id) => {
    const s = byId.get(id);
    return !s || !s.inplay;
  });
  if (removedProtected.length === 0) return { restored: false, removedProtected: [], stones: finalStones };
  return {
    restored: true,
    removedProtected,
    stones: preSnapshot.map((s) => ({ ...s, meta: s.meta ? { ...s.meta } : null })),
  };
}

// A delivery that stops short of the far hog and touched nothing is a violation.
export function hogLineViolation(delivered, deliveredBefore = 0) {
  if (!delivered) return false;
  return !delivered.touched && delivered.x - delivered.radius <= SHEET.farHogX;
}

export function hogCountForPlay(deliveredBefore) {
  return deliveredBefore < RULES.freeGuardCount;
}

// Score an end from active stones. Returns count, shot team and ordered lists.
export function scoreEnd(stones) {
  const active = stones.filter((s) => s.inplay);
  const inHouse = active.filter((s) => isInHouse(s));
  const counted = inHouse.map((s) => ({
    id: s.id, team: s.team, x: s.x, y: s.y,
    dist: distanceFromButton(s), stone: s,
  }));
  const red = counted.filter((s) => s.team === 'red').sort((a, b) => a.dist - b.dist);
  const yellow = counted.filter((s) => s.team === 'yellow').sort((a, b) => a.dist - b.dist);
  const result = {
    red: 0, yellow: 0, team: null, points: 0, blank: true,
    shotTeam: null, shotStone: null, counts: { red: [], yellow: [] },
    best: { red: red[0] || null, yellow: yellow[0] || null },
    allInHouse: counted,
  };
  if (red.length === 0 && yellow.length === 0) return result;
  if (yellow.length === 0 || (red.length > 0 && red[0].dist < yellow[0].dist)) {
    const oppBest = yellow.length ? yellow[0].dist : Infinity;
    const scoring = red.filter((s) => s.dist < oppBest);
    result.team = 'red';
    result.red = scoring.length;
    result.points = scoring.length;
    result.blank = false;
    result.shotTeam = 'red';
    result.shotStone = red[0];
    result.counts.red = scoring;
  } else {
    const oppBest = red.length ? red[0].dist : Infinity;
    const scoring = yellow.filter((s) => s.dist < oppBest);
    result.team = 'yellow';
    result.yellow = scoring.length;
    result.points = scoring.length;
    result.blank = false;
    result.shotTeam = 'yellow';
    result.shotStone = yellow[0];
    result.counts.yellow = scoring;
  }
  return result;
}

export function nextHammerAfterEnd(hammer, scoreResult) {
  return scoreResult.blank ? hammer : (scoreResult.team === 'red' ? 'yellow' : 'red');
}

export function buildMeasureInfo(stones, result = null) {
  const scored = result || scoreEnd(stones);
  const active = stones.filter((s) => s.inplay);
  const inHouse = active.filter((s) => isInHouse(s))
    .map((s) => ({ id: s.id, team: s.team, x: s.x, y: s.y, dist: distanceFromButton(s) }))
    .sort((a, b) => a.dist - b.dist);
  const counting = (scored.team ? scored.counts[scored.team] : []).map((s) => ({ id: s.id, team: s.team, x: s.x, y: s.y, dist: s.dist }));
  const opponentBest = scored.team === 'red' ? scored.best.yellow : scored.team === 'yellow' ? scored.best.red : null;
  let margin = null;
  if (scored.team && counting.length > 0) {
    margin = opponentBest ? opponentBest.dist - counting[counting.length - 1].dist : Infinity;
  }
  const closestTwo = inHouse.slice(0, 2);
  const close = scored.team !== null && margin !== null && margin >= 0 && margin < RULES.measureCloseMargin;
  return {
    count: scored.points,
    team: scored.team,
    counting,
    opponentBest,
    margin,
    close,
    closeZoom: close || (closestTwo.length >= 2 && closestTwo[1].dist - closestTwo[0].dist < RULES.measureCloseMargin),
    inHouse,
    sorted: inHouse,
    lines: counting.map((c) => ({ from: { x: SHEET.houseCx, y: SHEET.houseCy }, to: { x: c.x, y: c.y }, team: c.team })),
    opponentLine: opponentBest ? { from: { x: SHEET.houseCx, y: SHEET.houseCy }, to: { x: opponentBest.x, y: opponentBest.y } } : null,
  };
}

export function scoreKey(result) {
  if (!result || result.blank) return 'blank';
  if (result.team === 'red') return `R${result.points}`;
  return `Y${result.points}`;
}

export function stonesRemaining(deliveredByTeam, team) {
  return Math.max(0, RULES.stonesPerTeam - (deliveredByTeam[team] || 0));
}

export function endLabel(endIndex, regulationEnds) {
  if (endIndex < regulationEnds) return String(endIndex + 1);
  return `E${endIndex - regulationEnds + 1}`;
}

export function scoreGridColumns(regulationEnds, playedEnds = 0) {
  return Math.max(8, regulationEnds, playedEnds);
}

export function houseStoneOrder(stones) {
  return stones
    .filter((s) => s.inplay && isInHouse(s))
    .map((s) => ({ stone: s, dist: distanceFromButton(s) }))
    .sort((a, b) => a.dist - b.dist);
}
