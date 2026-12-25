import * as THREE from 'three';
import { Humanoid } from './character.js';
import { clamp, damp, angleLerp } from './utils.js';
import { HALF } from './world.js';

const UP = new THREE.Vector3(0, 1, 0);
const GRAV = 28;
const HW = 0.35, HEIGHT = 1.8;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

export class Player {
  constructor(game, start) {
    this.game = game;
    this.world = game.world;
    this.pos = start.clone();
    this.prev = start.clone();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.state = 'ground';
    this.suit = 'spider';
    this.symbioteUnlocked = false;
    this.level = 1; this.xp = 0;
    this.maxHp = 100; this.hp = 100;
    this.lastHurt = 0;
    this.invuln = 0;
    this.attackT = 0; this.attackDur = 0.32; this.combo = 0; this.comboWindow = 0; this.hitDone = true; this.attackTarget = null;
    this.dodgeT = 0; this.senseT = 0;
    this.leftArm = false;
    this.anchor = new THREE.Vector3(); this.ropeLen = 0; this.swingAge = 0; this.reswingDelay = 0;
    this.wall = null; this.wallCooldown = 0;
    this.zipTarget = null; this.zipEnd = null;
    this.flip = 0; this.flipSpeed = 0;
    this.grounded = true;
    this.buildModel();

    const webMat = new THREE.MeshBasicMaterial({ color: 0xf4f4f4 });
    const webGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 5);
    webGeo.translate(0, 0.5, 0); webGeo.rotateX(Math.PI / 2);
    this.webLine = new THREE.Mesh(webGeo, webMat);
    this.webLine.visible = false;
    this.webLine.frustumCulled = false;
    game.scene.add(this.webLine);
  }

  buildModel() {
    if (this.model) this.model.dispose();
    this.model = new Humanoid(this.suit === 'symbiote' ? 'symbiote' : 'spider');
    this.game.scene.add(this.model.root);
  }

  get damage() { return (9 + this.level * 1.5) * (this.suit === 'symbiote' ? 1.6 : 1); }
  get speed() { return this.vel.length(); }
  get center() { return _v.copy(this.pos).setY(this.pos.y + 1); }

  setSuit(s) {
    if (s === this.suit) return;
    this.suit = s;
    this.buildModel();
    this.game.ui.notify(s === 'symbiote' ? 'SYMBIOTE SUIT' : 'CLASSIC SUIT', s === 'symbiote' ? '+60% damage. Something feels... wrong.' : '');
  }

  addXP(n) {
    this.xp += n;
    let need = this.level * 120;
    while (this.xp >= need) {
      this.xp -= need; this.level++; this.maxHp += 12; this.hp = this.maxHp;
      this.game.ui.notify(`LEVEL ${this.level}`, 'Max health and damage increased');
      this.game.audio.levelUp();
      need = this.level * 120;
    }
  }

  takeDamage(amount, from) {
    if (this.invuln > 0 || this.dodgeT > 0 || this.game.cutscene) return false;
    this.hp -= amount;
    this.lastHurt = this.game.time;
    this.invuln = 0.35;
    this.game.audio.hurt();
    this.game.ui.hurt();
    this.game.cam.shake(0.25);
    if (from) {
      _v.subVectors(this.pos, from).setY(0).normalize();
      this.vel.addScaledVector(_v, 6);
      if (this.state === 'ground') this.vel.y = 3;
    }
    if (this.hp <= 0) { this.hp = 0; this.game.onPlayerDown(); }
    return true;
  }

  respawn(p) {
    this.pos.copy(p); this.prev.copy(p); this.vel.set(0, 0, 0);
    this.hp = this.maxHp; this.state = 'ground';
    this.webLine.visible = false;
  }

  // Input direction in world space relative to camera yaw.
  moveInput() {
    const inp = this.game.input;
    const f = (inp.down('KeyW') ? 1 : 0) - (inp.down('KeyS') ? 1 : 0);
    const s = (inp.down('KeyD') ? 1 : 0) - (inp.down('KeyA') ? 1 : 0);
    const cy = this.game.cam.yaw;
    const dir = new THREE.Vector3(Math.sin(cy) * f - Math.cos(cy) * s, 0, Math.cos(cy) * f + Math.sin(cy) * s);
    if (dir.lengthSq() > 1) dir.normalize();
    return { dir, f, s };
  }

  update(dt) {
    const g = this.game, inp = g.input;
    this.prev.copy(this.pos);
    this.invuln = Math.max(0, this.invuln - dt);
    this.dodgeT = Math.max(0, this.dodgeT - dt);
    this.senseT = Math.max(0, this.senseT - dt);
    this.wallCooldown = Math.max(0, this.wallCooldown - dt);
    this.reswingDelay = Math.max(0, this.reswingDelay - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    if (g.time - this.lastHurt > 5) this.hp = Math.min(this.maxHp, this.hp + 8 * dt);

    const { dir: move } = this.moveInput();
    const sprint = inp.down('ShiftLeft') || inp.down('ShiftRight');
    const swingHeld = inp.down('Space') || inp.mouse.right;
    const swingPressed = inp.hit('Space') || inp.mouse.rightPressed;

    if (inp.hit('KeyB') && this.symbioteUnlocked) this.setSuit(this.suit === 'symbiote' ? 'spider' : 'symbiote');
    if (inp.hit('KeyQ')) this.dodge(move);
    if (inp.mouse.leftPressed) this.startAttack();
    if (inp.hit('KeyF')) this.shootWeb();
    if (inp.hit('KeyE')) this.tryZip();

    switch (this.state) {
      case 'ground': this.updateGround(dt, move, sprint, swingPressed); break;
      case 'air': this.updateAir(dt, move, swingHeld, swingPressed); break;
      case 'swing': this.updateSwing(dt, move, swingHeld); break;
      case 'wall': this.updateWall(dt, sprint); break;
      case 'zip': this.updateZip(dt); break;
    }

    this.updateAttack(dt);

    const lim = HALF + 25;
    this.pos.x = clamp(this.pos.x, -lim, lim);
    this.pos.z = clamp(this.pos.z, -lim, lim);
    if (this.pos.y < -20) this.respawn(this.world.nearestRoof(this.pos));

    this.updateModel(dt, move);
  }

  // ---------- movement states ----------
  updateGround(dt, move, sprint, jumpPressed) {
    const target = sprint ? 19 : 9;
    const k = this.attackT > 0 ? 0.15 : 1;
    const want = _v2.copy(move).multiplyScalar(target * k);
    const accel = this.dodgeT > 0 ? 0 : 12;
    this.vel.x = damp(this.vel.x, want.x, accel, dt);
    this.vel.z = damp(this.vel.z, want.z, accel, dt);
    this.vel.y -= GRAV * dt;
    if (jumpPressed && this.dodgeT <= 0) {
      this.vel.y = sprint ? 14 : 11;
      this.state = 'air';
      this.flip = 0;
    }
    this.integrate(dt);
    if (this.state === 'ground' && !this.grounded) this.state = 'air';
  }

  updateAir(dt, move, swingHeld, swingPressed) {
    this.vel.y -= GRAV * dt;
    this.vel.addScaledVector(move, 14 * dt);
    this.vel.addScaledVector(this.game.weather.wind, 0.15 * dt);
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > 60) { this.vel.x *= 60 / hs; this.vel.z *= 60 / hs; }
    this.vel.y = Math.max(this.vel.y, -70);
    const height = this.pos.y - this.world.groundHeight(this.pos.x, this.pos.z, this.pos.y);
    if ((swingPressed || (swingHeld && this.reswingDelay <= 0 && this.vel.y < 2)) && height > 3) this.startSwing();
    this.integrate(dt);
    if (this.grounded && this.state === 'air') { this.state = 'ground'; this.flip = 0; if (this.vel.y < -40) this.game.cam.shake(0.3); }
  }

  findAnchor() {
    const fwd = _v2.set(this.vel.x, 0, this.vel.z);
    if (fwd.lengthSq() < 9) fwd.set(Math.sin(this.game.cam.yaw), 0, Math.cos(this.game.cam.yaw));
    fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const origin = this.pos.clone().add(new THREE.Vector3(0, 1.5, 0));
    this.leftArm = !this.leftArm;
    const side = this.leftArm ? -1 : 1;
    const tries = [[22, side * 12, 28], [18, side * 6, 34], [24, -side * 12, 28], [12, 0, 40], [30, side * 20, 20]];
    for (const [f, s, u] of tries) {
      const d = fwd.clone().multiplyScalar(f).addScaledVector(right, s).add(new THREE.Vector3(0, u, 0)).normalize();
      const hit = this.world.raycast(origin, d, 95, ['curb']);
      if (hit && hit.box && hit.point.y > this.pos.y + 5) return hit.point;
    }
    // Open sky: allow a virtual anchor so swinging never dead-ends in parks or above rooftops.
    return origin.add(fwd.multiplyScalar(18)).addScaledVector(right, side * 8).add(new THREE.Vector3(0, 20, 0));
  }

  startSwing() {
    this.anchor.copy(this.findAnchor());
    this.ropeLen = Math.max(8, this.pos.distanceTo(this.anchor) * 0.94);
    this.swingAge = 0;
    this.state = 'swing';
    this.flip = 0;
    this.game.audio.thwip();
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs < 12) {
      const f = new THREE.Vector3(Math.sin(this.game.cam.yaw), 0, Math.cos(this.game.cam.yaw));
      this.vel.addScaledVector(f, 12 - hs);
    }
  }

  releaseSwing(boost = true) {
    this.state = 'air';
    this.webLine.visible = false;
    this.reswingDelay = 0.35;
    if (boost) {
      const h = _v2.set(this.vel.x, 0, this.vel.z);
      if (h.lengthSq() > 1) this.vel.addScaledVector(h.normalize(), 4);
      this.vel.y = Math.min(Math.max(this.vel.y, 0) + 4, 16);
      if (this.speed > 18) { this.flip = 0.0001; this.flipSpeed = Math.random() < 0.5 ? 10 : -10; }
    }
  }

  updateSwing(dt, move, held) {
    this.swingAge += dt;
    if (!held) { this.releaseSwing(true); this.integrate(dt); return; }
    this.vel.y -= GRAV * dt;
    const camF = _v2.set(Math.sin(this.game.cam.yaw), 0, Math.cos(this.game.cam.yaw));
    const pump = move.lengthSq() > 0 ? move : camF;
    this.vel.addScaledVector(pump, 16 * dt);
    this.vel.addScaledVector(this.game.weather.wind, 0.3 * dt);
    this.ropeLen = Math.max(8, this.ropeLen - 1.5 * dt);
    this.pos.addScaledVector(this.vel, dt);
    const d = _v.subVectors(this.pos, this.anchor);
    const len = d.length();
    if (len > this.ropeLen) {
      d.divideScalar(len);
      this.pos.copy(this.anchor).addScaledVector(d, this.ropeLen);
      const vr = this.vel.dot(d);
      if (vr > 0) this.vel.addScaledVector(d, -vr);
      // Tangential boost through the bottom of the arc.
      const lowness = Math.max(0, -d.y);
      const sp = this.vel.length();
      if (sp > 1) this.vel.multiplyScalar(1 + lowness * 0.35 * dt);
    }
    if (this.vel.length() > 46) this.vel.setLength(46);
    this.collide();
    if (this.state !== 'swing') { this.webLine.visible = false; return; }
    if (this.grounded) { this.state = 'ground'; this.webLine.visible = false; return; }
    // Auto-release once well past the bottom of the arc, then re-attach while held.
    const rel = _v.subVectors(this.pos, this.anchor).normalize();
    if (this.swingAge > 0.5 && rel.y > -0.45 && this.vel.y > 0) this.releaseSwing(true);
    if (this.pos.y > this.anchor.y - 2) this.releaseSwing(false);
  }

  updateWall(dt, sprint) {
    const inp = this.game.input;
    const w = this.wall;
    const n = w.normal;
    const f = (inp.down('KeyW') ? 1 : 0) - (inp.down('KeyS') ? 1 : 0);
    const s = (inp.down('KeyD') ? 1 : 0) - (inp.down('KeyA') ? 1 : 0);
    const camRight = new THREE.Vector3(-Math.cos(this.game.cam.yaw), 0, Math.sin(this.game.cam.yaw));
    const tangent = new THREE.Vector3(-n.z, 0, n.x);
    const side = Math.sign(tangent.dot(camRight)) || 1;
    const sp = sprint ? 16 : 7;
    this.vel.set(0, f * sp, 0).addScaledVector(tangent, s * side * sp * 0.8);
    this.pos.addScaledVector(this.vel, dt);
    const b = w.box;
    const axis = n.x !== 0 ? 'x' : 'z';
    const other = axis === 'x' ? 'z' : 'x';
    this.pos[axis] = n[axis] > 0 ? b.max[axis] + HW + 0.02 : b.min[axis] - HW - 0.02;

    if (inp.hit('Space')) {
      this.vel.copy(n).multiplyScalar(12).add(new THREE.Vector3(0, 11, 0));
      this.vel.addScaledVector(new THREE.Vector3(Math.sin(this.game.cam.yaw), 0, Math.cos(this.game.cam.yaw)), 6);
      this.leaveWall(); return;
    }
    if (inp.hit('KeyC')) { this.vel.copy(n).multiplyScalar(3); this.leaveWall(); return; }
    if (this.pos.y > b.max.y - 0.6) {
      this.pos.y = b.max.y + 0.05;
      this.pos.addScaledVector(n, -1.2);
      this.vel.set(0, 4, 0).addScaledVector(n, -3);
      this.state = 'air'; this.wall = null; this.flip = 0.0001; this.flipSpeed = 9;
      return;
    }
    if (this.pos[other] < b.min[other] - 0.2 || this.pos[other] > b.max[other] + 0.2) { this.vel.copy(n).multiplyScalar(2); this.leaveWall(); return; }
    if (this.pos.y <= b.min.y + 0.05 || this.pos.y <= 0.3) {
      this.pos.y = Math.max(this.pos.y, this.world.groundHeight(this.pos.x, this.pos.z, this.pos.y + 0.5));
      this.pos.addScaledVector(n, 0.3);
      this.state = 'ground'; this.wall = null; this.wallCooldown = 0.5;
    }
  }

  leaveWall() { this.state = 'air'; this.wall = null; this.wallCooldown = 0.45; }

  tryZip() {
    if (this.state === 'zip') return;
    const cam = this.game.camera;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const origin = cam.position.clone().addScaledVector(dir, this.game.cam.dist);
    const hit = this.world.raycast(origin, dir, 170, ['curb']);
    if (!hit) return;
    let target, wall = null;
    if (hit.box && hit.normal.y > 0.5) target = hit.point.clone().setY(hit.point.y + 0.05);
    else if (hit.box && hit.box.max.y - hit.point.y < 4) {
      target = hit.point.clone().addScaledVector(hit.normal, -1.2).setY(hit.box.max.y + 0.05);
    } else if (hit.box) {
      target = hit.point.clone().addScaledVector(hit.normal, HW + 0.05).setY(hit.point.y - 0.9);
      wall = { normal: hit.normal.clone(), box: hit.box };
    } else target = hit.point.clone();
    this.zipTarget = target;
    this.zipEnd = wall;
    this.anchor.copy(hit.point);
    this.state = 'zip';
    this.game.audio.thwip();
  }

  updateZip(dt) {
    const d = _v.subVectors(this.zipTarget, this.pos);
    const dist = d.length();
    const step = 55 * dt;
    if (dist <= step) {
      this.pos.copy(this.zipTarget);
      this.webLine.visible = false;
      if (this.zipEnd) { this.state = 'wall'; this.wall = this.zipEnd; this.vel.set(0, 0, 0); }
      else { this.state = 'air'; this.vel.set(0, 3, 0); }
      return;
    }
    this.vel.copy(d).multiplyScalar(55 / dist);
    this.pos.addScaledVector(this.vel, dt);
  }

  integrate(dt) {
    this.pos.addScaledVector(this.vel, dt);
    this.collide();
  }

  collide() {
    const p = this.pos;
    this.grounded = false;
    let wallHit = null;
    for (const c of this.world.colliders) {
      if (c.max.x < p.x - HW || c.min.x > p.x + HW || c.max.z < p.z - HW || c.min.z > p.z + HW) continue;
      if (c.max.y <= p.y || c.min.y >= p.y + HEIGHT) continue;
      const top = c.max.y - p.y;
      if (this.prev.y >= c.max.y - 0.05 || (top <= 0.6 && this.vel.y <= 1)) {
        p.y = c.max.y; if (this.vel.y < 0) this.vel.y = 0; this.grounded = true; continue;
      }
      if (this.prev.y + HEIGHT <= c.min.y + 0.05) { p.y = c.min.y - HEIGHT; if (this.vel.y > 0) this.vel.y = 0; continue; }
      const pens = [
        [p.x + HW - c.min.x, -1, 'x'], [c.max.x - (p.x - HW), 1, 'x'],
        [p.z + HW - c.min.z, -1, 'z'], [c.max.z - (p.z - HW), 1, 'z'],
      ];
      pens.sort((a, b) => a[0] - b[0]);
      const [pen, sign, axis] = pens[0];
      p[axis] += pen * sign;
      if (this.vel[axis] * sign < 0) this.vel[axis] = 0;
      const n = new THREE.Vector3(); n[axis] = sign;
      if (c.kind !== 'curb') wallHit = { normal: n, box: c };
    }
    if (p.y <= 0) { p.y = 0; if (this.vel.y < 0) this.vel.y = 0; this.grounded = true; }

    if (wallHit && this.wallCooldown <= 0 && this.state !== 'zip') {
      const { dir: move } = this.moveInput();
      const pushing = move.dot(wallHit.normal) < -0.3;
      if (this.state === 'air' || this.state === 'swing' || pushing) {
        if (wallHit.box.max.y - p.y > 2) {
          this.state = 'wall'; this.wall = wallHit; this.vel.set(0, 0, 0); this.webLine.visible = false; this.flip = 0;
        }
      }
    }
  }

  // ---------- combat ----------
  dodge(move) {
    if (this.dodgeT > 0 || this.state === 'wall' || this.state === 'zip') return;
    const dir = move.lengthSq() > 0.01 ? move.clone().normalize() : new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.vel.x = dir.x * 22; this.vel.z = dir.z * 22;
    if (this.state === 'ground') this.vel.y = 4;
    this.dodgeT = 0.38;
    if (this.senseT > 0) {
      this.game.slowMo(0.6);
      this.game.ui.prompt('Perfect dodge!', 1);
      this.addXP(5);
    }
  }

  startAttack() {
    if (this.attackT > 0 && this.attackT < this.attackDur * 0.7) return;
    if (this.state === 'wall' || this.state === 'zip' || this.state === 'swing') return;
    this.combo = this.comboWindow > 0 ? (this.combo + 1) % 3 : 0;
    this.attackT = 0.0001;
    this.hitDone = false;
    this.comboWindow = 0.85;
    const t = this.game.npcs.nearestEnemy(this.pos, 8, this.game.cam.yaw);
    this.attackTarget = t;
    if (t) {
      const d = _v.subVectors(t.pos, this.pos).setY(0);
      this.yaw = Math.atan2(d.x, d.z);
      if (d.length() > 2) {
        d.normalize();
        this.vel.x = d.x * 26; this.vel.z = d.z * 26;
      }
    }
  }

  updateAttack(dt) {
    if (this.attackT <= 0) return;
    this.attackT += dt;
    const t = this.attackTarget;
    if (t && !this.hitDone) {
      const d = _v.subVectors(t.pos, this.pos).setY(0);
      if (d.length() < 2.2) { this.vel.x *= 0.5; this.vel.z *= 0.5; }
    }
    if (!this.hitDone && this.attackT > this.attackDur * 0.45) {
      this.hitDone = true;
      const finisher = this.combo === 2;
      const hits = this.game.npcs.meleeHit(this.pos, this.yaw, finisher ? 3.4 : 2.9, this.damage * (finisher ? 1.6 : 1), finisher);
      if (hits > 0) { this.game.audio[finisher ? 'heavy' : 'punch'](); this.game.cam.shake(finisher ? 0.25 : 0.1); this.game.hitStop(finisher ? 0.08 : 0.04); }
    }
    if (this.attackT > this.attackDur) this.attackT = 0;
  }

  shootWeb() {
    const cam = this.game.camera;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const from = this.model.handWorld(false, new THREE.Vector3());
    const target = this.game.npcs.aimTarget(from, dir, 40);
    if (target) dir.subVectors(target, from).normalize();
    const vel = dir.multiplyScalar(70);
    this.game.npcs.spawnProjectile({ kind: 'web', pos: from, vel, owner: 'player', damage: this.damage * 0.5 });
    this.game.audio.thwip();
    const r = (v) => [Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100, Math.round(v.z * 100) / 100];
    this.game.net?.send({ t: 'fx', p: r(from), v: r(vel) });
  }

  // ---------- visuals ----------
  updateModel(dt, move) {
    const m = this.model;
    m.root.position.copy(this.pos);
    const hv = _v2.set(this.vel.x, 0, this.vel.z);
    const hs = hv.length();
    let state = 'idle';

    if (this.state === 'wall') {
      const n = this.wall.normal;
      this.yaw = Math.atan2(-n.x, -n.z);
      m.root.quaternion.setFromAxisAngle(UP, this.yaw);
      state = 'wall';
    } else if (this.state === 'swing' || this.state === 'zip') {
      if (hs > 0.5) this.yaw = angleLerp(this.yaw, Math.atan2(hv.x, hv.z), 1 - Math.exp(-10 * dt));
      const rope = _v.subVectors(this.anchor, this.center).normalize();
      _q.setFromAxisAngle(UP, this.yaw);
      _q2.setFromUnitVectors(UP, rope);
      m.root.quaternion.copy(_q2.multiply(_q));
      state = this.state;
    } else {
      if (this.attackT <= 0 && hs > 0.8 && this.dodgeT <= 0) this.yaw = angleLerp(this.yaw, Math.atan2(hv.x, hv.z), 1 - Math.exp(-12 * dt));
      m.root.quaternion.setFromAxisAngle(UP, this.yaw);
      if (this.dodgeT > 0) state = 'dodge';
      else if (this.attackT > 0) state = 'punch';
      else if (this.state === 'air') state = 'air';
      else if (hs > 0.8) state = 'run';
    }

    if (this.flip > 0 && this.state === 'air') {
      this.flip += dt;
      m.pivot.rotation.x = this.flip * this.flipSpeed;
      if (this.flip * Math.abs(this.flipSpeed) > Math.PI * 2) { this.flip = 0; m.pivot.rotation.x = 0; }
      if (state === 'air') state = 'dodge';
    } else {
      m.pivot.rotation.x = damp(m.pivot.rotation.x, 0, 15, dt);
    }

    m.animate(dt, state, { speed: hs, leftArm: this.leftArm, t: this.attackT / this.attackDur, combo: this.combo });
    m.root.updateMatrixWorld(true);

    if (this.state === 'swing' || this.state === 'zip') {
      const hand = m.handWorld(this.state === 'swing' ? this.leftArm : false, new THREE.Vector3());
      const len = hand.distanceTo(this.anchor);
      this.webLine.visible = true;
      this.webLine.position.copy(hand);
      this.webLine.lookAt(this.anchor);
      this.webLine.scale.set(1, 1, len);
    }
  }
}
