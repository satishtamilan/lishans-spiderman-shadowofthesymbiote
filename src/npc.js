import * as THREE from 'three';
import { Humanoid } from './character.js';
import { clamp, damp, rand, angleLerp, makeCanvasTexture } from './utils.js';
import { BLOCK } from './world.js';

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

let _dot = null;
function dotTexture() {
  _dot ||= makeCanvasTexture(32, 32, (g) => {
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  });
  return _dot;
}

export const ALLIES = {
  miles: { name: 'Miles Morales', style: 'miles', power: 'Venom Blast' },
  gwen: { name: 'Ghost-Spider', style: 'gwen', power: 'Acrobatics' },
  '2099': { name: 'Spider-Man 2099', style: '2099', power: 'Talons' },
};

// ---------------- Enemies ----------------
let nextEnemyId = 1;

class Enemy {
  constructor(game, type, pos, tag, opts = {}) {
    this.game = game;
    this.id = nextEnemyId++;
    this.type = type;
    this.tag = tag;
    this.scale = opts.scale || (type === 'brute' ? 1.3 : 1);
    this.model = opts.model || new Humanoid(opts.style || 'thug', this.scale);
    game.scene.add(this.model.root);
    this.pos = pos.clone();
    this.pos.y = game.world.groundHeight(pos.x, pos.z, pos.y + 1);
    this.vel = new THREE.Vector3();
    this.yaw = rand(0, Math.PI * 2);
    const diff = opts.difficulty || 1;
    this.maxHp = (opts.hp || { thug: 40, gunner: 30, brute: 110 }[type] || 40) * diff;
    this.hp = this.maxHp;
    this.state = opts.passive ? 'idle' : 'idle';
    this.t = 0; this.cool = rand(0.5, 2); this.stunT = 0; this.webT = 0; this.koT = 0;
    this.aggro = opts.aggro || 34;
    this.dead = false; this.removed = false;
    this.radius = 0.6 * this.scale;
    this.flashT = 0;
    this.cocoon = null;
    this.onGround = true;
    this.isBoss = false;
  }

  get center() { return _v2.copy(this.pos).setY(this.pos.y + 1.0 * this.scale); }
  get active() { return !this.dead && !this.removed; }

  // Nearest human player (local or co-op partner).
  get target() {
    const g = this.game, r = g.net?.remote;
    if (!r || !r.hasState) return g.player;
    return this.pos.distanceToSquared(r.pos) < this.pos.distanceToSquared(g.player.pos) ? r : g.player;
  }

  takeHit(dmg, dir, knock = false, source = 'player') {
    if (this.dead) return;
    const mult = this.webT > 0 ? 1.4 : 1;
    this.hp -= dmg * mult;
    this.flashT = 0.12;
    this.game.npcs.spark(this.center, 0xffffff);
    if (knock) {
      this.vel.copy(dir).setY(0).normalize().multiplyScalar(11 / this.scale);
      this.vel.y = 6 / this.scale;
      this.onGround = false;
      this.stunT = 0.9;
    } else {
      this.stunT = Math.max(this.stunT, this.isBoss ? 0.05 : 0.3);
      this.vel.addScaledVector(_v.copy(dir).setY(0).normalize(), 2);
    }
    if (this.state === 'windup' && !this.isBoss) this.state = 'idle';
    if (this.hp <= 0) this.die(source);
  }

  web(dur = 4) {
    if (this.dead) return;
    this.webT = this.isBoss ? Math.min(dur, 1.5) : dur;
    if (!this.cocoon && !this.isBoss) {
      this.cocoon = new THREE.Mesh(this.game.npcs.cocoonGeo, this.game.npcs.cocoonMat);
      this.cocoon.scale.set(this.scale * 0.55, this.scale * 1.0, this.scale * 0.55);
      this.cocoon.position.y = 0.9 * this.scale;
      this.model.root.add(this.cocoon);
    }
  }

  die(source) {
    this.dead = true;
    this.state = 'ko';
    this.hp = 0;
    if (this.cocoon) { this.cocoon.removeFromParent(); this.cocoon = null; }
    this.game.emit('enemyKO', this);
    const xp = this.isBoss ? 300 : this.type === 'brute' ? 25 : 12;
    if (source === 'player') this.game.player.addXP(xp);
    else if (source === 'remote') this.game.net?.send({ t: 'xp', n: xp });
  }

  physics(dt) {
    const w = this.game.world;
    this.vel.y -= 28 * dt;
    this.pos.addScaledVector(this.vel, dt);
    const gh = w.groundHeight(this.pos.x, this.pos.z, this.pos.y + 0.6);
    if (this.pos.y <= gh) { this.pos.y = gh; this.vel.y = 0; this.onGround = true; } else this.onGround = false;
    if (this.onGround) { this.vel.x = damp(this.vel.x, 0, 8, dt); this.vel.z = damp(this.vel.z, 0, 8, dt); }
    const r = this.radius;
    for (const c of w.colliders) {
      if (c.kind === 'curb' || c.max.y <= this.pos.y + 0.6 || c.min.y > this.pos.y + 1.6) continue;
      if (this.pos.x < c.min.x - r || this.pos.x > c.max.x + r || this.pos.z < c.min.z - r || this.pos.z > c.max.z + r) continue;
      const pens = [[this.pos.x + r - c.min.x, -1, 'x'], [c.max.x - this.pos.x + r, 1, 'x'], [this.pos.z + r - c.min.z, -1, 'z'], [c.max.z - this.pos.z + r, 1, 'z']];
      pens.sort((a, b) => a[0] - b[0]);
      this.pos[pens[0][2]] += pens[0][0] * pens[0][1];
    }
  }

  moveToward(target, speed, dt, stopDist = 1.8) {
    const d = _v.subVectors(target, this.pos).setY(0);
    const dist = d.length();
    this.yaw = angleLerp(this.yaw, Math.atan2(d.x, d.z), 1 - Math.exp(-8 * dt));
    if (dist > stopDist) {
      d.normalize().multiplyScalar(speed);
      this.vel.x = damp(this.vel.x, d.x, 10, dt);
      this.vel.z = damp(this.vel.z, d.z, 10, dt);
      return true;
    }
    return false;
  }

  facePlayer(dt) {
    const d = _v.subVectors(this.isBoss ? this.game.player.pos : this.target.pos, this.pos);
    this.yaw = angleLerp(this.yaw, Math.atan2(d.x, d.z), 1 - Math.exp(-8 * dt));
  }

  update(dt) {
    this.t += dt;
    this.flashT = Math.max(0, this.flashT - dt);
    if (this.dead) {
      this.koT += dt;
      this.physics(dt);
      this.model.animate(dt, 'ko');
      this.model.pivot.rotation.x = damp(this.model.pivot.rotation.x, -Math.PI / 2, 8, dt);
      this.model.pivot.position.y = damp(this.model.pivot.position.y, 0.25 * this.scale, 8, dt);
      if (this.koT > 7) this.model.root.position.y -= dt * 0.6;
      if (this.koT > 9) this.remove();
      else this.syncModel();
      this.anim = 'ko';
      return;
    }
    this.stunT = Math.max(0, this.stunT - dt);
    this.webT = Math.max(0, this.webT - dt);
    if (this.cocoon && this.webT <= 0) { this.cocoon.removeFromParent(); this.cocoon = null; }
    this.cool -= dt;
    this.physics(dt);
    if (this.webT > 0 || this.stunT > 0) {
      this.model.animate(dt, 'stun');
      this.anim = 'stun';
      this.syncModel();
      return;
    }
    this.think(dt);
    this.syncModel();
  }

  think(dt) {
    const p = this.target;
    const dist = this.pos.distanceTo(p.pos);
    const npcs = this.game.npcs;
    let anim = 'idle', o = {};
    const above = p.pos.y - this.pos.y > 4;

    if (this.state === 'windup') {
      this.facePlayer(dt);
      this.t2 += dt;
      anim = this.type === 'gunner' ? 'aim' : 'attack'; o.t = Math.min(0.55, this.t2 / (this.windup * 1.8));
      if (this.t2 >= this.windup) {
        this.state = 'idle';
        this.cool = rand(1.6, 3);
        npcs.releaseToken(this);
        if (this.type === 'gunner') this.fire();
        else {
          _v.subVectors(p.pos, this.pos);
          if (_v.length() < 2.8 * this.scale && Math.abs(_v.y) < 2) p.takeDamage(this.type === 'brute' ? 16 : 8, this.pos);
          this.swingT = 0.3;
        }
      }
    } else if (dist < this.aggro || this.alerted) {
      this.alerted = true;
      if (this.type === 'gunner') {
        const want = dist > 20 ? 1 : dist < 9 ? -1 : 0;
        if (want === 1) { this.moveToward(p.pos, 4.5, dt); anim = 'run'; }
        else if (want === -1) { _v.subVectors(this.pos, p.pos).setY(0).normalize().multiplyScalar(4); this.vel.x = _v.x; this.vel.z = _v.z; this.facePlayer(dt); anim = 'run'; }
        else { this.facePlayer(dt); anim = 'aim'; }
        if (this.cool <= 0 && dist < 45 && npcs.takeToken(this)) this.beginWindup(0.8);
      } else if (above) {
        this.facePlayer(dt);
        anim = 'idle';
      } else {
        const moving = this.moveToward(p.pos, this.type === 'brute' ? 3.8 : 5.5, dt, 1.9 * this.scale);
        anim = moving ? 'run' : 'idle';
        if (!moving && this.cool <= 0 && npcs.takeToken(this)) this.beginWindup(this.type === 'brute' ? 0.75 : 0.5);
      }
    }
    if (this.swingT > 0) { this.swingT -= dt; anim = 'attack'; o.t = 0.6 + (0.3 - this.swingT) * 1.3; }
    o.speed = Math.hypot(this.vel.x, this.vel.z);
    this.anim = anim;
    this.animT = o.t || 0;
    this.model.animate(dt, anim, o);
  }

  beginWindup(t) {
    this.state = 'windup'; this.t2 = 0; this.windup = t;
    const p = this.target;
    if (this.pos.distanceTo(p.pos) < (this.type === 'gunner' ? 50 : 8)) { p.senseT = t + 0.15; this.game.audio.sense(); }
  }

  fire() {
    const p = this.target;
    const from = this.model.handWorld(false, new THREE.Vector3());
    const to = p.center.clone();
    const chance = clamp(0.75 - p.speed * 0.025, 0.12, 0.75);
    const hit = Math.random() < chance && p.dodgeT <= 0;
    if (!hit) to.add(new THREE.Vector3(rand(-2, 2), rand(-1, 2), rand(-2, 2)));
    this.game.npcs.tracer(from, to);
    const r = (v) => [Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100, Math.round(v.z * 100) / 100];
    this.game.net?.send({ t: 'tr', a: r(from), b: r(to) });
    this.game.audio.gun();
    if (hit) p.takeDamage(6, this.pos);
  }

  syncModel() {
    const r = this.model.root;
    r.position.copy(this.pos);
    if (this.dead && this.koT > 7) r.position.y -= (this.koT - 7) * 0.6;
    r.rotation.y = this.yaw;
    this.model.setColorTint(this.flashT > 0 ? 0x661111 : this.isBoss && this.webT > 0 ? 0x222244 : 0x000000);
  }

  remove() {
    if (this.removed) return;
    this.removed = true;
    this.game.npcs.releaseToken(this);
    this.model.dispose();
  }
}

// ---------------- Bosses ----------------
class Sandman extends Enemy {
  constructor(game, pos, tag) {
    super(game, 'boss', pos, tag, { style: 'sandman', scale: 2.6, hp: 650, aggro: 200 });
    this.isBoss = true; this.bossName = 'SANDMAN';
    this.radius = 1.3;
    const geo = new THREE.BufferGeometry();
    this.dust = new Float32Array(300 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.dust, 3));
    this.dustPts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xc9a66b, size: 0.14, map: dotTexture(), transparent: true, opacity: 0.85, depthWrite: false }));
    this.dustPts.frustumCulled = false;
    game.scene.add(this.dustPts);
  }
  takeHit(dmg, dir, knock, source) {
    const wet = this.game.weather.v.rain;
    if (wet > 0.3 && !this.wetHint) { this.wetHint = true; this.game.ui.prompt('The rain turns Sandman to mud: he takes extra damage!', 3); }
    super.takeHit(dmg * (1 + wet * 0.8), dir, false, source);
  }
  think(dt) {
    const p = this.game.player;
    const dist = this.pos.distanceTo(p.pos);
    let anim = 'idle', o = {};
    for (let i = 0; i < 300; i++) {
      const a = this.t * 0.8 + i, rr = 1 + (i % 7) * 0.35;
      this.dust.set([this.pos.x + Math.cos(a) * rr, this.pos.y + ((i * 0.37 + this.t * 2) % 6), this.pos.z + Math.sin(a) * rr], i * 3);
    }
    this.dustPts.geometry.attributes.position.needsUpdate = true;
    if (this.state === 'windup') {
      this.t2 += dt; this.facePlayer(dt);
      anim = 'attack'; o.t = Math.min(0.55, this.t2 / (this.windup * 1.8));
      if (this.t2 >= this.windup) {
        this.state = 'idle'; this.cool = rand(1.5, 2.5);
        if (this.attack === 'slam') {
          this.game.npcs.explosion(this.pos.clone().setY(this.pos.y + 0.5), 7, 0xc9a66b);
          this.game.cam.shake(0.5);
          if (dist < 7.5 && p.pos.y - this.pos.y < 3) p.takeDamage(20, this.pos);
        } else {
          const from = this.center.clone().setY(this.pos.y + 3.5);
          for (let k = -1; k <= 1; k++) {
            const d = _v.subVectors(p.center, from).normalize();
            d.applyAxisAngle(UP, k * 0.18);
            this.game.npcs.spawnProjectile({ kind: 'sand', pos: from.clone(), vel: d.multiplyScalar(32), owner: 'enemy', damage: 12 });
          }
        }
        this.swingT = 0.3;
      }
    } else {
      if (dist > 6) { this.moveToward(p.pos, 4.5, dt, 5); anim = 'run'; }
      else this.facePlayer(dt);
      if (this.cool <= 0) {
        this.attack = dist < 8 ? 'slam' : 'blast';
        this.state = 'windup'; this.t2 = 0; this.windup = this.attack === 'slam' ? 0.9 : 0.7;
        p.senseT = this.windup; this.game.audio.sense();
      }
    }
    if (this.swingT > 0) { this.swingT -= dt; anim = 'attack'; o.t = 0.7; }
    o.speed = Math.hypot(this.vel.x, this.vel.z);
    this.model.animate(dt, anim, o);
  }
  remove() { super.remove(); this.dustPts.removeFromParent(); }
}

class Goblin extends Enemy {
  constructor(game, pos, tag) {
    super(game, 'boss', pos, tag, { style: 'goblin', scale: 1.15, hp: 480, aggro: 300 });
    this.isBoss = true; this.bossName = 'NEW GOBLIN';
    this.radius = 1.0;
    const glider = new THREE.Group();
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x3a3f45, metalness: 0.8, roughness: 0.3 });
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.9), wingMat);
    for (const s of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.0, 4), wingMat);
      tip.rotation.z = s * Math.PI / 2; tip.position.x = s * 1.7;
      glider.add(tip);
    }
    const jet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffaa33 }));
    jet.position.set(0, -0.05, -0.5); glider.add(jet);
    glider.add(wing);
    this.model.root.add(glider);
    this.glider = glider;
    this.angle = 0;
    this.pos.copy(pos);
    this.onGround = false;
  }
  physics(dt) {
    if (this.webT > 0 || this.dead) { super.physics(dt); return; }
    this.pos.addScaledVector(this.vel, dt);
  }
  think(dt) {
    const p = this.game.player;
    this.angle += dt * 0.7;
    const r = 16;
    const target = _v.set(p.pos.x + Math.cos(this.angle) * r, Math.max(p.pos.y, 0) + 7 + Math.sin(this.t * 1.3) * 2, p.pos.z + Math.sin(this.angle) * r);
    if (this.dive) {
      target.copy(p.center);
      this.diveT -= dt;
      if (this.pos.distanceTo(p.center) < 2.2) { p.takeDamage(14, this.pos); this.dive = false; }
      if (this.diveT <= 0) this.dive = false;
    }
    const d = target.sub(this.pos);
    const sp = this.dive ? 28 : 16;
    this.vel.lerp(d.clampLength(0, sp), 1 - Math.exp(-3 * dt));
    this.facePlayer(dt);
    if (this.cool <= 0) {
      this.cool = rand(2.2, 3.5);
      if (Math.random() < 0.3) { this.dive = true; this.diveT = 1.6; p.senseT = 0.6; this.game.audio.sense(); }
      else {
        const from = this.center.clone();
        const to = p.center.clone().addScaledVector(p.vel, 0.6);
        const flight = 1.1;
        const v = to.sub(from).divideScalar(flight); v.y += 0.5 * 20 * flight;
        this.game.npcs.spawnProjectile({ kind: 'bomb', pos: from, vel: v, owner: 'enemy', damage: 16, gravity: 20 });
      }
    }
    this.model.animate(dt, 'fly');
    this.glider.position.y = 0;
    this.model.root.rotation.z = clamp(-this.vel.x * 0.02, -0.4, 0.4);
  }
  web(dur) { super.web(dur); this.dive = false; this.vel.set(0, -5, 0); }
}

class Venom extends Enemy {
  constructor(game, pos, tag) {
    super(game, 'boss', pos, tag, { style: 'venom', scale: 1.7, hp: 950, aggro: 300 });
    this.isBoss = true; this.bossName = 'VENOM';
    this.radius = 0.9;
    this.leapT = 0;
    game.on('thunder', () => {
      if (this.dead || this.removed) return;
      this.stunT = 2.2;
      game.ui.prompt('The thunder rattles the symbiote! Attack now!', 2.5);
    });
  }
  think(dt) {
    const p = this.game.player;
    const dist = this.pos.distanceTo(p.pos);
    let anim = 'idle', o = {};
    if (this.leapT > 0) {
      this.leapT -= dt;
      anim = 'air';
      if (this.onGround && this.leapT < 0.9) { this.leapT = 0; this.game.npcs.explosion(this.pos.clone(), 4, 0x222222); if (dist < 4.5) p.takeDamage(16, this.pos); }
    } else if (this.state === 'windup') {
      this.t2 += dt; this.facePlayer(dt);
      anim = 'attack'; o.t = Math.min(0.55, this.t2 / (this.windup * 1.8));
      if (this.t2 >= this.windup) {
        this.state = 'idle'; this.cool = rand(0.9, 1.6); this.swingT = 0.3;
        if (this.attack === 'claw') { if (dist < 3.6) p.takeDamage(14, this.pos); }
        else {
          const from = this.center.clone();
          const d = _v.subVectors(p.center, from).normalize();
          this.game.npcs.spawnProjectile({ kind: 'tendril', pos: from, vel: d.multiplyScalar(45), owner: 'enemy', damage: 10, pull: this });
        }
      }
    } else {
      const far = dist > 12 || p.pos.y - this.pos.y > 5;
      if (far && this.cool <= 0 && this.onGround) {
        const r = Math.random();
        if (r < 0.55) {
          const flight = 1.1;
          const v = _v.subVectors(p.pos, this.pos).divideScalar(flight); v.y = Math.min(45, (p.pos.y - this.pos.y) / flight + 0.5 * 28 * flight);
          this.vel.copy(v); this.onGround = false; this.leapT = 1.5; this.cool = 2;
          this.pos.y += 0.2;
        } else { this.attack = 'tendril'; this.state = 'windup'; this.t2 = 0; this.windup = 0.6; p.senseT = 0.6; this.game.audio.sense(); }
      } else if (dist > 2.6) { this.moveToward(p.pos, 9, dt, 2.4); anim = 'run'; }
      else if (this.cool <= 0) { this.attack = 'claw'; this.state = 'windup'; this.t2 = 0; this.windup = 0.45; p.senseT = 0.5; this.game.audio.sense(); }
      else this.facePlayer(dt);
    }
    if (this.swingT > 0) { this.swingT -= dt; anim = 'attack'; o.t = 0.7; }
    o.speed = Math.hypot(this.vel.x, this.vel.z);
    this.model.animate(dt, anim, o);
  }
}

// ---------------- Allies ----------------
class Ally {
  constructor(game, key, pos) {
    this.game = game;
    this.key = key;
    this.def = ALLIES[key];
    this.model = new Humanoid(this.def.style);
    game.scene.add(this.model.root);
    this.pos = pos.clone();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.hitCool = 0;
    this.life = Infinity;
    this.anchor = new THREE.Vector3();
    this.anchorT = 0;
    this.webLine = game.player.webLine.clone();
    this.webLine.material = game.player.webLine.material;
    this.webLine.visible = false;
    game.scene.add(this.webLine);
    this.punchT = 0; this.combo = 0;
  }

  update(dt) {
    const g = this.game, p = g.player;
    this.life -= dt;
    this.hitCool -= dt;
    const enemy = g.npcs.nearestEnemy(p.pos, 45, null, true);
    let target, mode;
    if (enemy) {
      target = enemy.pos.clone();
      if (enemy.type === 'boss' && enemy instanceof Goblin) target = enemy.pos.clone();
      mode = 'fight';
    } else {
      const side = new THREE.Vector3(-Math.cos(p.yaw), 0, Math.sin(p.yaw)).multiplyScalar(this.key === 'gwen' ? -3.5 : 3.5);
      target = p.pos.clone().add(side).add(new THREE.Vector3(-Math.sin(p.yaw) * 2, 0, -Math.cos(p.yaw) * 2));
      mode = 'follow';
    }
    const d = _v.subVectors(target, this.pos);
    const dist = d.length();
    let anim = 'idle';
    let traveling = false;
    if (dist > 7) {
      traveling = true;
      const sp = Math.min(48, 10 + dist * 1.5);
      const want = d.clone().normalize().multiplyScalar(sp);
      if (dist > 15) want.y += 4;
      this.vel.lerp(want, 1 - Math.exp(-4 * dt));
      this.pos.addScaledVector(this.vel, dt);
      anim = 'swing';
      this.anchorT -= dt;
      if (this.anchorT <= 0) {
        this.anchor.copy(this.pos).addScaledVector(this.vel.clone().setY(0).normalize(), 14).add(new THREE.Vector3(0, 22, 0));
        this.anchorT = 0.8; g.audio.thwip();
      }
    } else {
      const gh = g.world.groundHeight(this.pos.x, this.pos.z, this.pos.y + 0.6);
      const ty = mode === 'fight' && enemy && !enemy.onGround ? target.y : Math.max(gh, target.y);
      this.pos.y = damp(this.pos.y, ty, 8, dt);
      const flat = d.clone().setY(0);
      if (flat.length() > 1.8) {
        flat.normalize().multiplyScalar(mode === 'fight' ? 9 : Math.min(9, p.speed + 2));
        this.vel.set(flat.x, 0, flat.z);
        this.pos.addScaledVector(this.vel, dt);
        anim = 'run';
      } else this.vel.multiplyScalar(0.8);
      if (mode === 'fight' && flat.length() < 2.6 && this.hitCool <= 0) {
        this.hitCool = 0.55; this.punchT = 0.001; this.combo = (this.combo + 1) % 3;
        const dir = flat.lengthSq() > 0 ? flat.clone().normalize() : new THREE.Vector3(0, 0, 1);
        const dmg = this.key === 'miles' ? 9 : this.key === '2099' ? 8 : 7;
        enemy.takeHit(dmg, dir, this.combo === 2, 'ally');
        if (this.key === 'miles' && this.combo === 2) g.npcs.spark(enemy.center, 0x66ccff, 2);
        g.audio.punch();
      }
    }
    if (this.punchT > 0) { this.punchT += dt; anim = 'punch'; if (this.punchT > 0.3) this.punchT = 0; }
    const face = traveling ? this.vel : d;
    if (face.x * face.x + face.z * face.z > 0.01) this.yaw = angleLerp(this.yaw, Math.atan2(face.x, face.z), 1 - Math.exp(-10 * dt));

    const m = this.model;
    m.root.position.copy(this.pos);
    if (traveling) {
      const rope = _v2.subVectors(this.anchor, this.pos).normalize();
      m.root.quaternion.setFromUnitVectors(UP, rope).multiply(new THREE.Quaternion().setFromAxisAngle(UP, this.yaw));
    } else m.root.quaternion.setFromAxisAngle(UP, this.yaw);
    m.animate(dt, anim, { speed: this.vel.length(), t: this.punchT / 0.3, combo: this.combo, leftArm: false });
    m.root.updateMatrixWorld(true);
    if (traveling) {
      const hand = m.handWorld(false, new THREE.Vector3());
      this.webLine.visible = true;
      this.webLine.position.copy(hand);
      this.webLine.lookAt(this.anchor);
      this.webLine.scale.set(1, 1, hand.distanceTo(this.anchor));
    } else this.webLine.visible = false;
  }

  remove() { this.model.dispose(); this.webLine.removeFromParent(); }
}

// ---------------- Civilians ----------------
class Civilian {
  constructor(game, center) {
    this.game = game;
    this.model = new Humanoid(Math.random() < 0.08 ? 'police' : 'civilian', rand(0.92, 1.05));
    game.scene.add(this.model.root);
    this.place(center);
    this.speed = rand(1.1, 1.7);
    this.cowerT = 0;
    this.waveT = 0;
  }
  place(center) {
    this.center = center;
    this.half = BLOCK / 2 - 1.6;
    this.s = rand(0, 8 * this.half);
    this.dir = Math.random() < 0.5 ? 1 : -1;
  }
  perimeterPoint(s) {
    const h = this.half, L = 2 * h;
    s = ((s % (4 * L)) + 4 * L) % (4 * L);
    const c = this.center;
    if (s < L) return [c.x - h + s, c.z - h];
    if (s < 2 * L) return [c.x + h, c.z - h + (s - L)];
    if (s < 3 * L) return [c.x + h - (s - 2 * L), c.z + h];
    return [c.x - h, c.z + h - (s - 3 * L)];
  }
  update(dt, danger) {
    const m = this.model;
    const [x0, z0] = this.perimeterPoint(this.s);
    let anim = 'run', speed = this.speed;
    if (danger) { this.cowerT = 3; }
    if (this.cowerT > 0) { this.cowerT -= dt; anim = 'cower'; speed = 0; }
    else this.s += this.dir * this.speed * dt;
    const [x1, z1] = this.perimeterPoint(this.s + this.dir * 0.5);
    m.root.position.set(x0, 0.25, z0);
    if (anim !== 'cower') m.root.rotation.y = Math.atan2(x1 - x0, z1 - z0);
    m.animate(dt, anim, { speed: speed * 0.8 });
  }
  remove() { this.model.dispose(); }
}

// ---------------- Manager ----------------
export class NPCManager {
  constructor(game) {
    this.game = game;
    this.enemies = [];
    this.allies = [];
    this.civilians = [];
    this.projectiles = [];
    this.effects = [];
    this.tokens = new Set();
    this.cocoonGeo = new THREE.SphereGeometry(1, 10, 8);
    this.cocoonMat = new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 1, transparent: true, opacity: 0.85, wireframe: false });
    this.projGeo = new THREE.SphereGeometry(1, 8, 6);
    this.projMats = {
      web: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      sand: new THREE.MeshStandardMaterial({ color: 0xc9a66b, roughness: 1 }),
      bomb: new THREE.MeshStandardMaterial({ color: 0xff7a00, emissive: 0x552200 }),
      tendril: new THREE.MeshBasicMaterial({ color: 0x050505 }),
    };
    this.sparkGeo = new THREE.SphereGeometry(1, 8, 6);
  }

  spawnEnemy(type, pos, tag, opts) {
    const e = new Enemy(this.game, type, pos, tag, opts);
    this.enemies.push(e);
    return e;
  }

  spawnBoss(kind, pos, tag) {
    const B = { sandman: Sandman, goblin: Goblin, venom: Venom }[kind];
    const b = new B(this.game, pos, tag);
    this.enemies.push(b);
    return b;
  }

  activeByTag(tag) { return this.enemies.filter((e) => e.tag === tag && !e.dead && !e.removed); }

  clearTag(tag) {
    for (const e of this.enemies) if (e.tag === tag) e.remove();
    this.enemies = this.enemies.filter((e) => !e.removed);
  }

  addAlly(key, duration = Infinity) {
    let a = this.allies.find((x) => x.key === key);
    if (!a) {
      const p = this.game.player.pos;
      a = new Ally(this.game, key, p.clone().add(new THREE.Vector3(rand(-30, 30), 40, rand(-30, 30))));
      this.allies.push(a);
    }
    a.life = duration;
    return a;
  }

  dismissAllies() { for (const a of this.allies) a.remove(); this.allies = []; }

  takeToken(e) {
    if (e.isBoss) return true;
    if (this.tokens.size >= 2 && !this.tokens.has(e)) return false;
    this.tokens.add(e); return true;
  }
  releaseToken(e) { this.tokens.delete(e); }

  nearestEnemy(pos, range, camYaw = null, includeAir = false) {
    let best = null, bs = Infinity;
    for (const e of this.enemies) {
      if (!e.active) continue;
      const d = e.pos.distanceTo(pos);
      if (d > range) continue;
      if (!includeAir && Math.abs(e.pos.y - pos.y) > 4 && !(e instanceof Goblin)) continue;
      let score = d;
      if (camYaw !== null) {
        const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z;
        const dot = (Math.sin(camYaw) * dx + Math.cos(camYaw) * dz) / (Math.hypot(dx, dz) || 1);
        score -= dot * 3;
      }
      if (score < bs) { bs = score; best = e; }
    }
    return best;
  }

  meleeHit(pos, yaw, range, dmg, knock) {
    let n = 0;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const e of this.enemies) {
      if (!e.active) continue;
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, dy = e.center.y - (pos.y + 1);
      const d = Math.hypot(dx, dz);
      if (d > range + e.radius || Math.abs(dy) > 2 + e.scale) continue;
      if (d > 1.2 && (fx * dx + fz * dz) / d < 0.25) continue;
      e.takeHit(dmg, new THREE.Vector3(dx, 0, dz), knock, 'player');
      n++;
    }
    const car = this.game.traffic.hitGetaway(pos, range + 2, dmg * 0.6);
    if (car) n++;
    return n;
  }

  aimTarget(from, dir, range) {
    let best = null, bd = Infinity;
    const consider = (p) => {
      const to = _v.subVectors(p, from);
      const t = to.dot(dir);
      if (t < 0 || t > range) return;
      const perp = to.clone().addScaledVector(dir, -t).length();
      if (perp < 2 + t * 0.12 && perp < bd) { bd = perp; best = p.clone(); }
    };
    for (const e of this.enemies) if (e.active) consider(e.center);
    for (const c of this.game.traffic.getaways()) consider(c.pos.clone().setY(1));
    return best;
  }

  spawnProjectile(o) {
    const size = { web: 0.18, sand: 0.6, bomb: 0.35, tendril: 0.2 }[o.kind];
    const mesh = new THREE.Mesh(this.projGeo, this.projMats[o.kind]);
    mesh.scale.setScalar(size);
    mesh.position.copy(o.pos);
    this.game.scene.add(mesh);
    this.projectiles.push({ ...o, pos: o.pos.clone(), vel: o.vel.clone(), mesh, life: 3, size, start: o.pos.clone() });
  }

  spark(pos, color = 0xffffff, size = 1) {
    const m = new THREE.Mesh(this.sparkGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
    m.position.copy(pos);
    m.scale.setScalar(0.1);
    this.game.scene.add(m);
    this.effects.push({ mesh: m, t: 0, dur: 0.18, grow: 1.4 * size });
  }

  explosion(pos, radius, color = 0xff7a20) {
    const m = new THREE.Mesh(this.sparkGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }));
    m.position.copy(pos);
    this.game.scene.add(m);
    this.effects.push({ mesh: m, t: 0, dur: 0.5, grow: radius });
    this.game.audio.explode();
  }

  tracer(a, b) {
    const geo = new THREE.BufferGeometry().setFromPoints([a.clone(), b.clone()]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true }));
    this.game.scene.add(line);
    this.effects.push({ mesh: line, t: 0, dur: 0.12, line: true });
  }

  updateProjectiles(dt) {
    const g = this.game, p = g.player;
    for (const pr of this.projectiles) {
      pr.life -= dt;
      if (pr.gravity) pr.vel.y -= pr.gravity * dt;
      const step = pr.vel.length() * dt;
      const dir = pr.vel.clone().normalize();
      const hitW = g.world.raycast(pr.pos, dir, step + pr.size, ['curb']);
      pr.pos.addScaledVector(pr.vel, dt);
      pr.mesh.position.copy(pr.pos);
      if (pr.kind === 'tendril' && pr.pull && !pr.trail) {
        pr.trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints([pr.start, pr.pos]), new THREE.LineBasicMaterial({ color: 0x000000 }));
        g.scene.add(pr.trail);
      }
      if (pr.trail) pr.trail.geometry.setFromPoints([pr.pull.center.clone(), pr.pos.clone()]);
      let done = pr.life <= 0;
      if (pr.owner === 'player') {
        for (const e of this.enemies) {
          if (!e.active) continue;
          if (e.center.distanceTo(pr.pos) < e.radius + 0.6) {
            e.web(4);
            e.takeHit(pr.damage, pr.vel, false, 'player');
            done = true; break;
          }
        }
        if (!done && g.traffic.hitGetaway(pr.pos, 2.5, pr.damage)) done = true;
      } else if (pr.owner === 'enemy') {
        for (const pl of g.players()) {
          if (pl.center.distanceTo(pr.pos) >= 1.0 + pr.size) continue;
          if (pl.takeDamage(pr.damage, pr.pos) && pr.pull && pl === p) {
            const toward = _v.subVectors(pr.pull.pos, p.pos).normalize();
            p.vel.addScaledVector(toward, 18);
          }
          done = true;
          if (pr.kind === 'bomb') this.explosion(pr.pos, 4);
          break;
        }
      }
      if (!done && (hitW || pr.pos.y < 0)) {
        done = true;
        if (pr.kind === 'bomb') {
          this.explosion(pr.pos, 4);
          for (const pl of g.players()) if (pl.center.distanceTo(pr.pos) < 4.5) pl.takeDamage(pr.damage, pr.pos);
        } else this.spark(pr.pos, pr.kind === 'sand' ? 0xc9a66b : 0xffffff, 0.6);
      }
      if (done) { pr.dead = true; pr.mesh.removeFromParent(); if (pr.trail) pr.trail.removeFromParent(); }
    }
    this.projectiles = this.projectiles.filter((x) => !x.dead);
  }

  updateEffects(dt) {
    for (const f of this.effects) {
      f.t += dt;
      const k = f.t / f.dur;
      if (!f.line) f.mesh.scale.setScalar(0.1 + f.grow * k);
      f.mesh.material.opacity = Math.max(0, 1 - k);
      if (k >= 1) { f.dead = true; f.mesh.removeFromParent(); f.mesh.geometry !== this.sparkGeo && f.mesh.geometry.dispose(); f.mesh.material.dispose(); }
    }
    this.effects = this.effects.filter((f) => !f.dead);
  }

  ensureCivilians(count) {
    const p = this.game.player.pos;
    const w = this.game.world;
    while (this.civilians.length < count) {
      const c = this.nearbyBlock(p, w);
      if (!c) break;
      this.civilians.push(new Civilian(this.game, c));
    }
    for (const c of this.civilians) {
      if (Math.hypot(c.center.x - p.x, c.center.z - p.z) > 260) { const nb = this.nearbyBlock(p, w); if (nb) c.place(nb); }
    }
  }

  nearbyBlock(p, w) {
    for (let k = 0; k < 10; k++) {
      const i = Math.floor((p.x + 504) / 84 + rand(-2.5, 2.5));
      const j = Math.floor((p.z + 504) / 84 + rand(-2.5, 2.5));
      if (i < 0 || j < 0 || i > 11 || j > 11) continue;
      return w.cellCenter(i, j);
    }
    return null;
  }

  update(dt) {
    for (const e of this.enemies) e.update(dt);
    this.enemies = this.enemies.filter((e) => !e.removed);
    for (const a of this.allies) {
      a.update(dt);
      if (a.life <= 0) { a.remove(); a.gone = true; this.game.ui.prompt(`${a.def.name} swings away`, 2); }
    }
    this.allies = this.allies.filter((a) => !a.gone);
    const fighting = this.enemies.filter((e) => e.active && e.alerted);
    for (const c of this.civilians) {
      let danger = false;
      for (const e of fighting) if (Math.abs(e.pos.x - c.model.root.position.x) + Math.abs(e.pos.z - c.model.root.position.z) < 30) { danger = true; break; }
      c.update(dt, danger);
    }
    this.updateProjectiles(dt);
    this.updateEffects(dt);
  }
}
