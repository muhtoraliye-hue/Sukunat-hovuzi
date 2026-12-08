// Aloqa: Online (WebSocket server) yoki Yolg'iz (xona brauzerning o'zida ishlaydi)
import { Room } from './room.js';

// Online aloqa: uzilsa o'zi qayta ulanadi (40 soniyagacha urinadi)
export class OnlineConn {
  constructor(url, sid = null) {
    this.url = url;
    this.sid = sid;          // server bergan maxfiy kalit: shu bilan o'yinga qaytamiz
    this.onmsg = null;
    this.onclose = null;     // butunlay uzilganda
    this.onstatus = null;    // 'reconnecting' | 'online'
    this.q = [];
    this.closed = false;
    this.connected = false;
    this.everOpened = false;
    this.lostAt = 0;
    this.timer = null;
    this.pingWait = null;
    this._open();
  }
  get online() { return true; }
  _open() {
    clearTimeout(this.timer);
    this.timer = null;
    let ws;
    try { ws = new WebSocket(this.url); } catch { return this._lost(); }
    this.ws = ws;
    ws.onopen = () => {
      if (ws !== this.ws) return;
      this.connected = true;
      this.everOpened = true;
      if (this.sid) ws.send(JSON.stringify({ t: 'resume', sid: this.sid }));
      for (const s of this.q) ws.send(s);
      this.q = [];
    };
    ws.onmessage = (e) => {
      if (ws !== this.ws) return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'pong') { clearTimeout(this.pingWait); this.pingWait = null; }
      if (m.t === 'welcome') {
        this.sid = m.sid;
        if (this.lostAt) { this.lostAt = 0; this.onstatus?.('online'); }
      }
      this.onmsg?.(m);
    };
    ws.onclose = () => {
      if (ws !== this.ws) return;
      this.connected = false;
      this._lost();
    };
    ws.onerror = () => {};
  }
  _lost() {
    if (this.closed || this.timer) return;
    if (!this.sid) {
      // hali sessiya ochilmagan — qayta urinishning ma'nosi yo'q
      this.closed = true;
      this.onclose?.(this.everOpened);
      return;
    }
    if (!this.lostAt) {
      this.lostAt = Date.now();
      this.onstatus?.('reconnecting');
    }
    if (Date.now() - this.lostAt > 40000) {
      this.closed = true;
      this.onclose?.(true);
      return;
    }
    this.timer = setTimeout(() => this._open(), 1500);
  }
  // Ilova qayta ochilganda (Telegram yig'ib qo'yilgandan keyin) darrov tekshirish
  kick() {
    if (this.closed) return;
    if (!this.connected) {
      if (this.ws && this.ws.readyState === 0) return;
      clearTimeout(this.timer);
      this.timer = null;
      return this._open();
    }
    // ulanish "ochiq" ko'rinsa ham o'lik bo'lishi mumkin — ping bilan tekshiramiz
    if (this.pingWait) return;
    try { this.ws.send(JSON.stringify({ t: 'ping', at: Date.now() })); } catch {}
    this.pingWait = setTimeout(() => {
      this.pingWait = null;
      const ws = this.ws;
      ws.onclose = null;
      try { ws.close(); } catch {}
      this.connected = false;
      this._lost();
    }, 4000);
  }
  send(o) {
    const s = JSON.stringify(o);
    if (this.connected && this.ws.readyState === 1) this.ws.send(s);
    else if (o.t !== 'st' && o.t !== 'n' && this.q.length < 40) this.q.push(s);
  }
  close() {
    this.closed = true;
    clearTimeout(this.timer);
    clearTimeout(this.pingWait);
    this.onclose = this.onmsg = this.onstatus = null;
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
        this.cls = o.cls;
        this.hat = o.hat;
        break;
      case 'create':
      case 'quick':
        if (!this.joined) {
          this.joined = true;
          this.onmsg?.({ t: 'welcome', id: this.id });
          this.room.addPlayer({ id: this.id, name: this.name, cls: this.cls, hat: this.hat, send: (m) => queueMicrotask(() => this.onmsg?.(m)) });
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
