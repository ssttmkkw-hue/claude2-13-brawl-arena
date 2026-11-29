// 热区争夺（3v3）：站在中央占领区内为本队累积进度，区内只有一方时才计分；先到 100% 或时间到进度高者获胜。
import { teamHome } from './shared.js';

const RATE = 1.6, RATE_EXTRA = 0.5, TIME_LIMIT = 150, RADIUS = 2.3; // RATE: %/秒；每多 1 人 +RATE_EXTRA

export default {
  id: 'hotzone', name: '热区争夺', short: '3v3', map: 'sun_plaza',
  desc: '占领中央热区为本队积累进度，区内有敌人时停止计分。先到 100% 获胜！',
  teamSize: 3, teams: 2, respawnTime: 4,

  setup(game) {
    const z = game.markers.zone[0] || { x: game.map.w / 2, y: game.map.h / 2 };
    Object.assign(game.modeState, { zone: { x: z.x, y: z.y, r: RADIUS }, progress: [0, 0], owner: null, contested: false });
  },
  update(game, dt) {
    const st = game.modeState, z = st.zone;
    const inside = [0, 0];
    for (const f of game.fighters) if (f.alive && Math.hypot(f.x - z.x, f.y - z.y) <= z.r) inside[f.team]++;
    st.contested = inside[0] > 0 && inside[1] > 0;
    st.owner = st.contested ? null : inside[0] ? 0 : inside[1] ? 1 : null;
    if (st.owner != null) {
      const prev = st.progress[st.owner];
      st.progress[st.owner] = Math.min(100, prev + (RATE + RATE_EXTRA * (inside[st.owner] - 1)) * dt);
      if (Math.floor(prev / 25) !== Math.floor(st.progress[st.owner] / 25)) game.emit('zoneMilestone', { team: st.owner, pct: Math.floor(st.progress[st.owner]) });
      if (st.progress[st.owner] >= 100) return game.endMatch({ winner: st.owner, reason: '率先占领热区 100%' });
    }
    if (game.time >= TIME_LIMIT) {
      const [a, b] = st.progress;
      game.endMatch(Math.abs(a - b) < 0.5 ? { winner: null, reason: '时间到，进度相同' } : { winner: a > b ? 0 : 1, reason: '时间到，占领进度更高的一方获胜' });
    }
  },
  hud(game, localTeam) {
    const st = game.modeState;
    return {
      kind: 'zone', mine: st.progress[localTeam], theirs: st.progress[1 - localTeam],
      owner: st.owner == null ? null : st.owner === localTeam ? 'mine' : 'theirs', contested: st.contested,
      timeLeft: Math.max(0, TIME_LIMIT - game.time),
    };
  },
  /** 渲染层画在地面上的标记（通用钩子：圆形区域） */
  worldMarks(game, localTeam) {
    const st = game.modeState;
    if (!st.zone) return [];
    return [{ type: 'zone', x: st.zone.x, y: st.zone.y, r: st.zone.r, owner: st.owner == null ? null : st.owner === localTeam ? 'mine' : 'theirs', contested: st.contested }];
  },
  aiGoal(game, f) {
    const z = game.modeState.zone;
    const home = teamHome(game, f.team);
    // 中路进区，两翼守在区边缘
    const lane = (f.spawnIndex - 1) * 1.6;
    const hpLow = f.hp / f.maxHp < 0.35;
    if (hpLow) return { x: home.x + (z.x - home.x) * 0.4, y: home.y + (z.y - home.y) * 0.4, priority: 3 };
    return { x: z.x + lane, y: z.y + (home.y > z.y ? 0.6 : -0.6), priority: 2 };
  },
};
