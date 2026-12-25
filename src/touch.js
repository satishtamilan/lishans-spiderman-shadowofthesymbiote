// On-screen controls for phones and tablets: a floating joystick on the left, drag-to-look anywhere else,
// and action buttons that feed the same key codes the keyboard uses.
const STICK_R = 56;
const LOOK_GAIN = 2.2;

const BUTTONS = [
  // [id, label, code, class]
  ['tJump', 'JUMP\nSWING', 'Space', 'act big'],
  ['tPunch', 'PUNCH', 'MouseLeft', 'act'],
  ['tWeb', 'WEB', 'KeyF', 'act'],
  ['tZip', 'ZIP', 'KeyE', 'act'],
  ['tDodge', 'DODGE', 'KeyQ', 'act'],
  ['tDrop', 'LET GO', 'KeyC', 'act'],
  ['tPause', '❚❚', 'Escape', 'sys'],
  ['tMap', 'MAP', 'KeyM', 'sys'],
  ['tAlly', 'ALLY', 'KeyG', 'sys'],
  ['tSuit', 'SUIT', 'KeyB', 'sys'],
];

// Capture can throw if the pointer was already released by the browser; the control still works without it.
const capture = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch {} };

export class TouchControls {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.stickId = null;
    this.look = new Map();
    this.shown = null;
    this.vis = {};

    const root = this.root = document.createElement('div');
    root.id = 'touch';
    root.className = 'hidden';
    this.base = document.createElement('div');
    this.base.id = 'stickBase';
    this.knob = document.createElement('div');
    this.knob.id = 'stickKnob';
    this.base.appendChild(this.knob);
    root.appendChild(this.base);

    this.btn = {};
    for (const [id, label, code, cls] of BUTTONS) {
      const b = document.createElement('div');
      b.id = id;
      b.className = `tbtn ${cls}`;
      b.textContent = label;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        capture(b, e);
        b.classList.add('on');
        this.game.input.press(code);
      });
      const up = () => { b.classList.remove('on'); this.game.input.release(code); };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      root.appendChild(b);
      this.btn[id] = b;
    }

    root.addEventListener('pointerdown', (e) => this.down(e));
    root.addEventListener('pointermove', (e) => this.move(e));
    root.addEventListener('pointerup', (e) => this.up(e));
    root.addEventListener('pointercancel', (e) => this.up(e));
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.appendChild(root);

    if (matchMedia('(pointer: coarse)').matches) this.enable();
    addEventListener('touchstart', () => this.enable(), { once: true, passive: true });
  }

  enable() {
    if (this.active) return;
    this.active = true;
    document.body.classList.add('touch');
    const hint = document.getElementById('dlgHint');
    if (hint) hint.textContent = 'Tap to continue';
  }

  down(e) {
    e.preventDefault();
    capture(this.root, e);
    if (this.stickId === null && e.clientX < innerWidth * 0.42) {
      this.stickId = e.pointerId;
      this.cx = e.clientX; this.cy = e.clientY;
      this.base.style.left = `${this.cx}px`;
      this.base.style.top = `${this.cy}px`;
      this.base.classList.add('on');
      this.setKnob(0, 0);
    } else {
      this.look.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  }

  move(e) {
    if (e.pointerId === this.stickId) {
      let dx = e.clientX - this.cx, dy = e.clientY - this.cy;
      const len = Math.hypot(dx, dy);
      if (len > STICK_R) { dx *= STICK_R / len; dy *= STICK_R / len; }
      this.setKnob(dx, dy);
      const inp = this.game.input;
      inp.stick.x = dx / STICK_R;
      inp.stick.y = -dy / STICK_R;
      const sprint = len > STICK_R * 1.15;
      if (sprint !== this.sprint) {
        this.sprint = sprint;
        this.knob.classList.toggle('sprint', sprint);
        if (sprint) inp.press('ShiftLeft'); else inp.release('ShiftLeft');
      }
      return;
    }
    const l = this.look.get(e.pointerId);
    if (!l) return;
    const m = this.game.input.mouse;
    m.dx += (e.clientX - l.x) * LOOK_GAIN;
    m.dy += (e.clientY - l.y) * LOOK_GAIN;
    l.x = e.clientX; l.y = e.clientY;
  }

  up(e) {
    if (e.pointerId === this.stickId) this.resetStick();
    this.look.delete(e.pointerId);
  }

  resetStick() {
    this.stickId = null;
    const inp = this.game.input;
    inp.stick.x = inp.stick.y = 0;
    if (this.sprint) { this.sprint = false; inp.release('ShiftLeft'); this.knob.classList.remove('sprint'); }
    this.base.classList.remove('on');
    this.base.style.left = this.base.style.top = '';
    this.setKnob(0, 0);
  }

  setKnob(x, y) { this.knob.style.transform = `translate(${x}px, ${y}px)`; }

  setVisible(id, on) {
    if (this.vis[id] === on) return;
    this.vis[id] = on;
    this.btn[id].classList.toggle('hidden', !on);
  }

  update() {
    if (!this.active) return;
    const g = this.game;
    const show = g.started && !g.paused;
    if (show !== this.shown) {
      this.shown = show;
      this.root.classList.toggle('hidden', !show);
      if (!show) {
        this.resetStick();
        this.look.clear();
        for (const [, , code] of BUTTONS) g.input.release(code);
        for (const b of Object.values(this.btn)) b.classList.remove('on');
      }
    }
    if (!show) return;
    const p = g.player;
    this.setVisible('tDrop', p.state === 'wall');
    this.setVisible('tAlly', g.story.unlockedAllies.length > 0);
    this.setVisible('tSuit', !!p.symbioteUnlocked);
  }
}
