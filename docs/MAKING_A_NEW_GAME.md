# 如何基于本模板做新游戏

模板 = **操控层 + 世界地图层 + 实体/技能数据 + 模式插件 + AI + 渲染主题 + 横屏外壳**。大多数新游戏只需改数据和插件。

## 1. 只换皮（最快）
- `src/render/theme.js`：调色板、地面/墙/草丛绘制函数。
- `src/render/sprites.js`：每个角色的 `BODIES[id]` 与 `BODIES[id + '_w']`（武器）。也可改为加载图片精灵，只要保持 `drawHero(ctx, heroId, colors, x, y, opts)` 签名。
- `src/audio/sfx.js`：合成参数，或换成音频文件。
- `index.html` 标题、`manifest.webmanifest`。

## 2. 加角色
在 `src/data/heroes.js` 增加一项：
```js
frost: {
  name: '霜霜', title: '冰锥射手', role: '控制', desc: '...',
  colors: { body: '#8fd3ff', accent: '#fff', dark: '#2f6f99' },
  hp: 3000, speed: 2.7, radius: 0.38,
  ammo: { max: 3, reload: 1.6 }, attackCooldown: 0.5,
  attack: { kind: 'spread', count: 3, spread: 18, speed: 14, range: 8, damage: 380, radius: 0.14, fx: 'orb', charge: 0.08 },
  super:  { kind: 'lob', range: 7, flight: 0.8, damage: 1200, splash: 2, breaksWalls: false, fx: 'bigbomb' },
  ai: { preferredRange: 6 },
}
```
然后在 `sprites.js` 画一个 `frost` 造型。菜单会自动出现新角色。

## 3. 加新攻击类型
```js
import { registerAttackKind, spawnProjectile } from './sim/attacks.js';
registerAttackKind('ring', (game, f, spec, aim, isSuper) => {
  for (let i = 0; i < spec.count; i++) spawnProjectile(game, f, spec, (i / spec.count) * Math.PI * 2, isSuper);
});
```
如需新的子弹行为（回旋镖、弹跳），在 `updateProjectiles` 中按标记分支，或给子弹加 `update` 回调。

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

## 6. 换操控
- 新输入设备（手柄）：仿照 `InputManager` 实现 `getMove / consumeActions / getAim / getVisual / cancelAll`。
- 本地双人：创建两个 `HumanController`，各自绑定不同键位的输入对象；渲染层可做分屏或共享镜头。
- 回合制/桌游：不用实时命令，改写 `LocalSession.tick` 为“收集所有玩家本回合命令后再 step”，`Game.step` 本身无需感知。

## 7. 更大的改造方向
- 不同视角：只换 `render/`，sim 不变（例如等距 2.5D）。
- 不同物理：替换 `world/tilemap.js` 的 `moveCircle`（如加入冰面滑行、传送带）。
- 桌游化：地图格就是棋盘，`pathfinding.js` 可直接用于移动范围计算，见 `MULTIPLAYER_IDEAS.md`。
