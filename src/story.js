import * as THREE from 'three';
import { rand } from './utils.js';

const L = (who, text) => [who, text];

function chapters(game) {
  const lm = game.world.landmarks;
  const towerTop = () => lm.tower.clone();
  return [
    {
      title: 'Chapter 1 · Something From Above',
      steps: [
        { type: 'env', hour: 21.3, weather: 'clear' },
        { type: 'dialogue', lines: [
          L('Peter Parker', "Another night in New York. MJ's opening night went great, and the city actually likes Spider-Man for once."),
          L('Peter Parker', "Let's stretch the legs. Hold SPACE in the air to swing, E to zip to a point, and just run into a wall to crawl up it."),
        ] },
        { type: 'goto', text: 'Reach the top of Midtown Tower', pos: towerTop, radius: 30, needHeight: true },
        { type: 'dialogue', lines: [L('Peter Parker', 'Best view in the city. Wait... is that a shooting star? It is getting really close.')] },
        { type: 'meteor' },
        { type: 'dialogue', lines: [L('Peter Parker', 'It hit the park! I need to get down there before anyone gets hurt.')] },
        { type: 'goto', text: 'Investigate the crash site in the park', pos: () => lm.park.clone(), radius: 22 },
        { type: 'dialogue', lines: [L('Thug', "Finders keepers, bug! This space rock's worth a fortune."), L('Peter Parker', "Pretty sure that's not how meteors work.")] },
        { type: 'fight', text: 'Defeat the scavengers', squad: [['thug', 4], ['gunner', 1]], at: () => lm.park.clone() },
        { type: 'dialogue', lines: [
          L('Peter Parker', "There's black goo all over the crater. It's... moving? Gross."),
          L('Peter Parker', "I'll bring a sample to Dr. Connors in the morning. It's probably nothing."),
        ] },
      ],
    },
    {
      title: 'Chapter 2 · Sand Storm',
      steps: [
        { type: 'env', hour: 13, weather: 'cloudy' },
        { type: 'dialogue', lines: [L('Police Scanner', 'All units, all units: armored car robbery in progress at First National Bank, Financial District!'), L('Peter Parker', 'Guess the lab can wait.')] },
        { type: 'goto', text: 'Get to First National Bank', pos: () => lm.bank.clone(), radius: 30 },
        { type: 'dialogue', lines: [
          L('Flint Marko', "I'm not a bad person, kid. I just had bad luck. My daughter needs this money."),
          L('Peter Parker', 'Then let me help you some other way. Put the money down.'),
          L('Flint Marko', "Too late for that. The accident changed me. I'm SAND now!"),
        ] },
        { type: 'boss', kind: 'sandman', text: 'Defeat Sandman', at: () => lm.bank.clone(), hint: 'Tip: Sandman turns to mud in the rain. Weather can be changed from the pause menu (Esc).' },
        { type: 'dialogue', lines: [
          L('Peter Parker', 'He just... blew away into the storm drains. This guy is going to be a problem.'),
          L('???', 'Nice moves, Spidey. Bit flashy.'),
          L('Ghost-Spider', "Gwen Stacy. Not from around here: different universe, long story. Something that fell from the sky last night is ripping holes between worlds."),
          L('Ghost-Spider', "I'll stick around. Press G if you need backup."),
        ] },
        { type: 'ally', key: 'gwen' },
      ],
    },
    {
      title: 'Chapter 3 · Back in Black',
      steps: [
        { type: 'env', hour: 23.2, weather: 'rain' },
        { type: 'symbiote' },
        { type: 'dialogue', lines: [
          L('Peter Parker', "Ugh, where am I? A rooftop? And what am I wearing?! It's black..."),
          L('Peter Parker', "I feel stronger. Faster. Like I could take on the whole city. Press B to switch suits? Why would I ever take this off?"),
        ] },
        { type: 'crimes', count: 3, text: 'Stop crimes in the city' },
        { type: 'dialogue', lines: [
          L('Ghost-Spider', "Peter, you put that guy through a wall. That's not you."),
          L('Peter Parker', "They had it coming. Relax, Gwen. I've never felt better."),
          L('Ghost-Spider', "That's exactly what scares me."),
        ] },
      ],
    },
    {
      title: 'Chapter 4 · The New Goblin',
      steps: [
        { type: 'env', hour: 18.4, weather: 'clear' },
        { type: 'dialogue', lines: [
          L('Harry Osborn', 'PETER! You killed my father, and now you strut around in that new suit like a hero?'),
          L('Peter Parker', "Harry, it's not what you think. Please, don't do this."),
          L('Harry Osborn', 'Fly with me, old friend!'),
        ] },
        { type: 'boss', kind: 'goblin', text: 'Defeat the New Goblin', at: () => game.player.pos.clone().add(new THREE.Vector3(25, 14, 0)), hint: 'Tip: hit the Goblin with web shots (F) to bring him down, then punch!', ally: 'miles' },
        { type: 'dialogue', lines: [
          L('Miles Morales', "Yo, that was intense. Miles Morales, Brooklyn's Spider-Man... from another Brooklyn."),
          L('Harry Osborn', "This isn't over, Peter..."),
          L('Peter Parker', "I almost didn't hold back. This suit wanted me to finish him."),
        ] },
      ],
    },
    {
      title: 'Chapter 5 · The Bell Tower',
      steps: [
        { type: 'env', hour: 0.6, weather: 'storm' },
        { type: 'dialogue', lines: [
          L('Spider-Man 2099', 'Miguel O\'Hara, Spider-Man of 2099. That suit is an alien symbiote, Parker. It is bonding to you permanently.'),
          L('Spider-Man 2099', 'Symbiotes hate loud sound. Find the loudest place in this city, and do it before the bond completes.'),
          L('Peter Parker', 'The old church. The bell tower.'),
        ] },
        { type: 'ally', key: '2099' },
        { type: 'goto', text: 'Climb the church bell tower', pos: () => lm.church.clone(), radius: 9, needHeight: true },
        { type: 'bell' },
        { type: 'dialogue', lines: [
          L('Peter Parker', 'AAAGH! Get... OFF... ME!'),
          L('Peter Parker', "It's gone. It fell down into the church."),
          L('Eddie Brock', "Peter Parker ruined my life. You want him too? Then let's... share."),
          L('Venom', 'WE... ARE... VENOM.'),
        ] },
      ],
    },
    {
      title: 'Chapter 6 · We Are Venom',
      steps: [
        { type: 'env', hour: 1.5, weather: 'storm' },
        { type: 'dialogue', lines: [
          L('Mary Jane', 'Peter! Help! They took me to the top of the Midtown Tower!'),
          L('Venom', "Come and get her, Parker. Bring your little spider friends. We'll eat them too."),
          L('Miles Morales', 'All of us, together. Let\'s go.'),
        ] },
        { type: 'ally', key: 'gwen' }, { type: 'ally', key: 'miles' }, { type: 'ally', key: '2099' },
        { type: 'goto', text: 'Get to Midtown Tower', pos: () => towerTop().setY(0).add(new THREE.Vector3(0, 0, -40)), radius: 30 },
        { type: 'fight', text: "Defeat Venom's symbiote-crazed gang", squad: [['thug', 5], ['gunner', 2], ['brute', 2]], at: () => towerTop().setY(0).add(new THREE.Vector3(0, 0, -40)) },
        { type: 'goto', text: 'Climb to the top of Midtown Tower', pos: towerTop, radius: 16, needHeight: true },
        { type: 'boss', kind: 'venom', text: 'Defeat Venom', at: () => towerTop().add(new THREE.Vector3(6, 0, 6)), hint: 'Tip: Thunder stuns the symbiote. Keep the storm going and strike when lightning hits!' },
        { type: 'dialogue', lines: [
          L('Peter Parker', "Eddie, let it go! It's using you, just like it used me!"),
          L('Eddie Brock', "I... I don't want to be alone..."),
          L('Flint Marko', '(drifting in on the wind) I never meant for any of this, Peter. Forgive me?'),
          L('Peter Parker', 'I forgive you, Flint. Go see your daughter.'),
          L('Ghost-Spider', 'The rifts are closing. We have to head home.'),
          L('Spider-Man 2099', "You did good, Parker. If the multiverse needs you, we'll call."),
          L('Miles Morales', "And if you need us, just press G. We'll hear it. Somehow."),
          L('Peter Parker', 'Whatever comes, whatever battle we have raging inside us, we always have a choice.'),
        ] },
        { type: 'finale' },
      ],
    },
  ];
}

export class Story {
  constructor(game) {
    this.game = game;
    this.chapters = chapters(game);
    this.chapter = 0;
    this.step = 0;
    this.free = false;
    this.cur = null;
    this.unlockedAllies = [];
    this.objectivePos = null;
    this.boss = null;
    this.waiting = false;
    this.crimeCount = 0;
    this.symbioteFinal = false;
    game.on('crimeStopped', () => { if (this.cur?.type === 'crimes') this.crimeCount++; });
  }

  get blocksCrime() { return !this.free && this.cur?.type !== 'crimes'; }

  serialize() { return { chapter: this.chapter, free: this.free, allies: this.unlockedAllies, symbioteFinal: this.symbioteFinal }; }

  load(d) {
    if (!d) return;
    this.chapter = d.chapter || 0;
    this.free = !!d.free;
    this.unlockedAllies = d.allies || [];
    this.symbioteFinal = !!d.symbioteFinal;
  }

  begin() {
    const g = this.game;
    if (this.chapter >= 2 && !this.free) g.player.symbioteUnlocked = this.chapter < 4 || this.symbioteFinal;
    if (this.symbioteFinal) g.player.symbioteUnlocked = true;
    if (this.free || this.chapter >= this.chapters.length) { this.enterFree(); return; }
    this.step = 0;
    this.startStep();
  }

  skipToFree() {
    this.free = true;
    this.unlockedAllies = ['gwen', 'miles', '2099'];
    this.symbioteFinal = true;
    this.game.player.symbioteUnlocked = true;
    this.enterFree();
  }

  enterFree() {
    this.free = true;
    this.cur = null;
    this.game.ui.closeDialogue();
    this.objectivePos = null;
    this.game.ui.setObjective('Free Roam', 'Patrol the city and stop crimes in every district');
    this.game.weather.setMode(this.game.settings.weather);
  }

  get chapterData() { return this.chapters[this.chapter]; }

  startStep() {
    const g = this.game;
    const ch = this.chapterData;
    const s = ch.steps[this.step];
    this.cur = s;
    this.objectivePos = null;
    this.waiting = false;
    if (this.step === 0) {
      g.ui.notify(ch.title.split(' · ')[1].toUpperCase(), ch.title.split(' · ')[0]);
      g.save();
    }
    g.ui.setObjective(ch.title, s.text || '');

    switch (s.type) {
      case 'env':
        g.sky.time = s.hour;
        g.weather.setInstant(s.weather);
        this.next();
        break;
      case 'dialogue':
        this.waiting = true;
        g.ui.dialogue(s.lines, () => this.next());
        break;
      case 'goto':
        this.objectivePos = s.pos();
        break;
      case 'fight': {
        const at = s.at();
        this.objectivePos = at;
        this.tag = `story${this.chapter}_${this.step}`;
        for (const [kind, n] of s.squad) for (let i = 0; i < n; i++) {
          g.npcs.spawnEnemy(kind, at.clone().add(new THREE.Vector3(rand(-8, 8), 0, rand(-8, 8))), this.tag, { difficulty: 1 + this.chapter * 0.15, aggro: 60 });
        }
        break;
      }
      case 'boss': {
        const at = s.at();
        this.tag = `boss${this.chapter}`;
        this.boss = g.npcs.spawnBoss(s.kind, at, this.tag);
        this.objectivePos = at;
        g.ui.bossBar(this.boss);
        if (s.hint) g.ui.prompt(s.hint, 7);
        if (s.ally) { setTimeout(() => this.addAlly(s.ally), 6000); }
        break;
      }
      case 'crimes':
        this.crimeCount = 0;
        g.crime.timer = 4;
        break;
      case 'ally':
        this.addAlly(s.key);
        this.next();
        break;
      case 'meteor':
        this.waiting = true;
        this.meteor(() => this.next());
        break;
      case 'symbiote':
        g.player.symbioteUnlocked = true;
        g.player.setSuit('symbiote');
        this.next();
        break;
      case 'bell':
        g.audio.bell();
        g.ui.flash(1);
        g.cam.shake(0.8);
        g.player.setSuit('spider');
        g.player.symbioteUnlocked = false;
        this.bellT = 4;
        this.waiting = true;
        setTimeout(() => this.next(), 2500);
        break;
      case 'finale':
        this.symbioteFinal = true;
        g.player.symbioteUnlocked = true;
        g.npcs.dismissAllies();
        g.ui.notify('THE END', 'Free roam unlocked. The Symbiote suit is yours (press B).');
        g.audio.success();
        this.chapter = this.chapters.length;
        this.enterFree();
        g.save();
        break;
    }
  }

  addAlly(key) {
    if (!this.unlockedAllies.includes(key)) this.unlockedAllies.push(key);
    const a = this.game.npcs.addAlly(key, this.free ? 45 : Infinity);
    this.game.ui.prompt(`${a.def.name} joins the fight!`, 3);
  }

  summonAlly() {
    if (!this.unlockedAllies.length) { this.game.ui.prompt('No Spider allies yet', 2); return; }
    const now = this.game.time;
    if (this.summonReady && now < this.summonReady) { this.game.ui.prompt(`Allies busy for ${Math.ceil(this.summonReady - now)}s`, 1.5); return; }
    this.summonIdx = ((this.summonIdx ?? -1) + 1) % this.unlockedAllies.length;
    const key = this.unlockedAllies[this.summonIdx];
    const a = this.game.npcs.addAlly(key, 45);
    this.game.ui.prompt(`${a.def.name} is on the way!`, 2.5);
    this.summonReady = now + 50;
  }

  next() {
    if (this.free) return;
    this.step++;
    if (this.step >= this.chapterData.steps.length) {
      this.chapter++;
      this.game.npcs.dismissAllies();
      this.game.save();
      if (this.chapter >= this.chapters.length) { this.enterFree(); return; }
      this.step = 0;
    }
    this.startStep();
  }

  meteor(done) {
    const g = this.game;
    const park = g.world.landmarks.park;
    const start = park.clone().add(new THREE.Vector3(500, 600, -350));
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(3, 1), new THREE.MeshBasicMaterial({ color: 0xffa040 }));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(7, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff5500, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
    rock.add(glow);
    g.scene.add(rock);
    const dur = 3.5;
    let t = 0;
    this.anim = (dt) => {
      t += dt;
      const k = Math.min(1, t / dur);
      rock.position.lerpVectors(start, park, k * k);
      rock.rotation.x += dt * 3;
      if (k >= 1) {
        this.anim = null;
        rock.removeFromParent();
        g.npcs.explosion(park.clone(), 18);
        g.cam.shake(0.6);
        g.ui.flash(0.7);
        const crater = new THREE.Mesh(new THREE.CircleGeometry(9, 24), new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 1 }));
        crater.rotation.x = -Math.PI / 2; crater.position.copy(park).setY(0.3);
        const goo = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 12), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.1, metalness: 0.6 }));
        goo.position.copy(park).setY(0.9);
        g.scene.add(crater, goo);
        this.goo = goo;
        done();
      }
    };
  }

  update(dt) {
    if (this.anim) this.anim(dt);
    if (this.goo) { const s = 1 + Math.sin(this.game.time * 3) * 0.15; this.goo.scale.set(s, 2 - s, s); }
    if (this.free || !this.cur || this.waiting) return;
    const g = this.game, s = this.cur, p = g.player.pos;
    switch (s.type) {
      case 'goto': {
        const d = Math.hypot(p.x - this.objectivePos.x, p.z - this.objectivePos.z);
        const okH = !s.needHeight || p.y > this.objectivePos.y - 4;
        g.ui.setObjectiveSub(`${Math.round(d)}m`);
        if (d < s.radius && okH) this.next();
        break;
      }
      case 'fight': {
        const left = g.npcs.activeByTag(this.tag).length;
        g.ui.setObjectiveSub(`${left} remaining`);
        if (left === 0) { g.audio.success(); this.next(); }
        break;
      }
      case 'boss':
        if (this.boss.dead) {
          g.ui.bossBar(null);
          g.ui.notify(`${this.boss.bossName} DEFEATED`, '');
          g.audio.success();
          const b = this.boss;
          setTimeout(() => g.npcs.clearTag(b.tag), 4000);
          this.boss = null;
          this.next();
        }
        break;
      case 'crimes':
        g.ui.setObjectiveSub(`${this.crimeCount} / ${s.count}`);
        if (this.crimeCount >= s.count) this.next();
        break;
    }
  }
}
