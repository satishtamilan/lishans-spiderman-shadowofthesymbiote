import * as THREE from 'three';
import { rand, pick } from './utils.js';
import { DISTRICTS } from './world.js';

export const CRIME_TYPES = {
  mugging: { name: 'Mugging', squad: [['thug', 2]], time: 75, xp: 40, weight: 4 },
  robbery: { name: 'Store Robbery', squad: [['thug', 3], ['gunner', 1]], time: 100, xp: 65, weight: 3 },
  gang: { name: 'Gang Shootout', squad: [['thug', 3], ['gunner', 2], ['brute', 1]], time: 130, xp: 100, weight: 2, night: true },
  chase: { name: 'Car Chase', getaway: true, time: 110, xp: 90, weight: 2 },
  hostage: { name: 'Hostage Situation', squad: [['gunner', 3], ['brute', 1]], time: 90, xp: 120, weight: 1.5 },
};

let nextId = 1;

export class CrimeManager {
  constructor(game) {
    this.game = game;
    this.crimes = [];
    this.districtCrime = [60, 50, 70, 45];
    this.stopped = 0;
    this.timer = 25;
    this.enabled = true;
    this.beaconGeo = new THREE.CylinderGeometry(1.4, 1.4, 600, 10, 1, true);
    this.beaconGeo.translate(0, 300, 0);

    game.on('enemyKO', (e) => this.checkTag(e.tag));
    game.on('getawayStopped', (car) => {
      const c = this.crimes.find((x) => x.car === car);
      if (!c) return;
      this.game.ui.prompt('Getaway car stopped! Take down the crooks!', 3);
      for (let i = 0; i < 2; i++) this.game.npcs.spawnEnemy(i ? 'gunner' : 'thug', car.pos.clone().add(new THREE.Vector3(rand(-3, 3), 0, rand(-3, 3))), c.tag, { difficulty: this.difficulty });
      c.pos.copy(car.pos);
      c.carStopped = true;
    });
  }

  get difficulty() { return 1 + (this.game.player.level - 1) * 0.12; }

  get coop() { return !!this.game.net?.connected; }

  // Shows a notification locally and mirrors it to the co-op partner.
  announce(title, sub, sound) {
    this.game.ui.notify(title, sub);
    if (sound) this.game.audio[sound]();
    if (this.game.net?.isHost) this.game.net.send({ t: 'note', a: title, b: sub, s: sound });
  }

  nearestPlayerDist(pos) {
    return Math.min(...this.game.players().map((pl) => pl.pos.distanceTo(pos)));
  }

  serialize() { return { districtCrime: this.districtCrime, stopped: this.stopped }; }
  load(d) { if (d) { this.districtCrime = d.districtCrime || this.districtCrime; this.stopped = d.stopped || 0; } }

  pickType() {
    const night = this.game.sky.night > 0.5;
    const entries = Object.entries(CRIME_TYPES).filter(([, t]) => (!t.night || night) && !(t.getaway && this.coop));
    const total = entries.reduce((s, [, t]) => s + t.weight, 0);
    let r = Math.random() * total;
    for (const [k, t] of entries) { r -= t.weight; if (r <= 0) return k; }
    return 'mugging';
  }

  spawn(forceType = null) {
    const players = this.game.players();
    const p = players[Math.floor(Math.random() * players.length)].pos;
    const typeKey = forceType || this.pickType();
    const type = CRIME_TYPES[typeKey];
    let pos;
    for (let k = 0; k < 10; k++) {
      pos = this.game.world.randomStreetSpot(p, 320);
      if (pos.distanceTo(p) > 60) break;
    }
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const beacon = new THREE.Mesh(this.beaconGeo, mat);
    beacon.position.copy(pos);
    this.game.scene.add(beacon);
    const c = {
      id: nextId++, tag: `crime${nextId}`, typeKey, type, pos: pos.clone(), beacon, state: 'pending',
      timeLeft: type.time, district: this.game.world.districtIndex(pos.x, pos.z),
    };
    this.crimes.push(c);
    this.announce(`CRIME: ${type.name}`, DISTRICTS[c.district], 'alert');
    return c;
  }

  activate(c) {
    c.state = 'active';
    if (c.type.getaway) {
      c.car = this.game.traffic.spawnGetaway(c.pos);
      this.game.audio.siren();
      this.game.ui.prompt('Chase the getaway car! Punch it or hit it with webs (F)', 4);
    } else {
      for (const [kind, n] of c.type.squad) {
        for (let i = 0; i < n; i++) {
          const off = new THREE.Vector3(rand(-6, 6), 0, rand(-6, 6));
          this.game.npcs.spawnEnemy(kind, c.pos.clone().add(off), c.tag, { difficulty: this.difficulty });
        }
      }
    }
  }

  checkTag(tag) {
    const c = this.crimes.find((x) => x.tag === tag);
    if (!c || c.state !== 'active') return;
    if (c.type.getaway && !c.carStopped) return;
    if (this.game.npcs.activeByTag(tag).length === 0) this.complete(c);
  }

  complete(c) {
    c.state = 'done';
    this.stopped++;
    const d = c.district;
    this.districtCrime[d] = Math.max(0, this.districtCrime[d] - 8);
    this.game.player.addXP(c.type.xp);
    if (this.coop) this.game.net.send({ t: 'xp', n: c.type.xp });
    this.announce('CRIME STOPPED', `+${c.type.xp} XP · ${DISTRICTS[d]} crime ${this.districtCrime[d]}%`, 'success');
    if (this.districtCrime[d] === 0) this.announce(`${DISTRICTS[d].toUpperCase()} IS SAFE`, 'District crime eliminated');
    this.cleanup(c, 6);
    this.game.emit('crimeStopped', c);
    this.game.save();
  }

  fail(c) {
    c.state = 'failed';
    const d = c.district;
    this.districtCrime[d] = Math.min(100, this.districtCrime[d] + 5);
    this.announce('THEY GOT AWAY', `${DISTRICTS[d]} crime rises to ${this.districtCrime[d]}%`);
    this.cleanup(c, 0);
  }

  cleanup(c, delay) {
    c.beacon.removeFromParent();
    c.beacon.material.dispose();
    setTimeout(() => {
      this.game.npcs.clearTag(c.tag);
      if (c.car) this.game.traffic.removeCar(c.car);
    }, delay * 1000);
    this.crimes = this.crimes.filter((x) => x !== c);
  }

  clearAll() { for (const c of [...this.crimes]) this.cleanup(c, 0); }

  get active() { return this.crimes.filter((c) => c.state === 'pending' || c.state === 'active'); }

  nearest() {
    const p = this.game.player.pos;
    let best = null, bd = Infinity;
    for (const c of this.active) { const d = c.pos.distanceTo(p); if (d < bd) { bd = d; best = c; } }
    return best ? { crime: best, dist: bd } : null;
  }

  update(dt) {
    const g = this.game, p = g.player.pos;
    if (this.client) {
      for (const c of this.crimes) c.beacon.material.opacity = 0.18 + Math.sin(g.time * 4) * 0.08;
      return;
    }
    if (this.enabled && !g.story.blocksCrime) {
      this.timer -= dt;
      const d = g.world.districtIndex(p.x, p.z);
      if (this.timer <= 0) {
        if (this.active.length < 2) this.spawn();
        const crimeLevel = this.districtCrime[d] / 100;
        this.timer = rand(40, 70) * (1 - g.sky.night * 0.45) * (1.2 - crimeLevel * 0.5);
      }
    }
    for (const c of [...this.crimes]) {
      c.timeLeft -= dt;
      c.beacon.material.opacity = 0.18 + Math.sin(g.time * 4) * 0.08;
      if (c.car && !c.carStopped) { c.pos.copy(c.car.pos); c.beacon.position.copy(c.car.pos); }
      const near = this.nearestPlayerDist(c.pos);
      if (c.state === 'pending' && near < 130) this.activate(c);
      if (c.state === 'active' && !c.car && near < 25) c.timeLeft = Math.max(c.timeLeft, 20);
      if (c.timeLeft <= 0 && (c.state === 'pending' || c.state === 'active')) this.fail(c);
    }
  }
}
