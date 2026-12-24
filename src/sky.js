import * as THREE from 'three';
import { clamp, smoothstep } from './utils.js';

const C = (r, g, b) => new THREE.Color(r, g, b);
const DAY_TOP = C(0.22, 0.46, 0.92), DAY_HOR = C(0.68, 0.8, 0.95);
const DUSK_TOP = C(0.22, 0.22, 0.48), DUSK_HOR = C(1.0, 0.48, 0.22);
const NIGHT_TOP = C(0.008, 0.012, 0.04), NIGHT_HOR = C(0.07, 0.06, 0.1);
const GREY = C(0.5, 0.53, 0.57);

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.time = 9;
    this.dayLength = 12; // real minutes per in-game day; 0 = frozen
    this.night = 0;
    this.flash = 0;
    this.sunDir = new THREE.Vector3();
    this.fogColor = new THREE.Color();

    this.light = new THREE.DirectionalLight(0xffffff, 3);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    const sc = this.light.shadow.camera;
    sc.left = sc.bottom = -110; sc.right = sc.top = 110; sc.near = 10; sc.far = 900;
    this.light.shadow.bias = -0.0006;
    this.light.shadow.normalBias = 0.6;
    scene.add(this.light, this.light.target);

    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x403a35, 1);
    scene.add(this.hemi);

    this.domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, flash: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float flash; varying vec3 vDir;
        void main(){
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 col = mix(hor, top, pow(h, 0.55));
          float s = max(dot(normalize(vDir), sunDir), 0.0);
          col += sunCol * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.35);
          col = mix(col, hor * 0.7, step(vDir.y, 0.0));
          col += vec3(0.75, 0.8, 1.0) * flash;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), this.domeMat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    const starGeo = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < 2500; i++) {
      const v = new THREE.Vector3().randomDirection();
      if (v.y < 0.05) v.y = Math.abs(v.y) + 0.05;
      v.normalize().multiplyScalar(2800);
      pts.push(v.x, v.y, v.z);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    this.moon = new THREE.Mesh(new THREE.SphereGeometry(70, 24, 16), new THREE.MeshBasicMaterial({ color: 0xe8ecff, fog: false }));
    scene.add(this.moon);

    this.cloudMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uCover: { value: 0.3 }, uDark: { value: 0.2 }, uColor: { value: new THREE.Color(1, 1, 1) }, uWind: { value: new THREE.Vector2(1, 0.4) } },
      vertexShader: `varying vec3 vWP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uTime; uniform float uCover; uniform float uDark; uniform vec3 uColor; uniform vec2 uWind; varying vec3 vWP;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
        void main(){
          vec2 p = vWP.xz * 0.0015 + uWind * uTime * 0.006;
          float n = fbm(p);
          float c = smoothstep(1.0 - uCover - 0.05, 1.0 - uCover + 0.3, n);
          float edge = 1.0 - smoothstep(1400.0, 2900.0, length(vWP.xz - cameraPosition.xz));
          vec3 col = mix(uColor, uColor * (1.0 - uDark), smoothstep(0.45, 0.95, n));
          gl_FragColor = vec4(col, c * edge * 0.96);
        }`,
    });
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), this.cloudMat);
    this.clouds.rotation.x = -Math.PI / 2;
    this.clouds.position.y = 520;
    this.clouds.frustumCulled = false;
    scene.add(this.clouds);
  }

  get hourString() {
    const h = Math.floor(this.time), m = Math.floor((this.time - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  update(dt, t, weather, focus, camPos) {
    if (this.dayLength > 0) this.time = (this.time + (dt * 24) / (this.dayLength * 60)) % 24;
    const th = ((this.time - 6) / 24) * Math.PI * 2;
    this.sunDir.set(Math.cos(th), Math.sin(th), 0.35).normalize();
    const sy = this.sunDir.y;
    this.night = 1 - smoothstep(-0.18, 0.12, sy);
    const dusk = clamp(1 - Math.abs(sy) / 0.28, 0, 1);
    const oc = weather.overcast;

    const top = DAY_TOP.clone().lerp(DUSK_TOP, dusk * 0.8).lerp(NIGHT_TOP, this.night);
    const hor = DAY_HOR.clone().lerp(DUSK_HOR, dusk * 0.85).lerp(NIGHT_HOR, this.night);
    const bright = 1 - this.night * 0.9;
    top.lerp(GREY.clone().multiplyScalar(0.75 * bright + 0.02), oc * 0.85);
    hor.lerp(GREY.clone().multiplyScalar(bright + 0.04), oc * 0.9);

    this.flash = Math.max(0, this.flash - dt * 4);
    this.domeMat.uniforms.top.value.copy(top);
    this.domeMat.uniforms.hor.value.copy(hor);
    this.domeMat.uniforms.sunDir.value.copy(this.sunDir);
    this.domeMat.uniforms.sunCol.value.setRGB(1, 0.85 - dusk * 0.3, 0.6 - dusk * 0.3).multiplyScalar((1 - oc) * (1 - this.night));
    this.domeMat.uniforms.flash.value = this.flash;
    this.fogColor.copy(hor).lerp(weather.fogTint, weather.fogAmount * 0.5);
    if (this.flash > 0) this.fogColor.lerp(new THREE.Color(0.8, 0.85, 1), this.flash * 0.5);

    this.dome.position.copy(camPos);
    this.stars.position.copy(camPos);
    this.stars.rotation.y = t * 0.002;
    this.starMat.opacity = this.night * (1 - oc);
    const moonDir = this.sunDir.clone().negate();
    this.moon.position.copy(camPos).addScaledVector(moonDir, 2500);
    this.moon.visible = moonDir.y > -0.1;
    this.moon.material.color.setScalar(0.3 + 0.7 * (1 - oc) * this.night + 0.2);

    const useSun = sy > -0.06;
    const dir = useSun ? this.sunDir : moonDir;
    const dayI = smoothstep(-0.06, 0.25, sy);
    this.light.intensity = useSun ? (0.3 + 2.9 * dayI) * (1 - oc * 0.75) : 0.45 * (1 - oc * 0.6) * smoothstep(-0.05, 0.3, moonDir.y);
    this.light.color.setRGB(1, 0.92 - dusk * 0.25, 0.82 - dusk * 0.4);
    if (!useSun) this.light.color.setRGB(0.6, 0.7, 1.0);
    const snap = 8;
    const fx = Math.round(focus.x / snap) * snap, fz = Math.round(focus.z / snap) * snap;
    this.light.target.position.set(fx, focus.y * 0.5, fz);
    this.light.position.set(fx, focus.y * 0.5, fz).addScaledVector(dir, 450);

    this.hemi.intensity = 0.35 + dayI * 1.1 * (1 - oc * 0.3) + this.flash * 4;
    this.hemi.color.copy(top).lerp(new THREE.Color(0.6, 0.65, 0.8), 0.5);
    if (this.night > 0.5) this.hemi.color.setRGB(0.35, 0.4, 0.65);
    this.hemi.groundColor.setRGB(0.25 + this.night * 0.1, 0.22 + this.night * 0.05, 0.2);

    this.cloudMat.uniforms.uTime.value = t;
    this.cloudMat.uniforms.uCover.value = 0.25 + oc * 0.7;
    this.cloudMat.uniforms.uDark.value = 0.15 + oc * 0.55;
    this.cloudMat.uniforms.uColor.value.copy(hor).lerp(new THREE.Color(1, 1, 1), (1 - this.night) * 0.4).multiplyScalar(1 + this.flash * 2);
    this.clouds.position.x = camPos.x;
    this.clouds.position.z = camPos.z;
  }
}
