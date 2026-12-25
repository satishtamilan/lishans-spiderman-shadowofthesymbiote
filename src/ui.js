import { HALF, N, BLOCK, DISTRICTS } from './world.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(game) {
    this.game = game;
    this.el = {};
    for (const id of ['hud', 'hpFill', 'xpFill', 'lvl', 'suitName', 'allyHint', 'clock', 'weatherName', 'coopInfo', 'chapterTitle', 'objective', 'crimeInfo', 'bossBar', 'bossName', 'bossFill', 'minimap', 'district', 'crosshair', 'spidersense', 'notify', 'prompt', 'vignette', 'flash', 'dialogue', 'dlgName', 'dlgText']) this.el[id] = $(id);
    this.mm = this.el.minimap.getContext('2d');
    this.bigMap = false;
    this.objSub = '';
    this.objText = '';
    this.promptT = 0;
    this.hurtT = 0;
    this.flashV = 0;
    this.dlg = null;
    this.buildMapImage();
    this.el.dialogue.addEventListener('click', () => this.advanceDialogue());
  }

  buildMapImage() {
    const size = 1024, s = size / (HALF * 2);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.fillStyle = '#1c222b'; g.fillRect(0, 0, size, size);
    const w = this.game.world;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const cc = w.cellCenter(i, j);
      const park = (i === 3 || i === 4) && (j === 7 || j === 8);
      g.fillStyle = park ? '#2f5d34' : '#4a5260';
      g.fillRect((cc.x - BLOCK / 2 + HALF) * s, (cc.z - BLOCK / 2 + HALF) * s, BLOCK * s, BLOCK * s);
    }
    g.fillStyle = '#7a8596';
    for (const b of w.colliders) {
      if (b.kind !== 'building') continue;
      g.fillRect((b.min.x + HALF) * s, (b.min.z + HALF) * s, (b.max.x - b.min.x) * s, (b.max.z - b.min.z) * s);
    }
    g.strokeStyle = 'rgba(255,255,255,0.15)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(size / 2, 0); g.lineTo(size / 2, size); g.moveTo(0, size / 2); g.lineTo(size, size / 2); g.stroke();
    this.mapImg = c;
    this.mapScale = s;
  }

  show(on) { this.el.hud.classList.toggle('hidden', !on); }

  notify(title, sub = '') {
    const d = document.createElement('div');
    d.className = 'n';
    d.textContent = title;
    if (sub) {
      const small = document.createElement('small');
      small.textContent = sub;
      d.appendChild(small);
    }
    this.el.notify.appendChild(d);
    setTimeout(() => d.remove(), 3300);
  }

  prompt(text, secs = 2) { this.el.prompt.textContent = text; this.promptT = secs; }
  hurt() { this.hurtT = 0.5; }
  flash(v = 1) { this.flashV = v; }

  setObjective(title, text) { this.el.chapterTitle.textContent = title; this.objText = text; this.objSub = ''; this.renderObjective(); }
  setObjectiveSub(sub) { if (sub !== this.objSub) { this.objSub = sub; this.renderObjective(); } }
  renderObjective() { this.el.objective.textContent = this.objText + (this.objSub ? ` (${this.objSub})` : ''); }

  bossBar(boss) {
    this.boss = boss;
    this.el.bossBar.classList.toggle('hidden', !boss);
    if (boss) this.el.bossName.textContent = boss.bossName;
  }

  dialogue(lines, done) {
    this.dlg = { lines, i: 0, done, t: 0 };
    this.el.dialogue.classList.remove('hidden');
    this.showLine();
  }

  showLine() {
    const [who, text] = this.dlg.lines[this.dlg.i];
    this.el.dlgName.textContent = who;
    this.el.dlgText.textContent = text;
    this.dlg.t = 0;
    this.dlg.dur = 2.2 + text.length * 0.045;
  }

  advanceDialogue() {
    if (!this.dlg) return;
    this.dlg.i++;
    if (this.dlg.i >= this.dlg.lines.length) {
      const done = this.dlg.done;
      this.dlg = null;
      this.el.dialogue.classList.add('hidden');
      done?.();
    } else this.showLine();
  }

  closeDialogue() {
    this.dlg = null;
    this.el.dialogue.classList.add('hidden');
  }

  toggleMap() {
    this.bigMap = !this.bigMap;
    this.el.minimap.classList.toggle('big', this.bigMap);
    const px = this.bigMap ? 800 : 220;
    this.el.minimap.width = this.el.minimap.height = px;
  }

  update(dt) {
    const g = this.game, p = g.player, e = this.el;
    if (this.dlg) {
      this.dlg.t += dt;
      if (g.input.hit('Enter') || g.input.hit('NumpadEnter') || this.dlg.t > this.dlg.dur) this.advanceDialogue();
    }
    e.hpFill.style.width = `${(p.hp / p.maxHp) * 100}%`;
    e.xpFill.style.width = `${(p.xp / (p.level * 120)) * 100}%`;
    e.lvl.textContent = `LV ${p.level}`;
    e.suitName.textContent = p.suit === 'symbiote' ? 'Symbiote Suit' : 'Classic Suit';
    const allies = g.story.unlockedAllies.length;
    e.allyHint.textContent = g.touch.active ? '' : allies ? `G: call Spider ally (${allies} unlocked)${p.symbioteUnlocked ? ' · B: suit' : ''}` : p.symbioteUnlocked ? 'B: switch suit' : '';
    e.clock.textContent = g.sky.hourString + (g.sky.night > 0.5 ? ' ☾' : ' ☀');
    e.weatherName.textContent = g.weather.name + (g.weather.mode === 'auto' ? '' : g.weather.mode === 'sync' ? ' (host)' : ' (locked)');
    const net = g.net;
    let coop = '';
    if (net?.connected && net.remote) coop = `CO-OP · ${net.remote.label} Lv ${net.remote.level} · ${Math.round(net.remote.pos.distanceTo(p.pos))}m`;
    else if (net?.isHost) coop = net.open ? `ROOM CODE: ${net.code} · waiting for Player 2` : 'Creating room…';
    if (coop !== this.coopText) { this.coopText = coop; e.coopInfo.textContent = coop; }
    const di = g.world.districtIndex(p.pos.x, p.pos.z);
    e.district.textContent = `${DISTRICTS[di]} · Crime ${g.crime.districtCrime[di]}% · Stopped ${g.crime.stopped}`;
    const near = g.crime.nearest();
    e.crimeInfo.textContent = near ? `⚠ ${near.crime.type.name}: ${Math.round(near.dist)}m · ${Math.max(0, Math.ceil(near.crime.timeLeft))}s` : '';
    if (this.boss) e.bossFill.style.width = `${Math.max(0, this.boss.hp / this.boss.maxHp) * 100}%`;
    e.spidersense.classList.toggle('on', p.senseT > 0);
    e.crosshair.classList.toggle('lock', !!g.zipAvailable);
    this.promptT -= dt;
    if (this.promptT <= 0) e.prompt.textContent = '';
    this.hurtT = Math.max(0, this.hurtT - dt);
    e.vignette.style.opacity = Math.max(this.hurtT * 1.6, p.hp / p.maxHp < 0.3 ? 0.5 : 0);
    this.flashV = Math.max(0, this.flashV - dt * 1.5);
    e.flash.style.opacity = this.flashV;
    this.drawMap();
  }

  drawMap() {
    const g = this.game, ctx = this.mm, cw = this.el.minimap.width;
    const p = g.player.pos, s = this.mapScale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, cw);
    ctx.save();
    let toScreen;
    if (this.bigMap) {
      const k = cw / this.mapImg.width;
      ctx.drawImage(this.mapImg, 0, 0, cw, cw);
      toScreen = (x, z) => [(x + HALF) * s * k, (z + HALF) * s * k];
    } else {
      ctx.beginPath(); ctx.arc(cw / 2, cw / 2, cw / 2, 0, Math.PI * 2); ctx.clip();
      const zoom = 1.1;
      const yaw = g.cam.yaw;
      const rot = -Math.PI / 2 - Math.atan2(Math.cos(yaw), Math.sin(yaw));
      const cos = Math.cos(rot), sin = Math.sin(rot);
      ctx.translate(cw / 2, cw / 2);
      ctx.rotate(rot);
      ctx.scale(zoom, zoom);
      ctx.drawImage(this.mapImg, -(p.x + HALF) * s, -(p.z + HALF) * s);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      toScreen = (x, z) => {
        const dx = (x - p.x) * s * zoom, dz = (z - p.z) * s * zoom;
        let sx = dx * cos - dz * sin, sy = dx * sin + dz * cos;
        const r = Math.hypot(sx, sy), max = cw / 2 - 8;
        if (r > max) { sx *= max / r; sy *= max / r; }
        return [cw / 2 + sx, cw / 2 + sy];
      };
    }
    const dot = (x, z, color, r = 4) => { const [a, b] = toScreen(x, z); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(a, b, r, 0, Math.PI * 2); ctx.fill(); };
    for (const e of g.npcs.enemies) if (e.active && e.pos.distanceTo(p) < 120) dot(e.pos.x, e.pos.z, '#ff4444', e.isBoss ? 6 : 2.5);
    for (const c of g.crime.active) { dot(c.pos.x, c.pos.z, '#ff1a1a', 7); dot(c.pos.x, c.pos.z, '#fff', 2.5); }
    for (const a of g.npcs.allies) dot(a.pos.x, a.pos.z, '#33e0ff', 4);
    const rp = g.net?.remote;
    if (rp?.hasState) { dot(rp.pos.x, rp.pos.z, '#000', 7); dot(rp.pos.x, rp.pos.z, '#4dff88', 5); }
    const op = g.story.objectivePos;
    if (op) { dot(op.x, op.z, '#ffd21f', 7); dot(op.x, op.z, '#000', 2.5); }
    const [px, py] = toScreen(p.x, p.z);
    ctx.translate(px, py);
    ctx.rotate(this.bigMap ? Math.PI - g.player.yaw : g.cam.yaw - g.player.yaw);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}
