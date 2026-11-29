// 电脑 AI：只读取“本队可见”的信息，输出与人类玩家完全相同格式的命令。
// 模式相关目标由 mode.aiGoal 提供；这里负责通用的寻路、走位、开火、放大招。
import { createRng, norm, angleDiff } from '../core/math.js';
import { findPath } from '../world/pathfinding.js';

export const DIFFICULTY = {
  easy:   { react: 0.6,  aimError: 0.22, lead: 0.0, shotGap: [0.7, 1.3], retreatHp: 0.2,  superDelay: 1.5 },
  normal: { react: 0.35, aimError: 0.1,  lead: 0.5, shotGap: [0.35, 0.8], retreatHp: 0.3, superDelay: 0.6 },
  hard:   { react: 0.18, aimError: 0.04, lead: 0.9, shotGap: [0.2, 0.45], retreatHp: 0.35, superDelay: 0.2 },
};

export class BotBrain {
  constructor(fighter, { difficulty = 'normal', seed = 1 } = {}) {
    this.f = fighter;
    this.d = DIFFICULTY[difficulty] || DIFFICULTY.normal;
    this.rng = createRng(seed * 7919 + fighter.id * 104729);
    this.path = null; this.pathGoal = null; this.repath = 0; this.mapVersion = -1;
    this.strafe = 1; this.strafeT = 0; this.shotT = 0; this.seenSince = new Map();
    this.stuckT = 0; this.lastPos = { x: 0, y: 0 }; this.jiggle = null; this.superHold = 0;
    this.memory = {};
  }

  think(game, dt) {
    const f = this.f;
    const cmd = { mx: 0, my: 0, attack: null, super: null };
    if (!f.alive || game.result) { this.path = null; return cmd; }
    const atk = f.hero.attack, sup = f.hero.super;
    const isLob = atk.kind === 'lob';
    this.shotT -= dt; this.strafeT -= dt; this.repath -= dt;

    // ---- 感知：只看本队可见的敌人 ----
    const enemies = game.fighters.filter((e) => e.alive && e.team !== f.team && e.vis[f.team]);
    for (const id of [...this.seenSince.keys()]) if (!enemies.some((e) => e.id === id)) this.seenSince.delete(id);
    for (const e of enemies) if (!this.seenSince.has(e.id)) this.seenSince.set(e.id, game.time);
    let target = null, tScore = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - f.x, e.y - f.y);
      const s = d - (1 - e.hp / e.maxHp) * 2.5 + (game.map.lineOfShot(f.x, f.y, e.x, e.y) ? 0 : 3);
      if (s < tScore) { tScore = s; target = e; }
    }
    if (target && Math.hypot(target.x - f.x, target.y - f.y) > atk.range + 4) target = null; // 太远的敌人先不管
    const goal = game.mode.aiGoal?.(game, f, this) || { x: game.map.w / 2, y: game.map.h / 2, priority: 0 };
    const hpFrac = f.hp / f.maxHp;
    let moveTo = { x: goal.x, y: goal.y };
    let combatMove = null;

    if (target) {
      const d = Math.hypot(target.x - f.x, target.y - f.y);
      const los = game.map.lineOfShot(f.x, f.y, target.x, target.y);
      const pref = f.hero.ai?.preferredRange ?? atk.range * 0.7;
      const engaged = d < atk.range + 3;
      const retreat = hpFrac < this.d.retreatHp && target.hp / target.maxHp > 0.3 && d < atk.range + 2;
      if (retreat || goal.priority >= 3) {
        if (retreat) { const away = norm(f.x - target.x, f.y - target.y); moveTo = this.retreatPoint(game, away); }
      } else if (engaged || goal.priority === 0) {
        const n = norm(target.x - f.x, target.y - f.y);
        if (this.strafeT <= 0) { this.strafe = this.rng.next() < 0.5 ? -1 : 1; this.strafeT = this.rng.range(0.6, 1.5); }
        if (!los && !isLob) moveTo = { x: target.x, y: target.y };
        else {
          let fwd = d > pref + 0.6 ? 1 : d < pref - 1 ? -0.8 : 0;
          combatMove = { x: n.x * fwd - n.y * this.strafe * 0.8, y: n.y * fwd + n.x * this.strafe * 0.8 };
        }
      }
      // ---- 开火 ----
      const reacted = game.time - (this.seenSince.get(target.id) ?? game.time) >= this.d.react;
      if (reacted && d <= atk.range * 0.97 + target.r && f.ammo >= 1 && f.cooldown <= 0 && this.shotT <= 0 && (los || isLob)) {
        cmd.attack = this.aimAt(f, target, atk, d);
        this.shotT = this.rng.range(...this.d.shotGap);
      }
      // ---- 超级技能 ----
      if (f.superCharge >= 1) {
        this.superHold += dt;
        if (this.superHold >= this.d.superDelay) {
          const sRange = sup.range || 4;
          if (sup.kind === 'deploy') {
            if (d < atk.range + 1 && (hpFrac < 0.75 || this.alliesHurt(game))) cmd.super = { auto: true };
          } else if (d <= sRange * 0.95 && (los || sup.kind === 'lob' || sup.pierce || sup.leap)) {
            cmd.super = this.aimAt(f, target, sup, d);
          }
          if (cmd.super) this.superHold = 0;
        }
      }
    } else if (goal.prop) {
      // 攻击能量箱等道具
      const p = goal.prop;
      const d = Math.hypot(p.x - f.x, p.y - f.y);
      if (d < atk.range * 0.9 && f.ammo >= 1.5 && this.shotT <= 0 && (isLob || game.map.lineOfShot(f.x, f.y, p.x, p.y))) {
        cmd.attack = { x: p.x - f.x, y: p.y - f.y };
        this.shotT = this.rng.range(...this.d.shotGap);
        moveTo = { x: f.x, y: f.y };
        combatMove = { x: 0, y: 0 };
      }
    }

    // ---- 移动 ----
    let mv = combatMove ? this.avoidWalls(game, combatMove) : this.steer(game, moveTo);
    // 卡住检测
    const moved = Math.hypot(f.x - this.lastPos.x, f.y - this.lastPos.y);
    this.lastPos = { x: f.x, y: f.y };
    if ((mv.x || mv.y) && moved < 0.2 * f.hero.speed * dt) this.stuckT += dt; else this.stuckT = 0;
    if (this.stuckT > 0.5) { this.jiggle = { a: this.rng.range(0, Math.PI * 2), t: 0.4 }; this.stuckT = 0; this.path = null; }
    if (this.jiggle) { mv = { x: Math.cos(this.jiggle.a), y: Math.sin(this.jiggle.a) }; this.jiggle.t -= dt; if (this.jiggle.t <= 0) this.jiggle = null; }
    cmd.mx = mv.x; cmd.my = mv.y;
    return cmd;
  }

  aimAt(f, t, spec, d) {
    let tx = t.x, ty = t.y;
    if (spec.speed && t.px != null) {
      const vx = (t.x - t.px) * 60, vy = (t.y - t.py) * 60; // 每步位移 → 速度
      const tt = spec.kind === 'lob' ? spec.flight : d / spec.speed;
      tx += vx * tt * this.d.lead; ty += vy * tt * this.d.lead;
    } else if (spec.kind === 'lob' && t.px != null) {
      tx += (t.x - t.px) * 60 * spec.flight * this.d.lead; ty += (t.y - t.py) * 60 * spec.flight * this.d.lead;
    }
    const a = Math.atan2(ty - f.y, tx - f.x) + this.rng.range(-1, 1) * this.d.aimError;
    const l = Math.hypot(tx - f.x, ty - f.y);
    return { x: Math.cos(a) * l, y: Math.sin(a) * l };
  }

  alliesHurt(game) {
    return game.fighters.some((o) => o.alive && o.team === this.f.team && o !== this.f && o.hp / o.maxHp < 0.6 && Math.hypot(o.x - this.f.x, o.y - this.f.y) < 3);
  }

  retreatPoint(game, away) {
    const f = this.f;
    const home = game.mode.retreatPoint?.(game, f);
    if (home) return home;
    const list = f.team === 0 ? game.markers.spawnA : f.team === 1 ? game.markers.spawnB : null;
    if (list && list.length) return list[f.spawnIndex % list.length];
    return { x: f.x + away.x * 4, y: f.y + away.y * 4 };
  }

  avoidWalls(game, v) {
    const f = this.f;
    const n = norm(v.x, v.y);
    if (!n.l) return { x: 0, y: 0 };
    const probe = (a) => !game.map.circleOverlapsSolid(f.x + Math.cos(a) * 0.6, f.y + Math.sin(a) * 0.6, f.r);
    const base = Math.atan2(n.y, n.x);
    for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6]) {
      if (probe(base + off)) return { x: Math.cos(base + off) * Math.min(1, n.l), y: Math.sin(base + off) * Math.min(1, n.l) };
    }
    return { x: n.x, y: n.y };
  }

  /** 沿 A* 路径前进；能直线走过去就直接走 */
  steer(game, to) {
    const f = this.f, map = game.map;
    const d = Math.hypot(to.x - f.x, to.y - f.y);
    if (d < 0.35) return { x: 0, y: 0 };
    if (map.lineWalkable(f.x, f.y, to.x, to.y, f.r * 0.95)) { this.path = null; const n = norm(to.x - f.x, to.y - f.y); return { x: n.x, y: n.y }; }
    const goalMoved = !this.pathGoal || Math.hypot(this.pathGoal.x - to.x, this.pathGoal.y - to.y) > 1.2;
    if (!this.path || goalMoved || this.repath <= 0 || this.mapVersion !== map.version) {
      this.path = findPath(map, f.x, f.y, to.x, to.y);
      this.pathGoal = { ...to }; this.repath = 0.8; this.mapVersion = map.version;
    }
    if (!this.path || !this.path.length) { const n = norm(to.x - f.x, to.y - f.y); return { x: n.x, y: n.y }; }
    // 跳过已能直达的路点
    while (this.path.length > 1 && map.lineWalkable(f.x, f.y, this.path[1].x, this.path[1].y, f.r * 0.95)) this.path.shift();
    let wp = this.path[0];
    if (Math.hypot(wp.x - f.x, wp.y - f.y) < 0.3 && this.path.length > 1) { this.path.shift(); wp = this.path[0]; }
    const n = norm(wp.x - f.x, wp.y - f.y);
    return { x: n.x, y: n.y };
  }
}
export { angleDiff };
