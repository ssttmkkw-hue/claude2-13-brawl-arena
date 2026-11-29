// 额外输入设备：本地第二键盘玩家 / 手柄 / 组合。接口与 InputManager 相同：
//   getMove() -> {x,y}  consumeActions() -> [...]  getAim() -> 意图|null  cancelAll()  enabled
// 不知道角色与世界；瞄准一律输出 'auto' 或 'stick'（摇杆向量，长度 0..1）。

/** 第二位键盘玩家：方向键移动；Enter / 小键盘0 / “/” 普攻（自动瞄准）；右Shift / “.” / 小键盘. 超级技能（自动） */
export class KeyboardPad {
  constructor(keys = KeyboardPad.P2) {
    this.k = keys; this.enabled = false; this.down = new Set(); this.actions = [];
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.cancelAll());
  }
  onKey(e, isDown) {
    const dir = this.k.move[e.code];
    if (dir) { if (isDown) this.down.add(dir); else this.down.delete(dir); if (this.enabled) e.preventDefault(); return; }
    if (!isDown || e.repeat || !this.enabled) return;
    if (this.k.attack.includes(e.code)) { this.actions.push({ type: 'attack', mode: 'auto' }); e.preventDefault(); }
    else if (this.k.super.includes(e.code)) { this.actions.push({ type: 'super', mode: 'auto' }); e.preventDefault(); }
  }
  getMove() {
    if (!this.enabled) return { x: 0, y: 0 };
    let x = 0, y = 0;
    if (this.down.has('left')) x -= 1; if (this.down.has('right')) x += 1;
    if (this.down.has('up')) y -= 1; if (this.down.has('down')) y += 1;
    const l = Math.hypot(x, y);
    return l ? { x: x / l, y: y / l } : { x: 0, y: 0 };
  }
  consumeActions() { const a = this.actions; this.actions = []; return a; }
  getAim() { return null; }
  cancelAll() { this.down.clear(); this.actions = []; }
}
KeyboardPad.P2 = {
  move: { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' },
  attack: ['Enter', 'NumpadEnter', 'Numpad0', 'Slash', 'KeyL'],
  super: ['ShiftRight', 'Period', 'NumpadDecimal', 'Semicolon'],
};

/**
 * 手柄（标准映射）：左摇杆移动；右摇杆推出瞄准、松开发射（与触屏攻击摇杆同手感）；
 * 按住 RB/LT 时右摇杆松开 = 超级技能；A/RT 轻按 = 自动普攻；B/RB 轻按 = 自动超级技能；Start = 暂停回调。
 */
export class GamepadDevice {
  constructor(index, { onPause } = {}) {
    this.index = index; this.enabled = false; this.actions = []; this.prev = []; this.aim = null; this.lastAim = null;
    this.onPause = onPause; this.connected = false;
  }
  static count() { return [...(navigator.getGamepads?.() || [])].filter(Boolean).length; }
  pad() { return (navigator.getGamepads?.() || [])[this.index] || null; }
  poll() {
    const p = this.pad();
    this.connected = !!p;
    if (!p || !this.enabled) { this.aim = null; return null; }
    const pressed = (i) => !!p.buttons[i]?.pressed || (p.buttons[i]?.value || 0) > 0.5;
    const edge = (i) => pressed(i) && !this.prev[i];
    const superMod = pressed(5) || pressed(6);
    // 右摇杆瞄准
    const rx = p.axes[2] || 0, ry = p.axes[3] || 0, rm = Math.hypot(rx, ry);
    if (rm > 0.35) { const k = Math.min(1, rm); this.aim = { type: superMod ? 'super' : 'attack', mode: 'stick', vx: (rx / rm) * k, vy: (ry / rm) * k }; this.lastAim = this.aim; }
    else if (rm < 0.25 && this.aim) { this.actions.push({ ...this.lastAim, type: superMod ? 'super' : 'attack' }); this.aim = null; }
    if (!this.aim) {
      if (edge(0) || edge(7)) this.actions.push({ type: 'attack', mode: 'auto' });
      if (edge(1) || (edge(5) && rm < 0.25)) this.actions.push({ type: 'super', mode: 'auto' });
    }
    if (edge(9)) this.onPause?.();
    this.prev = p.buttons.map((b) => b.pressed);
    return p;
  }
  getMove() {
    const p = this.poll();
    if (!p) return { x: 0, y: 0 };
    let x = p.axes[0] || 0, y = p.axes[1] || 0;
    // 十字键
    if (p.buttons[14]?.pressed) x = -1; if (p.buttons[15]?.pressed) x = 1;
    if (p.buttons[12]?.pressed) y = -1; if (p.buttons[13]?.pressed) y = 1;
    const m = Math.hypot(x, y);
    if (m < 0.22) return { x: 0, y: 0 };
    return { x: x / m, y: y / m };
  }
  consumeActions() { const a = this.actions; this.actions = []; return a; }
  getAim() { return this.aim; }
  cancelAll() { this.actions = []; this.aim = null; }
}

/** 把多个设备合成一个（例如 键鼠 + 手柄 同时可用） */
export class CompositeDevice {
  constructor(devices) { this.devices = devices; }
  set enabled(v) { for (const d of this.devices) d.enabled = v; }
  get enabled() { return this.devices.some((d) => d.enabled); }
  getMove() {
    let best = { x: 0, y: 0 };
    for (const d of this.devices) { const m = d.getMove(); if (m.x || m.y) best = m; }
    return best;
  }
  consumeActions() { return this.devices.flatMap((d) => d.consumeActions()); }
  getAim() { for (const d of this.devices) { const a = d.getAim(); if (a && !a.faint) return a; } for (const d of this.devices) { const a = d.getAim(); if (a) return a; } return null; }
  cancelAll() { for (const d of this.devices) d.cancelAll(); }
}
