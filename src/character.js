import * as THREE from 'three';
import { damp, makeCanvasTexture, pick } from './utils.js';

const texCache = new Map();
function webTexture(base, line, density = 16) {
  const key = `${base}|${line}|${density}`;
  if (texCache.has(key)) return texCache.get(key);
  const tex = makeCanvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    g.strokeStyle = line; g.lineWidth = 1.4;
    for (let i = 0; i <= w; i += density) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.quadraticCurveTo(w / 2, i + density * 0.35, w, i); g.stroke();
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  texCache.set(key, tex);
  return tex;
}
function stripeTexture(a, b) {
  const key = `stripe|${a}|${b}`;
  if (texCache.has(key)) return texCache.get(key);
  const tex = makeCanvasTexture(64, 64, (g) => { g.fillStyle = a; g.fillRect(0, 0, 64, 64); g.fillStyle = b; for (let y = 0; y < 64; y += 16) g.fillRect(0, y, 64, 7); });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  texCache.set(key, tex);
  return tex;
}

const M = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...extra });
const SKINS = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0x6b4226];
const SHIRTS = [0x3355aa, 0xaa3333, 0x2f7a3a, 0x777777, 0xd9c24a, 0x6a3d8f, 0x222222, 0xc76b2b, 0xeeeeee];
const PANTS = [0x1e2a44, 0x2b2b2b, 0x4a3b2a, 0x555b66];

export function styleMaterials(style) {
  switch (style) {
    case 'spider': {
      const red = M(0xffffff, { map: webTexture('#c8102e', '#3a0008') });
      const blue = M(0x1a3fa8, { roughness: 0.45 });
      return { head: red, chest: red, belly: blue, upperArm: blue, forearm: red, hand: red, thigh: blue, shin: red, foot: red, emblem: M(0x111111), eye: M(0xffffff, { emissive: 0x222222 }), rim: M(0x111111) };
    }
    case 'symbiote': {
      const blk = M(0xffffff, { map: webTexture('#0b0b0f', '#202028'), roughness: 0.25, metalness: 0.3 });
      return { head: blk, chest: blk, belly: blk, upperArm: blk, forearm: blk, hand: blk, thigh: blk, shin: blk, foot: blk, emblem: M(0xf2f2f2, { emissive: 0x333333 }), emblemScale: 1.9, eye: M(0xffffff, { emissive: 0x444444 }), rim: M(0x000000) };
    }
    case 'miles': {
      const blk = M(0xffffff, { map: webTexture('#121216', '#c8102e', 20) });
      const red = M(0xc8102e);
      return { head: blk, chest: blk, belly: blk, upperArm: blk, forearm: blk, hand: red, thigh: blk, shin: blk, foot: red, emblem: red, emblemScale: 1.4, eye: M(0xffffff, { emissive: 0x333333 }), rim: M(0x111111) };
    }
    case 'gwen': {
      const white = M(0xf2f2f2);
      const blk = M(0x15151a);
      const pink = M(0xff4f9a);
      const teal = M(0x2fd4c8);
      return { head: white, chest: white, belly: blk, upperArm: blk, forearm: white, hand: teal, thigh: blk, shin: white, foot: pink, emblem: blk, eye: M(0xffffff, { emissive: 0x333333 }), rim: M(0x111111), hood: white, hoodInner: pink };
    }
    case '2099': {
      const navy = M(0x0f1c4d, { roughness: 0.35, metalness: 0.2 });
      const red = M(0xc8102e, { emissive: 0x300000 });
      return { head: navy, chest: navy, belly: navy, upperArm: navy, forearm: red, hand: navy, thigh: navy, shin: red, foot: red, emblem: red, emblemScale: 2.1, eye: M(0xff2a2a, { emissive: 0xaa0000 }), rim: M(0x111111) };
    }
    case 'sandman': {
      const shirt = M(0xffffff, { map: stripeTexture('#3f7d3a', '#1e3d1c') });
      const sand = M(0xc9a66b, { roughness: 1 });
      const pants = M(0x5a4632, { roughness: 1 });
      return { head: sand, chest: shirt, belly: shirt, upperArm: sand, forearm: sand, hand: sand, thigh: pants, shin: pants, foot: M(0x3a2d20), noEyes: true, skinFace: true };
    }
    case 'goblin': {
      const armor = M(0x2e5a2e, { metalness: 0.6, roughness: 0.35 });
      const dark = M(0x1d2b1d, { metalness: 0.5, roughness: 0.4 });
      return { head: armor, chest: armor, belly: dark, upperArm: dark, forearm: armor, hand: dark, thigh: dark, shin: armor, foot: dark, eye: M(0xffd34a, { emissive: 0xaa7700 }), rim: dark, horns: armor };
    }
    case 'venom': {
      const blk = M(0x07070a, { roughness: 0.2, metalness: 0.4 });
      return { head: blk, chest: blk, belly: blk, upperArm: blk, forearm: blk, hand: blk, thigh: blk, shin: blk, foot: blk, emblem: M(0xf0f0f0), emblemScale: 2.6, eye: M(0xffffff, { emissive: 0x444444 }), rim: blk, eyeScale: 1.8, teeth: true };
    }
    case 'thug': {
      const skin = M(pick(SKINS)), shirt = M(pick(SHIRTS)), pants = M(pick(PANTS)), dark = M(0x151515);
      return { head: skin, chest: shirt, belly: shirt, upperArm: shirt, forearm: skin, hand: skin, thigh: pants, shin: pants, foot: dark, noEyes: true, skinFace: true, beanie: Math.random() < 0.5 ? dark : null };
    }
    case 'police': {
      const skin = M(pick(SKINS)), blue = M(0x1b2a55), dark = M(0x111111);
      return { head: skin, chest: blue, belly: blue, upperArm: blue, forearm: skin, hand: skin, thigh: blue, shin: blue, foot: dark, noEyes: true, skinFace: true, beanie: blue };
    }
    default: {
      const skin = M(pick(SKINS)), shirt = M(pick(SHIRTS)), pants = M(pick(PANTS));
      return { head: skin, chest: shirt, belly: pants, upperArm: shirt, forearm: skin, hand: skin, thigh: pants, shin: pants, foot: M(0x222222), noEyes: true, skinFace: true };
    }
  }
}

const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 4, 10);

export class Humanoid {
  constructor(style = 'spider', scale = 1) {
    this.style = style;
    this.root = new THREE.Group();
    this.pivot = new THREE.Group();
    this.pivot.position.y = 0.9 * scale;
    this.root.add(this.pivot);
    this.body = new THREE.Group();
    this.body.position.y = -0.9 * scale;
    this.pivot.add(this.body);
    this.body.scale.setScalar(scale);
    this.scale = scale;
    this.phase = Math.random() * 10;
    this.meshes = [];
    this.build(styleMaterials(style));
    this.targets = {};
  }

  mesh(geo, mat, parent, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    this.meshes.push(m);
    return m;
  }

  build(mt) {
    const J = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
    this.hips = J(this.body, 0, 0.95, 0);
    this.mesh(new THREE.SphereGeometry(0.15, 12, 8), mt.belly, this.hips).scale.set(1.1, 0.8, 0.8);
    this.spine = J(this.hips, 0, 0.05, 0);
    const chest = this.mesh(capsule(0.17, 0.26), mt.chest, this.spine, 0, 0.3, 0);
    chest.scale.set(1.15, 1, 0.75);
    this.mesh(capsule(0.14, 0.1), mt.belly, this.spine, 0, 0.1, 0).scale.set(1.05, 1, 0.75);
    this.neck = J(this.spine, 0, 0.55, 0);
    const head = this.mesh(new THREE.SphereGeometry(0.13, 16, 12), mt.head, this.neck, 0, 0.13, 0);
    head.scale.set(1, 1.15, 1.05);

    if (!mt.noEyes) {
      const es = mt.eyeScale || 1;
      for (const s of [-1, 1]) {
        const rim = this.mesh(new THREE.SphereGeometry(0.05 * es, 12, 8), mt.rim, this.neck, s * 0.052 * Math.min(es, 1.3), 0.15, 0.108);
        rim.scale.set(1.25, 0.8, 0.35);
        rim.rotation.set(0, s * 0.35, s * -0.35);
        const eye = this.mesh(new THREE.SphereGeometry(0.042 * es, 12, 8), mt.eye, this.neck, s * 0.052 * Math.min(es, 1.3), 0.15, 0.118);
        eye.scale.set(1.2, 0.72, 0.3);
        eye.rotation.set(0, s * 0.35, s * -0.35);
      }
    }
    if (mt.teeth) {
      const tm = M(0xffffff);
      for (let i = 0; i < 9; i++) {
        const t = this.mesh(new THREE.ConeGeometry(0.012, 0.05, 4), tm, this.neck, -0.07 + i * 0.0175, 0.065, 0.12);
        t.rotation.x = Math.PI;
        const b = this.mesh(new THREE.ConeGeometry(0.012, 0.04, 4), tm, this.neck, -0.07 + i * 0.0175, 0.025, 0.115);
        b.rotation.x = 0;
      }
      this.mesh(new THREE.BoxGeometry(0.03, 0.02, 0.12), M(0xc4002a), this.neck, 0, 0.03, 0.14).rotation.x = 0.6;
    }
    if (mt.hood) {
      const hood = this.mesh(new THREE.SphereGeometry(0.16, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), mt.hood, this.neck, 0, 0.15, -0.035);
      hood.rotation.x = -0.5;
      const inner = this.mesh(new THREE.SphereGeometry(0.155, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), mt.hoodInner, this.neck, 0, 0.15, -0.033);
      inner.rotation.x = -0.5;
      inner.material = mt.hoodInner.clone(); inner.material.side = THREE.BackSide;
    }
    if (mt.beanie) this.mesh(new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mt.beanie, this.neck, 0, 0.17, 0);
    if (mt.horns) {
      for (const s of [-1, 1]) {
        const h = this.mesh(new THREE.ConeGeometry(0.035, 0.2, 6), mt.horns, this.neck, s * 0.1, 0.27, -0.02);
        h.rotation.z = -s * 0.5;
      }
    }
    if (mt.emblem) {
      const e = new THREE.Group();
      e.position.set(0, 0.34, 0.128);
      e.scale.setScalar(mt.emblemScale || 1);
      this.spine.add(e);
      const body = this.mesh(new THREE.SphereGeometry(0.025, 8, 6), mt.emblem, e);
      body.scale.set(0.8, 1.6, 0.3);
      for (const a of [0.5, 0.9, -0.5, -0.9]) {
        for (const s of [-1, 1]) {
          const leg = this.mesh(new THREE.BoxGeometry(0.008, 0.06, 0.006), mt.emblem, e, s * 0.025, a * 0.01, 0);
          leg.rotation.z = s * (Math.PI / 2 - a * 0.9);
          leg.position.x = s * 0.03 * Math.cos(a);
          leg.position.y = a * 0.035;
        }
      }
    }

    this.shoulders = [];
    this.elbows = [];
    for (const s of [1, -1]) {
      const sh = J(this.spine, s * 0.24, 0.47, 0);
      this.mesh(new THREE.SphereGeometry(0.075, 10, 8), mt.upperArm, sh);
      this.mesh(capsule(0.058, 0.2), mt.upperArm, sh, 0, -0.15, 0);
      const el = J(sh, 0, -0.3, 0);
      this.mesh(capsule(0.052, 0.19), mt.forearm, el, 0, -0.13, 0);
      this.mesh(new THREE.SphereGeometry(0.058, 10, 8), mt.hand, el, 0, -0.29, 0);
      this.shoulders.push(sh); this.elbows.push(el);
    }
    this.hipJ = [];
    this.knees = [];
    for (const s of [1, -1]) {
      const hp = J(this.hips, s * 0.1, -0.02, 0);
      this.mesh(capsule(0.078, 0.28), mt.thigh, hp, 0, -0.21, 0);
      const kn = J(hp, 0, -0.44, 0);
      this.mesh(capsule(0.064, 0.29), mt.shin, kn, 0, -0.2, 0);
      this.mesh(new THREE.BoxGeometry(0.11, 0.07, 0.24), mt.foot, kn, 0, -0.45, 0.04);
      this.hipJ.push(hp); this.knees.push(kn);
    }
  }

  setColorTint(hex) {
    for (const m of this.meshes) if (m.material.emissive) m.material.emissive.setHex(hex);
  }

  // Joints are driven by damped targets so state changes blend smoothly.
  pose(dt, p, rate = 14) {
    const apply = (obj, key) => {
      const v = p[key];
      if (!v) return;
      obj.rotation.x = damp(obj.rotation.x, v[0], rate, dt);
      obj.rotation.y = damp(obj.rotation.y, v[1] || 0, rate, dt);
      obj.rotation.z = damp(obj.rotation.z, v[2] || 0, rate, dt);
    };
    apply(this.spine, 'spine'); apply(this.neck, 'neck');
    apply(this.shoulders[0], 'lS'); apply(this.shoulders[1], 'rS');
    apply(this.elbows[0], 'lE'); apply(this.elbows[1], 'rE');
    apply(this.hipJ[0], 'lH'); apply(this.hipJ[1], 'rH');
    apply(this.knees[0], 'lK'); apply(this.knees[1], 'rK');
    apply(this.hips, 'hips');
    if (p.hipY !== undefined) this.hips.position.y = damp(this.hips.position.y, p.hipY, rate, dt);
  }

  animate(dt, state, o = {}) {
    const speed = o.speed || 0;
    let p;
    switch (state) {
      case 'run': {
        this.phase += dt * (3 + speed * 0.75);
        const a = Math.min(1, speed / 7) * 0.95 + 0.15;
        const s = Math.sin(this.phase), c = Math.cos(this.phase);
        p = {
          spine: [0.12 + Math.min(speed, 16) * 0.015, 0, 0], neck: [-0.1, 0, 0],
          lS: [s * a, 0, 0.12], rS: [-s * a, 0, -0.12], lE: [-0.9, 0, 0], rE: [-0.9, 0, 0],
          lH: [-s * a, 0, 0], rH: [s * a, 0, 0], lK: [Math.max(0, c) * a * 1.4, 0, 0], rK: [Math.max(0, -c) * a * 1.4, 0, 0],
          hips: [0, 0, 0], hipY: 0.95 - Math.abs(c) * 0.04 * a,
        };
        break;
      }
      case 'air':
        p = { spine: [0.1, 0, 0], neck: [0, 0, 0], lS: [-0.4, 0, 1.0], rS: [-0.4, 0, -1.0], lE: [-0.6, 0, 0], rE: [-0.6, 0, 0], lH: [-0.6, 0, 0.15], rH: [-0.2, 0, -0.15], lK: [1.2, 0, 0], rK: [0.6, 0, 0], hips: [0, 0, 0], hipY: 0.95 };
        break;
      case 'swing': {
        const arm = o.leftArm ? 'lS' : 'rS';
        const other = o.leftArm ? 'rS' : 'lS';
        p = { spine: [-0.1, 0, 0], neck: [-0.3, 0, 0], lE: [0, 0, 0], rE: [0, 0, 0], lH: [-0.9, 0, 0.05], rH: [-0.5, 0, -0.05], lK: [1.4, 0, 0], rK: [0.9, 0, 0], hips: [0, 0, 0], hipY: 0.95 };
        p[arm] = [-2.9, 0, o.leftArm ? 0.2 : -0.2];
        p[other] = [0.5, 0, o.leftArm ? -0.6 : 0.6];
        break;
      }
      case 'zip':
        p = { spine: [0.4, 0, 0], neck: [-0.4, 0, 0], lS: [-2.6, 0, 0.2], rS: [-2.6, 0, -0.2], lE: [0, 0, 0], rE: [0, 0, 0], lH: [0.3, 0, 0], rH: [0.5, 0, 0], lK: [0.4, 0, 0], rK: [0.8, 0, 0], hips: [0, 0, 0], hipY: 0.95 };
        break;
      case 'wall': {
        this.phase += dt * (speed > 0.1 ? 7 : 0);
        const s = Math.sin(this.phase);
        p = { spine: [0.5, 0, 0], neck: [-0.9, 0, 0], lS: [-2.2 + s * 0.5, 0, 0.6], rS: [-2.2 - s * 0.5, 0, -0.6], lE: [-0.8, 0, 0], rE: [-0.8, 0, 0], lH: [-1.2 - s * 0.4, 0, 0.6], rH: [-1.2 + s * 0.4, 0, -0.6], lK: [2.0, 0, 0], rK: [2.0, 0, 0], hips: [0, 0, 0], hipY: 0.6 };
        break;
      }
      case 'punch': {
        const k = o.t ?? 0;
        const ext = Math.sin(Math.min(1, k) * Math.PI);
        const r = o.combo % 2 === 0;
        p = {
          spine: [0.15, (r ? 0.5 : -0.5) * ext, 0], neck: [0, (r ? -0.4 : 0.4) * ext, 0],
          lS: r ? [-0.5, 0, 0.3] : [-1.6 * ext - 0.2, 0, 0.1], rS: r ? [-1.6 * ext - 0.2, 0, -0.1] : [-0.5, 0, -0.3],
          lE: r ? [-1.8, 0, 0] : [-1.6 * (1 - ext), 0, 0], rE: r ? [-1.6 * (1 - ext), 0, 0] : [-1.8, 0, 0],
          lH: [-0.4, 0, 0], rH: [0.3, 0, 0], lK: [0.5, 0, 0], rK: [0.3, 0, 0], hips: [0, 0, 0], hipY: 0.88,
        };
        if (o.combo >= 2) { p.rH = [-1.8 * ext, 0, 0]; p.rK = [0.2, 0, 0]; p.lK = [0.4, 0, 0]; p.spine = [-0.3 * ext, 0, 0]; }
        break;
      }
      case 'dodge':
        p = { spine: [1.0, 0, 0], neck: [0.4, 0, 0], lS: [-1.5, 0, 0.4], rS: [-1.5, 0, -0.4], lE: [-1.4, 0, 0], rE: [-1.4, 0, 0], lH: [-1.9, 0, 0], rH: [-1.9, 0, 0], lK: [2.3, 0, 0], rK: [2.3, 0, 0], hips: [0, 0, 0], hipY: 0.7 };
        break;
      case 'stun':
      case 'webbed': {
        const w = Math.sin(this.phase += dt * 12) * 0.08;
        p = { spine: [0, w, 0], neck: [0.2, 0, 0], lS: [0, 0, 0.05], rS: [0, 0, -0.05], lE: [0, 0, 0], rE: [0, 0, 0], lH: [0, 0, 0.02], rH: [0, 0, -0.02], lK: [0, 0, 0], rK: [0, 0, 0], hips: [0, 0, 0], hipY: 0.95 };
        break;
      }
      case 'attack': {
        const k = o.t ?? 0;
        const wind = k < 0.6 ? k / 0.6 : 1 - (k - 0.6) / 0.4;
        p = { spine: [0.2, 0.4 * wind, 0], neck: [0, 0, 0], rS: [k < 0.6 ? 0.8 * wind : -1.7, 0, -0.2], rE: [k < 0.6 ? -1.6 : 0, 0, 0], lS: [-0.6, 0, 0.3], lE: [-1.5, 0, 0], lH: [-0.4, 0, 0], rH: [0.3, 0, 0], lK: [0.4, 0, 0], rK: [0.3, 0, 0], hips: [0, 0, 0], hipY: 0.9 };
        break;
      }
      case 'aim':
        p = { spine: [0, 0, 0], neck: [0, 0, 0], rS: [-1.5, 0, 0], rE: [0, 0, 0], lS: [-1.3, 0, -0.5], lE: [-0.4, 0, 0], lH: [0, 0, 0], rH: [0, 0, 0], lK: [0, 0, 0], rK: [0, 0, 0], hips: [0, 0, 0], hipY: 0.95 };
        break;
      case 'cower':
        p = { spine: [0.6, 0, 0], neck: [0.3, 0, 0], lS: [-2.4, 0, 0.6], rS: [-2.4, 0, -0.6], lE: [-2.2, 0, 0], rE: [-2.2, 0, 0], lH: [-1.6, 0, 0], rH: [-1.6, 0, 0], lK: [2.4, 0, 0], rK: [2.4, 0, 0], hips: [0, 0, 0], hipY: 0.45 };
        break;
      case 'fly':
        p = { spine: [0.25, 0, 0], neck: [-0.2, 0, 0], lS: [-0.3, 0, 0.5], rS: [-0.3, 0, -0.5], lE: [-0.8, 0, 0], rE: [-0.8, 0, 0], lH: [-0.5, 0, 0.1], rH: [-0.2, 0, -0.1], lK: [0.9, 0, 0], rK: [0.5, 0, 0], hips: [0, 0, 0], hipY: 0.85 };
        break;
      case 'ko':
        p = { spine: [0, 0, 0], neck: [0.3, 0.5, 0], lS: [0, 0, 1.4], rS: [0, 0, -1.4], lE: [0, 0, 0], rE: [0, 0, 0], lH: [0, 0, 0.3], rH: [0, 0, -0.3], lK: [0.2, 0, 0], rK: [0, 0, 0], hips: [0, 0, 0], hipY: 0.15 };
        break;
      default: {
        this.phase += dt * 2;
        const b = Math.sin(this.phase) * 0.03;
        p = { spine: [0.05 + b, 0, 0], neck: [-b, 0, 0], lS: [0.05, 0, 0.15], rS: [0.05, 0, -0.15], lE: [-0.3, 0, 0], rE: [-0.3, 0, 0], lH: [0, 0, 0.05], rH: [0, 0, -0.05], lK: [0.05, 0, 0], rK: [0.05, 0, 0], hips: [0, 0, 0], hipY: 0.95 };
      }
    }
    this.pose(dt, p, o.rate || 14);
  }

  handWorld(left = false, out = new THREE.Vector3()) {
    const el = this.elbows[left ? 0 : 1];
    return el.localToWorld(out.set(0, -0.3, 0));
  }

  dispose() {
    this.root.removeFromParent();
    for (const m of this.meshes) m.geometry.dispose();
  }
}
