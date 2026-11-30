// 粒子与飘字特效：由 sim 事件驱动（渲染层只读事件，不改游戏状态）
import { THEME } from './theme.js';

const FX_COLOR = { pellet: '#ffb347', bolt: '#7ff5e6', lance: '#b8fff6', bomb: '#ffcf5a', bigbomb: '#ff8a3d', shard: '#b9a58a', orb: '#ffb0dc', slam: '#ffd23f', charge: '#cfd8e3', blade: '#ffe08a', slash: '#ff5c8a', shadow: '#8f6bd6', ice: '#bfeeff', icebomb: '#d8f6ff' };

export class Effects {
  constructor() { this.parts = []; this.texts = []; this.rings = []; this.arcs = []; this.feed = []; this.banners = []; this.kicks = new Map(); this.shakes = new Map(); this.punch = 0; }
  clear() { this.arcs.length = 0; this.parts.length = 0; this.texts.length = 0; this.rings.length = 0; this.feed.length = 0; this.banners.length = 0; this.kicks.clear(); this.shakes.clear(); }
  /** 射击后坐量 0..1（渲染角色时后移 + 压扁） */
  recoil(id) { return this.kicks.get(id) || 0; }
  /** 没子弹时弹药条抖动量 0..1 */
  ammoShake(id) { return this.shakes.get(id) || 0; }

  burst(x, y, color, n = 8, speed = 3, life = 0.4, size = 0.08) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.8);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, color, size });
    }
  }
  ring(x, y, r, color, life = 0.4) { this.rings.push({ x, y, r, color, life, max: life }); }
  text(x, y, str, color, size = 22, life = 0.9) { this.texts.push({ x, y, str, color, size, life, max: life }); }
  /** 伤害数字：同一目标短时间内的多段伤害合并成一个数字（散弹/连发更清晰） */
  damageText(id, x, y, amount, color) {
    const t = this.texts.find((q) => q.target === id && q.max - q.life < 0.3);
    if (t) { t.amount += amount; t.str = String(Math.round(t.amount)); t.life = t.max; t.size = t.amount >= 1000 ? 30 : 24; t.x = x; return; }
    this.texts.push({ target: id, amount, x: x + (Math.random() - 0.5) * 0.3, y, str: String(Math.round(amount)), color, size: amount >= 1000 ? 30 : 24, life: 0.9, max: 0.9 });
  }
  banner(str, color = '#fff', life = 2) { this.banners.push({ str, color, life, max: life }); }

  /** 消费 sim 事件。localIds：本机玩家 id（数组或单个） */
  onEvents(events, game, localIds, camera, sfx) {
    const ids = Array.isArray(localIds) ? localIds : [localIds];
    const isLocal = (id) => id != null && ids.includes(id);
    const localId = ids[0];
    const me = game.fighterById(localId);
    const myTeam = me ? me.team : 0;
    const visibleTo = (f) => !f || f.team === myTeam || f.vis?.[myTeam];
    for (const e of events) {
      switch (e.type) {
        case 'attack': {
          sfx?.play('shoot_' + (e.fx || 'pellet'), isLocal(e.id) ? 1 : 0.35);
          this.kicks.set(e.id, 1);
          const f = game.fighterById(e.id);
          if (f && visibleTo(f)) this.burst(f.x + Math.cos(f.facing) * 0.55, f.y - 0.3 + Math.sin(f.facing) * 0.55, FX_COLOR[e.fx] || '#fff', 4, 2.2, 0.12, 0.07);
          break;
        }
        case 'super':
          sfx?.play('super', isLocal(e.id) ? 1 : 0.5); this.ring(e.x, e.y, 1.2, '#ffd23f', 0.35); this.kicks.set(e.id, 1);
          if (isLocal(e.id) && camera) camera.shake = Math.min(1, camera.shake + 0.25);
          break;
        case 'superReady':
          if (isLocal(e.id)) { sfx?.play('ready', 0.8); const f = game.fighterById(e.id); if (f) this.ring(f.x, f.y, 1.0, '#ffd23f', 0.6); }
          break;
        case 'noAmmo':
          if (isLocal(e.id)) { this.shakes.set(e.id, 1); sfx?.play('empty', 0.6); }
          break;
        case 'bountyClaim': {
          const k = game.fighterById(e.id);
          this.text(e.x, e.y - 1.6, `+${e.stars}★`, '#ffd23f', 26, 1.3);
          if (isLocal(e.id)) sfx?.play('gem', 0.9);
          if (k && e.stars >= 4) this.banner(`${k.name} 夺得 ${e.stars} 颗星！`, e.team === myTeam ? THEME.teamA : THEME.teamB, 1.6);
          break;
        }
        case 'zoneMilestone':
          if (e.pct >= 50) this.banner(`${e.team === myTeam ? '我方' : '敌方'}占领 ${e.pct}%`, e.team === myTeam ? THEME.teamA : THEME.teamB, 1.4);
          break;
        case 'hit': this.burst(e.x, e.y, FX_COLOR[e.fx] || '#fff', 5, 2.5, 0.25, 0.06); break;
        case 'impact': this.burst(e.x, e.y, '#d8b98a', 4, 1.8, 0.25, 0.05); break;
        case 'damage': {
          const tgt = game.fighterById(e.id);
          if (tgt && !tgt.vis[myTeam] && tgt.team !== myTeam) break;
          const mine = e.team === myTeam;
          this.damageText(e.id, e.x, e.y - 1.1, e.amount, mine ? '#ff6b6b' : '#ffffff');
          if (isLocal(e.id)) { sfx?.play('hurt', 0.6); if (camera) camera.shake = Math.min(1, camera.shake + 0.12); }
          else if (isLocal(e.by)) sfx?.play('hit', 0.6);
          break;
        }
        case 'explosion':
          this.ring(e.x, e.y, e.r, FX_COLOR[e.fx] || '#ffcf5a', 0.45);
          this.burst(e.x, e.y, FX_COLOR[e.fx] || '#ffcf5a', 16, 4 * e.r, 0.5, 0.1);
          this.burst(e.x, e.y, 'rgba(80,60,50,0.6)', 8, 1.5, 0.8, 0.18);
          if (camera && me && Math.hypot(e.x - me.x, e.y - me.y) < 8) camera.shake = Math.min(1, camera.shake + 0.35 * e.r);
          sfx?.play('explode', 0.7);
          break;
        case 'wallBreak':
          this.burst(e.c + 0.5, e.r + 0.3, THEME.wallFront, 10, 3, 0.6, 0.12);
          sfx?.play('break', 0.5);
          break;
        case 'death': {
          this.burst(e.x, e.y - 0.4, '#ffffff', 18, 3.5, 0.7, 0.1);
          const v = game.fighterById(e.id), k = e.by != null ? game.fighterById(e.by) : null;
          if (v) this.feed.push({ t: 4, killer: k ? k.name : '毒雾', kTeam: k ? (k.team === myTeam ? 'A' : 'B') : 'N', victim: v.name, vTeam: v.team === myTeam ? 'A' : 'B' });
          if (this.feed.length > 4) this.feed.shift();
          sfx?.play(isLocal(e.id) ? 'lose_life' : 'ko', 0.7);
          break;
        }
        case 'pickup':
          this.burst(e.x, e.y - 0.25, e.kind === 'gem' ? THEME.gem : THEME.cube, 8, 2, 0.4, 0.07);
          if (isLocal(e.id)) sfx?.play(e.kind === 'gem' ? 'gem' : 'cube', 0.8);
          break;
        case 'gemSpawn': this.burst(e.x, e.y, THEME.gemLight, 10, 2.5, 0.5, 0.06); break;
        case 'propDestroyed': this.burst(e.x, e.y - 0.3, '#a26a2c', 14, 3, 0.6, 0.12); sfx?.play('break', 0.6); break;
        case 'respawn': this.ring(e.x, e.y, 0.8, '#ffffff', 0.4); break;
        case 'countdownStart': {
          const st = game.modeState;
          this.banner(st.leader === myTeam ? '我方领先！坚持住！' : '敌方领先！快抢回宝石！', st.leader === myTeam ? THEME.teamA : THEME.teamB, 2.2);
          sfx?.play('alert', 0.8);
          break;
        }
        case 'sweep': {
          const f = game.fighterById(e.id);
          if (!f || visibleTo(f)) this.arcs.push({ x: e.x, y: e.y - 0.3, a: e.a, r: e.r, arc: (e.arc * Math.PI) / 180, color: FX_COLOR[e.fx] || '#fff', life: 0.18, max: 0.18 });
          break;
        }
        case 'stun':
          this.ring(e.x, e.y, 0.9, '#bfeeff', 0.4);
          if (isLocal(e.id)) { this.text(e.x, e.y - 1.7, '冻住了！', '#bfeeff', 22, 0.9); sfx?.play('freeze', 0.8); }
          break;
        case 'cloak': {
          const f = game.fighterById(e.id);
          this.burst(e.x, e.y - 0.4, '#8f6bd6', 14, 2.5, 0.5, 0.1);
          if (f && f.team === myTeam) sfx?.play('cloak', isLocal(e.id) ? 0.9 : 0.4);
          break;
        }
        case 'catch': if (isLocal(e.id)) sfx?.play('catch', 0.4); break;
        case 'goal': {
          const mine = e.team === myTeam;
          this.banner(mine ? '进球！我方得分' : '失球！敌方得分', mine ? THEME.teamA : THEME.teamB, 2);
          this.ring(e.x, e.y, 2.5, '#9ff3ff', 0.7); this.burst(e.x, e.y, '#9ff3ff', 30, 6, 0.8, 0.12);
          sfx?.play(mine ? 'win' : 'alert', 0.7);
          break;
        }
        case 'kick': this.burst(e.x, e.y - 0.3, e.super ? '#ffd23f' : '#9ff3ff', e.super ? 14 : 6, 3, 0.3, 0.08); break;
        case 'ballPickup': this.ring(e.x, e.y, 0.7, '#9ff3ff', 0.3); if (isLocal(e.id)) sfx?.play('gem', 0.7); break;
        case 'kickoff': this.banner('开球！', '#fff', 1.2); break;
        case 'roundStart': this.banner(`第 ${e.round} 回合`, '#fff', 1.8); break;
      }
    }
  }

  update(dt) {
    for (const [id, k] of this.kicks) { const n = k - dt * 7; if (n <= 0) this.kicks.delete(id); else this.kicks.set(id, n); }
    for (const [id, k] of this.shakes) { const n = k - dt * 3; if (n <= 0) this.shakes.delete(id); else this.shakes.set(id, n); }
    for (const p of this.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; }
    for (const t of this.texts) { t.life -= dt; t.y -= dt * 0.9; }
    for (const r of this.rings) r.life -= dt;
    for (const a of this.arcs) a.life -= dt;
    this.arcs = this.arcs.filter((a) => a.life > 0);
    for (const f of this.feed) f.t -= dt;
    for (const b of this.banners) b.life -= dt;
    this.parts = this.parts.filter((p) => p.life > 0);
    this.texts = this.texts.filter((t) => t.life > 0);
    this.rings = this.rings.filter((r) => r.life > 0);
    this.feed = this.feed.filter((f) => f.t > 0);
    this.banners = this.banners.filter((b) => b.life > 0);
  }

  drawWorld(ctx) {
    for (const a of this.arcs) { // 近战斩击：一道快速扫过的弧光
      const k = 1 - a.life / a.max;
      ctx.globalAlpha = Math.min(1, (a.life / a.max) * 1.6);
      ctx.strokeStyle = a.color; ctx.lineWidth = 0.22 * (1 - k) + 0.05; ctx.lineCap = 'round';
      const from = a.a - a.arc / 2, to = from + a.arc * Math.min(1, 0.35 + k * 1.3);
      ctx.beginPath(); ctx.arc(a.x, a.y, a.r * (0.75 + 0.2 * k), from, to); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.05;
      ctx.beginPath(); ctx.arc(a.x, a.y, a.r * (0.7 + 0.2 * k), from, to); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    for (const r of this.rings) {
      const k = 1 - r.life / r.max;
      ctx.globalAlpha = r.life / r.max;
      ctx.strokeStyle = r.color; ctx.lineWidth = 0.12 * (1 - k) + 0.02;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r * (0.4 + 0.6 * k), r.r * (0.4 + 0.6 * k) * 0.75, 0, 0, Math.PI * 2); ctx.stroke();
    }
    for (const p of this.parts) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  drawTexts(ctx, camera) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const s = camera.worldToScreen(t.x, t.y);
      const k = t.life / t.max;
      ctx.globalAlpha = Math.min(1, k * 2);
      ctx.font = `900 ${t.size * (k > 0.8 ? 1 + (k - 0.8) * 2 : 1)}px system-ui, sans-serif`;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.strokeText(t.str, s.x, s.y);
      ctx.fillStyle = t.color; ctx.fillText(t.str, s.x, s.y);
    }
    ctx.globalAlpha = 1;
  }
}
