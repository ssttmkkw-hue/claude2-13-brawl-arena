// 对局装配：根据模式 + 选择的角色组装 Game、Session、控制器。与 DOM 无关（Node 测试也用它）。
import { Game } from './sim/game.js';
import { MODES } from './modes/index.js';
import { MAPS } from './data/maps.js';
import { HERO_IDS, HEROES } from './data/heroes.js';
import { loadMap } from './world/map-loader.js';
import { LocalSession } from './net/session.js';
import { BotController } from './control/controllers.js';
import { createRng } from './core/math.js';

const BOT_NAMES = ['小石', '阿满', '豆丁', '蓝莓', '团子', '可可', '奶糖', '栗子', '阿布', '米粒', '泡芙', '阿呆'];

/**
 * @param {object} o
 * @param {string} o.modeId
 * @param {string|null} o.playerHero  null = 全部为电脑（演示/测试）
 * @returns {{game, session, playerId}}
 */
export function createMatch({ modeId, playerHero = null, playerName = '你', difficulty = 'normal', seed = (Date.now() & 0xffff) || 1 }) {
  const mode = MODES[modeId];
  const world = loadMap(MAPS[mode.map]);
  const rng = createRng(seed);
  const names = BOT_NAMES.slice();
  const takeName = () => names.splice(rng.int(0, names.length - 1), 1)[0];
  const roster = [];
  if (mode.ffa) {
    for (let i = 0; i < mode.teams; i++) {
      const human = i === 0 && playerHero;
      roster.push({ name: human ? playerName : takeName(), heroId: human ? playerHero : rng.pick(HERO_IDS), team: i, isBot: !human, spawnIndex: 0 });
    }
  } else {
    for (let t = 0; t < mode.teams; t++) {
      const pool = HERO_IDS.slice();
      for (let i = 0; i < mode.teamSize; i++) {
        const human = t === 0 && i === 1 && playerHero; // 玩家在中路
        let heroId;
        if (human) heroId = playerHero;
        else heroId = pool.splice(rng.int(0, pool.length - 1), 1)[0] || rng.pick(HERO_IDS);
        roster.push({ name: human ? playerName : takeName(), heroId, team: t, isBot: !human, spawnIndex: i });
      }
    }
  }
  const game = new Game({ world, mode, roster, seed });
  const session = new LocalSession(game);
  let playerId = null;
  for (const f of game.fighters) {
    if (f.isBot) session.addController(new BotController(f, { difficulty, seed }));
    else playerId = f.id;
  }
  return { game, session, playerId };
}
export { MODES, HEROES };
