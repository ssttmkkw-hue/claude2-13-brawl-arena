// 攻击 / 技能系统：按 kind 注册的攻击类型 + 子弹、冲刺、伤害结算。
// 新游戏可 registerAttackKind('boomerang', fn) 扩展，无需改动 Game。
import { DEG, TAU, segCircle, lerp, norm, angleDiff } from '../core/math.js';
import { RULES } from './rules.js';

export const ATTACK_KINDS = {};
export function registerAttackKind(name, fn) { ATTACK_KINDS[name] = fn; }

export const damageMult = (f) => 1 + (f.cubes || 0) * RULES.cubeDamage;

// ---------- 瞄准解析 ----------
/** 找自动瞄准目标：可见敌人优先（有视线优先），其次可攻击的道具（能量箱/敌方图腾） */
export function findAutoTarget(game, f, range, needLos = true) {
  let best = null, bestScore = Infinity;
  for (const e of game.fighters) {
    if (!e.alive || e.team === f.team || !e.vis[f.team]) continue;
    const d = Math.hypot(e.x - f.x, e.y - f.y);
    if (d > range + e.r) continue;
    const los = game.map.lineOfShot(f.x, f.y, e.x, e.y);
    const score = d + (needLos && !los ? 100 : 0);
    if (score < bestScore) { bestScore = score; best = e; }
  }
  if (best) return best;
  for (const p of game.props) {
    if (!p.targetable || p.team === f.team) continue;
    const d = Math.hypot(p.x - f.x, p.y - f.y);
    if (d > range + p.r) continue;
    const score = d + (needLos && !game.map.lineOfShot(f.x, f.y, p.x, p.y) ? 100 : 0);
    if (score < bestScore) { bestScore = score; best = p; }
  }
  return best;
}

/** 把命令中的瞄准（{x,y} 向量或 {auto:true}）解析为世界向量（长度=期望距离） */
export function resolveAim(game, f, spec, aim) {
  const range = spec.range || 0;
  const isLob = spec.kind === 'lob';
  if (aim && !aim.auto && (aim.x || aim.y)) {
    const n = norm(aim.x, aim.y);
    const len = isLob || spec.kind === 'deploy' || (spec.kind === 'dash' && spec.leap) ? Math.min(range, Math.max(spec.minRange || 0, n.l)) : range;
    return { x: n.x * len, y: n.y * len };
  }
  if (spec.selfCast) return { x: 0, y: 0 };
  const t = findAutoTarget(game, f, range, !isLob);
  if (t) {
    const n = norm(t.x - f.x, t.y - f.y);
    const len = isLob || spec.kind === 'dash' ? Math.min(range, Math.max(spec.minRange || 0, n.l)) : range;
    return { x: n.x * len, y: n.y * len };
  }
  const len = isLob ? range * 0.6 : range;
  return { x: Math.cos(f.facing) * len, y: Math.sin(f.facing) * len };
}

// ---------- 主动作 ----------
export function tryAttack(game, f, aim) {
  const h = f.hero;
  if (f.cooldown > 0 || f.ammo < 1 || f.burst || f.dash) {
    // 没子弹的反馈（节流）：渲染层让弹药条抖动 + 提示音
    if (f.ammo < 1 && !f.burst && !f.dash && game.time - (f.lastNoAmmo || -9) > 0.35) { f.lastNoAmmo = game.time; game.emit('noAmmo', { id: f.id }); }
    return false;
  }
  const v = resolveAim(game, f, h.attack, aim);
  f.ammo -= 1;
  f.cooldown = h.attackCooldown;
  afterAction(game, f, v);
  ATTACK_KINDS[h.attack.kind](game, f, h.attack, v, false);
  game.emit('attack', { id: f.id, heroId: f.heroId, x: f.x, y: f.y, fx: h.attack.fx });
  return true;
}
export function trySuper(game, f, aim) {
  const h = f.hero;
  if (f.superCharge < 1 || f.burst || f.dash) return false;
  const v = resolveAim(game, f, h.super, aim);
  f.superCharge = 0;
  afterAction(game, f, v);
  ATTACK_KINDS[h.super.kind](game, f, h.super, v, true);
  game.emit('super', { id: f.id, heroId: f.heroId, x: f.x, y: f.y, fx: h.super.fx });
  return true;
}
function afterAction(game, f, v) {
  if (v.x || v.y) f.facing = Math.atan2(v.y, v.x);
  f.aimTimer = 0.45;
  f.lastAttack = game.time;
  if (f.inBush || f.cloakUntil > game.time) f.reveal = Math.max(f.reveal, RULES.revealOnAttack);
  f.cloakUntil = 0; // 出手即解除隐形
}

/** 子弹/范围攻击附带的状态效果（减速 / 眩晕），从技能数据里拷出来 */
const statusOf = (spec) => (spec.slow || spec.stun ? { slow: spec.slow || null, stun: spec.stun || 0 } : null);

// ---------- 子弹 ----------
export function spawnProjectile(game, f, spec, angle, isSuper) {
  const ox = f.x + Math.cos(angle) * f.r * 0.7, oy = f.y + Math.sin(angle) * f.r * 0.7;
  const p = {
    id: game.id(), kind: 'projectile', owner: f.id, team: f.team, fx: spec.fx,
    x: ox, y: oy, px: ox, py: oy,
    vx: Math.cos(angle) * spec.speed, vy: Math.sin(angle) * spec.speed,
    speed: spec.speed, range: spec.range, traveled: 0,
    radius: spec.radius || 0.15, damage: Math.round(spec.damage * damageMult(f)),
    pierce: !!spec.pierce, breaksWalls: !!spec.breaksWalls, hit: new Set(),
    isSuper, charge: spec.charge || 0, status: statusOf(spec),
    boomerang: !!spec.boomerang, returning: false,
  };
  if (p.boomerang) p.pierce = true;
  game.projectiles.push(p);
  return p;
}

function spawnLob(game, f, spec, v, isSuper) {
  const tx = f.x + v.x, ty = f.y + v.y;
  game.projectiles.push({
    id: game.id(), kind: 'projectile', owner: f.id, team: f.team, fx: spec.fx,
    x: f.x, y: f.y, px: f.x, py: f.y, sx: f.x, sy: f.y, tx, ty, h: 0,
    lob: true, t: 0, dur: spec.flight * (0.6 + 0.4 * Math.min(1, Math.hypot(v.x, v.y) / spec.range)), peak: spec.peak || 1.5,
    splash: spec.splash, damage: Math.round(spec.damage * damageMult(f)), breaksWalls: !!spec.breaksWalls,
    isSuper, charge: spec.charge || 0, radius: 0.2, status: statusOf(spec),
  });
}

registerAttackKind('spread', (game, f, spec, v, isSuper) => {
  const base = Math.atan2(v.y, v.x);
  const n = spec.count || 1, sp = (spec.spread || 0) * DEG;
  for (let i = 0; i < n; i++) spawnProjectile(game, f, spec, n === 1 ? base : base - sp / 2 + (sp * i) / (n - 1), isSuper);
});
registerAttackKind('line', (game, f, spec, v, isSuper) => {
  spawnProjectile(game, f, spec, Math.atan2(v.y, v.x), isSuper);
});
registerAttackKind('burst', (game, f, spec, v, isSuper) => {
  f.burst = { spec, angle: Math.atan2(v.y, v.x), left: spec.count, timer: 0, isSuper, i: 0 };
  updateBurst(game, f, 0);
});
registerAttackKind('lob', spawnLob);
// 回旋镖：飞到射程尽头（或撞墙）后折返回到主人手里，去程和回程各能命中一次（穿透）
registerAttackKind('boomerang', (game, f, spec, v, isSuper) => {
  spawnProjectile(game, f, { ...spec, boomerang: true }, Math.atan2(v.y, v.x), isSuper);
});
// 环形齐射：count 发子弹均匀射向四周（可配 boomerang: true）
registerAttackKind('nova', (game, f, spec, v, isSuper) => {
  const base = v.x || v.y ? Math.atan2(v.y, v.x) : f.facing;
  const n = spec.count || 8;
  for (let i = 0; i < n; i++) spawnProjectile(game, f, spec, base + (TAU * i) / n, isSuper);
});
// 近战横扫：瞬间判定扇形范围（被墙挡住的不算）
registerAttackKind('sweep', (game, f, spec, v, isSuper) => {
  const base = Math.atan2(v.y, v.x);
  const half = ((spec.arc || 90) * DEG) / 2;
  const dmg = Math.round(spec.damage * damageMult(f));
  const opts = { isSuper, charge: spec.charge || 0, ...statusOf(spec) };
  const inArc = (e) => {
    const d = Math.hypot(e.x - f.x, e.y - f.y);
    if (d > spec.range + e.r) return false;
    if (d > f.r + e.r && Math.abs(angleDiff(base, Math.atan2(e.y - f.y, e.x - f.x))) > half) return false;
    return game.map.lineOfShot(f.x, f.y, e.x, e.y);
  };
  for (const e of game.fighters) if (e.alive && e.team !== f.team && inArc(e)) {
    applyDamage(game, e, dmg, f, opts);
    game.emit('hit', { x: e.x, y: e.y - 0.3, fx: spec.fx, team: f.team });
  }
  for (const p of game.props) if (p.targetable && !p.dead && p.team !== f.team && inArc(p)) applyDamage(game, p, dmg, f, opts);
  game.emit('sweep', { id: f.id, x: f.x, y: f.y, a: base, r: spec.range, arc: spec.arc || 90, fx: spec.fx, team: f.team });
});
registerAttackKind('dash', (game, f, spec, v, isSuper) => {
  let tx = f.x + v.x, ty = f.y + v.y;
  tx = Math.max(f.r, Math.min(game.map.w - f.r, tx));
  ty = Math.max(f.r, Math.min(game.map.h - f.r, ty));
  const total = Math.max(0.01, Math.hypot(tx - f.x, ty - f.y));
  f.dash = { spec, sx: f.x, sy: f.y, tx, ty, total, hit: new Set(), h: 0, isSuper };
});
registerAttackKind('deploy', (game, f, spec, v) => {
  const pos = game.map.nearestFree(f.x + v.x, f.y + v.y, 0.4);
  game.addProp({
    kind: spec.prop, team: f.team, owner: f.id, x: pos.x, y: pos.y, r: 0.45,
    hp: spec.hp, maxHp: spec.hp, targetable: true, ttl: spec.duration,
    heal: spec.heal, auraRadius: spec.auraRadius,
  });
});

export function updateBurst(game, f, dt) {
  const b = f.burst;
  b.timer -= dt;
  while (b.timer <= 0 && b.left > 0) {
    const n = b.spec.count;
    const sp = (b.spec.spread || 0) * DEG;
    // 连发：在扇形内左右交替
    const off = n > 1 ? (((b.i * 7) % n) / (n - 1) - 0.5) * sp : 0;
    spawnProjectile(game, f, b.spec, b.angle + off, b.isSuper);
    b.i++; b.left--; b.timer += b.spec.interval;
  }
  if (b.left <= 0) f.burst = null;
}

// ---------- 冲刺类技能 ----------
export function updateDash(game, f, dt) {
  const d = f.dash, spec = d.spec, map = game.map;
  const dx = d.tx - f.x, dy = d.ty - f.y;
  const remain = Math.hypot(dx, dy);
  const step = spec.speed * dt;
  let done = remain <= step;
  const nx = done ? d.tx : f.x + (dx / remain) * step;
  const ny = done ? d.ty : f.y + (dy / remain) * step;
  if (spec.leap) {
    f.x = nx; f.y = ny;
    const prog = 1 - Math.hypot(d.tx - f.x, d.ty - f.y) / d.total;
    d.h = Math.sin(Math.PI * Math.min(1, prog)) * 1.4;
  } else {
    if (spec.breaksWalls) breakInCircle(game, nx, ny, f.r + 0.12);
    const res = map.moveCircle(f.x, f.y, f.r, nx - f.x, ny - f.y);
    const moved = Math.hypot(res.x - f.x, res.y - f.y);
    f.x = res.x; f.y = res.y;
    if (moved < step * 0.3) done = true; // 撞到不可破坏的东西
    // 冲锋接触伤害 + 击退
    for (const e of game.fighters) {
      if (!e.alive || e.team === f.team || d.hit.has(e.id)) continue;
      if (Math.hypot(e.x - f.x, e.y - f.y) <= f.r + e.r + 0.15) {
        d.hit.add(e.id);
        const n = norm(dx, dy);
        applyDamage(game, e, Math.round(spec.damage * damageMult(f)), f, { isSuper: true });
        if (e.alive && spec.knockback) {
          const r = map.moveCircle(e.x, e.y, e.r, n.x * spec.knockback, n.y * spec.knockback);
          e.x = r.x; e.y = r.y;
        }
      }
    }
    hitPropsInCircle(game, f, f.x, f.y, f.r + 0.2, Math.round(spec.damage * damageMult(f)), d.hit);
  }
  if (done) {
    d.h = 0;
    if (spec.cloak) { f.cloakUntil = game.time + spec.cloak; game.emit('cloak', { id: f.id, x: f.x, y: f.y }); }
    if (spec.landing) {
      if (spec.breaksWalls) breakInCircle(game, f.x, f.y, spec.radius * 0.8);
      areaDamage(game, f, f.x, f.y, spec.radius, Math.round(spec.damage * damageMult(f)), true);
      game.emit('explosion', { x: f.x, y: f.y, r: spec.radius, fx: spec.fx, team: f.team });
    }
    const free = map.nearestFree(f.x, f.y, f.r);
    f.x = free.x; f.y = free.y;
    f.dash = null;
  }
}

// ---------- 伤害 ----------
export function breakInCircle(game, x, y, rad) {
  game.map.forCellsInCircle(x, y, rad, (c, r) => {
    if (game.map.breakTile(c, r)) game.emit('wallBreak', { c, r });
  });
}
function hitPropsInCircle(game, src, x, y, rad, dmg, hitSet) {
  for (const p of game.props) {
    if (!p.targetable || p.team === src.team || p.dead || hitSet?.has(p.id)) continue;
    if (Math.hypot(p.x - x, p.y - y) <= rad + p.r) { hitSet?.add(p.id); applyDamage(game, p, dmg, src, { isSuper: true }); }
  }
}
export function areaDamage(game, src, x, y, rad, dmg, isSuper, charge = 0, status = null) {
  let hits = 0;
  const opts = { isSuper, charge, ...status };
  for (const e of game.fighters) {
    if (!e.alive || e.team === src.team) continue;
    if (Math.hypot(e.x - x, e.y - y) <= rad + e.r * 0.5) { applyDamage(game, e, dmg, src, opts); hits++; }
  }
  for (const p of game.props) {
    if (!p.targetable || p.team === src.team || p.dead) continue;
    if (Math.hypot(p.x - x, p.y - y) <= rad + p.r * 0.5) { applyDamage(game, p, dmg, src, opts); hits++; }
  }
  return hits;
}

export function applyDamage(game, target, amount, src, { isSuper = false, charge = 0, slow = null, stun = 0 } = {}) {
  if (target.kind === 'fighter') {
    if (!target.alive) return;
    target.hp -= amount;
    target.lastHurt = game.time;
    if (target.inBush || target.cloakUntil > game.time) target.reveal = Math.max(target.reveal, RULES.revealOnHurt);
    if (slow) { target.slowUntil = Math.max(target.slowUntil || 0, game.time + slow.dur); target.slowMul = slow.mul; }
    if (stun) {
      target.stunUntil = Math.max(target.stunUntil || 0, game.time + stun);
      target.burst = null;
      game.emit('stun', { id: target.id, x: target.x, y: target.y, dur: stun });
    }
  } else {
    if (target.dead) return;
    target.hp -= amount;
  }
  if (src && src.kind === 'fighter') {
    src.damageDealt += amount;
    if (!isSuper && src.alive && charge > 0 && src.superCharge < 1) {
      src.superCharge = Math.min(1, src.superCharge + charge);
      if (src.superCharge >= 1) game.emit('superReady', { id: src.id });
    }
  }
  game.emit('damage', { id: target.id, x: target.x, y: target.y, amount, by: src?.id, team: target.team });
  if (target.hp <= 0) {
    if (target.kind === 'fighter') game.killFighter(target, src);
    else game.destroyProp(target, src);
  }
}

// ---------- 子弹推进 ----------
export function updateProjectiles(game, dt) {
  const map = game.map;
  for (const p of game.projectiles) {
    if (p.dead) continue;
    const owner = game.fighterById(p.owner);
    if (p.lob) {
      p.t += dt;
      const k = Math.min(1, p.t / p.dur);
      p.x = lerp(p.sx, p.tx, k); p.y = lerp(p.sy, p.ty, k);
      p.h = Math.sin(Math.PI * k) * p.peak;
      if (k >= 1) {
        p.dead = true;
        if (p.breaksWalls) breakInCircle(game, p.x, p.y, p.splash * 0.85);
        areaDamage(game, owner || { team: p.team, kind: 'none' }, p.x, p.y, p.splash, p.damage, p.isSuper, p.charge, p.status);
        game.emit('explosion', { x: p.x, y: p.y, r: p.splash, fx: p.fx, team: p.team });
      }
      continue;
    }
    if (p.returning) {
      // 回旋镖回程：追向主人当前位置，穿墙；接住即消失
      if (!owner || !owner.alive || p.traveled > p.range * 3.5) { p.dead = true; continue; }
      const to = norm(owner.x - p.x, owner.y - p.y);
      if (to.l < owner.r + 0.25) { p.dead = true; game.emit('catch', { id: owner.id, x: owner.x, y: owner.y }); continue; }
      p.vx = to.x * p.speed; p.vy = to.y * p.speed;
    }
    const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
    // 墙体：沿线段采样（回程的回旋镖不检测）
    let wallT = -1, wallC = 0, wallR = 0;
    const segLen = Math.hypot(nx - p.x, ny - p.y);
    const n = p.returning ? 0 : Math.max(1, Math.ceil(segLen / 0.1));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const c = Math.floor(p.x + (nx - p.x) * t), r = Math.floor(p.y + (ny - p.y) * t);
      if (map.blocksShotAt(c, r)) {
        if (p.breaksWalls && map.typeAt(c, r).breakable) { map.breakTile(c, r); game.emit('wallBreak', { c, r }); continue; }
        wallT = t; wallC = c; wallR = r; break;
      }
    }
    // 单位命中
    const hits = [];
    const targets = [...game.fighters, ...game.props];
    for (const e of targets) {
      if (e.kind === 'fighter' ? (!e.alive || e.team === p.team) : (!e.targetable || e.dead || e.team === p.team)) continue;
      if (p.hit.has(e.id)) continue;
      const t = segCircle(p.x, p.y, nx, ny, e.x, e.y, e.r + p.radius);
      if (t >= 0 && (wallT < 0 || t <= wallT)) hits.push({ e, t });
    }
    hits.sort((a, b) => a.t - b.t);
    let stopped = false;
    for (const { e, t } of hits) {
      p.hit.add(e.id);
      applyDamage(game, e, p.damage, owner, { isSuper: p.isSuper, charge: p.charge, ...p.status });
      game.emit('hit', { x: p.x + (nx - p.x) * t, y: p.y + (ny - p.y) * t, fx: p.fx, team: p.team });
      if (!p.pierce) { p.dead = true; stopped = true; break; }
    }
    if (stopped) continue;
    if (wallT >= 0) {
      const ix = p.x + (nx - p.x) * wallT, iy = p.y + (ny - p.y) * wallT;
      game.emit('impact', { x: ix, y: iy, fx: p.fx, c: wallC, r: wallR });
      if (p.boomerang) { // 撞墙提前折返（退回一点避免卡在墙里）
        p.x = lerp(p.x, ix, 0.8); p.y = lerp(p.y, iy, 0.8);
        p.traveled += segLen * wallT; p.returning = true; p.hit.clear();
      } else p.dead = true;
      continue;
    }
    p.x = nx; p.y = ny;
    p.traveled += segLen;
    if (p.traveled >= p.range && !p.returning) {
      if (p.boomerang) { p.returning = true; p.hit.clear(); }
      else { p.dead = true; game.emit('fizzle', { x: p.x, y: p.y, fx: p.fx }); }
    }
  }
  game.projectiles = game.projectiles.filter((p) => !p.dead);
}
