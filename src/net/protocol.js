// 联网协议（局域网 v0，已实现）。详见 docs/NETWORK.md。
// 架构：Node + WebSocket 权威服务器运行同一份 src/sim + src/modes + src/world + src/ai；
// 客户端只发命令，服务器按固定 tick 推进并广播快照（按队伍过滤看不见的敌人）。
export const PROTOCOL_VERSION = 1;

// 实现：server/rooms.js（服务器）、src/net/remote-session.js + src/net/online.js（客户端）。所有消息为 JSON，字段 t = 类型。
export const MSG = {
  // client -> server
  HELLO: 'hello',          // {name}
  JOIN: 'join',            // {room, heroId}       房间不存在则创建，第一个进入的是房主
  LEAVE: 'leave',          // {}
  SET_HERO: 'hero',        // {heroId}
  CONFIG: 'config',        // {modeId, difficulty, teams:'coop'|'versus'}   仅房主
  START: 'start',          // {}                   仅房主（服务器 -> 客户端时见下）
  INPUT: 'input',          // {seq, cmd:{mx,my,attack,super}}  每个客户端 tick 一条
  PING: 'ping',            // {t0}
  // server -> client
  WELCOME: 'welcome',      // {clientId, v}
  ROOM: 'room',            // {code, hostId, config, inGame, players:[{id,name,heroId,team}]}
  //  START                // {modeId, seed, roster, fighterId, difficulty}  客户端据此 buildGame 出“镜像 Game”
  SNAPSHOT: 'snap',        // {ack, state: game.snapshot()（敌方隐身单位只给 hidden:1）, events:[...]}
  PONG: 'pong',            // {t0}
  END: 'end',              // {result}
  ERROR: 'error',          // {msg}
};

/** 命令压缩：浮点量化，便于发包 */
export function encodeCommand(cmd) {
  const q = (v) => Math.round((v || 0) * 100) / 100;
  const vec = (a) => (a ? (a.auto ? { auto: 1 } : { x: q(a.x), y: q(a.y) }) : null);
  return { mx: q(cmd.mx), my: q(cmd.my), attack: vec(cmd.attack), super: vec(cmd.super) };
}
export function decodeCommand(raw) {
  const vec = (a) => (a ? (a.auto ? { auto: true } : { x: +a.x || 0, y: +a.y || 0 }) : null);
  return { mx: Math.max(-1, Math.min(1, +raw.mx || 0)), my: Math.max(-1, Math.min(1, +raw.my || 0)), attack: vec(raw.attack), super: vec(raw.super) };
}
