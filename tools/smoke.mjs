// 浏览器冒烟测试（Playwright + 本机 Chrome）。用法：PW_CORE=/path/to/playwright-core node tools/smoke.mjs
// 验证：桌面横屏可玩、窄窗口/竖屏拦截并暂停、微信伪横屏（重力注入）与触摸坐标换算、无控制台报错。
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE || 'playwright-core');
const OUT = 'tools/shots'; fs.mkdirSync(OUT, { recursive: true });
const PORT = 8123;
const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const URL = `http://127.0.0.1:${PORT}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const results = [];
const check = (name, ok, extra = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
function watch(page, tag) {
  page.on('pageerror', (e) => errors.push(`[${tag}] ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] console: ${m.text()}`); });
}
try {
  // 1. 桌面横屏
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage(); watch(page, 'desktop');
    await page.goto(URL); await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/1-menu.png` });
    await page.click('#btn-start'); await page.waitForTimeout(400);
    await page.evaluate(() => document.fullscreenElement && document.exitFullscreen());
    await page.keyboard.down('KeyW'); await page.waitForTimeout(1200); await page.keyboard.up('KeyW');
    await page.mouse.move(640, 200); await page.mouse.down(); await page.mouse.up();
    await page.keyboard.press('Space');
    await page.waitForTimeout(4000);
    const t1 = await page.evaluate(() => window.__game.time);
    check('desktop sim advances', t1 > 3, `t=${t1.toFixed(2)}`);
    await page.screenshot({ path: `${OUT}/2-desktop-game.png` });
    // 窄窗口 → 按竖屏处理并暂停
    await page.setViewportSize({ width: 600, height: 800 }); await page.waitForTimeout(500);
    const a = await page.evaluate(() => window.__game.time);
    await page.waitForTimeout(800);
    const b = await page.evaluate(() => window.__game.time);
    const overlay = await page.evaluate(() => getComputedStyle(document.querySelector('#rotate-overlay')).display);
    check('narrow window paused', a === b, `${a}→${b}`);
    check('narrow window overlay', overlay === 'flex', overlay);
    await page.screenshot({ path: `${OUT}/3-desktop-narrow.png` });
    await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(500);
    const c = await page.evaluate(() => window.__game.time);
    await page.waitForTimeout(500);
    const d = await page.evaluate(() => window.__game.time);
    check('resumes when wide', d > c);
    await ctx.close();
  }
  // 2. 手机横屏（触屏）
  {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage(); watch(page, 'mobile');
    await page.goto(URL); await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/4-mobile-menu.png` });
    await page.tap('#btn-start'); await page.waitForTimeout(500);
    await page.evaluate(() => document.fullscreenElement && document.exitFullscreen());
    await page.waitForTimeout(300);
    // 用 CDP 模拟一次左摇杆拖动 + 右侧轻点
    const cdp = await ctx.newCDPSession(page);
    const y0 = await page.evaluate(() => window.__game.fighters.find((f) => !f.isBot).y);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 120, y: 300, id: 1 }] });
    for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 120, y: 300 - i * 10, id: 1 }] }); await page.waitForTimeout(30); }
    await page.waitForTimeout(800);
    const y1 = await page.evaluate(() => window.__game.fighters.find((f) => !f.isBot).y);
    await page.screenshot({ path: `${OUT}/5-mobile-game.png` });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    check('touch joystick moves player up', y1 < y0 - 0.5, `${y0.toFixed(2)}→${y1.toFixed(2)}`);
    // 竖屏
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/6-mobile-portrait.png` });
    const p = await page.evaluate(() => document.body.classList.contains('is-portrait'));
    check('mobile portrait blocked', p);
    await ctx.close();
  }
  // 3. 微信：竖窗口 + 重力注入 → 伪横屏；触摸坐标换算
  {
    const ua = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0 Mobile Safari/537.36 XWEB/1160 MicroMessenger/8.0.47';
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: ua, deviceScaleFactor: 2 });
    const page = await ctx.newPage(); watch(page, 'wechat');
    await page.goto(URL); await page.waitForTimeout(400);
    const motion = (x, y) => page.evaluate(([x, y]) => window.dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x, y, z: 0 } })), [x, y]);
    await motion(0, 9.8); await page.waitForTimeout(300);
    check('wechat upright → blocked', await page.evaluate(() => document.body.classList.contains('is-portrait')));
    await motion(9.8, 0); await page.waitForTimeout(400);
    check('wechat tilt not yet forced (<0.8s)', await page.evaluate(() => !document.body.classList.contains('forced-landscape')));
    await page.waitForTimeout(600);
    check('wechat forced landscape after 0.8s', await page.evaluate(() => document.body.classList.contains('forced-landscape')));
    await page.screenshot({ path: `${OUT}/7-wechat-forced-menu.png` });
    // DOM 按钮在旋转后仍可点击：点“开始对战”的屏幕位置
    const box = await page.evaluate(() => { const r = document.querySelector('#btn-start').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await page.touchscreen.tap(box.x, box.y); await page.waitForTimeout(600);
    const started = await page.evaluate(() => !!window.__game);
    check('wechat start button tap works rotated', started);
    if (started) {
      await page.evaluate(() => document.fullscreenElement && document.exitFullscreen());
      // 画面坐标 (120, 300)（画面左下 = 移动区）→ 屏幕坐标：forced=90 时 cx = W - y, cy = x
      const W = 390;
      const toScreen = (x, y) => ({ x: W - y, y: x });
      const cdp = await ctx.newCDPSession(page);
      const y0 = await page.evaluate(() => window.__game.fighters.find((f) => !f.isBot).y);
      const s0 = toScreen(120, 300);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...s0, id: 1 }] });
      for (let i = 1; i <= 6; i++) { const s = toScreen(120, 300 - i * 10); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...s, id: 1 }] }); await page.waitForTimeout(30); }
      await page.waitForTimeout(800);
      const y1 = await page.evaluate(() => window.__game.fighters.find((f) => !f.isBot).y);
      await page.screenshot({ path: `${OUT}/8-wechat-forced-game.png` });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      check('wechat touch coords converted (moves up)', y1 < y0 - 0.5, `${y0.toFixed(2)}→${y1.toFixed(2)}`);
      // 竖着拿回来 → 拦截 + 暂停
      await motion(0, 9.8); await page.waitForTimeout(300);
      const a = await page.evaluate(() => window.__game.time); await page.waitForTimeout(500);
      const b = await page.evaluate(() => window.__game.time);
      check('wechat upright again → paused', a === b && await page.evaluate(() => document.body.classList.contains('is-portrait')));
      // 反方向横拿（-90°）：同样转画面，触摸换算方向相反：cx = y, cy = H - x
      await motion(-9.8, 0); await page.waitForTimeout(1000);
      const tf = await page.evaluate(() => document.querySelector('#app').style.transform);
      check('wechat -90 forced landscape', tf.includes('rotate(-90deg)') && !(await page.evaluate(() => document.body.classList.contains('is-portrait'))), tf);
      const H = 844;
      const toScreen2 = (x, y) => ({ x: y, y: H - x });
      const yA = await page.evaluate(() => window.__game.fighters.find((f) => !f.isBot).y);
      const t0 = toScreen2(120, 300);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...t0, id: 2 }] });
      for (let i = 1; i <= 6; i++) { const s = toScreen2(120, 300 - i * 10); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...s, id: 2 }] }); await page.waitForTimeout(30); }
      await page.waitForTimeout(800);
      const yB = await page.evaluate(() => window.__game.fighters.find((f) => !f.isBot).y);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      check('wechat -90 touch coords converted (moves up)', yB < yA - 0.5, `${yA.toFixed(2)}→${yB.toFixed(2)}`);
    }
    await ctx.close();
  }
  // 4. 软键盘：伪横屏下聚焦输入框，窗口被键盘压扁成“横的”也不能误判（冻结方向判定），失焦后恢复
  {
    const ua = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0 Mobile Safari/537.36 XWEB/1160 MicroMessenger/8.0.47';
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: ua });
    const page = await ctx.newPage(); watch(page, 'keyboard');
    await page.goto(URL); await page.waitForTimeout(400);
    await page.evaluate(() => window.dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: 9.8, y: 0, z: 0 } })));
    await page.waitForTimeout(1100);
    await page.evaluate(() => { document.querySelector('#btn-online').click(); document.querySelector('#ol-name').focus(); });
    // 键盘弹起：窗口变成 390×300（宽>高），但屏幕方向仍是竖的（不触发 orientationchange）——用 CDP 精确模拟
    const kcdp = await ctx.newCDPSession(page);
    const metrics = (h) => kcdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: h, deviceScaleFactor: 1, mobile: true, screenOrientation: { type: 'portraitPrimary', angle: 0 } });
    await metrics(300); await page.waitForTimeout(400);
    const frozen = await page.evaluate(() => document.body.classList.contains('forced-landscape') && document.querySelector('#app').style.transform.includes('rotate(90deg)'));
    check('keyboard open keeps forced landscape (frozen)', frozen);
    await metrics(844);
    await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(900);
    check('keyboard closed → still forced landscape', await page.evaluate(() => document.body.classList.contains('forced-landscape')));
    // 竖着拿回来：即使输入框聚焦也要立即拦截（自动收起键盘）
    await page.evaluate(() => document.querySelector('#ol-name').focus());
    await page.evaluate(() => window.dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: 0, y: 9.8, z: 0 } })));
    await page.waitForTimeout(300);
    check('upright while typing → blocked', await page.evaluate(() => document.body.classList.contains('is-portrait') && !document.querySelector('input:focus')));
    await ctx.close();
  }
} finally {
  await browser.close(); srv.kill();
}
console.log(results.join('\n'));
if (errors.length) console.log('ERRORS:\n' + errors.join('\n'));
process.exit(results.some((r) => r.startsWith('FAIL')) || errors.length ? 1 : 0);
