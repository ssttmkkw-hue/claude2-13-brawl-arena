// 操控层：键鼠 + 触屏虚拟摇杆。只产出“原始意图”，不知道角色/世界：
//   getMove() -> {x,y}   consumeActions() -> [{type:'attack'|'super', mode:'auto'|'stick'|'point', ...}]
//   getAim()  -> 当前瞄准中的意图（用于画瞄准线）  getVisual() -> 摇杆绘制状态
// 坐标：pointer client 坐标 → OrientationGuard.toLocal（伪横屏反向换算）→ 除以缩放 = 逻辑坐标
import { computeLayout } from './layout.js';

const KEYMAP_ALL = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
};
// 本地双人时 P1 只用 WASD（方向键留给 P2，见 devices.js KeyboardPad）
const KEYMAP_P1 = { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };

export class InputManager {
  /** @param getView () => ({w,h,scale,insets}) 逻辑视口 */
  constructor(canvas, guard, getView) {
    this.canvas = canvas; this.guard = guard; this.getView = getView;
    this.enabled = false;
    this.keys = new Set();
    this.pointers = new Map();
    this.actions = [];
    this.mouse = null;     // {sx, sy, t}
    this.touchMode = guardIsTouch();
    this.keymap = KEYMAP_ALL;
    this.bind();
  }

  bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', (e) => this.onUp(e, true));
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.cancelAll());
  }

  /** 'all'：WASD+方向键；'p1'：只 WASD（本地双人） */
  setScheme(scheme) { this.keymap = scheme === 'p1' ? KEYMAP_P1 : KEYMAP_ALL; this.keys.clear(); }

  toLogical(e) {
    const p = this.guard.toLocal(e.clientX, e.clientY);
    const v = this.getView();
    return { x: p.x / v.scale, y: p.y / v.scale };
  }

  onDown(e) {
    if (!this.enabled) return;
    const p = this.toLogical(e);
    if (e.pointerType === 'mouse') {
      this.touchMode = false;
      this.mouse = { sx: p.x, sy: p.y };
      if (e.button === 0) this.actions.push({ type: 'attack', mode: 'point', sx: p.x, sy: p.y });
      else if (e.button === 2) this.actions.push({ type: 'super', mode: 'point', sx: p.x, sy: p.y });
      e.preventDefault();
      return;
    }
    this.touchMode = true;
    e.preventDefault();
    const L = computeLayout(this.getView());
    const roles = new Set([...this.pointers.values()].map((q) => q.role));
    const d = (b) => Math.hypot(p.x - b.x, p.y - b.y);
    let role = null, ox = p.x, oy = p.y;
    if (!roles.has('super') && d(L.super) <= L.super.hit) { role = 'super'; ox = L.super.x; oy = L.super.y; }
    else if (!roles.has('attack') && d(L.attack) <= L.attack.hit) { role = 'attack'; ox = L.attack.x; oy = L.attack.y; }
    else if (!roles.has('move') && p.x < L.moveZone.x1 && p.y > L.moveZone.y0) role = 'move';
    else if (!roles.has('attack') && p.x > this.getView().w * 0.55 && p.y > L.moveZone.y0) { role = 'attack'; ox = L.attack.x; oy = L.attack.y; }
    if (!role) return;
    try { this.canvas.setPointerCapture(e.pointerId); } catch (err) {}
    this.pointers.set(e.pointerId, { role, ox, oy, x: p.x, y: p.y, wasOut: false });
  }

  onMove(e) {
    if (e.pointerType === 'mouse') {
      if (!this.enabled) return;
      const p = this.toLogical(e);
      this.mouse = { sx: p.x, sy: p.y };
      if (e.movementX || e.movementY) this.touchMode = false;
      return;
    }
    const q = this.pointers.get(e.pointerId);
    if (!q) return;
    const p = this.toLogical(e);
    q.x = p.x; q.y = p.y;
    const L = computeLayout(this.getView());
    const r = q.role === 'move' ? L.moveRest.r : q.role === 'attack' ? L.attack.r : L.super.r;
    const m = Math.hypot(q.x - q.ox, q.y - q.oy) / r;
    if (q.role === 'move' && m > 1.15) {
      // 动态摇杆：手指拖远时底座跟随
      const k = (m - 1.15) / m;
      q.ox += (q.x - q.ox) * k; q.oy += (q.y - q.oy) * k;
    }
    if (q.role !== 'move' && m > L.aimDeadzone) q.wasOut = true;
  }

  onUp(e, cancelled = false) {
    const q = this.pointers.get(e.pointerId);
    if (!q) return;
    this.pointers.delete(e.pointerId);
    if (cancelled || !this.enabled || q.role === 'move') return;
    const L = computeLayout(this.getView());
    const r = q.role === 'attack' ? L.attack.r : L.super.r;
    const vx = (q.x - q.ox) / r, vy = (q.y - q.oy) / r;
    const m = Math.hypot(vx, vy);
    if (m > L.aimDeadzone) {
      const k = Math.min(1, (m - L.aimDeadzone) / (1 - L.aimDeadzone) + 0.05);
      this.actions.push({ type: q.role, mode: 'stick', vx: (vx / m) * k, vy: (vy / m) * k });
    } else if (!q.wasOut) {
      this.actions.push({ type: q.role, mode: 'auto' }); // 轻点 = 自动瞄准
    } // 拖出去又拖回中心 = 取消
  }

  onKey(e, down) {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const km = this.keymap;
    if (km[e.code]) {
      if (down) this.keys.add(km[e.code]); else this.keys.delete(km[e.code]);
      if (this.enabled) { e.preventDefault(); this.touchMode = false; }
      return;
    }
    if (!down || !this.enabled || e.repeat) return;
    if (e.code === 'Space' || e.code === 'KeyJ') { this.actions.push({ type: 'attack', mode: 'auto' }); e.preventDefault(); }
    else if (e.code === 'KeyE') this.actions.push(this.mouse ? { type: 'super', mode: 'point', sx: this.mouse.sx, sy: this.mouse.sy } : { type: 'super', mode: 'auto' });
    else if (e.code === 'KeyF' || e.code === 'KeyQ' || e.code === 'KeyK') this.actions.push({ type: 'super', mode: 'auto' });
  }

  getMove() {
    for (const q of this.pointers.values()) {
      if (q.role !== 'move') continue;
      const L = computeLayout(this.getView());
      const dx = q.x - q.ox, dy = q.y - q.oy;
      const m = Math.hypot(dx, dy) / L.moveRest.r;
      if (m < L.moveDeadzone) return { x: 0, y: 0 };
      const l = Math.hypot(dx, dy);
      return { x: dx / l, y: dy / l }; // 方向满速（与原作手感一致：推杆即全速）
    }
    if (!this.enabled) return { x: 0, y: 0 };
    let x = 0, y = 0;
    if (this.keys.has('left')) x -= 1; if (this.keys.has('right')) x += 1;
    if (this.keys.has('up')) y -= 1; if (this.keys.has('down')) y += 1;
    const l = Math.hypot(x, y);
    return l ? { x: x / l, y: y / l } : { x: 0, y: 0 };
  }

  consumeActions() { const a = this.actions; this.actions = []; return a; }

  getAim() {
    const L = computeLayout(this.getView());
    for (const q of this.pointers.values()) {
      if (q.role === 'move') continue;
      const r = q.role === 'attack' ? L.attack.r : L.super.r;
      const vx = (q.x - q.ox) / r, vy = (q.y - q.oy) / r;
      const m = Math.hypot(vx, vy);
      if (m <= L.aimDeadzone) continue;
      const k = Math.min(1, (m - L.aimDeadzone) / (1 - L.aimDeadzone) + 0.05);
      return { type: q.role, mode: 'stick', vx: (vx / m) * k, vy: (vy / m) * k };
    }
    if (!this.touchMode && this.mouse && this.enabled) return { type: 'attack', mode: 'point', sx: this.mouse.sx, sy: this.mouse.sy, faint: true };
    return null;
  }

  getVisual() {
    const L = computeLayout(this.getView());
    const vis = { touchMode: this.touchMode, layout: L, move: null, attack: null, super: null };
    for (const q of this.pointers.values()) {
      const r = q.role === 'move' ? L.moveRest.r : q.role === 'attack' ? L.attack.r : L.super.r;
      let dx = q.x - q.ox, dy = q.y - q.oy;
      const m = Math.hypot(dx, dy);
      if (m > r) { dx = (dx / m) * r; dy = (dy / m) * r; }
      vis[q.role] = { ox: q.ox, oy: q.oy, kx: q.ox + dx, ky: q.oy + dy, out: m / r > L.aimDeadzone };
    }
    return vis;
  }

  /** 竖屏/暂停/失焦时：取消所有正在进行的拖拽（关键经验 4） */
  cancelAll() { this.pointers.clear(); this.keys.clear(); this.actions = []; }
}

function guardIsTouch() { return 'ontouchstart' in window || navigator.maxTouchPoints > 0; }
