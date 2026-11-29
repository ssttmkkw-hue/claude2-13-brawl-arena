// 联机客户端连接管理（大厅状态）：连接 /ws、建房/加房、同步房间信息、收到 START 时交给 main.js 建 RemoteSession。
import { WebSocketTransport } from './transport.js';
import { MSG } from './protocol.js';
import { Emitter } from '../core/emitter.js';

export class OnlineClient extends Emitter {
  constructor() { super(); this.transport = null; this.clientId = null; this.room = null; this.status = 'offline'; this.ping = null; }
  static defaultUrl() { return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`; }

  async connect(url = OnlineClient.defaultUrl(), name) {
    if (this.transport && this.status !== 'offline') return;
    this.status = 'connecting'; this.emit('status', this.status);
    const tr = new WebSocketTransport(url);
    this.transport = tr;
    tr.onMessage((m) => this.onMessage(m));
    tr.onClose(() => { this.status = 'offline'; this.room = null; this.transport = null; clearInterval(this.pingTimer); this.emit('status', 'offline'); this.emit('room', null); });
    await tr.ready;
    this.status = 'online'; this.emit('status', this.status);
    if (name) this.send({ t: MSG.HELLO, name });
    this.pingTimer = setInterval(() => this.send({ t: MSG.PING, t0: performance.now() }), 2000);
  }
  send(m) { this.transport?.send(m); }
  join(code, heroId) { this.send({ t: MSG.JOIN, room: code, heroId }); }
  leave() { this.send({ t: MSG.LEAVE }); this.room = null; this.emit('room', null); }
  setHero(heroId) { this.send({ t: MSG.SET_HERO, heroId }); }
  config(cfg) { this.send({ t: MSG.CONFIG, ...cfg }); }
  start() { this.send({ t: MSG.START }); }
  isHost() { return this.room && this.room.hostId === this.clientId; }
  disconnect() { this.transport?.close(); }

  onMessage(m) {
    switch (m.t) {
      case MSG.WELCOME: this.clientId = m.clientId; break;
      case MSG.ROOM: this.room = m; this.emit('room', m); break;
      case MSG.START: this.emit('start', m); break;
      case MSG.ERROR: this.emit('error', m.msg); break;
      case MSG.PONG: this.ping = Math.round(performance.now() - m.t0); this.emit('ping', this.ping); break;
      case MSG.END: this.emit('end', m); break;
    }
  }
}
