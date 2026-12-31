// Bottom control dock: six tactical calls, real weight-zone meter with split
// time, sweep-power meter, quick camera/help/concede controls and skip hints.
// The same dock is used in matches, hotseat, Shot Lab and delivery shot modes.
import { VIEW, LAYOUT, TEAMS, WEIGHT, PALETTE, clamp, formatClock, zoneAt } from './config.js';
import { deliveryWeightInfo } from './delivery.js';
import { splitTimeForMeter, formatSplitTime } from './physics.js';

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

function hovered(pointer, x, y, w, h) {
  return pointer && pointer.x >= x && pointer.x <= x + w && pointer.y >= y && pointer.y <= y + h;
}

function shortZone(zoneId) {
  const z = zoneAt(zoneId === 0 ? 0.7 : 0.2);
  return z.label;
}

function drawCallsBlock(ctx, state, ui, pointer) {
  const delivery = state.delivery;
  const menu = delivery.callMenu;
  const calls = menu ? menu.calls : [];
  const x0 = 8, y0 = 718, w = 458, h = 78;
  ctx.save();
  // Header.
  ctx.fillStyle = 'rgba(180, 210, 232, 0.9)';
  ctx.font = '800 9.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('TACTICAL CALLS  ·  KEYS 1–6', 13, 727.5);
  if (delivery.call) {
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.goldBright;
    ctx.font = '900 10.5px "Trebuchet MS", sans-serif';
    const label = `#${delivery.call.key} ${delivery.call.label.toUpperCase()}`;
    ctx.fillText(label.length > 39 ? `${label.slice(0, 37)}…` : label, x0 + w - 7, 727.5);
  }
  // Six cards.
  for (let i = 0; i < calls.length; i++) {
    const c = calls[i];
    const bx = x0 + 4 + i * 75.4;
    const by = 737.5;
    const bw = 71.5, bh = 54.5;
    const selected = delivery.call && c.id === delivery.call.id;
    const hover = hovered(pointer, bx, by, bw, bh);
    const humanCanChoose = state.screen !== 'title' && !delivery.isAI && !state.shotMode && (state.phase === 'aiming' || state.phase === 'charging');
    ctx.save();
    if (selected) {
      const g = ctx.createLinearGradient(bx, by, bx, by + bh);
      g.addColorStop(0, 'rgba(38, 104, 132, 0.98)');
      g.addColorStop(1, 'rgba(18, 62, 88, 0.98)');
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = hover && humanCanChoose ? 'rgba(31, 72, 105, 0.96)' : 'rgba(15, 35, 58, 0.92)';
    }
    roundRect(ctx, bx, by, bw, bh, 9);
    ctx.fill();
    ctx.strokeStyle = selected ? PALETTE.goldBright : (c.suggested ? 'rgba(243, 195, 79, 0.72)' : 'rgba(119, 164, 197, 0.38)');
    ctx.lineWidth = selected ? 2.2 : c.suggested ? 1.5 : 1.1;
    ctx.stroke();
    if (selected) {
      ctx.strokeStyle = 'rgba(111, 223, 241, 0.55)';
      ctx.lineWidth = 1.2;
      roundRect(ctx, bx + 2.2, by + 2.2, bw - 4.4, bh - 4.4, 7);
      ctx.stroke();
    }
    // Key chip.
    ctx.fillStyle = selected ? PALETTE.gold : 'rgba(102, 156, 191, 0.32)';
    ctx.beginPath();
    ctx.arc(bx + 11.5, by + 11, 7.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = selected ? '#18202a' : '#f0f8ff';
    ctx.font = '900 10px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(c.key), bx + 11.5, by + 11.4);
    // Suggested star.
    if (c.suggested) {
      ctx.fillStyle = PALETTE.goldBright;
      ctx.font = '900 11px "Trebuchet MS", sans-serif';
      ctx.fillText('★', bx + bw - 10, by + 11);
    }
    // Short label.
    ctx.fillStyle = selected ? '#ffffff' : 'rgba(232, 245, 254, 0.95)';
    ctx.font = '900 10.5px "Trebuchet MS", "Arial Black", sans-serif';
    ctx.fillText(c.short, bx + bw * 0.5, by + 31.5);
    // Weight zone.
    const z = zoneAt(c.weightMeter);
    ctx.fillStyle = selected ? PALETTE.goldBright : z.color === '#e2772e' ? '#ffb264' : z.color;
    ctx.font = '800 8.5px "Trebuchet MS", sans-serif';
    ctx.fillText(`${z.label} WEIGHT`, bx + bw * 0.5, by + 45);
    ctx.restore();
    if (ui) ui.add(bx, by, bw, bh, 'call', { id: c.id, selectable: humanCanChoose });
  }
  ctx.restore();
}

function drawWeightMeter(ctx, state) {
  const delivery = state.delivery;
  const x0 = 476, w = 568;
  const bx = 486, bw = 548, by = 745.5, bh = 23;
  const info = deliveryWeightInfo(delivery);
  const meter = clamp(info.meter, 0, WEIGHT.max);
  const z = info.zone;
  ctx.save();

  // Header.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f4f9fd';
  ctx.font = '900 11.5px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText('WEIGHT METER', x0, 726.5);
  ctx.fillStyle = 'rgba(169, 202, 226, 0.88)';
  ctx.font = '700 9px "Trebuchet MS", sans-serif';
  ctx.fillText('HOLD SPACE / MOUSE  ·  RELEASE TO THROW', x0 + 102, 726.8);

  // Split time readout, top right of the weight block.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 17px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText(formatSplitTime(meter), x0 + w - 4, 725.5);
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '800 8.3px "Trebuchet MS", sans-serif';
  ctx.fillText('HOG-TO-HOG', x0 + w - 4, 737.5);

  // Bar background.
  ctx.fillStyle = 'rgba(5, 16, 29, 0.95)';
  roundRect(ctx, bx - 2, by - 2, bw + 4, bh + 4, 8);
  ctx.fill();
  const maxMeter = WEIGHT.max;
  // Zone bands.
  for (const zone of WEIGHT.zones) {
    const sx = bx + (zone.start / maxMeter) * bw;
    const ex = bx + (zone.end / maxMeter) * bw;
    const active = meter >= zone.start && (meter < zone.end || (zone.id === 'peel' && meter <= zone.end));
    const grad = ctx.createLinearGradient(0, by, 0, by + bh);
    if (zone.id === 'guard') { grad.addColorStop(0, active ? '#37a8c8' : '#226b82'); grad.addColorStop(1, active ? '#1d708b' : '#16485c'); }
    if (zone.id === 'draw') { grad.addColorStop(0, active ? '#3fc98a' : '#287d5c'); grad.addColorStop(1, active ? '#1f9160' : '#195941'); }
    if (zone.id === 'hack') { grad.addColorStop(0, active ? '#e9b73c' : '#927327'); grad.addColorStop(1, active ? '#b2881f' : '#675018'); }
    if (zone.id === 'control') { grad.addColorStop(0, active ? '#f19146' : '#965a2d'); grad.addColorStop(1, active ? '#c66b28' : '#6c3f1d'); }
    if (zone.id === 'normal') { grad.addColorStop(0, active ? '#eb6658' : '#99463f'); grad.addColorStop(1, active ? '#c3443a' : '#6e2e28'); }
    if (zone.id === 'peel') { grad.addColorStop(0, active ? '#b36ad6' : '#704585'); grad.addColorStop(1, active ? '#8744aa' : '#4d2d5d'); }
    ctx.fillStyle = grad;
    ctx.fillRect(sx, by, ex - sx, bh);
    ctx.strokeStyle = active ? 'rgba(255,255,255,0.72)' : 'rgba(4, 14, 25, 0.62)';
    ctx.lineWidth = active ? 1.5 : 1.1;
    ctx.strokeRect(sx + 0.5, by + 0.5, ex - sx - 1, bh - 1);
    // Zone label.
    ctx.fillStyle = active ? '#ffffff' : 'rgba(238, 247, 253, 0.82)';
    ctx.font = '900 9.2px "Trebuchet MS", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(zone.label, (sx + ex) * 0.5, by + bh * 0.5 + 0.5);
  }
  // Light band left of Guard.
  ctx.fillStyle = 'rgba(51, 75, 96, 0.9)';
  ctx.fillRect(bx, by, (WEIGHT.zones[0].start / maxMeter) * bw, bh);
  ctx.strokeStyle = 'rgba(5, 16, 29, 0.72)';
  ctx.lineWidth = 1.1;
  ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);

  // Tee-weight marker: the key draw anchor.
  const teeX = bx + (WEIGHT.teeMeter / maxMeter) * bw;
  ctx.strokeStyle = 'rgba(255, 240, 168, 0.95)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(teeX, by - 2);
  ctx.lineTo(teeX, by + bh + 2);
  ctx.stroke();
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '900 9px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TEE', teeX, by - 7.5);

  // Current/current-hint needle.
  const nx = bx + clamp(meter / maxMeter, 0, 1) * bw;
  const isHint = info.isHint;
  ctx.save();
  ctx.shadowColor = isHint ? 'rgba(255, 211, 94, 0.9)' : 'rgba(255,255,255,0.85)';
  ctx.shadowBlur = 9;
  ctx.fillStyle = isHint ? PALETTE.goldBright : '#ffffff';
  ctx.strokeStyle = '#08131f';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(nx, by + bh * 0.5, 8.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#0b1724';
  ctx.beginPath();
  ctx.arc(nx, by + bh * 0.5, 2.8, 0, Math.PI * 2);
  ctx.fill();
  // Pointer notch above knob.
  ctx.fillStyle = isHint ? PALETTE.goldBright : '#ffffff';
  ctx.strokeStyle = '#08131f';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(nx - 5.2, by - 1.2);
  ctx.lineTo(nx, by - 8.8);
  ctx.lineTo(nx + 5.2, by - 1.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Footer state/hint.
  let hint = '';
  if (delivery.phase === 'aiming' || delivery.phase === 'charging') {
    if (delivery.charging) {
      hint = `CHARGING — release in ${z.label} near ${formatSplitTime(delivery.call ? delivery.call.weightMeter : meter)} for ${delivery.call ? delivery.call.label : 'the call'}`;
    } else {
      hint = `${delivery.call ? delivery.call.label.toUpperCase() : 'CALL'}  ·  ${isHint ? 'call weight' : 'weight'} ${formatSplitTime(meter)} lands in ${z.label} zone`;
    }
  } else if (delivery.phase === 'sliding') {
    hint = `LAUNCHED — ${formatSplitTime(meter)} hog-to-hog  ·  sweep to carry it farther and straighten the curl`;
  } else if (state.screen === 'lab') {
    hint = 'HOLD SPACE / MOUSE TO CHARGE  ·  RELEASE IN THE CALLED ZONE';
  } else {
    hint = 'CALL A SHOT, CHOOSE CURL (Q/E), HOLD TO CHARGE AND RELEASE TO DELIVER';
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(205, 228, 243, 0.94)';
  ctx.font = '700 10px "Trebuchet MS", sans-serif';
  ctx.fillText(hint.length > 82 ? `${hint.slice(0, 80)}…` : hint, x0, 783.5);
  ctx.restore();
}

function drawSweepPanel(ctx, state, ui, pointer) {
  const x0 = 1060, w = 210;
  const sweep = state.sweep;
  const intensity = clamp(sweep ? sweep.intensity || 0 : 0, 0, 1);
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f3f9fd';
  ctx.font = '900 11px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.fillText('SWEEP POWER', x0, 726);
  ctx.textAlign = 'right';
  ctx.fillStyle = intensity > 0.82 ? '#ffb15d' : '#78e2f2';
  ctx.font = '900 13px "Trebuchet MS", sans-serif';
  ctx.fillText(`${Math.round(intensity * 100)}%`, x0 + w - 2, 725.5);

  // Bar.
  const bx = x0, by = 734, bw = w - 2, bh = 17;
  ctx.fillStyle = 'rgba(5, 16, 29, 0.95)';
  roundRect(ctx, bx - 1.5, by - 1.5, bw + 3, bh + 3, 6);
  ctx.fill();
  const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  grad.addColorStop(0, '#2e83a2');
  grad.addColorStop(0.55, '#56d4ec');
  grad.addColorStop(0.82, '#ffd468');
  grad.addColorStop(1, '#ff8d47');
  ctx.fillStyle = grad;
  if (intensity > 0.01) {
    roundRect(ctx, bx, by, Math.max(4, bw * intensity), bh, 4);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(139, 186, 214, 0.42)';
  ctx.lineWidth = 1.1;
  roundRect(ctx, bx, by, bw, bh, 4);
  ctx.stroke();
  for (let i = 1; i < 4; i++) {
    const tx = bx + bw * (i / 4);
    ctx.strokeStyle = 'rgba(5, 17, 30, 0.55)';
    ctx.beginPath();
    ctx.moveTo(tx, by + 1);
    ctx.lineTo(tx, by + bh - 1);
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(186, 216, 236, 0.82)';
  ctx.font = '700 8.2px "Trebuchet MS", sans-serif';
  ctx.fillText('HOLD SPACE / MOUSE  ·  WIGGLE FOR FULL POWER', x0 + bw * 0.5, 758.5);

  // Four quick buttons.
  const by2 = 766, bh2 = 27;
  let buttons;
  if (state.screen === 'lab') {
    buttons = [
      { w: 58, label: 'RESET', action: 'lab-reset' },
      { w: 58, label: 'NEXT', action: 'lab-next' },
      { w: 34, label: 'Z', action: 'zoom', active: state.cameraHouse },
      { w: 48, label: state.settings.muted ? '×' : '♪', action: 'mute', active: state.settings.muted },
    ];
  } else {
    buttons = [
      { w: 42, label: 'ZOOM', action: 'zoom', active: state.cameraHouse },
      { w: 42, label: 'HELP', action: 'help' },
      { w: 42, label: state.settings.muted ? '×' : '♪', action: 'mute', active: state.settings.muted },
      { w: 68, label: 'CONCEDE', action: 'concede', danger: true },
    ];
  }
  let bx2 = x0;
  for (const b of buttons) {
    const hv = hovered(pointer, bx2, by2, b.w, bh2);
    ctx.fillStyle = hv ? 'rgba(38, 86, 122, 0.98)' : b.danger ? 'rgba(98, 29, 29, 0.88)' : b.active ? 'rgba(35, 93, 113, 0.9)' : 'rgba(17, 40, 64, 0.94)';
    roundRect(ctx, bx2, by2, b.w, bh2, 6);
    ctx.fill();
    ctx.strokeStyle = b.danger ? 'rgba(255, 130, 118, 0.65)' : b.active ? PALETTE.cyan : 'rgba(132, 174, 205, 0.42)';
    ctx.lineWidth = 1.15;
    ctx.stroke();
    ctx.fillStyle = b.danger ? '#ffd3cd' : b.active ? PALETTE.cyan : '#edf7fe';
    ctx.font = '900 8.7px "Trebuchet MS", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.label, bx2 + b.w * 0.5, by2 + bh2 * 0.5 + 0.5);
    if (ui) ui.add(bx2, by2, b.w, bh2, b.action, {});
    bx2 += b.w + 4;
  }
  ctx.restore();
}

export function drawBottomDock(ctx, state, ui = null, pointer = null) {
  ctx.save();
  const top = LAYOUT.dock.top;
  const bg = ctx.createLinearGradient(0, top, 0, VIEW.height);
  bg.addColorStop(0, '#0d2138');
  bg.addColorStop(0.4, '#0a192c');
  bg.addColorStop(1, '#06101c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, top, VIEW.width, VIEW.height - top);
  // Top rim.
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(0, top, VIEW.width, 2.2);
  ctx.fillStyle = 'rgba(120, 190, 222, 0.55)';
  ctx.fillRect(0, top + 2.2, VIEW.width, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, top, VIEW.width, 3);
  // Panel dividers.
  for (const dx of [468, 1050]) {
    ctx.fillStyle = 'rgba(131, 174, 205, 0.22)';
    ctx.fillRect(dx, top + 8, 1.2, 70);
  }
  // Subtle ice-blue wash.
  const wash = ctx.createLinearGradient(0, top, VIEW.width, top);
  wash.addColorStop(0, 'rgba(54, 133, 173, 0.12)');
  wash.addColorStop(0.55, 'rgba(54, 133, 173, 0.03)');
  wash.addColorStop(1, 'rgba(245, 202, 53, 0.08)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, top + 3, VIEW.width, VIEW.height - top - 3);

  drawCallsBlock(ctx, state, ui, pointer);
  drawWeightMeter(ctx, state);
  drawSweepPanel(ctx, state, ui, pointer);
  ctx.restore();
}

export function drawWeightLegendText(weight) {
  const z = zoneAt(weight);
  return `${z.label} WEIGHT · ${formatSplitTime(weight)} HOG-TO-HOG`;
}

export function drawClockTag(ctx, x, y, teamId, seconds) {
  const t = TEAMS[teamId];
  ctx.save();
  ctx.font = '900 11px "Trebuchet MS", sans-serif';
  const label = `${t.short} ${formatClock(seconds)}`;
  const w = ctx.measureText(label).width + 18;
  ctx.fillStyle = 'rgba(6, 18, 32, 0.8)';
  roundRect(ctx, x, y, w, 22, 7);
  ctx.fill();
  ctx.strokeStyle = t.color;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = t.light;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 9, y + 11.5);
  ctx.restore();
}
