// 对局装配：根据模式 + 人类玩家列表组装 Game、Session、控制器。与 DOM 无关（Node 测试 / 联网服务器也用它）。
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
 * 生成阵容（纯函数，服务器与客户端用同一份结果构造 Game）。
 * @param {object} mode
 * @param {Array<{key, name, heroId, team?}>} humans  team 缺省：都在 0 队
 * @returns {Array<{name, heroId, team, isBot, spawnIndex, key?}>}
 */
export function buildRoster(mode, humans, rng) {
  const names = BOT_NAMES.slice();
  const takeName = () => names.splice(rng.int(0, names.length - 1), 1)[0] || '电脑';
  const roster = [];
  if (mode.ffa) {
    const hs = humans.slice(0, mode.teams);
    for (let i = 0; i < mode.teams; i++) {
      const h = hs[i];
      roster.push(h ? { name: h.name, heroId: h.heroId, team: i, isBot: false, spawnIndex: 0, key: h.key }
        : { name: takeName(), heroId: rng.pick(HERO_IDS), team: i, isBot: true, spawnIndex: 0 });
    }
    return roster;
  }
  // 团队模式：人类优先放中路（spawnIndex 1），其余按 0、2 补
  const slotOrder = [1, 0, 2, 3, 4, 5].slice(0, mode.teamSize);
  for (let t = 0; t < mode.teams; t++) {
    const mine = humans.filter((h) => (h.team ?? 0) === t).slice(0, mode.teamSize);
    const pool = HERO_IDS.filter((id) => !mine.some((h) => h.heroId === id));
    const slots = new Array(mode.teamSize).fill(null);
    mine.forEach((h, i) => { slots[slotOrder[i]] = h; });
    for (let i = 0; i < mode.teamSize; i++) {
      const h = slots[i];
      if (h) roster.push({ name: h.name, heroId: h.heroId, team: t, isBot: false, spawnIndex: i, key: h.key });
      else {
        const heroId = pool.length ? pool.splice(rng.int(0, pool.length - 1), 1)[0] : rng.pick(HERO_IDS);
        roster.push({ name: takeName(), heroId, team: t, isBot: true, spawnIndex: i });
      }
    }
  }
  return roster;
}

/** 按阵容构造 Game（客户端镜像也走这里，保证 fighter.id 与服务器一致） */
export function buildGame(modeId, roster, seed) {
  const mode = MODES[modeId];
  if (!mode) throw new Error(`未知模式 ${modeId}`);
  const world = loadMap(MAPS[mode.map]);
  return new Game({ world, mode, roster, seed });
}

/**
 * @param {object} o
 * @param {string} o.modeId
 * @param {Array}  [o.humans]      [{key, name, heroId, team}]；空数组 = 全电脑
 * @param {string} [o.playerHero]  兼容旧接口：单个人类玩家
 * @returns {{game, session, playerId, humanIds: Object<key, fighterId>}}
 */
export function createMatch({ modeId, humans = null, playerHero = null, playerName = '你', difficulty = 'normal', seed = (Date.now() & 0xffff) || 1 }) {
  const mode = MODES[modeId];
  if (!humans) humans = playerHero ? [{ key: 'p1', name: playerName, heroId: playerHero, team: 0 }] : [];
  const rng = createRng(seed);
  const roster = buildRoster(mode, humans, rng);
  const game = buildGame(modeId, roster, seed);
  const session = new LocalSession(game);
  const humanIds = {};
  const blackboards = {}; // 同队电脑共享的“黑板”（集火目标等）
  game.fighters.forEach((f, i) => {
    if (f.isBot) {
      const bb = blackboards[f.team] || (blackboards[f.team] = { targets: new Map() });
      session.addController(new BotController(f, { difficulty, seed, blackboard: bb }));
    } else humanIds[roster[i].key] = f.id;
  });
  const playerId = humans.length ? humanIds[humans[0].key] : null;
  return { game, session, playerId, humanIds, roster, seed };
}
export { MODES, HEROES };
