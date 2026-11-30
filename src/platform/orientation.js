// 横屏守卫：严格按 docs/横屏网页游戏与微信适配经验总结.md 的组合方案
//   A 纯 CSS 兜底（styles.css 中 @media (orientation: portrait)）
//   B JS 宽高比检测 + 暂停逻辑（innerHeight > innerWidth 即竖屏，含电脑窄窗口）
//   C 用户点击时 全屏 + screen.orientation.lock('landscape')（能锁就锁）
//   G 重力感应 + CSS 旋转伪横屏（微信 / 系统锁竖屏：手机横拿但窗口仍是竖的 → 转画面）
//   D/E manifest + 国产浏览器 meta（index.html）
// 注意：手机竖着拿时始终拦截（不做“竖屏旋转后仍可玩”）。
import { Emitter } from '../core/emitter.js';

const UA = navigator.userAgent || '';
export const ENV = {
  isIOS: /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  isWeChat: /MicroMessenger/i.test(UA),
  isTouch: 'ontouchstart' in window || navigator.maxTouchPoints > 0,
};

const LOCK_DETECT_DELAY = 800;   // 横拿后窗口 0.8s 仍为竖 → 判定被 App 锁住
const MOTION_TIMEOUT = 1500;     // 1.5s 内没有重力数据 → 显示“开启重力感应”按钮（iOS）
const ORIENTATION_RECHECK = 300; // orientationchange 后窗口尺寸延迟更新
const KEYBOARD_SETTLE = 350;     // 软键盘收起后窗口尺寸恢复需要时间

/** 当前是否有文本输入框聚焦（触屏上意味着软键盘可能弹起） */
export function isEditing() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return el.isContentEditable || tag === 'TEXTAREA' || (tag === 'INPUT' && !/^(button|checkbox|radio|range|submit|reset|color|file|image)$/i.test(el.type));
}

export class OrientationGuard extends Emitter {
  constructor({ app, overlay, motionButton, probe }) {
    super();
    this.app = app; this.overlay = overlay; this.motionButton = motionButton; this.probe = probe;
    this.tilt = null;       // 由重力感应得出的手机姿态：0 竖拿 / 90 / -90 横拿 / null 未知
    this.forced = 0;        // 当前 CSS 伪横屏旋转角度
    this.gotMotion = false;
    this.pendingForce = null;
    this.state = { playable: false, portrait: true, forced: 0, width: 0, height: 0, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
    this.evaluate = this.evaluate.bind(this);
    this.onMotion = this.onMotion.bind(this);
  }

  start() {
    window.addEventListener('resize', this.evaluate);
    window.addEventListener('orientationchange', () => {
      if (isEditing()) document.activeElement.blur(); // 真转屏：收起键盘，解除冻结
      this.evaluate();
      setTimeout(this.evaluate, ORIENTATION_RECHECK);
      setTimeout(this.evaluate, ORIENTATION_RECHECK * 2);
    });
    window.visualViewport?.addEventListener('resize', this.evaluate);
    window.matchMedia?.('(orientation: portrait)').addEventListener?.('change', this.evaluate);
    document.addEventListener('fullscreenchange', () => { this.evaluate(); setTimeout(this.evaluate, ORIENTATION_RECHECK); });
    document.addEventListener('webkitfullscreenchange', () => { this.evaluate(); setTimeout(this.evaluate, ORIENTATION_RECHECK); });
    // 坑 2：先直接监听，收不到再请求权限
    if (ENV.isTouch) {
      window.addEventListener('devicemotion', this.onMotion);
      setTimeout(() => {
        if (!this.gotMotion && typeof window.DeviceMotionEvent?.requestPermission === 'function') this.motionButton.hidden = false;
      }, MOTION_TIMEOUT);
    }
    this.motionButton?.addEventListener('click', () => this.requestMotionPermission());
    // 软键盘：收起（失焦）后窗口尺寸会延迟恢复，多查两次
    document.addEventListener('focusout', () => {
      setTimeout(this.evaluate, KEYBOARD_SETTLE);
      setTimeout(this.evaluate, KEYBOARD_SETTLE * 2);
    });
    this.evaluate();
  }

  async requestMotionPermission() {
    try {
      const r = await window.DeviceMotionEvent.requestPermission();
      if (r === 'granted') { this.motionButton.hidden = true; window.addEventListener('devicemotion', this.onMotion); }
    } catch (e) { /* 用户拒绝或不支持：保持提示 */ }
  }

  onMotion(e) {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null) return;
    this.gotMotion = true;
    if (this.motionButton) this.motionButton.hidden = true;
    const s = ENV.isIOS ? -1 : 1;
    const x = a.x * s, y = a.y * s;
    let tilt = this.tilt;
    if (Math.abs(x) > 6 && Math.abs(x) > Math.abs(y) + 2) tilt = x > 0 ? 90 : -90; // 横拿
    else if (Math.abs(y) > 6 && Math.abs(y) > Math.abs(x) + 2) tilt = 0;           // 竖拿
    // 平放：保持上一次状态
    if (tilt !== this.tilt) {
      this.tilt = tilt;
      if (tilt === 0 && isEditing()) document.activeElement.blur(); // 竖着拿回来：收起键盘，立即拦截
      this.evaluate();
    }
  }

  evaluate() {
    // 软键盘弹起时窗口高度骤减：竖窗口可能“看起来”变成横的，伪横屏也会被误判为正常横屏。
    // 触屏设备上输入框聚焦期间冻结方向判定（保持上一次状态），失焦后再重新判断。
    // 注意：只冻结“已可玩”的状态——若此前是竖屏拦截，键盘弹起也不会解除拦截。
    if (ENV.isTouch && isEditing() && this.state.width) return;
    const w = window.innerWidth, h = window.innerHeight;
    const portraitWindow = h > w; // 关键经验 1：用宽高比判断
    let forced = this.forced;
    if (!portraitWindow) {
      forced = 0;
      this.cancelPending();
    } else if (ENV.isTouch && (this.tilt === 90 || this.tilt === -90)) {
      if (forced !== this.tilt) {
        // 横拿了但窗口还是竖的：等 0.8s 区分“正在正常转屏”与“被 App 锁住”
        if (!this.pendingForce || this.pendingForce.tilt !== this.tilt) {
          this.cancelPending();
          const tilt = this.tilt;
          this.pendingForce = { tilt, timer: setTimeout(() => {
            this.pendingForce = null;
            if (window.innerHeight > window.innerWidth && this.tilt === tilt) { this.forced = tilt; this.apply(); }
          }, LOCK_DETECT_DELAY) };
        }
      }
    } else {
      forced = 0; // 竖着拿：拦截
      this.cancelPending();
    }
    this.forced = forced;
    this.apply();
  }
  cancelPending() { if (this.pendingForce) { clearTimeout(this.pendingForce.timer); this.pendingForce = null; } }

  readInsets() {
    const cs = getComputedStyle(this.probe);
    const v = (p) => parseFloat(cs[p]) || 0;
    return { top: v('paddingTop'), right: v('paddingRight'), bottom: v('paddingBottom'), left: v('paddingLeft') };
  }

  apply() {
    const W = window.innerWidth, H = window.innerHeight;
    const forced = this.forced;
    const portraitWindow = H > W;
    const playable = !portraitWindow || forced !== 0;
    const body = document.body;
    body.classList.toggle('is-portrait', !playable);
    body.classList.toggle('forced-landscape', forced !== 0);
    const s = this.app.style;
    let width = W, height = H;
    if (forced) {
      width = H; height = W;
      s.width = H + 'px'; s.height = W + 'px';
      s.transformOrigin = '0 0';
      s.transform = forced === 90 ? `translateX(${W}px) rotate(90deg)` : `translateY(${H}px) rotate(-90deg)`;
    } else {
      s.width = W + 'px'; s.height = H + 'px';
      s.transform = ''; s.transformOrigin = '';
    }
    // 安全区：竖屏 env() 值随画面一起旋转到对应边；伪横屏时加最小圆角留白
    const raw = this.readInsets();
    let insets = raw;
    if (forced === 90) insets = { left: raw.top, top: raw.right, right: raw.bottom, bottom: raw.left };
    else if (forced === -90) insets = { left: raw.bottom, top: raw.left, right: raw.top, bottom: raw.right };
    if (forced) for (const k of ['left', 'right']) insets[k] = Math.max(insets[k], 16);
    this.app.style.setProperty('--sa-top', insets.top + 'px');
    this.app.style.setProperty('--sa-right', insets.right + 'px');
    this.app.style.setProperty('--sa-bottom', insets.bottom + 'px');
    this.app.style.setProperty('--sa-left', insets.left + 'px');
    this.app.style.setProperty('--u', (height / 100) + 'px');
    const prev = this.state;
    this.state = { playable, portrait: !playable, forced, width, height, insets };
    if (prev.playable !== playable || prev.width !== width || prev.height !== height || prev.forced !== forced) this.emit('change', this.state);
  }

  /** 触摸/鼠标坐标（client）→ 画面(#app)本地坐标 —— 伪横屏时反向换算 */
  toLocal(cx, cy) {
    if (this.forced === 90) return { x: cy, y: window.innerWidth - cx };
    if (this.forced === -90) return { x: window.innerHeight - cy, y: cx };
    return { x: cx, y: cy };
  }

  // ---------- C：全屏 + 方向锁定（必须在用户点击回调里调用） ----------
  static fullscreenSupported() {
    const el = document.documentElement;
    return !!(el.requestFullscreen || el.webkitRequestFullscreen);
  }
  static isFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  async requestLandscape() {
    const el = document.documentElement;
    try {
      if (!OrientationGuard.isFullscreen()) {
        if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      }
    } catch (e) { /* iPhone 不支持元素全屏；微信 iOS 标题栏无法去掉 */ }
    try { await screen.orientation?.lock?.('landscape'); } catch (e) { /* 微信 / iOS 不支持：交给方案 G */ }
    setTimeout(this.evaluate, ORIENTATION_RECHECK);
  }
  async toggleFullscreen() {
    if (OrientationGuard.isFullscreen()) {
      try { await (document.exitFullscreen?.() || document.webkitExitFullscreen?.()); } catch (e) {}
    } else await this.requestLandscape();
  }
}
