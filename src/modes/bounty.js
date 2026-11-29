// 赏金猎人（3v3）：击倒敌人获得其身上的星数（初始 2，每连杀 +1，最多 7，阵亡重置）。时间到星多者胜。
import { teamHome } from './shared.js';

const BASE = 2, MAX = 7, TIME_LIMIT = 120;

export default {
  id: 'bounty', name: '赏金猎人', short: '3v3', map: 'star_garden',
  desc: '击倒敌人夺取其头顶的星星，连杀越多身价越高。2 分钟后星多的一方获胜！',
  teamSize: 3, teams: 2, respawnTime: 3,

  setup(game) {
    game.modeState.stars = [0, 0];
    for (const f of game.fighters) f.bounty = BASE;
  },
  onDeath(game, f, killer) {
    const st = game.modeState;
    if (killer && killer.kind === 'fighter' && killer.team !== f.team) {
      st.stars[killer.team] += f.bounty;
      game.emit('bountyClaim', { id: killer.id, victim: f.id, stars: f.bounty, team: killer.team, x: f.x, y: f.y });
      killer.bounty = Math.min(MAX, killer.bounty + 1);
    }
    f.bounty = BASE;
  },
  update(game) {
    if (game.time < TIME_LIMIT) return;
    const [a, b] = game.modeState.stars;
    game.endMatch(a === b ? { winner: null, reason: '时间到，星数相同' } : { winner: a > b ? 0 : 1, reason: '时间到，星数更多的一方获胜' });
  },
  hud(game, localTeam) {
    const st = game.modeState;
    return { kind: 'bounty', mine: st.stars[localTeam], theirs: st.stars[1 - localTeam], timeLeft: Math.max(0, TIME_LIMIT - game.time) };
  },
  /** 头顶徽记（通用钩子） */
  badge(game, f) { return f.bounty ? { icon: 'star', n: f.bounty } : null; },
  aiGoal(game, f) {
    const st = game.modeState;
    const home = teamHome(game, f.team), enemy = teamHome(game, 1 - f.team);
    const lead = st.stars[f.team] - st.stars[1 - f.team];
    // 领先且身价高 → 保守；落后 → 压上
    const careful = (lead > 0 && f.bounty >= 4) || f.hp / f.maxHp < 0.4;
    const k = careful ? 0.3 : lead < 0 ? 0.62 : 0.5;
    const lane = (f.spawnIndex - 1) * 3.5;
    return { x: home.x + (enemy.x - home.x) * k + lane, y: home.y + (enemy.y - home.y) * k, priority: careful ? 3 : 1 };
  },
};
