// Aloqa: Online (WebSocket server) yoki Yolg'iz (xona brauzerning o'zida ishlaydi)
import { Room } from './room.js';

export class OnlineConn {
  constructor(url) {
    this.onmsg = null;
    this.onclose = null;
    this.q = [];
    this.ws = new WebSocket(url);
    this.ws.onopen = () => {
      for (const s of this.q) this.ws.send(s);
      this.q = [];
    };
    this.ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      this.onmsg?.(m);
    };
    this.ws.onclose = () => this.onclose?.();
    this.ws.onerror = () => {};
  }
  get online() { return true; }
  send(o) {
    const s = JSON.stringify(o);
    if (this.ws.readyState === 1) this.ws.send(s);
    else if (this.ws.readyState === 0) this.q.push(s);
  }
  close() {
    this.onclose = null;
    this.onmsg = null;
    try { this.ws.close(); } catch {}
  }
}

export class LocalConn {
  constructor() {
    this.id = 'p1';
    this.name = 'Siz';
    this.onmsg = null;
    this.onclose = null;
    this.room = new Room('SOLO', false);
    this.joined = false;
    this.last = performance.now();
    this.iv = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.room.tick(dt);
    }, 50);
  }
  get online() { return false; }
  send(o) {
    switch (o.t) {
      case 'hello':
        this.name = o.name;
        break;
      case 'create':
      case 'quick':
        if (!this.joined) {
          this.joined = true;
          this.onmsg?.({ t: 'welcome', id: this.id });
          this.room.addPlayer({ id: this.id, name: this.name, send: (m) => queueMicrotask(() => this.onmsg?.(m)) });
        }
        break;
      case 'leave':
        break;
      default:
        this.room.handle(this.id, o);
    }
  }
  close() {
    clearInterval(this.iv);
    this.onmsg = null;
    this.room.removePlayer(this.id);
  }
}
