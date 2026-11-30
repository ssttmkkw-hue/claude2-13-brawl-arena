// 晶球对决（3v3）：抢到场地中央的能量晶球，带球冲向对方球门；带球时攻击键 = 射门，超级技能 = 爆射（可击碎掩体）。
// 先进 2 球获胜；时间到比分高者胜。带球者阵亡或被冻住会掉球。
// 演示了两个通用钩子：interceptAction（拦截出手）和 aiPost（模式对 AI 命令做最后修正）。
import { norm } from '../core/math.js';

const TIME_LIMIT = 150, WIN_GOALS = 2;
const BALL_R = 0.28, KICK = 13, SUPER_KICK = 19, FRICTION = 0.28; // FRICTION：每秒速度保留比例
const GOAL_HALF = 2.5, GOAL_DEPTH = 1.05;

export default {
  id: 'ball', name: '晶球对决', short: '3v3', map: 'crystal_pitch',
  desc: '抢到能量晶球带进对方球门！带球时攻击键射门、超级技能爆射。先进 2 球获胜。',
  teamSize: 3, teams: 2, respawnTime: 4,

  setup(game) {
    const { w, h } = game.map;
    const avgY = (list) => list.reduce((s, p) => s + p.y, 0) / Math.max(1, list.length);
    const aBottom = avgY(game.markers.spawnA) > h / 2;
    const top = { x0: w / 2 - GOAL_HALF, x1: w / 2 + GOAL_HALF, y0: 0, y1: GOAL_DEPTH, cx: w / 2, cy: 0.6 };
    const bottom = { x0: w / 2 - GOAL_HALF, x1: w / 2 + GOAL_HALF, y0: h - GOAL_DEPTH, y1: h, cx: w / 2, cy: h - 0.6 };
    Object.assign(game.modeState, {
      goals: aBottom ? [bottom, top] : [top, bottom], // goals[t] = t 队防守的球门
      score: [0, 0], ball: null, lastGoal: null,
    });
    resetBall(game);
  },

  update(game, dt) {
    const st = game.modeState, b = st.ball;
    if (b.carrier != null) {
      const c = game.fighterById(b.carrier);
      if (!c || !c.alive || c.stunUntil > game.time) dropBall(game, c);
      else { b.x = c.x; b.y = c.y; b.vx = b.vy = 0; c.reveal = Math.max(c.reveal, 0.1); } // 带球者在草里也会暴露
    }
    if (b.carrier == null) {
      moveBall(game, b, dt);
      // 拾取：球速不太快、不是刚踢出去的人
      const sp = Math.hypot(b.vx, b.vy);
      if (sp < 9) {
        for (const f of game.fighters) {
          if (!f.alive || f.dash || f.stunUntil > game.time) continue;
          if (f.id === b.kicker && game.time - b.kickT < 0.45) continue;
          if (Math.hypot(f.x - b.x, f.y - b.y) <= f.r + BALL_R + 0.1) {
            b.carrier = f.id; b.vx = b.vy = 0;
            game.emit('ballPickup', { id: f.id, team: f.team, x: b.x, y: b.y });
            break;
          }
        }
      }
    }
    // 进球判定（踢进或带进都算）
    for (let t = 0; t < 2; t++) {
      const g = st.goals[t];
      if (b.x >= g.x0 && b.x <= g.x1 && b.y >= g.y0 && b.y <= g.y1) {
        const scorer = 1 - t;
        st.score[scorer]++;
        const by = b.carrier ?? b.kicker;
        st.lastGoal = { team: scorer, by, t: game.time };
        game.emit('goal', { team: scorer, by, x: b.x, y: b.y, score: st.score.slice() });
        if (st.score[scorer] >= WIN_GOALS) return game.endMatch({ winner: scorer, reason: `率先攻入 ${WIN_GOALS} 球` });
        kickoff(game);
        break;
      }
    }
    if (game.time >= TIME_LIMIT) {
      const [a, c] = st.score;
      game.endMatch(a === c ? { winner: null, reason: '时间到，比分相同' } : { winner: a > c ? 0 : 1, reason: '时间到，进球更多的一方获胜' });
    }
  },

  /** 带球时：攻击 = 射门，超级技能 = 爆射（需要充满）。返回 true 表示已处理 */
  interceptAction(game, f, type, aim) {
    const b = game.modeState.ball;
    if (b.carrier !== f.id) return false;
    if (type === 'super' && f.superCharge < 1) return true;
    if (type === 'attack' && f.cooldown > 0) return true;
    let dir;
    if (aim && !aim.auto && (aim.x || aim.y)) dir = norm(aim.x, aim.y);
    else { const g = game.modeState.goals[1 - f.team]; dir = norm(g.cx - f.x, g.cy - f.y); } // 自动瞄准：对准对方球门
    const speed = type === 'super' ? SUPER_KICK : KICK;
    if (type === 'super') f.superCharge = 0;
    f.cooldown = 0.35; f.lastAttack = game.time; f.aimTimer = 0.45; f.facing = Math.atan2(dir.y, dir.x);
    b.carrier = null; b.kicker = f.id; b.kickT = game.time; b.superKick = type === 'super';
    b.x = f.x + dir.x * (f.r + BALL_R + 0.05); b.y = f.y + dir.y * (f.r + BALL_R + 0.05);
    b.vx = dir.x * speed; b.vy = dir.y * speed;
    game.emit('kick', { id: f.id, x: b.x, y: b.y, super: b.superKick });
    game.emit(type === 'super' ? 'super' : 'attack', { id: f.id, heroId: f.heroId, x: f.x, y: f.y, fx: 'kick' });
    return true;
  },

  onDeath(game, f) { if (game.modeState.ball.carrier === f.id) dropBall(game, f); },

  hud(game, localTeam) {
    const st = game.modeState;
    const carrier = st.ball.carrier != null ? game.fighterById(st.ball.carrier) : null;
    return {
      kind: 'ball', mine: st.score[localTeam], theirs: st.score[1 - localTeam], timeLeft: Math.max(0, TIME_LIMIT - game.time),
      possession: carrier ? (carrier.team === localTeam ? 'mine' : 'theirs') : null,
    };
  },
  worldMarks(game, localTeam) {
    const st = game.modeState;
    if (!st.goals) return [];
    const marks = st.goals.map((g, t) => ({ type: 'goal', ...g, owner: t === localTeam ? 'mine' : 'theirs' }));
    const b = st.ball, c = b.carrier != null ? game.fighterById(b.carrier) : null;
    marks.push({ type: 'ball', sorted: true, x: b.x, y: b.y, carried: !!c, superKick: b.superKick && Math.hypot(b.vx, b.vy) > 6 });
    return marks;
  },

  aiGoal(game, f) {
    const st = game.modeState, b = st.ball;
    const myGoal = st.goals[f.team], theirGoal = st.goals[1 - f.team];
    const lane = (f.spawnIndex - 1) * 2.2;
    if (b.carrier === f.id) return { x: theirGoal.cx + lane * 0.3, y: theirGoal.cy, priority: 3 };
    const carrier = b.carrier != null ? game.fighterById(b.carrier) : null;
    if (carrier && carrier.team === f.team) {
      // 队友带球：在前方两侧接应
      return { x: carrier.x + lane, y: carrier.y + Math.sign(theirGoal.cy - carrier.y) * 2.5, priority: 1 };
    }
    if (carrier) return { x: carrier.x, y: carrier.y, priority: 2 }; // 敌人带球：追
    // 球无人控制：离球最近的两人去抢，另一人回防
    const mates = game.fighters.filter((o) => o.alive && o.team === f.team).sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y));
    if (mates.indexOf(f) < 2) return { x: b.x, y: b.y, priority: 2 };
    return { x: myGoal.cx + (b.x - myGoal.cx) * 0.3, y: myGoal.cy + (b.y - myGoal.cy) * 0.3, priority: 1 };
  },
  /** AI 命令后处理：带球时别乱开枪；离球门够近且有射门线路就射门 */
  aiPost(game, f, cmd, brain) {
    const b = game.modeState.ball;
    if (b.carrier !== f.id) return;
    cmd.attack = null; cmd.super = null;
    const g = game.modeState.goals[1 - f.team];
    const tx = g.cx + brain.rng.range(-1.6, 1.6), ty = g.cy;
    const d = Math.hypot(tx - f.x, ty - f.y);
    if (f.superCharge >= 1 && d < 11) cmd.super = { x: tx - f.x, y: ty - f.y };
    else if (d < 7 && game.map.lineOfShot(f.x, f.y, tx, ty)) cmd.attack = { x: tx - f.x, y: ty - f.y };
    else if (f.hp / f.maxHp < 0.3 && d < 10) cmd.attack = { x: tx - f.x, y: ty - f.y }; // 快不行了：先踢出去
  },
};

function resetBall(game) {
  const { w, h } = game.map;
  game.modeState.ball = { x: w / 2, y: h / 2, vx: 0, vy: 0, carrier: null, kicker: null, kickT: -9, superKick: false };
}
function dropBall(game, f) {
  const b = game.modeState.ball;
  b.carrier = null; b.kicker = f?.id ?? null; b.kickT = game.time - 0.2;
  const a = game.rng.range(0, Math.PI * 2);
  b.vx = Math.cos(a) * 2.5; b.vy = Math.sin(a) * 2.5; b.superKick = false;
  game.emit('ballDrop', { x: b.x, y: b.y });
}
function kickoff(game) {
  for (const f of game.fighters) {
    if (!f.alive) game.respawn(f);
    else { game.placeAtSpawn(f); f.hp = f.maxHp; f.dash = null; f.burst = null; f.stunUntil = 0; f.slowUntil = 0; }
  }
  game.projectiles.length = 0;
  resetBall(game);
  game.emit('kickoff', {});
}
/** 晶球物理：按轴分步移动，撞墙反弹；爆射可击碎可破坏墙体 */
function moveBall(game, b, dt) {
  const map = game.map;
  const steps = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 0.15));
  const sdt = dt / steps;
  for (let i = 0; i < steps; i++) {
    for (const axis of ['x', 'y']) {
      const v = axis === 'x' ? b.vx : b.vy;
      if (!v) continue;
      const nx = axis === 'x' ? b.x + v * sdt : b.x, ny = axis === 'y' ? b.y + v * sdt : b.y;
      if (!map.circleOverlapsSolid(nx, ny, BALL_R, (t) => t.blocksShot || t.solid && t.key !== 'water')) { b.x = nx; b.y = ny; continue; }
      if (b.superKick) {
        let broke = false;
        map.forCellsInCircle(nx, ny, BALL_R + 0.05, (c, r) => { if (map.breakTile(c, r)) { broke = true; game.emit('wallBreak', { c, r }); } });
        if (broke) { b.x = nx; b.y = ny; continue; }
      }
      if (axis === 'x') b.vx = -b.vx * 0.6; else b.vy = -b.vy * 0.6; // 反弹
    }
  }
  const k = Math.pow(FRICTION, dt);
  b.vx *= k; b.vy *= k;
  if (Math.hypot(b.vx, b.vy) < 0.15) {
    b.vx = b.vy = 0; b.superKick = false;
    if (map.circleOverlapsSolid(b.x, b.y, 0.05)) { const p = map.nearestFree(b.x, b.y, BALL_R); b.x = p.x; b.y = p.y; } // 停在水面上：挪回岸边
  }
}
