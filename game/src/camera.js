// Camera views for the horizontal sheet: full rink, smooth house zoom, gentle
// follow view, measure close-up and Shot Lab framing. Stage coordinates keep
// world content clipped between the arena rim and the bottom HUD dock.
import { VIEW, LAYOUT, SHEET, approach, clamp } from './config.js';

export const CAMERA_VIEWS = Object.freeze({
  full: { x: SHEET.centerX, y: SHEET.centerY, zoom: 1.0, label: 'FULL SHEET' },
  house: { x: 860, y: SHEET.centerY, zoom: 1.43, label: 'HOUSE ZOOM' },
  measure: { x: 895, y: SHEET.centerY, zoom: 1.55, label: 'MEASURE' },
  follow: { x: 700, y: SHEET.centerY, zoom: 1.08, label: 'FOLLOW' },
  lab: { x: 805, y: SHEET.centerY, zoom: 0.97, label: 'SHOT LAB' },
  title: { x: 730, y: SHEET.centerY, zoom: 1.0, label: 'ARENA' },
});

export class Camera {
  constructor() {
    this.x = CAMERA_VIEWS.full.x;
    this.y = CAMERA_VIEWS.full.y;
    this.zoom = CAMERA_VIEWS.full.zoom;
    this.target = CAMERA_VIEWS.full;
    this.targetName = 'full';
    this.houseToggle = false;
    this.shake = 0;
    this.shakeTime = 0;
    this.rate = 5.6;
  }

  goTo(name, options = {}) {
    const resolved = CAMERA_VIEWS[name] || CAMERA_VIEWS.full;
    if (this.targetName === name && !options.force) return this;
    this.targetName = CAMERA_VIEWS[name] ? name : 'full';
    this.target = resolved;
    if (options.immediate) {
      this.x = resolved.x;
      this.y = resolved.y;
      this.zoom = resolved.zoom;
    }
    return this;
  }

  toggleHouse(immediate = false) {
    this.houseToggle = !this.houseToggle;
    if (!immediate) this.goTo(this.houseToggle ? 'house' : 'full');
    return this.houseToggle;
  }

  update(dt) {
    const step = Math.max(0, dt);
    this.x = approach(this.x, this.target.x, this.rate, step);
    this.y = approach(this.y, this.target.y, this.rate, step);
    this.zoom = approach(this.zoom, this.target.zoom, this.rate, step);
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - step);
      this.shake *= Math.exp(-7 * step);
    } else {
      this.shake = 0;
    }
  }

  pulseShake(amount = 3) {
    this.shake = Math.max(this.shake, clamp(amount, 0, 8));
    this.shakeTime = 0.22;
  }

  get shakeOffset() {
    if (this.shake <= 0.001) return { x: 0, y: 0 };
    const t = this.shakeTime * 52;
    return { x: Math.sin(t * 3.1) * this.shake, y: Math.cos(t * 2.3) * this.shake * 0.7 };
  }

  apply(ctx) {
    const so = this.shakeOffset;
    ctx.translate(LAYOUT.stage.cx + so.x, LAYOUT.stage.cy + so.y);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.x, -this.y);
  }

  screenToWorld(sx, sy) {
    return {
      x: (sx - LAYOUT.stage.cx) / this.zoom + this.x,
      y: (sy - LAYOUT.stage.cy) / this.zoom + this.y,
    };
  }

  worldToScreen(wx, wy) {
    return {
      x: (wx - this.x) * this.zoom + LAYOUT.stage.cx,
      y: (wy - this.y) * this.zoom + LAYOUT.stage.cy,
    };
  }

  worldRect() {
    const halfW = (VIEW.width * 0.5) / this.zoom;
    const halfH = (LAYOUT.stage.height * 0.5) / this.zoom;
    return {
      left: this.x - halfW, right: this.x + halfW,
      top: this.y - halfH, bottom: this.y + halfH,
      width: halfW * 2, height: halfH * 2,
    };
  }

  isInStage(sx, sy) {
    return sx >= 0 && sx <= VIEW.width && sy >= LAYOUT.stage.top && sy <= LAYOUT.stage.bottom;
  }

  label() {
    return this.target.label || 'FULL SHEET';
  }

  describeForDebug() {
    return {
      x: Number(this.x.toFixed(2)), y: Number(this.y.toFixed(2)),
      zoom: Number(this.zoom.toFixed(3)), target: this.targetName,
    };
  }
}
