// Browser input adapter: normalizes pointer coordinates into the 1280x800
// logical canvas, tracks held keys/buttons, keyboard edges, wheel and mouse
// movement for sweep wiggling. All game decisions live in main.js.
import { VIEW } from './config.js';

export class Input {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.cb = callbacks;
    this.keys = new Set();
    this.pointer = {
      x: VIEW.width * 0.5, y: VIEW.height * 0.5, inside: false, down: false,
      moveX: 0, moveY: 0, justMoved: false, button: -1,
    };
    this.lastClient = { x: null, y: null };
    this.detached = false;
    this.bind();
  }

  toLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width || VIEW.width;
    const h = rect.height || VIEW.height;
    return {
      x: ((clientX - rect.left) / w) * VIEW.width,
      y: ((clientY - rect.top) / h) * VIEW.height,
    };
  }

  inside(point) {
    return point.x >= 0 && point.x <= VIEW.width && point.y >= 0 && point.y <= VIEW.height;
  }

  bind() {
    const canvas = this.canvas;
    this.onPointerDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const p = this.toLogical(e.clientX, e.clientY);
      this.pointer.x = p.x; this.pointer.y = p.y;
      this.pointer.inside = this.inside(p);
      this.pointer.down = true;
      this.pointer.button = e.button || 0;
      this.lastClient = { x: e.clientX, y: e.clientY };
      if (this.cb.onPointerDown) this.cb.onPointerDown(p, e);
    };
    this.onPointerMove = (e) => {
      const p = this.toLogical(e.clientX, e.clientY);
      const prevX = this.pointer.x;
      const prevY = this.pointer.y;
      this.pointer.moveX += p.x - prevX;
      this.pointer.moveY += p.y - prevY;
      this.pointer.justMoved = true;
      this.pointer.x = p.x; this.pointer.y = p.y;
      this.pointer.inside = this.inside(p);
      this.lastClient = { x: e.clientX, y: e.clientY };
      if (this.cb.onPointerMove) this.cb.onPointerMove(p, p.x - prevX, p.y - prevY, e);
    };
    this.onPointerUp = (e) => {
      if (e.button !== undefined && e.button !== 0 && this.pointer.button !== 0) return;
      const p = this.toLogical(e.clientX, e.clientY);
      this.pointer.x = p.x; this.pointer.y = p.y;
      this.pointer.inside = this.inside(p);
      this.pointer.down = false;
      this.pointer.button = -1;
      if (this.cb.onPointerUp) this.cb.onPointerUp(p, e);
    };
    this.onWheel = (e) => {
      const p = this.toLogical(e.clientX, e.clientY);
      if (!this.inside(p)) return;
      e.preventDefault();
      if (this.cb.onWheel) this.cb.onWheel(e.deltaY, p, e);
    };
    this.onKeyDown = (e) => {
      const code = e.code;
      if (code === 'Space' || code.startsWith('Arrow') || code === 'Tab' || code === 'Backspace') {
        if (document.activeElement === this.canvas || this.cb.shouldCaptureKeys?.()) e.preventDefault();
      }
      if (e.repeat || this.keys.has(code)) return;
      this.keys.add(code);
      if (this.cb.onKeyDown) this.cb.onKeyDown(code, e);
    };
    this.onKeyUp = (e) => {
      const code = e.code;
      this.keys.delete(code);
      if (this.cb.onKeyUp) this.cb.onKeyUp(code, e);
    };
    this.onBlur = () => {
      this.keys.clear();
      this.pointer.down = false;
      if (this.cb.onBlur) this.cb.onBlur();
    };
    this.onContextMenu = (e) => e.preventDefault();

    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  isDown(code) {
    return this.keys.has(code);
  }

  consumeMove() {
    const dx = this.pointer.moveX;
    const dy = this.pointer.moveY;
    this.pointer.moveX = 0;
    this.pointer.moveY = 0;
    const moved = this.pointer.justMoved;
    this.pointer.justMoved = false;
    return { dx, dy, moved, dist: Math.hypot(dx, dy) };
  }

  snapshotPointer() {
    return { x: this.pointer.x, y: this.pointer.y, down: this.pointer.down, inside: this.pointer.inside };
  }

  detach() {
    if (this.detached) return;
    this.detached = true;
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
  }
}
