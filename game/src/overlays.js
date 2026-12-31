// Full-screen interface overlays: title/logo and mode select, help/rules,
// pause, concede confirmation, end-of-match result scorecard and Shot Lab
// framing + goal panel. All buttons register hit regions with the shared UI map.
import {
  VIEW, PALETTE, TEAMS, RULES, DIFFICULTY, clamp, formatClock, otherTeam,
} from './config.js';
import { CHALLENGES, evaluateChallenge, totalStars, challengeOperationHint } from './challenges.js';
import { statsSummary, describeResult, winnerLabel, matchSnapshot } from './match.js';
import { drawTeamGlyph, drawHammerIcon, topButton, drawTopHudBackdrop } from './scoreboard.js';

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

export function wrapLines(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function drawWrapped(ctx, text, x, y, maxWidth, lineHeight, options = {}) {
  const { font = '700 13px "Trebuchet MS", sans-serif', color = '#eaf4fb', maxLines = 4, align = 'left' } = options;
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'top';
  ctx.textAlign = align;
  const lines = wrapLines(ctx, text, maxWidth);
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines) shown[maxLines - 1] = `${shown[maxLines - 1].slice(0, -1)}…`;
  for (let i = 0; i < shown.length; i++) {
    ctx.fillText(shown[i], x, y + i * lineHeight);
  }
  ctx.restore();
  return shown.length * lineHeight;
}

function isHover(pointer, x, y, w, h) {
  return pointer && pointer.x >= x && pointer.x <= x + w && pointer.y >= y && pointer.y <= y + h;
}

function glassPanel(ctx, x, y, w, h, options = {}) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 6, 15, 0.62)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, options.top || 'rgba(15, 38, 63, 0.94)');
  grad.addColorStop(1, options.bottom || 'rgba(5, 15, 28, 0.95)');
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, w, h, options.radius || 20);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = options.border || 'rgba(243, 195, 79, 0.62)';
  ctx.lineWidth = options.borderWidth || 1.8;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(116, 190, 222, 0.24)';
  ctx.lineWidth = 1;
  roundRect(ctx, x + 4, y + 4, w - 8, h - 8, Math.max(2, (options.radius || 20) - 4));
  ctx.stroke();
  ctx.restore();
}

function uiButton(ctx, ui, pointer, opts) {
  const {
    x, y, w, h, label, sub = null, action, data = {}, selected = false,
    hoverColor, baseColor, borderColor, labelColor = '#f7fbff', fontSize = 15,
    subColor = 'rgba(191, 216, 235, 0.88)', disabled = false, accent = PALETTE.gold,
    align = 'center', padLeft = 14, radius = 10, icon = null,
  } = opts;
  const hover = !disabled && isHover(pointer, x, y, w, h);
  ctx.save();
  ctx.globalAlpha = disabled ? 0.44 : 1;
  const fill = selected
    ? (baseColor || 'rgba(31, 87, 112, 0.97)')
    : hover ? (hoverColor || 'rgba(36, 81, 115, 0.97)') : (baseColor || 'rgba(14, 38, 62, 0.94)');
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = selected ? accent : hover ? PALETTE.goldBright : (borderColor || 'rgba(129, 174, 206, 0.42)');
  ctx.lineWidth = selected ? 2.3 : hover ? 1.7 : 1.2;
  ctx.stroke();
  if (selected) {
    ctx.strokeStyle = 'rgba(111, 223, 241, 0.5)';
    ctx.lineWidth = 1.1;
    roundRect(ctx, x + 3, y + 3, w - 6, h - 6, Math.max(3, radius - 3));
    ctx.stroke();
  }
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const tx = align === 'left' ? x + padLeft : x + w * 0.5;
  if (icon) icon(ctx, align === 'left' ? x + padLeft + 12 : x + w * 0.5, y + (sub ? h * 0.36 : h * 0.5));
  const labelY = sub ? y + h * 0.4 : y + h * 0.52;
  ctx.fillStyle = disabled ? 'rgba(230,240,248,0.65)' : labelColor;
  ctx.font = `900 ${fontSize}px "Trebuchet MS", "Arial Black", sans-serif`;
  ctx.fillText(label, tx, labelY);
  if (sub) {
    ctx.fillStyle = subColor;
    ctx.font = '700 10px "Trebuchet MS", sans-serif';
    ctx.fillText(sub, tx, y + h * 0.72);
  }
  ctx.restore();
  if (ui) ui.add(x, y, w, h, action, { ...data, disabled });
}

function togglePill(ctx, ui, pointer, x, y, w, label, on, action, data = {}) {
  const hover = isHover(pointer, x, y, w, 30);
  ctx.save();
  ctx.fillStyle = hover ? 'rgba(33, 72, 102, 0.95)' : 'rgba(13, 35, 57, 0.92)';
  roundRect(ctx, x, y, w, 30, 9);
  ctx.fill();
  ctx.strokeStyle = on ? 'rgba(112, 225, 241, 0.72)' : 'rgba(130, 171, 202, 0.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // switch
  const sw = 30, sx = x + 8, sy = y + 6;
  ctx.fillStyle = on ? '#2f9eaa' : '#233b54';
  roundRect(ctx, sx, sy, sw, 18, 9);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(on ? sx + sw - 9 : sx + 9, sy + 9, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = on ? '#e8fbff' : 'rgba(190, 214, 232, 0.84)';
  ctx.font = '800 10.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 45, y + 15.5);
  ctx.restore();
  if (ui) ui.add(x, y, w, 30, action, data);
}

// ------------------------------------------------------------------ TITLE

export function drawTitleOverlay(ctx, state, ui, pointer, time) {
  const cfg = state.title;
  ctx.save();
  // Deep stage wash that preserves hints of sheet and house behind it.
  const leftWash = ctx.createLinearGradient(0, 0, VIEW.width, 0);
  leftWash.addColorStop(0, 'rgba(3, 11, 21, 0.97)');
  leftWash.addColorStop(0.48, 'rgba(4, 14, 26, 0.91)');
  leftWash.addColorStop(0.72, 'rgba(4, 14, 26, 0.72)');
  leftWash.addColorStop(1, 'rgba(4, 14, 26, 0.88)');
  ctx.fillStyle = leftWash;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const vignette = ctx.createRadialGradient(610, 350, 120, 640, 400, 760);
  vignette.addColorStop(0, 'rgba(20, 68, 99, 0.14)');
  vignette.addColorStop(0.6, 'rgba(3, 10, 19, 0.12)');
  vignette.addColorStop(1, 'rgba(1, 5, 11, 0.7)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  // Frost / aurora streaks behind the logo.
  ctx.save();
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 5; i++) {
    const x = 40 + i * 128;
    const a = 0.05 + 0.025 * Math.sin(time * 0.7 + i);
    ctx.strokeStyle = i % 2 ? `rgba(243,195,79,${a + 0.03})` : `rgba(112,225,241,${a})`;
    ctx.lineWidth = 2 + i * 0.6;
    ctx.beginPath();
    ctx.moveTo(x, 82);
    ctx.bezierCurveTo(x + 54, 180, x - 20, 360, x + 66, 770);
    ctx.stroke();
  }
  ctx.restore();

  // Left brand block.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 13px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText('FROSTFALL ARENA  ·  CHAMPIONSHIP SERIES', 64, 64);
  ctx.fillStyle = 'rgba(134, 205, 231, 0.82)';
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.fillText('THE GREAT NORTHERN ICE INVITATIONAL', 64, 82);

  // Big original wordmark.
  ctx.save();
  ctx.shadowColor = 'rgba(0, 6, 14, 0.82)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 9;
  const logoGrad = ctx.createLinearGradient(0, 114, 0, 270);
  logoGrad.addColorStop(0, '#ffffff');
  logoGrad.addColorStop(0.48, '#e7f5fb');
  logoGrad.addColorStop(0.52, '#b9d7e7');
  logoGrad.addColorStop(1, '#7ea9bf');
  ctx.fillStyle = logoGrad;
  ctx.font = '900 98px "Arial Black", "Trebuchet MS", sans-serif';
  ctx.fillText('HAMMER', 58, 174);
  ctx.font = 'italic 900 68px Georgia, "Times New Roman", serif';
  const ampGrad = ctx.createLinearGradient(0, 220, 0, 300);
  ampGrad.addColorStop(0, '#ffe7a4');
  ampGrad.addColorStop(0.54, '#f3c34f');
  ampGrad.addColorStop(1, '#b67f19');
  ctx.fillStyle = ampGrad;
  ctx.fillText('&', 69, 264);
  ctx.fillStyle = logoGrad;
  ctx.font = '900 66px "Arial Black", "Trebuchet MS", sans-serif';
  ctx.fillText('HOARFROST', 134, 260);
  ctx.restore();

  // Underline with frost ticks and a hammer emblem.
  ctx.strokeStyle = 'rgba(112, 225, 241, 0.78)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(64, 307);
  ctx.lineTo(572, 307);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(243, 195, 79, 0.88)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(64, 307);
  ctx.lineTo(250, 307);
  ctx.stroke();
  drawHammerIcon(ctx, 605, 300, 38);
  ctx.fillStyle = '#f3c34f';
  ctx.font = '900 22px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText('CHAMPIONSHIP CURLING', 66, 340);

  ctx.fillStyle = 'rgba(207, 230, 244, 0.94)';
  ctx.font = '700 16px Georgia, serif';
  ctx.fillText('Read the house. Call the shot. Sweep it home.', 66, 375);

  // Feature pills.
  const pills = ['8 STONES PER TEAM', 'REAL CURL & WEIGHT', 'TACTICAL AI SKIP', '8 SHOT LAB PUZZLES'];
  let px = 66;
  ctx.font = '900 9.5px "Trebuchet MS", sans-serif';
  for (const p of pills) {
    const tw = ctx.measureText(p).width + 20;
    ctx.fillStyle = 'rgba(19, 52, 80, 0.86)';
    roundRect(ctx, px, 402, tw, 25, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(108, 190, 220, 0.42)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#cae8f5';
    ctx.textAlign = 'center';
    ctx.fillText(p, px + tw * 0.5, 415.2);
    px += tw + 8;
  }

  // Controls ticket at lower left.
  glassPanel(ctx, 54, 492, 592, 244, { top: 'rgba(12, 32, 54, 0.9)', bottom: 'rgba(5, 15, 28, 0.93)', radius: 17, border: 'rgba(112, 178, 211, 0.42)' });
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 12px "Trebuchet MS", sans-serif';
  ctx.fillText('ON THE ICE', 74, 516);
  ctx.fillStyle = 'rgba(190, 218, 237, 0.9)';
  ctx.font = '700 11px "Trebuchet MS", sans-serif';
  ctx.fillText('Move mouse — aim the broom', 74, 542);
  ctx.fillText('Q / A  in-turn   ·   E / D  out-turn   ·   wheel cycles curl', 74, 565);
  ctx.fillText('Hold mouse / SPACE — charge weight, release to deliver', 74, 588);
  ctx.fillText('During the slide: hold mouse / SPACE + wiggle to sweep', 74, 611);
  ctx.fillText('1–6 calls   ·   Z house zoom   ·   H rules   ·   0 mute', 74, 634);
  ctx.fillText('P / Esc pause   ·   C concede   ·   G follow zoom', 74, 657);
  ctx.fillStyle = 'rgba(132, 190, 218, 0.86)';
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.fillText('First hammer: RED. Non-hammer team throws first. Tied after the last end → extra end.', 74, 688);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(74, 704, 550, 1);
  ctx.fillStyle = 'rgba(190, 216, 235, 0.74)';
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.fillText('A complete end is 16 stones. Blank ends keep the hammer. Closest stones count.', 74, 719);

  // Right selection panel.
  const rx = 718, ry = 76, rw = 518, rh = 668;
  glassPanel(ctx, rx, ry, rw, rh, { radius: 22 });
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 12px "Trebuchet MS", sans-serif';
  ctx.fillText('CHOOSE YOUR NIGHT AT THE FROSTFALL', rx + 28, ry + 32);

  // Mode cards.
  const modes = [
    { id: 'ai', title: 'VS AI SKIP', sub: 'You are RED · AI is YELLOW', icon: 'stone' },
    { id: 'hotseat', title: 'HOTSEAT 2P', sub: 'Two skips on one screen', icon: 'duo' },
    { id: 'lab', title: 'SHOT LAB', sub: '8 puzzles · local stars', icon: 'target' },
  ];
  const modeIcon = (kind) => (c, x, y) => {
    c.save();
    if (kind === 'stone') {
      c.fillStyle = '#e43d36'; c.strokeStyle = '#fff'; c.lineWidth = 2;
      c.beginPath(); c.arc(x, y, 10, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2); c.fill();
    } else if (kind === 'duo') {
      c.fillStyle = '#e43d36'; c.beginPath(); c.arc(x - 7, y + 2, 7.5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#f5ca35'; c.beginPath(); c.moveTo(x + 8, y - 8); c.lineTo(x + 16, y + 8); c.lineTo(x, y + 8); c.closePath(); c.fill();
    } else {
      c.strokeStyle = '#70e1f1'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(x, y, 11, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2); c.stroke();
      c.fillStyle = '#f3c34f'; c.beginPath(); c.arc(x, y, 2.4, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  };
  for (let i = 0; i < modes.length; i++) {
    const m = modes[i];
    const bx = rx + 26 + i * 158, by = ry + 54, bw = 150, bh = 86;
    const selected = cfg.mode === m.id;
    uiButton(ctx, ui, pointer, {
      x: bx, y: by, w: bw, h: bh, label: m.title, sub: m.sub, action: 'title-mode', data: { mode: m.id },
      selected, fontSize: 14, baseColor: selected ? 'rgba(33, 93, 117, 0.97)' : 'rgba(12, 33, 56, 0.94)',
      icon: modeIcon(m.icon), radius: 12,
    });
  }

  // Difficulty.
  ctx.fillStyle = 'rgba(181, 210, 231, 0.9)';
  ctx.font = '900 11px "Trebuchet MS", sans-serif';
  ctx.fillText('SKIP DIFFICULTY', rx + 28, ry + 172);
  const diffs = [
    { id: 'club', label: 'CLUB', sub: 'Forgiving skip' },
    { id: 'provincial', label: 'PROVINCIAL', sub: 'Sharp tactician' },
    { id: 'worlds', label: 'WORLDS', sub: 'Relentless search' },
  ];
  for (let i = 0; i < diffs.length; i++) {
    const d = diffs[i];
    const bx = rx + 26 + i * 158, by = ry + 188, bw = 150, bh = 66;
    const selected = cfg.difficulty === d.id;
    uiButton(ctx, ui, pointer, {
      x: bx, y: by, w: bw, h: bh, label: d.label, sub: d.sub, action: 'title-difficulty', data: { difficulty: d.id },
      selected, fontSize: 16, baseColor: selected ? 'rgba(106, 64, 19, 0.94)' : 'rgba(12, 33, 56, 0.94)',
      accent: d.id === 'worlds' ? '#ffd36e' : d.id === 'provincial' ? '#9ddff2' : '#8ed9b4',
    });
  }

  // Ends.
  ctx.fillStyle = 'rgba(181, 210, 231, 0.9)';
  ctx.font = '900 11px "Trebuchet MS", sans-serif';
  ctx.fillText('REGULATION ENDS', rx + 28, ry + 286);
  for (let i = 0; i < RULES.allowedEnds.length; i++) {
    const n = RULES.allowedEnds[i];
    const bx = rx + 26 + i * 158, by = ry + 302, bw = 150, bh = 56;
    const selected = cfg.ends === n;
    uiButton(ctx, ui, pointer, {
      x: bx, y: by, w: bw, h: bh, label: `${n} ENDS`, sub: n === 4 ? 'Sprint' : n === 6 ? 'Championship' : 'Marathon',
      action: 'title-ends', data: { ends: n }, selected, fontSize: 18,
    });
  }

  // Start button.
  const startY = ry + 386;
  const startHover = isHover(pointer, rx + 26, startY, 466, 66);
  ctx.save();
  ctx.shadowColor = 'rgba(243, 195, 79, 0.34)';
  ctx.shadowBlur = startHover ? 24 : 12;
  const st = ctx.createLinearGradient(rx + 26, startY, rx + 492, startY + 66);
  st.addColorStop(0, startHover ? '#ffe394' : '#f1c34f');
  st.addColorStop(0.55, startHover ? '#f8c859' : '#dba536');
  st.addColorStop(1, '#b9831d');
  ctx.fillStyle = st;
  roundRect(ctx, rx + 26, startY, 466, 66, 14);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#fff1bf';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#172130';
  ctx.font = '900 24px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const startLabel = cfg.mode === 'lab' ? 'ENTER SHOT LAB' : cfg.mode === 'hotseat' ? 'START HOTSEAT' : 'START MATCH';
  ctx.fillText(startLabel, rx + 259, startY + 28);
  ctx.font = '800 10px "Trebuchet MS", sans-serif';
  ctx.fillText('PRESS ENTER  ·  HAMMER TO RED', rx + 259, startY + 49);
  ctx.restore();
  if (ui) ui.add(rx + 26, startY, 466, 66, 'title-start', {});

  // Settings toggles.
  ctx.fillStyle = 'rgba(181, 210, 231, 0.9)';
  ctx.font = '900 10.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ACCESSIBILITY & CAMERA', rx + 28, ry + 480);
  togglePill(ctx, ui, pointer, rx + 26, ry + 495, 150, 'SHAPE MARKERS', state.settings.colorblind, 'toggle-colorblind');
  togglePill(ctx, ui, pointer, rx + 184, ry + 495, 144, 'FOLLOW ZOOM', state.settings.followZoom, 'toggle-follow');
  togglePill(ctx, ui, pointer, rx + 336, ry + 495, 156, state.settings.muted ? 'SOUND OFF' : 'SOUND ON', !state.settings.muted, 'toggle-mute');
  ctx.fillStyle = 'rgba(158, 190, 213, 0.78)';
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.fillText('Shape markers use a circle for RED and a triangle for YELLOW.', rx + 30, ry + 547);
  ctx.fillText('Follow zoom eases toward the house while a stone is in flight.', rx + 30, ry + 564);

  // Mini instructions strip.
  ctx.fillStyle = 'rgba(9, 26, 45, 0.82)';
  roundRect(ctx, rx + 24, ry + 586, 470, 58, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(111, 178, 211, 0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 10.5px "Trebuchet MS", sans-serif';
  ctx.fillText('A ONE-MINUTE CURLING CLINIC', rx + 40, ry + 604);
  ctx.fillStyle = 'rgba(213, 232, 244, 0.9)';
  ctx.font = '700 11px "Trebuchet MS", sans-serif';
  ctx.fillText('Call the shot → set the broom → time the weight → sweep the slide.', rx + 40, ry + 625);

  // Corner credit.
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(165, 196, 218, 0.64)';
  ctx.font = '700 9.5px "Trebuchet MS", sans-serif';
  ctx.fillText('ORIGINAL GAME  ·  CANVAS 2D + WEBAUDIO  ·  FROSTFALL 2026', VIEW.width - 18, VIEW.height - 13);
  ctx.restore();
}

// ------------------------------------------------------------------ HELP

export function drawHelpOverlay(ctx, state, ui, pointer, time) {
  ctx.save();
  ctx.fillStyle = 'rgba(2, 9, 18, 0.84)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const x = 70, y = 40, w = 1140, h = 720;
  glassPanel(ctx, x, y, w, h, { radius: 22, border: 'rgba(243,195,79,0.72)' });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 13px "Trebuchet MS", sans-serif';
  ctx.fillText('FROSTFALL RULEBOOK  ·  PLAIN-LANGUAGE CURLING', x + 34, y + 31);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText('HOW TO CURL', x + 34, y + 66);
  uiButton(ctx, ui, pointer, { x: x + w - 130, y: y + 23, w: 98, h: 38, label: 'CLOSE', action: 'close-help', fontSize: 13 });

  const colY = y + 104;
  const colW = 336;
  const colX = [x + 34, x + 398, x + 762];
  // Column 1: match flow.
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 15px "Trebuchet MS", sans-serif';
  ctx.fillText('THE MATCH', colX[0], colY);
  ctx.fillStyle = 'rgba(112, 225, 241, 0.65)';
  ctx.fillRect(colX[0], colY + 14, colW, 1.5);
  const rulesA = [
    ['8 STONES EACH', 'RED and YELLOW throw eight stones per end. The team without the hammer throws first, then the teams alternate.'],
    ['THE HAMMER', 'The hammer is the last stone of the end. The loser of an end gets it next; a blank end keeps it with the same team.'],
    ['SCORING', 'When all 16 stones stop, only stones in or touching the house count. The team with the stone closest to the button scores one for every stone closer than the opponent’s best.'],
    ['BLANK END & EXTRA END', 'If no stone counts, the end is blank and the hammer does not move. If the score is tied after the last regulation end, extra ends continue until someone leads.'],
    ['CONCEDE', 'A skip can concede at any time. The clock is informational only; nobody forfeits on time.'],
  ];
  let ty = colY + 34;
  for (const [head, body] of rulesA) {
    ctx.fillStyle = '#f7fbff';
    ctx.font = '900 12.5px "Trebuchet MS", sans-serif';
    ctx.fillText(head, colX[0], ty);
    ty += 19;
    const used = drawWrapped(ctx, body, colX[0], ty, colW, 17, { font: '700 12px "Trebuchet MS", sans-serif', color: 'rgba(205, 228, 243, 0.92)', maxLines: 5 });
    ty += used + 17;
  }

  // Column 2: ice rules and calls.
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 15px "Trebuchet MS", sans-serif';
  ctx.fillText('ICE, CURL & CALLS', colX[1], colY);
  ctx.fillStyle = 'rgba(112, 225, 241, 0.65)';
  ctx.fillRect(colX[1], colY + 14, colW, 1.5);
  const rulesB = [
    ['HOG LINE', 'A delivered stone must completely cross the far hog line. If it stops short and touches nothing, it is removed.'],
    ['FREE GUARD ZONE', 'Until five stones have been delivered in the end, an opponent stone between the hog line and tee line, outside the house, cannot be removed from play. If it would be, every stone returns to its pre-shot spot and the message “stones restored” appears.'],
    ['CURL & WEIGHT', 'In-turn curls one way, out-turn the other. A stone curls more as it slows. Weight is named by where it stops: Guard, Draw (Tee), Hack, Control, Normal and Peel. The split-time readout is the hog-to-hog pace.'],
    ['SWEEPING', 'Hold mouse or SPACE while your stone slides; wiggle the mouse for extra intensity. Sweeping cuts friction so the stone travels farther and straightens its curl. You cannot sweep an opponent’s stone.'],
    ['CALLED SHOTS', 'Pick Draw, Guard, Hit & Roll, Peel, Freeze or Raise. The menu places the broom and suggests a weight zone. After the shot you get Made it / Half / Missed and the skip calls “Hurry hard!” or “Whoa!” from the projected finish.'],
  ];
  let ty2 = colY + 34;
  for (const [head, body] of rulesB) {
    ctx.fillStyle = '#f7fbff';
    ctx.font = '900 12.5px "Trebuchet MS", sans-serif';
    ctx.fillText(head, colX[1], ty2);
    ty2 += 19;
    const used = drawWrapped(ctx, body, colX[1], ty2, colW, 16.5, { font: '700 11.6px "Trebuchet MS", sans-serif', color: 'rgba(205, 228, 243, 0.92)', maxLines: 7 });
    ty2 += used + 13;
  }

  // Column 3: controls.
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 15px "Trebuchet MS", sans-serif';
  ctx.fillText('CONTROLS', colX[2], colY);
  ctx.fillStyle = 'rgba(112, 225, 241, 0.65)';
  ctx.fillRect(colX[2], colY + 14, colW, 1.5);
  const controls = [
    ['MOUSE MOVE', 'Aim line / broom target'],
    ['Q / A', 'In-turn (clockwise, curls right)'],
    ['E / D', 'Out-turn (counter-clockwise, curls left)'],
    ['WHEEL', 'Cycle in-turn / out-turn'],
    ['HOLD MOUSE / SPACE', 'Start slide · charge weight · release to throw'],
    ['ESC WHILE CHARGING', 'Cancel the started slide'],
    ['HOLD MOUSE / SPACE + WIGGLE', 'Sweep your sliding stone'],
    ['1 — 6', 'Pick suggested call (Draw, Guard, Hit+Roll, Peel, Freeze, Raise)'],
    ['Z', 'Toggle smooth house zoom'],
    ['G', 'Toggle gentle follow zoom during deliveries'],
    ['B', 'Toggle circle / triangle handle markers'],
    ['0 / M', 'Mute or unmute synthesized arena audio'],
    ['H', 'Open or close this rulebook'],
    ['P / ESC', 'Pause / resume match'],
    ['C', 'Concede (asks first)'],
    ['ENTER', 'Start match / advance scoring'],
    ['LAB PLACEMENT', 'T switches team · Shift+click ice places · X removes last'],
  ];
  let cy = colY + 35;
  for (const [key, desc] of controls) {
    ctx.fillStyle = 'rgba(21, 53, 82, 0.95)';
    const kw = Math.max(58, ctx.measureText(key).width + 0);
    ctx.font = '800 10px "Trebuchet MS", sans-serif';
    const actualW = Math.min(158, ctx.measureText(key).width + 18);
    roundRect(ctx, colX[2], cy - 8, actualW, 20, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(111, 183, 214, 0.46)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#e8f8ff';
    ctx.textAlign = 'center';
    ctx.fillText(key, colX[2] + actualW * 0.5, cy + 2.5);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(213, 232, 244, 0.92)';
    ctx.font = '700 11px "Trebuchet MS", sans-serif';
    ctx.fillText(desc, colX[2] + 128, cy + 2.5);
    cy += 27;
  }

  // Settings & legend footer.
  const fy = y + h - 86;
  ctx.fillStyle = 'rgba(8, 25, 44, 0.82)';
  roundRect(ctx, x + 28, fy, w - 56, 60, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(129, 174, 206, 0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();
  togglePill(ctx, ui, pointer, x + 44, fy + 15, 176, 'COLOUR-BLIND SHAPES', state.settings.colorblind, 'toggle-colorblind');
  togglePill(ctx, ui, pointer, x + 232, fy + 15, 148, 'FOLLOW ZOOM', state.settings.followZoom, 'toggle-follow');
  togglePill(ctx, ui, pointer, x + 392, fy + 15, 132, state.settings.muted ? 'SOUND OFF' : 'SOUND ON', !state.settings.muted, 'toggle-mute');
  // Legend glyphs.
  drawTeamGlyph(ctx, 'red', x + 562, fy + 30, 20);
  ctx.fillStyle = '#e9f6fd';
  ctx.font = '800 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('RED = circle', x + 579, fy + 31);
  drawTeamGlyph(ctx, 'yellow', x + 696, fy + 30, 20);
  ctx.fillText('YELLOW = triangle', x + 713, fy + 31);
  ctx.fillStyle = 'rgba(173, 201, 222, 0.8)';
  ctx.font = '700 10.5px "Trebuchet MS", sans-serif';
  ctx.fillText('Handles and scoreboard always pair colour with shape. Timing clocks never cause a forfeit.', x + 854, fy + 31);
  ctx.restore();
}

// ------------------------------------------------------------------ PAUSE / CONCEDE

export function drawPauseOverlay(ctx, state, ui, pointer) {
  ctx.save();
  ctx.fillStyle = 'rgba(2, 9, 17, 0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const w = 460, h = 462, x = (VIEW.width - w) * 0.5, y = (VIEW.height - h) * 0.5;
  glassPanel(ctx, x, y, w, h, { radius: 22 });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 12px "Trebuchet MS", sans-serif';
  ctx.fillText('FROSTFALL ARENA  ·  TIME OUT', x + w * 0.5, y + 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 42px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText('PAUSED', x + w * 0.5, y + 78);
  if (state.match) {
    const m = state.match;
    ctx.fillStyle = 'rgba(201, 226, 242, 0.92)';
    ctx.font = '800 14px "Trebuchet MS", sans-serif';
    ctx.fillText(`END ${Math.min(m.end, m.regulationEnds)} / ${m.regulationEnds}   ·   RED ${m.scores.red} — ${m.scores.yellow} YELLOW`, x + w * 0.5, y + 116);
  }
  const bw = 336, bx = x + (w - bw) * 0.5;
  uiButton(ctx, ui, pointer, { x: bx, y: y + 146, w: bw, h: 54, label: 'RESUME MATCH', sub: 'P / ESC', action: 'pause-resume', selected: true, fontSize: 17 });
  uiButton(ctx, ui, pointer, { x: bx, y: y + 210, w: bw, h: 48, label: 'HOW TO PLAY', sub: 'Rules, controls & settings', action: 'help', fontSize: 14 });
  uiButton(ctx, ui, pointer, { x: bx, y: y + 268, w: bw, h: 48, label: 'RESTART MATCH', sub: 'Same teams, fresh ice', action: 'restart-match', fontSize: 14 });
  uiButton(ctx, ui, pointer, { x: bx, y: y + 326, w: bw, h: 44, label: 'QUIT TO TITLE', action: 'quit-title', fontSize: 13, baseColor: 'rgba(67, 25, 29, 0.92)', borderColor: 'rgba(255, 126, 117, 0.5)' });
  ctx.fillStyle = 'rgba(180, 210, 231, 0.8)';
  ctx.font = '700 11px "Trebuchet MS", sans-serif';
  ctx.fillText('The match is frozen exactly where you left it.', x + w * 0.5, y + h - 30);
  ctx.restore();
}

export function drawConcedeModal(ctx, state, ui, pointer) {
  ctx.save();
  ctx.fillStyle = 'rgba(2, 9, 17, 0.76)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const w = 548, h = 288, x = (VIEW.width - w) * 0.5, y = (VIEW.height - h) * 0.5;
  glassPanel(ctx, x, y, w, h, { radius: 20, border: 'rgba(255, 131, 119, 0.69)' });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const teamId = (state.match && state.match.hotseat) ? state.delivery.team : 'red';
  const other = otherTeam(teamId);
  ctx.fillStyle = '#ffb0a7';
  ctx.font = '900 12px "Trebuchet MS", sans-serif';
  ctx.fillText('CONCEDE CONFIRMATION', x + w * 0.5, y + 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText('HAND OVER THE MATCH?', x + w * 0.5, y + 82);
  drawWrapped(ctx, `This concedes for ${TEAMS[teamId].name}. ${TEAMS[other].name} will be declared the winner and the match will go to the final scorecard.`, x + 54, y + 118, w - 108, 21, { font: '700 14px "Trebuchet MS", sans-serif', color: 'rgba(213, 232, 244, 0.94)', maxLines: 3, align: 'center' });
  uiButton(ctx, ui, pointer, { x: x + 42, y: y + h - 86, w: 218, h: 52, label: 'KEEP PLAYING', sub: 'Return to the ice', action: 'concede-no', selected: true, fontSize: 15 });
  uiButton(ctx, ui, pointer, { x: x + 288, y: y + h - 86, w: 218, h: 52, label: 'CONCEDE', sub: `${TEAMS[teamId].name} hands the win over`, action: 'concede-yes', fontSize: 15, baseColor: 'rgba(102, 28, 29, 0.95)', borderColor: 'rgba(255, 139, 128, 0.7)' });
  ctx.restore();
}

// ------------------------------------------------------------------ RESULT

function statBar(ctx, x, y, w, label, value, color) {
  ctx.fillStyle = 'rgba(190, 216, 235, 0.9)';
  ctx.font = '800 10.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 17px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText(`${Math.round(clamp(value, 0, 1) * 100)}%`, x + w, y - 1);
  ctx.fillStyle = 'rgba(3, 13, 25, 0.9)';
  roundRect(ctx, x, y + 13, w, 11, 5.5);
  ctx.fill();
  if (value > 0.005) {
    ctx.fillStyle = color;
    roundRect(ctx, x, y + 13, Math.max(8, w * clamp(value, 0, 1)), 11, 5.5);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(126, 171, 203, 0.34)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y + 13, w, 11, 5.5);
  ctx.stroke();
}

export function drawResultOverlay(ctx, state, ui, pointer, time) {
  const match = state.match;
  if (!match) return;
  ctx.save();
  ctx.fillStyle = 'rgba(2, 8, 16, 0.84)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const x = 66, y = 36, w = 1148, h = 728;
  glassPanel(ctx, x, y, w, h, { radius: 24, border: 'rgba(243, 195, 79, 0.78)' });

  const winner = match.winner || 'red';
  const winTeam = TEAMS[winner];
  const loser = otherTeam(winner);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 12px "Trebuchet MS", sans-serif';
  ctx.fillText('FROSTFALL CHAMPIONSHIP  ·  FINAL SCORECARD', x + w * 0.5, y + 32);

  // Rosette / winner crest.
  ctx.save();
  ctx.translate(x + 92, y + 95);
  ctx.fillStyle = winTeam.dark;
  ctx.beginPath(); ctx.moveTo(-23, 14); ctx.lineTo(-34, 56); ctx.lineTo(-15, 44); ctx.lineTo(-4, 62); ctx.lineTo(4, 18); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(23, 14); ctx.lineTo(34, 56); ctx.lineTo(15, 44); ctx.lineTo(4, 62); ctx.lineTo(-4, 18); ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.gold;
  ctx.strokeStyle = '#fff0b8';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = winTeam.color;
  ctx.beginPath(); ctx.arc(0, 0, 27, 0, Math.PI * 2); ctx.fill();
  drawTeamGlyph(ctx, winner, 0, 0, 34, { outline: '#fff', lineWidth: 2.5 });
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = winTeam.light;
  ctx.font = '900 51px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText(`${winnerLabel(match)} WINS`, x + 158, y + 82);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px "Trebuchet MS", "Arial Black", sans-serif';
  const winScore = match.scores[winner];
  const loseScore = match.scores[loser];
  ctx.fillText(`${winScore} — ${loseScore}`, x + 710, y + 82);
  ctx.fillStyle = 'rgba(202, 226, 242, 0.9)';
  ctx.font = '700 13px "Trebuchet MS", sans-serif';
  const subtitle = match.winnerReason === 'conceded'
    ? `${TEAMS[match.concededBy].name} conceded on end ${Math.min(match.end, match.regulationEnds)}`
    : `${match.end > match.regulationEnds ? `Won in extra end ${match.end - match.regulationEnds}` : `${match.endScores.length} ends played`}  ·  ${DIFFICULTY[match.difficulty].label} difficulty  ·  ${match.hotseat ? 'Hotseat 2P' : 'vs AI skip'}`;
  ctx.fillText(subtitle, x + 160, y + 124);

  // Left: end-by-end grid.
  const gx = x + 38, gy = y + 158, gw = 620, gh = 260;
  ctx.fillStyle = 'rgba(7, 22, 40, 0.88)';
  roundRect(ctx, gx, gy, gw, gh, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(128, 174, 206, 0.34)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('END-BY-END', gx + 18, gy + 24);
  ctx.fillStyle = 'rgba(170, 201, 223, 0.85)';
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.fillText(`${match.regulationEnds} regulation ends${match.end > match.regulationEnds ? ' + extra' : ''}`, gx + 118, gy + 24.5);

  const rowCount = match.endScores.length;
  const cols = Math.max(1, Math.min(12, rowCount));
  const nameW = 94, totalW = 72;
  const gridW = gw - 34 - nameW - totalW;
  const colW = gridW / cols;
  const tx = gx + 17, ty = gy + 46;
  const headH = 28, rowH = 66;
  // header
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(174, 203, 224, 0.9)';
  ctx.font = '800 11px "Trebuchet MS", sans-serif';
  for (let c = 0; c < cols; c++) {
    const idx = c;
    const label = idx < match.regulationEnds ? String(idx + 1) : `E${idx - match.regulationEnds + 1}`;
    ctx.fillText(label, tx + nameW + c * colW + colW * 0.5, ty + 15);
  }
  ctx.fillText('TOTAL', tx + gw - 34 - totalW * 0.5, ty + 15);
  ctx.fillStyle = 'rgba(141, 184, 214, 0.25)';
  ctx.fillRect(tx, ty + headH, gw - 34, 1.2);
  for (let r = 0; r < 2; r++) {
    const teamId = r === 0 ? 'red' : 'yellow';
    const team = TEAMS[teamId];
    const ry = ty + headH + 8 + r * (rowH + 8);
    const isWinner = winner === teamId;
    ctx.fillStyle = isWinner ? (teamId === 'red' ? 'rgba(160, 45, 39, 0.25)' : 'rgba(155, 118, 20, 0.24)') : 'rgba(12, 34, 57, 0.8)';
    roundRect(ctx, tx, ry, gw - 34, rowH, 10);
    ctx.fill();
    ctx.strokeStyle = isWinner ? team.color : 'rgba(124, 168, 199, 0.24)';
    ctx.lineWidth = isWinner ? 1.8 : 1;
    ctx.stroke();
    drawTeamGlyph(ctx, teamId, tx + 22, ry + rowH * 0.5, 23);
    ctx.textAlign = 'left';
    ctx.fillStyle = team.light;
    ctx.font = '900 16px "Trebuchet MS", "Arial Black", sans-serif';
    ctx.fillText(team.name, tx + 42, ry + rowH * 0.5 - 7);
    ctx.fillStyle = 'rgba(196, 221, 238, 0.78)';
    ctx.font = '700 10px "Trebuchet MS", sans-serif';
    ctx.fillText('HAMMER' + (r === 0 ? ' · ' + (teamId === 'red' ? 'RED' : '') : ''), tx + 42, ry + rowH * 0.5 + 13);
    if (isWinner) {
      drawHammerIcon(ctx, tx + 76, ry + rowH * 0.5 + 12, 10);
    }
    ctx.textAlign = 'center';
    for (let c = 0; c < cols; c++) {
      const row = match.endScores[c];
      const cx = tx + nameW + c * colW + colW * 0.5;
      if (!row) {
        ctx.fillStyle = 'rgba(159, 190, 213, 0.4)';
        ctx.font = '800 13px "Trebuchet MS", sans-serif';
        ctx.fillText('—', cx, ry + rowH * 0.5);
      } else {
        const val = row[teamId] || 0;
        ctx.fillStyle = val > 0 ? (teamId === 'red' ? '#ffaca2' : '#ffe585') : 'rgba(160, 190, 212, 0.45)';
        ctx.font = val > 0 ? '900 25px "Trebuchet MS", "Arial Black", sans-serif' : '700 15px "Trebuchet MS", sans-serif';
        ctx.fillText(String(val), cx, ry + rowH * 0.5);
      }
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 31px "Trebuchet MS", "Arial Black", sans-serif';
    ctx.fillText(String(match.scores[teamId]), tx + gw - 34 - totalW * 0.5, ry + rowH * 0.5);
  }
  // tables columns separators
  ctx.strokeStyle = 'rgba(143, 183, 211, 0.14)';
  ctx.lineWidth = 1;
  for (let c = 0; c <= cols; c++) {
    const lx = tx + nameW + c * colW;
    ctx.beginPath(); ctx.moveTo(lx, ty + headH); ctx.lineTo(lx, ty + headH + 8 + rowH * 2 + 10); ctx.stroke();
  }

  // Anti-hammer notes / lower legend
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(192, 218, 236, 0.88)';
  ctx.font = '700 11.5px "Trebuchet MS", sans-serif';
  const lastRow = match.endScores[match.endScores.length - 1];
  const lastText = lastRow
    ? lastRow.blank ? `End ${lastRow.end}: blank — hammer stayed with ${TEAMS[match.scoring ? match.scoring.nextHammer : match.hammer].name}.`
      : `End ${lastRow.end}: ${TEAMS[lastRow.team].name} scored ${lastRow.points}; ${TEAMS[otherTeam(lastRow.team)].name} takes the next hammer.`
    : 'The match ended before an end was completed.';
  ctx.fillText(lastText, gx + 18, gy + gh - 22);

  // Right: statistics.
  const sx = x + 688, sy = y + 158, sw = 420, sh = 260;
  ctx.fillStyle = 'rgba(7, 22, 40, 0.88)';
  roundRect(ctx, sx, sy, sw, sh, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(128, 174, 206, 0.34)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SHOT PERCENTAGES', sx + 18, sy + 24);
  for (let i = 0; i < 2; i++) {
    const teamId = i === 0 ? 'red' : 'yellow';
    const team = TEAMS[teamId];
    const stats = statsSummary(match.stats[teamId]);
    const cx = sx + 18 + i * 198;
    ctx.fillStyle = teamId === 'red' ? 'rgba(228,61,54,0.14)' : 'rgba(245,202,53,0.13)';
    roundRect(ctx, cx, sy + 44, 186, 198, 11);
    ctx.fill();
    ctx.strokeStyle = team.color;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    drawTeamGlyph(ctx, teamId, cx + 22, sy + 67, 19);
    ctx.textAlign = 'left';
    ctx.fillStyle = team.light;
    ctx.font = '900 15px "Trebuchet MS", "Arial Black", sans-serif';
    ctx.fillText(team.name, cx + 40, sy + 67);
    statBar(ctx, cx + 14, sy + 98, 158, 'DRAW WEIGHT', stats.drawPct, teamId === 'red' ? '#ff8279' : '#ffdc62');
    statBar(ctx, cx + 14, sy + 140, 158, 'TAKEOUT SUCCESS', stats.takeoutPct, teamId === 'red' ? '#ff8279' : '#ffdc62');
    ctx.fillStyle = 'rgba(202, 226, 242, 0.9)';
    ctx.font = '700 10.5px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Made it ${stats.made}  ·  Half ${stats.half}  ·  Missed ${stats.missed}`, cx + 14, sy + 183);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 13px "Trebuchet MS", sans-serif';
    ctx.fillText(`${stats.attempts} shots`, cx + 14, sy + 207);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.goldBright;
    ctx.fillText(`${Math.round(stats.shotPct * 100)}% overall`, cx + 172, sy + 207);
  }

  // Summary strip below.
  const by = y + 442, bh = 128;
  ctx.fillStyle = 'rgba(9, 27, 47, 0.86)';
  roundRect(ctx, x + 38, by, w - 76, bh, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(128, 174, 206, 0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 12px "Trebuchet MS", sans-serif';
  ctx.fillText('HOW THE MATCH TURNED', x + 58, by + 25);
  const notes = [];
  if (match.winnerReason === 'conceded') notes.push(`${TEAMS[match.concededBy].name} conceded with ${match.scores[loser]} on the board.`);
  else notes.push(`${winnerLabel(match)} finished ${match.endScores.length} ${match.endScores.length === 1 ? 'end' : 'ends'} with ${match.scores[winner]} points.`);
  const blankEnds = match.endScores.filter((r) => r.blank).length;
  notes.push(`${blankEnds === 0 ? 'No blank ends' : `${blankEnds} blank ${blankEnds === 1 ? 'end' : 'ends'}`} · ${match.totalShots} graded shots across both teams.`);
  const bestNote = (() => {
    const r = statsSummary(match.stats.red);
    const ye = statsSummary(match.stats.yellow);
    if (r.shotPct === ye.shotPct) return 'Shot execution was level; the house and hammer decided it.';
    return r.shotPct > ye.shotPct ? 'RED owned the execution edge; YELLOW’s best spells kept the pressure on.' : 'YELLOW owned the execution edge; RED’s big ends kept it close.';
  })();
  notes.push(bestNote);
  ctx.fillStyle = 'rgba(213, 233, 245, 0.94)';
  ctx.font = '700 13.5px "Trebuchet MS", sans-serif';
  for (let i = 0; i < notes.length; i++) ctx.fillText(notes[i], x + 58, by + 54 + i * 24);

  // Buttons.
  const buttonY = y + h - 96;
  uiButton(ctx, ui, pointer, { x: x + 38, y: buttonY, w: 260, h: 60, label: 'PLAY AGAIN', sub: 'Same mode, difficulty and ends', action: 'result-again', selected: true, fontSize: 20 });
  uiButton(ctx, ui, pointer, { x: x + 314, y: buttonY, w: 220, h: 60, label: 'SHOT LAB', sub: 'Practice the tricky finishes', action: 'result-lab', fontSize: 17 });
  uiButton(ctx, ui, pointer, { x: x + 550, y: buttonY, w: 200, h: 60, label: 'TITLE SCREEN', sub: 'Change teams or setup', action: 'result-title', fontSize: 16 });
  // Decorative final score.
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(192, 217, 235, 0.75)';
  ctx.font = '800 12px "Trebuchet MS", sans-serif';
  ctx.fillText(`${DIFFICULTY[match.difficulty].label}  ·  ${match.hotseat ? 'HOTSEAT 2P' : 'VS AI SKIP'}`, x + w - 50, buttonY + 30);
  ctx.fillStyle = 'rgba(150, 190, 218, 0.66)';
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.fillText(`THINKING TIME  RED ${formatClock(match.clocks.red)}  ·  YELLOW ${formatClock(match.clocks.yellow)}`, x + w - 50, buttonY + 49);
  ctx.restore();
}

// ------------------------------------------------------------------ SHOT LAB

export function drawLabTopBar(ctx, state, ui, pointer, time) {
  drawTopHudBackdrop(ctx, 96);
  const lab = state.lab;
  const ch = CHALLENGES[lab.challengeIndex];
  ctx.save();
  // Brand.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 25px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText('SHOT LAB', 18, 38);
  ctx.fillStyle = 'rgba(167, 201, 224, 0.9)';
  ctx.font = '800 9.5px "Trebuchet MS", sans-serif';
  ctx.fillText('FROSTFALL PRACTICE ICE  ·  8 PUZZLES', 20, 61);
  ctx.fillStyle = 'rgba(151, 191, 217, 0.3)';
  ctx.fillRect(184, 12, 1.2, 72);

  // Challenge title.
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 11px "Trebuchet MS", sans-serif';
  ctx.fillText(`CHALLENGE ${String(ch.number).padStart(2, '0')} / ${String(CHALLENGES.length).padStart(2, '0')}  ·  PAR ${ch.par}`, 204, 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 23px "Trebuchet MS", "Arial Black", sans-serif';
  const title = ch.title.length > 42 ? `${ch.title.slice(0, 40)}…` : ch.title;
  ctx.fillText(title, 204, 48);
  ctx.fillStyle = 'rgba(178, 208, 229, 0.9)';
  ctx.font = '700 11px "Trebuchet MS", sans-serif';
  ctx.fillText(ch.subtitle.toUpperCase() + '  ·  ' + challengeOperationHint(ch, lab.throwsUsed).toUpperCase(), 205, 73);

  // Star total.
  const total = totalStars(state.labProgress);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 22px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText(`★ ${total}`, 972, 39);
  ctx.fillStyle = 'rgba(176, 206, 227, 0.86)';
  ctx.font = '800 9.5px "Trebuchet MS", sans-serif';
  ctx.fillText(`OF ${CHALLENGES.length * 3} STARS`, 972, 59);
  topButton(ctx, 990, 13, 42, 68, '‹', 'PREV', 'lab-prev', ui, pointer);
  topButton(ctx, 1037, 13, 42, 68, '›', 'NEXT', 'lab-next', ui, pointer);
  topButton(ctx, 1089, 13, 54, 68, '↺', 'RESET', 'lab-reset', ui, pointer);
  topButton(ctx, 1148, 13, 65, 68, '⌂', 'TITLE', 'lab-title', ui, pointer);
  topButton(ctx, 1218, 13, 49, 68, 'H', 'HELP', 'help', ui, pointer);
  ctx.restore();
}

function drawStar(ctx, x, y, r, filled, pulse = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r * (1 + pulse * 0.05) : r * 0.45;
    const a = -Math.PI * 0.5 + i * Math.PI / 5;
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  if (filled) {
    const g = ctx.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, '#fff2b0'); g.addColorStop(0.5, '#f3c34f'); g.addColorStop(1, '#bd8517');
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(243,195,79,0.65)'; ctx.shadowBlur = 12;
  } else {
    ctx.fillStyle = 'rgba(19, 42, 68, 0.9)';
    ctx.shadowColor = 'transparent';
  }
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = filled ? '#fff0b0' : 'rgba(137, 174, 203, 0.6)';
  ctx.lineWidth = filled ? 2 : 1.5;
  ctx.stroke();
  ctx.restore();
}

export function drawLabPanel(ctx, state, ui, pointer, time) {
  const lab = state.lab;
  const ch = CHALLENGES[lab.challengeIndex];
  const x = 966, y = 104, w = 302, h = 600;
  glassPanel(ctx, x, y, w, h, { radius: 17, border: 'rgba(243,195,79,0.68)' });
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  // Header.
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 10.5px "Trebuchet MS", sans-serif';
  ctx.fillText(`CHALLENGE ${String(ch.number).padStart(2, '0')}  ·  ${ch.subtitle.toUpperCase()}`, x + 18, y + 25);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 20px "Trebuchet MS", "Arial Black", sans-serif';
  const titleLines = wrapLines(ctx, ch.title, w - 36).slice(0, 2);
  for (let i = 0; i < titleLines.length; i++) ctx.fillText(titleLines[i], x + 18, y + 50 + i * 24);
  let yy = y + 50 + titleLines.length * 24 + 4;

  // Stars / best rating.
  const shownStars = lab.complete ? lab.stars : Math.max(lab.bestStars || 0, lab.displayStars || 0);
  const starY = yy + 22;
  for (let i = 0; i < 3; i++) drawStar(ctx, x + 42 + i * 43, starY, 17, i < shownStars, lab.complete ? 1 : 0);
  ctx.fillStyle = lab.complete ? '#7fe5bd' : 'rgba(190, 215, 233, 0.9)';
  ctx.font = '900 10px "Trebuchet MS", sans-serif';
  ctx.fillText(lab.complete ? `COMPLETE · ${lab.stars} / 3 STARS` : `BEST RATING · ${shownStars} / 3 STARS`, x + 174, starY - 9);
  ctx.fillStyle = 'rgba(171, 202, 223, 0.86)';
  ctx.font = '700 9.5px "Trebuchet MS", sans-serif';
  ctx.fillText(`3★ ${ch.par} throw${ch.par === 1 ? '' : 's'}  ·  2★ ${ch.par + 1}  ·  1★ ${ch.par + 2}`, x + 174, starY + 9);
  yy = starY + 30;
  ctx.fillStyle = 'rgba(134, 180, 211, 0.24)';
  ctx.fillRect(x + 18, yy, w - 36, 1.2);

  // Goal.
  yy += 18;
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 10.5px "Trebuchet MS", sans-serif';
  ctx.fillText('YOUR GOAL', x + 18, yy);
  yy += 18;
  yy += drawWrapped(ctx, ch.goalText, x + 18, yy, w - 36, 17, { font: '700 12.5px "Trebuchet MS", sans-serif', color: 'rgba(224, 240, 250, 0.96)', maxLines: 4 });
  yy += 12;
  // Par chips.
  const chips = [
    { label: `PAR ${ch.par}`, color: '#f3c34f' },
    { label: `THROW ${Math.min(lab.throwsUsed + 1, ch.maxThrows)} / ${ch.maxThrows}`, color: '#70e1f1' },
    { label: `ATTEMPTS ${lab.attempts}`, color: '#9bd8b9' },
  ];
  let cx = x + 18;
  ctx.font = '900 9.5px "Trebuchet MS", sans-serif';
  for (const chip of chips) {
    const cw = ctx.measureText(chip.label).width + 16;
    ctx.fillStyle = 'rgba(13, 39, 63, 0.92)';
    roundRect(ctx, cx, yy, cw, 24, 7);
    ctx.fill();
    ctx.strokeStyle = chip.color;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = chip.color;
    ctx.textAlign = 'center';
    ctx.fillText(chip.label, cx + cw * 0.5, yy + 12.5);
    cx += cw + 6;
  }
  ctx.textAlign = 'left';
  yy += 38;

  // Live evaluation / status.
  const ev = evaluateChallenge(ch, lab.stones, Math.max(1, lab.throwsUsed), lab.deliveredId);
  ctx.fillStyle = lab.complete ? 'rgba(24, 84, 69, 0.82)' : 'rgba(11, 36, 61, 0.88)';
  roundRect(ctx, x + 14, yy, w - 28, 74, 10);
  ctx.fill();
  ctx.strokeStyle = lab.complete ? 'rgba(102, 230, 179, 0.74)' : 'rgba(111, 174, 208, 0.34)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = lab.complete ? '#9ff0cc' : '#8bdcec';
  ctx.font = '900 9.5px "Trebuchet MS", sans-serif';
  ctx.fillText(lab.complete ? 'CHALLENGE COMPLETE' : 'LANE STATUS', x + 26, yy + 17);
  drawWrapped(ctx, lab.message || ev.message, x + 26, yy + 27, w - 52, 15, { font: '700 11px "Trebuchet MS", sans-serif', color: 'rgba(220, 237, 249, 0.95)', maxLines: 2 });
  ctx.fillStyle = 'rgba(171, 204, 226, 0.86)';
  ctx.font = '700 9px "Trebuchet MS", sans-serif';
  ctx.fillText(ev.progress, x + 26, yy + 63);
  yy += 88;

  // Tip.
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 10px "Trebuchet MS", sans-serif';
  ctx.fillText('SKIP’S NOTE', x + 18, yy);
  yy += 16;
  yy += drawWrapped(ctx, challengeOperationHint(ch, lab.throwsUsed) + '. ' + ch.tip, x + 18, yy, w - 36, 15.5, { font: '700 11px "Trebuchet MS", sans-serif', color: 'rgba(205, 227, 242, 0.92)', maxLines: 3 });
  yy += 12;

  // Rest marker history.
  ctx.fillStyle = 'rgba(134, 180, 211, 0.24)';
  ctx.fillRect(x + 18, yy, w - 36, 1.2);
  yy += 14;
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 10px "Trebuchet MS", sans-serif';
  ctx.fillText(`REST MARKERS  ·  ${lab.markers.length} ON ICE`, x + 18, yy);
  yy += 16;
  const recent = lab.markers.slice(-4).reverse();
  if (recent.length === 0) {
    ctx.fillStyle = 'rgba(174, 203, 223, 0.72)';
    ctx.font = '700 10.5px "Trebuchet MS", sans-serif';
    ctx.fillText('No practice rests yet — each throw leaves a P# ring.', x + 18, yy + 6);
    yy += 28;
  } else {
    ctx.font = '800 10.5px "Trebuchet MS", monospace';
    for (let i = 0; i < recent.length; i++) {
      const m = recent[i];
      ctx.fillStyle = i === 0 ? '#eaf8ff' : 'rgba(180, 209, 229, 0.82)';
      ctx.fillText(`${m.label}  ·  x ${Math.round(m.x)}  ·  y ${Math.round(m.y)}`, x + 22, yy + 8);
      yy += 18;
    }
  }

  // Buttons pinned to bottom of the panel.
  const buttonY = y + h - 58;
  uiButton(ctx, ui, pointer, { x: x + 14, y: buttonY, w: 128, h: 42, label: 'RESET LANE', sub: 'Keep marker history', action: 'lab-reset', fontSize: 11.5 });
  uiButton(ctx, ui, pointer, { x: x + 152, y: buttonY, w: 136, h: 42, label: 'NEXT PUZZLE', sub: 'Or press N', action: 'lab-next', selected: lab.complete, fontSize: 11.5 });
  ctx.restore();
}

// ------------------------------------------------------------------ MISC

export function drawSmallCaption(ctx, text, x, y, options = {}) {
  ctx.save();
  ctx.font = options.font || '800 10px "Trebuchet MS", sans-serif';
  ctx.fillStyle = options.color || 'rgba(185, 212, 232, 0.86)';
  ctx.textAlign = options.align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}
