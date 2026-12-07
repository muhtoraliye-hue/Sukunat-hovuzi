// Boshqaruv: telefon (joystik + barmoq bilan qarash + tugmalar) va kompyuter (WASD + sichqoncha)
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.move = { x: 0, y: 0 };
    this.walk = false;
    this.enabled = false;
    this.lookDX = 0;
    this.lookDY = 0;
    this.flags = { jump: false, throw: false, cam: false, next: false, light: false };
    this.sig = -1;
    this.talk = false;      // ratsiya tugmasi bosib turilibdi
    this.holdId = null;
    this.keys = new Set();
    this.touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    this.joyId = null;
    this.lookId = null;
    this.sens = 1;
    this._keyboard();
    this._mouse();
    this._touch();
  }

  consume(name) {
    const v = this.flags[name];
    this.flags[name] = false;
    return v;
  }

  consumeSig() {
    const k = this.sig;
    this.sig = -1;
    return k;
  }

  sigMenu(open) {
    const m = document.getElementById('sig-menu');
    if (m) m.classList.toggle('hidden', open === undefined ? !m.classList.contains('hidden') : !open);
  }

  consumeLook() {
    const l = { dx: this.lookDX * this.sens, dy: this.lookDY * this.sens };
    this.lookDX = this.lookDY = 0;
    return l;
  }

  reset() {
    this.move.x = this.move.y = 0;
    this.lookDX = this.lookDY = 0;
    for (const k in this.flags) this.flags[k] = false;
    this.sig = -1;
    this.talk = false;
    this.holdId = null;
    this.sigMenu(false);
    this.keys.clear();
    this.joyId = this.lookId = null;
    this._hideJoy();
  }

  // chat yozilayotganda bosilgan tugmalarni unutish
  release() {
    this.keys.clear();
    this.move.x = this.move.y = 0;
    this.walk = false;
    this.talk = false;
  }

  _keyboard() {
    const kb = () => {
      if (this.joyId !== null) return;
      const k = this.keys;
      this.move.x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      this.move.y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      this.walk = k.has('ShiftLeft') || k.has('ShiftRight');
    };
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.target.tagName === 'INPUT') return;
      this.keys.add(e.code);
      if (e.code === 'Space') { this.flags.jump = true; e.preventDefault(); }
      if (e.code === 'KeyE' || e.code === 'KeyQ') this.flags.throw = true;
      if (e.code === 'KeyF' && !e.repeat) this.flags.light = true;
      if (e.code === 'KeyV') this.talk = true;
      if (e.code === 'KeyC') this.flags.cam = true;
      if (e.code === 'Tab') { this.flags.next = true; e.preventDefault(); }
      if (/^Digit[1-4]$/.test(e.code)) this.sig = Number(e.code.slice(5)) - 1;
      kb();
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyV') this.talk = false;
      kb();
    });
    addEventListener('blur', () => { this.keys.clear(); kb(); });
  }

  _mouse() {
    const c = this.canvas;
    c.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.touch) return;
      if (document.pointerLockElement !== c) {
        try { c.requestPointerLock(); } catch {}
        return;
      }
      if (e.button === 2) this.flags.throw = true;
      if (e.button === 0) this.flags.next = true;
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === c && this.enabled) {
        this.lookDX += e.movementX * 0.0024;
        this.lookDY += e.movementY * 0.0024;
      }
    });
  }

  _touch() {
    const layer = document.getElementById('touch');
    this.base = document.getElementById('joy-base');
    this.knob = document.getElementById('joy-knob');
    const R = 58;
    layer.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.target.closest('[data-ui]')) return;
      const sb = e.target.closest('[data-sig]');
      if (sb) {
        e.preventDefault();
        this.sig = Number(sb.dataset.sig);
        this.sigMenu(false);
        return;
      }
      const hold = e.target.closest('[data-hold]');
      if (hold) {
        e.preventDefault();
        this.talk = true;
        this.holdId = e.pointerId;
        hold.classList.add('down');
        try { layer.setPointerCapture(e.pointerId); } catch {}
        return;
      }
      const btn = e.target.closest('[data-act]');
      if (btn && btn.dataset.act === 'sigmenu') {
        e.preventDefault();
        this.sigMenu();
        return;
      }
      this.sigMenu(false);
      if (btn) {
        e.preventDefault();
        this.flags[btn.dataset.act] = true;
        btn.classList.add('down');
        setTimeout(() => btn.classList.remove('down'), 140);
        return;
      }
      e.preventDefault();
      if (e.clientX < innerWidth * 0.45 && this.joyId === null) {
        this.joyId = e.pointerId;
        this.jo = { x: e.clientX, y: e.clientY };
        this.base.style.transform = `translate(${e.clientX - 70}px, ${e.clientY - 70}px)`;
        this.base.classList.add('on');
        this.knob.style.transform = 'translate(0px,0px)';
      } else if (this.lookId === null) {
        this.lookId = e.pointerId;
        this.lp = { x: e.clientX, y: e.clientY };
      }
      try { layer.setPointerCapture(e.pointerId); } catch {}
    });
    layer.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.joyId) {
        let dx = e.clientX - this.jo.x, dy = e.clientY - this.jo.y;
        const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        this.move.x = dx / R;
        this.move.y = -dy / R;
        this.walk = false;
        this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.knob.classList.toggle('run', Math.hypot(this.move.x, this.move.y) >= 0.62);
      } else if (e.pointerId === this.lookId) {
        this.lookDX += (e.clientX - this.lp.x) * 0.0065;
        this.lookDY += (e.clientY - this.lp.y) * 0.0065;
        this.lp = { x: e.clientX, y: e.clientY };
      }
    });
    const up = (e) => {
      if (e.pointerId === this.holdId) {
        this.talk = false;
        this.holdId = null;
        document.querySelectorAll('[data-hold].down').forEach((b) => b.classList.remove('down'));
      }
      if (e.pointerId === this.joyId) {
        this.joyId = null;
        this.move.x = this.move.y = 0;
        this._hideJoy();
      }
      if (e.pointerId === this.lookId) this.lookId = null;
    };
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', up);
  }

  _hideJoy() {
    this.base?.classList.remove('on');
    this.knob?.classList.remove('run');
  }
}
