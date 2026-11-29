// 世界地图层：网格地块 + 碰撞/视线查询。与渲染、玩法无关，可被 sim / ai / 服务器复用。
import { TILES, TILE, OUT_OF_BOUNDS } from '../data/tiles.js';

export class TileMap {
  constructor(w, h, tiles) {
    this.w = w; this.h = h;
    this.tiles = tiles || new Uint8Array(w * h);
    this.version = 0; // 地块变化时自增（渲染缓存 / 寻路缓存据此失效）
    this.changes = []; // 本局地块变化记录 [{c,r,id}]，联网同步用
  }
  inBounds(c, r) { return c >= 0 && r >= 0 && c < this.w && r < this.h; }
  idAt(c, r) { return this.inBounds(c, r) ? this.tiles[r * this.w + c] : -1; }
  typeAt(c, r) { return this.inBounds(c, r) ? TILES[this.tiles[r * this.w + c]] : OUT_OF_BOUNDS; }
  solidAt(c, r) { return !!this.typeAt(c, r).solid; }
  blocksShotAt(c, r) { return !!this.typeAt(c, r).blocksShot; }
  isBushAt(x, y) { return !!this.typeAt(Math.floor(x), Math.floor(y)).bush; }
  isSolidPoint(x, y) { return this.solidAt(Math.floor(x), Math.floor(y)); }

  setTile(c, r, id) {
    if (!this.inBounds(c, r)) return;
    this.tiles[r * this.w + c] = id;
    this.version++;
    this.changes.push({ c, r, id });
  }
  /** 破坏可破坏地块，返回是否成功 */
  breakTile(c, r) {
    const t = this.typeAt(c, r);
    if (!t.breakable) return false;
    this.setTile(c, r, TILE.rubble);
    return true;
  }

  /** 圆形与实心地块的穿插修正（最近点推出），返回修正后坐标 */
  resolveCircle(x, y, rad, solidFn = (t) => t.solid) {
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      const c0 = Math.floor(x - rad), c1 = Math.floor(x + rad);
      const r0 = Math.floor(y - rad), r1 = Math.floor(y + rad);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          if (!solidFn(this.typeAt(c, r))) continue;
          const qx = Math.max(c, Math.min(x, c + 1));
          const qy = Math.max(r, Math.min(y, r + 1));
          const dx = x - qx, dy = y - qy;
          const d2 = dx * dx + dy * dy;
          if (d2 >= rad * rad) continue;
          if (d2 > 1e-10) {
            const d = Math.sqrt(d2);
            x += (dx / d) * (rad - d);
            y += (dy / d) * (rad - d);
          } else {
            // 圆心在方块内：沿最短轴推出
            const l = x - c, rr = c + 1 - x, t = y - r, b = r + 1 - y;
            const m = Math.min(l, rr, t, b);
            if (m === l) x = c - rad; else if (m === rr) x = c + 1 + rad;
            else if (m === t) y = r - rad; else y = r + 1 + rad;
          }
          moved = true;
        }
      }
      if (!moved) break;
    }
    return { x, y };
  }

  /** 带滑墙的圆形移动（分步，避免穿墙） */
  moveCircle(x, y, rad, dx, dy, solidFn) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (rad * 0.5)));
    const sx = dx / steps, sy = dy / steps;
    for (let i = 0; i < steps; i++) {
      let p = this.resolveCircle(x + sx, y, rad, solidFn);
      p = this.resolveCircle(p.x, p.y + sy, rad, solidFn);
      x = p.x; y = p.y;
    }
    return { x, y };
  }

  circleOverlapsSolid(x, y, rad, solidFn = (t) => t.solid) {
    const c0 = Math.floor(x - rad), c1 = Math.floor(x + rad);
    const r0 = Math.floor(y - rad), r1 = Math.floor(y + rad);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      if (!solidFn(this.typeAt(c, r))) continue;
      const qx = Math.max(c, Math.min(x, c + 1)), qy = Math.max(r, Math.min(y, r + 1));
      if ((x - qx) ** 2 + (y - qy) ** 2 < rad * rad) return true;
    }
    return false;
  }

  /** 遍历圆覆盖的格子 */
  forCellsInCircle(x, y, rad, fn) {
    const c0 = Math.floor(x - rad), c1 = Math.floor(x + rad);
    const r0 = Math.floor(y - rad), r1 = Math.floor(y + rad);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const qx = Math.max(c, Math.min(x, c + 1)), qy = Math.max(r, Math.min(y, r + 1));
      if ((x - qx) ** 2 + (y - qy) ** 2 <= rad * rad) fn(c, r);
    }
  }

  /** 子弹视线：线段上是否没有阻挡子弹的格子 */
  lineOfShot(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.ceil(d / 0.2));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (this.blocksShotAt(Math.floor(x0 + (x1 - x0) * t), Math.floor(y0 + (y1 - y0) * t))) return false;
    }
    return true;
  }
  /** 行走视线：半径 rad 的圆能否直线走过去 */
  lineWalkable(x0, y0, x1, y1, rad) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.ceil(d / 0.25));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (this.circleOverlapsSolid(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, rad)) return false;
    }
    return true;
  }
  /** 从 (x,y) 附近找最近的可站立点 */
  nearestFree(x, y, rad) {
    if (!this.circleOverlapsSolid(x, y, rad)) return { x, y };
    for (let ring = 1; ring < 8; ring++) {
      let best = null, bd = Infinity;
      for (let r = Math.floor(y) - ring; r <= Math.floor(y) + ring; r++)
        for (let c = Math.floor(x) - ring; c <= Math.floor(x) + ring; c++) {
          const cx = c + 0.5, cy = r + 0.5;
          if (this.circleOverlapsSolid(cx, cy, rad)) continue;
          const d = (cx - x) ** 2 + (cy - y) ** 2;
          if (d < bd) { bd = d; best = { x: cx, y: cy }; }
        }
      if (best) return best;
    }
    return { x, y };
  }
}
