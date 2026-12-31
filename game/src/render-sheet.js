// Static sheet renderer: pre-paints pebbled ice, painted house rings, hog/tee/
// back lines, hack, sponsor boards and the animated crowd rim. The static ice
// is cached to an offscreen canvas so gameplay only draws moving pieces.
import { VIEW, LAYOUT, SHEET, PALETTE, TEAMS, clamp } from './config.js';
import { RNG } from './rng.js';

export const STATIC_BOUNDS = Object.freeze({ x: -30, y: 128, w: 1460, h: 612 });
const TAU = Math.PI * 2;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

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

function annulus(g, cx, cy, rOut, rIn) {
  g.beginPath();
  g.arc(cx, cy, rOut, 0, TAU, false);
  g.arc(cx, cy, rIn, 0, TAU, true);
  g.closePath();
}

function drawPaintedDisk(g, cx, cy, rOut, rIn, light, mid, dark) {
  g.save();
  annulus(g, cx, cy, rOut, rIn);
  g.clip();
  const grad = g.createLinearGradient(cx - rOut, cy - rOut, cx + rOut, cy + rOut);
  grad.addColorStop(0, light);
  grad.addColorStop(0.52, mid);
  grad.addColorStop(1, dark);
  g.fillStyle = grad;
  g.fillRect(cx - rOut, cy - rOut, rOut * 2, rOut * 2);
  g.restore();
}

export class SheetRenderer {
  constructor() {
    this.bounds = STATIC_BOUNDS;
    this.staticCanvas = this.buildStaticIce();
    this.crowdCanvas = this.buildCrowd();
    this.boardCanvas = this.buildBoards();
    this.crowd = this.makeCrowdFigures();
    this.lights = new RNG(8821).shuffle(Array.from({ length: 70 }, (_, i) => i));
  }

  buildStaticIce() {
    const scale = 2;
    const b = this.bounds;
    const canvas = makeCanvas(b.w * scale, b.h * scale);
    const g = canvas.getContext('2d');
    g.scale(scale, scale);
    g.translate(-b.x, -b.y);
    const rng = new RNG(20261231);

    // Arena floor around the sheet.
    const floor = g.createLinearGradient(0, b.y, 0, b.y + b.h);
    floor.addColorStop(0, '#07111e');
    floor.addColorStop(0.5, '#0d2135');
    floor.addColorStop(1, '#050c16');
    g.fillStyle = floor;
    g.fillRect(b.x, b.y, b.w, b.h);

    // Sheet frame / shadow.
    g.save();
    g.shadowColor = 'rgba(0, 6, 14, 0.7)';
    g.shadowBlur = 20;
    g.shadowOffsetY = 8;
    g.fillStyle = '#0a1b2e';
    roundedPath(g, SHEET.left - 11, SHEET.top - 8, SHEET.right - SHEET.left + 22, SHEET.bottom - SHEET.top + 17, 12);
    g.fill();
    g.restore();
    // Gold pins on side rail.
    g.fillStyle = PALETTE.gold;
    for (let x = 86; x < 1230; x += 86) {
      g.beginPath();
      g.arc(x, SHEET.top - 2, 1.5, 0, TAU);
      g.fill();
    }

    // Ice base.
    g.save();
    roundedPath(g, SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 8);
    g.clip();
    const ice = g.createLinearGradient(0, SHEET.top, 0, SHEET.bottom);
    ice.addColorStop(0, '#a9cfdd');
    ice.addColorStop(0.18, '#cbe6ed');
    ice.addColorStop(0.48, '#d9eff2');
    ice.addColorStop(0.52, '#d3ecef');
    ice.addColorStop(0.82, '#bfe0e8');
    ice.addColorStop(1, '#98c3d3');
    g.fillStyle = ice;
    g.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);

    // Broad arena light pools and cool edge vignette.
    const pool = g.createRadialGradient(470, 376, 20, 470, 420, 520);
    pool.addColorStop(0, 'rgba(255,255,255,0.34)');
    pool.addColorStop(0.55, 'rgba(218,246,252,0.11)');
    pool.addColorStop(1, 'rgba(52,112,145,0)');
    g.fillStyle = pool;
    g.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);
    const pool2 = g.createRadialGradient(1005, 433, 20, 1005, 433, 310);
    pool2.addColorStop(0, 'rgba(255,255,255,0.22)');
    pool2.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = pool2;
    g.fillRect(700, 160, 540, 550);

    // Long soft skate arcs and sweep marks frozen into the pebble.
    for (let i = 0; i < 34; i++) {
      const x = rng.range(120, 1040);
      const y = rng.range(190, 678);
      const len = rng.range(180, 560);
      const bend = rng.range(-46, 46);
      g.strokeStyle = rng.chance(0.55)
        ? `rgba(255,255,255,${rng.range(0.06, 0.20).toFixed(3)})`
        : `rgba(70,135,163,${rng.range(0.04, 0.12).toFixed(3)})`;
      g.lineWidth = rng.range(1.2, 5.2);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x + len * 0.32, y + bend * 0.25, x + len * 0.68, y - bend * 0.35, x + len, y + bend);
      g.stroke();
    }

    // Faint arena branding on the ice.
    g.save();
    g.translate(505, 646);
    g.rotate(-0.018);
    g.font = '900 44px "Trebuchet MS", "Arial Black", sans-serif';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(38, 96, 125, 0.095)';
    g.fillText('FROSTFALL ARENA', 0, 0);
    g.restore();
    g.save();
    g.translate(505, 226);
    g.rotate(0.012);
    g.font = '800 15px "Trebuchet MS", sans-serif';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(24, 78, 104, 0.26)';
    g.fillText('HOARFROST COLA  ·  OFFICIAL ICE PARTNER', 0, 0);
    g.restore();

    // Mid-sheet sponsor emblem.
    g.save();
    g.translate(475, 433);
    g.globalAlpha = 0.17;
    g.strokeStyle = '#1e5b78';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, 45, 0, TAU);
    g.stroke();
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(0, 0, 37, 0, TAU);
    g.stroke();
    g.fillStyle = '#1e5b78';
    g.font = '900 30px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('H&H', 0, 2);
    g.restore();

    // Pebbled ice: thousands of tiny bright and dark grains.
    for (let i = 0; i < 11500; i++) {
      const x = rng.range(SHEET.left + 2, SHEET.right - 2);
      const y = rng.range(SHEET.top + 2, SHEET.bottom - 2);
      const r = rng.range(0.35, 1.65);
      if (rng.chance(0.72)) {
        g.fillStyle = `rgba(255,255,255,${rng.range(0.08, 0.31).toFixed(3)})`;
      } else {
        g.fillStyle = `rgba(44,104,134,${rng.range(0.05, 0.16).toFixed(3)})`;
      }
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
    for (let i = 0; i < 900; i++) {
      const x = rng.range(SHEET.left, SHEET.right);
      const y = rng.range(SHEET.top, SHEET.bottom);
      g.fillStyle = `rgba(255,255,255,${rng.range(0.3, 0.7).toFixed(3)})`;
      g.fillRect(x, y, rng.range(0.6, 1.4), rng.range(0.6, 1.4));
    }

    // Centre line (under the rings).
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 5.2;
    g.beginPath();
    g.moveTo(154, SHEET.centerY);
    g.lineTo(SHEET.backLineX - 4, SHEET.centerY);
    g.stroke();
    g.strokeStyle = 'rgba(20, 67, 95, 0.67)';
    g.lineWidth = 2.1;
    g.setLineDash([16, 9]);
    g.beginPath();
    g.moveTo(154, SHEET.centerY);
    g.lineTo(SHEET.backLineX - 4, SHEET.centerY);
    g.stroke();
    g.setLineDash([]);

    // Back line and hog lines.
    const lineSpan = { y1: SHEET.top + 11, y2: SHEET.bottom - 11 };
    // Back line.
    g.strokeStyle = 'rgba(255,255,255,0.68)';
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(SHEET.backLineX, lineSpan.y1);
    g.lineTo(SHEET.backLineX, lineSpan.y2);
    g.stroke();
    g.strokeStyle = '#1b5d92';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(SHEET.backLineX, lineSpan.y1);
    g.lineTo(SHEET.backLineX, lineSpan.y2);
    g.stroke();

    // Hog lines.
    for (const hx of [SHEET.nearHogX, SHEET.farHogX]) {
      g.strokeStyle = 'rgba(255,255,255,0.78)';
      g.lineWidth = 13;
      g.beginPath();
      g.moveTo(hx, lineSpan.y1);
      g.lineTo(hx, lineSpan.y2);
      g.stroke();
      g.strokeStyle = '#c93f36';
      g.lineWidth = 7.4;
      g.beginPath();
      g.moveTo(hx, lineSpan.y1);
      g.lineTo(hx, lineSpan.y2);
      g.stroke();
      g.strokeStyle = 'rgba(255,172,160,0.62)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(hx - 1.5, lineSpan.y1 + 3);
      g.lineTo(hx - 1.5, lineSpan.y2 - 3);
      g.stroke();
    }

    // Painted house rings: blue, white, red, white button.
    const cx = SHEET.houseCx;
    const cy = SHEET.houseCy;
    g.save();
    g.shadowColor = 'rgba(3, 30, 50, 0.34)';
    g.shadowBlur = 12;
    g.shadowOffsetY = 3;
    drawPaintedDisk(g, cx, cy, 130, 112, '#5a9ce8', '#2f77cf', '#1d57a2');
    g.restore();
    drawPaintedDisk(g, cx, cy, 112, 82, '#ffffff', '#f2f7fa', '#d9e4ea');
    g.save();
    g.shadowColor = 'rgba(40, 10, 8, 0.22)';
    g.shadowBlur = 5;
    drawPaintedDisk(g, cx, cy, 82, 42, '#f06a5f', '#dc473f', '#b62d29');
    g.restore();
    drawPaintedDisk(g, cx, cy, 42, 0, '#ffffff', '#f8fbfc', '#dce8ed');

    // Ring outlines and sheen.
    g.strokeStyle = 'rgba(13, 45, 68, 0.72)';
    for (const [r, w] of [[130, 3.2], [112, 2.2], [82, 2.6], [42, 2.2], [20, 1.2]]) {
      g.lineWidth = w;
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.56)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, 126.5, Math.PI * 1.06, Math.PI * 1.67);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 1.7;
    g.beginPath();
    g.arc(cx, cy, 78, Math.PI * 1.08, Math.PI * 1.68);
    g.stroke();
    // Button centre pin.
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.arc(cx, cy, 7.2, 0, TAU);
    g.fill();
    g.fillStyle = '#2468b0';
    g.beginPath();
    g.arc(cx, cy, 4.2, 0, TAU);
    g.fill();

    // Fine pebble texture over the paint so rings feel painted under ice.
    g.save();
    g.beginPath();
    g.arc(cx, cy, 130, 0, TAU);
    g.clip();
    for (let i = 0; i < 1500; i++) {
      const a = rng.range(0, TAU);
      const r = Math.sqrt(rng.next()) * 130;
      g.fillStyle = rng.chance(0.6)
        ? `rgba(255,255,255,${rng.range(0.04, 0.16).toFixed(3)})`
        : `rgba(18,55,82,${rng.range(0.025, 0.10).toFixed(3)})`;
      g.beginPath();
      g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, rng.range(0.4, 1.3), 0, TAU);
      g.fill();
    }
    g.restore();

    // Tee line painted over the house.
    g.strokeStyle = 'rgba(250,255,255,0.72)';
    g.lineWidth = 7.2;
    g.beginPath();
    g.moveTo(SHEET.teeX, SHEET.top + 13);
    g.lineTo(SHEET.teeX, SHEET.bottom - 13);
    g.stroke();
    g.strokeStyle = 'rgba(16, 52, 80, 0.84)';
    g.lineWidth = 3.4;
    g.beginPath();
    g.moveTo(SHEET.teeX, SHEET.top + 13);
    g.lineTo(SHEET.teeX, SHEET.bottom - 13);
    g.stroke();

    // Hack footholds.
    for (const dir of [-1, 1]) {
      const hx = 86;
      const hy = SHEET.centerY + dir * 34 - 13;
      g.save();
      g.shadowColor = 'rgba(5, 20, 32, 0.5)';
      g.shadowBlur = 8;
      g.shadowOffsetY = 3;
      g.fillStyle = '#122a3d';
      roundedPath(g, hx, hy, 44, 26, 6);
      g.fill();
      g.restore();
      g.strokeStyle = PALETTE.gold;
      g.lineWidth = 2.2;
      roundedPath(g, hx, hy, 44, 26, 6);
      g.stroke();
      g.strokeStyle = 'rgba(126, 205, 228, 0.6)';
      g.lineWidth = 2;
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.moveTo(hx + 7 + k * 9, hy + 6);
        g.lineTo(hx + 1 + k * 9, hy + 13);
        g.lineTo(hx + 7 + k * 9, hy + 20);
        g.stroke();
      }
    }
    g.save();
    g.translate(104, SHEET.centerY - 90);
    g.font = '800 12px "Trebuchet MS", sans-serif';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(17, 57, 83, 0.55)';
    g.fillText('HACK', 0, 0);
    g.restore();

    // Ice edge bevel and inner shadow.
    const edge = g.createLinearGradient(SHEET.left, 0, SHEET.left + 26, 0);
    edge.addColorStop(0, 'rgba(12, 53, 78, 0.38)');
    edge.addColorStop(1, 'rgba(12, 53, 78, 0)');
    g.fillStyle = edge;
    g.fillRect(SHEET.left, SHEET.top, 26, SHEET.bottom - SHEET.top);
    const edgeR = g.createLinearGradient(SHEET.right, 0, SHEET.right - 28, 0);
    edgeR.addColorStop(0, 'rgba(12, 53, 78, 0.4)');
    edgeR.addColorStop(1, 'rgba(12, 53, 78, 0)');
    g.fillStyle = edgeR;
    g.fillRect(SHEET.right - 28, SHEET.top, 28, SHEET.bottom - SHEET.top);
    const edgeT = g.createLinearGradient(0, SHEET.top, 0, SHEET.top + 16);
    edgeT.addColorStop(0, 'rgba(9, 40, 62, 0.5)');
    edgeT.addColorStop(1, 'rgba(9, 40, 62, 0)');
    g.fillStyle = edgeT;
    g.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, 16);
    const edgeB = g.createLinearGradient(0, SHEET.bottom, 0, SHEET.bottom - 22);
    edgeB.addColorStop(0, 'rgba(7, 36, 57, 0.48)');
    edgeB.addColorStop(1, 'rgba(7, 36, 57, 0)');
    g.fillStyle = edgeB;
    g.fillRect(SHEET.left, SHEET.bottom - 22, SHEET.right - SHEET.left, 22);
    g.restore();

    // Crisp rail around ice.
    g.strokeStyle = 'rgba(242, 208, 119, 0.85)';
    g.lineWidth = 2;
    roundedPath(g, SHEET.left - 5, SHEET.top - 4, SHEET.right - SHEET.left + 10, SHEET.bottom - SHEET.top + 8, 10);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.34)';
    g.lineWidth = 1;
    roundedPath(g, SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 8);
    g.stroke();

    return canvas;
  }

  makeCrowdFigures() {
    const rng = new RNG(44192);
    const figures = [];
    for (let i = 0; i < 96; i++) {
      const x = 8 + i * 13.4 + rng.range(-3.1, 3.1);
      const y = 112 + rng.range(-5, 5);
      figures.push({
        x, y, r: rng.range(5.8, 8.2),
        color: rng.pick(['#07111f', '#0c1d31', '#10263d', '#16243b', '#251d35', '#0d2832']),
        hat: rng.chance(0.3), hatColor: rng.pick(['#b53730', '#d1a72e', '#2e6b95', '#e8e2d4', '#3c8c78']),
        phase: rng.range(0, TAU), wave: rng.range(0.35, 1.0), energy: rng.range(0.7, 1.25),
      });
    }
    return figures;
  }

  buildCrowd() {
    const scale = 2;
    const h = 34;
    const canvas = makeCanvas(VIEW.width * scale, h * scale);
    const g = canvas.getContext('2d');
    g.scale(scale, scale);
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#050d18');
    bg.addColorStop(0.65, '#0a1a2c');
    bg.addColorStop(1, '#071422');
    g.fillStyle = bg;
    g.fillRect(0, 0, VIEW.width, h);

    // Soft auditorium light cones.
    for (let i = 0; i < 6; i++) {
      const x = 90 + i * 220;
      const cone = g.createLinearGradient(x, 0, x + 60, h);
      cone.addColorStop(0, 'rgba(125, 208, 237, 0.10)');
      cone.addColorStop(1, 'rgba(125, 208, 237, 0)');
      g.fillStyle = cone;
      g.beginPath();
      g.moveTo(x, 0); g.lineTo(x + 76, 0); g.lineTo(x + 128, h); g.lineTo(x + 12, h);
      g.closePath();
      g.fill();
    }

    const figures = this.makeCrowdFigures();
    for (const f of figures) {
      const fy = f.y - 96;
      // Shoulders.
      g.fillStyle = f.color;
      g.beginPath();
      g.ellipse(f.x, fy + 10, f.r * 1.75, f.r * 1.05, 0, 0, TAU);
      g.fill();
      // Head.
      g.beginPath();
      g.arc(f.x, fy, f.r, 0, TAU);
      g.fill();
      // Occasional hat / scarf color for arena texture.
      if (f.hat) {
        g.fillStyle = f.hatColor;
        g.globalAlpha = 0.8;
        g.beginPath();
        g.arc(f.x, fy - f.r * 0.35, f.r * 0.62, Math.PI, TAU);
        g.fill();
        g.fillRect(f.x - f.r * 0.8, fy - f.r * 0.38, f.r * 1.6, 1.8);
        g.globalAlpha = 1;
      }
    }
    // Sparse phone lights.
    const rng = new RNG(9017);
    for (let i = 0; i < 24; i++) {
      const x = rng.range(14, 1266);
      const y = rng.range(4, 28);
      const r = rng.range(0.7, 1.8);
      const glow = g.createRadialGradient(x, y, 0, x, y, r * 5);
      glow.addColorStop(0, 'rgba(196, 239, 255, 0.85)');
      glow.addColorStop(1, 'rgba(120, 200, 240, 0)');
      g.fillStyle = glow;
      g.beginPath();
      g.arc(x, y, r * 5, 0, TAU);
      g.fill();
    }
    // Lower fade into boards.
    const fade = g.createLinearGradient(0, 16, 0, h);
    fade.addColorStop(0, 'rgba(4, 12, 23, 0)');
    fade.addColorStop(1, 'rgba(4, 12, 23, 0.82)');
    g.fillStyle = fade;
    g.fillRect(0, 16, VIEW.width, h - 16);
    return canvas;
  }

  buildBoards() {
    const scale = 2;
    const h = LAYOUT.rim.bottom - 126;
    const canvas = makeCanvas(VIEW.width * scale, h * scale);
    const g = canvas.getContext('2d');
    g.scale(scale, scale);
    const panels = [
      { w: 228, name: 'HOARFROST COLA', bg: ['#0b5867', '#083944'], fg: '#eefcff', accent: '#8ae5f5' },
      { w: 258, name: 'NORTHLIGHT SKI WAX', bg: ['#922b25', '#5c1615'], fg: '#fff1d6', accent: '#ffc25a' },
      { w: 252, name: 'PINE & SONS BROOMS', bg: ['#173552', '#0c2035'], fg: '#f6d372', accent: '#73c9a4' },
      { w: 232, name: 'FROSTFALL ARENA', bg: ['#15564e', '#0a332f'], fg: '#f3fff8', accent: '#8fe3c1' },
      { w: 222, name: 'AURORA AIR', bg: ['#3b2e70', '#211947'], fg: '#f4edff', accent: '#b6a4ff' },
      { w: 88, name: 'H&H', bg: ['#d2a53a', '#8e6515'], fg: '#1b2430', accent: '#fff1b6' },
    ];
    let x = 0;
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(255,255,255,0.25)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0)');
    grad.addColorStop(0.82, 'rgba(0,0,0,0.05)');
    grad.addColorStop(1, 'rgba(0,0,0,0.35)');
    for (const p of panels) {
      const pg = g.createLinearGradient(x, 0, x, h);
      pg.addColorStop(0, p.bg[0]);
      pg.addColorStop(1, p.bg[1]);
      g.fillStyle = pg;
      g.fillRect(x, 0, p.w, h);
      // Accent stripes.
      g.fillStyle = p.accent;
      g.globalAlpha = 0.9;
      g.fillRect(x + 4, 3, p.w - 8, 1.6);
      g.fillStyle = p.fg;
      g.globalAlpha = 0.16;
      for (let k = 0; k < 5; k++) {
        g.beginPath();
        g.moveTo(x + p.w - 76 + k * 18, h);
        g.lineTo(x + p.w - 58 + k * 18, 0);
        g.lineTo(x + p.w - 48 + k * 18, 0);
        g.lineTo(x + p.w - 66 + k * 18, h);
        g.closePath();
        g.fill();
      }
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(255,255,255,0.2)';
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, 0.5, p.w - 1, h - 1);
      g.fillStyle = p.fg;
      g.font = p.name === 'H&H' ? '900 13px Georgia, serif' : '900 12.5px "Trebuchet MS", "Arial Black", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.shadowColor = 'rgba(0,0,0,0.45)';
      g.shadowBlur = 3;
      g.shadowOffsetY = 1;
      g.fillText(p.name, x + p.w * 0.5, h * 0.53);
      g.shadowColor = 'transparent';
      x += p.w;
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, VIEW.width, h);
    // LED rail along the bottom of the boards.
    g.fillStyle = '#050d17';
    g.fillRect(0, h - 4, VIEW.width, 4);
    g.fillStyle = 'rgba(232, 193, 91, 0.8)';
    for (let lx = 6; lx < VIEW.width; lx += 18) {
      g.beginPath();
      g.arc(lx, h - 4.2, 1.25, 0, TAU);
      g.fill();
    }
    return canvas;
  }

  drawStatic(ctx) {
    const b = this.bounds;
    ctx.drawImage(this.staticCanvas, 0, 0, this.staticCanvas.width, this.staticCanvas.height, b.x, b.y, b.w, b.h);
  }

  drawArenaRim(ctx, time) {
    const top = LAYOUT.rim.top;
    ctx.save();
    // Back wall under the scoreboard.
    const wall = ctx.createLinearGradient(0, top, 0, top + 54);
    wall.addColorStop(0, '#040b14');
    wall.addColorStop(0.56, '#081727');
    wall.addColorStop(1, '#06111e');
    ctx.fillStyle = wall;
    ctx.fillRect(0, top, VIEW.width, 54);

    // Crowd band.
    ctx.drawImage(this.crowdCanvas, 0, 0, this.crowdCanvas.width, this.crowdCanvas.height, 0, top, VIEW.width, 34);

    // Animated wave arms and bobbing heads.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, VIEW.width, 31);
    ctx.clip();
    for (let i = 0; i < this.crowd.length; i++) {
      const f = this.crowd[i];
      const s = Math.sin(time * 1.35 + i * 0.275);
      const wave = Math.max(0, s - 0.52) / 0.48;
      if (wave <= 0.01) continue;
      const lift = wave * 7 * f.wave;
      const x = f.x;
      const y = f.y - 96 + 3 - lift;
      ctx.strokeStyle = f.color;
      ctx.lineCap = 'round';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(x - 7, y + 7);
      ctx.lineTo(x - 13, y - 12 * wave);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 7, y + 7);
      ctx.lineTo(x + 12 + Math.sin(f.phase) * 2, y - 13 * wave);
      ctx.stroke();
      ctx.fillStyle = f.hatColor;
      ctx.beginPath();
      ctx.arc(x - 13, y - 12 * wave, 2.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#e6c9a8';
      ctx.beginPath();
      ctx.arc(x + 12 + Math.sin(f.phase) * 2, y - 13 * wave, 2.3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.arc(x, y - 2, f.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Arena wash / dust haze above the boards.
    const haze = ctx.createLinearGradient(0, top, 0, top + 54);
    haze.addColorStop(0, 'rgba(102, 188, 226, 0.06)');
    haze.addColorStop(0.55, 'rgba(102, 188, 226, 0.02)');
    haze.addColorStop(1, 'rgba(102, 188, 226, 0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, top, VIEW.width, 54);

    // Sponsor boards.
    ctx.drawImage(this.boardCanvas, 0, 0, this.boardCanvas.width, this.boardCanvas.height, 0, 126, VIEW.width, 24);
    // Top highlight and bottom shadow.
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, 126, VIEW.width, 1.4);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(0, 149, VIEW.width, 2);
    // Stage top inner shadow.
    const sh = ctx.createLinearGradient(0, 150, 0, 166);
    sh.addColorStop(0, 'rgba(3, 15, 28, 0.62)');
    sh.addColorStop(1, 'rgba(3, 15, 28, 0)');
    ctx.fillStyle = sh;
    ctx.fillRect(0, 150, VIEW.width, 16);
    ctx.restore();
  }

  drawFrostVignette(ctx) {
    const g = ctx.createRadialGradient(640, 430, 280, 640, 430, 740);
    g.addColorStop(0, 'rgba(4, 15, 29, 0)');
    g.addColorStop(1, 'rgba(4, 15, 29, 0.42)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 150, VIEW.width, 564);
  }

  drawSheetBanner(ctx, text, options = {}) {
    const {
      sub = null, x = VIEW.width * 0.5, y = 121, color = PALETTE.gold,
      bg = 'rgba(5, 16, 30, 0.91)', fontSize = 20, align = 'center', pulse = 0,
    } = options;
    ctx.save();
    ctx.font = `900 ${fontSize}px "Trebuchet MS", "Arial Black", sans-serif`;
    const mainW = ctx.measureText(text).width;
    ctx.font = '700 12px "Trebuchet MS", sans-serif';
    const subW = sub ? ctx.measureText(sub).width : 0;
    const w = clamp(Math.max(mainW, subW) + 52 + pulse * 4, 190, 760);
    const h = sub ? 52 : 36;
    const bx = align === 'center' ? x - w * 0.5 : align === 'right' ? x - w : x;
    const by = y - h * 0.5;
    ctx.shadowColor = 'rgba(0, 5, 12, 0.55)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = bg;
    roundedPath(ctx, bx, by, w, h, 12);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    roundedPath(ctx, bx, by, w, h, 12);
    ctx.stroke();
    ctx.fillStyle = '#f7fbff';
    ctx.font = `900 ${fontSize}px "Trebuchet MS", "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + w * 0.5, by + (sub ? 18 : h * 0.52));
    if (sub) {
      ctx.fillStyle = color;
      ctx.font = '700 12px "Trebuchet MS", sans-serif';
      ctx.fillText(sub, bx + w * 0.5, by + 38);
    }
    ctx.restore();
  }
}

export function drawHouseRingOutline(ctx, cx, cy, r, color, width = 2) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

export function teamGlow(team) {
  return team === 'red' ? 'rgba(228,61,54,0.45)' : 'rgba(245,202,53,0.45)';
}
