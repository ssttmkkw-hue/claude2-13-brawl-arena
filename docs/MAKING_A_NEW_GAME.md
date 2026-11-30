# 如何基于本模板做新游戏

模板 = **操控层 + 世界地图层 + 实体/技能数据 + 模式插件 + AI + 渲染主题 + 横屏外壳**。大多数新游戏只需改数据和插件。

## 1. 只换皮（最快）
- `src/render/theme.js`：调色板、地面/墙/草丛绘制函数。
- `src/render/sprites.js`：每个角色的 `BODIES[id]` 与 `BODIES[id + '_w']`（武器）。也可改为加载图片精灵，只要保持 `drawHero(ctx, heroId, colors, x, y, opts)` 签名。
- `src/audio/sfx.js`：合成参数，或换成音频文件。
- `index.html` 标题、`manifest.webmanifest`。

## 2. 加角色
在 `src/data/heroes.js` 增加一项（下面是示意，实际的 `frost` 霜糖见源码）：
```js
icicle: {
  name: '冰锥', title: '冰锥射手', role: '控制', desc: '...',
  colors: { body: '#8fd3ff', accent: '#fff', dark: '#2f6f99' },
  hp: 3000, speed: 2.7, radius: 0.38,
  ammo: { max: 3, reload: 1.6 }, attackCooldown: 0.5,
  attack: { kind: 'spread', count: 3, spread: 18, speed: 14, range: 8, damage: 380, radius: 0.14, slow: { mul: 0.7, dur: 1 }, fx: 'ice', charge: 0.08 },
  super:  { kind: 'lob', range: 7, flight: 0.8, damage: 1200, splash: 2, stun: 1.2, fx: 'icebomb' },
  ai: { preferredRange: 6 },
}
```
然后在 `sprites.js` 画一个 `icicle` 造型（`BODIES.icicle` + 可选武器 `BODIES.icicle_w`），新的 `fx` 在 `renderer.drawProjectile` 和 `effects.js` 的 `FX_COLOR` 里加外观。菜单会自动出现新角色。

可用的攻击 `kind`：`spread`（散射）、`line`（单发，`pierce`/`breaksWalls` 可选）、`burst`（连发）、`lob`（抛投越墙）、`dash`（冲刺，`leap` 跳跃 / `knockback` 击退 / `cloak` 结束后隐身）、`deploy`（放置道具）、`boomerang`（回旋镖）、`nova`（环形齐射）、`sweep`（近战扇形，`arc` 角度）。
附加效果：`slow: {mul, dur}`、`stun: 秒`。

调完数值跑 `node tools/balance.mjs 40` 看各角色胜率是否在合理区间（全电脑对局，仅作参考）。

## 3. 加新攻击类型
```js
import { registerAttackKind, spawnProjectile } from './sim/attacks.js';
registerAttackKind('twin', (game, f, spec, aim, isSuper) => {
  const a = Math.atan2(aim.y, aim.x);
  for (const off of [-0.15, 0.15]) spawnProjectile(game, f, spec, a + off, isSuper);
});
```
如需新的子弹行为，参考回旋镖：给子弹加标记（`boomerang / returning`），在 `updateProjectiles` 中分支。瞄准指示在 `renderer.drawPreview` 里按 `kind` 加一个分支。

## 4. 加地图
`src/data/maps.js` 写 ASCII：`. # B X * ~ b r S G P`。用 `symmetry: 'point'`（上下对称 3v3）或 `'quad'`（四向对称混战）保证公平。`npm test` 会校验每行宽度。

## 5. 加模式
新建 `src/modes/xxx.js` 并在 `modes/index.js` 注册：
```js
export default {
  id: 'bounty', name: '赏金猎人', short: '3v3', map: 'split_canyon', desc: '...',
  teamSize: 3, teams: 2, respawnTime: 3,
  setup(game) { game.modeState.score = [0, 0]; },
  onDeath(game, victim, killer) { if (killer) game.modeState.score[killer.team]++; },
  update(game) { if (game.time > 120) game.endMatch({ winner: ..., reason: '时间到' }); },
  hud(game, myTeam) { return { kind: 'gems', mine: ..., theirs: ..., timeLeft: ... }; }, // 或新增 hud kind
  aiGoal(game, f, brain) { return { x, y, priority: 1 }; }, // 0 闲逛 1 推进 2 拾取 3 保命
};
```
新的 HUD 样式在 `render/hud.js` 的 `drawScoreboard` 里加一个 `kind` 分支。

更复杂的模式可参考 `crystal-ball.js`（晶球对决）：
- 模式自有物体（球）放在 `game.modeState` 里自己做物理，自动进快照、联网可用；
- `interceptAction` 改写按键含义（带球时攻击 = 射门）；
- `aiGoal` + `aiPost` 让 AI 理解新规则；
- `worldMarks` 返回 `{type:'goal'}` / `{type:'ball', sorted:true}`，在 `renderer.drawWorldMark` 里画。

## 6. 换操控
- 新输入设备（手柄）：仿照 `InputManager` 实现 `getMove / consumeActions / getAim / getVisual / cancelAll`。
- 本地双人：创建两个 `HumanController`，各自绑定不同键位的输入对象；渲染层可做分屏或共享镜头。
- 回合制/桌游：不用实时命令，改写 `LocalSession.tick` 为“收集所有玩家本回合命令后再 step”，`Game.step` 本身无需感知。

## 7. 更大的改造方向
- 不同视角：只换 `render/`，sim 不变（例如等距 2.5D）。
- 不同物理：替换 `world/tilemap.js` 的 `moveCircle`（如加入冰面滑行、传送带）。
- 桌游化：地图格就是棋盘，`pathfinding.js` 可直接用于移动范围计算，见 `MULTIPLAYER_IDEAS.md`。
