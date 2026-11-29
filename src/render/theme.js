// 美术主题（换皮只需替换本文件 + sprites.js）。所有绘制单位为“格”，除 floor 缓存为像素。
export const THEME = {
  name: '暖阳峡谷',
  bg: '#2b1d3a',
  outside: '#3d6b45',
  outsideDots: '#356040',
  floorA: '#e9c98f', floorB: '#e2bf82', floorLine: 'rgba(120,80,40,0.10)',
  rubble: '#cdb07a', rubbleDots: '#9b7f52',
  water: '#3fa7d6', waterDeep: '#2b86b8', waterFoam: '#bfe9ff',
  wallTop: '#c98b5a', wallFront: '#8f5a37', wallEdge: '#e8b183',
  crateTop: '#d9a35b', crateFront: '#a26a2c', crateLine: '#6e4318',
  steelTop: '#9aa7b8', steelFront: '#5e6b7d', steelBolt: '#d6dde6',
  bush: '#3fae5a', bushDark: '#2c8a45', bushLight: '#6fd47f',
  teamA: '#3d9bff', teamB: '#ff4d5e', self: '#52f28a', self2: '#ffd23f',
  spawnA: 'rgba(61,155,255,0.16)', spawnB: 'rgba(255,77,94,0.16)',
  gem: '#c86bff', gemLight: '#f1d4ff', cube: '#3ef0c8',
  poison: 'rgba(80,200,90,0.38)', poisonEdge: 'rgba(160,255,140,0.8)',
  wallHeight: 0.55,
};

/** 生成地面缓存（地面/水/碎石/出生区），map.version 变化时重建 */
export function buildFloorCanvas(map, markers, px = 32) {
  const cv = document.createElement('canvas');
  cv.width = map.w * px; cv.height = map.h * px;
  const g = cv.getContext('2d');
  const T = THEME;
  for (let r = 0; r < map.h; r++) for (let c = 0; c < map.w; c++) {
    const key = map.typeAt(c, r).key;
    const x = c * px, y = r * px;
    g.fillStyle = (c + r) % 2 ? T.floorA : T.floorB;
    g.fillRect(x, y, px, px);
    if (key === 'rubble') {
      g.fillStyle = T.rubble; g.fillRect(x + 2, y + 2, px - 4, px - 4);
      g.fillStyle = T.rubbleDots;
      for (let i = 0; i < 5; i++) { const h = hash(c, r, i); g.beginPath(); g.arc(x + 5 + (h % 22), y + 5 + ((h >> 5) % 22), 1.5 + (h % 3), 0, 6.3); g.fill(); }
    }
    if (key === 'water') {
      g.fillStyle = T.waterDeep; g.fillRect(x, y, px, px);
      g.fillStyle = T.water; g.fillRect(x + 2, y + 2, px - 4, px - 4);
      // 岸边泡沫
      g.fillStyle = T.waterFoam;
      if (map.typeAt(c, r - 1).key !== 'water') g.fillRect(x, y, px, 3);
      if (map.typeAt(c, r + 1).key !== 'water') g.fillRect(x, y + px - 3, px, 3);
      if (map.typeAt(c - 1, r).key !== 'water') g.fillRect(x, y, 3, px);
      if (map.typeAt(c + 1, r).key !== 'water') g.fillRect(x + px - 3, y, 3, px);
    }
    if (key === 'bush') { g.fillStyle = 'rgba(40,110,50,0.35)'; g.fillRect(x, y, px, px); }
  }
  g.strokeStyle = T.floorLine; g.lineWidth = 1;
  for (let c = 0; c <= map.w; c++) { g.beginPath(); g.moveTo(c * px, 0); g.lineTo(c * px, map.h * px); g.stroke(); }
  for (let r = 0; r <= map.h; r++) { g.beginPath(); g.moveTo(0, r * px); g.lineTo(map.w * px, r * px); g.stroke(); }
  const zone = (list, color) => { for (const p of list) { g.fillStyle = color; g.beginPath(); g.arc(p.x * px, p.y * px, px * 1.3, 0, 6.3); g.fill(); } };
  zone(markers.spawnA, T.spawnA); zone(markers.spawnB, T.spawnB);
  for (const m of markers.gemMine) {
    g.save(); g.translate(m.x * px, m.y * px);
    g.fillStyle = '#5a3d7a'; poly(g, 6, px * 1.05); g.fill();
    g.fillStyle = '#7a52a8'; poly(g, 6, px * 0.8); g.fill();
    g.fillStyle = '#2a1840'; g.beginPath(); g.arc(0, 0, px * 0.42, 0, 6.3); g.fill();
    g.restore();
  }
  return cv;
}
function poly(g, n, r) { g.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + Math.PI / 6; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); }
export function hash(a, b, c = 0) { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return (h ^ (h >>> 16)) >>> 0; }

/** 立体方块（墙/箱/钢） */
export function drawTall(ctx, c, r, key, map) {
  const T = THEME, H = T.wallHeight;
  let top, front;
  if (key === 'wall') { top = T.wallTop; front = T.wallFront; }
  else if (key === 'crate') { top = T.crateTop; front = T.crateFront; }
  else { top = T.steelTop; front = T.steelFront; }
  const belowTall = map.typeAt(c, r + 1).tall;
  if (!belowTall) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(c, r + 1, 1, 0.16);
    ctx.fillStyle = front; ctx.fillRect(c, r + 1 - H, 1, H);
  }
  ctx.fillStyle = top; ctx.fillRect(c, r - H, 1, 1);
  if (key === 'wall') {
    ctx.fillStyle = T.wallEdge;
    if (!map.typeAt(c, r - 1).tall) ctx.fillRect(c, r - H, 1, 0.08);
    ctx.strokeStyle = 'rgba(90,50,25,0.35)'; ctx.lineWidth = 0.035;
    const h = hash(c, r);
    ctx.beginPath(); ctx.moveTo(c + 0.15 + (h % 5) * 0.08, r - H + 0.3); ctx.lineTo(c + 0.55, r - H + 0.5 + (h % 3) * 0.1); ctx.stroke();
    if (!belowTall) { ctx.beginPath(); ctx.moveTo(c, r + 1 - H * 0.5); ctx.lineTo(c + 1, r + 1 - H * 0.5); ctx.stroke(); }
  } else if (key === 'crate') {
    ctx.strokeStyle = T.crateLine; ctx.lineWidth = 0.05;
    ctx.strokeRect(c + 0.06, r - H + 0.06, 0.88, 0.88);
    ctx.beginPath(); ctx.moveTo(c + 0.08, r - H + 0.08); ctx.lineTo(c + 0.92, r - H + 0.92); ctx.moveTo(c + 0.92, r - H + 0.08); ctx.lineTo(c + 0.08, r - H + 0.92); ctx.stroke();
    if (!belowTall) { ctx.beginPath(); ctx.moveTo(c, r + 1 - H / 2); ctx.lineTo(c + 1, r + 1 - H / 2); ctx.stroke(); }
  } else {
    ctx.fillStyle = T.steelBolt;
    for (const [dx, dy] of [[0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]]) { ctx.beginPath(); ctx.arc(c + dx, r - H + dy, 0.05, 0, 6.3); ctx.fill(); }
  }
}

/** 草丛：一格内若干叶团，alpha 控制透明（靠近自己时变透明） */
export function drawBush(ctx, c, r, alpha, t) {
  const T = THEME;
  ctx.globalAlpha = alpha;
  const h = hash(c, r);
  const sway = Math.sin(t * 2 + c * 0.7 + r) * 0.03;
  ctx.fillStyle = T.bushDark;
  ctx.beginPath(); ctx.ellipse(c + 0.5, r + 0.55, 0.62, 0.5, 0, 0, 6.3); ctx.fill();
  const blobs = [[0.25, 0.35], [0.7, 0.3], [0.5, 0.6], [0.2, 0.75], [0.8, 0.72]];
  for (let i = 0; i < blobs.length; i++) {
    const [bx, by] = blobs[i];
    ctx.fillStyle = i % 2 ? T.bush : T.bushLight;
    ctx.beginPath(); ctx.arc(c + bx + sway, r + by - 0.25, 0.3 + ((h >> i) & 3) * 0.02, 0, 6.3); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
