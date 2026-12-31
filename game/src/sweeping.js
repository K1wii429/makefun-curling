// Sweeping presentation and skip callouts: animated two-person sweeping crews,
// intensity-driven frost/brush trails that persist for an end, ice spray and
// speech bubbles. Physics applies the actual friction/curl change.
import { SHEET, TEAMS, clamp } from './config.js';
import { projectRestPosition } from './physics.js';
import { RNG } from './rng.js';

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export function evaluateSkipCallout({ stone, targetX, targetY = SHEET.centerY, touched = false, remainingToTarget = null }) {
  if (!stone || !stone.inplay) return null;
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed < 26 || touched || stone.touched) return null;
  let rest = null;
  if (remainingToTarget !== null && Number.isFinite(remainingToTarget)) {
    const d = Math.hypot(stone.vx, stone.vy) || 1;
    rest = { x: stone.x + (stone.vx / d) * remainingToTarget, y: stone.y + (stone.vy / d) * remainingToTarget };
  } else {
    rest = projectRestPosition(stone, 0);
  }
  const dx = targetX - rest.x;
  const dy = targetY - rest.y;
  if (dx > 72) return { text: 'Hurry hard!', kind: 'hurry' };
  if (dx > 28) return { text: 'Sweep! Sweep!', kind: 'sweep' };
  if (dx < -72) return { text: 'Whoa!', kind: 'whoa' };
  if (dx < -28) return { text: 'Whoa!', kind: 'whoa' };
  if (Math.abs(dx) <= 28 && Math.abs(dy) <= 58) return { text: 'Right there!', kind: 'right' };
  return null;
}

export class SweepSystem {
  constructor(seed = 1) {
    this.seed = seed >>> 0;
    this.rng = new RNG(seed || 1);
    this.time = 0;
    this.trails = [];
    this.particles = [];
    this.callout = null;
    this.intensity = 0;
    this.activeStoneId = null;
    this.team = 'red';
    this.sweeping = false;
    this.trailAccum = 0;
    this.particleAccum = 0;
    this.calloutCooldown = 0;
  }

  resetEnd() {
    this.trails = [];
    this.particles = [];
    this.callout = null;
    this.intensity = 0;
    this.activeStoneId = null;
    this.sweeping = false;
    this.trailAccum = 0;
    this.particleAccum = 0;
    this.calloutCooldown = 0;
  }

  clearAll() {
    this.resetEnd();
    this.time = 0;
  }

  setCallout(text, kind = 'right', duration = 1.4, team = 'red') {
    this.callout = { text, kind, duration, maxDuration: duration, team };
  }

  keepCallout(text, kind = 'hurry', team = 'red') {
    if (this.callout && this.callout.text === text) {
      this.callout.duration = Math.max(this.callout.duration, 0.6);
      this.callout.maxDuration = Math.max(this.callout.maxDuration, 0.6);
      this.callout.team = team;
    } else {
      this.callout = { text, kind, duration: 0.6, maxDuration: 0.6, team };
    }
  }

  addTrailLine(x1, y1, x2, y2, opts = {}) {
    const width = opts.width || 3.2;
    this.trails.push({
      x1, y1, x2, y2,
      width,
      alpha: opts.alpha !== undefined ? opts.alpha : 0.8,
      life: opts.life !== undefined ? opts.life : 1,
      maxLife: opts.life !== undefined ? opts.life : 1,
      team: opts.team || 'red',
      frost: opts.frost !== false,
      seed: opts.seed !== undefined ? opts.seed : this.rng.int(0, 99999),
    });
    if (this.trails.length > 760) this.trails.splice(0, this.trails.length - 760);
  }

  // Used by cover/house presentation to lay a long frozen brush trail along a
  // path. Normal sweeping appends to the same store segment by segment.
  addTrailFromPath(path, team, options = {}) {
    const minX = options.minX !== undefined ? options.minX : -Infinity;
    const maxX = options.maxX !== undefined ? options.maxX : Infinity;
    const strength = options.strength !== undefined ? options.strength : 0.86;
    const bands = options.bands || [-31, -21, -11, 11, 21, 31];
    let added = 0;
    for (let i = 2; i < path.length - 1; i++) {
      const a = path[i - 1];
      const b = path[i];
      if (b.x < minX || b.x > maxX) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.6) continue;
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;
      for (let k = 0; k < bands.length; k++) {
        const off = bands[k] + this.rng.range(-2.4, 2.4);
        const jitter = this.rng.range(-1.2, 1.2);
        this.addTrailLine(
          a.x + nx * off + ux * jitter, a.y + ny * off + uy * jitter,
          b.x + nx * off - ux * jitter, b.y + ny * off - uy * jitter,
          {
            width: k % 2 === 0 ? 3.5 : 2.3,
            alpha: strength * this.rng.range(0.6, 1),
            life: 1, team,
          },
        );
      }
      added++;
      if (added % 4 === 0) {
        this.particles.push({
          x: b.x + this.rng.range(-34, 34), y: b.y + this.rng.range(-34, 34),
          vx: this.rng.range(-6, 6), vy: this.rng.range(-12, 2),
          life: 1, maxLife: 1, decay: 0.018, size: this.rng.range(1.4, 3.0),
          alpha: 0.85, frost: true,
        });
      }
    }
  }

  spawnSweptIce(stone, intensity, team, dt) {
    if (!stone || !stone.inplay) return;
    const speed = Math.hypot(stone.vx, stone.vy);
    if (speed < 18) return;
    const ux = stone.vx / speed;
    const uy = stone.vy / speed;
    const nx = -uy;
    const ny = ux;
    this.trailAccum += dt * (0.7 + 0.5 * intensity);
    while (this.trailAccum >= 0.042) {
      this.trailAccum -= 0.042;
      const bands = [-33, -25, -17, 17, 25, 33];
      const wobble = Math.sin(this.time * 13) * 4.2 * intensity;
      for (let k = 0; k < bands.length; k++) {
        const off = bands[k] + wobble * (k < 3 ? -1 : 1);
        const backA = 57 + (k % 3) * 5;
        const backB = 9 + (k % 2) * 5;
        const jitter = this.rng.range(-1.4, 1.4);
        const x1 = stone.x - ux * backA + nx * off + ux * jitter;
        const y1 = stone.y - uy * backA + ny * off + uy * jitter;
        const x2 = stone.x - ux * backB + nx * (off + this.rng.range(-2, 2));
        const y2 = stone.y - uy * backB + ny * (off + this.rng.range(-2, 2));
        this.addTrailLine(x1, y1, x2, y2, {
          width: (k % 2 === 0 ? 3.8 : 2.4) * (0.75 + 0.35 * intensity),
          alpha: 0.35 + 0.5 * intensity,
          life: 0.95, team,
        });
      }
    }
    this.particleAccum += dt * (8 + 24 * intensity);
    while (this.particleAccum >= 1) {
      this.particleAccum -= 1;
      const side = this.rng.sign();
      const fwd = this.rng.range(8, 26);
      const px = stone.x + nx * side * 27 + ux * fwd;
      const py = stone.y + ny * side * 27 + uy * fwd;
      this.particles.push({
        x: px + this.rng.range(-10, 10), y: py + this.rng.range(-8, 8),
        vx: -ux * this.rng.range(10, 42) + nx * this.rng.range(-24, 24),
        vy: -uy * this.rng.range(10, 42) + ny * this.rng.range(-24, 24) - this.rng.range(2, 16),
        life: 1, maxLife: 1, decay: this.rng.range(1.1, 2.2),
        size: this.rng.range(1.1, 2.9), alpha: 0.9, frost: true,
      });
    }
    if (this.particles.length > 220) this.particles.splice(0, this.particles.length - 220);
  }

  update(dt, context = {}) {
    this.time += dt;
    this.sweeping = Boolean(context.sweeping);
    this.intensity = clamp(context.intensity || 0, 0, 1);
    this.activeStoneId = context.activeStoneId || null;
    this.team = context.team || this.team;

    const fade = dt * 0.006;
    for (const seg of this.trails) seg.life -= fade * (seg.frost ? 1 : 1.4);
    if (this.trails.length && this.trails[0].life <= 0) {
      this.trails = this.trails.filter((s) => s.life > 0);
    }
    for (const p of this.particles) {
      p.life -= dt * (p.decay || 1.4);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.max(0, 1 - 1.8 * dt);
      p.vy = p.vy * Math.max(0, 1 - 0.6 * dt) + 5 * dt;
    }
    if (this.particles.length) this.particles = this.particles.filter((p) => p.life > 0);

    if (this.callout) {
      if (context.holdCallout !== true) this.callout.duration -= dt;
      if (this.callout.duration <= 0) this.callout = null;
    }
    this.calloutCooldown = Math.max(0, this.calloutCooldown - dt);

    if (this.sweeping && this.intensity > 0.04 && context.stone) {
      this.spawnSweptIce(context.stone, this.intensity, this.team, dt);
    }
  }

  drawTrails(ctx) {
    if (!this.trails.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    // Blue under-shadow gives frost contrast against the pale ice.
    for (const seg of this.trails) {
      const fade = clamp(seg.life / 0.22, 0, 1);
      const a = seg.alpha * fade;
      if (a <= 0.01) continue;
      ctx.strokeStyle = `rgba(42, 103, 139, ${(a * 0.33).toFixed(3)})`;
      ctx.lineWidth = seg.width + 2.8;
      ctx.beginPath();
      ctx.moveTo(seg.x1 + 1.2, seg.y1 + 1.8);
      ctx.lineTo(seg.x2 + 1.2, seg.y2 + 1.8);
      ctx.stroke();
    }
    for (const seg of this.trails) {
      const fade = clamp(seg.life / 0.22, 0, 1);
      const a = seg.alpha * fade;
      if (a <= 0.01) continue;
      ctx.strokeStyle = `rgba(250, 255, 255, ${(a * 0.94).toFixed(3)})`;
      ctx.lineWidth = seg.width;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();
      if (seg.width > 3.35) {
        ctx.strokeStyle = `rgba(255, 255, 255, ${(a).toFixed(3)})`;
        ctx.lineWidth = Math.max(1, seg.width * 0.36);
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1 - 0.5);
        ctx.lineTo(seg.x2, seg.y2 - 0.5);
        ctx.stroke();
      }
    }
    // Sparkling frost grains.
    for (const seg of this.trails) {
      if ((seg.seed & 7) !== 0) continue;
      const t = ((seg.seed % 89) + 11) / 100;
      const x = seg.x1 + (seg.x2 - seg.x1) * t;
      const y = seg.y1 + (seg.y2 - seg.y1) * t;
      const a = seg.alpha * clamp(seg.life / 0.22, 0, 1);
      ctx.fillStyle = `rgba(255,255,255,${(a * 0.9).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, 1.2 + (seg.seed % 3) * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawParticles(ctx) {
    if (!this.particles.length) return;
    ctx.save();
    for (const p of this.particles) {
      const a = clamp(p.life * 1.3, 0, 1) * p.alpha;
      if (a <= 0.02) continue;
      ctx.fillStyle = `rgba(245, 253, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.6 + 0.4 * p.life), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(95, 178, 210, ${(a * 0.45).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x + 1.1, p.y + 1.3, p.size * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawSweepers(ctx, stone, teamId, intensity = 0.8, options = {}) {
    if (!stone || !stone.inplay || intensity <= 0.025) return;
    const team = TEAMS[teamId] || TEAMS.red;
    const speed = Math.hypot(stone.vx, stone.vy);
    const ux = speed > 1 ? stone.vx / speed : 1;
    const uy = speed > 1 ? stone.vy / speed : 0;
    const ang = Math.atan2(uy, ux);
    const t = this.time;
    const power = clamp(intensity, 0, 1);

    for (const side of [-1, 1]) {
      const phase = t * (15 + power * 7) + (side > 0 ? Math.PI : 0);
      const stroke = Math.sin(phase) * (5.5 + 6.5 * power);
      const bob = Math.cos(phase * 1.02) * 1.6;
      ctx.save();
      ctx.translate(stone.x, stone.y);
      ctx.rotate(ang);
      const bodyX = -3 + bob * 0.4;
      const bodyY = side * 34.5;
      const headX = 9.5;
      const headY = side * 34.5;
      const gripX = 12;
      const gripY = side * 31.5;
      const broomX = 20 + stroke;
      const broomY = side * 25.5;

      // Shadow pool.
      ctx.fillStyle = 'rgba(15, 44, 63, 0.27)';
      ctx.beginPath();
      ctx.ellipse(bodyX + 3, bodyY + 4, 15, 10.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(broomX + 3, broomY + 4, 12, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Torso and jacket.
      const jacket = ctx.createLinearGradient(bodyX - 12, bodyY - 9, bodyX + 12, bodyY + 9);
      jacket.addColorStop(0, team.light);
      jacket.addColorStop(0.42, team.jacket);
      jacket.addColorStop(1, team.jacketDark);
      ctx.fillStyle = jacket;
      ctx.strokeStyle = 'rgba(10, 20, 32, 0.9)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(bodyX, bodyY, 12.5, 9.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Shoulder stripe in white.
      ctx.strokeStyle = '#f7f3e7';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(bodyX, bodyY, 9.5, 6.2, 0, side > 0 ? -0.5 : 0.5, side > 0 ? 2.4 : 3.4);
      ctx.stroke();

      // Arms gripping the broom.
      ctx.strokeStyle = '#f6efe1';
      ctx.lineWidth = 4.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bodyX + 4, bodyY - side * 3.2);
      ctx.lineTo(gripX, gripY - side * 1.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(bodyX + 4, bodyY + side * 4.5);
      ctx.lineTo(gripX, gripY + side * 1.6);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(10, 20, 32, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Helmet and face from above.
      ctx.fillStyle = '#26384b';
      ctx.strokeStyle = '#0b1522';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(headX, headY, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = team.color;
      ctx.beginPath();
      ctx.arc(headX, headY, 5.4, -1.25, 1.25);
      ctx.lineTo(headX - 2.2, headY);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(242, 225, 199, 0.96)';
      ctx.beginPath();
      ctx.arc(headX + 2.7, headY, 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Broom shaft.
      ctx.strokeStyle = '#6b3d1e';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(gripX - 2, gripY);
      ctx.lineTo(broomX - 5, broomY);
      ctx.stroke();
      ctx.strokeStyle = '#d9a154';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(gripX - 1, gripY - 0.8);
      ctx.lineTo(broomX - 5, broomY - 0.8);
      ctx.stroke();
      // Hands.
      ctx.fillStyle = '#f1d9b5';
      ctx.strokeStyle = '#5a351c';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(gripX - 1, gripY, 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Sweeping motion arcs behind the broom head.
      if (power > 0.2) {
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.45 * power).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.moveTo(broomX - 12 - k * 5, broomY - 4 + k * 3.5);
          ctx.lineTo(broomX - 2 - k * 4, broomY - 4 + k * 3.5);
          ctx.stroke();
        }
      }

      // Broom head: padded block with bristles facing forward.
      ctx.save();
      ctx.translate(broomX, broomY);
      ctx.rotate(-side * 0.16 + Math.sin(phase) * 0.07);
      ctx.fillStyle = '#b8c3c5';
      ctx.strokeStyle = '#253746';
      ctx.lineWidth = 1.7;
      roundRect(ctx, -7, -6.5, 13, 13, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = team.color;
      ctx.fillRect(-5.5, -4.7, 4.4, 9.4);
      ctx.strokeStyle = '#f4ead2';
      ctx.lineWidth = 1.6;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(5.3, k * 2.2);
        ctx.lineTo(12.5 + (k % 2) * 1.4, k * 2.7);
        ctx.stroke();
      }
      ctx.restore();

      ctx.restore();
    }
  }

  drawCallout(ctx, stone, override = null) {
    const c = override || this.callout;
    if (!c || c.duration <= 0) return;
    const team = TEAMS[c.team] || TEAMS.red;
    const alpha = clamp(c.duration / 0.28, 0, 1);
    const fontPx = 16;
    ctx.save();
    ctx.font = `900 ${fontPx}px "Trebuchet MS", "Arial Black", sans-serif`;
    const textW = ctx.measureText(c.text).width;
    const w = Math.max(88, textW + 30);
    const h = 33;
    const anchorX = stone ? clamp(stone.x - 10, 90, SHEET.right - 100) : 640;
    const anchorY = stone ? clamp(stone.y - 90, SHEET.top + 38, SHEET.bottom - 90) : 260;
    const x = anchorX - w * 0.5;
    const y = anchorY - h;
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(3, 12, 24, 0.42)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#fffaf0';
    roundRect(ctx, x, y, w, h, 11);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = team.color;
    ctx.lineWidth = 3;
    ctx.stroke();
    // Tail pointing down toward the stone / sweepers.
    const tailX = clamp(stone ? stone.x : anchorX, x + 22, x + w - 22);
    ctx.fillStyle = '#fffaf0';
    ctx.beginPath();
    ctx.moveTo(tailX - 9, y + h - 1);
    ctx.lineTo(tailX, y + h + 13);
    ctx.lineTo(tailX + 9, y + h - 1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = team.color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(tailX - 8.5, y + h + 0.4);
    ctx.lineTo(tailX, y + h + 13);
    ctx.lineTo(tailX + 8.5, y + h + 0.4);
    ctx.stroke();
    ctx.fillStyle = '#102033';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(c.text, x + w * 0.5, y + h * 0.52);
    ctx.restore();
  }
}

export function sweepMeterColor(intensity) {
  if (intensity > 0.82) return '#ff9d4d';
  if (intensity > 0.45) return '#61dcef';
  return '#6aa8c0';
}
