// 联网客户端会话：与 LocalSession 接口一致（addController / update / drainEvents / game / resetAccumulator）。
//  - “镜像 Game”：用服务器给的 modeId + roster + seed 构造同一个 Game，但不跑规则，只承载快照。
//  - 其他单位：快照插值（渲染时间 = 服务器时间 - INTERP_DELAY），复用渲染层的 px/py + alpha 插值。
//  - 自己：本地移动预测 + 按 ack 序号重放未确认的输入（服务器每 tick 消费一条输入）。
import { SIM_STEP, fighterSpeed, clampMove } from '../sim/game.js';
import { buildGame } from '../match.js';
import { MSG, encodeCommand } from './protocol.js';

const INTERP_DELAY = 0.1;  // 秒

export class RemoteSession {
  /** @param transport {send, onMessage}  @param start 服务器 START 消息 */
  constructor(transport, start) {
    this.transport = transport;
    this.game = buildGame(start.modeId, start.roster, start.seed);
    this.game.drainEvents();
    this.fighterId = start.fighterId;
    this.controllers = [];
    this.acc = 0; this.seq = 0; this.pending = [];
    this.snaps = [];            // [{time, state}]
    this.events = [];
    this.serverTime = 0; this.clock = null; // 估计的“当前服务器时间”
    this.pred = null;           // 自己的预测位置 {x,y}
    this.ended = false;
    this.off = transport.onMessage((m) => this.onMessage(m));
  }
  addController(c) { this.controllers.push(c); return c; }
  resetAccumulator() { this.acc = 0; }
  drainEvents() { const e = this.events; this.events = []; return e; }
  dispose() { this.disposed = true; }

  onMessage(m) {
    if (this.disposed) return;
    if (m.t === MSG.SNAPSHOT) {
      const st = m.state;
      // 地块变化是增量，收到即应用（不能跳过）
      for (const ch of st.mapChanges || []) this.game.map.setTile(ch.c, ch.r, ch.id);
      st.mapChanges = [];
      this.snaps.push({ time: st.time, state: st });
      if (this.snaps.length > 30) this.snaps.shift();
      const now = performance.now() / 1000;
      const est = st.time + 0; // 收到时刻对应的服务器时间
      if (this.clock == null) this.clock = { base: est, at: now };
      else {
        const cur = this.clock.base + (now - this.clock.at);
        const nb = cur + (est - cur) * 0.1; // 平滑校正，抵抗抖动
        this.clock = { base: Math.max(nb, est - 0.25), at: now };
      }
      this.events.push(...(m.events || []));
      this.reconcile(st, m.ack);
    } else if (m.t === MSG.END) {
      this.ended = true;
      if (!this.game.result) this.game.result = m.result;
    }
  }

  reconcile(st, ack) {
    const sf = st.fighters.find((f) => f.id === this.fighterId);
    if (!sf || sf.hidden) return;
    this.pending = this.pending.filter((p) => p.seq > ack);
    if (!sf.alive || sf.dashing) { this.pred = null; return; }
    const me = this.game.fighterById(this.fighterId);
    let x = sf.x, y = sf.y;
    for (const p of this.pending) {
      const v = clampMove(p.mx, p.my), sp = fighterSpeed(me, this.game.time);
      const r = this.game.map.moveCircle(x, y, me.r, v.x * sp * SIM_STEP, v.y * sp * SIM_STEP);
      x = r.x; y = r.y;
    }
    // 误差小时平滑吸收，避免抖动；误差大（被击退等）直接对齐
    if (this.pred && Math.hypot(this.pred.x - x, this.pred.y - y) < 0.6) { this.pred.x += (x - this.pred.x) * 0.35; this.pred.y += (y - this.pred.y) * 0.35; }
    else this.pred = { x, y };
  }

  update(frameDt) {
    const g = this.game;
    this.acc += Math.min(frameDt, 0.1);
    while (this.acc >= SIM_STEP) {
      this.acc -= SIM_STEP;
      for (const c of this.controllers) {
        const cmd = c.getCommand(g, SIM_STEP);
        this.lastCmd = cmd;
        this.seq++;
        this.transport.send({ t: MSG.INPUT, seq: this.seq, cmd: encodeCommand(cmd) });
        this.pending.push({ seq: this.seq, mx: cmd.mx, my: cmd.my });
        if (this.pending.length > 120) this.pending.shift();
        const me = g.fighterById(this.fighterId);
        if (this.pred && me && me.alive) {
          const v = clampMove(cmd.mx, cmd.my), sp = fighterSpeed(me, g.time);
          const r = g.map.moveCircle(this.pred.x, this.pred.y, me.r, v.x * sp * SIM_STEP, v.y * sp * SIM_STEP);
          this.pred.x = r.x; this.pred.y = r.y;
          if ((cmd.mx || cmd.my) && me.aimTimer <= 0) me.facing = Math.atan2(cmd.my, cmd.mx);
          me.moving = !!(cmd.mx || cmd.my);
        }
      }
    }
    return this.interpolate();
  }

  interpolate() {
    if (!this.snaps.length || !this.clock) return 1;
    const now = performance.now() / 1000;
    const rt = this.clock.base + (now - this.clock.at) - INTERP_DELAY;
    let i = this.snaps.length - 1;
    while (i > 0 && this.snaps[i - 1].time > rt) i--;
    const s1 = this.snaps[i], s0 = this.snaps[Math.max(0, i - 1)];
    // 丢弃过旧快照
    if (i > 2) this.snaps.splice(0, i - 2);
    this.game.applySnapshot(s1.state);
    const prev = new Map(s0.state.fighters.map((f) => [f.id, f]));
    for (const f of this.game.fighters) {
      const p = prev.get(f.id);
      if (p && !p.hidden && s0 !== s1 && Math.hypot(p.x - f.x, p.y - f.y) < 3) { f.px = p.x; f.py = p.y; } else { f.px = f.x; f.py = f.y; }
    }
    const prevP = new Map(s0.state.projectiles.map((p) => [p.id, p]));
    for (const p of this.game.projectiles) { const q = prevP.get(p.id); if (q && s0 !== s1) { p.px = q.x; p.py = q.y; } else { p.px = p.x; p.py = p.y; } }
    const me = this.game.fighterById(this.fighterId);
    if (me && me.alive && this.pred) {
      me.x = me.px = this.pred.x; me.y = me.py = this.pred.y;
      const c = this.lastCmd;
      me.moving = !!(c && (c.mx || c.my));
      if (me.moving && me.aimTimer <= 0) me.facing = Math.atan2(c.my, c.mx);
    } // 冲刺/死亡时 pred 为空：直接跟随服务器
    const span = s1.time - s0.time;
    return span > 0 ? Math.max(0, Math.min(1, (rt - s0.time) / span)) : 1;
  }
}
