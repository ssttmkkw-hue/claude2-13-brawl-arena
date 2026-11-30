# 联网说明（局域网 v0）

> 仅用于本地 / 局域网开发测试。**不做公开部署，不开启 GitHub Pages。**

## 运行
```bash
HOST=0.0.0.0 npm start     # 同一进程提供静态文件 + /ws WebSocket
```
各设备打开 `http://<电脑IP>:8080` →「局域网联机」→ 填昵称和相同房间号（3~8 位字母数字）。第一个进房的是房主，可选模式、难度、分队（同队打电脑 / 分队对抗），点「开始」。最多 6 人，空位电脑补；对局中掉线的玩家由电脑接管。

## 架构

```
客户端（浏览器）                                服务器（Node，server/rooms.js）
HumanController ─命令─► RemoteSession ──INPUT{seq,cmd}──►  RemoteController（按 seq 排队，每 tick 消费一条）
                         │  本地预测自己的移动                       │
                         │  （fighterSpeed + moveCircle，与服务器同一套） LocalSession + Game.step（同一份 src/sim、modes、ai）
                         ▼                                          │ 60Hz
                  镜像 Game ◄── SNAPSHOT{ack,state,events} 20Hz ────┘ 按队伍过滤
                  （只承载状态，不跑规则）
                         │
               Renderer / Effects / HUD（和单机完全一样）
```

- **权威服务器**：`server/rooms.js` 直接 `import` `src/match.js`、`src/sim`、`src/modes`、`src/ai`，规则只有一份。客户端不能改血量、位置等任何状态，只能发命令。
- **零依赖 WebSocket**：`server/ws.js` 自己实现握手、分片、ping/close 帧编解码；消息一律 JSON 文本帧。
- **开局**：服务器广播 `START {modeId, seed, roster, fighterId}`，客户端用同样参数 `buildGame` 出“镜像 Game”，保证 fighter id、地图一致。
- **快照**：`Game.snapshot()`；地块变化为增量 `mapChanges`（只发上次之后的新变化）。
- **客户端预测**：只预测自己的移动；收到快照时丢弃 `seq ≤ ack` 的命令，用服务器位置重放剩余命令，误差小于 0.6 格时平滑吸收，否则直接对齐（被击退、冲刺等）。减速 / 眩晕通过 `fighterSpeed()` 同样参与预测，避免被冻住时“回弹”。
- **插值**：其他实体按“服务器时间 − 100ms”在相邻两帧快照之间插值，复用渲染层的 `px/py + alpha`。
- **防透视**：对每个客户端，看不见的敌人（草丛 / 隐身）只下发 `hidden:1` 和计分字段，不给坐标；这些敌人产生的带坐标事件也不转发（阵亡除外）。`tests/net.test.mjs` 有对应断言。
- **暂停**：联机不能真正暂停，暂停菜单只是停止本机输入。竖屏时同样停止输入（服务器继续）。

## 协议
见 `src/net/protocol.js`（JSON，字段 `t` 为类型）：`hello / join / leave / hero / config / start / input / ping` ↔ `welcome / room / start / snap / pong / end / error`。命令向量量化到 0.01。

## 测试
`node tests/net.test.mjs`：在随机端口起服务器，两个 Node 客户端建房、改配置、开局，检查快照频率（~20Hz）、预测、服务器位置与预测一致、隐藏敌人不泄露坐标、断线后房间收缩。

## 下一步
- 断线重连（按 clientId + token 回到原 fighter）。
- 快照增量压缩（只发变化字段）、二进制编码；带宽目前约 6 人 × 20Hz × 几 KB。
- 延迟补偿（服务器按客户端时间回溯命中判定）——目前高延迟下射击以服务器时刻为准。
- HTTPS / WSS（手机重力感应需要安全上下文；仍不做公开部署）。
