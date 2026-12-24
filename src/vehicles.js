import * as THREE from 'three';
import { rand, pick } from './utils.js';
import { HALF, CELL, N } from './world.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const COLORS = [0xd0d0d0, 0x1c1c1c, 0x8b0000, 0x1f3a93, 0xf2c200, 0x2e7d32, 0x6d6d6d, 0xffffff, 0x4b2a7a];

const shared = {};
function sharedGeo() {
  if (shared.body) return shared;
  shared.body = new THREE.BoxGeometry(2, 0.75, 4.4); shared.body.translate(0, 0.75, 0);
  shared.cabin = new THREE.BoxGeometry(1.8, 0.65, 2.3); shared.cabin.translate(0, 1.45, -0.2);
  shared.wheel = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12); shared.wheel.rotateZ(Math.PI / 2);
  shared.light = new THREE.BoxGeometry(0.4, 0.18, 0.05);
  shared.glass = new THREE.MeshStandardMaterial({ color: 0x1a2230, roughness: 0.1, metalness: 0.6 });
  shared.tire = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  shared.head = new THREE.MeshBasicMaterial({ color: 0xfff4d0 });
  shared.tail = new THREE.MeshBasicMaterial({ color: 0xff2020 });
  shared.bar = new THREE.BoxGeometry(1.2, 0.18, 0.35); shared.bar.translate(0, 1.86, -0.2);
  return shared;
}

class Car {
  constructor(game, type = 'civil') {
    const s = sharedGeo();
    this.game = game;
    this.type = type;
    this.group = new THREE.Group();
    const color = type === 'getaway' ? 0x111111 : type === 'police' ? 0xf4f4f4 : pick(COLORS);
    const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.5 });
    const body = new THREE.Mesh(s.body, paint); body.castShadow = true;
    const cabin = new THREE.Mesh(s.cabin, s.glass); cabin.castShadow = true;
    this.group.add(body, cabin);
    for (const [x, z] of [[-1, 1.4], [1, 1.4], [-1, -1.4], [1, -1.4]]) {
      const w = new THREE.Mesh(s.wheel, s.tire); w.position.set(x, 0.38, z); this.group.add(w);
    }
    for (const x of [-0.65, 0.65]) {
      const h = new THREE.Mesh(s.light, s.head); h.position.set(x, 0.85, 2.21); this.group.add(h);
      const t = new THREE.Mesh(s.light, s.tail); t.position.set(x, 0.85, -2.21); this.group.add(t);
    }
    if (type === 'police' || type === 'getaway') {
      this.barMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
      this.group.add(new THREE.Mesh(s.bar, this.barMat));
    }
    game.scene.add(this.group);
    this.speed = type === 'getaway' ? 24 : rand(9, 14);
    this.pos = new THREE.Vector3();
    this.hp = 100;
    this.stopped = false;
  }

  placeAt(a, b) {
    this.a = a; this.b = b;
    this.chooseDir(true);
    this.s = rand(0, CELL * 0.6);
  }

  chooseDir(any = false) {
    const opts = DIRS.filter(([dx, dz]) => {
      const na = this.a + dx, nb = this.b + dz;
      if (na < 0 || nb < 0 || na > N || nb > N) return false;
      if (!any && this.dir && dx === -this.dir[0] && dz === -this.dir[1]) return false;
      return true;
    });
    if (this.type === 'getaway' && this.game.player) {
      const p = this.game.player.pos;
      opts.sort((d1, d2) => {
        const s1 = Math.hypot(this.ix + d1[0] * CELL - p.x, this.iz + d1[1] * CELL - p.z);
        const s2 = Math.hypot(this.ix + d2[0] * CELL - p.x, this.iz + d2[1] * CELL - p.z);
        return s2 - s1 + rand(-40, 40);
      });
      this.dir = opts[0];
    } else this.dir = pick(opts);
    this.s = 0;
  }

  get ix() { return -HALF + this.a * CELL; }
  get iz() { return -HALF + this.b * CELL; }

  update(dt, night) {
    if (this.stopped) return;
    this.s += this.speed * dt;
    if (this.s >= CELL) {
      this.a += this.dir[0]; this.b += this.dir[1];
      this.chooseDir();
    }
    const [dx, dz] = this.dir;
    const rx = -dz, rz = dx;
    const lane = 4.5;
    this.pos.set(this.ix + dx * this.s - rx * lane, 0, this.iz + dz * this.s - rz * lane);
    this.group.position.copy(this.pos);
    this.group.rotation.y = Math.atan2(dx, dz);
    const k = 0.6 + night * 2.2;
    sharedGeo().head.color.setRGB(k, k * 0.95, k * 0.8);
    if (this.barMat) {
      const t = performance.now() * 0.008;
      this.barMat.color.setRGB(Math.sin(t) > 0 ? 3 : 0.1, 0, Math.sin(t) > 0 ? 0.1 : 3);
    }
  }

  remove() { this.group.removeFromParent(); }
}

export class Traffic {
  constructor(game, count = 36) {
    this.game = game;
    this.cars = [];
    for (let i = 0; i < count; i++) {
      const c = new Car(game);
      c.placeAt(Math.floor(rand(1, N)), Math.floor(rand(1, N)));
      this.cars.push(c);
    }
  }

  spawnGetaway(near) {
    const c = new Car(this.game, 'getaway');
    const a = Math.round((near.x + HALF) / CELL), b = Math.round((near.z + HALF) / CELL);
    c.placeAt(Math.max(1, Math.min(N - 1, a)), Math.max(1, Math.min(N - 1, b)));
    this.cars.push(c);
    return c;
  }

  getaways() { return this.cars.filter((c) => c.type === 'getaway' && !c.stopped); }

  hitGetaway(pos, range, dmg) {
    for (const c of this.getaways()) {
      if (c.pos.distanceTo(pos) < range + 2.2) {
        c.hp -= dmg;
        this.game.npcs.spark(pos.clone(), 0xffcc66);
        this.game.audio.punch();
        if (c.hp <= 0) { c.stopped = true; this.game.emit('getawayStopped', c); }
        return c;
      }
    }
    return null;
  }

  removeCar(c) { c.remove(); this.cars = this.cars.filter((x) => x !== c); }

  update(dt, night) {
    const p = this.game.player.pos;
    for (const c of this.cars) {
      c.update(dt, night);
      if (c.type === 'civil' && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) > 380) {
        const a = Math.round((p.x + HALF) / CELL + rand(-3, 3)), b = Math.round((p.z + HALF) / CELL + rand(-3, 3));
        c.placeAt(Math.max(0, Math.min(N, a)), Math.max(0, Math.min(N, b)));
      }
      c.group.visible = Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < 420;
    }
  }
}
