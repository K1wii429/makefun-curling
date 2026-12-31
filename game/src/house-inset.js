// Minimap-style House Cam inset: always shows the house and nearby guards with
// enlarged stones and a pulsing highlight on the currently counting stones.
import { SHEET, TEAMS, PALETTE, clamp } from './config.js';
import { scoreEnd, distanceFromButton, isInHouse } from './rules.js';

const TAU = Math.PI * 2;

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

function annulus(ctx, cx, cy, rOut, rIn, color, stroke = null) {
  ctx.beginPath();
  ctx.arc(cx, cy, rOut, 0, TAU, false);
  ctx.arc(cx, cy, rIn, 0, TAU, true);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

export function drawHouseInset(ctx, stones, state, options = {}) {
  const w = options.w || 170;
  const h = options.h || 168;
  const x = options.x !== undefined ? options.x : 1273 - w;
  const y = options.y !== undefined ? options.y : 104;
  const time = state.time || 0;
  const colorblind = Boolean(state.settings && state.settings.colorblind);
  const scoring = options.scoringInfo || (state.match && state.match.scoring ? state.match.scoring.result : null);
  const liveResult = scoring || scoreEnd(stones);
  const countingIds = new Set();
  if (liveResult && liveResult.team) {
    const arr = liveResult.counts && liveResult.counts[liveResult.team] ? liveResult.counts[liveResult.team] : [];
    for (const c of arr) countingIds.add(c.id);
  }

  const cx = x + w * 0.5;
  const cy = y + 23 + (h - 29) * 0.5;
  const ringR = 47;
  const scale = ringR / SHEET.houseR;

  ctx.save();
  // Panel frame.
  ctx.shadowColor = 'rgba(0, 8, 18, 0.55)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 5;
  const panelGrad = ctx.createLinearGradient(x, y, x + w, y + h);
  panelGrad.addColorStop(0, 'rgba(11, 31, 53, 0.95)');
  panelGrad.addColorStop(1, 'rgba(4, 15, 28, 0.95)');
  ctx.fillStyle = panelGrad;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(243, 195, 79, 0.85)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(123, 198, 226, 0.34)';
  ctx.lineWidth = 1;
  roundRect(ctx, x + 3.2, y + 3.2, w - 6.4, h - 6.4, 11);
  ctx.stroke();

  // Header.
  ctx.fillStyle = '#f2f8fc';
  ctx.font = '900 11.5px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('HOUSE CAM', x + 12, y + 14);
  ctx.fillStyle = time % 1.4 < 0.8 ? '#ff6a60' : '#7b3030';
  ctx.beginPath();
  ctx.arc(x + 85, y + 14, 3, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(156, 191, 216, 0.9)';
  ctx.font = '700 8.5px "Trebuchet MS", sans-serif';
  ctx.fillText('LIVE', x + 92, y + 14.2);
  // Counting badge.
  if (liveResult && liveResult.team) {
    const team = TEAMS[liveResult.team];
    const pts = liveResult.points || liveResult[liveResult.team] || 0;
    const label = `${liveResult.team === 'red' ? 'RED' : 'YEL'} ${pts}`;
    ctx.font = '900 9.5px "Trebuchet MS", sans-serif';
    const tw = ctx.measureText(label).width + 12;
    ctx.fillStyle = team.color;
    roundRect(ctx, x + w - 11 - tw, y + 5, tw, 18, 6);
    ctx.fill();
    ctx.fillStyle = liveResult.team === 'red' ? '#fff' : '#2c2104';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w - 11 - tw * 0.5, y + 14.2);
  } else {
    ctx.fillStyle = 'rgba(165, 195, 216, 0.82)';
    ctx.font = '800 9px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('OPEN HOUSE', x + w - 11, y + 14.2);
  }

  // Mini rink patch around the house.
  ctx.save();
  roundRect(ctx, x + 8, y + 27, w - 16, h - 35, 10);
  ctx.clip();
  const padGrad = ctx.createRadialGradient(cx - 12, cy - 15, 2, cx, cy, 78);
  padGrad.addColorStop(0, '#b9dce6');
  padGrad.addColorStop(0.65, '#8dbdcb');
  padGrad.addColorStop(1, '#6d9daf');
  ctx.fillStyle = padGrad;
  ctx.fillRect(x + 8, y + 27, w - 16, h - 35);
  // Subtle pebble dots in the inset.
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i < 34; i++) {
    const px = x + 12 + ((i * 37 + 13) % (w - 24));
    const py = y + 31 + ((i * 53 + 7) % (h - 44));
    ctx.beginPath();
    ctx.arc(px, py, 0.8 + (i % 3) * 0.35, 0, TAU);
    ctx.fill();
  }
  // Centre and tee line hints.
  ctx.strokeStyle = 'rgba(25, 69, 96, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + 9, cy);
  ctx.lineTo(x + w - 9, cy);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, y + 29);
  ctx.lineTo(cx, y + h - 9);
  ctx.stroke();

  // Mini painted house.
  annulus(ctx, cx, cy, ringR, ringR * 0.84, '#2c76cf', 'rgba(12,39,60,0.7)');
  annulus(ctx, cx, cy, ringR * 0.84, ringR * 0.62, '#f5f8fa', 'rgba(12,39,60,0.52)');
  annulus(ctx, cx, cy, ringR * 0.62, ringR * 0.31, '#dc473f', 'rgba(12,39,60,0.58)');
  ctx.fillStyle = '#f7fafc';
  ctx.beginPath();
  ctx.arc(cx, cy, ringR * 0.31, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(12,39,60,0.52)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#2669af';
  ctx.beginPath();
  ctx.arc(cx, cy, 2.5, 0, TAU);
  ctx.fill();

  // Nearby stones, enlarged and clamped to the mini panel.
  const active = stones.filter((s) => s.inplay)
    .sort((a, b) => distanceFromButton(a) - distanceFromButton(b));
  for (const s of active) {
    let dx = (s.x - SHEET.houseCx) * scale;
    let dy = (s.y - SHEET.houseCy) * scale;
    const maxR = 69;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    const sx = cx + dx;
    const sy = cy + dy;
    const team = TEAMS[s.team];
    const isCounting = countingIds.has(s.id);
    if (isCounting) {
      ctx.save();
      ctx.strokeStyle = '#ffd35b';
      ctx.shadowColor = 'rgba(255, 206, 80, 0.95)';
      ctx.shadowBlur = 8;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(sx, sy, 10.3 + Math.sin(time * 4.5 + d) * 0.65, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(4, 14, 24, 0.45)';
    ctx.beginPath();
    ctx.arc(sx + 1.5, sy + 2.3, 8.2, 0, TAU);
    ctx.fill();
    const grad = ctx.createRadialGradient(sx - 2, sy - 2.4, 1, sx, sy, 8.4);
    grad.addColorStop(0, team.light);
    grad.addColorStop(0.58, team.color);
    grad.addColorStop(1, team.dark);
    ctx.fillStyle = grad;
    ctx.strokeStyle = colorblind ? '#ffffff' : 'rgba(7, 17, 28, 0.9)';
    ctx.lineWidth = colorblind ? 2.2 : 1.8;
    ctx.beginPath();
    ctx.arc(sx, sy, 7.4, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = colorblind ? '#08111a' : team.deep;
    ctx.beginPath();
    ctx.arc(sx, sy, 3.8, 0, TAU);
    ctx.fill();
    // Shape marker.
    ctx.fillStyle = '#ffffff';
    if (s.team === 'red') {
      ctx.beginPath();
      ctx.arc(sx, sy, colorblind ? 2.35 : 1.4, 0, TAU);
      ctx.fill();
    } else {
      const r = colorblind ? 2.9 : 1.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy - r * 1.05);
      ctx.lineTo(sx + r, sy + r * 0.82);
      ctx.lineTo(sx - r, sy + r * 0.82);
      ctx.closePath();
      ctx.fill();
    }
    // Rotation notch.
    const nx = sx + Math.cos(s.rotation || 0) * 6.1;
    const ny = sy + Math.sin(s.rotation || 0) * 6.1;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx + Math.cos(s.rotation || 0) * 4.3, sy + Math.sin(s.rotation || 0) * 4.3);
    ctx.lineTo(nx, ny);
    ctx.stroke();
  }

  // Attack direction chevron.
  ctx.fillStyle = 'rgba(13, 42, 64, 0.76)';
  ctx.beginPath();
  ctx.moveTo(x + 13, cy - 4);
  ctx.lineTo(x + 21, cy);
  ctx.lineTo(x + 13, cy + 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Footer hint (not tiny decorative copy; readable state).
  ctx.fillStyle = 'rgba(188, 216, 236, 0.84)';
  ctx.font = '700 9.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const hint = state.match && state.match.scoring ? 'MEASURING HOUSE' : 'HOUSE MAP · ENLARGED';
  ctx.fillText(hint, x + w * 0.5, y + h - 7.5);
  ctx.restore();
}
