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

export class RemoteController {
  constructor(fighterId) { this.fighterId = fighterId; this.latest = { mx: 0, my: 0 }; this.queue = []; }
  push(cmd) { this.latest = { mx: cmd.mx, my: cmd.my }; if (cmd.attack || cmd.super) this.queue.push(cmd); }
  getCommand() {
    const one = this.queue.shift();
    return { ...this.latest, attack: one?.attack || null, super: one?.super || null };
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
