// 传输层接口：send(msg) / onMessage(fn) / onClose(fn) / close()
// LoopbackTransport：进程内回环（测试用，也可用于“本机开房 + 本机加入”的调试）
// WebSocketTransport：浏览器端 WebSocket 包装（服务器见 server/ws.js + server/rooms.js）
export class LoopbackTransport {
  constructor() { this.peer = null; this.handlers = []; this.closers = []; }
  static pair() { const a = new LoopbackTransport(), b = new LoopbackTransport(); a.peer = b; b.peer = a; return [a, b]; }
  send(msg) { const data = JSON.stringify(msg); queueMicrotask(() => this.peer?.handlers.forEach((h) => h(JSON.parse(data)))); }
  onMessage(fn) { this.handlers.push(fn); }
  onClose(fn) { this.closers.push(fn); }
  close() { this.peer = null; this.closers.forEach((f) => f()); }
}

export class WebSocketTransport {
  constructor(url) {
    this.handlers = []; this.closers = [];
    this.ws = new WebSocket(url);
    this.ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } this.handlers.forEach((h) => h(m)); };
    this.ws.onclose = () => this.closers.forEach((f) => f());
    this.ready = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
  }
  send(msg) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  onMessage(fn) { this.handlers.push(fn); }
  onClose(fn) { this.closers.push(fn); }
  close() { this.ws.close(); }
}
