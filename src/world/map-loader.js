// 把 ASCII 地图数据展开为 TileMap + 标记点
import { TileMap } from './tilemap.js';
import { CHAR_TO_TILE, CHAR_TO_MARKER } from '../data/tiles.js';

const SWAP_POINT = { r: 'b', b: 'r' };

export function expandRows(def) {
  const rows = def.rows;
  if (def.symmetry === 'point') {
    const top = rows.slice(0, -1);
    const mid = rows[rows.length - 1];
    const bottom = top.slice().reverse().map((row) => [...row].reverse().map((ch) => SWAP_POINT[ch] || ch).join(''));
    return [...top, mid, ...bottom];
  }
  if (def.symmetry === 'quad') {
    const half = rows.map((row) => row + [...row.slice(0, -1)].reverse().join(''));
    return [...half, ...half.slice(0, -1).reverse()];
  }
  return rows.slice();
}

export function loadMap(def) {
  const rows = expandRows(def);
  const h = rows.length, w = rows[0].length;
  for (const [i, row] of rows.entries()) {
    if (row.length !== w) throw new Error(`地图 ${def.name} 第 ${i} 行宽度 ${row.length} ≠ ${w}`);
  }
  const tiles = new Uint8Array(w * h);
  const markers = { spawnA: [], spawnB: [], spawn: [], gemMine: [], powerBox: [], zone: [] };
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const ch = rows[r][c];
      if (ch in CHAR_TO_MARKER) {
        markers[CHAR_TO_MARKER[ch]].push({ x: c + 0.5, y: r + 0.5 });
        tiles[r * w + c] = 0;
      } else if (ch in CHAR_TO_TILE) {
        tiles[r * w + c] = CHAR_TO_TILE[ch];
      } else throw new Error(`未知地图字符 "${ch}"`);
    }
  }
  // 出生点按 x 排序，保证 spawnIndex 对应左/中/右
  markers.spawnA.sort((a, b) => a.x - b.x);
  markers.spawnB.sort((a, b) => a.x - b.x);
  return { map: new TileMap(w, h, tiles), markers, name: def.name };
}
