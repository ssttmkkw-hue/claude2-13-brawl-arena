// 控制器：把“某种输入来源”统一转换成 sim 命令 {mx,my,attack,super}。
//  HumanController  —— 本地玩家（键鼠 / 触屏），依赖 input 层与相机
//  BotController    —— 电脑 AI
//  RemoteController —— 联网玩家（命令由网络层写入）
// 新的操控方式（手柄、本地双人分屏键位、回放）只需实现 getCommand(game, dt)。
import { BotBrain } from '../ai/bot-brain.js';
import { norm } from '../core/math.js';

export class BotController {
  constructor(fighter, opts) { this.fighterId = fighter.id; this.brain = new BotBrain(fighter, opts); }
  getCommand(game, dt) { return this.brain.think(game, dt); }
}

/**
 * 联网玩家：客户端每 tick 发一条带序号的命令；服务器每 tick 消费一条（保证客户端预测可按序号重放对齐）。
 * 队列为空时沿用上一条的移动；积压过多时丢弃旧的移动但保留其中的攻击/技能。
 */
export class RemoteController {
  constructor(fighterId) { this.fighterId = fighterId; this.last = { mx: 0, my: 0 }; this.queue = []; this.lastSeq = 0; }
  push(cmd, seq = this.lastSeq + 1) { if (seq > (this.queue.at(-1)?.seq ?? this.lastSeq)) this.queue.push({ ...cmd, seq }); }
  getCommand() {
    let pendAtk = null, pendSup = null;
    while (this.queue.length > 4) { const old = this.queue.shift(); pendAtk = old.attack || pendAtk; pendSup = old.super || pendSup; this.lastSeq = old.seq; }
    const one = this.queue.shift();
    if (!one) return { mx: this.last.mx, my: this.last.my, attack: pendAtk, super: pendSup };
    this.lastSeq = one.seq;
    this.last = { mx: one.mx, my: one.my };
    return { mx: one.mx, my: one.my, attack: one.attack || pendAtk, super: one.super || pendSup };
  }
}

export class HumanController {
  /**
   * @param {object} input   InputManager（见 src/input）
   * @param {object} camera  需要 screenToWorld(sx, sy)
   */
  constructor(fighterId, input, camera) {
    this.fighterId = fighterId; this.input = input; this.camera = camera;
    this.preview = null; // 供渲染层画瞄准指示
  }
  toWorldVec(game, f, a, spec) {
    if (!a || a.mode === 'auto') return { auto: true };
    if (a.mode === 'stick') {
      const n = norm(a.vx, a.vy);
      if (!n.l) return { auto: true };
      const range = spec.range || 1;
      const k = Math.min(1, n.l);
      return { x: n.x * range * k, y: n.y * range * k };
    }
    if (a.mode === 'point') {
      const w = this.camera.screenToWorld(a.sx, a.sy);
      const v = { x: w.x - f.x, y: w.y - f.y };
      return v.x || v.y ? v : { auto: true };
    }
    return { auto: true };
  }
  getCommand(game) {
    const f = game.fighterById(this.fighterId);
    const mv = this.input.getMove();
    const cmd = { mx: mv.x, my: mv.y, attack: null, super: null };
    if (!f) return cmd;
    for (const a of this.input.consumeActions()) {
      if (a.type === 'attack') cmd.attack = this.toWorldVec(game, f, a, f.hero.attack);
      else if (a.type === 'super') cmd.super = this.toWorldVec(game, f, a, f.hero.super);
    }
    const aim = this.input.getAim();
    if (aim && f.alive) {
      const spec = aim.type === 'super' ? f.hero.super : f.hero.attack;
      const v = this.toWorldVec(game, f, aim, spec);
      this.preview = v.auto ? null : { type: aim.type, x: v.x, y: v.y, faint: !!aim.faint };
    } else this.preview = null;
    return cmd;
  }
}
