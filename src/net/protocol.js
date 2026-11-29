// 联网协议草案（尚未接入真实网络）。
// 推荐架构：Node + WebSocket 权威服务器运行同一份 src/sim + src/modes + src/world；
// 客户端只发命令，服务器按固定 tick 推进并广播快照（或增量）。
export const PROTOCOL_VERSION = 1;

export const MSG = {
  // client -> server
  HELLO: 'hello',          // {v, name}
  JOIN: 'join',            // {roomId, heroId}
  INPUT: 'input',          // {seq, tick, cmd:{mx,my,attack,super}}
  PING: 'ping',            // {t}
  // server -> client
  WELCOME: 'welcome',      // {playerId, fighterId}
  ROOM: 'room',            // {roomId, players:[...], modeId, mapId}
  START: 'start',          // {seed, modeId, mapId, roster}
  SNAPSHOT: 'snapshot',    // {tick, ackSeq, state: game.snapshot()}
  EVENTS: 'events',        // {tick, events:[...]}
  PONG: 'pong',            // {t}
  END: 'end',              // {result}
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
