import * as THREE from 'three';
import { mulberry32, rayAABB, makeCanvasTexture } from './utils.js';

export const BLOCK = 64, ROAD = 20, CELL = BLOCK + ROAD, N = 12, HALF = (N * CELL) / 2;
const SIDEWALK = 4;

export const DISTRICTS = ["Hell's Kitchen", 'Midtown', 'Chinatown', 'Financial District'];

const LANDMARK_CELLS = {
  tower: [6, 5],
  church: [2, 2],
  bank: [9, 8],
};
const PARK_CELLS = new Set(['3,7', '4,7', '3,8', '4,8']);

export class World {
  constructor(scene) {
    this.scene = scene;
    this.colliders = [];
    this.uniforms = { uNight: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 } };
    this.rng = mulberry32(1337);
    this.landmarks = {};
    this.intersections = [];
    this.build();
  }

  cellCenter(i, j) {
    return new THREE.Vector3(-HALF + i * CELL + CELL / 2, 0, -HALF + j * CELL + CELL / 2);
  }

  districtIndex(x, z) { return (x >= 0 ? 1 : 0) + (z >= 0 ? 2 : 0); }
  districtAt(x, z) { return DISTRICTS[this.districtIndex(x, z)]; }

  addCollider(cx, y0, cz, sx, sy, sz, kind = 'building') {
    const c = {
      min: new THREE.Vector3(cx - sx / 2, y0, cz - sz / 2),
      max: new THREE.Vector3(cx + sx / 2, y0 + sy, cz + sz / 2),
      kind,
    };
    this.colliders.push(c);
    return c;
  }

  build() {
    const r = this.rng;
    this.buildGround();

    const boxes = []; // building boxes, rendered with the window shader
    const stone = []; // landmark stone boxes, no windows
    const slabs = []; // sidewalks
    const grass = [];
    const waterTowers = [];
    const antennas = [];
    const trees = [];

    const palette = [0x8a8f98, 0x9c8b7a, 0x6f7680, 0xb0a594, 0x5d636d, 0x7d6b5d, 0xa3a9b3, 0x4f5966, 0x8c7462];

    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const c = this.cellCenter(i, j);
        const key = `${i},${j}`;
        if (PARK_CELLS.has(key)) {
          grass.push([c.x, c.z]);
          for (let t = 0; t < 14; t++) {
            trees.push([c.x + (r() - 0.5) * (BLOCK - 8), c.z + (r() - 0.5) * (BLOCK - 8), 0.8 + r() * 0.7]);
          }
          continue;
        }
        slabs.push([c.x, c.z]);
        this.addCollider(c.x, 0, c.z, BLOCK, 0.25, BLOCK, 'curb');

        if (i === LANDMARK_CELLS.tower[0] && j === LANDMARK_CELLS.tower[1]) { this.buildTower(c, boxes, antennas); continue; }
        if (i === LANDMARK_CELLS.church[0] && j === LANDMARK_CELLS.church[1]) { this.buildChurch(c, stone); continue; }
        if (i === LANDMARK_CELLS.bank[0] && j === LANDMARK_CELLS.bank[1]) { this.buildBank(c, stone); continue; }

        const inner = BLOCK - SIDEWALK * 2;
        const dist = Math.hypot(c.x, c.z) / HALF;
        const tall = Math.pow(Math.max(0, 1 - dist), 1.4);
        const split = r();
        const lots = [];
        if (split < 0.3) lots.push([0, 0, inner, inner]);
        else if (split < 0.6) {
          const a = r() < 0.5;
          const s = inner / 2;
          lots.push(a ? [-s / 2, 0, s, inner] : [0, -s / 2, inner, s]);
          lots.push(a ? [s / 2, 0, s, inner] : [0, s / 2, inner, s]);
        } else {
          const s = inner / 2;
          lots.push([-s / 2, -s / 2, s, s], [s / 2, -s / 2, s, s], [-s / 2, s / 2, s, s], [s / 2, s / 2, s, s]);
        }
        for (const [ox, oz, w, d] of lots) {
          const bw = w - 2 - r() * 4, bd = d - 2 - r() * 4;
          const h = 14 + r() * 30 + tall * (60 + r() * 170);
          const col = palette[Math.floor(r() * palette.length)];
          const bx = c.x + ox, bz = c.z + oz;
          boxes.push([bx, 0.25, bz, bw, h, bd, col]);
          let top = h + 0.25;
          if (h > 70 && r() < 0.6) {
            const h2 = 10 + r() * h * 0.35;
            boxes.push([bx, top, bz, bw * 0.65, h2, bd * 0.65, col]);
            top += h2;
            if (r() < 0.5) antennas.push([bx, top, bz, 10 + r() * 20]);
          } else if (h < 70 && r() < 0.45) {
            waterTowers.push([bx + (r() - 0.5) * bw * 0.5, top, bz + (r() - 0.5) * bd * 0.5]);
          }
        }
      }
    }

    for (const b of boxes) this.addCollider(b[0], b[1], b[2], b[3], b[4], b[5]);
    for (const b of stone) if (b[7] !== false) this.addCollider(b[0], b[1], b[2], b[3], b[4], b[5]);

    this.buildBuildingMesh(boxes);
    this.buildStoneMesh(stone);
    this.buildSlabs(slabs, grass);
    this.buildWaterTowers(waterTowers);
    this.buildAntennas(antennas);
    this.buildTrees(trees);
    this.buildLamps();

    for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++) {
      this.intersections.push(new THREE.Vector3(-HALF + a * CELL, 0, -HALF + b * CELL));
    }
    const park = this.cellCenter(3, 7).add(this.cellCenter(4, 8)).multiplyScalar(0.5);
    this.landmarks.park = park;
  }

  buildGround() {
    const px = 512, m = px / CELL, rw = (ROAD / 2) * m;
    const tex = makeCanvasTexture(px, px, (g) => {
      g.fillStyle = '#2a2c30'; g.fillRect(0, 0, px, px);
      for (let k = 0; k < 4000; k++) {
        const v = 30 + Math.random() * 30;
        g.fillStyle = `rgb(${v},${v},${v + 3})`;
        g.fillRect(Math.random() * px, Math.random() * px, 2, 2);
      }
      g.fillStyle = '#d8b13a';
      for (let y = rw + 10; y < px - rw - 10; y += 28) { g.fillRect(0, y, 2, 14); g.fillRect(px - 2, y, 2, 14); g.fillRect(y, 0, 14, 2); g.fillRect(y, px - 2, 14, 2); }
      g.fillStyle = '#c9c9c9';
      for (const band of [rw + 4, px - rw - 18]) {
        for (let s = 0; s < rw; s += 9) {
          g.fillRect(s, band, 5, 14); g.fillRect(px - s - 5, band, 5, 14);
          g.fillRect(band, s, 14, 5); g.fillRect(band, px - s - 5, 14, 5);
        }
      }
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(N, N);
    const size = N * CELL;
    this.groundMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(size + 4, size + 4), this.groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.waterMat = new THREE.MeshStandardMaterial({ color: 0x1d3a4f, roughness: 0.15, metalness: 0.3 });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), this.waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = -1.5;
    this.scene.add(water);

    const pier = new THREE.Mesh(new THREE.BoxGeometry(size + 40, 3, size + 40), new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 1 }));
    pier.position.y = -1.52;
    this.scene.add(pier);
  }

  windowMaterial(baseOpts = {}) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0, ...baseOpts });
    const u = this.uniforms;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uNight = u.uNight;
      shader.uniforms.uWet = u.uWet;
      shader.uniforms.uSnow = u.uSnow;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBW;\nvarying vec3 vBN;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 bwp = vec4(transformed, 1.0);
          vec3 bwn = objectNormal;
          #ifdef USE_INSTANCING
            bwp = instanceMatrix * bwp;
            bwn = mat3(instanceMatrix) * bwn;
          #endif
          vBW = (modelMatrix * bwp).xyz;
          vBN = normalize(mat3(modelMatrix) * bwn);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBW;\nvarying vec3 vBN;\nuniform float uNight;\nuniform float uWet;\nuniform float uSnow;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 an = abs(vBN);
          float side = 1.0 - step(0.5, an.y);
          float u = an.x > an.z ? vBW.z : vBW.x;
          float dc = an.x > an.z ? vBW.x : vBW.z;
          vec2 cell = vec2(u / 3.2, (vBW.y - 0.25) / 3.6);
          vec2 f = fract(cell);
          float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.25, f.y) * step(f.y, 0.85) * side * step(1.0, cell.y);
          vec2 id = floor(cell) + vec2(floor(dc * 0.37) * 13.1, floor(dc * 0.11) * 7.7);
          float h = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
          vec3 glass = mix(vec3(0.08, 0.10, 0.14), vec3(0.32, 0.42, 0.52), h * 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, glass, win * 0.9);
          roughnessFactor = mix(roughnessFactor, 0.12, win);
          float lit = step(0.66, h) * win * uNight;
          vec3 warm = mix(vec3(1.0, 0.72, 0.38), vec3(0.6, 0.78, 1.0), step(0.9, h));
          totalEmissiveRadiance += warm * lit * (0.55 + fract(h * 17.0) * 0.5);
          float su = fract(u / 7.0);
          float shop = side * step(vBW.y, 4.2) * step(0.6, vBW.y) * step(0.12, su) * step(su, 0.88);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.1, 0.08), shop);
          totalEmissiveRadiance += vec3(1.0, 0.75, 0.45) * shop * uNight * 0.28;
          float roof = step(0.5, vBN.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 1.0), roof * uSnow);
          diffuseColor.rgb *= 1.0 - uWet * 0.3 * (1.0 - win);
          roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.45, uWet);
        }`);
    };
    return mat;
  }

  instancedBoxes(list, material, { shadows = true } = {}) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(geo, material, list.length);
    const m = new THREE.Matrix4(), col = new THREE.Color();
    list.forEach((b, k) => {
      m.makeScale(b[3], b[4], b[5]);
      m.setPosition(b[0], b[1], b[2]);
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, col.setHex(b[6]));
    });
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    this.scene.add(mesh);
    return mesh;
  }

  buildBuildingMesh(boxes) { this.buildings = this.instancedBoxes(boxes, this.windowMaterial()); }

  buildStoneMesh(stone) {
    this.stoneMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    this.instancedBoxes(stone, this.stoneMat);
  }

  buildTower(c, boxes, antennas) {
    const col = 0x7f97ad;
    boxes.push([c.x, 0.25, c.z, 46, 170, 46, col]);
    boxes.push([c.x, 170.25, c.z, 36, 80, 36, col]);
    boxes.push([c.x, 250.25, c.z, 24, 45, 24, 0x6d8499]);
    antennas.push([c.x, 295.25, c.z, 55]);
    this.landmarks.tower = new THREE.Vector3(c.x, 295.25, c.z);
  }

  buildChurch(c, stone) {
    const s = 0xb9ae9c, d = 0x8d8577;
    stone.push([c.x, 0.25, c.z + 6, 24, 22, 40, s]);
    stone.push([c.x, 22.25, c.z + 6, 18, 6, 36, d]);
    const tx = c.x, tz = c.z - 20;
    stone.push([tx, 0.25, tz, 12, 46, 12, s]);
    for (const [ox, oz] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) stone.push([tx + ox, 46.25, tz + oz, 2, 10, 2, s, false]);
    stone.push([tx, 56.25, tz, 13, 1.5, 13, d]);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(9.5, 18, 4), new THREE.MeshStandardMaterial({ color: 0x3e4a47, roughness: 0.8 }));
    roof.rotation.y = Math.PI / 4;
    roof.position.set(tx, 57.75 + 9, tz);
    roof.castShadow = true;
    this.scene.add(roof);
    const bell = new THREE.Mesh(
      new THREE.LatheGeometry([new THREE.Vector2(0.2, 3), new THREE.Vector2(1.2, 2.6), new THREE.Vector2(1.6, 1), new THREE.Vector2(2.4, 0), new THREE.Vector2(2.2, 0)]),
      new THREE.MeshStandardMaterial({ color: 0xb08d3c, metalness: 0.8, roughness: 0.35 }),
    );
    bell.position.set(tx, 49.5, tz);
    this.scene.add(bell);
    this.bell = bell;
    this.landmarks.church = new THREE.Vector3(tx, 46.25, tz);
  }

  buildBank(c, stone) {
    const s = 0xd8d2c4;
    stone.push([c.x, 0.25, c.z + 4, 50, 28, 40, s]);
    stone.push([c.x, 28.25, c.z + 4, 52, 3, 42, 0xc9c1b0]);
    const colGeo = new THREE.CylinderGeometry(1, 1.1, 22, 12);
    const colMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.7 });
    const cols = new THREE.InstancedMesh(colGeo, colMat, 8);
    const m = new THREE.Matrix4();
    for (let k = 0; k < 8; k++) { m.makeTranslation(c.x - 21 + k * 6, 11.25, c.z - 20); cols.setMatrixAt(k, m); }
    cols.castShadow = true;
    this.scene.add(cols);
    stone.push([c.x, 22.25, c.z - 19, 50, 4, 6, 0xc9c1b0]);
    this.landmarks.bank = new THREE.Vector3(c.x, 0, c.z - 28);
  }

  buildSlabs(slabs, grass) {
    const all = [
      ...slabs.map(([x, z]) => [x, 0, z, BLOCK, 0.25, BLOCK, 0x77777a]),
      ...grass.map(([x, z]) => [x, 0, z, BLOCK, 0.25, BLOCK, 0x3d6b33]),
    ];
    for (const [x, z] of grass) this.addCollider(x, 0, z, BLOCK, 0.25, BLOCK, 'curb');
    this.slabMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    this.slabs = this.instancedBoxes(all, this.slabMat, { shadows: false });
  }

  buildWaterTowers(list) {
    const tankGeo = new THREE.CylinderGeometry(3, 3, 6, 14); tankGeo.translate(0, 5, 0);
    const roofGeo = new THREE.ConeGeometry(3.3, 2.5, 14); roofGeo.translate(0, 9.2, 0);
    const legGeo = new THREE.CylinderGeometry(0.25, 0.25, 2, 6); legGeo.translate(0, 1, 0);
    const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 1 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2f2b28, roughness: 0.8 });
    const tanks = new THREE.InstancedMesh(tankGeo, wood, list.length);
    const roofs = new THREE.InstancedMesh(roofGeo, dark, list.length);
    const legs = new THREE.InstancedMesh(legGeo, dark, list.length * 4);
    const m = new THREE.Matrix4();
    list.forEach(([x, y, z], k) => {
      m.makeTranslation(x, y, z); tanks.setMatrixAt(k, m); roofs.setMatrixAt(k, m);
      [[-2, -2], [2, -2], [-2, 2], [2, 2]].forEach(([a, b], q) => { m.makeTranslation(x + a, y, z + b); legs.setMatrixAt(k * 4 + q, m); });
      this.addCollider(x, y, z, 6, 8, 6, 'prop');
    });
    for (const o of [tanks, roofs, legs]) { o.castShadow = true; this.scene.add(o); }
  }

  buildAntennas(list) {
    const geo = new THREE.CylinderGeometry(0.15, 0.4, 1, 6); geo.translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x999999, metalness: 0.6, roughness: 0.4 }), list.length);
    this.beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2020 });
    const beacons = new THREE.InstancedMesh(new THREE.SphereGeometry(0.6, 8, 8), this.beaconMat, list.length);
    const m = new THREE.Matrix4();
    list.forEach(([x, y, z, h], k) => {
      m.makeScale(1, h, 1); m.setPosition(x, y, z); mesh.setMatrixAt(k, m);
      m.makeTranslation(x, y + h, z); beacons.setMatrixAt(k, m);
    });
    this.scene.add(mesh, beacons);
  }

  buildTrees(list) {
    const trunkGeo = new THREE.CylinderGeometry(0.3, 0.45, 4, 6); trunkGeo.translate(0, 2, 0);
    const leafGeo = new THREE.IcosahedronGeometry(3, 0); leafGeo.translate(0, 5.5, 0);
    this.leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6b2a, roughness: 0.9, flatShading: true });
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x4a3426 }), list.length);
    const leaves = new THREE.InstancedMesh(leafGeo, this.leafMat, list.length);
    const m = new THREE.Matrix4();
    list.forEach(([x, z, s], k) => { m.makeScale(s, s, s); m.setPosition(x, 0.25, z); trunks.setMatrixAt(k, m); leaves.setMatrixAt(k, m); });
    trunks.castShadow = leaves.castShadow = true;
    this.scene.add(trunks, leaves);
  }

  buildLamps() {
    const spots = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const c = this.cellCenter(i, j);
      const e = BLOCK / 2 - 1;
      spots.push([c.x - e, c.z - e], [c.x + e, c.z + e], [c.x + e, c.z - e], [c.x - e, c.z + e]);
    }
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 7, 6); poleGeo.translate(0, 3.5, 0);
    const headGeo = new THREE.SphereGeometry(0.45, 8, 6); headGeo.translate(0, 7.1, 0);
    const poolGeo = new THREE.CircleGeometry(7, 20); poolGeo.rotateX(-Math.PI / 2); poolGeo.translate(0, 0.3, 0);
    const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x2b2f33, metalness: 0.5, roughness: 0.5 }), spots.length);
    this.lampMat = new THREE.MeshBasicMaterial({ color: 0x333333 });
    const heads = new THREE.InstancedMesh(headGeo, this.lampMat, spots.length);
    this.poolMat = new THREE.MeshBasicMaterial({ color: 0xffb860, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const pools = new THREE.InstancedMesh(poolGeo, this.poolMat, spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([x, z], k) => { m.makeTranslation(x, 0.25, z); poles.setMatrixAt(k, m); heads.setMatrixAt(k, m); pools.setMatrixAt(k, m); });
    this.scene.add(poles, heads, pools);
  }

  update(dt, t, night, wet, snow) {
    this.uniforms.uNight.value = night;
    this.uniforms.uWet.value = wet;
    this.uniforms.uSnow.value = snow;
    const lampOn = THREE.MathUtils.smoothstep(night, 0.25, 0.6);
    this.lampMat.color.setRGB(0.25 + lampOn * 2.2, 0.25 + lampOn * 1.7, 0.25 + lampOn * 1.0);
    this.poolMat.opacity = lampOn * 0.09;
    this.beaconMat.color.setRGB(Math.sin(t * 3) > 0.3 ? 2.5 : 0.25, 0.05, 0.05);
    this.groundMat.color.setRGB(1 - wet * 0.35 + snow * 3.6, 1 - wet * 0.35 + snow * 3.7, 1 - wet * 0.3 + snow * 4.0);
    this.groundMat.roughness = 0.92 - wet * 0.65;
    this.slabMat.color.setScalar(1 - wet * 0.3 + snow * 2.2);
    this.slabMat.roughness = 0.9 - wet * 0.55;
    this.leafMat.color.setRGB(0.18 + snow * 0.7, 0.42 + snow * 0.5, 0.16 + snow * 0.75);
  }

  raycast(origin, dir, maxDist = 200, ignoreKinds = null) {
    let best = null;
    for (const c of this.colliders) {
      if (ignoreKinds && ignoreKinds.includes(c.kind)) continue;
      const h = rayAABB(origin, dir, c.min, c.max, maxDist);
      if (h && (!best || h.dist < best.dist)) best = { ...h, box: c };
    }
    if (dir.y < -1e-4) {
      const tg = -origin.y / dir.y;
      if (tg > 0 && tg < maxDist && (!best || tg < best.dist)) best = { dist: tg, normal: new THREE.Vector3(0, 1, 0), box: null };
    }
    if (best) best.point = origin.clone().addScaledVector(dir, best.dist);
    return best;
  }

  groundHeight(x, z, y = 1e6) {
    let h = 0;
    for (const c of this.colliders) {
      if (x >= c.min.x && x <= c.max.x && z >= c.min.z && z <= c.max.z && c.max.y <= y + 0.6 && c.max.y > h) h = c.max.y;
    }
    return h;
  }

  insideBuilding(x, y, z) {
    for (const c of this.colliders) {
      if (c.kind === 'curb') continue;
      if (x > c.min.x && x < c.max.x && z > c.min.z && z < c.max.z && y > c.min.y && y < c.max.y) return c;
    }
    return null;
  }

  randomIntersection() { return this.intersections[Math.floor(Math.random() * this.intersections.length)].clone(); }

  // A street-level spot near a road: avoids the outer ring and building interiors.
  randomStreetSpot(near = null, radius = 300) {
    for (let k = 0; k < 40; k++) {
      const a = 1 + Math.floor(Math.random() * (N - 1));
      const b = 1 + Math.floor(Math.random() * (N - 1));
      const p = new THREE.Vector3(-HALF + a * CELL, 0, -HALF + b * CELL);
      if (Math.random() < 0.5) p.x += (Math.random() < 0.5 ? -1 : 1) * CELL * 0.5;
      else p.z += (Math.random() < 0.5 ? -1 : 1) * CELL * 0.5;
      if (near && p.distanceTo(near) > radius) continue;
      return p;
    }
    return this.randomIntersection();
  }

  nearestRoof(pos) {
    let best = null, bd = Infinity;
    for (const c of this.colliders) {
      if (c.kind !== 'building') continue;
      const cx = (c.min.x + c.max.x) / 2, cz = (c.min.z + c.max.z) / 2;
      const d = Math.hypot(cx - pos.x, cz - pos.z);
      if (d < bd) { bd = d; best = new THREE.Vector3(cx, 0, cz); }
    }
    best.y = this.groundHeight(best.x, best.z) + 0.1;
    return best;
  }
}
