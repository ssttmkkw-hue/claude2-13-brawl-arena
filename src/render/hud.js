// 屏幕空间 HUD：比分条、头顶血条、触屏控件、击杀播报、横幅。只读数据，不碰游戏逻辑。
import { THEME } from './theme.js';
import { star } from './sprites.js';

const FONT = 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
export function font(px, w = 800) { return `${w} ${px}px ${FONT}`; }

function pill(ctx, x, y, w, h, fill) {
  const r = h / 2;
  ctx.fillStyle = fill; ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(x + r, y + h); ctx.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5); ctx.fill();
}
function outlined(ctx, str, x, y, color = '#fff', lw = 4) {
  ctx.lineWidth = lw; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.strokeText(str, x, y);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function drawScoreboard(ctx, view, info, t) {
  if (!info) return;
  const cx = view.w / 2, top = view.insets.top + 12;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (info.kind === 'gems') {
    pill(ctx, cx - 190, top, 380, 54, 'rgba(20,14,36,0.72)');
    pill(ctx, cx - 186, top + 4, 150, 46, THEME.teamA);
    pill(ctx, cx + 36, top + 4, 150, 46, THEME.teamB);
    ctx.font = font(30, 900);
    outlined(ctx, String(info.mine), cx - 92, top + 28);
    outlined(ctx, String(info.theirs), cx + 132, top + 28);
    gemIcon(ctx, cx - 150, top + 27, 15);
    gemIcon(ctx, cx + 72, top + 27, 15);
    ctx.font = font(18, 800); outlined(ctx, fmtTime(info.timeLeft), cx, top + 28, '#ffe08a', 3);
    if (info.countdown) {
      const col = info.countdown.mineTeam ? THEME.teamA : THEME.teamB;
      ctx.font = font(44, 900);
      outlined(ctx, String(Math.ceil(info.countdown.t)), cx, top + 92, col, 6);
      ctx.font = font(16, 800);
      outlined(ctx, info.countdown.mineTeam ? '坚持住即可获胜！' : '对方即将获胜！', cx, top + 126, '#fff', 3);
    }
  } else if (info.kind === 'zone') {
    pill(ctx, cx - 210, top, 420, 54, 'rgba(20,14,36,0.72)');
    const bar = (x0, pct, colr, alignRight) => {
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x0, top + 30, 150, 14);
      ctx.fillStyle = colr; const wv = 150 * Math.min(1, pct / 100);
      ctx.fillRect(alignRight ? x0 + 150 - wv : x0, top + 30, wv, 14);
    };
    bar(cx - 195, info.mine, THEME.teamA, true); bar(cx + 45, info.theirs, THEME.teamB, false);
    ctx.font = font(18, 900);
    outlined(ctx, `${Math.floor(info.mine)}%`, cx - 120, top + 16, THEME.teamA, 3);
    outlined(ctx, `${Math.floor(info.theirs)}%`, cx + 120, top + 16, THEME.teamB, 3);
    ctx.font = font(16, 800); outlined(ctx, fmtTime(info.timeLeft), cx, top + 16, '#ffe08a', 3);
    const st = info.contested ? ['争夺中！', '#ffd23f'] : info.owner === 'mine' ? ['我方占领', THEME.teamA] : info.owner === 'theirs' ? ['敌方占领', THEME.teamB] : ['无人占领', '#ccc'];
    ctx.font = font(13, 800); outlined(ctx, st[0], cx, top + 38, st[1], 3);
  } else if (info.kind === 'bounty') {
    pill(ctx, cx - 170, top, 340, 54, 'rgba(20,14,36,0.72)');
    pill(ctx, cx - 166, top + 4, 120, 46, THEME.teamA);
    pill(ctx, cx + 46, top + 4, 120, 46, THEME.teamB);
    star(ctx, cx - 140, top + 27, 13, '#ffd23f'); star(ctx, cx + 72, top + 27, 13, '#ffd23f');
    ctx.font = font(28, 900);
    outlined(ctx, String(info.mine), cx - 92, top + 28); outlined(ctx, String(info.theirs), cx + 120, top + 28);
    ctx.font = font(18, 800); outlined(ctx, fmtTime(info.timeLeft), cx, top + 28, '#ffe08a', 3);
  } else if (info.kind === 'ball') {
    pill(ctx, cx - 170, top, 340, 54, 'rgba(20,14,36,0.72)');
    pill(ctx, cx - 166, top + 4, 120, 46, THEME.teamA);
    pill(ctx, cx + 46, top + 4, 120, 46, THEME.teamB);
    ballIcon(ctx, cx - 140, top + 27, 11); ballIcon(ctx, cx + 72, top + 27, 11);
    ctx.font = font(30, 900);
    outlined(ctx, String(info.mine), cx - 92, top + 28); outlined(ctx, String(info.theirs), cx + 120, top + 28);
    ctx.font = font(18, 800); outlined(ctx, fmtTime(info.timeLeft), cx, top + 28, '#ffe08a', 3);
    if (info.possession) { ctx.font = font(15, 800); outlined(ctx, info.possession === 'mine' ? '我方控球' : '敌方控球', cx, top + 70, info.possession === 'mine' ? THEME.teamA : THEME.teamB, 3); }
  } else if (info.kind === 'showdown') {
    pill(ctx, cx - 150, top, 300, 48, 'rgba(20,14,36,0.72)');
    ctx.font = font(22, 900);
    outlined(ctx, `存活 ${info.alive}`, cx - 60, top + 25);
    ctx.fillStyle = THEME.cube; ctx.fillRect(cx + 30, top + 14, 20, 20);
    outlined(ctx, `× ${info.cubes}`, cx + 82, top + 25);
    if (info.poisonIn > 0) { ctx.font = font(16, 800); outlined(ctx, `毒雾将在 ${info.poisonIn} 秒后出现`, cx, top + 68, '#b8ff9e', 3); }
  } else if (info.kind === 'knockout') {
    pill(ctx, cx - 200, top, 400, 54, 'rgba(20,14,36,0.72)');
    for (let i = 0; i < info.need; i++) {
      star(ctx, cx - 160 + i * 34, top + 27, 13, i < info.winsMine ? '#ffd23f' : 'rgba(255,255,255,0.2)');
      star(ctx, cx + 160 - i * 34, top + 27, 13, i < info.winsTheirs ? '#ffd23f' : 'rgba(255,255,255,0.2)');
    }
    ctx.font = font(18, 800); outlined(ctx, `第 ${info.round} 回合`, cx, top + 18, '#fff', 3);
    ctx.font = font(16, 800);
    outlined(ctx, `${info.aliveMine}`, cx - 30, top + 40, THEME.teamA, 3);
    outlined(ctx, 'vs', cx, top + 40, '#ccc', 3);
    outlined(ctx, `${info.aliveTheirs}`, cx + 30, top + 40, THEME.teamB, 3);
    if (info.poisonIn > 0 && info.poisonIn < 15) { ctx.font = font(16, 800); outlined(ctx, `毒雾 ${info.poisonIn} 秒后收缩`, cx, top + 72, '#b8ff9e', 3); }
    if (info.banner) { ctx.font = font(48, 900); outlined(ctx, info.banner, cx, view.h * 0.38, '#fff', 7); }
  }
}
function ballIcon(ctx, x, y, s) {
  ctx.fillStyle = '#9ff3ff'; ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
}
function gemIcon(ctx, x, y, s) {
  ctx.fillStyle = THEME.gem;
  ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.75, y - s * 0.2); ctx.lineTo(x, y + s); ctx.lineTo(x - s * 0.75, y - s * 0.2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = THEME.gemLight; ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.3, y - s * 0.2); ctx.lineTo(x, y + s * 0.2); ctx.lineTo(x - s * 0.3, y - s * 0.2); ctx.closePath(); ctx.fill();
}

/** 头顶：名字 + 血条 (+ 自己的弹药条) + 宝石数 */
export function drawOverhead(ctx, camera, f, x, y, rel, lift = 0, opts = {}) {
  const s = camera.worldToScreen(x, y - 1.15 - lift);
  const w = 64, h = 11;
  const col = rel === 'self' ? (opts.selfColor || THEME.self) : rel === 'ally' ? THEME.teamA : THEME.teamB;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = font(13, 800); outlined(ctx, opts.tag ? `${opts.tag} ${f.name}` : f.name, s.x, s.y - 16, opts.tag ? col : '#fff', 3);
  if (opts.badge?.icon === 'star') {
    const n = opts.badge.n;
    star(ctx, s.x - 6, s.y - 34, 9, n >= 5 ? '#ff9f1c' : '#ffd23f');
    ctx.font = font(13, 900); outlined(ctx, String(n), s.x + 9, s.y - 33, '#fff', 3);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(s.x - w / 2 - 2, s.y - h / 2 - 2, w + 4, h + 4);
  ctx.fillStyle = '#3a2a3a'; ctx.fillRect(s.x - w / 2, s.y - h / 2, w, h);
  ctx.fillStyle = col; ctx.fillRect(s.x - w / 2, s.y - h / 2, w * Math.max(0, f.hp / f.maxHp), h);
  ctx.font = font(11, 900); outlined(ctx, String(Math.ceil(f.hp)), s.x, s.y + 0.5, '#fff', 2.5);
  if (rel === 'self') {
    const max = f.hero.ammo.max, sw = (w - (max - 1) * 3) / max;
    const jx = opts.shake ? Math.sin(opts.shake * 40) * 4 * opts.shake : 0;
    for (let i = 0; i < max; i++) {
      const fill = Math.max(0, Math.min(1, f.ammo - i));
      const bx = s.x - w / 2 + i * (sw + 3) + jx, by = s.y + h / 2 + 4;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(bx - 1, by - 1, sw + 2, 8);
      ctx.fillStyle = opts.shake && fill < 1 ? '#ff3b3b' : fill >= 1 ? '#ff9f1c' : '#8a5a20'; ctx.fillRect(bx, by, sw * fill, 6);
    }
  }
  if (f.gems > 0) { gemIcon(ctx, s.x - 10, s.y - 34, 8); ctx.font = font(14, 900); outlined(ctx, String(f.gems), s.x + 6, s.y - 33, '#fff', 3); }
  if (f.cubes > 0) { ctx.fillStyle = THEME.cube; ctx.fillRect(s.x + w / 2 + 4, s.y - 6, 12, 12); ctx.font = font(12, 900); ctx.textAlign = 'left'; outlined(ctx, String(f.cubes), s.x + w / 2 + 18, s.y, '#fff', 2.5); }
}

/** 触屏摇杆 / 电脑按键提示 */
export function drawControls(ctx, view, vis, f, t, shake = 0) {
  const L = vis.layout;
  const superReady = f && f.alive && f.superCharge >= 1;
  if (vis.touchMode) {
    // 移动摇杆
    const m = vis.move;
    const bx = m ? m.ox : L.moveRest.x, by = m ? m.oy : L.moveRest.y;
    ctx.globalAlpha = m ? 0.9 : 0.45;
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(bx, by, L.moveRest.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(m ? m.kx : bx, m ? m.ky : by, L.knob, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    // 攻击摇杆
    const a = vis.attack;
    ctx.fillStyle = a?.out ? 'rgba(255,90,90,0.35)' : 'rgba(255,90,90,0.22)'; ctx.strokeStyle = 'rgba(255,170,170,0.8)';
    ctx.beginPath(); ctx.arc(L.attack.x, L.attack.y, L.attack.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff5a5a';
    ctx.beginPath(); ctx.arc(a ? a.kx : L.attack.x, a ? a.ky : L.attack.y, L.knob + 4, 0, Math.PI * 2); ctx.fill();
    ctx.font = font(15, 900); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (!a) outlined(ctx, '攻击', L.attack.x, L.attack.y, '#fff', 3);
    // 弹药显示在攻击键上方
    if (f) {
      const max = f.hero.ammo.max;
      for (let i = 0; i < max; i++) {
        const fill = Math.max(0, Math.min(1, f.ammo - i));
        const ang = -Math.PI / 2 + (i - (max - 1) / 2) * 0.32;
        ctx.strokeStyle = shake ? `rgba(255,40,40,${0.4 + shake * 0.5})` : 'rgba(0,0,0,0.5)'; ctx.lineWidth = 9;
        ctx.beginPath(); ctx.arc(L.attack.x, L.attack.y, L.attack.r + 12, ang - 0.13, ang + 0.13); ctx.stroke();
        ctx.strokeStyle = fill >= 1 ? '#ff9f1c' : '#8a5a20'; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.arc(L.attack.x, L.attack.y, L.attack.r + 12, ang - 0.13, ang - 0.13 + 0.26 * fill); ctx.stroke();
      }
    }
    // 超级技能键
    const s = vis.super;
    const charge = f ? f.superCharge : 0;
    ctx.fillStyle = superReady ? `rgba(255,210,60,${0.55 + Math.sin(t * 8) * 0.2})` : 'rgba(60,50,80,0.55)';
    ctx.beginPath(); ctx.arc(L.super.x, L.super.y, L.super.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(L.super.x, L.super.y, L.super.r - 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * charge); ctx.stroke();
    if (s) { ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(s.kx, s.ky, L.knob, 0, Math.PI * 2); ctx.fill(); }
    star(ctx, L.super.x, L.super.y, 20, superReady ? '#fff' : 'rgba(255,255,255,0.35)');
  } else {
    // 电脑：右下角超级技能充能 + 按键提示
    const x = view.w - view.insets.right - 90, y = view.h - view.insets.bottom - 80;
    const charge = f ? f.superCharge : 0;
    ctx.fillStyle = superReady ? `rgba(255,210,60,${0.55 + Math.sin(t * 8) * 0.2})` : 'rgba(30,22,50,0.7)';
    ctx.beginPath(); ctx.arc(x, y, 46, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(x, y, 43, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * charge); ctx.stroke();
    star(ctx, x, y - 4, 18, superReady ? '#fff' : 'rgba(255,255,255,0.35)');
    ctx.font = font(12, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    outlined(ctx, '右键 / E', x, y + 26, '#fff', 3);
    ctx.textAlign = 'left'; ctx.font = font(13, 700);
    outlined(ctx, 'WASD 移动 · 左键 射击 · 空格 自动瞄准 · 右键/E 超级技能 · F 自动超级 · Esc 暂停', view.insets.left + 16, view.h - view.insets.bottom - 18, 'rgba(255,255,255,0.85)', 3);
  }
}

export function drawFeed(ctx, view, feed) {
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.font = font(14, 800);
  const col = (k) => (k === 'A' ? THEME.teamA : k === 'B' ? THEME.teamB : '#9be38a');
  feed.forEach((f, i) => {
    const y = view.insets.top + 90 + i * 24, x = view.w - view.insets.right - 16;
    ctx.globalAlpha = Math.min(1, f.t);
    const vw = ctx.measureText(f.victim).width;
    outlined(ctx, f.victim, x, y, col(f.vTeam), 3);
    outlined(ctx, ' ✖ ', x - vw, y, '#fff', 3);
    outlined(ctx, f.killer, x - vw - ctx.measureText(' ✖ ').width, y, col(f.kTeam), 3);
  });
  ctx.globalAlpha = 1;
}
export function drawBanners(ctx, view, banners) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  banners.slice(-1).forEach((b) => {
    const k = b.life / b.max;
    ctx.globalAlpha = Math.min(1, k * 3);
    ctx.font = font(36 + (k > 0.9 ? (k - 0.9) * 120 : 0), 900);
    outlined(ctx, b.str, view.w / 2, view.h * 0.3, b.color, 6);
  });
  ctx.globalAlpha = 1;
}
export function drawCenterText(ctx, view, str, sub) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, view.h * 0.42, view.w, 90);
  ctx.font = font(34, 900); outlined(ctx, str, view.w / 2, view.h * 0.42 + 34, '#fff', 5);
  if (sub) { ctx.font = font(16, 700); outlined(ctx, sub, view.w / 2, view.h * 0.42 + 70, '#ddd', 3); }
}
