// Match state machine: ends, alternating deliveries, hammer, extra ends,
// clocks, concede handling and per-team shot statistics. Pure and Node-safe.
import { RULES, otherTeam, clamp } from './config.js';
import {
  scoreEnd, nextHammerAfterEnd, stonesRemaining,
} from './rules.js';

export function createStats() {
  return {
    throws: 0, made: 0, half: 0, missed: 0,
    shotScoreSum: 0,
    drawAttempts: 0, drawScore: 0,
    takeoutAttempts: 0, takeoutScore: 0,
    bestGrade: null,
  };
}

export function recordShotGrade(match, team, grade) {
  const stats = match.stats[team];
  if (!stats || !grade) return;
  stats.throws++;
  stats.made += grade.grade === 'made' ? 1 : 0;
  stats.half += grade.grade === 'half' ? 1 : 0;
  stats.missed += grade.grade === 'missed' ? 1 : 0;
  stats.shotScoreSum += grade.score || 0;
  if (grade.type === 'draw') {
    stats.drawAttempts++;
    stats.drawScore += grade.score || 0;
  }
  if (grade.callId === 'hitroll' || grade.callId === 'peel') {
    stats.takeoutAttempts++;
    stats.takeoutScore += grade.score || 0;
  }
  stats.bestGrade = grade.grade;
  match.totalShots++;
}

export function statsSummary(stats) {
  const drawPct = stats.drawAttempts ? stats.drawScore / stats.drawAttempts : 0;
  const takeoutPct = stats.takeoutAttempts ? stats.takeoutScore / stats.takeoutAttempts : 0;
  const shotPct = stats.throws ? stats.shotScoreSum / stats.throws : 0;
  const madePct = stats.throws ? stats.made / stats.throws : 0;
  return {
    drawPct, takeoutPct, shotPct, madePct,
    drawAttempts: stats.drawAttempts, takeoutAttempts: stats.takeoutAttempts,
    attempts: stats.throws, made: stats.made, half: stats.half, missed: stats.missed,
  };
}

export function createMatch(options = {}) {
  const ends = RULES.allowedEnds.includes(Number(options.ends)) ? Number(options.ends) : RULES.defaultEnds;
  const difficulty = ['club', 'provincial', 'worlds'].includes(options.difficulty) ? options.difficulty : 'club';
  const hotseat = Boolean(options.hotseat);
  const hammer = options.hammer === 'yellow' ? 'yellow' : 'red';
  return {
    id: options.id || `match-${Date.now()}`,
    ends,
    regulationEnds: ends,
    end: 1,
    hammer,
    hotseat,
    difficulty,
    delivered: 0,
    deliveredBy: { red: 0, yellow: 0 },
    endScores: [],
    scores: { red: 0, yellow: 0 },
    clocks: { red: RULES.clockSeconds, yellow: RULES.clockSeconds },
    stats: { red: createStats(), yellow: createStats() },
    totalShots: 0,
    scoring: null,
    finished: false,
    winner: null,
    concededBy: null,
    winnerReason: null,
    turnSpent: 0,
  };
}

export function cloneMatch(match) {
  return JSON.parse(JSON.stringify(match));
}

export function nonHammer(match) {
  return otherTeam(match.hammer);
}

export function isEndComplete(match) {
  return match.delivered >= RULES.stonesPerEnd;
}

export function currentThrower(match) {
  if (match.finished || match.delivered >= RULES.stonesPerEnd) return null;
  const first = otherTeam(match.hammer);
  return match.delivered % 2 === 0 ? first : match.hammer;
}

export function throwerNumber(match, team) {
  return (match.deliveredBy[team] || 0) + 1;
}

export function noteDelivery(match, team) {
  if (match.finished) return -1;
  if (match.delivered >= RULES.stonesPerEnd) return -1;
  const expected = currentThrower(match);
  if (expected && expected !== team) return -1;
  const index = match.delivered;
  match.delivered++;
  match.deliveredBy[team] = (match.deliveredBy[team] || 0) + 1;
  return index;
}

export function remainingStonesFor(match, team) {
  return stonesRemaining(match.deliveredBy, team);
}

export function isExtraEnd(match) {
  return match.end > match.regulationEnds;
}

export function endDisplay(match) {
  return {
    number: match.end,
    regulation: match.regulationEnds,
    extra: match.end > match.regulationEnds,
    extraNumber: match.end > match.regulationEnds ? match.end - match.regulationEnds : 0,
    label: match.end > match.regulationEnds ? `EXTRA ${match.end - match.regulationEnds}` : `${match.end} / ${match.regulationEnds}`,
  };
}

// Apply a completed/measured end to the match, rotate hammer and decide whether
// another (possibly extra) end is needed. Blank ends retain the hammer.
export function applyEndResult(match, result) {
  const nextHammer = nextHammerAfterEnd(match.hammer, result);
  const row = {
    end: match.end,
    red: result.red,
    yellow: result.yellow,
    team: result.team,
    points: result.points,
    blank: result.blank,
    extra: match.end > match.regulationEnds,
  };
  match.endScores.push(row);
  match.scores.red += result.red;
  match.scores.yellow += result.yellow;
  match.hammer = nextHammer;

  const regulationDone = match.end >= match.regulationEnds;
  const tied = match.scores.red === match.scores.yellow;
  const finished = regulationDone && !tied;
  const winner = finished ? (match.scores.red > match.scores.yellow ? 'red' : 'yellow') : null;
  match.finished = finished;
  match.winner = winner;
  match.winnerReason = finished ? 'points' : null;
  match.scoring = {
    end: match.end,
    result: { ...result },
    nextHammer,
    extra: match.end > match.regulationEnds,
    regulationDone,
    tied,
    finished,
    winner,
    row,
  };
  return match.scoring;
}

export function advanceEnd(match) {
  if (match.finished) return false;
  match.end++;
  match.delivered = 0;
  match.deliveredBy = { red: 0, yellow: 0 };
  match.scoring = null;
  match.turnSpent = 0;
  return true;
}

export function concedeMatch(match, team) {
  if (match.finished) return match;
  match.finished = true;
  match.concededBy = team;
  match.winner = otherTeam(team);
  match.winnerReason = 'conceded';
  if (match.scoring) {
    match.scoring.finished = true;
    match.scoring.winner = match.winner;
  }
  return match;
}

export function matchIsOver(match) {
  return Boolean(match.finished);
}

export function winnerLabel(match) {
  if (!match || !match.winner) return 'DRAW';
  return match.winner === 'red' ? 'RED' : 'YELLOW';
}

export function loseHammerText(match) {
  if (!match || !match.hammer) return '';
  return `${match.hammer.toUpperCase()} HAS HAMMER`;
}

export function tickClock(match, team, dt) {
  if (!match || !team) return;
  match.clocks[team] = Math.max(0, match.clocks[team] - Math.max(0, dt));
}

export function matchTeamHuman(match, team) {
  if (!match) return false;
  if (match.hotseat) return true;
  return team === 'red';
}

export function humanControlTeam(match, activeTeam) {
  if (!match) return 'red';
  if (match.hotseat) return activeTeam;
  return 'red';
}

export function matchSnapshot(match) {
  const scores = { ...match.scores };
  const stats = {
    red: statsSummary(match.stats.red),
    yellow: statsSummary(match.stats.yellow),
  };
  return {
    end: match.end,
    regulationEnds: match.regulationEnds,
    hammer: match.hammer,
    scores,
    endScores: match.endScores.map((row) => ({ ...row })),
    delivered: match.delivered,
    finished: match.finished,
    winner: match.winner,
    concededBy: match.concededBy,
    stats,
  };
}

export function possibleEndOutcome(stones) {
  return scoreEnd(stones);
}

export function clampClock(seconds) {
  return clamp(seconds, 0, RULES.clockSeconds);
}

export function describeResult(match) {
  if (!match) return '';
  if (match.winnerReason === 'conceded' && match.concededBy) {
    return `${match.concededBy.toUpperCase()} CONCEDED — ${winnerLabel(match)} WINS`;
  }
  if (match.winner) return `${winnerLabel(match)} WINS ${match.scores[match.winner]}–${match.scores[match.winner === 'red' ? 'yellow' : 'red']}`;
  return 'MATCH IN PROGRESS';
}
