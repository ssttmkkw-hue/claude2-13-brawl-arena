// 模式通用工具：毒雾收缩区、队伍统计
import { lerp } from '../core/math.js';

/** 矩形安全区随时间收缩；返回 {x0,y0,x1,y1} */
export function poisonRect(game, startAt, fullAt, minHalf = 2) {
  const { w, h } = game.map;
  const k = Math.max(0, Math.min(1, (game.time - startAt) / (fullAt - startAt)));
  const cx = w / 2, cy = h / 2;
  const hx = lerp(w / 2 + 0.01, minHalf, k), hy = lerp(h / 2 + 0.01, minHalf, k);
  return { x0: cx - hx, y0: cy - hy, x1: cx + hx, y1: cy + hy, active: game.time >= startAt };
}
export const insideRect = (r, x, y, m = 0) => x >= r.x0 + m && x <= r.x1 - m && y >= r.y0 + m && y <= r.y1 - m;

/** 毒雾伤害：每秒一次 */
export function applyPoison(game, rect, dps = 1000) {
  const st = game.modeState;
  st.poisonTick = (st.poisonTick || 0);
  const tickNow = Math.floor(game.time);
  for (const f of game.fighters) {
    if (!f.alive) continue;
    f.poisoned = rect.active && !insideRect(rect, f.x, f.y);
  }
  if (tickNow !== st.poisonTick) {
    st.poisonTick = tickNow;
    for (const f of game.fighters) if (f.alive && f.poisoned) game.hurt(f, dps);
  }
}

export const aliveOf = (game, team) => game.fighters.filter((f) => f.alive && f.team === team);
export function teamHome(game, team) {
  const list = team === 0 ? game.markers.spawnA : game.markers.spawnB;
  const x = list.reduce((s, p) => s + p.x, 0) / list.length;
  const y = list.reduce((s, p) => s + p.y, 0) / list.length;
  return { x, y };
}
