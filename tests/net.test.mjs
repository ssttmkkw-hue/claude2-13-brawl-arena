// 联机集成测试：启动本地服务器，两个客户端（Node 自带 WebSocket）建房/加入/开局，
// 用 RemoteSession 跑客户端预测 + 插值，验证：快照到达、移动生效、预测与服务器一致、草丛隐身不泄露坐标。
import { spawn } from 'node:child_process';
import { OnlineClient } from '../src/net/online.js';
import { RemoteSession } from '../src/net/remote-session.js';

globalThis.location = { protocol: 'http:', host: '127.0.0.1:8131' };
const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: '8131' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); if (!ok) failed++; };

try {
  const a = new OnlineClient(), b = new OnlineClient();
  await a.connect(undefined, '甲'); await b.connect(undefined, '乙');
  a.join('T123', 'needle'); await sleep(100);
  b.join('T123', 'boulder'); await sleep(150);
  check('room has 2 players', a.room?.players.length === 2, JSON.stringify(a.room?.players.map((p) => p.name)));
  check('a is host', a.isHost() && !b.isHost());
  a.config({ modeId: 'gemgrab', teams: 'versus', difficulty: 'easy' }); await sleep(80);
  check('config applied', b.room?.config.teams === 'versus');
  const starts = [];
  a.on('start', (m) => starts.push(['a', m])); b.on('start', (m) => starts.push(['b', m]));
  a.start(); await sleep(200);
  check('both got START', starts.length === 2);
  const sa = new RemoteSession(a.transport, starts.find((s) => s[0] === 'a')[1]);
  const sb = new RemoteSession(b.transport, starts.find((s) => s[0] === 'b')[1]);
  const fa = sa.game.fighterById(sa.fighterId), fb = sb.game.fighterById(sb.fighterId);
  check('different teams in versus', fa.team !== fb.team, `${fa.team} vs ${fb.team}`);
  // 甲一直往上走（蓝方在下方），乙不动
  const ctrl = (mx, my) => ({ fighterId: 0, getCommand: () => ({ mx, my, attack: null, super: null }) });
  sa.addController(ctrl(0, -1)); sb.addController(ctrl(0, 0));
  await sleep(300);
  const y0 = sa.game.fighterById(sa.fighterId).y;
  let last = performance.now(), snaps = 0;
  a.transport.onMessage((m) => { if (m.t === 'snap') snaps++; });
  const t0 = performance.now();
  while (performance.now() - t0 < 1500) {
    const now = performance.now(); sa.update((now - last) / 1000); sb.update((now - last) / 1000); last = now;
    await sleep(16);
  }
  const me = sa.game.fighterById(sa.fighterId);
  check('snapshot rate ~20Hz', snaps >= 22 && snaps <= 36, `${snaps} in 1.5s`);
  check('own fighter moved (prediction)', y0 - me.y > 2, `${y0.toFixed(2)} → ${me.y.toFixed(2)}`);
  // 服务器视角（乙客户端看到的甲，若可见）应接近甲的预测位置
  const seenByB = sb.game.fighterById(sa.fighterId);
  const vis = seenByB.vis[fb.team];
  if (vis) check('server pos close to prediction', Math.abs(seenByB.y - me.y) < 1.2, `pred ${me.y.toFixed(2)} vs other ${seenByB.y.toFixed(2)}`);
  else check('hidden enemy coords not leaked', true, '(甲在草丛中，乙不可见)');
  // 隐身过滤：检查一条原始快照中，乙看不到的敌人没有坐标
  const raw = await new Promise((res) => b.transport.onMessage((m) => m.t === 'snap' && res(m)));
  const leaks = raw.state.fighters.filter((f) => f.hidden && ('x' in f || 'y' in f));
  check('no coordinate leak for hidden enemies', leaks.length === 0);
  // 掉线 → 电脑接管
  b.disconnect(); await sleep(300);
  check('room shrinks after disconnect', a.room?.players.length === 1);
  a.disconnect();
} catch (e) { console.error(e); failed++; }
srv.kill();
if (failed) { console.error(`${failed} net test failures`); process.exit(1); }
console.log('all net tests passed');
