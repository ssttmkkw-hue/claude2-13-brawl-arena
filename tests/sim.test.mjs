// 无头模拟测试：全电脑对局在 Node 中跑完（验证 sim/AI/模式不依赖 DOM 且能正常结束）
import { createMatch } from '../src/match.js';
import { MODE_IDS } from '../src/modes/index.js';
import { MAPS } from '../src/data/maps.js';
import { loadMap } from '../src/world/map-loader.js';
import { SIM_STEP } from '../src/sim/game.js';

let failed = 0;
for (const [id, def] of Object.entries(MAPS)) {
  try { const w = loadMap(def); console.log(`map ${id}: ${w.map.w}x${w.map.h}`, Object.fromEntries(Object.entries(w.markers).map(([k, v]) => [k, v.length]))); }
  catch (e) { console.error('MAP FAIL', id, e.message); failed++; }
}
for (const modeId of MODE_IDS) {
  for (const seed of [1, 2, 3]) {
    const { game, session } = createMatch({ modeId, playerHero: null, difficulty: 'normal', seed });
    const stats = { attack: 0, super: 0, death: 0, wallBreak: 0, pickup: 0 };
    const maxTicks = 60 * 60 * 6;
    let t = 0;
    while (!game.result && t < maxTicks) {
      session.tick(SIM_STEP);
      for (const e of game.drainEvents()) if (e.type in stats) stats[e.type]++;
      t++;
    }
    const ok = !!game.result;
    if (!ok) failed++;
    console.log(`${ok ? 'OK ' : 'TIMEOUT'} ${modeId} seed=${seed} t=${game.time.toFixed(1)}s winner=${game.result?.winner} ${JSON.stringify(stats)}`);
    // 快照可序列化
    JSON.stringify(game.snapshot());
  }
}
if (failed) { console.error(`${failed} failures`); process.exit(1); }
console.log('all sim tests passed');
