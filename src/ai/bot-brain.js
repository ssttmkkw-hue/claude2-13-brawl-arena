// 电脑 AI：只读取“本队可见”的信息，输出与人类玩家完全相同格式的命令。
// 模式相关目标由 mode.aiGoal 提供；这里负责通用的寻路、走位、开火、放大招。
import { createRng, norm, angleDiff } from '../core/math.js';
import { findPath } from '../world/pathfinding.js';

// dodge：发现来袭子弹后横移躲避的概率；bushCheck：朝“刚消失在草丛里的敌人”开枪试探；lurk：近战角色蹲草埋伏的倾向
export const DIFFICULTY = {
  easy:   { react: 0.6,  aimError: 0.22, lead: 0.0, shotGap: [0.7, 1.3], retreatHp: 0.2,  superDelay: 1.5, dodge: 0.0,  bushCheck: 0.0, lurk: 0.0, focus: 0.5 },
  normal: { react: 0.35, aimError: 0.1,  lead: 0.5, shotGap: [0.35, 0.8], retreatHp: 0.3, superDelay: 0.6, dodge: 0.45, bushCheck: 0.5, lurk: 0.35, focus: 1.5 },
  hard:   { react: 0.18, aimError: 0.04, lead: 0.9, shotGap: [0.2, 0.45], retreatHp: 0.35, superDelay: 0.2, dodge: 0.8,  bushCheck: 0.9, lurk: 0.5, focus: 2.5 },
};

export class BotBrain {
  constructor(fighter, { difficulty = 'normal', seed = 1, blackboard = null } = {}) {
    this.bb = blackboard; // 同队共享：bb.targets: Map<自己id, 目标id>
    this.lastSeen = new Map(); // 敌人最后可见位置 id -> {x,y,t}
    this.dodgeT = 0; this.dodgeDir = null; this.dodgeChecked = new Set(); this.bushShotT = 0;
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
    for (const e of enemies) this.lastSeen.set(e.id, { x: e.x, y: e.y, t: game.time });
    // 队友正在打的目标加分（集火）
    const focused = new Map();
    if (this.bb) for (const [id, tid] of this.bb.targets) if (id !== f.id && tid != null) focused.set(tid, (focused.get(tid) || 0) + 1);
    let target = null, tScore = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - f.x, e.y - f.y);
      const s = d - (1 - e.hp / e.maxHp) * 2.5 + (game.map.lineOfShot(f.x, f.y, e.x, e.y) ? 0 : 3) - (focused.get(e.id) || 0) * this.d.focus + (e.gems || 0) * -0.3;
      if (s < tScore) { tScore = s; target = e; }
    }
    // 太远的敌人先不管；模式可调整“主动交战距离”（如荒野求生前期先发育）
    const engage = game.mode.aiEngageRange?.(game, f, atk) ?? atk.range + 4;
    if (target && Math.hypot(target.x - f.x, target.y - f.y) > engage) target = null;
    // 混战：不主动远距离追打血比自己厚的人（让荒野求生节奏更像“发育 → 决战”）
    if (target && game.mode.ffa && Math.hypot(target.x - f.x, target.y - f.y) > atk.range + 0.5 && target.hp > f.hp && f.lastHurt < game.time - 2) target = null;
    this.bb?.targets.set(f.id, target ? target.id : null);
    this.bushShotT -= dt; this.dodgeT -= dt;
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

    if (!target && !cmd.attack) {
      // ---- 草丛试探：敌人刚钻进附近草丛 → 朝最后位置开一枪 ----
      for (const [id, ls] of this.lastSeen) {
        const e = game.fighterById(id);
        if (!e || !e.alive || game.time - ls.t > 2.5) { this.lastSeen.delete(id); continue; }
        if (e.vis[f.team]) continue;
        if (!game.map.isBushAt(ls.x, ls.y)) continue;
        const d = Math.hypot(ls.x - f.x, ls.y - f.y);
        if (d < atk.range * 0.95 && f.ammo >= 2 && this.bushShotT <= 0 && f.cooldown <= 0 && (isLob || game.map.lineOfShot(f.x, f.y, ls.x, ls.y))) {
          this.bushShotT = 1.4;
          if (this.rng.next() < this.d.bushCheck) { cmd.attack = { x: ls.x - f.x, y: ls.y - f.y }; break; }
        }
      }
      // ---- 蹲草埋伏：近距离角色在没有敌情、目标不紧急时，躲进目标附近的草丛等人 ----
      const pref = f.hero.ai?.preferredRange ?? atk.range * 0.7;
      const mem = this.memory;
      if (pref < 4.5 && goal.priority <= 1 && hpFrac > 0.5) {
        if (!mem.lurk && (mem.lurkCheck ?? 0) < game.time) {
          mem.lurkCheck = game.time + 4;
          if (this.rng.next() < this.d.lurk) {
            const b = this.findBushNear(game, goal.x, goal.y, 4);
            if (b) mem.lurk = { ...b, until: game.time + this.rng.range(5, 10) };
          }
        }
        if (mem.lurk) { if (game.time > mem.lurk.until) mem.lurk = null; else moveTo = mem.lurk; }
      } else mem.lurk = null;
    } else if (target) this.memory.lurk = null;

    // ---- 移动 ----
    let mv = combatMove ? this.avoidWalls(game, combatMove) : this.steer(game, moveTo);
    // ---- 躲子弹：预测来袭子弹的最近点，横移 ----
    const dodge = this.dodgeVector(game);
    if (dodge) mv = this.avoidWalls(game, { x: dodge.x * 1.0 + mv.x * 0.25, y: dodge.y * 1.0 + mv.y * 0.25 });
    // 卡住检测
    const moved = Math.hypot(f.x - this.lastPos.x, f.y - this.lastPos.y);
    this.lastPos = { x: f.x, y: f.y };
    if ((mv.x || mv.y) && moved < 0.2 * f.hero.speed * dt) this.stuckT += dt; else this.stuckT = 0;
    if (this.stuckT > 0.5) { this.jiggle = { a: this.rng.range(0, Math.PI * 2), t: 0.4 }; this.stuckT = 0; this.path = null; }
    if (this.jiggle) { mv = { x: Math.cos(this.jiggle.a), y: Math.sin(this.jiggle.a) }; this.jiggle.t -= dt; if (this.jiggle.t <= 0) this.jiggle = null; }
    cmd.mx = mv.x; cmd.my = mv.y;
    game.mode.aiPost?.(game, f, cmd, this); // 模式最后修正（例如带球时改为射门）
    return cmd;
  }

  /** 来袭子弹 → 躲避方向（只考虑本队能看到的子弹；按难度概率决定是否反应，每颗子弹只判一次） */
  dodgeVector(game) {
    const f = this.f;
    if (this.dodgeT > 0 && this.dodgeDir) return this.dodgeDir;
    this.dodgeDir = null;
    if (!this.d.dodge) return null;
    for (const p of game.projectiles) {
      if (p.team === f.team) continue;
      if (p.lob) {
        if (Math.hypot(p.tx - f.x, p.ty - f.y) > p.splash + f.r) continue;
        if (this.dodgeChecked.has(p.id)) continue;
        this.dodgeChecked.add(p.id);
        if (this.rng.next() > this.d.dodge) continue;
        const n = norm(f.x - p.tx, f.y - p.ty);
        this.dodgeDir = n.l ? { x: n.x, y: n.y } : { x: 1, y: 0 };
        this.dodgeT = 0.45; return this.dodgeDir;
      }
      const sp = Math.hypot(p.vx, p.vy); if (!sp) continue;
      const rx = f.x - p.x, ry = f.y - p.y;
      const along = (rx * p.vx + ry * p.vy) / sp;      // 子弹前方距离
      if (along < 0 || along > 5 || along / sp > 0.6) continue;
      const perp = (rx * p.vy - ry * p.vx) / sp;        // 横向偏离
      if (Math.abs(perp) > f.r + p.radius + 0.25) continue;
      if (this.dodgeChecked.has(p.id)) continue;
      this.dodgeChecked.add(p.id);
      if (this.rng.next() > this.d.dodge) continue;
      const side = perp >= 0 ? 1 : -1;                  // 往已经偏的那一侧躲
      this.dodgeDir = { x: (p.vy / sp) * side, y: (-p.vx / sp) * side };
      this.dodgeT = 0.35; return this.dodgeDir;
    }
    if (this.dodgeChecked.size > 200) this.dodgeChecked.clear();
    return null;
  }

  findBushNear(game, x, y, rad) {
    const map = game.map, f = this.f;
    let best = null, bd = Infinity;
    for (let r = Math.floor(y - rad); r <= y + rad; r++) for (let c = Math.floor(x - rad); c <= x + rad; c++) {
      if (!map.typeAt(c, r).bush) continue;
      const d = Math.hypot(c + 0.5 - x, r + 0.5 - y) + Math.hypot(c + 0.5 - f.x, r + 0.5 - f.y) * 0.3;
      if (d < bd) { bd = d; best = { x: c + 0.5, y: r + 0.5 }; }
    }
    return best;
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
