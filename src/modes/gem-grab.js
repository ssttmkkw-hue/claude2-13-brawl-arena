// 宝石争霸（3v3）：中央矿井定时产出宝石；一队持有 ≥10 且领先时开始倒计时，倒计时结束获胜。
// 阵亡掉落全部宝石。
import { teamHome } from './shared.js';

const GOAL = 10, COUNTDOWN = 15, MINE_INTERVAL = 7, TIME_LIMIT = 180;
const teamGems = (game, team) => game.fighters.reduce((s, f) => s + (f.team === team ? f.gems : 0), 0);

export default {
  id: 'gemgrab', name: '宝石争霸', short: '3v3', map: 'crystal_mine',
  desc: '抢夺中央矿井的宝石，持有 10 颗并坚持 15 秒即可获胜。阵亡会掉落宝石！',
  teamSize: 3, teams: 2, respawnTime: 4,

  setup(game) {
    const mine = game.markers.gemMine[0];
    Object.assign(game.modeState, { mine, mineTimer: 3, countdown: null, leader: null });
  },
  update(game, dt) {
    const st = game.modeState;
    st.mineTimer -= dt;
    if (st.mineTimer <= 0) {
      st.mineTimer += MINE_INTERVAL;
      const a = game.rng.range(0, Math.PI * 2), sp = game.rng.range(1.5, 3);
      game.addPickup('gem', st.mine.x, st.mine.y, Math.cos(a) * sp, Math.sin(a) * sp);
      game.emit('gemSpawn', { x: st.mine.x, y: st.mine.y });
    }
    const g0 = teamGems(game, 0), g1 = teamGems(game, 1);
    const leader = g0 >= GOAL && g0 > g1 ? 0 : g1 >= GOAL && g1 > g0 ? 1 : null;
    if (leader == null) { if (st.countdown != null) game.emit('countdownStop', {}); st.countdown = null; st.leader = null; }
    else {
      if (st.leader !== leader) { st.countdown = COUNTDOWN; st.leader = leader; game.emit('countdownStart', { team: leader }); }
      st.countdown -= dt;
      if (st.countdown <= 0) game.endMatch({ winner: leader, reason: `持有 ${GOAL} 颗以上宝石坚持到倒计时结束` });
    }
    if (game.time >= TIME_LIMIT && !game.result) {
      game.endMatch(g0 === g1 ? { winner: null, reason: '时间到，宝石数相同' } : { winner: g0 > g1 ? 0 : 1, reason: '时间到，宝石更多的一方获胜' });
    }
  },
  onDeath(game, f) {
    const n = f.gems;
    f.gems = 0;
    for (let i = 0; i < n; i++) {
      const a = game.rng.range(0, Math.PI * 2), sp = game.rng.range(1, 3.2);
      game.addPickup('gem', f.x, f.y, Math.cos(a) * sp, Math.sin(a) * sp);
    }
  },
  onPickup(game, f, p) {
    if (p.kind !== 'gem') return false;
    f.gems++;
  },
  hud(game, localTeam) {
    const st = game.modeState;
    return {
      kind: 'gems', goal: GOAL,
      mine: teamGems(game, localTeam), theirs: teamGems(game, 1 - localTeam),
      countdown: st.countdown != null ? { mineTeam: st.leader === localTeam, t: st.countdown } : null,
      timeLeft: Math.max(0, TIME_LIMIT - game.time),
    };
  },
  /** AI 目标：返回 {x,y,priority}；priority 3 = 优先撤退/保命 */
  aiGoal(game, f) {
    const st = game.modeState, mine = st.mine;
    const home = teamHome(game, f.team);
    const my = teamGems(game, f.team), their = teamGems(game, 1 - f.team);
    const lane = (f.spawnIndex - 1) * 3.5;
    const toward = (t) => ({ x: home.x + (mine.x - home.x) * t + lane * Math.min(1, t * 1.2), y: home.y + (mine.y - home.y) * t });
    const carrier = game.fighters.filter((o) => o.team === f.team && o.alive).sort((a, b) => b.gems - a.gems)[0];
    if (my >= GOAL && my > their) {
      if (f === carrier || f.gems >= 3) return { ...toward(0.15), priority: 3 };
      return { ...toward(0.5), priority: 1 };
    }
    // 地上的宝石：去最近的、且自己是离它最近的队友
    let best = null, bd = Infinity;
    for (const p of game.pickups) {
      if (p.kind !== 'gem') continue;
      const d = Math.hypot(p.x - f.x, p.y - f.y);
      const closerMate = game.fighters.some((o) => o !== f && o.alive && o.team === f.team && o.isBot && Math.hypot(p.x - o.x, p.y - o.y) < d - 0.5);
      if (!closerMate && d < bd) { bd = d; best = p; }
    }
    if (best && bd < 12) return { x: best.x, y: best.y, priority: 2 };
    if (f === carrier && f.gems >= 4) return { ...toward(0.45), priority: 1 };
    return { ...toward(0.85), priority: 1 };
  },
};
