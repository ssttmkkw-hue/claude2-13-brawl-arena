// 粒子与飘字特效：由 sim 事件驱动（渲染层只读事件，不改游戏状态）
import { THEME } from './theme.js';

const FX_COLOR = { pellet: '#ffb347', bolt: '#7ff5e6', lance: '#b8fff6', bomb: '#ffcf5a', bigbomb: '#ff8a3d', shard: '#b9a58a', orb: '#ffb0dc', slam: '#ffd23f', charge: '#cfd8e3' };

export class Effects {
  constructor() { this.parts = []; this.texts = []; this.rings = []; this.feed = []; this.banners = []; }
  clear() { this.parts.length = 0; this.texts.length = 0; this.rings.length = 0; this.feed.length = 0; this.banners.length = 0; }

  burst(x, y, color, n = 8, speed = 3, life = 0.4, size = 0.08) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.8);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, color, size });
    }
  }
  ring(x, y, r, color, life = 0.4) { this.rings.push({ x, y, r, color, life, max: life }); }
  text(x, y, str, color, size = 22, life = 0.9) { this.texts.push({ x, y, str, color, size, life, max: life }); }
  banner(str, color = '#fff', life = 2) { this.banners.push({ str, color, life, max: life }); }

  /** 消费 sim 事件 */
  onEvents(events, game, localId, camera, sfx) {
    const me = game.fighterById(localId);
    const myTeam = me ? me.team : 0;
    for (const e of events) {
      switch (e.type) {
        case 'attack': sfx?.play('shoot_' + (e.fx || 'pellet'), e.id === localId ? 1 : 0.35); break;
        case 'super': sfx?.play('super', e.id === localId ? 1 : 0.5); this.ring(e.x, e.y, 1.2, '#ffd23f', 0.35); break;
        case 'hit': this.burst(e.x, e.y, FX_COLOR[e.fx] || '#fff', 5, 2.5, 0.25, 0.06); break;
        case 'impact': this.burst(e.x, e.y, '#d8b98a', 4, 1.8, 0.25, 0.05); break;
        case 'damage': {
          const tgt = game.fighterById(e.id);
          if (tgt && !tgt.vis[myTeam] && tgt.team !== myTeam) break;
          const mine = e.team === myTeam;
          this.text(e.x + (Math.random() - 0.5) * 0.4, e.y - 1.1, String(Math.round(e.amount)), mine ? '#ff6b6b' : '#ffffff', e.amount >= 1000 ? 28 : 22);
          if (e.id === localId) sfx?.play('hurt', 0.6);
          else if (e.by === localId) sfx?.play('hit', 0.6);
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
          sfx?.play(e.id === localId ? 'lose_life' : 'ko', 0.7);
          break;
        }
        case 'pickup':
          this.burst(e.x, e.y - 0.25, e.kind === 'gem' ? THEME.gem : THEME.cube, 8, 2, 0.4, 0.07);
          if (e.id === localId) sfx?.play(e.kind === 'gem' ? 'gem' : 'cube', 0.8);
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
        case 'roundStart': this.banner(`第 ${e.round} 回合`, '#fff', 1.8); break;
      }
    }
  }

  update(dt) {
    for (const p of this.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; }
    for (const t of this.texts) { t.life -= dt; t.y -= dt * 0.9; }
    for (const r of this.rings) r.life -= dt;
    for (const f of this.feed) f.t -= dt;
    for (const b of this.banners) b.life -= dt;
    this.parts = this.parts.filter((p) => p.life > 0);
    this.texts = this.texts.filter((t) => t.life > 0);
    this.rings = this.rings.filter((r) => r.life > 0);
    this.feed = this.feed.filter((f) => f.t > 0);
    this.banners = this.banners.filter((b) => b.life > 0);
  }

  drawWorld(ctx) {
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
