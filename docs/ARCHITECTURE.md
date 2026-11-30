# 架构说明

零依赖、无构建步骤的原生 ES Module 项目。核心原则：**模拟（sim）与表现（输入/渲染/界面/平台）彻底分离**，模块之间只通过**数据**和**命令**通信。

```
index.html / styles.css        外壳 + 竖屏兜底 CSS（方案 A）
server.js                      零依赖本地静态服务器（仅开发用）
src/
  main.js                      唯一的“装配点”：把下面各层连起来（各层彼此不 import）
  match.js                     对局装配：模式 + 地图 + 阵容 → Game + Session + 控制器（DOM 无关）
  core/        math.js emitter.js            向量、可复现随机数、事件总线
  platform/    orientation.js                横屏守卫（A/B/C/G + 安全区 + toLocal）
  input/       input-manager.js layout.js devices.js   操控层：键鼠 + 触屏虚拟摇杆 + 第二键盘/手柄 → “原始意图”
  control/     controllers.js                控制器：意图/AI/网络 → 统一命令
  data/        heroes.js maps.js tiles.js    实体与技能数据、ASCII 地图、地块属性（纯数据）
  world/       tilemap.js map-loader.js pathfinding.js   世界地图层：碰撞、视线、寻路
  sim/         game.js attacks.js visibility.js rules.js 核心模拟（纯逻辑、固定步长）
  modes/       gem-grab showdown knockout hot-zone bounty crystal-ball shared  模式插件（胜负规则 + AI 目标 + HUD 数据）
  ai/          bot-brain.js                  电脑 AI（只看本队可见信息，输出与玩家相同的命令）
  net/         session.js remote-session.js online.js protocol.js transport.js   本地会话 / 联网客户端（预测 + 插值）
  render/      renderer.js camera.js theme.js sprites.js effects.js hud.js  Canvas 2D 渲染
  audio/       sfx.js                        WebAudio 合成音效（无素材）
  ui/          screens.js                    DOM 菜单 / 暂停 / 结算
server/      ws.js rooms.js    零依赖 WebSocket + 权威房间（Node 中直接 import src/sim）
tests/mechanics.test.mjs       技能机制单测（回旋镖、横扫、减速、眩晕、隐身、晶球射门）
tests/sim.test.mjs             Node 无头跑完所有模式（证明 sim 不依赖 DOM）
tests/net.test.mjs             起服务器 + 两个客户端：建房、开局、快照频率、预测、防透视
tools/smoke.mjs                Playwright 浏览器冒烟测试（横屏 / 竖屏 / 微信 ±90° 伪横屏 / 软键盘）
tools/balance.mjs              数值平衡统计（全电脑对局按角色汇总）
```

## 数据流（每帧）

```
 pointer/keyboard ──► InputManager ──意图──► HumanController ─┐
                                               BotBrain ──────┼─► 命令 {mx,my,attack,super}
                                  (服务器) RemoteController ─┘          │
                                                                         ▼
                              LocalSession.update(dt) ── 固定 1/60s ──► Game.step(dt, commands)
                                                                         │
                                         状态（只读）+ 事件队列 ◄────────┘
                                                │
                    Renderer.draw / Effects.onEvents / Sfx.play / Screens.showResult
```

### 命令（唯一的输入格式）
```js
{ mx, my,              // 移动方向，长度 ≤ 1
  attack: null | {auto:true} | {x, y},   // 普攻：自动瞄准 或 世界向量（长度=期望距离，抛投类用）
  super:  null | {auto:true} | {x, y} }  // 超级技能
```
人类、电脑、网络玩家产生的都是这个格式 —— 所以 AI 和联网玩家对 sim 来说没有区别。

### 事件（唯一的输出通道，除状态外）
`attack / super / hit / impact / damage / death / respawn / explosion / wallBreak / pickup / gemSpawn / propDestroyed / countdownStart / roundStart / roundEnd / matchEnd / sweep / stun / cloak / catch / goal / kick / ballPickup / kickoff …`
渲染特效、音效、击杀播报都只消费事件，不改状态。联网时服务器可直接转发事件。

## 各层职责与边界

| 层 | 可以依赖 | 不可以 |
|---|---|---|
| sim / modes / world / data / ai | core | DOM、window、Math.random（sim 内用 `game.rng`） |
| control | ai、core | 直接改 Game 状态 |
| input | platform（toLocal）、layout | 知道角色/世界 |
| render / audio / ui | data（只读）| 改 Game 状态 |
| net | sim（SIM_STEP） | 渲染 |

## 关键设计

- **固定步长 60Hz + 渲染插值**：`px/py` 记录上一步位置，渲染按 `alpha` 插值，高刷屏也平滑。
- **单位用“格”**：所有数据（射程、速度、半径）以地图格为单位，渲染再乘 `ppt`（每格像素）。
- **攻击类型注册表**：`sim/attacks.js` 的 `registerAttackKind(name, fn)`。现有 `spread / line / burst / lob / dash / deploy / boomerang / nova / sweep`，角色数据通过 `kind` 组合出不同手感。
- **状态效果**：技能数据里写 `slow: {mul, dur}`、`stun: 秒`，子弹 / 抛投 / 横扫命中时自动附带；冲刺写 `cloak: 秒` 结束后隐身。Fighter 上只有 `slowUntil / slowMul / stunUntil / cloakUntil` 几个到期时间字段，可直接进快照。移动速度统一走 `fighterSpeed(f, time)`（联网客户端预测也用它）。
- **模式插件**：`setup / update / onDeath / onPickup / onPropDestroyed / spawnPoint / hud / aiGoal / poison / worldMarks / badge / retreatPoint`，以及第 3 轮新增的：
  - `interceptAction(game, f, 'attack'|'super', aim)` → 返回 true 表示模式接管这次出手（晶球对决：带球时攻击 = 射门）
  - `aiPost(game, f, cmd, brain)` → 模式对 AI 命令做最后修正（带球时不乱开枪、够近就射门）
  - `aiEngageRange(game, f, atk)` → AI 主动交战距离（荒野求生前期先发育）
  - `worldMarks` 中带 `sorted: true` 的标记参与伪 3D 遮挡排序（晶球）
  Game 本身不知道“宝石”“毒雾”“球”。
- **草丛隐身**：`visibility.js` 每 tick 计算 `f.vis[team]`；渲染只画本队可见单位，AI 只能感知本队可见单位（不作弊）。
- **伪 3D**：墙体/草丛/单位按“底边 y”排序绘制，墙有顶面与正面；地面层缓存到离屏 canvas，地块被破坏（`map.version` 变化）时重建。
- **横屏守卫**独立在 `platform/`，只向外提供 `state.playable / width / height / insets` 和 `toLocal()`。主循环在 `!playable` 时不推进 sim。

## 联网（已实现局域网 v0）

- `LocalSession` 与 `RemoteSession` 接口一致：`addController / update(dt) / drainEvents / game`，`main.js` 不区分。
- 服务器 `server/rooms.js` 直接 import 同一份 `src/sim + modes + ai`，60Hz 推进、20Hz 下发快照；客户端只预测自己的移动并插值其他实体。详见 [NETWORK.md](./NETWORK.md)。
- `Game.snapshot()` / `applySnapshot()`：可 JSON 序列化的完整状态（地块变化为增量 `mapChanges`）。
