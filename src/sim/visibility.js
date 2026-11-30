// 草丛隐身：计算每个单位对每个队伍是否可见
import { RULES } from './rules.js';

export function updateVisibility(game) {
  const R2 = RULES.revealDist * RULES.revealDist;
  for (const f of game.fighters) {
    f.inBush = f.alive && game.map.isBushAt(f.x, f.y);
    for (const team of game.teams) {
      let v;
      if (f.team === team) v = true;
      else if (!f.alive) v = false;
      else if ((!f.inBush && !(f.cloakUntil > game.time)) || f.reveal > 0) v = true; // 草丛 / 隐形 同样处理
      else {
        v = false;
        for (const o of game.fighters) {
          if (o.team === team && o.alive && (o.x - f.x) ** 2 + (o.y - f.y) ** 2 <= R2) { v = true; break; }
        }
      }
      f.vis[team] = v;
    }
  }
}
