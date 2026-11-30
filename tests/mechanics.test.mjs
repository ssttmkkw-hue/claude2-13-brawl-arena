// 技能机制单元测试：在一张空旷的小地图上摆放角色，直接下命令，检查新攻击类型与状态效果。
import { Game, SIM_STEP } from '../src/sim/game.js';
import { loadMap } from '../src/world/map-loader.js';
import { NO_COMMAND } from '../src/sim/rules.js';
import { buildGame } from '../src/match.js';

const ROWS = [
  '...............',
  '.......b.......',
  '...............',
  '...............',
  '.......#.......',
  '...............',
  '...............',
  '.......r.......',
  '...............',
  '...***.........',
  '...***.........',
];
const MODE = { id: 'test', respawnTime: null };
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); if (!ok) failed++; };

function setup(heroA, heroB) {
  const world = loadMap({ name: 'test', rows: ROWS });
  const game = new Game({ world, mode: MODE, roster: [
    { name: 'A', heroId: heroA, team: 0, spawnIndex: 0 },
    { name: 'B', heroId: heroB, team: 1, spawnIndex: 0 },
  ], seed: 1 });
  const [a, b] = game.fighters;
  return { game, a, b };
}
function run(game, secs, cmds = () => new Map()) {
  for (let i = 0; i < Math.round(secs / SIM_STEP); i++) game.step(SIM_STEP, cmds(i));
}
const place = (f, x, y) => { f.x = f.px = x; f.y = f.py = y; };

// 1. 回旋镖：去程 + 回程各命中一次，最终回到主人手里
{
  const { game, a, b } = setup('feather', 'boulder');
  place(a, 2.5, 2.5); place(b, 5.5, 2.5);
  const events = [];
  game.step(SIM_STEP, new Map([[a.id, { ...NO_COMMAND, attack: { x: 1, y: 0 } }]]));
  for (let i = 0; i < 200; i++) { game.step(SIM_STEP, new Map()); events.push(...game.drainEvents()); }
  const hits = events.filter((e) => e.type === 'damage' && e.id === b.id).length;
  check('boomerang hits twice (out + back)', hits === 2, `hits=${hits}`);
  check('boomerang caught by owner', events.some((e) => e.type === 'catch' && e.id === a.id) && game.projectiles.length === 0);
}
// 2. 回旋镖撞墙提前折返
{
  const { game, a } = setup('feather', 'boulder');
  place(a, 7.5, 6.5); // 墙在 (7,4)，正上方
  game.step(SIM_STEP, new Map([[a.id, { ...NO_COMMAND, attack: { x: 0, y: -1 } }]]));
  let returned = false, impact = false;
  for (let i = 0; i < 120; i++) {
    game.step(SIM_STEP, new Map());
    for (const e of game.drainEvents()) { if (e.type === 'impact') impact = true; if (e.type === 'catch') returned = true; }
  }
  check('boomerang bounces off wall and returns', impact && returned);
}
// 3. 近战横扫：扇形内命中，背后不命中，隔墙不命中
{
  const { game, a, b } = setup('shade', 'boulder');
  place(a, 3.5, 2.5); place(b, 5.0, 2.5);
  const hp0 = b.hp;
  game.step(SIM_STEP, new Map([[a.id, { ...NO_COMMAND, attack: { x: 1, y: 0 } }]]));
  check('sweep hits enemy in arc', b.hp < hp0, `${hp0}→${b.hp}`);
  a.cooldown = 0; const hp1 = b.hp;
  game.step(SIM_STEP, new Map([[a.id, { ...NO_COMMAND, attack: { x: -1, y: 0 } }]]));
  check('sweep misses enemy behind', b.hp === hp1);
  place(a, 7.5, 3.3); place(b, 7.5, 5.7); a.cooldown = 0; const hp2 = b.hp; // 中间隔着 (7,4) 的墙
  game.step(SIM_STEP, new Map([[a.id, { ...NO_COMMAND, attack: { x: 0, y: 1 } }]]));
  check('sweep blocked by wall', b.hp === hp2);
}
// 4. 减速：冰晶弹命中后移动变慢
{
  const { game, a, b } = setup('frost', 'boulder');
  place(a, 2.5, 6.5); place(b, 6.5, 6.5);
  game.step(SIM_STEP, new Map([[a.id, { ...NO_COMMAND, attack: { x: 1, y: 0 } }]]));
  run(game, 0.4);
  check('frost bolt applies slow', b.slowUntil > game.time && b.slowMul < 1, `mul=${b.slowMul}`);
  const x0 = b.x; run(game, 0.3, () => new Map([[b.id, { ...NO_COMMAND, mx: 0, my: -1 }]]));
  const slowDist = Math.abs(b.y - 6.5);
  place(b, x0, 6.5); b.slowUntil = 0;
  run(game, 0.3, () => new Map([[b.id, { ...NO_COMMAND, mx: 0, my: -1 }]]));
  const fastDist = Math.abs(b.y - 6.5);
  check('slowed fighter moves less', slowDist < fastDist * 0.75, `${slowDist.toFixed(2)} vs ${fastDist.toFixed(2)}`);
}
// 5. 眩晕：冰封雪球命中后不能移动/开火
{
  const { game, a, b } = setup('frost', 'spark');
  place(a, 2.5, 6.5); place(b, 6.5, 6.5);
  a.superCharge = 1;
  game.step(SIM_STEP, new Map([[a.id, { ...NO_COMMAND, super: { x: 4, y: 0 } }]]));
  run(game, 1.0);
  check('ice bomb stuns', b.stunUntil > game.time, `until=${b.stunUntil.toFixed(2)} t=${game.time.toFixed(2)}`);
  const pos = { x: b.x, y: b.y }, ammo = b.ammo;
  run(game, 0.3, () => new Map([[b.id, { ...NO_COMMAND, mx: 1, my: 0, attack: { x: -1, y: 0 } }]]));
  check('stunned fighter cannot move or shoot', b.x === pos.x && b.y === pos.y && b.ammo >= ammo);
  run(game, 1.5);
  const x1 = b.x; run(game, 0.3, () => new Map([[b.id, { ...NO_COMMAND, mx: 1, my: 0 }]]));
  check('stun wears off', b.x > x1);
}
// 6. 影袭冲刺后隐身：敌人看不见；靠近 / 出手后暴露
{
  const { game, a, b } = setup('shade', 'boulder');
  place(a, 2.5, 2.5); place(b, 12.5, 8.5);
  a.superCharge = 1;
  game.step(SIM_STEP, new Map([[a.id, { ...NO_COMMAND, super: { x: 5, y: 0 } }]]));
  run(game, 0.6);
  check('shade cloaked after dash', a.cloakUntil > game.time && !a.vis[b.team]);
  game.step(SIM_STEP, new Map([[a.id, { ...NO_COMMAND, attack: { x: 1, y: 0 } }]]));
  check('attacking breaks cloak', a.cloakUntil === 0 && a.vis[b.team]);
}
// 7. 环形齐射：8 发回旋镖
{
  const { game, a } = setup('feather', 'boulder');
  place(a, 7.5, 8.5); a.superCharge = 1;
  game.step(SIM_STEP, new Map([[a.id, { ...NO_COMMAND, super: { auto: true } }]]));
  check('nova spawns 8 boomerangs', game.projectiles.length === 8 && game.projectiles.every((p) => p.boomerang));
  JSON.stringify(game.snapshot());
}

// 8. 晶球对决：捡球 → 攻击键变射门（不消耗弹药）→ 进球得分并重新开球
{
  const roster = [0, 1, 2].flatMap((i) => [{ name: 'A' + i, heroId: 'spark', team: 0, spawnIndex: i }, { name: 'B' + i, heroId: 'spark', team: 1, spawnIndex: i }]);
  const game = buildGame('ball', roster, 1);
  const a = game.fighters.find((f) => f.team === 0);
  const st = game.modeState, goal = st.goals[1];
  place(a, st.ball.x, st.ball.y + 0.2);
  game.step(SIM_STEP, new Map());
  check('ball picked up on touch', st.ball.carrier === a.id);
  place(a, goal.cx, goal.cy + (goal.cy < game.map.h / 2 ? 4 : -4));
  const ammo = a.ammo;
  let scored = null, kicked = false;
  game.step(SIM_STEP, new Map([[a.id, { ...NO_COMMAND, attack: { auto: true } }]]));
  for (let i = 0; i < 90 && !scored; i++) { for (const e of game.drainEvents()) { if (e.type === 'goal') scored = e; if (e.type === 'kick') kicked = true; } game.step(SIM_STEP, new Map()); }
  check('attack while carrying = kick (no ammo used)', kicked && a.ammo >= ammo);
  check('kick into enemy goal scores', scored?.team === 0 && st.score[0] === 1, JSON.stringify(st.score));
  check('kickoff resets ball to center', st.ball.carrier == null && Math.abs(st.ball.x - game.map.w / 2) < 0.01);
  JSON.stringify(game.snapshot());
}

if (failed) { console.error(`${failed} mechanics failures`); process.exit(1); }
console.log('all mechanics tests passed');
