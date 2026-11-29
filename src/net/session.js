// 会话层（网络同步的接缝）。上层（main.js）只和 Session 打交道：
//   session.addController(ctrl)  session.update(frameDt)  session.game  session.drainEvents()
// LocalSession：本地运行 sim（单机 / 本地多人）。
// 未来 RemoteSession：把本地命令发给权威服务器，收快照做插值/预测 —— 接口保持一致即可替换。
import { SIM_STEP } from '../sim/game.js';

export class LocalSession {
  constructor(game) {
    this.game = game;
    this.controllers = [];
    this.acc = 0;
    this.commands = new Map();
    this.recorder = null; // 可挂录像器：{record(tick, commands)}
  }
  addController(c) { this.controllers.push(c); return c; }
  /** 按真实帧时间推进，内部以固定步长 tick；返回插值系数 alpha */
  update(frameDt) {
    this.acc += Math.min(frameDt, 0.1);
    while (this.acc >= SIM_STEP) {
      this.tick(SIM_STEP);
      this.acc -= SIM_STEP;
    }
    return this.acc / SIM_STEP;
  }
  tick(dt) {
    this.commands.clear();
    for (const c of this.controllers) this.commands.set(c.fighterId, c.getCommand(this.game, dt));
    this.recorder?.record(this.game.tick, this.commands);
    this.game.step(dt, this.commands);
  }
  resetAccumulator() { this.acc = 0; }
  drainEvents() { return this.game.drainEvents(); }
}
