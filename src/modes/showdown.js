// 荒野求生（单人 6 人混战）：击破能量箱获得能量块（+生命 +伤害），毒雾逐渐收缩，最后存活者获胜。
import { poisonRect, applyPoison, insideRect } from './shared.js';
import { RULES } from '../sim/rules.js';

const POISON_START = 25, POISON_FULL = 140;

export default {
  id: 'showdown', name: '荒野求生', short: '单人混战', map: 'dune_ring',
  desc: '6 人各自为战。打爆能量箱变强，躲开收缩的毒雾，活到最后！',
  teamSize: 1, teams: 6, respawnTime: null, ffa: true,

  setup(game) {
    game.modeState.aliveCount = game.fighters.length;
    for (const m of game.markers.powerBox) {
      game.addProp({ kind: 'powerBox', x: m.x, y: m.y, r: 0.48, hp: 4000, maxHp: 4000, targetable: true, team: -1 });
    }
  },
  spawnPoint(game, f) {
    const list = game.markers.spawn;
    return list[f.team % list.length];
  },
  update(game) {
    const rect = poisonRect(game, POISON_START, POISON_FULL, 2.5);
    game.modeState.rect = rect;
    applyPoison(game, rect, 1000);
  },
  onDeath(game, f) {
    const alive = game.fighters.filter((o) => o.alive);
    f.rank = alive.length + 1;
    game.modeState.aliveCount = alive.length;
    if (f.cubes > 0) {
      const n = Math.max(1, Math.ceil(f.cubes / 2));
      for (let i = 0; i < n; i++) game.addPickup('cube', f.x, f.y, game.rng.range(-2, 2), game.rng.range(-2, 2));
    }
    if (alive.length <= 1) {
      if (alive[0]) alive[0].rank = 1;
      game.endMatch({ winner: alive[0]?.team ?? null, reason: '最后的幸存者', ffa: true });
    }
  },
  onPropDestroyed(game, p) {
    if (p.kind === 'powerBox') game.addPickup('cube', p.x, p.y, 0, 0);
  },
  onPickup(game, f, p) {
    if (p.kind !== 'cube') return false;
    f.cubes++;
    f.maxHp += RULES.cubeHp; f.hp += RULES.cubeHp;
  },
  hud(game, localTeam) {
    const me = game.fighters.find((f) => f.team === localTeam);
    const rect = game.modeState.rect;
    return {
      kind: 'showdown', alive: game.fighters.filter((f) => f.alive).length, cubes: me?.cubes ?? 0,
      poisonIn: rect && !rect.active ? Math.ceil(POISON_START - game.time) : 0,
    };
  },
  poison(game) { return game.modeState.rect; },
  /** AI 主动交战距离：前期（毒雾出现前后一段时间）以拆箱发育为主，只在被打或贴脸时还手 */
  aiEngageRange(game, f, atk) {
    const provoked = game.time - f.lastHurt < 3;
    if (game.time < POISON_START + 20 && !provoked) return atk.range * 0.6;
    return provoked ? atk.range + 3 : atk.range + 1.5;
  },
  aiGoal(game, f, brain) {
    const rect = game.modeState.rect;
    const cx = game.map.w / 2, cy = game.map.h / 2;
    if (rect && rect.active && !insideRect(rect, f.x, f.y, 1.5)) return { x: cx, y: cy, priority: 3 };
    let box = null, bd = 10;
    for (const p of game.props) {
      if (p.kind !== 'powerBox' || p.dead) continue;
      if (rect && rect.active && !insideRect(rect, p.x, p.y, 1)) continue;
      const d = Math.hypot(p.x - f.x, p.y - f.y);
      if (d < bd) { bd = d; box = p; }
    }
    for (const c of game.pickups) {
      if (c.kind === 'cube' && Math.hypot(c.x - f.x, c.y - f.y) < 8) return { x: c.x, y: c.y, priority: 2 };
    }
    if (box) return { x: box.x, y: box.y, priority: 1, prop: box };
    const mem = brain.memory;
    if (!mem.wander || game.time > mem.wanderUntil) {
      const r = rect && rect.active ? rect : { x0: 2, y0: 2, x1: game.map.w - 2, y1: game.map.h - 2 };
      mem.wander = { x: brain.rng.range(r.x0 + 1, r.x1 - 1), y: brain.rng.range(r.y0 + 1, r.y1 - 1) };
      mem.wanderUntil = game.time + 7;
    }
    return { ...mem.wander, priority: 0 };
  },
};
