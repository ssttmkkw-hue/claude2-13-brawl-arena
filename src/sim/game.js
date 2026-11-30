// 核心模拟：纯逻辑、无 DOM、固定步长、命令驱动。可在浏览器或 Node（权威服务器）中运行。
// 输入只有 commands: Map<fighterId, {mx,my,attack,super}>；输出为状态 + 事件队列。
import { createRng } from '../core/math.js';
import { HEROES } from '../data/heroes.js';
import { RULES, NO_COMMAND } from './rules.js';
import { tryAttack, trySuper, updateBurst, updateDash, updateProjectiles, applyDamage } from './attacks.js';
import { updateVisibility } from './visibility.js';

export const SIM_STEP = 1 / 60;

/** 当前移动速度（格/秒）：眩晕为 0，减速按倍率。联网客户端预测也用它，保证与服务器一致 */
export function fighterSpeed(f, time) {
  if (f.stunUntil > time) return 0;
  return f.hero.speed * (f.slowUntil > time ? f.slowMul : 1);
}
/** 移动输入归一化（摇杆斜推不超过 1） */
export function clampMove(mx = 0, my = 0) {
  const l = Math.hypot(mx, my);
  return l > 1 ? { x: mx / l, y: my / l } : { x: mx, y: my };
}

export class Game {
  /**
   * @param {object} o
   * @param {{map, markers}} o.world  map-loader 的结果
   * @param {object} o.mode            模式插件（见 src/modes）
   * @param {Array} o.roster           [{name, heroId, team, isBot, spawnIndex}]
   */
  constructor({ world, mode, roster, seed = 1, heroes = HEROES }) {
    this.map = world.map; this.markers = world.markers; this.mapName = world.name;
    this.mode = mode; this.heroes = heroes;
    this.rng = createRng(seed);
    this.time = 0; this.tick = 0; this.nextId = 1;
    this.fighters = []; this.projectiles = []; this.props = []; this.pickups = [];
    this.events = []; this.result = null; this.paused = false;
    this.modeState = {};
    for (const r of roster) this.addFighter(r);
    this.teams = [...new Set(this.fighters.map((f) => f.team))];
    mode.setup?.(this);
    for (const f of this.fighters) this.placeAtSpawn(f);
    updateVisibility(this);
  }

  id() { return this.nextId++; }
  emit(type, data = {}) { this.events.push({ type, t: this.time, ...data }); }
  drainEvents() { const e = this.events; this.events = []; return e; }
  fighterById(id) { return this.fighters.find((f) => f.id === id); }
  canSee(team, e) { return e.team === team || !!e.vis[team]; }

  addFighter({ name, heroId, team, isBot = false, spawnIndex = 0 }) {
    const hero = this.heroes[heroId];
    if (!hero) throw new Error(`未知角色 ${heroId}`);
    const f = {
      id: this.id(), kind: 'fighter', name, heroId, hero, team, isBot, spawnIndex,
      x: 0, y: 0, px: 0, py: 0, r: hero.radius,
      hp: hero.hp, maxHp: hero.hp, ammo: hero.ammo.max, superCharge: 0,
      cooldown: 0, burst: null, dash: null, alive: true, respawnAt: null,
      gems: 0, cubes: 0, facing: -Math.PI / 2, aimTimer: 0, moving: false,
      lastHurt: -99, lastAttack: -99, reveal: 0, inBush: false, vis: {},
      kills: 0, deaths: 0, damageDealt: 0, rank: null, poisoned: false,
      slowUntil: 0, slowMul: 1, stunUntil: 0, cloakUntil: 0, // 状态效果（到期时间，秒）
    };
    this.fighters.push(f);
    return f;
  }
  addProp(p) {
    const prop = { id: this.id(), dead: false, team: -1, ...p };
    this.props.push(prop);
    this.emit('propSpawn', { id: prop.id, kind: prop.kind, x: prop.x, y: prop.y });
    return prop;
  }
  addPickup(kind, x, y, vx = 0, vy = 0) {
    const p = { id: this.id(), kind, x, y, vx, vy, age: 0 };
    this.pickups.push(p);
    return p;
  }

  spawnPoint(f) {
    const custom = this.mode.spawnPoint?.(this, f);
    if (custom) return custom;
    const list = f.team === 0 ? this.markers.spawnA : f.team === 1 ? this.markers.spawnB : this.markers.spawn;
    return list[f.spawnIndex % list.length];
  }
  placeAtSpawn(f) {
    const p = this.spawnPoint(f);
    f.x = f.px = p.x; f.y = f.py = p.y;
    f.facing = f.y > this.map.h / 2 ? -Math.PI / 2 : Math.PI / 2;
  }
  respawn(f) {
    this.placeAtSpawn(f);
    Object.assign(f, { alive: true, hp: f.maxHp, ammo: f.hero.ammo.max, respawnAt: null, lastHurt: -99, dash: null, burst: null, reveal: 0, slowUntil: 0, stunUntil: 0, cloakUntil: 0 });
    this.emit('respawn', { id: f.id, x: f.x, y: f.y });
  }

  killFighter(f, killer) {
    f.alive = false; f.hp = 0; f.deaths++; f.dash = null; f.burst = null;
    const rt = this.mode.respawnTime;
    f.respawnAt = rt == null ? null : this.time + rt;
    if (killer && killer.kind === 'fighter' && killer !== f) killer.kills++;
    this.emit('death', { id: f.id, x: f.x, y: f.y, by: killer?.id, team: f.team });
    this.mode.onDeath?.(this, f, killer);
  }
  destroyProp(p, by) {
    p.dead = true;
    this.emit('propDestroyed', { id: p.id, kind: p.kind, x: p.x, y: p.y });
    this.mode.onPropDestroyed?.(this, p, by);
  }
  endMatch(result) {
    if (this.result) return;
    this.result = { ...result, time: this.time };
    this.emit('matchEnd', this.result);
  }

  /** 推进一个固定步长 */
  step(dt, commands) {
    if (this.result) { this.time += dt; return; }
    this.tick++; this.time += dt;
    for (const f of this.fighters) { f.px = f.x; f.py = f.y; }
    for (const p of this.projectiles) { p.px = p.x; p.py = p.y; }
    for (const f of this.fighters) {
      if (!f.alive) {
        if (f.respawnAt != null && this.time >= f.respawnAt) this.respawn(f);
        continue;
      }
      this.updateFighter(f, commands?.get(f.id) || NO_COMMAND, dt);
    }
    updateProjectiles(this, dt);
    this.updateProps(dt);
    this.updatePickups(dt);
    updateVisibility(this);
    this.mode.update?.(this, dt);
  }

  updateFighter(f, cmd, dt) {
    const h = f.hero;
    f.cooldown = Math.max(0, f.cooldown - dt);
    f.reveal = Math.max(0, f.reveal - dt);
    f.aimTimer = Math.max(0, f.aimTimer - dt);
    if (f.ammo < h.ammo.max) f.ammo = Math.min(h.ammo.max, f.ammo + dt / h.ammo.reload);
    const idle = this.time - Math.max(f.lastHurt, f.lastAttack);
    if (idle >= RULES.regenDelay && f.hp < f.maxHp && !f.poisoned) {
      f.hp = Math.min(f.maxHp, f.hp + f.maxHp * RULES.regenRate * dt);
    }
    if (f.dash) { updateDash(this, f, dt); f.moving = true; return; }
    if (f.stunUntil > this.time) { f.moving = false; return; } // 眩晕：不能移动/出手
    let mx = cmd.mx || 0, my = cmd.my || 0;
    const l = Math.hypot(mx, my);
    if (l > 1) { mx /= l; my /= l; }
    f.moving = l > 0.05;
    if (f.moving) {
      const sp = fighterSpeed(f, this.time);
      const res = this.map.moveCircle(f.x, f.y, f.r, mx * sp * dt, my * sp * dt);
      f.x = res.x; f.y = res.y;
      if (f.aimTimer <= 0) f.facing = Math.atan2(my, mx);
    }
    if (f.burst) updateBurst(this, f, dt);
    // 模式可以拦截出手（例如带球时攻击键 = 射门）
    if (cmd.attack && !this.mode.interceptAction?.(this, f, 'attack', cmd.attack)) tryAttack(this, f, cmd.attack);
    if (cmd.super && !this.mode.interceptAction?.(this, f, 'super', cmd.super)) trySuper(this, f, cmd.super);
  }

  updateProps(dt) {
    for (const p of this.props) {
      if (p.dead) continue;
      if (p.ttl != null) { p.ttl -= dt; if (p.ttl <= 0) { p.dead = true; this.emit('propExpire', { id: p.id, x: p.x, y: p.y }); continue; } }
      if (p.heal) {
        for (const f of this.fighters) {
          if (f.alive && f.team === p.team && Math.hypot(f.x - p.x, f.y - p.y) <= p.auraRadius) {
            f.hp = Math.min(f.maxHp, f.hp + p.heal * dt);
          }
        }
      }
    }
    this.props = this.props.filter((p) => !p.dead);
  }

  updatePickups(dt) {
    for (const p of this.pickups) {
      p.age += dt;
      if (p.vx || p.vy) {
        const r = this.map.moveCircle(p.x, p.y, 0.2, p.vx * dt, p.vy * dt);
        p.x = r.x; p.y = r.y;
        const damp = Math.pow(0.02, dt);
        p.vx *= damp; p.vy *= damp;
        if (Math.abs(p.vx) + Math.abs(p.vy) < 0.05) p.vx = p.vy = 0;
      }
      if (p.age < 0.35) continue;
      for (const f of this.fighters) {
        if (!f.alive || Math.hypot(f.x - p.x, f.y - p.y) > RULES.pickupRadius) continue;
        if (this.mode.onPickup?.(this, f, p) === false) continue;
        p.taken = true;
        this.emit('pickup', { id: f.id, kind: p.kind, x: p.x, y: p.y });
        break;
      }
    }
    this.pickups = this.pickups.filter((p) => !p.taken);
  }

  /** 环境伤害（毒圈等） */
  hurt(f, amount, src = null) { applyDamage(this, f, amount, src); }

  /**
   * 用快照覆盖本地状态（联网客户端的“镜像 Game”：不跑规则，只承载服务器状态供渲染/HUD 读取）。
   * mapChanges 为增量（服务器只发上次之后的新变化）。
   */
  applySnapshot(s) {
    this.tick = s.tick; this.time = s.time; this.result = s.result;
    if (s.modeState) this.modeState = s.modeState;
    const byId = new Map(this.fighters.map((f) => [f.id, f]));
    for (const sf of s.fighters) {
      const f = byId.get(sf.id);
      if (!f) continue;
      const { dashing, dashH, hidden, ...rest } = sf;
      if (hidden) { f.vis = rest.vis || f.vis; f.alive = rest.alive; continue; } // 对本队不可见：不下发坐标（防透视）
      Object.assign(f, rest);
      f.dash = dashing ? { h: dashH || 0 } : null;
    }
    this.projectiles = s.projectiles;
    this.props = s.props;
    this.pickups = s.pickups;
    for (const ch of s.mapChanges || []) this.map.setTile(ch.c, ch.r, ch.id);
  }

  /** 可序列化快照（联网同步 / 回放 / 调试） */
  snapshot() {
    return {
      tick: this.tick, time: this.time, result: this.result, modeState: this.mode.serialize?.(this) ?? this.modeState,
      fighters: this.fighters.map(({ hero, vis, dash, burst, ...f }) => ({ ...f, vis: { ...vis }, dashing: !!dash, dashH: dash?.h || 0 })),
      projectiles: this.projectiles.map(({ hit, ...p }) => p),
      props: this.props.map((p) => ({ ...p })),
      pickups: this.pickups.map((p) => ({ ...p })),
      mapChanges: this.map.changes.slice(),
    };
  }
}
