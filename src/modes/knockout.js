// 淘汰赛（3v3）：不复活，消灭对方全员赢得一回合，先赢 2 回合获胜。回合后期毒雾收缩。
import { poisonRect, applyPoison, insideRect, aliveOf, teamHome } from './shared.js';

const ROUNDS_TO_WIN = 2, POISON_START = 40, POISON_FULL = 85, INTERMISSION = 2.5;

export default {
  id: 'knockout', name: '淘汰赛', short: '3v3', map: 'split_canyon',
  desc: '没有复活！消灭对方全部 3 人赢得一回合，先拿下 2 回合的队伍获胜。',
  teamSize: 3, teams: 2, respawnTime: null,

  setup(game) {
    Object.assign(game.modeState, { round: 1, wins: [0, 0], roundStart: 0, intermission: null, roundWinner: null });
    game.emit('roundStart', { round: 1 });
  },
  update(game, dt) {
    const st = game.modeState;
    if (st.intermission != null) {
      st.intermission -= dt;
      if (st.intermission <= 0) this.startRound(game);
      return;
    }
    const t0 = st.roundStart;
    const rect = poisonRect({ ...game, time: game.time - t0, map: game.map }, POISON_START, POISON_FULL, 2);
    st.rect = rect;
    applyPoison(game, rect, 1200);
    const a = aliveOf(game, 0).length, b = aliveOf(game, 1).length;
    if (a === 0 || b === 0) {
      const w = a === 0 && b === 0 ? null : a === 0 ? 1 : 0;
      if (w != null) st.wins[w]++;
      st.roundWinner = w;
      game.emit('roundEnd', { winner: w, round: st.round });
      if (w != null && st.wins[w] >= ROUNDS_TO_WIN) game.endMatch({ winner: w, reason: `率先赢下 ${ROUNDS_TO_WIN} 回合` });
      else if (st.round >= 5) game.endMatch({ winner: st.wins[0] === st.wins[1] ? null : st.wins[0] > st.wins[1] ? 0 : 1, reason: '回合数用尽' });
      else st.intermission = INTERMISSION;
    }
  },
  startRound(game) {
    const st = game.modeState;
    st.round++; st.intermission = null; st.roundStart = game.time; st.rect = null;
    game.projectiles.length = 0;
    game.props.length = 0;
    for (const f of game.fighters) { game.respawn(f); f.poisoned = false; }
    game.emit('roundStart', { round: st.round });
  },
  hud(game, localTeam) {
    const st = game.modeState;
    return {
      kind: 'knockout', round: st.round, winsMine: st.wins[localTeam], winsTheirs: st.wins[1 - localTeam], need: ROUNDS_TO_WIN,
      aliveMine: aliveOf(game, localTeam).length, aliveTheirs: aliveOf(game, 1 - localTeam).length,
      poisonIn: st.intermission == null ? Math.max(0, Math.ceil(POISON_START - (game.time - st.roundStart))) : 0,
      banner: st.intermission != null ? (st.roundWinner == null ? '本回合平局' : st.roundWinner === localTeam ? '赢下本回合！' : '输掉本回合') : null,
    };
  },
  poison(game) { return game.modeState.rect; },
  aiGoal(game, f) {
    const st = game.modeState;
    const rect = st.rect;
    const cx = game.map.w / 2, cy = game.map.h / 2;
    if (rect && rect.active && !insideRect(rect, f.x, f.y, 1.5)) return { x: cx, y: cy, priority: 3 };
    const home = teamHome(game, f.team), enemy = teamHome(game, 1 - f.team);
    const t = Math.min(0.75, 0.35 + (game.time - st.roundStart) / 60);
    const lane = (f.spawnIndex - 1) * 3;
    const hpLow = f.hp / f.maxHp < 0.4;
    const k = hpLow ? t * 0.5 : t;
    return { x: home.x + (enemy.x - home.x) * k + lane, y: home.y + (enemy.y - home.y) * k, priority: hpLow ? 3 : 1 };
  },
};
