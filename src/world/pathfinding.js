// 网格 A* 寻路（8 向，禁止切角）。只依赖 TileMap 查询接口。
export function findPath(map, sx, sy, tx, ty) {
  const W = map.w, H = map.h;
  const start = Math.floor(sy) * W + Math.floor(sx);
  let goalC = Math.floor(tx), goalR = Math.floor(ty);
  if (map.solidAt(goalC, goalR)) {
    const f = map.nearestFree(tx, ty, 0.3); goalC = Math.floor(f.x); goalR = Math.floor(f.y);
  }
  const goal = goalR * W + goalC;
  if (!map.inBounds(goalC, goalR)) return null;
  if (start === goal) return [{ x: tx, y: ty }];
  const g = new Float32Array(W * H).fill(Infinity);
  const came = new Int32Array(W * H).fill(-1);
  const closed = new Uint8Array(W * H);
  const heap = [];
  const push = (i, f) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0]; const last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const hfn = (i) => { const dx = Math.abs((i % W) - goalC), dy = Math.abs(((i / W) | 0) - goalR); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  g[start] = 0; push(start, hfn(start));
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  let found = false, iter = 0;
  while (heap.length && iter++ < 4000) {
    const [, cur] = pop();
    if (closed[cur]) continue;
    if (cur === goal) { found = true; break; }
    closed[cur] = 1;
    const cc = cur % W, cr = (cur / W) | 0;
    for (const [dx, dy, cost] of DIRS) {
      const nc = cc + dx, nr = cr + dy;
      if (map.solidAt(nc, nr)) continue;
      if (dx && dy && (map.solidAt(cc + dx, cr) || map.solidAt(cc, cr + dy))) continue;
      const ni = nr * W + nc;
      const ng = g[cur] + cost;
      if (ng < g[ni]) { g[ni] = ng; came[ni] = cur; push(ni, ng + hfn(ni)); }
    }
  }
  if (!found) return null;
  const path = [];
  for (let i = goal; i !== start && i >= 0; i = came[i]) path.push({ x: (i % W) + 0.5, y: ((i / W) | 0) + 0.5 });
  path.reverse();
  if (path.length && !map.solidAt(Math.floor(tx), Math.floor(ty))) path[path.length - 1] = { x: tx, y: ty };
  return path;
}
