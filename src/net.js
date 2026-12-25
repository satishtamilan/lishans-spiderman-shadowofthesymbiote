import * as THREE from 'three';
import { Humanoid } from './character.js';
import { Player } from './player.js';
import { CRIME_TYPES } from './crime.js';
import { damp, angleLerp, makeCanvasTexture } from './utils.js';
import { TURN_SERVERS } from './turn.js';
import { RelayHost, RelayGuest, RelayConn } from './relay.js';

const PREFIX = 'lishans-sots-';
const PEER_OPTIONS = {
  debug: 1,
  config: {
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
      ...TURN_SERVERS,
    ],
  },
};
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ENEMY_TYPES = ['thug', 'gunner', 'brute'];
const r2 = (v) => Math.round(v * 100) / 100;
const vec = (a) => new THREE.Vector3(a[0], a[1], a[2]);

function roomCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}

function nameTag(text) {
  const tex = makeCanvasTexture(256, 64, (g) => {
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.beginPath(); g.roundRect(8, 8, 240, 48, 12); g.fill();
    g.fillStyle = '#4dff88'; g.font = 'bold 28px Segoe UI, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 128, 33);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.renderOrder = 10;
  return sprite;
}

// The other human player, rendered from network snapshots. Enemies can target it like the local player.
export class RemotePlayer {
  constructor(game, label) {
    this.game = game;
    this.pos = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.anchor = new THREE.Vector3();
    this.yaw = 0;
    this.state = 'ground';
    this.suit = 'spider';
    this.wall = null;
    this.attackT = 0; this.attackDur = 0.32; this.combo = 0;
    this.dodgeT = 0; this.flip = 0; this.flipSpeed = 0; this.lastFlip = 0;
    this.leftArm = false;
    this.level = 1; this.hpRatio = 1;
    this.label = label;
    this.hasState = false;
    this._c = new THREE.Vector3();
    this.lastSense = 0;
    this.buildModel();
    this.webLine = game.player.webLine.clone();
    this.webLine.visible = false;
    game.scene.add(this.webLine);
    this.tag = nameTag(label);
    game.scene.add(this.tag);
  }

  buildModel() {
    if (this.model) this.model.dispose();
    this.model = new Humanoid(this.suit === 'symbiote' ? 'symbiote' : 'spider');
    this.game.scene.add(this.model.root);
  }

  get center() { return this._c.copy(this.pos).setY(this.pos.y + 1); }
  get speed() { return this.vel.length(); }
  get senseT() { return 0; }
  set senseT(v) {
    const now = this.game.time;
    if (now - this.lastSense < 0.3) return;
    this.lastSense = now;
    this.game.net.send({ t: 'sense', d: v });
  }

  takeDamage(n, from) {
    if (this.dodgeT > 0) return false;
    this.game.net.send({ t: 'dmg', n, f: from ? [r2(from.x), r2(from.y), r2(from.z)] : null });
    return true;
  }

  apply(s) {
    this.target.set(s.p[0], s.p[1], s.p[2]);
    this.vel.set(s.v[0], s.v[1], s.v[2]);
    if (!this.hasState || this.target.distanceTo(this.pos) > 15) this.pos.copy(this.target);
    this.hasState = true;
    this.yaw = s.y;
    this.state = s.st;
    this.attackT = s.at; this.combo = s.cb; this.dodgeT = s.dg; this.leftArm = s.la;
    this.level = s.lv; this.hpRatio = s.hp;
    if (s.an) this.anchor.set(s.an[0], s.an[1], s.an[2]);
    this.wall = s.wn ? { normal: new THREE.Vector3(s.wn[0], 0, s.wn[1]) } : null;
    if (this.state === 'wall' && !this.wall) this.state = 'air';
    if (s.fl && !this.lastFlip) { this.flip = 0.0001; this.flipSpeed = s.fl; }
    this.lastFlip = s.fl;
    if (s.su !== this.suit) { this.suit = s.su; this.buildModel(); }
  }

  update(dt) {
    if (!this.hasState) return;
    this.target.addScaledVector(this.vel, dt);
    this.pos.x = damp(this.pos.x, this.target.x, 14, dt);
    this.pos.y = damp(this.pos.y, this.target.y, 14, dt);
    this.pos.z = damp(this.pos.z, this.target.z, 14, dt);
    if (this.attackT > 0) { this.attackT += dt; if (this.attackT > this.attackDur) this.attackT = 0; }
    this.dodgeT = Math.max(0, this.dodgeT - dt);
    const prevYaw = this.yaw;
    this.updateModel(dt);
    this.yaw = prevYaw;
    const d = this.game.camera.position.distanceTo(this.pos);
    const k = Math.max(1, d / 14);
    this.tag.scale.set(2.2 * k, 0.55 * k, 1);
    this.tag.position.copy(this.pos).setY(this.pos.y + 2.3 + k * 0.3);
  }

  remove() {
    this.model.dispose();
    this.webLine.removeFromParent();
    this.tag.removeFromParent();
    this.tag.material.map.dispose();
    this.tag.material.dispose();
  }
}
RemotePlayer.prototype.updateModel = Player.prototype.updateModel;

// Guest-side stand-in for an enemy simulated on the host.
class EnemyProxy {
  constructor(game, d) {
    this.game = game;
    this.id = d[0];
    this.type = ENEMY_TYPES[d[1]] || 'thug';
    this.scale = d[10] || 1;
    this.model = new Humanoid('thug', this.scale);
    game.scene.add(this.model.root);
    this.pos = new THREE.Vector3(d[2], d[3], d[4]);
    this.target = this.pos.clone();
    this.yaw = d[5];
    this.radius = 0.6 * this.scale;
    this.isBoss = false;
    this.flashT = 0;
    this.removed = false;
    this.speed = 0;
    this._c = new THREE.Vector3();
  }

  get center() { return this._c.copy(this.pos).setY(this.pos.y + this.scale); }
  get active() { return !this.dead && !this.removed; }
  get onGround() { return true; }

  takeHit(dmg, dir, knock = false) {
    if (this.dead) return;
    this.game.net.send({ t: 'hit', id: this.id, d: dmg, x: r2(dir.x), z: r2(dir.z), k: !!knock });
    this.flashT = 0.12;
    this.game.npcs.spark(this.center, 0xffffff);
  }

  web() { if (!this.dead) this.game.net.send({ t: 'web', id: this.id }); }

  apply(d) {
    const prev = this.target.clone();
    this.target.set(d[2], d[3], d[4]);
    this.speed = prev.distanceTo(this.target) * 10;
    this.yaw = d[5];
    this.anim = d[6];
    this.animT = d[7];
    this.dead = !!d[8];
    this.webbed = !!d[9];
    this.alerted = this.anim !== 'idle';
  }

  update(dt) {
    this.flashT = Math.max(0, this.flashT - dt);
    this.pos.x = damp(this.pos.x, this.target.x, 12, dt);
    this.pos.y = damp(this.pos.y, this.target.y, 12, dt);
    this.pos.z = damp(this.pos.z, this.target.z, 12, dt);
    const m = this.model;
    m.root.position.copy(this.pos);
    m.root.rotation.y = angleLerp(m.root.rotation.y, this.yaw, 1 - Math.exp(-12 * dt));
    if (this.dead) {
      m.animate(dt, 'ko');
      m.pivot.rotation.x = damp(m.pivot.rotation.x, -Math.PI / 2, 8, dt);
      m.pivot.position.y = damp(m.pivot.position.y, 0.25 * this.scale, 8, dt);
    } else {
      m.animate(dt, this.webbed ? 'webbed' : this.anim || 'idle', { speed: this.speed, t: this.animT });
    }
    if (this.webbed && !this.cocoon && !this.dead) {
      this.cocoon = new THREE.Mesh(this.game.npcs.cocoonGeo, this.game.npcs.cocoonMat);
      this.cocoon.scale.set(this.scale * 0.55, this.scale, this.scale * 0.55);
      this.cocoon.position.y = 0.9 * this.scale;
      m.root.add(this.cocoon);
    } else if ((!this.webbed || this.dead) && this.cocoon) { this.cocoon.removeFromParent(); this.cocoon = null; }
    m.setColorTint(this.flashT > 0 ? 0x661111 : 0x000000);
  }

  remove() { this.removed = true; this.model.dispose(); }
}

export class Net {
  constructor(game) {
    this.game = game;
    this.peer = null;
    this.conn = null;
    this.role = null;
    this.code = '';
    this.connected = false;
    this.remote = null;
    this.sendT = 0;
    this.worldT = 0;
    this.proxies = new Map();
    this.crimeProxies = new Map();
  }

  get isHost() { return this.role === 'host'; }
  get isGuest() { return this.role === 'guest'; }

  host(onStatus) {
    this.role = 'host';
    this.onStatus = onStatus;
    this.code = roomCode();
    const ready = () => { if (!this.open) { this.open = true; onStatus(`Room code: ${this.code}`); } };
    this.relay = new RelayHost(this.code, (c) => this.attach(c), ready);
    this.peer = new window.Peer(PREFIX + this.code, PEER_OPTIONS);
    this.peer.on('open', ready);
    // Phones suspend background tabs, which drops the room from the PeerJS server; re-register on return.
    if (!this.onVisible) {
      this.onVisible = () => {
        if (document.visibilityState === 'visible' && this.peer?.disconnected && !this.peer.destroyed) this.peer.reconnect();
      };
      document.addEventListener('visibilitychange', this.onVisible);
    }
    this.peer.on('connection', (c) => this.attach(c));
    this.peer.on('disconnected', () => { if (!this.peer.destroyed) this.peer.reconnect(); });
    this.peer.on('error', (e) => {
      if (e.type === 'unavailable-id') { this.peer.destroy(); this.relay.destroy(); this.open = false; this.host(onStatus); }
      else setTimeout(() => { if (!this.open) onStatus(`Network error: ${e.type}`); }, 8000);
    });
  }

  // The guest tries a direct WebRTC link first and falls back to the relay if it hasn't opened within a few
  // seconds or fails outright. Whichever opens first carries the guest's hello, and the host follows it.
  join(code, onStatus, onReady) {
    this.role = 'guest';
    this.onStatus = onStatus;
    this.onReady = onReady;
    this.code = code.trim().toUpperCase();
    onStatus('Connecting…');
    const startRelay = () => {
      if (this.relayGuest || this.connected || this.role !== 'guest') return;
      onStatus('Connecting through the relay…');
      this.relayGuest = new RelayGuest(this.code, (c) => this.attach(c), (why) => {
        if (this.connected) return;
        onStatus(why === 'no-broker'
          ? 'Could not reach the game servers. Check your internet and try again.'
          : 'Room not found. Check the code, and keep the host\'s game open on screen.');
      });
    };
    this.relayTimer = setTimeout(startRelay, 5000);
    this.peer = new window.Peer(PEER_OPTIONS);
    this.peer.on('open', () => {
      onStatus('Looking for the room…');
      const c = this.peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json' });
      this.attach(c);
      c.on('iceStateChanged', (state) => { if (state === 'failed' || state === 'disconnected') startRelay(); });
    });
    this.peer.on('error', startRelay);
  }

  attach(c) {
    c.on('open', () => {
      if (this.isGuest) {
        if (this.conn && this.conn !== c) c.close();
        else this.adopt(c);
      }
    });
    c.on('data', (m) => {
      if (c !== this.conn) {
        if (!(this.isHost && m.t === 'hello')) return;
        this.adopt(c);
      }
      this.onMessage(m);
    });
    const lost = () => { if (c === this.conn) this.onClose(); };
    c.on('close', lost);
    c.on('error', lost);
  }

  adopt(c) {
    const old = this.conn;
    this.conn = c;
    if (old && old !== c) old.close();
    const g = this.game;
    const fresh = !this.connected;
    this.connected = true;
    clearTimeout(this.relayTimer);
    if (fresh) this.remote = new RemotePlayer(g, this.isHost ? 'PLAYER 2' : 'PLAYER 1');
    this.send({ t: 'hello', p: [r2(g.player.pos.x), r2(g.player.pos.y), r2(g.player.pos.z)] });
    if (this.isHost) {
      if (fresh) { g.ui.notify('PLAYER 2 JOINED', 'Swing together and stop crimes!'); g.audio.success(); }
      return;
    }
    if (c instanceof RelayConn) this.peer?.destroy();
    else { this.relayGuest?.destroy(); this.relayGuest = null; }
    this.onReady?.();
  }

  destroy() {
    clearTimeout(this.relayTimer);
    this.role = null;
    this.peer?.destroy();
    this.relay?.destroy();
    this.relayGuest?.destroy();
    if (this.onVisible) document.removeEventListener('visibilitychange', this.onVisible);
  }

  send(m) { if (this.conn && this.conn.open) this.conn.send(m); }

  onMessage(m) {
    const g = this.game;
    switch (m.t) {
      case 'hello':
        if (this.isGuest) {
          const spot = vec(m.p).add(new THREE.Vector3(2.5, 0.5, 0));
          g.player.respawn(spot);
          g.cam.target.copy(spot);
        }
        break;
      case 'p': this.remote?.apply(m.s); break;
      case 'w': if (this.isGuest) this.applyWorld(m); break;
      case 'hit': {
        const e = g.npcs.enemies.find((x) => x.id === m.id);
        e?.takeHit(m.d, new THREE.Vector3(m.x, 0, m.z), m.k, 'remote');
        break;
      }
      case 'web': g.npcs.enemies.find((x) => x.id === m.id)?.web(4); break;
      case 'dmg': g.player.takeDamage(m.n, m.f ? vec(m.f) : null); break;
      case 'sense': g.player.senseT = Math.max(g.player.senseT, m.d); g.audio.sense(); break;
      case 'xp': g.player.addXP(m.n); break;
      case 'note': g.ui.notify(m.a, m.b); if (m.s) g.audio[m.s]?.(); break;
      case 'fx': g.npcs.spawnProjectile({ kind: 'web', pos: vec(m.p), vel: vec(m.v), owner: 'fx', damage: 0 }); break;
      case 'tr':
        g.npcs.tracer(vec(m.a), vec(m.b));
        if (g.player.pos.distanceTo(vec(m.a)) < 80) g.audio.gun();
        break;
    }
  }

  onClose() {
    if (!this.connected) return;
    const g = this.game;
    this.connected = false;
    this.conn = null;
    this.remote?.remove();
    this.remote = null;
    g.ui.notify('PARTNER DISCONNECTED', this.isHost ? `Room ${this.code} is still open for rejoining` : 'Continuing solo');
    if (this.isGuest) {
      this.clearProxies();
      g.npcs.client = false;
      g.crime.client = false;
      g.weather.setMode(g.settings.weather);
      g.ui.setObjective('Free Roam', 'Partner left — patrol the city and stop crimes');
      this.destroy();
    }
  }

  // Called once the guest is in the game: drop local simulation and mirror the host.
  becomeClient() {
    const g = this.game;
    for (const e of g.npcs.enemies) e.remove();
    g.npcs.enemies = [];
    g.crime.clearAll();
    g.npcs.client = true;
    g.crime.client = true;
    g.weather.mode = 'sync';
  }

  playerState() {
    const p = this.game.player;
    const swinging = p.state === 'swing' || p.state === 'zip';
    return {
      p: [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z)],
      v: [r2(p.vel.x), r2(p.vel.y), r2(p.vel.z)],
      y: r2(p.yaw), st: p.state, su: p.suit,
      at: r2(p.attackT), cb: p.combo, dg: r2(p.dodgeT), la: p.leftArm,
      an: swinging ? [r2(p.anchor.x), r2(p.anchor.y), r2(p.anchor.z)] : null,
      wn: p.state === 'wall' && p.wall ? [p.wall.normal.x, p.wall.normal.z] : null,
      fl: p.flip > 0 ? p.flipSpeed : 0, lv: p.level, hp: r2(p.hp / p.maxHp),
    };
  }

  worldState() {
    const g = this.game;
    return {
      t: 'w',
      tm: r2(g.sky.time), dl: g.sky.dayLength,
      wk: g.weather.key, wt: r2(g.weather.wet), sn: r2(g.weather.snowCover),
      dc: g.crime.districtCrime, cs: g.crime.stopped,
      cr: g.crime.active.map((c) => [c.id, c.typeKey, r2(c.pos.x), r2(c.pos.z), Math.round(c.timeLeft), c.state]),
      en: g.npcs.enemies.filter((e) => !e.removed && !e.isBoss).map((e) => [
        e.id, Math.max(0, ENEMY_TYPES.indexOf(e.type)), r2(e.pos.x), r2(e.pos.y), r2(e.pos.z), r2(e.yaw),
        e.anim || 'idle', r2(e.animT || 0), e.dead ? 1 : 0, e.webT > 0 ? 1 : 0, e.scale,
      ]),
    };
  }

  applyWorld(m) {
    const g = this.game;
    g.sky.time = m.tm;
    g.sky.dayLength = m.dl;
    g.weather.mode = 'sync';
    g.weather.key = m.wk;
    g.weather.wet = m.wt;
    g.weather.snowCover = m.sn;
    g.crime.districtCrime = m.dc;
    g.crime.stopped = m.cs;

    const seen = new Set();
    for (const d of m.en) {
      let e = this.proxies.get(d[0]);
      if (!e) { e = new EnemyProxy(g, d); this.proxies.set(d[0], e); g.npcs.enemies.push(e); }
      e.apply(d);
      seen.add(d[0]);
    }
    for (const [id, e] of this.proxies) if (!seen.has(id)) { e.remove(); this.proxies.delete(id); }
    g.npcs.enemies = g.npcs.enemies.filter((e) => !e.removed);

    const seenC = new Set();
    for (const [id, key, x, z, tl, st] of m.cr) {
      let c = this.crimeProxies.get(id);
      if (!c) {
        const beacon = new THREE.Mesh(g.crime.beaconGeo, new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
        g.scene.add(beacon);
        c = { id, typeKey: key, type: CRIME_TYPES[key], pos: new THREE.Vector3(), beacon, proxy: true };
        this.crimeProxies.set(id, c);
        g.crime.crimes.push(c);
      }
      c.pos.set(x, 0, z);
      c.beacon.position.copy(c.pos);
      c.timeLeft = tl;
      c.state = st;
      seenC.add(id);
    }
    for (const [id, c] of this.crimeProxies) {
      if (seenC.has(id)) continue;
      c.beacon.removeFromParent(); c.beacon.material.dispose();
      g.crime.crimes = g.crime.crimes.filter((x) => x !== c);
      this.crimeProxies.delete(id);
    }
  }

  clearProxies() {
    const g = this.game;
    for (const e of this.proxies.values()) e.remove();
    this.proxies.clear();
    g.npcs.enemies = g.npcs.enemies.filter((e) => !e.removed);
    for (const c of this.crimeProxies.values()) { c.beacon.removeFromParent(); c.beacon.material.dispose(); }
    g.crime.crimes = g.crime.crimes.filter((c) => !c.proxy);
    this.crimeProxies.clear();
  }

  update(dt) {
    if (!this.connected) return;
    this.remote?.update(dt);
    this.sendT -= dt;
    if (this.sendT <= 0) { this.sendT = 0.05; this.send({ t: 'p', s: this.playerState() }); }
    if (this.isHost) {
      this.worldT -= dt;
      if (this.worldT <= 0) { this.worldT = 0.1; this.send(this.worldState()); }
    }
  }
}
