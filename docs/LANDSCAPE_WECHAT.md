# 横屏 / 微信适配说明（本项目的实现）

依据：[横屏网页游戏与微信适配经验总结.md](./横屏网页游戏与微信适配经验总结.md)。采用其最终组合：**A 兜底 + B 暂停逻辑 + C 能锁就锁 + G 锁不了就转画面 + D/E 顺手加**。**不采用 F（整页强制旋转，竖屏也能玩）**。

| 方案 | 位置 | 做法 |
|---|---|---|
| A 纯 CSS | `styles.css` | `@media (orientation: portrait)` 显示 `#rotate-overlay`、隐藏 `#app`；JS 未加载也生效 |
| B JS 检测 + 暂停 | `src/platform/orientation.js` `evaluate()` | 用 **`innerHeight > innerWidth`** 判断（电脑窄窗口同样视为竖屏）；监听 `resize`、`orientationchange`（**+300ms、+600ms 再查**）、`visualViewport.resize`、`matchMedia`、`fullscreenchange`。不可玩时 `main.js` 不推进 sim，`input.cancelAll()` 取消所有拖拽 |
| C 全屏 + 锁定 | `requestLandscape()` | 只在**用户点击“开始对战”/全屏按钮的回调里**调用：先 `requestFullscreen()`，再 `screen.orientation.lock('landscape')`，失败静默 |
| G 重力 + CSS 旋转 | `onMotion()` / `apply()` | `devicemotion` 判断手机姿态（iOS 符号取反）；手机横拿、窗口 **0.8s 后仍是竖的** → 判定被 App 锁住，把 `#app` 宽高互换并 `rotate(±90deg)`；手机竖拿时始终拦截 |
| D PWA | `manifest.webmanifest` | `"orientation": "landscape"`, `"display": "fullscreen"` |
| E 国产浏览器 | `index.html` | `screen-orientation` / `x5-orientation` / `full-screen` / `x5-fullscreen` 等 meta |

## 触摸坐标反向换算
`OrientationGuard.toLocal(clientX, clientY)`：
- forced = 90：`{ x: clientY, y: innerWidth - clientX }`
- forced = -90：`{ x: innerHeight - clientY, y: clientX }`

Canvas 输入（摇杆）全部经过它再除以缩放得到逻辑坐标。DOM 按钮放在 `#app` 内部随之旋转，浏览器会自动做命中测试，无需换算。

## 重力感应权限（坑 2）
**先直接监听** `devicemotion`；1.5 秒内没有数据且存在 `DeviceMotionEvent.requestPermission`（iOS 13+）时，才在竖屏提示层显示「开启重力感应」按钮（点击里请求权限）。避免在新版 Chromium / 微信 XWeb 上误判。

经验文档提到的「手动横屏玩」兜底按钮**没有实现**：它本质上是让竖着拿的手机也能旋转画面来玩，与本项目“竖屏不能玩”的硬性要求冲突。

## 微信标题栏（坑 3）
全屏与方向锁定拆开处理：点「开始对战」时调用 `requestFullscreen()`（微信安卓 XWeb 支持，可盖住标题栏），方向交给方案 G；HUD 左上角有全屏按钮，被返回手势退出后可一键恢复。iPhone 不支持元素全屏，此时隐藏全屏按钮（iPhone 微信标题栏无法去掉）。

## 安全区 / 刘海
- `viewport-fit=cover`；隐藏的 `#safe-probe` 用 `padding: env(safe-area-inset-*)`，JS 读取其计算值。
- 伪横屏时把竖屏的 inset **旋转到对应边**（90°：left←top、top←right、right←bottom、bottom←left），并给左右至少 16px 圆角留白。
- 写入 CSS 变量 `--sa-top/right/bottom/left`，HUD DOM 与 Canvas HUD（`renderer.view.insets`）、触屏控件布局（`input/layout.js`）都避开安全区。

## 尺寸与缩放
- 逻辑高度固定 **720**，宽度随屏幕比例（16:9 → 1280；20:9 → 1600），相机始终显示约 13 格高，宽屏多看一些两侧。
- **界面 CSS 不使用 vw/vh**（伪横屏时它们指向竖屏窗口），统一用 JS 设置的 `--u = 画面高度 / 100`。
- `[hidden] { display: none !important; }` 避免 `display:flex` 让 hidden 失效。

## 软键盘
联机大厅有昵称/房间号输入框。软键盘弹起时窗口高度骤减，竖窗口可能变成“宽 > 高”，伪横屏也会被误判为普通横屏而撤销旋转。处理：
- 触屏设备上**输入框聚焦期间冻结方向判定**（保持上一次状态，无论之前是可玩还是拦截）；
- 失焦（`focusout`）后 350ms、700ms 再判断两次（键盘收起后窗口尺寸延迟恢复）；
- 冻结期间若发生**真实转屏**（`orientationchange`）或重力感应发现**手机竖着拿回来**，立即 `blur()` 收起键盘并重新判断——保证“竖屏不能玩”不会被输入框绕过。

## 矮屏排版
手机横屏画面高度只有 ~390px，`--u` 很小。`main.js` 在画面高度 < 520 时给 body 加 `compact` 类（按**画面**高度判断，而不是 CSS 媒体查询——伪横屏时媒体查询看到的是竖窗口），菜单隐藏模式卡片的小字说明、改在角色说明下方显示当前模式说明，并放大按钮文字。

## 其它
- 页面切到后台（`visibilitychange`）自动暂停；`blur` 时清空按键与触点。
- 本地局域网测试（`HOST=0.0.0.0 npm start`）为 http，Chrome 在非安全上下文下**不派发 devicemotion**，所以方案 G 在局域网 http 下测不了；需 localhost 或 HTTPS（本项目不做公开部署）。

## 自动化验证
`tools/smoke.mjs`（Playwright + 本机 Chrome）17 项覆盖：桌面横屏可玩、窄窗口拦截并暂停、恢复、手机横屏触摸摇杆、手机竖屏拦截、微信 UA 竖窗口 + 注入重力 → 0.8s 内不旋转、0.8s 后伪横屏、旋转后 DOM 按钮可点、+90° 触摸坐标换算、竖拿回来后拦截并暂停、**-90° 伪横屏与触摸换算**、**软键盘弹起时冻结（用 CDP 固定屏幕方向模拟键盘压缩窗口）、收起后恢复、打字时竖拿立即拦截**。
**重力方向正负与微信真实全屏表现仍需真机确认。**
