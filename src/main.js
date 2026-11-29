// 启动与装配：把 横屏守卫 / 输入 / 会话(sim) / 渲染 / 音效 / 界面 连起来。
// 这里是唯一知道所有模块的地方；各模块之间互不 import。
import { OrientationGuard } from './platform/orientation.js';
import { InputManager } from './input/input-manager.js';
import { HumanController } from './control/controllers.js';
import { Renderer } from './render/renderer.js';
import { Sfx } from './audio/sfx.js';
import { Screens } from './ui/screens.js';
import { createMatch } from './match.js';

const $ = (s) => document.querySelector(s);
const app = $('#app'), canvas = $('#game');

const guard = new OrientationGuard({ app, overlay: $('#rotate-overlay'), motionButton: $('#btn-motion'), probe: $('#safe-probe') });
const renderer = new Renderer(canvas);
const input = new InputManager(canvas, guard, () => renderer.view);
const sfx = new Sfx();

const state = { match: null, human: null, lastSel: null, screen: 'menu', userPaused: false, resultShown: false };

const screens = new Screens({
  sfx,
  onStart: (sel) => { guard.requestLandscape(); startMatch(sel); },
  onResume: () => setPaused(false),
  onRestart: () => startMatch(state.lastSel),
  onMenu: () => { state.match = null; state.screen = 'menu'; input.enabled = false; screens.show('menu'); },
});

function startMatch(sel) {
  state.lastSel = sel;
  const m = createMatch({ modeId: sel.mode, playerHero: sel.hero, difficulty: sel.difficulty });
  state.match = m;
  state.human = m.session.addController(new HumanController(m.playerId, input, renderer.camera));
  renderer.resetFor(m.game);
  input.cancelAll();
  input.enabled = true;
  state.userPaused = false; state.resultShown = false; state.screen = 'game';
  screens.show(null);
  window.__game = m.game; // 调试 / 自动化测试用
}

function setPaused(p) {
  if (!state.match || state.match.game.result) return;
  state.userPaused = p;
  input.cancelAll();
  input.enabled = !p;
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
window.addEventListener('keydown', (e) => {
  if ((e.code === 'Escape' || e.code === 'KeyP') && state.screen === 'game') setPaused(!state.userPaused);
});
document.addEventListener('pointerdown', () => sfx.unlock(), { once: true });
document.addEventListener('visibilitychange', () => { if (document.hidden && state.match && !state.match.game.result) setPaused(true); });

// 横屏守卫：尺寸 / 可玩状态变化
guard.on('change', (s) => {
  renderer.resize(s.width, s.height, s.insets);
  if (!s.playable) input.cancelAll(); // 竖屏：取消所有拖拽
  document.body.classList.toggle('fs', OrientationGuard.isFullscreen());
});
guard.start();
renderer.resize(guard.state.width || innerWidth, guard.state.height || innerHeight, guard.state.insets);

// 主循环：竖屏 / 暂停 / 菜单 时 sim 不推进
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const m = state.match;
  const playable = guard.state.playable;
  const running = m && playable && !state.userPaused && state.screen === 'game';
  let alpha = 1;
  if (m) {
    if (running) alpha = m.session.update(dt);
    else m.session.resetAccumulator();
    const events = m.session.drainEvents();
    renderer.effects.onEvents(events, m.game, m.playerId, renderer.camera, sfx);
    if (m.game.result && !state.resultShown) {
      state.resultShown = true;
      input.enabled = false;
      setTimeout(() => { if (state.match === m) { state.screen = 'result'; screens.showResult(m.game, m.playerId); } }, 1400);
    }
  }
  if (!playable && !document.body.classList.contains('is-portrait')) return;
  renderer.draw({
    game: m?.game, localId: m?.playerId, alpha, dt, paused: !running,
    preview: running ? state.human?.preview : null,
    visual: m && state.screen === 'game' ? input.getVisual() : null,
  });
}
screens.show('menu');
requestAnimationFrame(frame);
