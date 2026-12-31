// Stone and ice-mark rendering: granite speckle, team-coloured handles,
// rotating rotation notches, colour-blind circle/triangle markers, stone trails,
// dotted preview paths, broom target, ghost rest marker, curl arrow and the
// animated measure overlay.
import { SHEET, TEAMS, RULES, PALETTE, clamp, otherTeam } from './config.js';
import { hashString, RNG } from './rng.js';
import { isInHouse, isInFGZ, distanceFromButton, houseZone } from './rules.js';

const TAU = Math.PI * 2;
const speckleCache = new Map();

function getSpeckles(id) {
  if (speckleCache.has(id)) return speckleCache.get(id);
  const rng = new RNG(hashString(String(id)) + 17);
  const list = [];
  for (let i = 0; i < 42; i++) {
    const a = rng.range(0, TAU);
    const r = Math.sqrt(rng.next()) * 0.82;
    list.push({
      x: Math.cos(a) * r, y: Math.sin(a) * r, r: rng.range(0.75, 2.0),
      color: rng.chance(0.45) ? 'rgba(20,26,34,0.42)' : rng.chance(0.72) ? 'rgba(248,251,255,0.6)' : rng.chance(0.5) ? 'rgba(246,184,178,0.42)' : 'rgba(127,183,214,0.38)',
    });
  }
  speckleCache.set(id, list);
  return list;
}

export class StoneTrails {
  constructor() {
    this.map = new Map();
    this.accum = new Map();
  }

  reset() {
    this.map.clear();
    this.accum.clear();
  }

  ensure(id) {
    if (!this.map.has(id)) this.map.set(id, []);
    return this.map.get(id);
  }

  update(stones, dt) {
    const activeIds = new Set();
    for (const s of stones) {
      if (!s.inplay) continue;
      activeIds.add(s.id);
      const speed = Math.hypot(s.vx, s.vy);
      if (speed > 18) {
        const acc = (this.accum.get(s.id) || 0) + dt;
        if (acc >= 0.055) {
          const arr = this.ensure(s.id);
          arr.push({ x: s.x, y: s.y, age: 0 });
          if (arr.length > 58) arr.shift();
          this.accum.set(s.id, 0);
        } else {
          this.accum.set(s.id, acc);
        }
      }
    }
    for (const [id, arr] of this.map) {
      for (const p of arr) p.age += dt;
      while (arr.length && (arr[0].age > 9 || (arr.length > 70))) arr.shift();
      if (!arr.length && !activeIds.has(id)) this.map.delete(id);
    }
  }

  addPreset(id, points, options = {}) {
    const step = options.ageStep !== undefined ? options.ageStep : 1.2;
    const start = options.ageStart !== undefined ? options.ageStart : 0;
    const arr = points.map((p, i) => ({ x: p.x, y: p.y, age: start + i * step }));
    this.map.set(id, arr);
  }

  draw(ctx, time = 0) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [id, arr] of this.map) {
      if (arr.length < 2) continue;
      for (let i = 1; i < arr.length; i++) {
        const a = arr[i - 1];
        const b = arr[i];
        const age = Math.min(9, (a.age + b.age) * 0.5);
        const fade = clamp(1 - age / 9, 0, 1);
        if (fade <= 0.01) continue;
        // Dark polished track plus a cool ice-edge gloss.
        ctx.strokeStyle = `rgba(24, 73, 102, ${(0.17 * fade).toFixed(3)})`;
        ctx.lineWidth = 15;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.24 * fade).toFixed(3)})`;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(a.x + 1, a.y - 2);
        ctx.lineTo(b.x + 1, b.y - 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(24, 73, 102, ${(0.12 * fade).toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

export function drawTeamShape(ctx, teamId, x = 0, y = 0, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (teamId === 'red') {
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, TAU);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -6.3);
    ctx.lineTo(6.3, 5.0);
    ctx.lineTo(-6.3, 5.0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawShadow(ctx, stone) {
  ctx.save();
  ctx.translate(stone.x + 5.2, stone.y + 7.4);
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, stone.radius * 1.28);
  g.addColorStop(0, 'rgba(3, 20, 35, 0.48)');
  g.addColorStop(0.65, 'rgba(3, 20, 35, 0.30)');
  g.addColorStop(1, 'rgba(3, 20, 35, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 1.5, stone.radius * 1.22, stone.radius * 1.05, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawStone(ctx, stone, options = {}) {
  const { time = 0, colorblind = false, shotStone = false, moving = false, alpha = 1 } = options;
  if (!stone.inplay) return;
  const team = TEAMS[stone.team];
  const R = stone.radius;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(stone.x, stone.y);

  if (shotStone) {
    const pulse = 1 + Math.sin(time * 4.4) * 0.07;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 218, 112, 0.9)';
    ctx.shadowColor = 'rgba(255, 207, 83, 0.9)';
    ctx.shadowBlur = 15;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, (R + 7.5) * pulse, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // Granite body.
  const base = ctx.createRadialGradient(-R * 0.35, -R * 0.42, R * 0.08, 0, 0, R * 1.03);
  base.addColorStop(0, '#f2f5f7');
  base.addColorStop(0.22, '#d3d9df');
  base.addColorStop(0.55, '#929ba6');
  base.addColorStop(0.82, '#66707c');
  base.addColorStop(1, '#3b4550');
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.fill();

  // Granite speckle, deterministic per stone id.
  const speckles = getSpeckles(stone.id);
  for (const sp of speckles) {
    ctx.fillStyle = sp.color;
    ctx.beginPath();
    ctx.arc(sp.x * R, sp.y * R, sp.r, 0, TAU);
    ctx.fill();
  }

  // Chiselled rim and running surface shine.
  ctx.strokeStyle = 'rgba(13, 22, 31, 0.92)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, R - 1.2, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, R - 4.0, Math.PI * 1.05, Math.PI * 1.72);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(22, 32, 44, 0.32)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, R - 3.8, Math.PI * 0.12, Math.PI * 0.88);
  ctx.stroke();

  // Coloured handle cap.
  const capR = colorblind ? 15.1 : 14.7;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 8, 14, 0.55)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2.2;
  const cap = ctx.createRadialGradient(-5, -5.5, 1, 0, 0, capR + 1);
  cap.addColorStop(0, team.light);
  cap.addColorStop(0.45, team.color);
  cap.addColorStop(1, team.dark);
  ctx.fillStyle = cap;
  ctx.beginPath();
  ctx.arc(0, 0, capR, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Handle rim.
  ctx.strokeStyle = colorblind ? '#ffffff' : 'rgba(15, 23, 33, 0.88)';
  ctx.lineWidth = colorblind ? 2.8 : 2.1;
  ctx.beginPath();
  ctx.arc(0, 0, capR - 0.7, 0, TAU);
  ctx.stroke();
  if (colorblind) {
    ctx.strokeStyle = '#09121c';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, capR + 1.3, 0, TAU);
    ctx.stroke();
  }

  // Inner grip disc.
  ctx.fillStyle = colorblind ? '#0a111a' : team.deep;
  ctx.beginPath();
  ctx.arc(0, 0, 8.9, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 8.2, 0, TAU);
  ctx.stroke();

  // Team shape marker: circle for red, triangle for yellow. Always present;
  // colour-blind mode enlarges it and adds high-contrast keylines.
  ctx.fillStyle = colorblind ? '#ffffff' : '#fff8e8';
  ctx.strokeStyle = colorblind ? '#08111b' : 'rgba(8, 14, 22, 0.55)';
  ctx.lineWidth = colorblind ? 1.15 : 0.75;
  const shapeScale = colorblind ? 1.24 : 0.78;
  const drawShape = () => {
    if (stone.team === 'red') {
      ctx.beginPath();
      ctx.arc(0, 0, 5.2 * shapeScale, 0, TAU);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -6.3 * shapeScale);
      ctx.lineTo(6.3 * shapeScale, 5.0 * shapeScale);
      ctx.lineTo(-6.3 * shapeScale, 5.0 * shapeScale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  };
  drawShape();

  // Rotation notch riding around the cap as the stone turns.
  const rot = stone.rotation || 0;
  const ux = Math.cos(rot);
  const uy = Math.sin(rot);
  ctx.strokeStyle = 'rgba(8, 15, 24, 0.62)';
  ctx.lineWidth = 4.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ux * 9.4, uy * 9.4);
  ctx.lineTo(ux * 13.5, uy * 13.5);
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(ux * 9.4, uy * 9.4);
  ctx.lineTo(ux * 13.5, uy * 13.5);
  ctx.stroke();

  if (moving) {
    // Small moving rotation arc outside the handle.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, R - 6.5, rot * 0.55, rot * 0.55 + 0.85 * stone.curlSign);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawStones(ctx, stones, options = {}) {
  const active = stones.filter((s) => s.inplay).sort((a, b) => a.y - b.y || a.id.localeCompare(b.id));
  for (const s of active) drawShadow(ctx, s);
  for (const s of active) {
    const moving = Math.hypot(s.vx, s.vy) > 5;
    drawStone(ctx, s, {
      time: options.time || 0,
      colorblind: options.colorblind,
      shotStone: options.shotStoneId === s.id,
      moving,
    });
  }
}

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

export function drawPredictedPath(ctx, delivery, options = {}) {
  if (!delivery || !delivery.preview || !delivery.preview.path) return;
  const path = delivery.preview.path;
  const time = options.time || 0;
  const team = TEAMS[delivery.team] || TEAMS.red;
  const color = options.color || team.light;
  if (path.length < 3) return;
  const end = Math.max(6, Math.min(path.length - 1, Math.floor(path.length * 0.43)));
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 1; i < end; i += 2) {
    const t = i / end;
    const p = path[i];
    const fade = Math.pow(1 - t, 1.15) * 0.95 + 0.05;
    const pulse = 0.88 + 0.12 * Math.sin(time * 6 - i * 0.45);
    const radius = (3.5 - 1.75 * t) * pulse;
    ctx.fillStyle = `rgba(8, 31, 49, ${(fade * 0.58).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(p.x + 0.5, p.y + 1.4, radius + 1.7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = `rgba(245, 254, 255, ${(fade * 0.96).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, TAU);
    ctx.fill();
    if (i % 6 === 1) {
      ctx.fillStyle = color;
      ctx.globalAlpha = fade * 0.9;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.25, radius * 0.52), 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

export function drawBroomTarget(ctx, delivery, options = {}) {
  if (!delivery || !delivery.target) return;
  const time = options.time || 0;
  const team = TEAMS[delivery.team] || TEAMS.red;
  const target = delivery.target;
  const pulse = 1 + Math.sin(time * 4.5) * 0.06;
  ctx.save();
  ctx.translate(target.x, target.y);
  // Soft target glow.
  const glow = ctx.createRadialGradient(0, 0, 3, 0, 0, 42);
  glow.addColorStop(0, 'rgba(255,255,255,0.35)');
  glow.addColorStop(0.55, delivery.team === 'red' ? 'rgba(255,119,105,0.20)' : 'rgba(255,222,102,0.24)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, TAU);
  ctx.fill();
  // Dark keyline then bright rings.
  ctx.strokeStyle = 'rgba(5, 21, 35, 0.78)';
  ctx.lineWidth = 6.4;
  ctx.beginPath();
  ctx.arc(0, 0, 20 * pulse, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = team.light;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, 0, 20 * pulse, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI * 0.5 + Math.PI * 0.25;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 13, Math.sin(a) * 13);
    ctx.lineTo(Math.cos(a) * 27, Math.sin(a) * 27);
    ctx.stroke();
  }
  ctx.fillStyle = '#fffdf6';
  ctx.strokeStyle = team.dark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 4.4, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Small pennant flag above the broom.
  ctx.strokeStyle = '#f1e8d4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-2, -21);
  ctx.lineTo(-2, -42);
  ctx.stroke();
  ctx.fillStyle = team.color;
  ctx.beginPath();
  ctx.moveTo(-2, -42);
  ctx.lineTo(17, -36);
  ctx.lineTo(-2, -29);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(8,19,31,0.72)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Broom label pill.
  ctx.font = '900 11px "Trebuchet MS", sans-serif';
  const labelW = 62;
  ctx.fillStyle = 'rgba(6, 18, 32, 0.9)';
  roundRect(ctx, -labelW * 0.5, 30, labelW, 20, 7);
  ctx.fill();
  ctx.strokeStyle = team.color;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#f8fcff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BROOM', 0, 40.5);
  ctx.restore();
}

export function drawGhostRest(ctx, delivery, options = {}) {
  if (!delivery || !delivery.ghost) return;
  const g = delivery.ghost;
  const time = options.time || 0;
  const team = TEAMS[delivery.team] || TEAMS.red;
  ctx.save();
  ctx.translate(g.x, g.y);
  ctx.setLineDash([5, 5]);
  ctx.lineDashOffset = -time * 14;
  ctx.strokeStyle = 'rgba(6, 25, 40, 0.72)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 25, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = team.light;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 25, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,255,255,0.78)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-6, 0); ctx.lineTo(6, 0);
  ctx.moveTo(0, -6); ctx.lineTo(0, 6);
  ctx.stroke();
  ctx.font = '900 10px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(6, 18, 32, 0.86)';
  roundRect(ctx, -31, -46, 62, 19, 6);
  ctx.fill();
  ctx.fillStyle = '#e7f4fb';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('~ EST. REST', 0, -36.5);
  ctx.restore();
}

export function drawCurlArrowIcon(ctx, x, y, curlSign, options = {}) {
  const {
    scale = 1, alpha = 1, time = 0, team = 'red', compact = false, label = null,
  } = options;
  const color = curlSign > 0 ? '#70e1f1' : '#ffd275';
  const text = label || (curlSign > 0 ? 'IN-TURN' : 'OUT-TURN');
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha *= alpha;
  // Badge body.
  ctx.fillStyle = 'rgba(5, 17, 31, 0.88)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  if (compact) {
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, TAU);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    roundRect(ctx, -27, -24, 114, 48, 14);
    ctx.fill();
    ctx.stroke();
  }
  ctx.save();
  if (compact) ctx.translate(0, 0);
  else ctx.translate(-6, 0);
  // Mirror the arc for out-turn (counter-clockwise).
  ctx.scale(1, curlSign > 0 ? 1 : -1);
  ctx.strokeStyle = color;
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, 15, -2.35, 0.1, false);
  ctx.stroke();
  const ax = Math.cos(0.1) * 15;
  const ay = Math.sin(0.1) * 15;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(ax + 5.5, ay + 1.5);
  ctx.lineTo(ax - 4.2, ay - 4.2);
  ctx.lineTo(ax - 3.2, ay + 5.3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  if (!compact) {
    ctx.fillStyle = '#f7fcff';
    ctx.font = '900 14px "Trebuchet MS", "Arial Black", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 22, 0.5);
  }
  ctx.restore();
}

// Top-down thrower in the hack / sliding out during charging.
export function drawThrower(ctx, stoneOrDelivery, options = {}) {
  const {
    x = SHEET.hackX + 8, y = SHEET.centerY, teamId = 'red', slide = 0,
    time = 0, charging = false, alpha = 1,
  } = options;
  const team = TEAMS[teamId] || TEAMS.red;
  const t = time;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x + slide * 44, y);
  // Shadow.
  ctx.fillStyle = 'rgba(8, 31, 48, 0.28)';
  ctx.beginPath();
  ctx.ellipse(4, 7, 24, 15, 0, 0, TAU);
  ctx.fill();
  // Rear leg locked in the hack.
  ctx.strokeStyle = '#1a2839';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-7, -7);
  ctx.lineTo(-25, -16);
  ctx.stroke();
  ctx.fillStyle = '#0b131f';
  roundRect(ctx, -37, -24, 18, 12, 4);
  ctx.fill();
  // Front leg / knee sliding.
  ctx.beginPath();
  ctx.moveTo(1, 8);
  ctx.lineTo(-14, 18);
  ctx.stroke();
  ctx.fillStyle = '#101b2a';
  roundRect(ctx, -25, 13, 18, 11, 4);
  ctx.fill();
  // Torso.
  const jacket = ctx.createLinearGradient(-12, -12, 14, 14);
  jacket.addColorStop(0, team.light);
  jacket.addColorStop(0.45, team.jacket);
  jacket.addColorStop(1, team.jacketDark);
  ctx.fillStyle = jacket;
  ctx.strokeStyle = 'rgba(8, 17, 29, 0.9)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(1, 0, 17, 12, charging ? 0.12 : -0.05, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // White shoulder flash.
  ctx.strokeStyle = '#fff4df';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-7, -8);
  ctx.quadraticCurveTo(3, -11, 12, -5);
  ctx.stroke();
  // Head / helmet, tilted toward the house.
  ctx.fillStyle = '#283b50';
  ctx.strokeStyle = '#09131f';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(15, 0, 9, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = team.color;
  ctx.beginPath();
  ctx.arc(15, 0, 6.6, -1.22, 1.22);
  ctx.lineTo(10, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(240, 220, 193, 0.96)';
  ctx.beginPath();
  ctx.arc(19.2, 0, 4.1, 0, TAU);
  ctx.fill();
  // Front arm pointing toward the broom line.
  ctx.strokeStyle = '#f5eddd';
  ctx.lineWidth = 4.8;
  ctx.beginPath();
  ctx.moveTo(9, 6);
  ctx.lineTo(22, 13);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(9, 20, 33, 0.55)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.fillStyle = '#f0d7b2';
  ctx.beginPath();
  ctx.arc(23, 13.5, 3.3, 0, TAU);
  ctx.fill();
  // Delivery broom lying along the thrower's right side.
  ctx.strokeStyle = '#6a3e21';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, 15);
  ctx.lineTo(31, 27);
  ctx.stroke();
  ctx.strokeStyle = '#dda758';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-3, 14.5);
  ctx.lineTo(31, 26.5);
  ctx.stroke();
  ctx.save();
  ctx.translate(35, 29);
  ctx.rotate(0.3);
  ctx.fillStyle = '#b9c5c8';
  ctx.strokeStyle = '#203341';
  ctx.lineWidth = 1.5;
  roundRect(ctx, -5, -5, 25, 9, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = team.color;
  ctx.fillRect(-3, -3.6, 6, 7.2);
  ctx.strokeStyle = '#f6ebd3';
  ctx.lineWidth = 1.3;
  for (let k = -2; k <= 2; k++) {
    ctx.beginPath();
    ctx.moveTo(20, k * 1.7);
    ctx.lineTo(26, k * 2.1);
    ctx.stroke();
  }
  ctx.restore();
  // Small tags in the hack.
  ctx.restore();
}

export function drawMeasureOverlay(ctx, info, options = {}) {
  if (!info) return;
  const { time = 0, stones = [], colorblind = false, stage = 'banner', progress = 1, teamOverride = null } = options;
  const byId = new Map(stones.map((s) => [s.id, s]));
  const teamId = teamOverride || info.team;
  if (!teamId) return;
  const team = TEAMS[teamId];
  const pulse = 1 + Math.sin(time * 4.2) * 0.06;
  const grow = clamp(progress, 0, 1);
  ctx.save();

  // Dashed measuring rays from the button to each counting stone.
  for (let i = 0; i < info.counting.length; i++) {
    const c = info.counting[i];
    const p = byId.get(c.id) || c;
    const sx = SHEET.houseCx;
    const sy = SHEET.houseCy;
    const ex = sx + (p.x - sx) * grow;
    const ey = sy + (p.y - sy) * grow;
    ctx.strokeStyle = 'rgba(5, 23, 38, 0.58)';
    ctx.lineWidth = 5.6;
    ctx.setLineDash([8, 7]);
    ctx.lineDashOffset = -time * 22;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 216, 103, 0.95)';
    ctx.lineWidth = 2.7;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#fff5cb';
    ctx.strokeStyle = 'rgba(20, 27, 34, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ex, ey, 4.2, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }

  // Closest opponent ray.
  if (info.opponentBest) {
    const ob = info.opponentBest;
    const p = byId.get(ob.id) || ob;
    ctx.strokeStyle = 'rgba(7, 26, 42, 0.55)';
    ctx.lineWidth = 4.8;
    ctx.setLineDash([5, 8]);
    ctx.lineDashOffset = time * 18;
    ctx.beginPath();
    ctx.moveTo(SHEET.houseCx, SHEET.houseCy);
    ctx.lineTo(SHEET.houseCx + (p.x - SHEET.houseCx) * grow, SHEET.houseCy + (p.y - SHEET.houseCy) * grow);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(105, 221, 244, 0.9)';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(SHEET.houseCx, SHEET.houseCy);
    ctx.lineTo(SHEET.houseCx + (p.x - SHEET.houseCx) * grow, SHEET.houseCy + (p.y - SHEET.houseCy) * grow);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Ring-highlight every counting stone.
  for (let i = 0; i < info.counting.length; i++) {
    const c = info.counting[i];
    const p = byId.get(c.id) || c;
    const rr = (SHEET.stoneR + 9.5) * pulse;
    ctx.save();
    ctx.shadowColor = 'rgba(255, 206, 80, 0.95)';
    ctx.shadowBlur = 16;
    ctx.strokeStyle = '#ffd35b';
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.arc(p.x, p.y, rr, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, rr + 3.4, 0, TAU);
    ctx.stroke();
    ctx.restore();
    // Number badge placed radially outward from the button.
    const dx = p.x - SHEET.houseCx;
    const dy = p.y - SHEET.houseCy;
    const dl = Math.hypot(dx, dy) || 1;
    const bx = p.x + (dx / dl) * (SHEET.stoneR + 23);
    const by = p.y + (dy / dl) * (SHEET.stoneR + 23);
    ctx.fillStyle = '#ffd35b';
    ctx.strokeStyle = '#18222f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bx, by, 9.2, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#162130';
    ctx.font = '900 11px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), bx, by + 0.5);
  }

  // Close measure bracket between the last counting stone and opponent best.
  if (info.close && info.opponentBest && info.counting.length) {
    const last = info.counting[info.counting.length - 1];
    const ob = info.opponentBest;
    const mx = (last.x + ob.x) * 0.5;
    const my = (last.y + ob.y) * 0.5;
    ctx.strokeStyle = 'rgba(8, 25, 40, 0.86)';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(ob.x, ob.y);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(ob.x, ob.y);
    ctx.stroke();
    const label = `+${Math.max(0, info.margin).toFixed(1)} px`;
    ctx.font = '900 12px "Trebuchet MS", sans-serif';
    const tw = ctx.measureText(label).width + 20;
    ctx.fillStyle = 'rgba(5, 17, 30, 0.94)';
    roundRect(ctx, mx - tw * 0.5, my - 29, tw, 23, 7);
    ctx.fill();
    ctx.strokeStyle = '#ffd35b';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#fff3bd';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, mx, my - 17);
  }
  ctx.restore();
}

export function drawShotFeedback(ctx, grade, x, y, options = {}) {
  if (!grade) return;
  const time = options.time || 0;
  const good = grade.grade === 'made';
  const half = grade.grade === 'half';
  const color = good ? '#54d79b' : half ? '#ffd05d' : '#ff776e';
  const alpha = clamp(options.alpha !== undefined ? options.alpha : 1, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  const bounce = good ? -Math.abs(Math.sin(time * 2.1)) * 5 : 0;
  ctx.translate(0, bounce);
  // Feedback chip at the top of the sheet.
  const sub = grade.reason || '';
  ctx.font = '900 19px "Trebuchet MS", "Arial Black", sans-serif';
  const title = `${grade.label.toUpperCase()}  ·  ${grade.callId === 'hitroll' ? 'HIT & ROLL' : grade.callId.toUpperCase()}`;
  const tw = ctx.measureText(title).width;
  ctx.font = '700 12px "Trebuchet MS", sans-serif';
  const sw = ctx.measureText(sub).width;
  const w = clamp(Math.max(tw, sw) + 54, 250, 560);
  ctx.fillStyle = 'rgba(5, 17, 31, 0.93)';
  roundRect(ctx, -w * 0.5, -30, w, 56, 13);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(-w * 0.5 + 22, -2, 5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f8fcff';
  ctx.font = '900 19px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, -w * 0.5 + 35, -3);
  ctx.fillStyle = 'rgba(197, 222, 238, 0.94)';
  ctx.font = '700 12px "Trebuchet MS", sans-serif';
  ctx.fillText(sub.length > 80 ? `${sub.slice(0, 78)}…` : sub, -w * 0.5 + 21, 17);
  ctx.restore();
}

export function labelForHouseZone(stone) {
  const z = houseZone(stone);
  if (z === 'out') return isInFGZ(stone) ? 'FGZ' : 'OUT';
  return z.toUpperCase();
}
