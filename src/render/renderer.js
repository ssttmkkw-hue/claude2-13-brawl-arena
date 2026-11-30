// 渲染层：只读 Game 状态 + 控制器的瞄准预览 + 输入可视状态，画到 Canvas 2D。
// 世界层用“格”为单位（ctx.scale(ppt)），伪 3D：按底边 y 排序绘制墙体/草丛/单位。
import { Camera } from './camera.js';
import { THEME, buildFloorCanvas, drawTall, drawBush } from './theme.js';
import { drawHero, drawGem, star } from './sprites.js';
import { Effects } from './effects.js';
import { drawScoreboard, drawOverhead, drawControls, drawFeed, drawBanners, drawCenterText } from './hud.js';

const lerp = (a, b, t) => a + (b - a) * t;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = new Camera();
    this.effects = new Effects();
    this.view = { w: 1280, h: 720, scale: 1, dpr: 1, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
    this.floor = null; this.floorVersion = -1; this.floorMap = null;
    this.t = 0;
  }

  /** 视口：cssW/cssH 为 #app 的 CSS 像素尺寸（伪横屏时已交换宽高） */
  resize(cssW, cssH, insetsPx) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = cssH / 720;
    this.canvas.style.width = cssW + 'px'; this.canvas.style.height = cssH + 'px';
    this.canvas.width = Math.round(cssW * dpr); this.canvas.height = Math.round(cssH * dpr);
    const ins = {};
    for (const k of ['top', 'right', 'bottom', 'left']) ins[k] = (insetsPx[k] || 0) / scale;
    this.view = { w: cssW / scale, h: 720, scale, dpr, insets: ins };
    this.camera.setViewport(this.view.w, this.view.h, 13);
  }

  resetFor(game) { this.effects.clear(); this.floor = null; this.floorMap = game.map; this.snapNext = true; }

  /**
   * @param {object} o
   * @param {Array<{id, preview}>} o.locals  本机玩家（单人 1 个；本地双人 2 个）。第一个决定 HUD 视角。
   */
  draw({ game, locals = [], alpha = 1, visual, dt, paused }) {
    const ctx = this.ctx, v = this.view, cam = this.camera;
    if (!paused) { this.t += dt; this.effects.update(dt); }
    const t = this.t;
    ctx.setTransform(v.dpr * v.scale, 0, 0, v.dpr * v.scale, 0, 0);
    ctx.fillStyle = THEME.bg; ctx.fillRect(0, 0, v.w, v.h);
    if (!game) return;
    const mes = locals.map((l) => game.fighterById(l.id)).filter(Boolean);
    const me = mes[0] || null;
    const myTeam = me ? me.team : 0;
    const localTeams = new Set(mes.map((m) => m.team));
    const relOf = (f) => (mes.includes(f) ? 'self' : f.team === myTeam ? 'ally' : 'enemy');
    const canSee = (f) => [...localTeams].some((tm) => game.canSee(tm, f)) || (!localTeams.size && f.alive);
    const ix = (e) => lerp(e.px ?? e.x, e.x, alpha), iy = (e) => lerp(e.py ?? e.y, e.y, alpha);
    // 镜头：单人跟随；多人取存活本机玩家的中点并拉远以框住所有人
    const alive = mes.filter((m) => m.alive);
    const focus = alive.length ? alive : mes;
    if (focus.length) {
      const xs = focus.map(ix), ys = focus.map(iy);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const aspect = v.w / v.h;
      const need = Math.max(13, (maxY - minY) + 6, ((maxX - minX) + 7) / aspect);
      cam.zoomTo(Math.min(need, 22), dt, this.snapNext);
      cam.follow((minX + maxX) / 2, (minY + maxY) / 2, game.map, dt, this.snapNext);
    } else cam.follow(game.map.w / 2, game.map.h / 2, game.map, dt, this.snapNext);
    this.snapNext = false;
    if (!this.floor || this.floorVersion !== game.map.version || this.floorMap !== game.map) {
      this.floor = buildFloorCanvas(game.map, game.markers); this.floorVersion = game.map.version; this.floorMap = game.map;
    }

    // ---------- 世界层 ----------
    ctx.save();
    ctx.translate(v.w / 2 - (cam.x + cam.ox) * cam.ppt, v.h / 2 - (cam.y + cam.oy) * cam.ppt);
    ctx.scale(cam.ppt, cam.ppt);
    const map = game.map;
    const hw = v.w / 2 / cam.ppt, hh = v.h / 2 / cam.ppt;
    const c0 = Math.floor(cam.x - hw) - 1, c1 = Math.ceil(cam.x + hw) + 1;
    const r0 = Math.floor(cam.y - hh) - 1, r1 = Math.ceil(cam.y + hh) + 2;
    // 地图外草地
    ctx.fillStyle = THEME.outside; ctx.fillRect(c0 - 2, r0 - 2, c1 - c0 + 4, r1 - r0 + 4);
    ctx.fillStyle = THEME.outsideDots;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (!map.inBounds(c, r) && (c * 7 + r * 13) % 5 === 0) { ctx.beginPath(); ctx.arc(c + 0.5, r + 0.5, 0.12, 0, 6.3); ctx.fill(); }
    ctx.drawImage(this.floor, 0, 0, map.w, map.h);
    // 水面波光
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.04;
    for (let r = Math.max(0, r0); r < Math.min(map.h, r1); r++) for (let c = Math.max(0, c0); c < Math.min(map.w, c1); c++) {
      if (map.typeAt(c, r).key !== 'water') continue;
      const o = Math.sin(t * 2 + c + r * 1.7) * 0.15;
      ctx.beginPath(); ctx.moveTo(c + 0.2 + o, r + 0.4); ctx.lineTo(c + 0.5 + o, r + 0.4); ctx.stroke();
    }
    // 模式地面标记（占领区等）
    const marks = game.mode.worldMarks?.(game, myTeam) || [];
    for (const m of marks) if (!m.sorted) this.drawWorldMark(ctx, m, t);

    // 治疗花灯光环 / 炸弹落点
    for (const p of game.props) if (p.heal) {
      const mine = localTeams.has(p.team);
      ctx.fillStyle = mine ? 'rgba(120,255,160,0.13)' : 'rgba(255,120,120,0.13)';
      ctx.strokeStyle = mine ? 'rgba(120,255,160,0.6)' : 'rgba(255,120,120,0.6)'; ctx.lineWidth = 0.05;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.auraRadius, 0, 6.3); ctx.fill(); ctx.stroke();
    }
    for (const p of game.projectiles) if (p.lob) {
      ctx.strokeStyle = localTeams.has(p.team) ? 'rgba(61,155,255,0.55)' : 'rgba(255,77,94,0.6)'; ctx.lineWidth = 0.05;
      ctx.beginPath(); ctx.arc(p.tx, p.ty, p.splash, 0, 6.3); ctx.stroke();
    }
    // 瞄准指示
    locals.forEach((l, i) => { const f = mes[i]; if (f && f.alive && l.preview) this.drawPreview(ctx, game, f, ix(f), iy(f), l.preview); });

    // 排序绘制
    const list = [];
    for (let r = Math.max(0, r0); r < Math.min(map.h, r1); r++) for (let c = Math.max(0, c0); c < Math.min(map.w, c1); c++) {
      const ty = map.typeAt(c, r);
      if (ty.tall) list.push({ y: r + 1, k: 0, c, r, key: ty.key });
      else if (ty.bush) list.push({ y: r + 0.98, k: 1, c, r });
    }
    const visibleF = [];
    for (const f of game.fighters) {
      if (!f.alive || !canSee(f)) continue;
      visibleF.push(f);
      list.push({ y: iy(f), k: 2, f });
    }
    for (const p of game.props) list.push({ y: p.y, k: 3, p });
    for (const p of game.pickups) list.push({ y: p.y, k: 4, p });
    for (const p of game.projectiles) list.push({ y: iy(p) + (p.lob ? 0.5 : 0), k: 5, p });
    for (const m of marks) if (m.sorted) list.push({ y: m.y + (m.carried ? 0.01 : 0), k: 6, m }); // 需要参与遮挡排序的模式物体（晶球等）
    list.sort((a, b) => a.y - b.y || a.k - b.k);
    for (const d of list) {
      if (d.k === 0) drawTall(ctx, d.c, d.r, d.key, map);
      else if (d.k === 1) {
        let a = 0.95;
        for (const m of alive) if (Math.hypot(d.c + 0.5 - m.x, d.r + 0.5 - m.y) < 2.4) a = 0.45;
        drawBush(ctx, d.c, d.r, a, t);
      } else if (d.k === 2) this.drawFighter(ctx, game, d.f, ix(d.f), iy(d.f), relOf(d.f), t, 1);
      else if (d.k === 3) this.drawProp(ctx, d.p, myTeam, t);
      else if (d.k === 4) {
        if (d.p.kind === 'gem') drawGem(ctx, d.p.x, d.p.y, 1.4, t + d.p.id, THEME.gem, THEME.gemLight);
        else { ctx.save(); ctx.translate(d.p.x, d.p.y - 0.3 - Math.sin(t * 4) * 0.05); ctx.rotate(t); ctx.fillStyle = THEME.cube; ctx.fillRect(-0.15, -0.15, 0.3, 0.3); ctx.restore(); }
      } else if (d.k === 5) this.drawProjectile(ctx, d.p, ix(d.p), iy(d.p), myTeam);
      else if (d.k === 6) this.drawWorldMark(ctx, d.m, t);
    }
    // 草丛中 / 隐身的己方可见单位：叠一层半透明“幽灵”，便于辨认
    for (const f of visibleF) if (f.inBush) this.drawFighter(ctx, game, f, ix(f), iy(f), relOf(f), t, 0.45);
    // 状态效果：眩晕星星 / 减速冰环
    for (const f of visibleF) this.drawStatus(ctx, game, f, ix(f), iy(f), t);
    // 毒雾
    const rect = game.mode.poison?.(game);
    if (rect && rect.active) {
      ctx.fillStyle = THEME.poison;
      const X0 = c0 - 2, Y0 = r0 - 2, X1 = c1 + 2, Y1 = r1 + 2;
      ctx.fillRect(X0, Y0, X1 - X0, rect.y0 - Y0);
      ctx.fillRect(X0, rect.y1, X1 - X0, Y1 - rect.y1);
      ctx.fillRect(X0, rect.y0, rect.x0 - X0, rect.y1 - rect.y0);
      ctx.fillRect(rect.x1, rect.y0, X1 - rect.x1, rect.y1 - rect.y0);
      ctx.strokeStyle = THEME.poisonEdge; ctx.lineWidth = 0.08;
      ctx.strokeRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
    }
    this.effects.drawWorld(ctx);
    ctx.restore();

    // ---------- 屏幕层 ----------
    const tags = mes.length > 1 ? ['P1', 'P2', 'P3', 'P4'] : null;
    for (const f of visibleF) {
      const lift = f.dash?.h || 0;
      const li = mes.indexOf(f);
      drawOverhead(ctx, cam, f, ix(f), iy(f), relOf(f), lift, {
        badge: game.mode.badge?.(game, f), tag: tags && li >= 0 ? tags[li] : null,
        selfColor: li > 0 ? THEME.self2 : THEME.self, shake: this.effects.ammoShake(f.id),
      });
    }
    for (const p of game.props) if (p.maxHp) {
      const s = cam.worldToScreen(p.x, p.y - 1.0);
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(s.x - 26, s.y - 5, 52, 9);
      ctx.fillStyle = p.team === -1 ? '#ffcf5a' : p.team === myTeam ? THEME.teamA : THEME.teamB;
      ctx.fillRect(s.x - 25, s.y - 4, 50 * Math.max(0, p.hp / p.maxHp), 7);
    }
    this.effects.drawTexts(ctx, cam);
    const hudInfo = game.mode.hud?.(game, myTeam);
    drawScoreboard(ctx, v, hudInfo, t);
    drawFeed(ctx, v, this.effects.feed);
    drawBanners(ctx, v, this.effects.banners);
    const dead = mes.filter((m) => !m.alive);
    if (dead.length && !game.result) {
      const m = dead[0];
      const who = mes.length > 1 ? `${tags[mes.indexOf(m)]} ` : '';
      if (m.respawnAt != null) drawCenterText(ctx, v, `${who}${Math.max(1, Math.ceil(m.respawnAt - game.time))} 秒后复活`, '倒下了！队友正在战斗');
      else if (dead.length === mes.length) drawCenterText(ctx, v, mes.length > 1 ? '全部被淘汰' : '你被淘汰了', game.mode.ffa ? '正在观战…' : '等待本回合结束');
    }
    if (mes.some((m) => m.poisoned && m.alive)) { ctx.fillStyle = `rgba(80,220,90,${0.12 + Math.sin(t * 6) * 0.05})`; ctx.fillRect(0, 0, v.w, v.h); }
    // 受击红边（单人时）
    if (me && mes.length === 1 && me.alive && game.time - me.lastHurt < 0.35) {
      const k = 1 - (game.time - me.lastHurt) / 0.35;
      const g = ctx.createRadialGradient(v.w / 2, v.h / 2, v.h * 0.35, v.w / 2, v.h / 2, v.h * 0.85);
      g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(255,30,30,${0.35 * k * (me.hp < me.maxHp * 0.3 ? 1.6 : 1)})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, v.w, v.h);
    }
    if (visual && !game.result) drawControls(ctx, v, visual, me, t, this.effects.ammoShake(me?.id));
  }

  drawWorldMark(ctx, m, t) {
    if (m.type === 'goal') {
      const col = m.owner === 'mine' ? '61,155,255' : '255,77,94';
      ctx.fillStyle = `rgba(${col},0.28)`; ctx.fillRect(m.x0, m.y0, m.x1 - m.x0, m.y1 - m.y0);
      ctx.strokeStyle = `rgba(${col},0.9)`; ctx.lineWidth = 0.1; ctx.strokeRect(m.x0, m.y0, m.x1 - m.x0, m.y1 - m.y0);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.03; // 球网
      for (let x = m.x0 + 0.5; x < m.x1; x += 0.5) { ctx.beginPath(); ctx.moveTo(x, m.y0); ctx.lineTo(x, m.y1); ctx.stroke(); }
      return;
    }
    if (m.type === 'ball') {
      const y = m.carried ? m.y - 1.85 : m.y, r = m.carried ? 0.22 : 0.28; // 带球：画在名字上方
      if (!m.carried) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(m.x, m.y + 0.05, 0.28, 0.1, 0, 0, 6.3); ctx.fill(); }
      const bob = m.carried ? Math.sin(t * 5) * 0.05 : 0;
      const g = ctx.createRadialGradient(m.x - r * 0.3, y - r - r * 0.3 + bob, r * 0.1, m.x, y - r + bob, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#9ff3ff'); g.addColorStop(1, '#2fa7d8');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, y - r + bob, r, 0, 6.3); ctx.fill();
      ctx.strokeStyle = m.superKick ? '#ffd23f' : 'rgba(255,255,255,0.8)'; ctx.lineWidth = m.superKick ? 0.08 : 0.03; ctx.stroke();
      ctx.save(); ctx.translate(m.x, y - r + bob); ctx.rotate(t * 2); ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 0.03;
      ctx.beginPath(); ctx.moveTo(-r * 0.5, 0); ctx.lineTo(0, -r * 0.6); ctx.lineTo(r * 0.5, 0); ctx.lineTo(0, r * 0.6); ctx.closePath(); ctx.stroke(); ctx.restore();
      return;
    }
    if (m.type !== 'zone') return;
    const col = m.contested ? '255,214,64' : m.owner === 'mine' ? '61,155,255' : m.owner === 'theirs' ? '255,77,94' : '255,255,255';
    ctx.fillStyle = `rgba(${col},${m.owner || m.contested ? 0.22 : 0.12})`;
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, 6.3); ctx.fill();
    ctx.strokeStyle = `rgba(${col},0.85)`; ctx.lineWidth = 0.08;
    ctx.setLineDash([0.4, 0.25]); ctx.lineDashOffset = -t * 0.6;
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, 6.3); ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
    if (m.owner) { ctx.globalAlpha = 0.5 + Math.sin(t * 5) * 0.2; ctx.beginPath(); ctx.arc(m.x, m.y, m.r * (0.3 + ((t * 0.8) % 1) * 0.7), 0, 6.3); ctx.stroke(); ctx.globalAlpha = 1; }
  }

  drawStatus(ctx, game, f, x, y, t) {
    const now = game.time;
    if (f.slowUntil > now) {
      ctx.strokeStyle = 'rgba(150,225,255,0.85)'; ctx.lineWidth = 0.05;
      ctx.beginPath(); ctx.ellipse(x, y, 0.48, 0.2, 0, 0, 6.3); ctx.stroke();
      ctx.fillStyle = 'rgba(150,225,255,0.18)'; ctx.fill();
    }
    if (f.stunUntil > now) {
      ctx.fillStyle = 'rgba(190,240,255,0.35)'; ctx.fillRect(x - 0.4, y - 0.95, 0.8, 0.95); // 冰块
      ctx.strokeStyle = 'rgba(230,250,255,0.9)'; ctx.lineWidth = 0.04; ctx.strokeRect(x - 0.4, y - 0.95, 0.8, 0.95);
      for (let i = 0; i < 3; i++) {
        const a = t * 5 + (i / 3) * 6.28;
        star(ctx, x + Math.cos(a) * 0.32, y - 1.05 + Math.sin(a) * 0.1, 0.07, '#ffe066');
      }
    }
  }

  drawFighter(ctx, game, f, x, y, rel, t, alpha) {
    if (f.cloakUntil > game.time) alpha *= f.reveal > 0 ? 0.75 : 0.45; // 隐身：本队看到半透明（暴露时更实）
    const ring = rel === 'self' ? THEME.self : rel === 'ally' ? THEME.teamA : THEME.teamB;
    const look = f.facing;
    const lift = f.dash?.h || 0;
    const flash = Math.max(0, 1 - (game.time - f.lastHurt) / 0.12); // 受击闪白
    const kick = this.effects.recoil(f.id);                          // 射击后坐
    x -= Math.cos(look) * kick * 0.12; y -= Math.sin(look) * kick * 0.12;
    drawHero(ctx, f.heroId, f.hero.colors, x, y, { look, moving: f.moving, t: t + f.id, ring, lift, alpha, flash, squash: kick, superReady: f.superCharge >= 1 && rel === 'self' });
  }

  drawProp(ctx, p, myTeam, t) {
    if (p.kind === 'powerBox') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 0.05, 0.45, 0.16, 0, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#7a4a22'; ctx.fillRect(p.x - 0.42, p.y - 0.5, 0.84, 0.55);
      ctx.fillStyle = '#b8783a'; ctx.fillRect(p.x - 0.42, p.y - 0.85, 0.84, 0.4);
      ctx.fillStyle = THEME.cube; ctx.fillRect(p.x - 0.12, p.y - 0.75, 0.24, 0.24);
      ctx.strokeStyle = '#4a2a10'; ctx.lineWidth = 0.04; ctx.strokeRect(p.x - 0.42, p.y - 0.85, 0.84, 0.9);
    } else if (p.kind === 'healTotem') {
      const col = p.team === myTeam ? '#8dffb0' : '#ff9a9a';
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.3, 0.12, 0, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#8a5a3c'; ctx.fillRect(p.x - 0.05, p.y - 0.8, 0.1, 0.8);
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y - 0.9, 0.2 + Math.sin(t * 5) * 0.03, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(p.x - 0.1, p.y - 0.93, 0.2, 0.06); ctx.fillRect(p.x - 0.03, p.y - 1.0, 0.06, 0.2);
    }
  }

  drawProjectile(ctx, p, x, y, myTeam) {
    const ang = Math.atan2(p.vy || 0, p.vx || 1);
    switch (p.fx) {
      case 'bomb': case 'bigbomb': {
        const big = p.fx === 'bigbomb' ? 1.6 : 1;
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, y, 0.18 * big, 0.07 * big, 0, 0, 6.3); ctx.fill();
        ctx.fillStyle = '#2b2b36'; ctx.beginPath(); ctx.arc(x, y - p.h - 0.2, 0.16 * big, 0, 6.3); ctx.fill();
        ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(x + 0.08 * big, y - p.h - 0.34 * big, 0.05, 0, 6.3); ctx.fill();
        break;
      }
      case 'icebomb': {
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, y, 0.26, 0.1, 0, 0, 6.3); ctx.fill();
        ctx.fillStyle = '#e8f9ff'; ctx.beginPath(); ctx.arc(x, y - p.h - 0.25, 0.25, 0, 6.3); ctx.fill();
        ctx.strokeStyle = '#7fd3ff'; ctx.lineWidth = 0.04; ctx.stroke();
        ctx.fillStyle = 'rgba(127,211,255,0.6)'; ctx.beginPath(); ctx.arc(x - 0.07, y - p.h - 0.32, 0.07, 0, 6.3); ctx.fill();
        break;
      }
      case 'blade': {
        ctx.save(); ctx.translate(x, y - 0.35); ctx.rotate(this.t * 18);
        ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 0.09; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(0, 0, 0.2, -1.3, 1.3); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,224,138,0.35)'; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.arc(0, 0, 0.28, 1.8, 4.4); ctx.stroke();
        ctx.lineCap = 'butt'; ctx.restore(); break;
      }
      case 'ice':
        ctx.save(); ctx.translate(x, y - 0.35); ctx.rotate(ang);
        ctx.fillStyle = 'rgba(160,230,255,0.4)'; ctx.fillRect(-0.4, -0.08, 0.4, 0.16);
        ctx.fillStyle = '#e8f9ff'; ctx.beginPath(); ctx.moveTo(0.16, 0); ctx.lineTo(-0.06, 0.09); ctx.lineTo(-0.12, 0); ctx.lineTo(-0.06, -0.09); ctx.closePath(); ctx.fill();
        ctx.restore(); break;
      case 'bolt': case 'lance': {
        const L = p.fx === 'lance' ? 1.0 : 0.6, W = p.fx === 'lance' ? 0.3 : 0.1;
        ctx.save(); ctx.translate(x, y - 0.35); ctx.rotate(ang);
        ctx.fillStyle = p.fx === 'lance' ? 'rgba(184,255,246,0.5)' : 'rgba(127,245,230,0.4)';
        ctx.fillRect(-L, -W, L, W * 2);
        ctx.fillStyle = '#e8fffb'; ctx.fillRect(-L * 0.6, -W / 2, L * 0.6 + 0.1, W);
        ctx.restore(); break;
      }
      case 'shard':
        ctx.save(); ctx.translate(x, y - 0.35); ctx.rotate(ang + this.t * 10);
        ctx.fillStyle = '#b9a58a'; ctx.beginPath(); ctx.moveTo(0.15, 0); ctx.lineTo(-0.1, 0.12); ctx.lineTo(-0.08, -0.12); ctx.closePath(); ctx.fill();
        ctx.restore(); break;
      case 'orb':
        ctx.fillStyle = 'rgba(255,176,220,0.4)'; ctx.beginPath(); ctx.arc(x, y - 0.35, 0.22, 0, 6.3); ctx.fill();
        ctx.fillStyle = '#fff0f8'; ctx.beginPath(); ctx.arc(x, y - 0.35, 0.11, 0, 6.3); ctx.fill(); break;
      default:
        ctx.strokeStyle = 'rgba(255,179,71,0.5)'; ctx.lineWidth = 0.1;
        ctx.beginPath(); ctx.moveTo(x, y - 0.35); ctx.lineTo(x - Math.cos(ang) * 0.35, y - 0.35 - Math.sin(ang) * 0.35); ctx.stroke();
        ctx.fillStyle = '#ffe2a8'; ctx.beginPath(); ctx.arc(x, y - 0.35, 0.1, 0, 6.3); ctx.fill();
    }
  }

  /** 瞄准指示（按攻击类型画：直线/扇形/抛物落点/冲刺线/放置点）；直线与扇形会被墙体截断 */
  drawPreview(ctx, game, f, x, y, pv) {
    const spec = pv.type === 'super' ? f.hero.super : f.hero.attack;
    const col = pv.type === 'super' ? '255,214,64' : '255,255,255';
    const a = pv.faint ? 0.18 : 0.35;
    const ang = Math.atan2(pv.y, pv.x);
    const dist = Math.hypot(pv.x, pv.y);
    const map = game.map;
    const passWalls = spec.breaksWalls && spec.pierce;
    const ray = (an, L) => (passWalls ? L : castShot(map, x, y, Math.cos(an), Math.sin(an), L));
    ctx.save();
    ctx.fillStyle = `rgba(${col},${a})`; ctx.strokeStyle = `rgba(${col},${a + 0.25})`; ctx.lineWidth = 0.04;
    if (spec.kind === 'lob' || spec.kind === 'deploy' || (spec.kind === 'dash' && spec.leap)) {
      const range = spec.range || 1;
      const len = Math.min(range, Math.max(spec.minRange || 0, dist));
      const tx = x + Math.cos(ang) * len, ty = y + Math.sin(ang) * len;
      ctx.setLineDash([0.15, 0.12]);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo((x + tx) / 2, (y + ty) / 2 - len * 0.35, tx, ty); ctx.stroke();
      ctx.setLineDash([]);
      const rad = spec.splash || spec.radius || spec.auraRadius || 0.6;
      ctx.beginPath(); ctx.arc(tx, ty, rad, 0, 6.3); ctx.fill(); ctx.stroke();
    } else if (spec.kind === 'dash') {
      const w = f.r * 2, L = spec.range;
      const hit = spec.breaksWalls ? L : ray(ang, L);
      ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillRect(0, -w / 2, hit, w); ctx.strokeRect(0, -w / 2, hit, w);
    } else if (spec.kind === 'nova') {
      ctx.beginPath(); ctx.arc(x, y, spec.range, 0, 6.3); ctx.fill(); ctx.stroke();
      for (let i = 0; i < (spec.count || 8); i++) {
        const an = ang + (i / (spec.count || 8)) * 6.283;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(an) * spec.range, y + Math.sin(an) * spec.range); ctx.stroke();
      }
    } else if (spec.kind === 'sweep') {
      const sp = ((spec.arc || 90) * Math.PI) / 180 / 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, spec.range, ang - sp, ang + sp); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (spec.kind === 'spread' || (spec.kind === 'burst' && spec.spread > 10)) {
      const sp = (spec.spread * Math.PI) / 180 / 2;
      const N = 14;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let i = 0; i <= N; i++) { const an = ang - sp + (2 * sp * i) / N; const L = ray(an, spec.range); ctx.lineTo(x + Math.cos(an) * L, y + Math.sin(an) * L); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else {
      const w = Math.max(0.3, (spec.radius || 0.15) * 2.2), L = spec.range;
      const hit = ray(ang, L);
      ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillRect(0, -w / 2, hit, w); ctx.strokeRect(0, -w / 2, hit, w);
      if (hit < L - 0.05) { ctx.fillStyle = `rgba(${col},${a * 0.25})`; ctx.fillRect(hit, -w / 2, L - hit, w); }
    }
    ctx.restore();
  }
}

/** 沿方向射线，返回撞到阻挡子弹的格子前的距离 */
function castShot(map, x, y, dx, dy, L) {
  const step = 0.1;
  for (let d = step; d <= L; d += step) if (map.blocksShotAt(Math.floor(x + dx * d), Math.floor(y + dy * d))) return Math.max(0, d - step);
  return L;
}
