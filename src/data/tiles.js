// 地块类型：纯数据。渲染外观在 render/theme.js，玩法规则只看这里的属性。
// solid: 阻挡移动  blocksShot: 阻挡子弹  breakable: 可被“破墙”效果摧毁  bush: 草丛（隐身）  tall: 渲染为立体块
export const TILES = [
  { id: 0, key: 'floor' },
  { id: 1, key: 'wall', solid: true, blocksShot: true, tall: true, breakable: true },
  { id: 2, key: 'crate', solid: true, blocksShot: true, tall: true, breakable: true },
  { id: 3, key: 'bush', bush: true },
  { id: 4, key: 'water', solid: true },
  { id: 5, key: 'steel', solid: true, blocksShot: true, tall: true },
  { id: 6, key: 'rubble' }, // 被摧毁后留下的碎石地面，可通行
];
export const TILE = Object.fromEntries(TILES.map((t) => [t.key, t.id]));
export const OUT_OF_BOUNDS = { id: -1, key: 'oob', solid: true, blocksShot: true };

/** ASCII 地图字符 -> 地块 */
export const CHAR_TO_TILE = { '.': 0, '#': 1, 'B': 2, '*': 3, '~': 4, 'X': 5 };
/** ASCII 地图字符 -> 标记（标记所在格为地面） */
export const CHAR_TO_MARKER = { b: 'spawnA', r: 'spawnB', S: 'spawn', G: 'gemMine', P: 'powerBox', Z: 'zone' };
