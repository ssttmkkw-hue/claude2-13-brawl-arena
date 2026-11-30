// 原创角色造型（程序绘制，无外部素材）。单位：格。原点 = 脚底中心。
// 每个角色一个 drawBody(ctx, colors, look, t)；look = 朝向角度（用于眼睛与武器）。
const TAU = Math.PI * 2;

function eyes(ctx, x, y, look, size = 0.075, gap = 0.12) {
  const lx = Math.cos(look) * size * 0.45, ly = Math.sin(look) * size * 0.35;
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x + s * gap, y, size, size * 1.15, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1b1430'; ctx.beginPath(); ctx.arc(x + s * gap + lx, y + ly, size * 0.55, 0, TAU); ctx.fill();
  }
}
function weapon(ctx, look, len, w, color, tip) {
  ctx.save(); ctx.rotate(look);
  ctx.fillStyle = color; ctx.fillRect(0.12, -w / 2, len, w);
  if (tip) { ctx.fillStyle = tip; ctx.fillRect(0.12 + len - 0.06, -w / 2 - 0.02, 0.08, w + 0.04); }
  ctx.restore();
}

const BODIES = {
  spark(ctx, C, look, t) {
    // 圆滚滚的橙色小家伙，头顶三簇火苗，护目镜，短粗喷筒
    const flick = Math.sin(t * 18) * 0.03;
    ctx.fillStyle = C.accent;
    for (const [dx, h] of [[-0.14, 0.28], [0, 0.38], [0.14, 0.26]]) {
      ctx.beginPath(); ctx.moveTo(dx - 0.09, -0.62); ctx.quadraticCurveTo(dx, -0.62 - h - flick, dx + 0.09, -0.62); ctx.fill();
    }
    ctx.fillStyle = C.body; ctx.beginPath(); ctx.arc(0, -0.38, 0.33, 0, TAU); ctx.fill();
    ctx.fillStyle = C.dark; ctx.fillRect(-0.3, -0.52, 0.6, 0.11);
    eyes(ctx, 0, -0.47, look, 0.08, 0.13);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.arc(-0.12, -0.28, 0.07, 0, TAU); ctx.fill();
  },
  spark_w(ctx, C, look) { weapon(ctx, look, 0.36, 0.17, '#4a4a58', '#2a2a33'); },

  needle(ctx, C, look) {
    // 瘦高青色身形，尖顶宽檐帽，单片镜，长枪
    ctx.fillStyle = C.body; ctx.beginPath(); ctx.ellipse(0, -0.36, 0.26, 0.32, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = C.dark; ctx.beginPath(); ctx.ellipse(0, -0.6, 0.36, 0.08, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-0.2, -0.62); ctx.lineTo(0.06, -1.05); ctx.lineTo(0.2, -0.62); ctx.fill();
    ctx.fillStyle = C.accent; ctx.fillRect(-0.19, -0.67, 0.38, 0.05);
    const lx = Math.cos(look) * 0.04;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0.06 + lx, -0.43, 0.1, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#f5d76e'; ctx.lineWidth = 0.035; ctx.stroke();
    ctx.fillStyle = '#1b1430'; ctx.beginPath(); ctx.arc(0.06 + lx * 2, -0.43 + Math.sin(look) * 0.03, 0.05, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1b1430'; ctx.fillRect(-0.15, -0.45, 0.07, 0.03);
  },
  needle_w(ctx, C, look) { weapon(ctx, look, 0.62, 0.07, '#33404f', C.accent); },

  gulu(ctx, C, look, t) {
    // 矮胖绿色团子，浅色肚皮，红头巾，头顶一对大眼
    ctx.fillStyle = C.body; ctx.beginPath(); ctx.ellipse(0, -0.3, 0.36, 0.28, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c6f0a6'; ctx.beginPath(); ctx.ellipse(0, -0.22, 0.22, 0.15, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = C.body;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * 0.15, -0.55, 0.13, 0, TAU); ctx.fill(); }
    ctx.fillStyle = C.accent; ctx.fillRect(-0.33, -0.44, 0.66, 0.08);
    ctx.beginPath(); ctx.moveTo(0.3, -0.42); ctx.lineTo(0.46, -0.36 + Math.sin(t * 6) * 0.03); ctx.lineTo(0.3, -0.36); ctx.fill();
    eyes(ctx, 0, -0.57, look, 0.085, 0.15);
  },
  gulu_w(ctx, C, look, t) {
    ctx.save(); ctx.rotate(look);
    ctx.fillStyle = '#2b2b36'; ctx.beginPath(); ctx.arc(0.36, 0, 0.13, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(0.44, -0.1, 0.04 + Math.sin(t * 20) * 0.015, 0, TAU); ctx.fill();
    ctx.restore();
  },

  boulder(ctx, C) {
    // 方块状灰色岩石巨人，苔藓斑块，发光小眼
    ctx.fillStyle = C.dark; roundRect(ctx, -0.42, -0.78, 0.84, 0.72, 0.16); ctx.fill();
    ctx.fillStyle = C.body; roundRect(ctx, -0.4, -0.8, 0.8, 0.64, 0.15); ctx.fill();
    ctx.fillStyle = C.accent;
    ctx.beginPath(); ctx.ellipse(-0.18, -0.76, 0.17, 0.07, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0.22, -0.7, 0.1, 0.05, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffe66d';
    ctx.fillRect(-0.2, -0.56, 0.12, 0.06); ctx.fillRect(0.08, -0.56, 0.12, 0.06);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.03;
    ctx.beginPath(); ctx.moveTo(-0.3, -0.35); ctx.lineTo(-0.1, -0.42); ctx.lineTo(0.05, -0.32); ctx.stroke();
  },
  boulder_w(ctx, C, look) {
    ctx.save(); ctx.rotate(look);
    ctx.fillStyle = C.dark; roundRect(ctx, 0.25, -0.15, 0.3, 0.3, 0.08); ctx.fill();
    ctx.fillStyle = '#3a3f4a'; ctx.beginPath(); ctx.arc(0.55, 0, 0.09, 0, TAU); ctx.fill();
    ctx.restore();
  },

  fluff(ctx, C, look, t) {
    // 粉色云朵身体，头顶星星触角
    const bob = Math.sin(t * 4) * 0.02;
    ctx.strokeStyle = C.dark; ctx.lineWidth = 0.035;
    ctx.beginPath(); ctx.moveTo(0, -0.62); ctx.quadraticCurveTo(0.08, -0.8, 0.02, -0.9 + bob); ctx.stroke();
    star(ctx, 0.02, -0.92 + bob, 0.09, C.accent);
    ctx.fillStyle = C.body;
    for (const [dx, dy, r] of [[-0.2, -0.32, 0.18], [0.2, -0.32, 0.18], [0, -0.45, 0.24], [-0.1, -0.22, 0.17], [0.1, -0.22, 0.17]]) {
      ctx.beginPath(); ctx.arc(dx, dy, r, 0, TAU); ctx.fill();
    }
    eyes(ctx, 0, -0.42, look, 0.075, 0.11);
    ctx.fillStyle = 'rgba(255,90,150,0.5)';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 0.2, -0.33, 0.05, 0.03, 0, 0, TAU); ctx.fill(); }
  },
  feather(ctx, C, look, t) {
    // 蓝色鸟形小游侠：圆身、黄色尖喙、头顶三根翎羽、围巾飘动
    ctx.fillStyle = C.accent;
    for (const [dx, a] of [[-0.08, -0.5], [0, 0], [0.08, 0.5]]) {
      ctx.save(); ctx.translate(dx, -0.66); ctx.rotate(a * 0.6 + Math.sin(t * 5) * 0.05);
      ctx.beginPath(); ctx.ellipse(0, -0.14, 0.04, 0.15, 0, 0, TAU); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = C.body; ctx.beginPath(); ctx.ellipse(0, -0.38, 0.31, 0.32, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d7e6ff'; ctx.beginPath(); ctx.ellipse(0, -0.26, 0.18, 0.16, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff6b4a'; ctx.fillRect(-0.3, -0.24, 0.6, 0.07);
    ctx.beginPath(); ctx.moveTo(-0.26, -0.22); ctx.lineTo(-0.44, -0.12 + Math.sin(t * 8) * 0.04); ctx.lineTo(-0.3, -0.17); ctx.fill();
    eyes(ctx, 0, -0.47, look, 0.075, 0.12);
    const bx = Math.cos(look) * 0.05;
    ctx.fillStyle = '#ffb703'; ctx.beginPath(); ctx.moveTo(bx - 0.06, -0.38); ctx.lineTo(bx + 0.06, -0.38); ctx.lineTo(bx, -0.3); ctx.fill();
  },
  feather_w(ctx, C, look, t) {
    ctx.save(); ctx.rotate(look); ctx.translate(0.4, 0); ctx.rotate(Math.sin(t * 3) * 0.2);
    ctx.strokeStyle = C.accent; ctx.lineWidth = 0.07; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, 0.14, -1.2, 1.2); ctx.stroke(); ctx.lineCap = 'butt';
    ctx.restore();
  },

  shade(ctx, C, look, t) {
    // 紫色兜帽忍者：只露出一条发光眼缝，背后飘带
    ctx.fillStyle = C.accent;
    ctx.beginPath(); ctx.moveTo(0.15, -0.55); ctx.quadraticCurveTo(0.42, -0.6 + Math.sin(t * 7) * 0.05, 0.5, -0.4); ctx.lineTo(0.17, -0.48); ctx.fill();
    ctx.fillStyle = C.dark; ctx.beginPath(); ctx.ellipse(0, -0.36, 0.3, 0.33, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = C.body; ctx.beginPath(); ctx.moveTo(-0.3, -0.36); ctx.quadraticCurveTo(0, -0.95, 0.3, -0.36); ctx.quadraticCurveTo(0, -0.5, -0.3, -0.36); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -0.3, 0.28, 0.24, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#140c24'; roundRect(ctx, -0.21, -0.52, 0.42, 0.12, 0.05); ctx.fill();
    const lx = Math.cos(look) * 0.04;
    ctx.fillStyle = C.accent;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 0.09 + lx, -0.46, 0.045, 0.025, 0, 0, TAU); ctx.fill(); }
  },
  shade_w(ctx, C, look) {
    ctx.save(); ctx.rotate(look);
    ctx.fillStyle = '#2a2238'; ctx.fillRect(0.14, -0.03, 0.1, 0.06);
    ctx.fillStyle = '#e6e9f2'; ctx.beginPath(); ctx.moveTo(0.24, -0.04); ctx.lineTo(0.62, 0); ctx.lineTo(0.24, 0.04); ctx.fill();
    ctx.restore();
  },

  frost(ctx, C, look, t) {
    // 冰蓝雪团精灵，头顶冰晶王冠，脸颊冰花
    ctx.fillStyle = C.body; ctx.beginPath(); ctx.arc(0, -0.36, 0.33, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(-0.1, -0.48, 0.1, 0, TAU); ctx.fill();
    ctx.fillStyle = C.accent; ctx.strokeStyle = C.dark; ctx.lineWidth = 0.025;
    for (const [dx, h] of [[-0.14, 0.16], [0, 0.26], [0.14, 0.16]]) {
      ctx.beginPath(); ctx.moveTo(dx - 0.06, -0.64); ctx.lineTo(dx, -0.64 - h - Math.sin(t * 3 + dx * 9) * 0.02); ctx.lineTo(dx + 0.06, -0.64); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    eyes(ctx, 0, -0.4, look, 0.075, 0.12);
    ctx.strokeStyle = '#6fc3ef'; ctx.lineWidth = 0.02;
    for (const s of [-1, 1]) {
      const cx = s * 0.2, cy = -0.28;
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI; ctx.beginPath(); ctx.moveTo(cx - Math.cos(a) * 0.04, cy - Math.sin(a) * 0.04); ctx.lineTo(cx + Math.cos(a) * 0.04, cy + Math.sin(a) * 0.04); ctx.stroke(); }
    }
  },
  frost_w(ctx, C, look, t) {
    ctx.save(); ctx.rotate(look);
    ctx.strokeStyle = '#d0f4ff'; ctx.lineWidth = 0.045; ctx.beginPath(); ctx.moveTo(0.16, 0); ctx.lineTo(0.44, 0); ctx.stroke();
    ctx.translate(0.5, 0); ctx.rotate(t * 2);
    ctx.fillStyle = '#ffffff'; ctx.beginPath();
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.lineTo(Math.cos(a) * 0.08, Math.sin(a) * 0.08); }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  },

  fluff_w(ctx, C, look) {
    ctx.save(); ctx.rotate(look);
    ctx.strokeStyle = '#8a5a3c'; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(0.18, 0); ctx.lineTo(0.48, 0); ctx.stroke();
    star(ctx, 0.52, 0, 0.09, C.accent);
    ctx.restore();
  },
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function star(ctx, x, y, r, color) {
  ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU - Math.PI / 2; const rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
}

/**
 * 画一个角色。opts: {look, moving, t, ring(队伍色), lift(跳起高度), alpha, superReady}
 */
export function drawHero(ctx, heroId, colors, x, y, opts) {
  const { look = 0, moving = false, t = 0, ring = null, lift = 0, alpha = 1, superReady = false, scale = 1, flash = 0, squash = 0 } = opts;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha * 0.9;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(0, 0, 0.34 / (1 + lift * 0.3), 0.13 / (1 + lift * 0.3), 0, 0, TAU); ctx.fill();
  if (ring) {
    ctx.strokeStyle = ring; ctx.lineWidth = 0.06;
    ctx.beginPath(); ctx.ellipse(0, 0, 0.42, 0.17, 0, 0, TAU); ctx.stroke();
  }
  if (superReady) {
    ctx.strokeStyle = `rgba(255,214,64,${0.5 + Math.sin(t * 8) * 0.3})`; ctx.lineWidth = 0.05;
    ctx.beginPath(); ctx.ellipse(0, 0, 0.5, 0.21, 0, 0, TAU); ctx.stroke();
  }
  ctx.globalAlpha = alpha;
  const bob = moving ? Math.abs(Math.sin(t * 12)) * 0.05 : Math.sin(t * 3) * 0.01;
  // 脚
  ctx.fillStyle = colors.dark;
  const step = moving ? Math.sin(t * 12) * 0.06 : 0;
  ctx.beginPath(); ctx.ellipse(-0.13, -0.04 - Math.max(0, step), 0.09, 0.06, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0.13, -0.04 - Math.max(0, -step), 0.09, 0.06, 0, 0, TAU); ctx.fill();
  ctx.translate(0, -bob - lift);
  if (squash) ctx.scale(1 + squash * 0.07, 1 - squash * 0.09); // 射击时压扁一下
  if (flash > 0) {
    if (FILTER_OK) ctx.filter = `brightness(${1 + flash * 2.2}) saturate(${1 - flash * 0.7})`;
    else ctx.globalAlpha = alpha * (1 - flash * 0.4);
  }
  const body = BODIES[heroId] || BODIES.spark;
  const w = BODIES[heroId + '_w'];
  const behind = Math.sin(look) < -0.2;
  ctx.save(); ctx.translate(0, -0.3);
  if (w && behind) w(ctx, colors, look, t);
  ctx.restore();
  body(ctx, colors, look, t);
  ctx.save(); ctx.translate(0, -0.3);
  if (w && !behind) w(ctx, colors, look, t);
  ctx.restore();
  if (flash > 0 && FILTER_OK) ctx.filter = 'none';
  ctx.restore();
}
const FILTER_OK = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

/** 菜单头像 */
export function drawPortrait(canvas, heroId, colors) {
  const ctx = canvas.getContext('2d');
  const s = canvas.height / 1.5;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height * 0.86);
  ctx.scale(s, s);
  drawHero(ctx, heroId, colors, 0, 0, { look: 0.5, t: 0.3 });
  ctx.restore();
}

export function drawGem(ctx, x, y, s, t, color = '#c86bff', light = '#f1d4ff') {
  ctx.save(); ctx.translate(x, y - 0.25 - Math.sin(t * 4) * 0.04); ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(0, -0.2); ctx.lineTo(0.15, -0.05); ctx.lineTo(0, 0.2); ctx.lineTo(-0.15, -0.05); ctx.closePath(); ctx.fill();
  ctx.fillStyle = light; ctx.beginPath(); ctx.moveTo(0, -0.2); ctx.lineTo(0.06, -0.05); ctx.lineTo(0, 0.05); ctx.lineTo(-0.07, -0.05); ctx.closePath(); ctx.fill();
  ctx.restore();
}
export { roundRect, star };
