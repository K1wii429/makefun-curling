// Pure curling stone physics. No DOM access: live play, previews and AI search all
// call the same fixed-timestep functions so simulated and animated shots agree.
import { SHEET, PHYSICS, WEIGHT, clamp } from './config.js';

export const len2 = (x, y) => x * x + y * y;
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
export const distStones = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function speedForMeter(meter) {
  const pts = WEIGHT.points;
  const m = clamp(Number(meter) || 0, pts[0][0], pts[pts.length - 1][0]);
  for (let i = 1; i < pts.length; i++) {
    if (m <= pts[i][0]) {
      const a = pts[i - 1];
      const b = pts[i];
      const t = (m - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return pts[pts.length - 1][1];
}

export function splitTimeForMeter(meter) {
  const speed = speedForMeter(meter);
  return 4.15 * Math.pow(246 / speed, 0.94);
}

export function formatSplitTime(meter) {
  return `${splitTimeForMeter(meter).toFixed(2)}s`;
}

// Straight-line travel with the game's friction model (no curl).
export function travelDistance(speed, sweep = 0) {
  let x = 0;
  let v = Math.max(0, speed);
  let guard = 0;
  const dt = 1 / 45;
  const fric = PHYSICS.friction * (1 - PHYSICS.sweepFrictionReduction * clamp(sweep, 0, 1));
  while (v > PHYSICS.stopSpeed && guard++ < 900) {
    const decel = fric + PHYSICS.drag * v;
    v = Math.max(0, v - decel * dt);
    x += v * dt;
  }
  return x;
}

export function timeForSpeed(speed, sweep = 0) {
  let v = Math.max(0, speed);
  let t = 0;
  const dt = 1 / 45;
  const fric = PHYSICS.friction * (1 - PHYSICS.sweepFrictionReduction * clamp(sweep, 0, 1));
  while (v > PHYSICS.stopSpeed && t < 40) {
    v = Math.max(0, v - (fric + PHYSICS.drag * v) * dt);
    t += dt;
  }
  return t;
}

export function speedForTravel(distance) {
  let lo = 80;
  let hi = 440;
  const target = Math.max(0, distance);
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) * 0.5;
    if (travelDistance(mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

export function meterForDistance(distance) {
  const speed = speedForTravel(distance);
  const pts = WEIGHT.points;
  for (let i = 1; i < pts.length; i++) {
    if (speed <= pts[i][1]) {
      const a = pts[i - 1];
      const b = pts[i];
      const t = (speed - a[1]) / (b[1] - a[1]);
      return clamp(a[0] + (b[0] - a[0]) * clamp(t, 0, 1), WEIGHT.min, WEIGHT.max);
    }
  }
  return WEIGHT.max;
}

// Lateral displacement at rest for a curling stone launched at `speed`.
export function estimateCurlBend(speed, sweep = 0) {
  const sw = clamp(sweep, 0, 1);
  const t = timeForSpeed(speed, sw);
  return 1.85 * t * t * (1 - PHYSICS.sweepCurlReduction * sw);
}

// Aiming a stone at `target` means the broom sits on the intended resting point.
// We compensate for curl at launch so a matching weight finishes on the broom.
export function launchVelocityForRest(target, curlSign, speed, sweep = 0, origin = null) {
  const ox = origin ? origin.x : SHEET.releaseX;
  const oy = origin ? origin.y : SHEET.centerY;
  let dx = target.x - ox;
  let dy = target.y - oy;
  let d = Math.hypot(dx, dy);
  if (d < 1) { dx = 1; dy = 0; d = 1; }
  const ux = dx / d;
  const uy = dy / d;
  const rx = -uy;
  const ry = ux;
  const sign = curlSign >= 0 ? 1 : -1;
  const bend = estimateCurlBend(speed, sweep);
  const aimX = target.x - sign * rx * bend;
  const aimY = target.y - sign * ry * bend;
  let vx = aimX - ox;
  let vy = aimY - oy;
  const vl = Math.hypot(vx, vy) || 1;
  vx = (vx / vl) * speed;
  vy = (vy / vl) * speed;
  return { vx, vy, aimX, aimY, bend, speed };
}

// For takeouts and raises the broom sits on the stone to hit, not on a resting
// point. A short probe measures how far curl drifts the stone by the time it
// reaches that stone, then offsets the launch line to cancel that drift.
export function launchVelocityToHit(target, curlSign, speed, sweep = 0, origin = null) {
  const ox = origin ? origin.x : SHEET.releaseX;
  const oy = origin ? origin.y : SHEET.centerY;
  let dx = target.x - ox;
  let dy = target.y - oy;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  const rx = -uy;
  const ry = ux;
  const sign = curlSign >= 0 ? 1 : -1;
  let aimX = target.x;
  let aimY = target.y;
  for (let pass = 0; pass < 2; pass++) {
    let probe = makeStone({
      id: 'aim-probe', team: 'red', x: ox, y: oy, vx: 0, vy: 0,
      spin: sign, curlSign: sign, delivered: true, initialSpeed: speed,
    });
    let ax = aimX - ox;
    let ay = aimY - oy;
    const al = Math.hypot(ax, ay) || 1;
    probe = makeStone({
      id: 'aim-probe', team: 'red', x: ox, y: oy,
      vx: (ax / al) * speed, vy: (ay / al) * speed,
      spin: sign, curlSign: sign, delivered: true, initialSpeed: speed,
    });
    let lateral = 0;
    let reached = false;
    for (let i = 0; i < 900; i++) {
      stepStone(probe, PHYSICS.dt, { sweep });
      const along = (probe.x - ox) * ux + (probe.y - oy) * uy;
      if (along >= d) {
        lateral = (probe.x - ox) * rx + (probe.y - oy) * ry;
        reached = true;
        break;
      }
      if (Math.hypot(probe.vx, probe.vy) <= PHYSICS.stopSpeed) break;
    }
    if (!reached) {
      lateral = (probe.x - ox) * rx + (probe.y - oy) * ry;
    }
    aimX -= rx * lateral;
    aimY -= ry * lateral;
  }
  let vx = aimX - ox;
  let vy = aimY - oy;
  const vl = Math.hypot(vx, vy) || 1;
  return { vx: (vx / vl) * speed, vy: (vy / vl) * speed, aimX, aimY, bend: 0, speed };
}

export function makeStone({
  id, team, x, y, vx = 0, vy = 0, spin = 0, curlSign = 0,
  inplay = true, delivered = false, rotation = 0, angle = null,
  radius = SHEET.stoneR, initialSpeed = null, releasedBy = null, meta = null,
}) {
  const s = Math.hypot(vx, vy);
  return {
    id: String(id), team, x, y, vx, vy,
    spin: spin || 0,
    curlSign: curlSign || 0,
    rotation: angle === null ? rotation : angle,
    radius,
    inplay,
    delivered,
    touched: false,
    stopped: s <= PHYSICS.stopSpeed,
    initialSpeed: initialSpeed === null ? s : initialSpeed,
    travel: 0,
    age: 0,
    removedReason: null,
    releasedBy: releasedBy || team,
    meta: meta || null,
  };
}

export function cloneStone(s) {
  return { ...s, meta: s.meta ? { ...s.meta } : null };
}

export function cloneStones(stones) {
  return stones.map(cloneStone);
}

export function activeStones(stones) {
  return stones.filter((s) => s.inplay);
}

export function makeDeliveredStone(shot, id) {
  const origin = shot.origin || { x: SHEET.releaseX, y: SHEET.centerY };
  const speed = shot.speed !== undefined ? shot.speed : speedForMeter(shot.weight);
  const curlSign = shot.curlSign >= 0 ? 1 : -1;
  const launch = shot.mode === 'hit'
    ? launchVelocityToHit(shot.target, curlSign, speed, shot.sweep || 0, origin)
    : launchVelocityForRest(shot.target, curlSign, speed, shot.sweep || 0, origin);
  return makeStone({
    id, team: shot.team, x: origin.x, y: origin.y,
    vx: launch.vx, vy: launch.vy,
    spin: curlSign * 1.0, curlSign,
    delivered: true, initialSpeed: speed, releasedBy: shot.team,
    meta: { callId: shot.callId || null, weight: shot.weight, sweep: shot.sweep || 0 },
  });
}

export function snapshotWorld(stones) {
  return cloneStones(stones.filter((s) => s.inplay));
}

function applyFrictionToStone(stone, dt, sweep) {
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed <= 0) return 0;
  const sw = clamp(sweep, 0, 1);
  const fric = PHYSICS.friction * (1 - PHYSICS.sweepFrictionReduction * sw) + PHYSICS.drag * speed;
  const next = Math.max(0, speed - fric * dt);
  if (next >= PHYSICS.stopSpeed) return next / speed;
  return 0;
}

function signedSpin(value) {
  const sign = value < 0 ? -1 : 1;
  return sign * clamp(Math.abs(value), PHYSICS.minSpin, 1.18);
}

export function stepStone(stone, dt, options = {}) {
  if (!stone.inplay) return;
  const sweep = clamp(options.sweep || 0, 0, 1);
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed <= PHYSICS.stopSpeed) {
    stone.vx = 0;
    stone.vy = 0;
    stone.stopped = true;
    return;
  }
  stone.age += dt;
  const init = Math.max(stone.initialSpeed || speed, 1);
  const ratio = clamp(speed / init, 0, 1);
  // Curl builds as the stone slows: lateral acceleration is normal to velocity.
  const growth = PHYSICS.curlBase + (1 - PHYSICS.curlBase) * Math.pow(1 - ratio, PHYSICS.curlGrowth);
  const spinAmount = clamp(Math.abs(stone.spin), 0, 1.3);
  const lateral = PHYSICS.curlAccel * stone.curlSign * spinAmount * growth * (1 - PHYSICS.sweepCurlReduction * sweep);
  const nx = -stone.vy / speed;
  const ny = stone.vx / speed;
  stone.vx += nx * lateral * dt;
  stone.vy += ny * lateral * dt;

  const frictionScale = applyFrictionToStone(stone, dt, sweep);
  if (frictionScale === 0) {
    stone.vx = 0;
    stone.vy = 0;
    stone.stopped = true;
    return;
  }
  stone.vx *= frictionScale;
  stone.vy *= frictionScale;
  const moved = Math.hypot(stone.vx, stone.vy) * dt;
  stone.travel += moved;
  stone.x += stone.vx * dt;
  stone.y += stone.vy * dt;
  stone.rotation += stone.curlSign * Math.max(stone.spin, PHYSICS.minSpin) * PHYSICS.angularRate * dt;
  stone.spin *= Math.exp(-PHYSICS.spinDecay * dt);
  stone.spin = signedSpin(stone.spin);
}

export function isOutOfBounds(stone) {
  const inset = SHEET.sideOutInset;
  if (stone.y < SHEET.top + inset || stone.y > SHEET.bottom - inset) return 'side';
  if (stone.x - stone.radius > SHEET.backLineX) return 'backline';
  if (stone.x + stone.radius < SHEET.left) return 'hack';
  return null;
}

export function hasCrossedFarHog(stone) {
  return stone.x - stone.radius > SHEET.farHogX;
}

function collidePair(a, b, events) {
  if (!a.inplay || !b.inplay) return false;
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  const minD = a.radius + b.radius;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minD * minD) return false;
  let d = Math.sqrt(d2);
  if (d < 1e-6) { dx = 1; dy = 0; d = 1e-6; }
  const nx = dx / d;
  const ny = dy / d;
  const overlap = minD - d + 0.02;
  // Equal masses: split penetration, then exchange normal impulse.
  a.x -= nx * overlap * 0.5;
  a.y -= ny * overlap * 0.5;
  b.x += nx * overlap * 0.5;
  b.y += ny * overlap * 0.5;

  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const vn = rvx * nx + rvy * ny;
  if (vn > 0) return true; // separating; still count as touching

  const j = -(1 + PHYSICS.restitution) * vn * 0.5;
  a.vx -= nx * j;
  a.vy -= ny * j;
  b.vx += nx * j;
  b.vy += ny * j;

  // Small tangential friction + signed spin exchange.
  const tx = -ny;
  const ty = nx;
  const vt = rvx * tx + rvy * ty;
  const jt = clamp(-vt * PHYSICS.collisionFriction * 0.5, -PHYSICS.restitution * Math.abs(j) * 2, PHYSICS.restitution * Math.abs(j) * 2);
  a.vx -= tx * jt;
  a.vy -= ty * jt;
  b.vx += tx * jt;
  b.vy += ty * jt;
  const fling = clamp(vt * 0.06, -0.18, 0.18);
  const spinDelta = (b.spin - a.spin) * PHYSICS.spinTransfer + fling;
  a.spin = signedSpin(a.spin + spinDelta);
  b.spin = signedSpin(b.spin - spinDelta);

  a.touched = true;
  b.touched = true;
  a.stopped = false;
  b.stopped = false;
  if (events) {
    const impact = Math.max(0, -vn);
    events.push({
      type: 'collision', a: a.id, b: b.id,
      x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5,
      impact, vx: vn * nx, vy: vn * ny,
      teamA: a.team, teamB: b.team,
    });
  }
  return true;
}

// Namespace form lets callers pass {stones, events}.
export function stepPhysicsWorld(world, dt, options = {}) {
  const stones = world.stones || world;
  const events = world.events || options.events || null;
  const sweepId = options.sweepStoneId || null;
  const sweep = clamp(options.sweep || 0, 0, 1);
  for (const s of stones) {
    if (!s.inplay) continue;
    const applies = sweepId !== null && s.id === sweepId && sweep > 0;
    stepStone(s, dt, { sweep: applies ? sweep : 0 });
  }
  for (let pass = 0; pass < 2; pass++) {
    const moving = stones.map((s) => s.inplay && Math.hypot(s.vx, s.vy) > PHYSICS.stopSpeed);
    for (let i = 0; i < stones.length; i++) {
      const a = stones[i];
      if (!a.inplay) continue;
      for (let j = i + 1; j < stones.length; j++) {
        if (!moving[i] && !moving[j]) continue;
        const b = stones[j];
        if (!b.inplay) continue;
        const hit = collidePair(a, b, pass === 0 ? events : null);
        if (hit) {
          moving[i] = moving[i] || Math.hypot(a.vx, a.vy) > PHYSICS.stopSpeed;
          moving[j] = moving[j] || Math.hypot(b.vx, b.vy) > PHYSICS.stopSpeed;
        }
      }
    }
  }
  for (const s of stones) {
    if (!s.inplay) continue;
    const out = isOutOfBounds(s);
    if (out) {
      s.inplay = false;
      s.removedReason = out;
      s.vx = 0; s.vy = 0; s.stopped = true;
      if (events) events.push({ type: 'removed', id: s.id, team: s.team, reason: out, x: s.x, y: s.y });
      continue;
    }
    if (s.delivered && s.stopped && !s.touched && !hasCrossedFarHog(s)) {
      s.inplay = false;
      s.removedReason = 'hog';
      if (events) events.push({ type: 'removed', id: s.id, team: s.team, reason: 'hog', x: s.x, y: s.y });
    }
  }
}

export function anyStoneMoving(stones) {
  return stones.some((s) => s.inplay && Math.hypot(s.vx, s.vy) > PHYSICS.stopSpeed);
}

export function hasUnsettledStones(stones) {
  return anyStoneMoving(stones) || stones.some((s) => s.inplay && !s.stopped && Math.hypot(s.vx, s.vy) > 0.01);
}

// Headless simulation of a single delivered stone from a pre-shot snapshot.
export function simulateShot(snapshot, shot, options = {}) {
  const stones = cloneStones(snapshot);
  const events = [];
  const deliveredId = options.deliveredId || `sim-${shot.team}-${stones.length}`;
  const delivered = makeDeliveredStone(shot, deliveredId);
  stones.push(delivered);
  const world = { stones, events };
  const dt = PHYSICS.dt;
  const maxSteps = Math.ceil(PHYSICS.maxSimSeconds / dt);
  const sweep = clamp(shot.sweep || 0, 0, 1);
  const sweepId = sweep > 0 ? delivered.id : null;
  let steps = 0;
  let crossed = false;
  while (steps < maxSteps) {
    stepPhysicsWorld(world, dt, { sweepStoneId: sweepId, sweep });
    steps++;
    if (!crossed && delivered.touched) crossed = true;
    if (!anyStoneMoving(stones)) {
      // Settle tiny residual velocities cleanly.
      for (const s of stones) if (s.inplay) { s.vx = 0; s.vy = 0; s.stopped = true; }
      break;
    }
  }
  return {
    stones,
    events,
    delivered,
    deliveredId,
    steps,
    time: steps * dt,
    timedOut: steps >= maxSteps,
  };
}

// Straight-ish projection used by skip callouts and the HUD; ignores collisions.
export function remainingTravelForStone(stone, sweep = 0) {
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed <= PHYSICS.stopSpeed) return 0;
  return Math.max(0, travelDistance(speed, sweep) - Math.hypot(0, 0) * 0.25);
}

export function projectRestPosition(stone, sweep = 0) {
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed <= PHYSICS.stopSpeed) return { x: stone.x, y: stone.y, speed: 0 };
  let probe = cloneStone(stone);
  const dt = PHYSICS.dt;
  let steps = 0;
  const maxSteps = 720;
  while (Math.hypot(probe.vx, probe.vy) > PHYSICS.stopSpeed && steps++ < maxSteps) {
    stepStone(probe, dt, { sweep });
  }
  return { x: probe.x, y: probe.y, speed: 0 };
}

// Approximate preview: full trajectory from a resting-position target, first part
// returned for dotted ink and a deliberately jittered ghost rest marker.
export function buildShotPreview(stones, shot, origin = null) {
  const start = origin || { x: SHEET.releaseX, y: SHEET.centerY };
  const placed = makeDeliveredStone({ ...shot, origin: start }, 'preview');
  const path = [{ x: placed.x, y: placed.y }];
  const dt = PHYSICS.dt;
  let steps = 0;
  let closest = null;
  let hitId = null;
  const maxSteps = Math.ceil(PHYSICS.maxSimSeconds / dt);
  while (steps++ < maxSteps) {
    stepStone(placed, dt, { sweep: 0 });
    if (steps % 3 === 0) path.push({ x: placed.x, y: placed.y });
    for (const s of stones) {
      if (!s.inplay) continue;
      const d = Math.hypot(placed.x - s.x, placed.y - s.y);
      if (d < placed.radius + s.radius) {
        closest = { x: s.x, y: s.y, id: s.id };
        if (hitId === null) hitId = s.id;
      }
    }
    if (closest) break;
    if (Math.hypot(placed.vx, placed.vy) <= PHYSICS.stopSpeed) break;
  }
  return {
    path,
    rest: { x: placed.x, y: placed.y },
    hit: closest ? { ...closest } : null,
    duration: steps * dt,
  };
}

export function approachStop(error = 0) {
  return clamp(error, -1, 1);
}
