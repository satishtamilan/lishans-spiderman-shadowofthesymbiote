import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { World } from './world.js';
import { Sky } from './sky.js';
import { Weather } from './weather.js';
import { Player } from './player.js';
import { NPCManager } from './npc.js';
import { Traffic } from './vehicles.js';
import { CrimeManager } from './crime.js';
import { Story } from './story.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { TouchControls } from './touch.js';
import { AudioFX } from './audio.js';
import { Net } from './net.js';
import { clamp, damp } from './utils.js';

const SAVE_KEY = 'spiderman-sots-save-v1';
const SETTINGS_KEY = 'spiderman-sots-settings-v1';
const $ = (id) => document.getElementById(id);

class CameraRig {
  constructor(game) {
    this.game = game;
    this.yaw = Math.PI;
    this.pitch = 0.05;
    this.dist = 6;
    this.shakeAmt = 0;
    this.target = new THREE.Vector3();
    this.look = new THREE.Vector3();
  }

  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }

  update(dt) {
    const g = this.game, cam = g.camera, p = g.player, inp = g.input;
    const sens = 0.0022 * g.settings.sens;
    this.yaw -= inp.mouse.dx * sens;
    this.pitch = clamp(this.pitch - inp.mouse.dy * sens, -1.1, 1.2);

    const tgt = p.pos.clone().setY(p.pos.y + 1.6);
    this.target.x = damp(this.target.x, tgt.x, 25, dt);
    this.target.y = damp(this.target.y, tgt.y, 12, dt);
    this.target.z = damp(this.target.z, tgt.z, 25, dt);
    if (this.target.distanceTo(tgt) > 6) this.target.copy(tgt);

    const cp = Math.cos(this.pitch);
    this.look.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const speed = p.speed;
    const want = 5.2 + clamp((speed - 8) * 0.09, 0, 4) + (p.state === 'swing' ? 1.2 : 0);
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const offset = this.look.clone().multiplyScalar(-want).addScaledVector(right, -0.6);
    const dir = offset.clone().normalize();
    const hit = g.world.raycast(this.target, dir, want + 0.5, ['curb']);
    let d = want;
    if (hit) d = Math.max(0.8, hit.dist - 0.4);
    this.dist = d < this.dist ? d : damp(this.dist, d, 4, dt);
    cam.position.copy(this.target).addScaledVector(dir, this.dist);
    if (cam.position.y < 0.4) cam.position.y = 0.4;

    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 1.5);
    if (this.shakeAmt > 0) cam.position.add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(this.shakeAmt * 0.6));
    cam.lookAt(this.target.clone().addScaledVector(this.look, 20));
    const fov = 68 + clamp((speed - 12) * 0.55, 0, 24);
    cam.fov = damp(cam.fov, fov, 4, dt);
    cam.updateProjectionMatrix();
  }
}

class Game {
  constructor() {
    this.canvas = $('game');
    this.listeners = {};
    this.time = 0;
    this.timeScale = 1;
    this.hitStopT = 0;
    this.slowT = 0;
    this.paused = true;
    this.started = false;
    this.cutscene = false;
    const phone = matchMedia('(pointer: coarse)').matches;
    this.settings = { dayLen: 12, weather: 'auto', quality: phone ? 'low' : 'high', sens: 1, volume: 0.6, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, 5000);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.5, 0.88);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.input = new Input(this.canvas);
    this.touch = new TouchControls(this);
    this.audio = new AudioFX();
    this.world = new World(this.scene);
    this.sky = new Sky(this.scene);
    this.weather = new Weather(this.scene, this.audio);
    this.weather.onChange = (name) => this.ui?.prompt(`Weather: ${name}`, 3);
    this.weather.onStrike = () => this.emit('thunder');
    this.cam = new CameraRig(this);
    const start = this.world.nearestRoof(new THREE.Vector3(-40, 0, -120));
    this.player = new Player(this, start);
    this.npcs = new NPCManager(this);
    this.traffic = new Traffic(this);
    this.crime = new CrimeManager(this);
    this.story = new Story(this);
    this.ui = new UI(this);
    this.cam.target.copy(this.player.pos);

    this.applySettings();
    this.bindMenus();
    addEventListener('resize', () => this.resize());
    this.resize();
    this.input.onLockChange = (locked) => { if (!locked && this.started && !this.paused) this.pause(true); };

    this.clock = new THREE.Clock();
    this.lastFrameAt = performance.now();
    this.startBackgroundTicker();
    $('loading').classList.add('hidden');
    if (localStorage.getItem(SAVE_KEY)) $('btnContinue').classList.remove('hidden');
    this.renderer.setAnimationLoop(() => this.frame());
  }

  players() {
    const r = this.net?.remote;
    return r && r.hasState ? [this.player, r] : [this.player];
  }

  on(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name, data) { for (const fn of this.listeners[name] || []) fn(data); }

  hitStop(t) { this.hitStopT = Math.max(this.hitStopT, t); }
  slowMo(t) { this.slowT = Math.max(this.slowT, t); }

  resize() {
    const pr = this.settings.quality === 'low' ? 1 : Math.min(devicePixelRatio, 1.5);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  applySettings() {
    const s = this.settings;
    this.sky.dayLength = Number(s.dayLen);
    if (this.story.free || !this.started) this.weather.setMode(s.weather);
    this.sky.light.castShadow = s.quality !== 'low';
    this.useBloom = s.quality === 'high';
    this.audio.setVolume(Number(s.volume));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    this.resize();
  }

  bindMenus() {
    const s = this.settings;
    const time = $('setTime'), timeVal = $('setTimeVal');
    $('setDayLen').value = String(s.dayLen);
    $('setWeather').value = s.weather;
    $('setQuality').value = s.quality;
    $('setSens').value = s.sens;
    $('setVol').value = s.volume;
    const hostOnly = () => {
      if (!this.net?.isGuest) return false;
      this.ui.prompt('The host controls time and weather in co-op', 2.5);
      return true;
    };
    time.addEventListener('input', () => { if (hostOnly()) return; this.sky.time = Number(time.value); timeVal.textContent = this.sky.hourString; });
    $('setDayLen').addEventListener('change', (e) => { if (hostOnly()) return; s.dayLen = Number(e.target.value); this.applySettings(); });
    $('setWeather').addEventListener('change', (e) => { if (hostOnly()) return; s.weather = e.target.value; this.weather.setMode(s.weather); this.applySettings(); });
    $('setQuality').addEventListener('change', (e) => { s.quality = e.target.value; this.applySettings(); });
    $('setSens').addEventListener('input', (e) => { s.sens = Number(e.target.value); this.applySettings(); });
    $('setVol').addEventListener('input', (e) => { s.volume = Number(e.target.value); this.applySettings(); });

    const savedGame = () => JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    $('btnNew').onclick = () => { localStorage.removeItem(SAVE_KEY); this.startGame(null, 'story'); };
    $('btnContinue').onclick = () => this.startGame(savedGame(), 'story');
    $('btnFree').onclick = () => this.startGame(savedGame(), 'free');

    const status = (msg) => { $('coopStatus').textContent = msg; };
    $('btnCoop').onclick = () => { $('title').classList.add('hidden'); $('coop').classList.remove('hidden'); status(''); $('joinCode').focus(); };
    $('btnCoopBack').onclick = () => {
      this.net?.peer?.destroy();
      this.net = null;
      $('coop').classList.add('hidden'); $('title').classList.remove('hidden');
    };
    $('btnHost').onclick = () => {
      if (!window.Peer) { status('Networking library failed to load'); return; }
      this.net = new Net(this);
      this.net.host((msg) => {
        status(msg);
        if (msg.startsWith('Network')) this.ui.notify('CO-OP ERROR', `${msg}. Check your internet connection.`);
      });
      $('coop').classList.add('hidden');
      this.startGame(savedGame(), 'coop');
    };
    const join = () => {
      const code = $('joinCode').value.trim().toUpperCase();
      if (code.length !== 5) { status('Enter the 5-letter room code from the host'); return; }
      if (!window.Peer) { status('Networking library failed to load'); return; }
      this.net?.peer?.destroy();
      this.net = new Net(this);
      this.net.join(code, status, () => {
        $('coop').classList.add('hidden');
        this.startGame(savedGame(), 'coop');
        this.net.becomeClient();
      });
    };
    $('btnJoin').onclick = join;
    $('joinCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); e.stopPropagation(); });
    const showControls = (from) => { this.controlsFrom = from; $(from).classList.add('hidden'); $('controls').classList.remove('hidden'); };
    $('btnControls').onclick = () => showControls('title');
    $('btnControls2').onclick = () => showControls('pause');
    $('btnBack').onclick = () => { $('controls').classList.add('hidden'); $(this.controlsFrom).classList.remove('hidden'); };
    $('btnResume').onclick = () => this.pause(false);
    $('btnReset').onclick = () => { if (confirm('Erase your save and restart?')) { localStorage.removeItem(SAVE_KEY); location.reload(); } };
  }

  // mode: 'story' | 'free' | 'coop'
  startGame(save, mode = 'story') {
    if (this.started) return;
    document.activeElement?.blur?.();
    if (this.touch.active) {
      document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
    }
    this.audio.init();
    if (save) {
      const p = this.player;
      p.level = save.level || 1; p.xp = save.xp || 0; p.maxHp = 100 + (p.level - 1) * 12; p.hp = p.maxHp;
      this.crime.load(save.crime);
      this.story.load(save.story);
      if (save.time !== undefined) this.sky.time = save.time;
    }
    $('title').classList.add('hidden');
    this.ui.show(true);
    this.started = true;
    this.coop = mode === 'coop';
    if (mode === 'free') this.story.skipToFree();
    else if (mode === 'coop') {
      this.player.symbioteUnlocked = !!this.story.symbioteFinal;
      this.story.enterFree();
      this.ui.setObjective('Co-op Free Roam', 'Team up and stop crimes across the city');
    } else this.story.begin();
    this.pause(false);
  }

  save() {
    if (!this.started) return;
    const p = this.player;
    const prev = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      level: p.level,
      xp: p.xp,
      // Co-op runs in free roam and mirrors the host's city, so it must not overwrite solo story or crime progress.
      crime: this.net?.isGuest ? prev?.crime ?? null : this.crime.serialize(),
      story: this.coop ? prev?.story ?? null : this.story.serialize(),
      time: this.sky.time,
    }));
  }

  pause(on) {
    this.paused = on;
    $('pause').classList.toggle('hidden', !on);
    if (on) {
      $('setTime').value = this.sky.time;
      $('setTimeVal').textContent = this.sky.hourString;
      $('setWeather').value = this.weather.mode;
      document.exitPointerLock?.();
    } else {
      if (!this.touch.active) this.canvas.requestPointerLock?.();
      this.clock.getDelta();
    }
  }

  onPlayerDown() {
    this.ui.notify('YOU WERE KNOCKED OUT', 'Respawning on a nearby rooftop');
    const spot = this.world.nearestRoof(this.player.pos.clone().add(new THREE.Vector3(30, 0, 30)));
    this.player.respawn(spot);
    for (const e of this.npcs.enemies) if (!e.isBoss) e.alerted = false;
  }

  // Browsers stop animation frames for hidden tabs, but worker timers keep firing. During co-op this keeps
  // the simulation and network sync alive (without rendering) so the partner's game never freezes.
  startBackgroundTicker() {
    const src = 'setInterval(() => postMessage(0), 50);';
    const worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = () => {
      if (!this.started || !this.net?.connected || performance.now() - this.lastFrameAt < 250) return;
      this.input.enabled = false;
      this.update(Math.min(this.clock.getDelta(), 0.1));
      this.input.endFrame();
    };
  }

  frame() {
    this.lastFrameAt = performance.now();
    const raw = Math.min(this.clock.getDelta(), 0.05);
    // In co-op the world keeps running while the menu is open, since the partner is still playing.
    const live = this.started && (!this.paused || this.net?.connected);
    this.input.enabled = !this.paused;
    if (live) this.update(raw);
    else if (!this.started) {
      // Title screen: slow orbit around the skyline.
      this.time += raw;
      const t = this.time * 0.05;
      const tw = this.world.landmarks.tower;
      this.camera.position.set(tw.x + Math.cos(t) * 260, 140, tw.z + Math.sin(t) * 260);
      this.camera.lookAt(tw.x, 120, tw.z);
      this.sky.update(raw, this.time, this.weather, this.camera.position, this.camera.position);
      this.weather.update(raw, this.sky, this.camera.position, new THREE.Vector3());
      this.world.update(raw, this.time, this.sky.night, this.weather.wet, this.weather.snowCover);
      this.traffic.update(raw, this.sky.night);
    }
    this.touch.update();
    this.render();
    this.input.endFrame();
  }

  update(raw) {
    if ((this.input.hit('Escape') || this.input.hit('KeyP')) && !this.paused) { this.pause(true); return; }
    if (this.input.hit('KeyM')) this.ui.toggleMap();
    if (this.input.hit('KeyG')) this.story.summonAlly();

    let scale = 1;
    if (this.hitStopT > 0) { this.hitStopT -= raw; scale = 0.05; }
    else if (this.slowT > 0) { this.slowT -= raw; scale = 0.35; }
    const dt = raw * scale;
    this.time += dt;

    const prevPos = this.camera.position.clone();
    this.player.update(dt);
    this.net?.update(raw);
    this.npcs.update(dt);
    this.npcs.ensureCivilians(this.settings.quality === 'low' ? 18 : 36);
    this.traffic.update(dt, this.sky.night);
    this.crime.update(dt);
    this.story.update(dt);
    this.cam.update(raw);

    const camVel = this.camera.position.clone().sub(prevPos).divideScalar(Math.max(raw, 1e-4));
    this.sky.update(dt, this.time, this.weather, this.player.pos, this.camera.position);
    this.weather.update(raw, this.sky, this.camera.position, camVel);
    this.world.update(dt, this.time, this.sky.night, this.weather.wet, this.weather.snowCover);

    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const hit = this.world.raycast(this.camera.position.clone().addScaledVector(dir, this.cam.dist), dir, 170, ['curb']);
    this.zipAvailable = !!(hit && hit.box);

    this.ui.update(raw);
    const sp = this.player.speed;
    this.audio.setAmbience(this.weather.v.rain, clamp((sp - 10) / 40, 0, 1) + this.weather.v.wind * 0.15, 1 - clamp(this.player.pos.y / 150, 0, 1));
    this.bloom.strength = 0.2 + this.sky.night * 0.35;

    this.saveT = (this.saveT || 0) + raw;
    if (this.saveT > 20) { this.saveT = 0; this.save(); }
  }

  render() {
    if (this.useBloom) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}

window.game = new Game();
