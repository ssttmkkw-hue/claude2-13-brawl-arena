// 权威联机房间：服务器运行与单机完全相同的 src/sim + modes + ai（Node 中 import），客户端只发命令。
// 60Hz 推进，20Hz 下发快照（按队伍过滤草丛里看不见的敌人坐标），人不够用电脑补位，掉线改由电脑接管。
import { buildRoster, buildGame } from '../src/match.js';
import { MODES } from '../src/modes/index.js';
import { HEROES } from '../src/data/heroes.js';
import { LocalSession } from '../src/net/session.js';
import { SIM_STEP } from '../src/sim/game.js';
import { BotController, RemoteController } from '../src/control/controllers.js';
import { MSG, PROTOCOL_VERSION, decodeCommand } from '../src/net/protocol.js';
import { createRng } from '../src/core/math.js';

const SNAPSHOT_EVERY = 3;   // 60/3 = 20Hz
const MAX_PLAYERS = 6;
const rooms = new Map();
let nextClientId = 1;

const clean = (s, n) => String(s ?? '').replace(/[<>&"'`\u0000-\u001f]/g, '').trim().slice(0, n);

export function handleConnection(conn) {
  const client = { id: nextClientId++, conn, name: `玩家${Math.floor(Math.random() * 900 + 100)}`, heroId: 'spark', room: null };
  conn.send({ t: MSG.WELCOME, clientId: client.id, v: PROTOCOL_VERSION });
  conn.on('message', (m) => { try { onMessage(client, m); } catch (e) { conn.send({ t: MSG.ERROR, msg: '服务器错误' }); console.error(e); } });
  conn.on('close', () => leaveRoom(client));
}

function onMessage(c, m) {
  switch (m.t) {
    case MSG.HELLO: c.name = clean(m.name, 12) || c.name; break;
    case MSG.JOIN: {
      const code = clean(m.room, 8).toUpperCase();
      if (!/^[A-Z0-9]{3,8}$/.test(code)) return c.conn.send({ t: MSG.ERROR, msg: '房间号需为 3~8 位字母或数字' });
      if (m.heroId in HEROES) c.heroId = m.heroId;
      let room = rooms.get(code);
      if (!room) { room = new Room(code); rooms.set(code, room); }
      if (room.match) return c.conn.send({ t: MSG.ERROR, msg: '该房间正在对战中，请稍后或换一个房间号' });
      if (room.clients.length >= MAX_PLAYERS) return c.conn.send({ t: MSG.ERROR, msg: '房间已满' });
      leaveRoom(c);
      room.add(c);
      break;
    }
    case MSG.LEAVE: leaveRoom(c); break;
    case MSG.SET_HERO: if (m.heroId in HEROES) { c.heroId = m.heroId; c.room?.broadcastRoom(); } break;
    case MSG.CONFIG: if (c.room && c.room.host === c) c.room.setConfig(m); break;
    case MSG.START: if (c.room && c.room.host === c && !c.room.match) c.room.start(); break;
    case MSG.INPUT: c.room?.match?.input(c, m); break;
    case MSG.PING: c.conn.send({ t: MSG.PONG, t0: m.t0 }); break;
  }
}

function leaveRoom(c) {
  const room = c.room;
  if (!room) return;
  room.remove(c);
  c.room = null;
  if (!room.clients.length) { room.stop(); rooms.delete(room.code); }
}

class Room {
  constructor(code) {
    this.code = code; this.clients = []; this.host = null; this.match = null;
    this.config = { modeId: 'gemgrab', difficulty: 'normal', teams: 'coop' };
  }
  add(c) { this.clients.push(c); c.room = this; if (!this.host) this.host = c; this.broadcastRoom(); }
  remove(c) {
    this.clients = this.clients.filter((x) => x !== c);
    if (this.host === c) this.host = this.clients[0] || null;
    this.match?.dropClient(c);
    this.broadcastRoom();
  }
  setConfig(m) {
    if (m.modeId in MODES) this.config.modeId = m.modeId;
    if (['easy', 'normal', 'hard'].includes(m.difficulty)) this.config.difficulty = m.difficulty;
    if (['coop', 'versus'].includes(m.teams)) this.config.teams = m.teams;
    this.broadcastRoom();
  }
  teamOf(i) {
    const mode = MODES[this.config.modeId];
    if (mode.ffa) return i;
    if (this.config.teams === 'versus') return i % 2;
    return i < mode.teamSize ? 0 : 1;
  }
  info() {
    return {
      t: MSG.ROOM, code: this.code, hostId: this.host?.id, config: this.config, inGame: !!this.match,
      players: this.clients.map((c, i) => ({ id: c.id, name: c.name, heroId: c.heroId, team: this.teamOf(i) })),
    };
  }
  broadcastRoom() { const msg = this.info(); for (const c of this.clients) c.conn.send(msg); }
  start() { this.match = new RoomMatch(this); this.broadcastRoom(); }
  endMatch() { this.match?.stop(); this.match = null; this.broadcastRoom(); }
  stop() { this.match?.stop(); this.match = null; }
}

class RoomMatch {
  constructor(room) {
    this.room = room;
    const { modeId, difficulty } = room.config;
    const seed = (Date.now() & 0xffff) || 1;
    const humans = room.clients.map((c, i) => ({ key: String(c.id), name: c.name, heroId: c.heroId, team: room.teamOf(i) }));
    this.roster = buildRoster(MODES[modeId], humans, createRng(seed));
    this.game = buildGame(modeId, this.roster, seed);
    this.session = new LocalSession(this.game);
    this.ctrl = new Map(); // clientId -> RemoteController
    const bbs = {};
    this.game.fighters.forEach((f, i) => {
      const key = this.roster[i].key;
      const c = key && room.clients.find((x) => String(x.id) === key);
      if (c) { const rc = new RemoteController(f.id); this.ctrl.set(c.id, rc); this.session.addController(rc); c.fighterId = f.id; }
      else this.session.addController(new BotController(f, { difficulty, seed, blackboard: bbs[f.team] || (bbs[f.team] = { targets: new Map() }) }));
    });
    this.sentChanges = 0; this.events = []; this.endedAt = null;
    for (const c of room.clients) {
      c.conn.send({ t: MSG.START, modeId, seed, roster: this.roster.map(({ key, ...r }) => r), fighterId: c.fighterId, difficulty });
    }
    this.game.drainEvents();
    this.last = performance.now(); this.acc = 0;
    this.timer = setInterval(() => this.loop(), 5);
  }
  input(c, m) {
    const rc = this.ctrl.get(c.id);
    if (rc && Number.isFinite(m.seq)) rc.push(decodeCommand(m.cmd || {}), m.seq);
  }
  dropClient(c) {
    const rc = this.ctrl.get(c.id);
    if (!rc) return;
    const idx = this.session.controllers.indexOf(rc);
    const f = this.game.fighterById(rc.fighterId);
    if (idx >= 0 && f) { f.isBot = true; f.name += '(电脑)'; this.session.controllers[idx] = new BotController(f, { difficulty: this.room.config.difficulty, seed: 7 }); }
    this.ctrl.delete(c.id);
  }
  loop() {
    const now = performance.now();
    this.acc += Math.min(0.25, (now - this.last) / 1000); this.last = now;
    while (this.acc >= SIM_STEP) {
      this.acc -= SIM_STEP;
      this.session.tick(SIM_STEP);
      this.events.push(...this.game.drainEvents());
      if (this.game.tick % SNAPSHOT_EVERY === 0) this.broadcast();
    }
    if (this.game.result && this.endedAt == null) this.endedAt = now;
    if (this.endedAt != null && now - this.endedAt > 1500) {
      for (const c of this.room.clients) c.conn.send({ t: MSG.END, result: this.game.result });
      this.room.endMatch();
    }
  }
  broadcast() {
    const g = this.game;
    const base = g.snapshot();
    const changes = g.map.changes.slice(this.sentChanges);
    this.sentChanges = g.map.changes.length;
    base.mapChanges = changes;
    const events = this.events; this.events = [];
    for (const c of this.room.clients) {
      const me = g.fighterById(c.fighterId);
      const team = me ? me.team : 0;
      const fighters = base.fighters.map((f) => (f.team === team || f.vis[team]) ? f
        : { id: f.id, team: f.team, alive: f.alive, hidden: 1, vis: f.vis, gems: f.gems, bounty: f.bounty, kills: f.kills, deaths: f.deaths, damageDealt: f.damageDealt, rank: f.rank, cubes: f.cubes });
      const hiddenIds = new Set(fighters.filter((f) => f.hidden).map((f) => f.id));
      // 防透视：看不见的敌人产生的带坐标事件（攻击、受伤、横扫、隐身、眩晕、接镖……）一律不发，只保留阵亡（击杀播报需要）
      const evs = events.filter((e) => !(hiddenIds.has(e.id) && e.type !== 'death'));
      c.conn.send({ t: MSG.SNAPSHOT, ack: this.ctrl.get(c.id)?.lastSeq ?? 0, state: { ...base, fighters }, events: evs });
    }
  }
  stop() { clearInterval(this.timer); }
}

export const _rooms = rooms; // 测试用
