import * as THREE from 'three';
import { damp, rand, makeCanvasTexture } from './utils.js';

export const WEATHERS = {
  clear: { name: 'Clear', overcast: 0, rain: 0, snow: 0, fog: 0, wind: 0.15, lightning: 0, w: 4 },
  cloudy: { name: 'Cloudy', overcast: 0.6, rain: 0, snow: 0, fog: 0.15, wind: 0.35, lightning: 0, w: 3 },
  rain: { name: 'Rain', overcast: 0.85, rain: 0.65, snow: 0, fog: 0.3, wind: 0.45, lightning: 0, w: 2.5 },
  storm: { name: 'Thunderstorm', overcast: 1, rain: 1, snow: 0, fog: 0.4, wind: 1, lightning: 1, w: 1.5 },
  fog: { name: 'Fog', overcast: 0.55, rain: 0, snow: 0, fog: 1, wind: 0.05, lightning: 0, w: 1.2 },
  snow: { name: 'Snow', overcast: 0.75, rain: 0, snow: 1, fog: 0.4, wind: 0.3, lightning: 0, w: 1 },
};

const RAIN_COUNT = 7000, SNOW_COUNT = 9000, BOX = 90, BOXH = 60;

export class Weather {
  constructor(scene, audio) {
    this.scene = scene;
    this.audio = audio;
    this.mode = 'auto';
    this.key = 'clear';
    this.v = { ...WEATHERS.clear };
    this.wet = 0;
    this.snowCover = 0;
    this.fogTint = new THREE.Color(0.6, 0.63, 0.68);
    this.windAngle = rand(0, Math.PI * 2);
    this.wind = new THREE.Vector3();
    this.nextChange = rand(120, 200);
    this.nextBolt = rand(3, 8);
    scene.fog = new THREE.Fog(0x8899aa, 100, 1500);

    const rg = new THREE.BufferGeometry();
    this.rainPos = new Float32Array(RAIN_COUNT * 6);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const x = rand(-BOX, BOX), y = rand(-BOXH, BOXH), z = rand(-BOX, BOX);
      this.rainPos.set([x, y, z, x, y + 1, z], i * 6);
    }
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainMat = new THREE.LineBasicMaterial({ color: 0xaab4c8, transparent: true, opacity: 0, depthWrite: false });
    this.rain = new THREE.LineSegments(rg, this.rainMat);
    this.rain.frustumCulled = false;
    scene.add(this.rain);

    const sg = new THREE.BufferGeometry();
    this.snowPos = new Float32Array(SNOW_COUNT * 3);
    for (let i = 0; i < SNOW_COUNT; i++) this.snowPos.set([rand(-BOX, BOX), rand(-BOXH, BOXH), rand(-BOX, BOX)], i * 3);
    sg.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    const flake = makeCanvasTexture(32, 32, (g) => {
      const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    });
    this.snowMat = new THREE.PointsMaterial({ size: 0.6, map: flake, transparent: true, opacity: 0, depthWrite: false });
    this.snow = new THREE.Points(sg, this.snowMat);
    this.snow.frustumCulled = false;
    scene.add(this.snow);

    this.boltMat = new THREE.LineBasicMaterial({ color: 0xe0e8ff, transparent: true, opacity: 0 });
    this.bolt = new THREE.Line(new THREE.BufferGeometry(), this.boltMat);
    this.bolt.frustumCulled = false;
    scene.add(this.bolt);
  }

  get name() { return WEATHERS[this.key].name; }
  get overcast() { return this.v.overcast; }
  get fogAmount() { return this.v.fog; }

  setMode(mode) {
    this.mode = mode;
    if (mode !== 'auto') this.key = mode;
  }

  setInstant(key) {
    this.setMode(key);
    this.v = { ...WEATHERS[key] };
    this.wet = this.v.rain > 0.2 ? 1 : 0;
    this.snowCover = this.v.snow > 0.4 ? 1 : 0;
  }

  pickNext() {
    const entries = Object.entries(WEATHERS).filter(([k]) => k !== this.key);
    const total = entries.reduce((s, [, w]) => s + w.w, 0);
    let r = Math.random() * total;
    for (const [k, w] of entries) { r -= w.w; if (r <= 0) return k; }
    return 'clear';
  }

  strike(sky, camPos) {
    sky.flash = 1;
    const origin = camPos.clone().add(new THREE.Vector3(rand(-350, 350), 0, rand(-350, 350)));
    const pts = [];
    let p = new THREE.Vector3(origin.x, 480, origin.z);
    while (p.y > 0) {
      pts.push(p.clone());
      p = p.clone().add(new THREE.Vector3(rand(-14, 14), -rand(20, 45), rand(-14, 14)));
    }
    pts.push(new THREE.Vector3(p.x, 0, p.z));
    this.bolt.geometry.dispose();
    this.bolt.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    this.boltMat.opacity = 1;
    const dist = origin.distanceTo(camPos);
    this.audio.thunder(Math.min(3500, (dist / 343) * 1000));
    this.onStrike?.();
  }

  update(dt, sky, camPos, camVel) {
    if (this.mode === 'auto') {
      this.nextChange -= dt;
      if (this.nextChange <= 0) { this.key = this.pickNext(); this.nextChange = rand(150, 280); this.onChange?.(this.name); }
    }
    const target = WEATHERS[this.key];
    for (const k of ['overcast', 'rain', 'snow', 'fog', 'wind', 'lightning']) this.v[k] = damp(this.v[k], target[k], 0.25, dt);

    this.wet = damp(this.wet, this.v.rain > 0.2 ? 1 : 0, this.v.rain > 0.2 ? 0.08 : 0.02, dt);
    this.snowCover = damp(this.snowCover, this.v.snow > 0.4 ? 1 : 0, this.v.snow > 0.4 ? 0.05 : 0.015, dt);

    this.windAngle += dt * 0.03;
    const gust = 0.7 + 0.3 * Math.sin(performance.now() * 0.0007) + 0.3 * Math.sin(performance.now() * 0.0023);
    this.wind.set(Math.cos(this.windAngle), 0, Math.sin(this.windAngle)).multiplyScalar(this.v.wind * gust * 6);

    const fogFar = THREE.MathUtils.lerp(1500, 110, Math.pow(this.v.fog, 0.8)) * (1 - this.v.rain * 0.3) * (1 - sky.night * 0.15);
    this.scene.fog.far = fogFar;
    this.scene.fog.near = Math.min(fogFar * 0.12, 60);
    this.scene.fog.color.copy(sky.fogColor);

    this.rain.position.copy(camPos);
    this.rainMat.opacity = this.v.rain * 0.45;
    this.rain.visible = this.v.rain > 0.02;
    if (this.rain.visible) {
      const a = this.rainPos, fall = 55 * dt, wx = this.wind.x * 0.12, wz = this.wind.z * 0.12;
      const ox = -camVel.x * dt, oy = -camVel.y * dt, oz = -camVel.z * dt;
      const active = Math.floor(RAIN_COUNT * Math.min(1, this.v.rain * 1.1));
      for (let i = 0; i < RAIN_COUNT; i++) {
        const o = i * 6;
        let x = a[o] + ox + wx * fall, y = a[o + 1] - fall + oy, z = a[o + 2] + oz + wz * fall;
        if (y < -BOXH) y += BOXH * 2;
        if (y > BOXH) y -= BOXH * 2;
        if (x < -BOX) x += BOX * 2; else if (x > BOX) x -= BOX * 2;
        if (z < -BOX) z += BOX * 2; else if (z > BOX) z -= BOX * 2;
        const vis = i < active ? 1 : 0;
        a[o] = x; a[o + 1] = y; a[o + 2] = z;
        a[o + 3] = x + wx * 1.2 * vis; a[o + 4] = y + 1.4 * vis; a[o + 5] = z + wz * 1.2 * vis;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }

    this.snow.position.copy(camPos);
    this.snowMat.opacity = this.v.snow * 0.9;
    this.snow.visible = this.v.snow > 0.02;
    if (this.snow.visible) {
      const a = this.snowPos, t = performance.now() * 0.001;
      const ox = -camVel.x * dt, oy = -camVel.y * dt, oz = -camVel.z * dt;
      for (let i = 0; i < SNOW_COUNT; i++) {
        const o = i * 3;
        let x = a[o] + ox + (this.wind.x * 0.4 + Math.sin(t + i) * 0.6) * dt;
        let y = a[o + 1] + oy - 2.2 * dt;
        let z = a[o + 2] + oz + (this.wind.z * 0.4 + Math.cos(t * 0.8 + i) * 0.6) * dt;
        if (y < -BOXH) y += BOXH * 2; else if (y > BOXH) y -= BOXH * 2;
        if (x < -BOX) x += BOX * 2; else if (x > BOX) x -= BOX * 2;
        if (z < -BOX) z += BOX * 2; else if (z > BOX) z -= BOX * 2;
        a[o] = x; a[o + 1] = y; a[o + 2] = z;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }

    this.boltMat.opacity = Math.max(0, this.boltMat.opacity - dt * 5);
    if (this.v.lightning > 0.6) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) { this.strike(sky, camPos); this.nextBolt = rand(4, 12); }
    }
  }
}
