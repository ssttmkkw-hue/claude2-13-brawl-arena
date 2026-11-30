// 数值平衡统计：大量全电脑对局（Node 无头），按角色汇总胜率 / 名次 / 伤害 / KD。
// 用法：node tools/balance.mjs [每种模式局数=40] [难度=normal]
// 注意：结果反映的是“AI 使用该角色”的强度，AI 对近战/控场的发挥会偏弱，仅作调参参考。
import { buildGame } from '../src/match.js';
import { MODES } from '../src/modes/index.js';
import { HERO_IDS, HEROES } from '../src/data/heroes.js';
import { LocalSession } from '../src/net/session.js';
import { BotController } from '../src/control/controllers.js';
import { SIM_STEP } from '../src/sim/game.js';
import { createRng } from '../src/core/math.js';

const N = +process.argv[2] || 40;
const difficulty = process.argv[3] || 'normal';
const stats = {};
for (const id of HERO_IDS) stats[id] = { games: 0, wins: 0, rankSum: 0, dmg: 0, kills: 0, deaths: 0, secs: 0 };

function play(modeId, seed) {
  const mode = MODES[modeId];
  const rng = createRng(seed * 31 + 7);
  const pool = HERO_IDS.slice();
  const take = () => (pool.length ? pool.splice(rng.int(0, pool.length - 1), 1)[0] : rng.pick(HERO_IDS));
  const roster = [];
  if (mode.ffa) for (let t = 0; t < mode.teams; t++) roster.push({ name: `B${t}`, heroId: take(), team: t, isBot: true, spawnIndex: 0 });
  else for (let t = 0; t < mode.teams; t++) for (let i = 0; i < mode.teamSize; i++) roster.push({ name: `B${t}${i}`, heroId: take(), team: t, isBot: true, spawnIndex: i });
  const game = buildGame(modeId, roster, seed);
  const session = new LocalSession(game);
  const bbs = {};
  for (const f of game.fighters) session.addController(new BotController(f, { difficulty, seed, blackboard: bbs[f.team] || (bbs[f.team] = { targets: new Map() }) }));
  let ticks = 0;
  while (!game.result && ticks < 60 * 60 * 6) { session.tick(SIM_STEP); game.drainEvents(); ticks++; }
  for (const f of game.fighters) {
    const s = stats[f.heroId];
    s.games++; s.dmg += f.damageDealt; s.kills += f.kills; s.deaths += f.deaths; s.secs += game.time;
    if (game.result?.winner === f.team) s.wins++;
    if (mode.ffa) s.rankSum += f.rank || 1;
  }
  return game.time;
}

const per = {};
for (const modeId of Object.keys(MODES)) {
  let total = 0;
  for (let i = 0; i < N; i++) total += play(modeId, 1000 + i);
  per[modeId] = (total / N).toFixed(0) + 's';
}
console.log(`局数/模式 ${N}，难度 ${difficulty}，平均时长`, per);
console.log('角色      局数  胜率   伤害/分  击杀/局 阵亡/局');
const rows = HERO_IDS.map((id) => {
  const s = stats[id];
  return { id, line: `${HEROES[id].name.padEnd(4, '　')}  ${String(s.games).padStart(4)}  ${((s.wins / s.games) * 100).toFixed(0).padStart(3)}%  ${String(Math.round(s.dmg / (s.secs / 60))).padStart(6)}  ${(s.kills / s.games).toFixed(2).padStart(6)}  ${(s.deaths / s.games).toFixed(2).padStart(6)}`, wr: s.wins / s.games };
});
rows.sort((a, b) => b.wr - a.wr).forEach((r) => console.log(r.line));
