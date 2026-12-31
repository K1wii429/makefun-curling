// Overhead arena scoreboard strip: END n/N, hammer marker, end-by-end grid,
// running totals, thinking clocks, stones-remaining icons and quick controls.
import { VIEW, TEAMS, PALETTE, LAYOUT, clamp, formatClock, otherTeam } from './config.js';
import { endLabel, scoreGridColumns, stonesRemaining } from './rules.js';

function roundedPath(g, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rr);
  g.lineTo(x + w, y + h - rr);
  g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  g.lineTo(x + rr, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rr);
  g.lineTo(x, y + rr);
  g.quadraticCurveTo(x, y, x + rr, y);
  g.closePath();
}

export function drawTeamGlyph(ctx, teamId, x, y, size = 12, options = {}) {
  const team = TEAMS[teamId];
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = team.color;
  ctx.strokeStyle = options.outline || 'rgba(5, 14, 24, 0.88)';
  ctx.lineWidth = options.lineWidth || 2;
  if (teamId === 'red') {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    const r = size * 0.62;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.04);
    ctx.lineTo(r * 0.95, r * 0.72);
    ctx.lineTo(-r * 0.95, r * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = options.inner || 'rgba(255,255,255,0.95)';
  if (teamId === 'red') {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.16, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const r = size * 0.22;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.86, r * 0.7);
    ctx.lineTo(-r * 0.86, r * 0.7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawHammerIcon(ctx, x, y, size = 18, options = {}) {
  const color = options.color || PALETTE.goldBright;
  const outline = options.outline || '#3b2604';
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 20, size / 20);
  ctx.rotate(-0.7);
  // Handle.
  ctx.strokeStyle = outline;
  ctx.lineWidth = 6.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-5.5, 10);
  ctx.lineTo(2.5, -6);
  ctx.stroke();
  ctx.strokeStyle = '#e9c990';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(-5.5, 10);
  ctx.lineTo(2.5, -6);
  ctx.stroke();
  // Head.
  ctx.fillStyle = color;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.4;
  roundedPath(ctx, -5.2, -11.8, 17.4, 9.2, 2.6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.fillRect(-3.4, -10.1, 12.4, 2.0);
  ctx.restore();
}

function stoneMiniIcon(ctx, x, y, filled, teamId, alpha = 1) {
  const team = TEAMS[teamId];
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = '#15202d';
  ctx.strokeStyle = 'rgba(200,225,240,0.4)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(x, y, 5.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (filled) {
    ctx.fillStyle = team.color;
    ctx.strokeStyle = 'rgba(5, 15, 25, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x, y, 4.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = teamId === 'red' ? 'rgba(255,255,255,0.9)' : 'rgba(35,28,8,0.9)';
    ctx.beginPath();
    ctx.arc(x, y, 1.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function topButton(ctx, x, y, w, h, symbol, label, action, ui, pointer, options = {}) {
  const hover = pointer && pointer.x >= x && pointer.x <= x + w && pointer.y >= y && pointer.y <= y + h;
  const active = options.active;
  ctx.save();
  ctx.fillStyle = hover ? 'rgba(39, 89, 130, 0.96)' : active ? 'rgba(38, 92, 115, 0.9)' : 'rgba(18, 43, 70, 0.92)';
  roundedPath(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = active ? PALETTE.cyan : hover ? PALETTE.goldBright : 'rgba(132, 177, 209, 0.42)';
  ctx.lineWidth = active ? 1.8 : 1.2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = active ? PALETTE.cyan : '#eef8ff';
  ctx.font = '900 15px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText(symbol, x + w * 0.5, y + 12.2);
  ctx.font = '700 8.5px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(190, 216, 234, 0.88)';
  ctx.fillText(label, x + w * 0.5, y + 25.2);
  ctx.restore();
  if (ui) ui.add(x, y, w, h, action, {});
}

function drawClockPanel(ctx, match, state) {
  const x = 840, y = 9, w = 166, h = 76;
  ctx.save();
  ctx.fillStyle = 'rgba(12, 30, 52, 0.82)';
  roundedPath(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(130, 173, 205, 0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  const activeTeam = state.phase === 'aiming' || state.phase === 'charging' || state.phase === 'sliding' ? state.delivery.team : null;
  let ry = y + 5;
  for (const teamId of ['red', 'yellow']) {
    const team = TEAMS[teamId];
    const active = activeTeam === teamId && !match.scoring;
    ctx.fillStyle = active ? (teamId === 'red' ? 'rgba(166, 40, 35, 0.36)' : 'rgba(153, 119, 21, 0.36)') : 'rgba(6, 18, 32, 0.56)';
    roundedPath(ctx, x + 5, ry, w - 10, 31, 7);
    ctx.fill();
    if (active) {
      ctx.strokeStyle = team.light;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
    drawTeamGlyph(ctx, teamId, x + 19, ry + 15.5, 13);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = team.light;
    ctx.font = '900 11px "Trebuchet MS", sans-serif';
    ctx.fillText(`${team.short} TIME`, x + 31, ry + 10.5);
    ctx.fillStyle = 'rgba(194, 217, 234, 0.8)';
    ctx.font = '700 8px "Trebuchet MS", sans-serif';
    ctx.fillText(active ? 'THINKING' : 'CLOCK', x + 31, ry + 22.5);
    ctx.fillStyle = '#f6fbff';
    ctx.font = '900 19px "Trebuchet MS", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(formatClock(match.clocks[teamId]), x + w - 11, ry + 17);
    ry += 34;
  }
  ctx.restore();
}

function drawStonesLeftPanel(ctx, match, state) {
  const x = 1012, y = 9, w = 154, h = 76;
  ctx.save();
  ctx.fillStyle = 'rgba(12, 30, 52, 0.82)';
  roundedPath(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(130, 173, 205, 0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // The current stone in flight has already been noted as delivered.
  let ry = y + 5;
  for (const teamId of ['red', 'yellow']) {
    const team = TEAMS[teamId];
    const left = stonesRemaining(match.deliveredBy, teamId);
    ctx.fillStyle = 'rgba(6, 18, 32, 0.56)';
    roundedPath(ctx, x + 5, ry, w - 10, 31, 7);
    ctx.fill();
    drawTeamGlyph(ctx, teamId, x + 18, ry + 15.5, 12);
    ctx.fillStyle = team.light;
    ctx.font = '900 11px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(teamId === 'red' ? 'R' : 'Y', x + 28, ry + 9.5);
    ctx.fillStyle = '#f2f8fc';
    ctx.font = '900 15px "Trebuchet MS", sans-serif';
    ctx.fillText(String(left), x + 28, ry + 22.5);
    for (let i = 0; i < 8; i++) {
      const filled = i < left;
      stoneMiniIcon(ctx, x + 48 + i * 12.4, ry + 15.5, filled, teamId, filled ? 1 : 0.52);
    }
    ry += 34;
  }
  ctx.restore();
}

export function drawScoreboard(ctx, state, ui = null, pointer = null, time = 0) {
  const match = state.match;
  if (!match) return;
  ctx.save();
  // Bar background.
  const bg = ctx.createLinearGradient(0, 0, 0, LAYOUT.topBar);
  bg.addColorStop(0, '#10263f');
  bg.addColorStop(0.52, '#0a1a2e');
  bg.addColorStop(1, '#06111f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW.width, LAYOUT.topBar);
  // Arena wash and thin pinstripes.
  const wash = ctx.createLinearGradient(0, 0, VIEW.width, 0);
  wash.addColorStop(0, 'rgba(55, 137, 181, 0.18)');
  wash.addColorStop(0.45, 'rgba(55, 137, 181, 0.03)');
  wash.addColorStop(0.78, 'rgba(245, 202, 53, 0.08)');
  wash.addColorStop(1, 'rgba(55, 137, 181, 0.14)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, VIEW.width, LAYOUT.topBar);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, 0, VIEW.width, 1.5);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(0, LAYOUT.topBar - 2.5, VIEW.width, 2.5);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(0, LAYOUT.topBar, VIEW.width, 3);

  // -------------------- left: brand, end, hammer
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 14px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText('HAMMER & HOARFROST', 14, 17);
  ctx.fillStyle = 'rgba(180, 208, 228, 0.85)';
  ctx.font = '700 9px "Trebuchet MS", sans-serif';
  ctx.fillText('FROSTFALL CHAMPIONSHIP', 15, 29.5);

  const scoring = match.scoring;
  const endNum = scoring ? scoring.end : match.end;
  const extra = endNum > match.regulationEnds;
  ctx.fillStyle = '#a9c6da';
  ctx.font = '900 13px "Trebuchet MS", sans-serif';
  ctx.fillText(extra ? 'EXTRA' : 'END', 15, 50.5);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 28px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText(`${endNum}`, extra ? 76 : 50, 51);
  ctx.fillStyle = 'rgba(196, 220, 237, 0.9)';
  ctx.font = '800 17px "Trebuchet MS", sans-serif';
  ctx.fillText(`/ ${match.regulationEnds}`, extra ? 100 : 79, 53.5);

  const hammerTeam = match.hammer;
  drawHammerIcon(ctx, 24, 77, 19);
  ctx.fillStyle = 'rgba(177, 205, 226, 0.88)';
  ctx.font = '800 9.5px "Trebuchet MS", sans-serif';
  ctx.fillText(scoring ? 'NEXT HAMMER' : 'HAMMER', 37, 74);
  ctx.fillStyle = TEAMS[hammerTeam].light;
  ctx.font = '900 13px "Trebuchet MS", sans-serif';
  ctx.fillText(TEAMS[hammerTeam].name, 37, 86);

  // Divider.
  ctx.fillStyle = 'rgba(160, 201, 230, 0.22)';
  ctx.fillRect(235, 10, 1.2, 76);

  // -------------------- centre: end-by-end grid
  const tableX = 245, tableY = 9, tableW = 584, tableH = 76;
  const played = match.endScores.length;
  const cols = Math.min(10, scoreGridColumns(match.regulationEnds, played));
  const nameW = 110, totalW = 76;
  const gridW = tableW - nameW - totalW;
  const colW = gridW / cols;
  const rowH = 26;
  const headH = 19;

  ctx.fillStyle = 'rgba(9, 25, 44, 0.86)';
  roundedPath(ctx, tableX, tableY, tableW, tableH, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(133, 177, 209, 0.32)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Current/next end column glow, including the scoring end.
  const currentEndIndex = endNum - 1;
  if (currentEndIndex >= 0 && currentEndIndex < cols) {
    const cx = tableX + nameW + currentEndIndex * colW;
    const glow = ctx.createLinearGradient(0, tableY, 0, tableY + tableH);
    glow.addColorStop(0, 'rgba(243, 195, 79, 0.25)');
    glow.addColorStop(1, 'rgba(243, 195, 79, 0.045)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx, tableY + 1, colW, tableH - 2);
    ctx.strokeStyle = 'rgba(255, 218, 122, 0.68)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cx + 0.5, tableY + 1, colW - 1, tableH - 2);
  }

  // Header labels.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(169, 201, 224, 0.9)';
  ctx.font = '800 11.5px "Trebuchet MS", sans-serif';
  for (let c = 0; c < cols; c++) {
    const cx = tableX + nameW + c * colW + colW * 0.5;
    const label = endLabel(c, match.regulationEnds);
    ctx.fillStyle = c === currentEndIndex ? PALETTE.goldBright : 'rgba(169, 201, 224, 0.9)';
    ctx.fillText(label, cx, tableY + 11.5);
  }
  ctx.fillStyle = 'rgba(169, 201, 224, 0.9)';
  ctx.font = '800 10.5px "Trebuchet MS", sans-serif';
  ctx.fillText('TOTAL', tableX + tableW - totalW * 0.5, tableY + 11.5);
  ctx.fillStyle = 'rgba(160, 201, 230, 0.2)';
  ctx.fillRect(tableX + 4, tableY + headH + 1, tableW - 8, 1);

  // Rows.
  const rowNames = ['red', 'yellow'];
  for (let r = 0; r < 2; r++) {
    const teamId = rowNames[r];
    const team = TEAMS[teamId];
    const ry = tableY + headH + r * rowH + 2;
    ctx.fillStyle = r === 0 ? 'rgba(228, 61, 54, 0.11)' : 'rgba(245, 202, 53, 0.10)';
    ctx.fillRect(tableX + 3, ry, tableW - 6, rowH - 2);
    // Team glyph, name, hammer.
    drawTeamGlyph(ctx, teamId, tableX + 15, ry + rowH * 0.5 - 1, 15, { inner: teamId === 'yellow' ? '#3d2d06' : 'rgba(255,255,255,0.96)' });
    ctx.textAlign = 'left';
    ctx.fillStyle = team.light;
    ctx.font = '900 13px "Trebuchet MS", "Arial Black", sans-serif';
    ctx.fillText(team.name, tableX + 27, ry + rowH * 0.5 - 0.5);
    if (teamId === hammerTeam) {
      drawHammerIcon(ctx, tableX + nameW - 19, ry + rowH * 0.5 - 0.5, 19);
    }
    // End cells.
    ctx.textAlign = 'center';
    for (let c = 0; c < cols; c++) {
      const cx = tableX + nameW + c * colW + colW * 0.5;
      const row = match.endScores[c];
      if (!row) {
        if (c === currentEndIndex) {
          ctx.fillStyle = 'rgba(255, 223, 145, 0.32)';
          ctx.font = '800 12px "Trebuchet MS", sans-serif';
          ctx.fillText('•', cx, ry + rowH * 0.5);
        }
        continue;
      }
      const value = row[teamId] || 0;
      if (value > 0) {
        ctx.fillStyle = teamId === 'red' ? '#ff9e94' : '#ffe680';
        ctx.font = '900 15.5px "Trebuchet MS", "Arial Black", sans-serif';
        ctx.fillText(String(value), cx, ry + rowH * 0.5);
      } else {
        ctx.fillStyle = 'rgba(154, 184, 206, 0.46)';
        ctx.font = '700 12px "Trebuchet MS", sans-serif';
        ctx.fillText('0', cx, ry + rowH * 0.5 + 0.5);
      }
    }
    // Running total.
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 22px "Trebuchet MS", "Arial Black", sans-serif';
    ctx.fillText(String(match.scores[teamId] || 0), tableX + tableW - totalW * 0.5, ry + rowH * 0.5 - 0.5);
    if (r === 0) {
      ctx.fillStyle = 'rgba(160, 201, 230, 0.18)';
      ctx.fillRect(tableX + 4, tableY + headH + rowH + 1, tableW - 8, 1);
    }
  }
  // Vertical separators.
  ctx.strokeStyle = 'rgba(159, 196, 224, 0.13)';
  ctx.lineWidth = 1;
  for (let c = 0; c <= cols; c++) {
    const x = tableX + nameW + c * colW;
    ctx.beginPath();
    ctx.moveTo(x, tableY + headH + 2);
    ctx.lineTo(x, tableY + tableH - 3);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(tableX + tableW - totalW, tableY + 3);
  ctx.lineTo(tableX + tableW - totalW, tableY + tableH - 3);
  ctx.stroke();

  // -------------------- right: clocks, stones left, quick buttons
  drawClockPanel(ctx, match, state);
  drawStonesLeftPanel(ctx, match, state);

  const bx = 1173, by = 9, bw = 45, bh = 36, gap = 4;
  topButton(ctx, bx, by, bw, bh, 'Z', 'ZOOM', 'zoom', ui, pointer, { active: state.cameraHouse });
  topButton(ctx, bx + bw + gap, by, bw, bh, 'H', 'HELP', 'help', ui, pointer);
  topButton(ctx, bx, by + bh + gap, bw, bh, state.settings.muted ? '×' : '♪', state.settings.muted ? 'MUTED' : 'SOUND', 'mute', ui, pointer, { active: state.settings.muted });
  topButton(ctx, bx + bw + gap, by + bh + gap, bw, bh, 'Ⅱ', 'PAUSE', 'pause', ui, pointer, { active: state.overlay === 'pause' });

  ctx.restore();
}

export function drawTopHudBackdrop(ctx, height = 96) {
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#10263f');
  bg.addColorStop(0.55, '#0a1a2e');
  bg.addColorStop(1, '#06111f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW.width, height);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(0, height - 2.5, VIEW.width, 2.5);
}

export { topButton };
