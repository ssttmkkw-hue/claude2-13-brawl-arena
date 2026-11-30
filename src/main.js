// 启动与装配：把 横屏守卫 / 输入 / 会话(sim) / 渲染 / 音效 / 界面 / 联机 连起来。
// 这里是唯一知道所有模块的地方；各模块之间互不 import。
import { OrientationGuard } from './platform/orientation.js';
import { InputManager } from './input/input-manager.js';
import { KeyboardPad, GamepadDevice, CompositeDevice } from './input/devices.js';
import { HumanController } from './control/controllers.js';
import { Renderer } from './render/renderer.js';
import { Sfx } from './audio/sfx.js';
import { Screens } from './ui/screens.js';
import { createMatch } from './match.js';
import { OnlineClient } from './net/online.js';
import { RemoteSession } from './net/remote-session.js';

const $ = (s) => document.querySelector(s);
const app = $('#app'), canvas = $('#game');

const guard = new OrientationGuard({ app, overlay: $('#rotate-overlay'), motionButton: $('#btn-motion'), probe: $('#safe-probe') });
const renderer = new Renderer(canvas);
const input = new InputManager(canvas, guard, () => renderer.view);
const togglePause = () => { if (state.screen === 'game') setPaused(!state.userPaused); };
const pads = [new GamepadDevice(0, { onPause: togglePause }), new GamepadDevice(1, { onPause: togglePause })];
const kb2 = new KeyboardPad();
const sfx = new Sfx();
const online = new OnlineClient();

// match: {game, session, locals:[{id, ctrl}], kind:'solo'|'local2'|'online', versus?}
const state = { match: null, lastSel: null, screen: 'menu', userPaused: false, resultShown: false };
const allDevices = [input, kb2, ...pads];
const setInputEnabled = (on) => { for (const d of allDevices) { d.enabled = on; if (!on) d.cancelAll(); } };

const screens = new Screens({
  sfx,
  onStart: (sel) => { guard.requestLandscape(); startLocal(sel); },
  onResume: () => setPaused(false),
  onRestart: () => (state.match?.kind === 'online' ? backToRoom() : startLocal(state.lastSel)),
  onMenu: () => toMenu(),
  onOnline: () => openOnline(),
});

function toMenu() {
  if (state.match?.kind === 'online') { state.match.session.dispose(); online.leave(); }
  state.match = null; state.screen = 'menu'; setInputEnabled(false); screens.show('menu');
}

function beginMatch(m) {
  state.match = m;
  renderer.resetFor(m.game);
  setInputEnabled(true);
  state.userPaused = false; state.resultShown = false; state.screen = 'game';
  $('#pause-note').hidden = m.kind !== 'online';
  $('#btn-restart').textContent = m.kind === 'online' ? '回到房间' : '重新开始';
  screens.show(null);
  window.__game = m.game; window.__match = m; // 调试 / 自动化测试用
}

function startLocal(sel) {
  state.lastSel = sel;
  const two = sel.players === 'coop' || sel.players === 'versus';
  const humans = [{ key: 'p1', name: two ? '玩家1' : '你', heroId: sel.hero, team: 0 }];
  if (two) humans.push({ key: 'p2', name: '玩家2', heroId: sel.hero2, team: sel.players === 'versus' ? 1 : 0 });
  const m = createMatch({ modeId: sel.mode, humans, difficulty: sel.difficulty });
  input.setScheme(two ? 'p1' : 'all');
  // 设备分配：单人 = 键鼠/触屏 + 任意手柄；双人 = P1 键鼠(WASD) + 第 2 手柄，P2 方向键 + 第 1 手柄
  const devs = two ? [new CompositeDevice([input, pads[1]]), new CompositeDevice([kb2, pads[0]])] : [new CompositeDevice([input, pads[0], pads[1]])];
  const locals = humans.map((h, i) => {
    const id = m.humanIds[h.key];
    return { id, ctrl: m.session.addController(new HumanController(id, devs[i], renderer.camera)) };
  });
  beginMatch({ game: m.game, session: m.session, locals, kind: two ? 'local2' : 'solo', versus: sel.players === 'versus' ? locals.map((l) => l.id) : null });
}

// ---------- 联机 ----------
function openOnline() {
  state.screen = 'online';
  screens.show('online');
  screens.renderRoom(online.room, online.clientId);
  if (online.status === 'offline') screens.setOnlineStatus('');
}
function backToRoom() {
  state.match?.session.dispose?.();
  state.match = null; setInputEnabled(false);
  openOnline();
}
screens.bindOnline({
  join: async (name, code) => {
    if (!code) return screens.setOnlineStatus('请输入房间号');
    try {
      screens.setOnlineStatus('连接服务器…');
      await online.connect(undefined, name);
      online.send({ t: 'hello', name });
      online.join(code, screens.sel.hero);
      screens.setOnlineStatus('');
    } catch (e) { screens.setOnlineStatus('连接失败：请确认是用 npm start 启动的服务器地址打开本页'); }
  },
  start: () => {
    online.config({ modeId: screens.sel.mode, difficulty: screens.sel.difficulty });
    online.start();
  },
  leave: () => { online.leave(); screens.renderRoom(null); },
  back: () => { if (online.room) online.leave(); toMenu(); },
  teams: (t) => online.config({ teams: t }),
});
online.on('room', (r) => { if (state.screen === 'online') screens.renderRoom(r, online.clientId); });
online.on('error', (msg) => screens.setOnlineStatus(msg));
online.on('ping', (ms) => screens.setPing(ms));
online.on('status', (s) => { if (s === 'offline') { screens.setPing(null); if (state.screen === 'online') { screens.renderRoom(null); screens.setOnlineStatus('已断开连接'); } } });
online.on('start', (msg) => {
  guard.requestLandscape?.(); // 不在点击回调里时会静默失败，无副作用
  input.setScheme('all');
  const session = new RemoteSession(online.transport, msg);
  const ctrl = session.addController(new HumanController(msg.fighterId, new CompositeDevice([input, pads[0], pads[1]]), renderer.camera));
  beginMatch({ game: session.game, session, locals: [{ id: msg.fighterId, ctrl }], kind: 'online' });
});

function setPaused(p) {
  if (!state.match || state.match.game.result) return;
  state.userPaused = p;
  setInputEnabled(!p);
  screens.show(p ? 'pause' : null);
}

// HUD 按钮
$('#btn-pause').onclick = () => { sfx.play('click'); setPaused(true); };
const fsBtn = $('#btn-fullscreen');
fsBtn.hidden = !OrientationGuard.fullscreenSupported(); // iPhone 不支持元素全屏
fsBtn.onclick = () => { sfx.unlock(); guard.toggleFullscreen(); };
const muteBtn = $('#btn-mute');
const syncMute = () => { muteBtn.textContent = sfx.muted ? '🔇' : '🔊'; };
muteBtn.onclick = () => { sfx.unlock(); sfx.setMuted(!sfx.muted); syncMute(); };
syncMute();
window.addEventListener('keydown', (e) => { if (e.code === 'Escape' || e.code === 'KeyP') togglePause(); });
document.addEventListener('pointerdown', () => sfx.unlock(), { once: true });
document.addEventListener('keydown', () => sfx.unlock(), { once: true });
document.addEventListener('visibilitychange', () => { if (document.hidden && state.match && !state.match.game.result) setPaused(true); });

// 横屏守卫：尺寸 / 可玩状态变化
guard.on('change', (s) => {
  renderer.resize(s.width, s.height, s.insets);
  if (!s.playable) for (const d of allDevices) d.cancelAll(); // 竖屏：取消所有拖拽
  document.body.classList.toggle('fs', OrientationGuard.isFullscreen());
  // 矮屏（手机横屏）紧凑排版：按“画面”高度判断，不能用 CSS 媒体查询（伪横屏时媒体查询看到的是竖窗口）
  document.body.classList.toggle('compact', s.height < 520);
});
guard.start();
renderer.resize(guard.state.width || innerWidth, guard.state.height || innerHeight, guard.state.insets);

// 主循环：竖屏 / 暂停 / 菜单 时本地 sim 不推进（联机时服务器权威，客户端只停止输入）
let last = performance.now();
let wasPlayable = guard.state.playable;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const m = state.match;
  const playable = guard.state.playable;
  const running = m && playable && !state.userPaused && state.screen === 'game';
  if (m && playable !== wasPlayable && !state.userPaused && state.screen === 'game') setInputEnabled(playable);
  wasPlayable = playable;
  let alpha = 1;
  if (m) {
    if (m.kind === 'online') alpha = m.session.update(dt);
    else if (running) alpha = m.session.update(dt);
    else m.session.resetAccumulator();
    const events = m.session.drainEvents();
    renderer.effects.onEvents(events, m.game, m.locals.map((l) => l.id), renderer.camera, sfx);
    if (m.game.result && !state.resultShown) {
      state.resultShown = true;
      setInputEnabled(false);
      setTimeout(() => { if (state.match === m) { state.screen = 'result'; screens.showResult(m.game, m.locals[0].id, { versus: m.versus }); } }, 1400);
    }
  }
  if (!playable && !document.body.classList.contains('is-portrait')) return;
  renderer.draw({
    game: m?.game, alpha, dt, paused: !running,
    locals: m ? m.locals.map((l) => ({ id: l.id, preview: running ? l.ctrl.preview : null })) : [],
    visual: m && state.screen === 'game' && m.kind !== 'local2' ? input.getVisual() : null,
  });
}
screens.show('menu');
requestAnimationFrame(frame);
