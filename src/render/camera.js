// 相机：世界（格）↔ 屏幕（逻辑像素）换算
export class Camera {
  constructor() { this.x = 0; this.y = 0; this.ppt = 50; this.vw = 1280; this.vh = 720; this.shake = 0; this.ox = 0; this.oy = 0; }
  setViewport(vw, vh, tilesTall = 13) { this.vw = vw; this.vh = vh; this.tiles = this.tiles || tilesTall; this.ppt = vh / this.tiles; }
  /** 平滑缩放到显示 tilesTall 格高（本地多人共享镜头用） */
  zoomTo(tilesTall, dt, snap = false) {
    const k = snap ? 1 : 1 - Math.pow(0.02, dt);
    this.tiles = (this.tiles || 13) + (tilesTall - (this.tiles || 13)) * k;
    this.ppt = this.vh / this.tiles;
  }
  clampTo(map) {
    const hw = this.vw / 2 / this.ppt, hh = this.vh / 2 / this.ppt, m = 0.6;
    this.x = map.w + 2 * m <= hw * 2 ? map.w / 2 : Math.max(hw - m, Math.min(map.w + m - hw, this.x));
    this.y = map.h + 2 * m <= hh * 2 ? map.h / 2 : Math.max(hh - m, Math.min(map.h + m - hh, this.y));
  }
  follow(tx, ty, map, dt, snap = false) {
    const k = snap ? 1 : 1 - Math.pow(0.0005, dt);
    this.x += (tx - this.x) * k; this.y += (ty - this.y) * k;
    this.clampTo(map);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const s = this.shake * this.shake * 0.25;
    this.ox = (Math.random() * 2 - 1) * s; this.oy = (Math.random() * 2 - 1) * s;
  }
  worldToScreen(x, y) { return { x: (x - this.x - this.ox) * this.ppt + this.vw / 2, y: (y - this.y - this.oy) * this.ppt + this.vh / 2 }; }
  screenToWorld(sx, sy) { return { x: (sx - this.vw / 2) / this.ppt + this.x + this.ox, y: (sy - this.vh / 2) / this.ppt + this.y + this.oy }; }
}
