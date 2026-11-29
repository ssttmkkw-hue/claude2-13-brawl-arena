// 传输层接口：send(msg) / onMessage(fn) / close()
// LoopbackTransport：进程内回环（测试用，也可用于“本机开房 + 本机加入”的调试）
// WebSocketTransport：浏览器端 WebSocket 包装（服务器尚未实现）
export class LoopbackTransport {
  constructor() { this.peer = null; this.handlers = []; }
  static pair() { const a = new LoopbackTransport(), b = new LoopbackTransport(); a.peer = b; b.peer = a; return [a, b]; }
  send(msg) { const data = JSON.stringify(msg); queueMicrotask(() => this.peer?.handlers.forEach((h) => h(JSON.parse(data)))); }
  onMessage(fn) { this.handlers.push(fn); }
  close() { this.peer = null; }
}

export class WebSocketTransport {
  constructor(url) {
    this.handlers = [];
    this.ws = new WebSocket(url);
    this.ws.onmessage = (e) => { const m = JSON.parse(e.data); this.handlers.forEach((h) => h(m)); };
    this.ready = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
  }
  send(msg) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  onMessage(fn) { this.handlers.push(fn); }
  close() { this.ws.close(); }
}
