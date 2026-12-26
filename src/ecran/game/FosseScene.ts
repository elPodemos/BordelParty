// « La Fosse » : une manche de 3 minutes puis mort subite. Le dernier debout gagne.
// L'écran fait autorité : il lit les manettes, simule tout et prévient le réseau des morts et de la fin.
import Phaser from 'phaser';
import type { HostNet, HostPlayer } from '../../shared/net/host';
import { BTN, PLAYER_COLORS, type DeathCause, type RoundResult } from '../../shared/protocol';
import { type Part, partDataUrl } from '../../shared/art/character';
import { Rig, type RigInput, rigTextures } from './rig';
import { Fx } from './fx';
import { Lighting, type LightSource, quality } from './lighting';
import { Ambience } from './ambience';
import { CENTER, DEPTH, STEP, VIEW_H, VIEW_W, WORLD_H, WORLD_TOP, WORLD_W, floorDist, groundAt, isFloor } from './geometry';
import { Stage } from './stage';
import { SAW_LANES } from './hazards';
import type { Fighter, KillInfo } from './fighter';
import { Gore } from './gore';
import { Hazards } from './hazards';
import { Hud, type HudScene } from './hud';
import { type Line, type LineKind, deathLine, line, streakLine, winLine } from './lines';
import { ArenaEvents } from './events';
import { Armory, type Combat, WEAPONS, type WeaponId, weaponTexture } from './weapons';
import { audio, type Sfx } from '../audio/engine';
import { type Cry, voice } from '../audio/voice';

export { VIEW_W, VIEW_H };

const SPRITE_SCALE = 0.62;
const SPEED = 300;
const DASH_SPEED = 950;
const DASH_CD = 0.7;
const JUMP_SPEED = 560;
const GRAVITY = 1700;
const PUNCH_CD = 0.35;
const ROUND_TIME = 180;
const INTRO = 2.1;          // « 3, 2, 1 » puis « BASTON ! »
const FALL_TIME = 0.9;
const RESCUE_TIME = 0.32;   // temps pour se rattraper d'un saut en tombant
const KB_GROW = 150;        // dégâts qui doublent la projection
const END_SLOW = 1.1, END_SHOW = 2.6; // ralenti, puis danse du vainqueur
const GHOST_DELAY = 1.0;
const GHOST_CD = 1.4;
const HOLD_Z = 78;
const PARTS: Part[] = ['head', 'torso', 'arm', 'legs'];
const FD = "'Reggae One', sans-serif";
const PLAYER_COLOR_HEX = PLAYER_COLORS.map((c) => parseInt(c.slice(1), 16));
const FB = "'Zen Maru Gothic', sans-serif";

const partKey = (p: { color: number; acc: string }, part: Part) => `p${p.color}-${p.acc}-${part}`;

export class FosseScene extends Phaser.Scene implements Combat {
  private round = -1;
  private order: Fighter[] = [];
  private byPid = new Map<string, Fighter>();
  private deaths: Fighter[] = [];
  gore!: Gore;
  private fx!: Fx;
  private lighting!: Lighting;
  private ambience!: Ambience;
  private dynLights: LightSource[] = [];
  private trailT = new Map<string, number>();
  private prevPunch = new Map<string, number>();
  private frameDt = 1 / 60;
  private armory!: Armory;
  private arenaEvents!: ArenaEvents;
  private stage!: Stage;
  private lastBig = '';
  private quietT = 0;       // temps sans coup ni mort : le commentateur s'impatiente
  private said30 = false;
  private hazards!: Hazards;
  private hud!: Hud;
  private ready = false;
  private introT = 0;
  private matchT = 0;
  private hitStop = 0;
  private endT = -1;        // ralenti de fin ; -1 tant que la manche continue
  private sent = false;
  private onTexture?: (key: string) => void;

  clock = 0;
  sudden = false;

  constructor(private net: HostNet) { super({ key: 'fosse', active: true }); }

  get fighters(): Iterable<Fighter> { return this.order; }

  /* ------------------------------------------------------------ mise en place */

  create(): void {
    this.round = this.net.roundId;
    this.order.length = 0; // même tableau : les événements d’arène le lisent
    this.byPid.clear();
    this.deaths = [];
    this.ready = false;
    this.introT = 0;
    this.matchT = 0;
    this.hitStop = 0;
    this.endT = -1;
    this.sent = false;
    this.clock = 0;
    this.sudden = false;
    this.quietT = 0;
    this.said30 = false;

    // pour les tests automatiques, en développement seulement
    if (import.meta.env.DEV) (window as unknown as { __fosse?: FosseScene }).__fosse = this;

    // l'interface vit dans sa propre scène (pas de zoom) : on la vide à chaque manche
    const hudScene = this.scene.get('hud') as HudScene;
    hudScene.tweens.killAll();
    hudScene.children.removeAll(true);
    hudScene.vignette();

    this.stage = new Stage(this);
    this.gore = new Gore(this);
    this.fx = new Fx(this);
    this.hazards = new Hazards(this, this.stage);
    this.hud = new Hud(hudScene);
    this.armory = new Armory(this);
    this.arenaEvents = new ArenaEvents(this, hudScene);
    this.ambience = new Ambience(this, quality.high);
    const cam = this.cameras.main;
    this.lighting = new Lighting(hudScene, cam);
    this.lighting.statics.push(...this.stage.lightSources);
    // style « anime lumineux » : couleurs plus vives et plus contrastées
    cam.postFX.clear();
    if (quality.high) {
      const cm = cam.postFX.addColorMatrix();
      cm.saturate(0.3);
      cm.contrast(0.12, true);
    }
    cam.setBounds(0, WORLD_TOP, WORLD_W, WORLD_H - WORLD_TOP);
    cam.setZoom(this.fitZoom());
    cam.centerOn(WORLD_W / 2, (WORLD_H + WORLD_TOP) / 2);
    this.lastBig = '';
    this.hud.setTimer(ROUND_TIME, false);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      audio.stopLoops();
      if (this.onTexture) this.textures.off(Phaser.Textures.Events.ADD, this.onTexture);
      this.onTexture = undefined;
    });

    let players = [...this.net.players.values()].filter((p) => p.connected);
    if (!players.length) players = [...this.net.players.values()];
    this.loadTextures(players);
  }

  /** Les textures des joueurs sont générées en SVG ; Phaser les décode en arrière-plan. */
  private loadTextures(players: HostPlayer[]): void {
    const need = new Map<string, string>();
    for (const p of players) {
      for (const [k, url] of rigTextures(p.color, p.acc)) if (!this.textures.exists(k)) need.set(k, url);
      for (const part of PARTS) {
        const k = partKey(p, part);
        if (!this.textures.exists(k)) need.set(k, partDataUrl(part, p.color, p.acc));
      }
    }
    const done = () => { this.spawnAll(players); this.ready = true; };
    if (!need.size) { done(); return; }
    let left = need.size;
    this.onTexture = (key: string) => {
      if (!need.has(key)) return;
      if (--left === 0) {
        this.textures.off(Phaser.Textures.Events.ADD, this.onTexture!);
        this.onTexture = undefined;
        done();
      }
    };
    this.textures.on(Phaser.Textures.Events.ADD, this.onTexture);
    for (const [k, url] of need) this.textures.addBase64(k, url);
  }

  private spawnAll(players: HostPlayer[]): void {
    const n = players.length;
    voice.prepare(players);
    players.forEach((p, i) => {
      const a = (i / Math.max(n, 1)) * Math.PI * 2 + Math.PI / 2;
      const r = n === 1 ? 0 : 1;
      const pos = { x: CENTER.x + Math.cos(a) * 420 * r, y: CENTER.y + Math.sin(a) * 230 * r };
      // jamais sur un rail de scie
      for (const lane of SAW_LANES) if (Math.abs(pos.y - lane) < 60) pos.y = lane + (pos.y < lane ? -60 : 60);
      this.net.setGhost(p.pid, false);
      const f = this.makeFighter(p, pos.x, pos.y);
      f.facing = pos.x > CENTER.x ? -1 : 1;
      this.order.push(f);
      this.byPid.set(p.pid, f);
    });
  }

  private makeFighter(p: HostPlayer, x: number, y: number): Fighter {
    const shadow = this.add.ellipse(0, 0, 70, 18, 0x000000, 0.35);
    const veil = this.add.graphics();
    const rig = new Rig(this, p, SPRITE_SCALE);
    // contour lumineux à la couleur du joueur (lisible dans la nuit, très « anime »)
    if (quality.high) rig.body.postFX.addGlow(PLAYER_COLOR_HEX[p.color] ?? 0xffffff, 3, 0, false, 0.1, 6);
    const label = this.add.text(0, -112, p.name, { fontFamily: FB, fontSize: '20px', fontStyle: 'bold', color: PLAYER_COLORS[p.color] })
      .setOrigin(0.5, 1).setStroke('#141a3a', 6);
    const root = this.add.container(x, y, [shadow, veil, rig.body, label]).setDepth(DEPTH.actors + y);
    return {
      pid: p.pid, name: p.name, color: p.color, acc: p.acc, state: 'alive',
      x, y, z: 0, vz: 0, kvx: 0, kvy: 0, facing: 1, prevB: 0,
      dmg: 0, stun: 0, dashCd: 0, punchCd: 0, punchT: 0, walkT: 0, dashHit: new Set(), airJump: true, lastKill: -99, streak: 0, lastHit: null,
      holding: null, heldBy: null, grabT: 0, escape: 0,
      fallT: 0, fallCause: 'chute', fallHole: false,
      deadT: 0, diedAt: 0, cause: null, kills: 0, ghostCd: 0, flash: 0,
      weapon: null, ammo: 0, revving: false, weaponCd: 0, burn: 0,
      root, shadow, rig, label, veil,
    };
  }

  /* ------------------------------------------------------------ boucle */

  update(_time: number, deltaMs: number): void {
    if (this.net.roundId !== this.round) { this.scene.restart(); return; }
    if (!this.ready || this.net.phase !== 'playing') return;

    const raw = Math.min(deltaMs / 1000, 1 / 20);
    this.frameDt = raw;
    let dt = this.endT > END_SHOW ? raw * 0.3 : raw;

    if (this.hitStop > 0) {
      this.hitStop -= raw;
      dt = 0;
    }
    this.clock += dt;

    // compte à rebours
    const fighting = this.introT >= INTRO;
    this.introT += raw;
    if (this.introT < INTRO + 0.8) {
      const t = this.introT;
      const big = t < 0.7 ? '3' : t < 1.4 ? '2' : t < INTRO ? '1' : 'BASTON !';
      this.hud.big(big, t < INTRO ? '#ffb347' : '#ff5a36');
      if (big !== this.lastBig) {
        this.lastBig = big;
        if (t < INTRO) this.sfx('beep');
        else { this.sfx('go'); voice.say(line('baston').clips, true); }
      }
    } else this.hud.big(null);
    audio.music(this.sudden ? 'sudden' : fighting ? 'fight' : 'lobby');

    if (fighting && this.endT < 0) {
      this.matchT += dt;
      if (!this.sudden && this.matchT >= ROUND_TIME) this.startSudden();
      this.hud.setTimer(ROUND_TIME - this.matchT, this.sudden);
      if (!this.said30 && !this.sudden && this.matchT > ROUND_TIME - 30) { this.said30 = true; this.comment(line('trente')); }
      this.quietT += dt;
      if (this.quietT > 14 && this.order.length > 1 && voice.quiet) { this.quietT = -6; this.comment(line('calme')); }
    }

    if (dt > 0) {
      for (const f of this.order) this.step(f, dt, fighting);
      this.separate();
      if (fighting) this.hazards.update(dt, this);
      this.armory.update(dt, this, fighting && this.endT < 0, this.clock, this.sudden);
      this.arenaEvents.update(dt, this.eventApi, fighting && this.endT < 0, this.sudden, this.clock);
      this.gore.update(dt);
    }
    for (const f of this.order) this.render(f);
    this.stage.update(raw, this.clock, this.order);
    this.updateLights(raw);
    this.updateCamera(raw);
    this.hud.update(raw, this.order);

    if (fighting) this.checkEnd(raw);
  }

  /** Les lumières qui bougent : joueurs, gens en feu, fantômes, pièges, lanternes célestes. */
  private updateLights(dt: number): void {
    const L = this.dynLights;
    L.length = 0;
    for (const f of this.order) {
      if (f.state === 'alive' || f.state === 'falling') {
        L.push({ x: f.x, y: f.y - f.z - 50, r: f.burn > 0 ? 230 : 120, a: f.burn > 0 ? 1 : 0.5 });
      } else if (f.state === 'ghost') L.push({ x: f.x, y: f.y - f.z - 50, r: 110, a: 0.55 });
    }
    this.hazards.lights(L);
    this.ambience.update(dt, L);
    this.lighting.update(dt, L);
  }

  /** Éclair de lumière (explosions, tirs, feux d'artifice). */
  flash(x: number, y: number, r: number, d = 0.35): void {
    this.lighting.flash(x, y, r, d);
  }

  /** Zoom où le monde remplit tout l'écran (on ne voit jamais au-delà). */
  private fitZoom(): number {
    return Math.max(VIEW_W / WORLD_W, VIEW_H / (WORLD_H - WORLD_TOP));
  }

  /** La caméra cadre les vivants : elle zoome quand ils sont proches, recule quand ils s'éparpillent. */
  private updateCamera(dt: number): void {
    const cam = this.cameras.main;
    // fin de manche : gros plan sur le vainqueur
    const winner = this.endT >= 0 ? this.order.find((f) => f.state === 'alive') : undefined;
    let pts = winner ? [winner] : this.order.filter((f) => f.state === 'alive' || f.state === 'falling');
    if (!pts.length) pts = this.order;
    let x0 = CENTER.x, x1 = CENTER.x, y0 = CENTER.y, y1 = CENTER.y;
    if (pts.length) {
      x0 = Math.min(...pts.map((f) => f.x)); x1 = Math.max(...pts.map((f) => f.x));
      y0 = Math.min(...pts.map((f) => f.y - Math.max(f.z, 0) - 120)); y1 = Math.max(...pts.map((f) => f.y - Math.min(f.z, 0)));
    }
    const intro = this.introT < INTRO;
    const w = Math.max(x1 - x0 + 560, 900), h = Math.max(y1 - y0 + 360, 500);
    let zoom = Phaser.Math.Clamp(Math.min(VIEW_W / w, VIEW_H / h), this.fitZoom(), 1.1);
    if (winner) zoom = 1.75;
    let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (intro && this.introT < 0.9) { zoom = this.fitZoom(); cx = WORLD_W / 2; cy = (WORLD_H + WORLD_TOP) / 2; } // vue d'ensemble au début
    const k = 1 - Math.pow(winner ? 0.03 : 0.08, dt);
    cam.setZoom(cam.zoom + (zoom - cam.zoom) * k);
    const mx = cam.midPoint.x, my = cam.midPoint.y;
    cam.centerOn(mx + (cx - mx) * k, my + (cy - my) * k);
  }

  private startSudden(): void {
    this.sudden = true;
    this.hazards.startSudden();
    this.hud.announce('MORT SUBITE');
    this.comment(line('subite'), true);
    this.sfx('sudden');
    this.shake(0.008, 400);
  }

  private checkEnd(raw: number): void {
    if (this.endT < 0) {
      if (this.order.some((f) => f.state === 'falling')) return;
      const alive = this.order.filter((f) => f.state === 'alive');
      const solo = this.order.length < 2;
      if (alive.length > (solo ? 0 : 1)) return;
      this.endT = END_SLOW + END_SHOW;
      const w = alive[0];
      if (w) {
        w.burn = 0;
        this.comment(winLine(w), true);
        this.time.delayedCall(END_SLOW * 1000, () => this.cry(w, 'gagne', true));
        this.sfx('win');
        this.hud.announce(`${w.name} survit à La Fosse !`);
      } else {
        this.comment(line('personne'), true);
        this.hud.announce('Personne ne survit');
      }
      return;
    }
    this.endT -= raw;
    if (this.endT <= 0 && !this.sent) {
      this.sent = true;
      const winner = this.order.find((f) => f.state === 'alive') ?? null;
      const ranked = [...(winner ? [winner] : []), ...[...this.deaths].reverse()];
      const result: RoundResult = {
        winner: winner?.pid ?? null,
        solo: this.order.length < 2,
        duration: Math.round(this.matchT),
        ranking: ranked.map((f) => ({ pid: f.pid, kills: f.kills, cause: f.cause })),
      };
      this.net.endRound(result);
    }
  }

  /* ------------------------------------------------------------ un combattant, une image */

  private step(f: Fighter, dt: number, fighting: boolean): void {
    const p = this.net.players.get(f.pid);
    const frozen = this.endT >= 0 && f.state === 'alive'; // le vainqueur danse, il ne court plus à sa perte
    const inp = p && p.connected && fighting && !frozen ? p.input : { x: 0, y: 0, b: 0 };
    const tap = p && p.connected && fighting && !frozen ? p.input.tap : 0;
    if (p) p.input.tap = 0;
    const pressed = (inp.b & ~f.prevB) | tap;
    f.prevB = inp.b;

    f.dashCd = Math.max(0, f.dashCd - dt);
    f.punchCd = Math.max(0, f.punchCd - dt);
    f.punchT = Math.max(0, f.punchT - dt);
    f.stun = Math.max(0, f.stun - dt);
    f.flash = Math.max(0, f.flash - dt);
    f.ghostCd = Math.max(0, f.ghostCd - dt);
    f.weaponCd = Math.max(0, f.weaponCd - dt);

    switch (f.state) {
      case 'alive': this.stepAlive(f, dt, inp, pressed); break;
      case 'falling': this.stepFalling(f, dt, inp, pressed); break;
      case 'dead':
        f.deadT += dt;
        if (f.deadT >= GHOST_DELAY) this.becomeGhost(f);
        break;
      case 'ghost': this.stepGhost(f, dt, inp, pressed); break;
    }
  }

  private stepAlive(f: Fighter, dt: number, inp: { x: number; y: number; b: number }, pressed: number): void {
    // tenu à bout de bras : on se débat en martelant les boutons
    if (f.heldBy) {
      const h = f.heldBy;
      f.x = h.x + h.facing * 4;
      f.y = h.y + 1;
      f.z = h.z + HOLD_Z;
      f.facing = h.facing;
      if (pressed) { f.escape += 0.25; f.flash = 0.04; }
      if (f.escape >= 1) this.release(h, true);
      return;
    }

    const control = f.stun <= 0;
    const g0 = Math.max(0, groundAt(f.x, f.y).h);
    let vx = 0, vy = 0;
    if (control) {
      const k = f.holding ? 0.7 : f.revving ? 0.6 : 1;
      vx = inp.x * SPEED * k;
      vy = inp.y * SPEED * 0.8 * k;
      if (this.arenaEvents.mods.slippery) {
        // saké renversé : le joystick accélère au lieu de déplacer directement
        f.kvx += vx * 1.5 * dt; f.kvy += vy * 1.5 * dt;
        vx = vy = 0;
      }
      if (Math.abs(inp.x) > 0.15) f.facing = inp.x > 0 ? 1 : -1;

      if (pressed & BTN.dash && f.dashCd === 0 && !f.holding) {
        const len = Math.hypot(inp.x, inp.y);
        const dx = len > 0.2 ? inp.x / len : f.facing, dy = len > 0.2 ? inp.y / len : 0;
        f.kvx = dx * DASH_SPEED; f.kvy = dy * DASH_SPEED * 0.8;
        f.dashCd = DASH_CD;
        f.dashHit.clear();
        this.sfx('whoosh', f.x);
        this.fx.dust(f.x, f.y - f.z, 8, f.y);
      }
      if (pressed & BTN.jump && f.z === g0) {
        f.vz = JUMP_SPEED; this.sfx('jump', f.x);
        f.rig.squash(-3.5);
        this.fx.dust(f.x, f.y - g0, 5, f.y);
      } else if (pressed & BTN.jump && f.airJump && !f.holding) this.airJump(f, inp);
      if (pressed & BTN.punch) {
        if (f.holding) this.throwHeld(f, inp);
        else if (f.weapon) this.armory.trigger(f, this, inp);
        else if (f.punchCd === 0) this.punch(f);
      }
      if (pressed & BTN.interact) {
        if (f.holding) this.throwHeld(f, inp);
        else if (this.useSwitch(f, false)) { /* levier, gong, bouton */ }
        else if (!this.armory.pickup(f, this)) this.tryGrab(f);
      }
    }
    // étourdi en l'air, on peut quand même infléchir sa trajectoire
    if (!control) { f.kvx += inp.x * 620 * dt; f.kvy += inp.y * 500 * dt; }
    this.armory.chainsaw(f, this, dt, control && !!(inp.b & BTN.punch));
    if (f.holding) {
      f.grabT += dt;
      if (f.grabT > 2.2) this.throwHeld(f, inp);
    }

    // la ruée bouscule ceux qu'on traverse
    if (Math.hypot(f.kvx, f.kvy) > 500 && f.stun <= 0) {
      for (const o of this.order) {
        if (o === f || o.state !== 'alive' || o.heldBy || f.dashHit.has(o.pid)) continue;
        if (floorDist(f.x, f.y, o.x, o.y) < 52 && Math.abs(o.z - f.z) < 40) {
          f.dashHit.add(o.pid);
          const len = Math.hypot(f.kvx, f.kvy) || 1;
          this.hit(o, f, f.kvx / len, f.kvy / len, 4, 420);
          this.popText(o.x, o.y - 120, 'ドン', '#ffd166');
        }
      }
    }

    const spd = Math.hypot(f.kvx, f.kvy);
    if (spd > 600 && Math.random() < 0.6) this.fx.speedLines(f.x, f.y - f.z, f.kvx, f.kvy * 0.62, PLAYER_COLOR_HEX[f.color] ?? 0xffffff);
    const mods = this.arenaEvents.mods;
    this.move(f, (vx + f.kvx + mods.windX) * dt, (vy + f.kvy) * dt);
    const g = groundAt(f.x, f.y);
    const airborne = f.z > g.h + 0.5;
    const decay = Math.pow(f.stun > 0 || airborne ? 0.03 : mods.slippery ? 0.35 : 0.0008, dt);
    f.kvx *= decay; f.kvy *= decay;

    if (airborne || f.vz > 0) {
      f.vz -= GRAVITY * mods.gravity * dt;
      f.z = Math.max(g.h, f.z + f.vz * dt);
      if (f.z === g.h) {
        if (f.vz < -250) {
          f.rig.squash(Math.min(6, -f.vz / 160));
          this.fx.dust(f.x, f.y - g.h, Math.min(12, Math.round(-f.vz / 120)), f.y);
          if (f.vz < -720) this.fx.shock(f.x, f.y - g.h, 120);
        }
        // réception : une grosse chute fait mal
        if (f.vz < -720 && g.region?.kind !== 'water') {
          f.dmg += 6; f.stun = Math.max(f.stun, 0.3); f.flash = 0.08;
          this.sfx('drop', f.x); this.shake(0.004, 100);
        }
        f.vz = 0;
      }
    } else f.z = g.h; // escaliers : on suit la pente
    if (f.z === g.h) f.airJump = true;

    const kind = g.region?.kind;
    if (g.h === -Infinity && f.z <= 0) this.startFall(f, 'chute', false);
    else if (kind === 'water' && f.z <= g.h + 4) this.startFall(f, 'noyade', true);
    else if (kind === 'onsen' && f.z <= g.h + 4) this.startFall(f, 'ebouillante', true);

    // en feu : on brûle, l'eau éteint, et au-delà d'un certain point on finit carbonisé
    if (f.burn > 0 && f.state === 'alive') {
      f.burn = Math.max(0, f.burn - dt);
      f.dmg += 9 * dt;
      if (Math.random() < dt * 30) this.flame(f);
      if (f.dmg >= 170) this.kill(f, { cause: 'feu' });
    }
  }

  /** Salto en plein vol : une fois par saut. Freine la projection, donc sauve souvent la mise. */
  private airJump(f: Fighter, inp: { x: number; y: number }): void {
    f.airJump = false;
    f.vz = JUMP_SPEED * 0.92;
    f.kvx = f.kvx * 0.35 + inp.x * 130; f.kvy = f.kvy * 0.35 + inp.y * 100;
    f.rig.flip(f.facing);
    this.sfx('jump', f.x);
    this.fx.shock(f.x, f.y - f.z, 60);
  }

  private stepFalling(f: Fighter, dt: number, inp: { x: number; y: number }, pressed: number): void {
    // juste au moment de tomber dans le vide ou l'eau, le double saut rattrape
    if (pressed & BTN.jump && f.airJump && f.fallT < RESCUE_TIME && (f.fallCause === 'chute' || f.fallCause === 'noyade')) {
      f.state = 'alive';
      f.stun = 0;
      f.z = Math.max(f.z, 2);
      this.airJump(f, inp);
      this.popText(f.x, f.y - 150, 'OUF !', '#06d6a0');
      return;
    }
    f.fallT += dt;
    if (f.fallHole) {
      f.kvx *= Math.pow(0.001, dt); f.kvy *= Math.pow(0.001, dt);
    }
    f.x += f.kvx * dt * 0.6;
    f.y += f.fallHole ? 0 : f.kvy * dt * 0.3;
    f.vz -= GRAVITY * dt;
    f.z += f.vz * dt;
    if (f.fallT >= FALL_TIME) this.kill(f, { cause: f.fallCause });
  }

  private stepGhost(f: Fighter, dt: number, inp: { x: number; y: number }, pressed: number): void {
    f.x = Phaser.Math.Clamp(f.x + inp.x * 320 * dt, 60, WORLD_W - 60);
    f.y = Phaser.Math.Clamp(f.y + inp.y * 270 * dt, 200, WORLD_H - 60);
    if (Math.abs(inp.x) > 0.15) f.facing = inp.x > 0 ? 1 : -1;
    const floorH = Math.max(0, groundAt(f.x, f.y).h);
    f.z += (floorH + 24 + Math.sin(this.clock * 3 + f.color) * 8 - f.z) * Math.min(1, dt * 6);
    if (pressed & BTN.interact && this.useSwitch(f, true)) return;
    if (pressed & (BTN.punch | BTN.interact | BTN.dash) && f.ghostCd === 0) this.ghostPush(f);
  }

  private render(f: Fighter): void {
    const visible = f.state !== 'dead';
    f.root.setVisible(visible);
    if (!visible) return;

    const ghost = f.state === 'ghost';
    const dt = this.frameDt;
    const gh = Math.max(0, groundAt(f.x, f.y).h);
    const grounded = f.state === 'alive' && f.z <= gh + 0.5 && f.vz <= 0;
    const moving = f.state === 'alive' && !f.heldBy && this.isMoving(f);
    if (moving) {
      const before = Math.floor(f.walkT / Math.PI);
      f.walkT += dt * 15;
      // un petit nuage à chaque pas
      if (grounded && Math.floor(f.walkT / Math.PI) !== before && isFloor(f.x, f.y)) this.fx.dust(f.x - f.facing * 10, f.y - gh, 2, f.y);
    }
    const bob = moving && grounded ? Math.abs(Math.sin(f.walkT)) * 5 : 0;
    const lift = f.z + bob;

    const near = this.nearest(f), nd = near ? floorDist(f.x, f.y, near.x, near.y) : Infinity;
    const edge = grounded && !moving && !isFloor(f.x + f.facing * 34, f.y) && groundAt(f.x + f.facing * 34, f.y).h < f.z;
    const mode: RigInput['mode'] = ghost ? 'ghost'
      : this.endT >= 0 && this.endT < END_SHOW && f.state === 'alive' && grounded ? 'win'
      : f.state === 'falling' ? 'falling'
      : f.heldBy ? 'held'
      : f.holding ? 'hold'
      : f.punchT > 0 ? 'punch'
      : f.stun > 0 ? 'stun'
      : Math.hypot(f.kvx, f.kvy) > 500 ? 'dash'
      : !grounded ? 'air'
      : moving ? 'walk' : edge ? 'teeter' : 'idle';
    if (f.weapon) {
      const tex = weaponTexture(f.weapon);
      if (f.rig.weapon.texture.key !== tex) f.rig.weapon.setTexture(tex);
    }
    f.rig.update(dt, {
      mode, facing: f.facing, walkT: f.walkT, speed: (f.kvx + (moving ? (this.net.players.get(f.pid)?.input.x ?? 0) * SPEED : 0)) * f.facing, punchK: 1 - f.punchT / 0.22, vz: f.vz, clock: this.clock,
      weapon: f.state === 'alive' ? f.weapon : null, revving: f.revving, burning: f.burn > 0, dmg: ghost ? 0 : f.dmg,
      look: near && nd < 700 ? { x: ((near.x - f.x) * f.facing) / 160, y: (near.y - near.z - f.y + f.z) / 140 } : null,
      guard: nd < 190, fear: f.state === 'alive' && this.hazards.threat(f.x, f.y),
    });
    f.rig.body.setPosition(f.rig.ox, f.rig.oy - lift);
    if (f.rig.taunted) { f.rig.taunted = false; if (Math.random() < 0.6) this.cry(f, 'nargue'); }
    // ruée ou projection : images rémanentes ; début de coup : arc « smear »
    const fastNow = f.state === 'alive' && Math.hypot(f.kvx, f.kvy) > 600;
    const tt = (this.trailT.get(f.pid) ?? 0) - dt;
    if (fastNow && tt <= 0) {
      f.rig.afterimage(this, f.x, f.y, PLAYER_COLOR_HEX[f.color] ?? 0xffffff, DEPTH.actors + f.y - 2);
      this.trailT.set(f.pid, 0.045);
    } else this.trailT.set(f.pid, tt);
    if (f.punchT > 0 && (this.prevPunch.get(f.pid) ?? 0) <= 0 && f.state === 'alive') {
      const w = f.weapon, gunlike = w === 'fusil' || w === 'harpon' || w === 'tronco' || w === 'grenade';
      if (!gunlike) this.fx.smear(f.x + f.facing * 34, f.y - f.z - 58, f.facing, PLAYER_COLOR_HEX[f.color] ?? 0xffffff, !!w);
    }
    this.prevPunch.set(f.pid, f.punchT);
    f.label.setY(-112 - Math.max(lift, 0));
    const below = isFloor(f.x, f.y) ? gh : null;
    f.shadow.setVisible((f.state === 'alive' && !f.heldBy || ghost) && below !== null && f.z >= below - 1)
      .setY(-(below ?? 0)).setScale(1 - Math.min(Math.max(f.z - (below ?? 0), 0), 200) / 400).setAlpha(ghost ? 0.4 : 1);

    if (f.flash > 0) f.rig.setTint(0xffffff, true);
    else if (ghost) f.rig.setTint(0xbfd0ff);
    else if (f.burn > 0) f.rig.setTint(Math.sin(this.clock * 30) > 0 ? 0xffa070 : 0xff7040);
    else f.rig.setTint(null);

    if (f.state === 'falling') {
      const k = Math.min(1, f.fallT / FALL_TIME);
      f.root.setScale(f.fallHole ? 1 - k * 0.7 : 1 - k * 0.25).setAngle(f.facing * k * 140);
      f.root.setAlpha(1 - k * 0.85);
      f.label.setVisible(false);
    } else {
      f.root.setScale(1).setAngle(f.heldBy ? f.facing * 70 + Math.sin(this.clock * 30) * 6 : 0);
      f.root.setAlpha(ghost ? 0.55 : 1);
      f.label.setVisible(true);
    }

    f.veil.clear();
    if (ghost) {
      // le bas du corps s'effiloche en une traîne qui ondule
      const hipY = -44 * SPRITE_SCALE - lift, col = PLAYER_COLOR_HEX[f.color] ?? 0xffffff;
      for (let i = 0; i < 9; i++) {
        const k = i / 8, wx = Math.sin(this.clock * 5 - k * 4) * 11 * k - f.facing * k * k * 20;
        f.veil.fillStyle(i % 2 ? 0xdfe8ff : col, 0.75 * (1 - k * 0.7)).fillEllipse(wx, hipY + k * 44, 32 * (1 - k * 0.8), 15);
      }
      // tenkan (bandeau triangulaire blanc des fantômes) et deux feux follets
      const hx = 4 * SPRITE_SCALE * (f.facing < 0 ? -1 : 1), hy = -120 * SPRITE_SCALE - lift;
      const top = hy - 31 * SPRITE_SCALE + 2;
      f.veil.fillStyle(0xffffff, 0.95).fillTriangle(hx - 9, top + 2, hx + 9, top + 2, hx, top - 10);
      f.veil.lineStyle(1.5, 0x9aa3c0).strokeTriangle(hx - 9, top + 2, hx + 9, top + 2, hx, top - 10);
      for (let i = 0; i < 2; i++) {
        const a = this.clock * 2.4 + i * Math.PI;
        const fx = Math.cos(a) * 44, fy = hy + 20 + Math.sin(a) * 14;
        f.veil.fillStyle(0x7fd4ff, 0.35).fillCircle(fx, fy, 11);
        f.veil.fillStyle(0xd9f4ff, 0.85).fillCircle(fx, fy + 2, 5);
      }
    }

    if (f.state === 'alive' && (f.stun > 0.25 || f.heldBy)) {
      // étoiles qui tournent autour de la tête
      const hy = -128 * SPRITE_SCALE - lift - 18;
      for (let i = 0; i < 3; i++) {
        const an = this.clock * 7 + (i / 3) * Math.PI * 2;
        const sx = Math.cos(an) * 26, sy = hy + Math.sin(an) * 8;
        const pts: Phaser.Math.Vector2[] = [];
        for (let k = 0; k < 10; k++) {
          const r = k % 2 ? 3 : 7.5, b = (k / 10) * Math.PI * 2 - Math.PI / 2;
          pts.push(new Phaser.Math.Vector2(sx + Math.cos(b) * r, sy + Math.sin(b) * r));
        }
        f.veil.fillStyle(0xffd166, Math.sin(an) > 0 ? 1 : 0.55).fillPoints(pts, true);
      }
    }

    let depth = DEPTH.actors + f.y;
    if (f.heldBy) depth = DEPTH.actors + f.heldBy.y + 0.5;
    if (f.state === 'falling') {
      if (f.fallCause === 'noyade') depth = DEPTH.stage - 0.8;
      else if (f.fallCause === 'ebouillante') depth = DEPTH.stage + 0.32; // dans le bassin
      else if (f.fallHole) depth = DEPTH.traps + 0.6;                    // dans la trappe
      else depth = isFloor(f.x, f.y + 60) ? DEPTH.behind : DEPTH.actors + f.y; // derrière un bord ou devant
    }
    if (ghost) depth = DEPTH.overlay - 10 + f.y * 0.001;
    f.root.setPosition(f.x, f.y).setDepth(depth);
  }

  private isMoving(f: Fighter): boolean {
    const p = this.net.players.get(f.pid);
    return !!p && Math.hypot(p.input.x, p.input.y) > 0.15 && f.stun <= 0;
  }

  /** Déplacement avec les murs : on ne monte pas plus haut qu'une marche, sauf en sautant. */
  private move(f: Fighter, dx: number, dy: number): void {
    const free = (x: number, y: number) => groundAt(x, y).h <= f.z + STEP;
    if (free(f.x + dx, f.y + dy)) { f.x += dx; f.y += dy; return; }
    const speed = Math.hypot(f.kvx, f.kvy);
    if (free(f.x + dx, f.y)) { f.x += dx; this.bump(f, 'y', speed); return; }
    if (free(f.x, f.y + dy)) { f.y += dy; this.bump(f, 'x', speed); return; }
    this.bump(f, 'x', speed); this.bump(f, 'y', speed);
  }

  /** Projeté contre un mur : on rebondit, et ça fait mal si on arrive vite. */
  private bump(f: Fighter, axis: 'x' | 'y', speed: number): void {
    if (axis === 'x') f.kvx *= -0.35; else f.kvy *= -0.35;
    if (speed > 520 && f.stun > 0) {
      f.dmg += 5; f.flash = 0.08;
      this.sfx('punch', f.x, 0.7);
      this.shake(0.005, 90);
      this.gore.burst(f.x, f.y - f.z - 60, 8);
    }
  }

  /** Repousse les combattants qui se chevauchent. */
  private separate(): void {
    const list = this.order.filter((f) => f.state === 'alive' && !f.heldBy);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.holding === b || b.holding === a || Math.abs(a.z - b.z) > 40) continue;
        const dx = b.x - a.x, dy = (b.y - a.y) / 0.62;
        const d = Math.hypot(dx, dy);
        if (d >= 46 || d === 0) continue;
        const push = (46 - d) / 2, nx = dx / d, ny = dy / d;
        a.x -= nx * push; a.y -= ny * push * 0.62;
        b.x += nx * push; b.y += ny * push * 0.62;
      }
    }
  }

  /* ------------------------------------------------------------ actions */

  private punch(f: Fighter): void {
    f.punchCd = PUNCH_CD;
    f.punchT = 0.22;
    const hx = f.x + f.facing * 48, hy = f.y;
    let any = false;
    for (const o of this.order) {
      if (o === f || o.state !== 'alive' || o.heldBy) continue;
      if (floorDist(hx, hy, o.x, o.y) < 55 && Math.abs(o.z - f.z) < 50) {
        const dy = Phaser.Math.Clamp((o.y - f.y) / 60, -0.6, 0.6);
        this.hit(o, f, f.facing, dy, 9, 520);
        this.gore.burst(o.x, o.y - 70 - o.z, 7);
        if (Math.random() < 0.5) this.gore.splat(o.x - f.facing * 10, o.y, 8);
        any = true;
      }
    }
    this.sfx(any ? 'punch' : 'whoosh', f.x, any ? 1 : 0.35);
    if (any) {
      this.hitStop = 0.06;
      this.shake(0.004, 90);
      this.popText(hx, f.y - 110, 'バキッ', '#ffd166');
    }
  }

  /** Coup reçu : plus on a de dégâts, plus on vole loin. */
  hit(o: Fighter, by: Fighter, dx: number, dy: number, dmg: number, base: number): void {
    if (o.holding) this.release(o, false);
    o.dmg += dmg;
    const len = Math.hypot(dx, dy) || 1;
    const kb = base * 0.8 * (1 + o.dmg / KB_GROW);
    o.kvx = (dx / len) * kb;
    o.kvy = (dy / len) * kb * 0.8;
    o.vz = Math.max(o.vz, 160 + o.dmg * 1.1);
    o.stun = 0.22 + Math.min(0.35, o.dmg / 500);
    this.quietT = 0;
    o.flash = 0.08;
    o.lastHit = { pid: by.pid, t: this.clock };
    if (Math.abs(dx) > 0.2) o.facing = dx > 0 ? -1 : 1;
    this.fx.impact(o.x - (dx / len) * 14, o.y - o.z - 70, Math.min(1, (dmg / 12) * (base / 520)));
    o.rig.squash(3);
    o.rig.jolt(Math.min(1.2, 0.3 + dmg / 16), true);
    if (Math.random() < 0.7) this.cry(o, 'aie');
  }

  private tryGrab(f: Fighter): void {
    let best: Fighter | null = null, bestD = 64;
    for (const o of this.order) {
      if (o === f || o.state !== 'alive' || o.heldBy || o.holding || Math.abs(o.z - f.z) > 30) continue;
      const d = floorDist(f.x + f.facing * 20, f.y, o.x, o.y);
      if (d < bestD) { best = o; bestD = d; }
    }
    if (!best) return;
    f.holding = best;
    f.grabT = 0;
    best.heldBy = f;
    best.escape = 0;
    best.kvx = best.kvy = best.vz = 0;
    best.stun = 0;
    this.popText(f.x, f.y - 150, 'ガシッ', '#fff6e8');
    this.sfx('grab', f.x);
    if (Math.random() < 0.6) this.cry(f, 'attrape'); else this.cry(best, 'tenu');
  }

  private throwHeld(f: Fighter, inp: { x: number; y: number }): void {
    const o = f.holding;
    if (!o) return;
    f.holding = null;
    o.heldBy = null;
    const len = Math.hypot(inp.x, inp.y);
    const dx = len > 0.3 ? inp.x / len : f.facing, dy = len > 0.3 ? inp.y / len : 0;
    o.x = f.x + dx * 24;
    o.y = f.y + dy * 10;
    o.z = f.z + HOLD_Z;
    o.dmg += 10;
    const kb = 700 * (1 + o.dmg / 150);
    o.kvx = dx * kb;
    o.kvy = dy * kb * 0.8;
    o.vz = 320;
    o.stun = 0.5;
    this.quietT = 0;
    o.flash = 0.1;
    o.lastHit = { pid: f.pid, t: this.clock };
    f.punchT = 0.22;
    f.punchCd = PUNCH_CD;
    this.shake(0.005, 120);
    this.popText(f.x, f.y - 160, 'ブン', '#ffb347');
    this.sfx('throw', f.x);
    this.cry(f, 'lance');
  }

  /** Lâche ce qu'on tient. escaped : la victime s'est libérée (petit saut, le porteur titube). */
  private release(holder: Fighter, escaped: boolean): void {
    const o = holder.holding;
    if (!o) return;
    holder.holding = null;
    holder.grabT = 0;
    o.heldBy = null;
    o.escape = 0;
    o.vz = escaped ? 300 : 120;
    o.kvx = -holder.facing * (escaped ? 260 : 120);
    if (escaped) {
      holder.stun = 0.35;
      this.popText(o.x, o.y - 160, 'ニゲロ', '#06d6a0');
      this.sfx('escape', o.x);
    }
  }

  /** Levier, gong ou bouton à portée : vrai si l'appui a été pris par l'interrupteur. */
  private useSwitch(f: Fighter, ghost: boolean): boolean {
    const verb = this.hazards.interact(f, this, ghost);
    if (verb === null) return false;
    if (verb) {
      this.popText(f.x, f.y - f.z - 150, 'ガチャ', '#ffb347');
      this.comment(line(verb));
    }
    return true;
  }

  private ghostPush(f: Fighter): void {
    f.ghostCd = 0.35;
    const ring = this.add.circle(f.x, f.y - f.z - 50, 20).setStrokeStyle(4, 0xbfe6ff, 0.9).setDepth(DEPTH.overlay);
    this.tweens.add({ targets: ring, scale: 4, alpha: 0, duration: 380, onComplete: () => ring.destroy() });
    let best: Fighter | null = null, bestD = 90;
    for (const o of this.order) {
      if (o.state !== 'alive' || o.heldBy) continue;
      const d = floorDist(f.x, f.y, o.x, o.y);
      if (d < bestD) { best = o; bestD = d; }
    }
    if (!best) return;
    f.ghostCd = GHOST_CD;
    const dx = best.x - f.x, dy = (best.y - f.y) / 0.62;
    const len = Math.hypot(dx, dy) || 1;
    const kb = 300 * (1 + best.dmg / 120);
    best.kvx = (dx / len) * kb;
    best.kvy = (dy / len) * kb * 0.8;
    best.stun = Math.max(best.stun, 0.2);
    best.lastHit = { pid: f.pid, t: this.clock };
    this.popText(best.x, best.y - 130, 'ヒュー', '#bfe6ff');
    this.sfx('push', best.x);
  }

  private becomeGhost(f: Fighter): void {
    f.state = 'ghost';
    f.x = Phaser.Math.Clamp(f.x, 60, WORLD_W - 60);
    f.y = Phaser.Math.Clamp(f.y, 190, WORLD_H - 100);
    f.z = 0; f.vz = 0; f.kvx = 0; f.kvy = 0; f.stun = 0; f.dmg = 0;
    f.label.setText(`${f.name} ☠`).setColor('#c9d2ee');
    f.root.setVisible(true);
    this.net.setGhost(f.pid, true);
    this.popText(f.x, f.y - 140, 'おばけ', '#bfe6ff');
    this.sfx('ghost', f.x, 0.8);
    this.cry(f, 'fantome');
  }

  /* ------------------------------------------------------------ Arena (utilisé par les pièges) */

  startFall(f: Fighter, cause: DeathCause, hole: boolean): void {
    if (f.state !== 'alive') return;
    if (f.holding) this.release(f, false);
    if (f.heldBy) this.release(f.heldBy, false);
    f.state = 'falling';
    f.fallT = 0;
    f.fallCause = cause;
    f.fallHole = hole;
    f.vz = hole ? -80 : Math.min(f.vz, 0);
    f.punchT = 0;
    this.popText(f.x, f.y - 140, 'ギャー', '#ff8c8c');
    if (!this.cry(f, 'tombe', true)) this.sfx('scream', f.x);
    this.sfx('fall', f.x, 0.7);
  }

  kill(f: Fighter, info: KillInfo): void {
    if (f.state === 'dead' || f.state === 'ghost') return;
    if (f.holding) this.release(f, false);
    if (f.heldBy) this.release(f.heldBy, false);

    let killer: string | null = info.killer ?? null;
    if (info.killer === undefined) {
      const trap = this.hazards.blame(info.cause, f.pid, this.clock, this);
      if (trap) killer = trap;
      else if (f.lastHit && this.clock - f.lastHit.t < 5 && f.lastHit.pid !== f.pid) killer = f.lastHit.pid;
    }
    if (killer === f.pid) killer = null;
    const k = killer ? this.byPid.get(killer) : undefined;
    let streak = 0;
    if (k) {
      k.kills++;
      k.streak = this.clock - k.lastKill < 6 ? k.streak + 1 : 1;
      k.lastKill = this.clock;
      streak = k.streak;
    }
    if (f.weapon) this.setWeapon(f, null);
    f.revving = false;
    f.burn = 0;

    f.state = 'dead';
    f.deadT = 0;
    f.diedAt = this.clock;
    f.cause = info.cause;
    this.deaths.push(f);
    this.gibs(f, info);
    this.goreExtras(f, info.cause);
    this.quietT = 0;
    this.hud.impact();
    const left = this.order.filter((o) => o.state === 'alive' || o.state === 'falling').length;
    const l = deathLine(info.cause, f, k ?? null);
    this.hud.comment(l.text);
    if (k && streak >= 2) { const s = streakLine(k, streak); voice.say(s.clips); this.popText(k.x, k.y - 170, streak >= 3 ? 'TRIPLÉ !' : 'DOUBLÉ !', '#ffd166'); }
    else voice.say(l.clips);
    // il n'y a de place que pour une annonce de plus : la plus importante
    if (left === 2 && this.order.length > 2) { this.hud.announce('DUEL FINAL'); voice.say(line('duel').clips); }
    else if (this.deaths.length === 1 && left > 2) voice.say(line('premier').clips);
  }

  /** Par-dessus chaque mort gore : jet de sang, flaque qui s'étale, éclaboussures sur l'écran si c'est tout près. */
  private goreExtras(f: Fighter, cause: DeathCause): void {
    const z = Math.max(f.z, 0);
    const cut = ['scie', 'tronconneuse', 'fusil', 'hache', 'pics'].includes(cause);
    const onFloor = !['chute', 'noyade', 'ebouillante', 'trappe', 'feu'].includes(cause);
    if (cut) this.gore.fountain(f.x, f.y - z - 70, cause === 'pics' ? 2.4 : 1.6);
    if (onFloor) this.gore.pool(f.x, f.y + 6, cause === 'presse' || cause === 'grenade' ? 80 : 56);
    if (!onFloor && !cut) return;
    const cam = this.cameras.main, v = cam.worldView;
    const sx = (f.x - v.x) * cam.zoom, sy = (f.y - z - 60 - v.y) * cam.zoom;
    // seulement si la mort est bien visible (pas au bord de l'écran)
    if (sx > 120 && sx < VIEW_W - 120 && sy > 80 && sy < VIEW_H - 80) {
      this.hud.bloodScreen(sx, sy, cut || cause === 'grenade' || cause === 'presse' ? 1 : 0.5);
    }
  }

  /** Les morts, version gore. */
  private gibs(f: Fighter, info: KillInfo): void {
    const { x, y } = f;
    const z = Math.max(f.z, 0);
    const piece = (part: Part, vx: number, vy: number, vz: number, dz = 40) =>
      this.gore.piece(partKey(f, part), x + (Math.random() - 0.5) * 16, y, z + dz, vx, vy, vz);
    switch (info.cause) {
      case 'chute':
        this.shake(0.004, 150);
        // tombé devant ou sur les côtés : on voit l'arrivée en bas de la fosse
        if (!isFloor(x, y + 60)) {
          const sy = Math.min(y - f.z, WORLD_H - 16);
          this.gore.burst(x, sy, 45);
          this.gore.burst(x, sy - 20, 25);
          this.popText(x, sy - 60, 'グシャ', '#ff2a3c');
          this.sfx('splat', x);
          this.sfx('gore', x, 0.6);
        }
        break;
      case 'scie': {
        const dir = info.dirX ?? (Math.random() < 0.5 ? -1 : 1);
        this.gore.burst(x, y - 50 - z, 60);
        this.gore.burst(x, y - 90 - z, 30);
        this.gore.splat(x, y, 46);
        piece('head', dir * 120 + (Math.random() - 0.5) * 200, -60, 720, 90);
        piece('torso', -dir * 160, 40, 420, 55);
        piece('arm', dir * 320, -90, 520, 60);
        piece('arm', -dir * 280, 70, 480, 60);
        piece('legs', (Math.random() - 0.5) * 120, 30, 200, 10);
        this.popText(x, y - 150, 'ズバッ', '#ff2a3c');
        this.sfx('cut', x); this.sfx('gore', x);
        break;
      }
      case 'tronconneuse': {
        const dir = info.dirX ?? 1;
        this.gore.burst(x, y - 60 - z, 70);
        this.gore.burst(x, y - 40 - z, 40);
        this.gore.splat(x, y, 50);
        this.gore.splat(x + dir * 50, y + 4, 24);
        piece('head', dir * 260, -40, 560, 90);
        piece('torso', dir * 200, 30, 300, 55);
        piece('arm', dir * 380, -100, 420, 60);
        piece('arm', dir * 340, 90, 380, 60);
        piece('legs', -dir * 60, 0, 120, 10);
        this.popText(x, y - 150, 'ギュイーン', '#ff2a3c');
        this.shake(0.012, 260);
        this.sfx('gore', x);
        break;
      }
      case 'fusil': {
        const dir = info.dirX ?? 1;
        // la tête disparaît : seulement une gerbe dans le sens du tir
        for (let i = 0; i < 3; i++) this.gore.burst(x + dir * i * 20, y - 95 - z, 40);
        this.gore.splat(x + dir * 40, y, 34);
        this.gore.splat(x + dir * 110, y + 6, 22);
        this.gore.splat(x + dir * 170, y - 4, 14);
        piece('torso', dir * 420, 20, 260, 55);
        piece('arm', dir * 520, -80, 340, 60);
        piece('arm', dir * 480, 70, 300, 60);
        piece('legs', dir * 120, 0, 120, 10);
        this.popText(x, y - 150, 'ドカン', '#ff2a3c');
        this.sfx('gore', x);
        break;
      }
      case 'grenade': {
        this.gore.splat(x, y, 64);
        for (let i = 0; i < 4; i++) this.gore.burst(x, y - 40 - i * 20, 40);
        const parts: Part[] = ['head', 'torso', 'arm', 'arm', 'legs'];
        parts.forEach((part, i) => {
          const a = (i / parts.length) * Math.PI * 2 + Math.random();
          piece(part, Math.cos(a) * 520, Math.sin(a) * 300, 700 + Math.random() * 300, 30);
        });
        this.sfx('gore', x);
        break;
      }
      case 'presse':
        this.gore.splat(x, y, 72);
        this.gore.splat(x + 40, y + 10, 30);
        this.gore.splat(x - 44, y - 6, 28);
        this.gore.burst(x, y - 8, 55);
        piece('head', 520 * (Math.random() < 0.5 ? -1 : 1), (Math.random() - 0.5) * 200, 180, 6);
        piece('arm', -460, 120, 140, 6);
        piece('arm', 480, -100, 160, 6);
        this.shake(0.022, 360);
        this.popText(x, y - 120, 'グシャ', '#ff2a3c');
        this.sfx('gore', x);
        break;
      case 'noyade': {
        // plouf : gerbe d'eau puis remous rouges (les carpes arrivent au jour suivant)
        for (let i = 0; i < 14; i++) {
          const d = this.add.circle(x + (Math.random() - 0.5) * 40, y - 10, 4 + Math.random() * 6, Math.random() < 0.6 ? 0xd9f4ff : 0x7fb8e0, 0.9).setDepth(DEPTH.overlay - 6);
          this.tweens.add({ targets: d, y: d.y - 40 - Math.random() * 70, x: d.x + (Math.random() - 0.5) * 80, alpha: 0, duration: 500 + Math.random() * 300, onComplete: () => d.destroy() });
        }
        const ring = this.add.ellipse(x, y + 40, 40, 14).setStrokeStyle(3, 0xd9f4ff, 0.9).setDepth(DEPTH.stage - 0.7);
        this.tweens.add({ targets: ring, scale: 4, alpha: 0, duration: 900, onComplete: () => ring.destroy() });
        const blood = this.add.ellipse(x, y + 40, 30, 12, 0xd8001f, 0.7).setDepth(DEPTH.stage - 0.75);
        this.tweens.add({ targets: blood, scale: 3.5, alpha: 0, delay: 200, duration: 2200, onComplete: () => blood.destroy() });
        // les carpes rappliquent autour du sang
        for (let i = 0; i < 4; i++) {
          const koi = this.add.ellipse(x, y + 40, 26, 10, i % 2 ? 0xff7a1a : 0xfff6e8, 0.9).setDepth(DEPTH.stage - 0.72);
          const a0 = Math.random() * Math.PI * 2;
          this.tweens.addCounter({ from: 0, to: 1, delay: 300 + i * 120, duration: 2600, onUpdate: (tw) => {
            const k = tw.getValue() ?? 0, an = a0 + k * 9;
            koi.setPosition(x + Math.cos(an) * (70 - k * 40), y + 40 + Math.sin(an) * (26 - k * 14)).setRotation(an + Math.PI / 2).setAlpha(1 - k * 0.6);
          }, onComplete: () => koi.destroy() });
        }
        this.popText(x, y - 60, 'バシャ', '#d9f4ff');
        this.sfx('splash', x);
        break;
      }
      case 'hache': {
        // coupé net à la taille : le haut part avec la lame
        const dir = info.dirX ?? 1;
        this.gore.burst(x, y - 60 - z, 70);
        this.gore.burst(x + dir * 30, y - 80 - z, 40);
        this.gore.splat(x, y, 50);
        this.gore.splat(x + dir * 70, y + 4, 26);
        piece('torso', dir * 520, -40, 520, 60);
        piece('head', dir * 640, -90, 760, 95);
        piece('arm', dir * 420, 80, 440, 60);
        piece('legs', -dir * 40, 0, 80, 10);
        this.popText(x, y - z - 150, 'ザシュッ', '#ff2a3c');
        this.sfx('cut', x); this.sfx('gore', x);
        this.hitStop = 0.08;
        break;
      }
      case 'pics': {
        // embroché : le corps reste planté, le sang gicle vers l'avant
        for (let i = 0; i < 4; i++) this.gore.burst(x + (Math.random() - 0.5) * 60, y - 40 - i * 22, 30);
        this.gore.splat(x, y + 20, 56);
        this.gore.splat(x - 30, y + 50, 26);
        this.gore.splat(x + 34, y + 70, 20);
        piece('head', (Math.random() - 0.5) * 300, 260, 420, 90);
        piece('arm', -240, 200, 320, 60);
        piece('arm', 260, 220, 300, 60);
        this.popText(x, y - 150, 'グサッ', '#ff2a3c');
        this.sfx('cut', x, 0.8); this.sfx('gore', x);
        this.shake(0.012, 240);
        break;
      }
      case 'bambou':
        this.gore.splat(x, y, 60);
        this.gore.splat(x + 50, y, 28);
        this.gore.splat(x - 50, y + 4, 26);
        this.gore.burst(x, y - 10, 50);
        piece('head', 0, 380 * (Math.random() < 0.5 ? -1 : 1), 260, 10);
        piece('arm', -360, 60, 200, 6);
        piece('legs', 300, -40, 160, 6);
        this.popText(x, y - 110, 'ドスン', '#ff2a3c');
        this.sfx('crush', x, 0.7); this.sfx('gore', x);
        break;
      case 'feu': {
        // carbonisé : une flambée, de la fumée noire, une trace de suie et des restes qui volent
        const flare = this.add.image(x, y - z - 60, 'glow').setTint(0xff5a36).setScale(2.4).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.overlay - 5);
        this.tweens.add({ targets: flare, scale: 4, alpha: 0, duration: 600, onComplete: () => flare.destroy() });
        for (let i = 0; i < 12; i++) {
          const sm = this.add.circle(x + (Math.random() - 0.5) * 50, y - z - 40 - Math.random() * 60, 14 + Math.random() * 16, 0x1a1418, 0.75).setDepth(DEPTH.overlay - 4);
          this.tweens.add({ targets: sm, y: sm.y - 120 - Math.random() * 120, x: sm.x + (Math.random() - 0.5) * 80, scale: 2.2, alpha: 0, duration: 1400 + Math.random() * 900, onComplete: () => sm.destroy() });
        }
        if (isFloor(x, y)) {
          const h = Math.max(0, groundAt(x, y).h);
          const soot = this.add.ellipse(x, y - h, 110, 40, 0x0a0806, 0.75).setDepth(DEPTH.decals + 0.4);
          this.tweens.add({ targets: soot, alpha: 0.35, duration: 8000 });
        }
        this.gore.burst(x, y - z - 60, 25);
        piece('head', (Math.random() - 0.5) * 300, -80, 620, 90);
        piece('torso', (Math.random() - 0.5) * 200, 40, 300, 50);
        this.popText(x, y - z - 150, 'ボォォ', '#ff8c3a');
        this.sfx('fire', x);
        break;
      }
      case 'ebouillante': {
        // cuit dans le bassin : bouillons, vapeur, l'eau qui rosit
        for (let i = 0; i < 16; i++) {
          const b = this.add.circle(x + (Math.random() - 0.5) * 70, y + 20 + (Math.random() - 0.5) * 30, 4 + Math.random() * 7).setStrokeStyle(2, 0xffffff, 0.8).setDepth(DEPTH.stage + 0.36);
          this.tweens.add({ targets: b, scale: 1.8, alpha: 0, delay: Math.random() * 900, duration: 500, onComplete: () => b.destroy() });
        }
        for (let i = 0; i < 8; i++) {
          const st = this.add.ellipse(x + (Math.random() - 0.5) * 60, y, 50, 30, 0xffffff, 0.5).setDepth(DEPTH.overlay - 6);
          this.tweens.add({ targets: st, y: st.y - 160 - Math.random() * 80, scale: 2.5, alpha: 0, duration: 1600, onComplete: () => st.destroy() });
        }
        const pink = this.add.ellipse(x, y + 20, 40, 18, 0xd8001f, 0.55).setDepth(DEPTH.stage + 0.34);
        this.tweens.add({ targets: pink, scale: 4, alpha: 0, duration: 3200, onComplete: () => pink.destroy() });
        this.time.delayedCall(700, () => this.gore.piece(partKey(f, 'head'), x, y, 10, (Math.random() - 0.5) * 160, -40, 520));
        this.popText(x, y - 80, 'ジュウウ', '#ffd1d1');
        this.sfx('splash', x); this.sfx('geyser', x, 0.5);
        break;
      }
      case 'trappe':
        this.time.delayedCall(380, () => {
          this.gore.burst(x, y + 4, 45);
          this.gore.splat(x + 52, y + 8, 18);
          this.gore.splat(x - 50, y - 4, 14);
          this.shake(0.006, 160);
          this.sfx('splat', x);
        });
        this.time.delayedCall(640, () => this.popText(x, y - 40, 'グチャ', '#ff2a3c'));
        break;
    }
  }

  shake(intensity: number, ms = 200): void {
    this.cameras.main.shake(ms, intensity);
  }

  popText(x: number, y: number, text: string, color = '#fff6e8'): void {
    const k = Math.max(1, 0.85 / this.cameras.main.zoom); // lisible même quand la caméra recule
    const t = this.add.text(x, y, text, { fontFamily: FD, fontSize: `${Math.round(34 * k)}px`, color })
      .setOrigin(0.5).setStroke('#141a3a', 7 * k).setDepth(DEPTH.overlay).setScale(0.5).setAngle((Math.random() - 0.5) * 16);
    this.tweens.add({ targets: t, scale: 1, duration: 140, ease: 'Back.easeOut' });
    this.tweens.add({ targets: t, y: y - 46, alpha: 0, delay: 360, duration: 520, onComplete: () => t.destroy() });
  }

  announce(text: string): void {
    this.hud.announce(text);
  }

  knock(o: Fighter, dx: number, dy: number, dmg: number, base: number, by: string | null = null, vz = 200): void {
    if (o.state !== 'alive' || o.heldBy) return;
    if (o.holding) this.release(o, false);
    o.dmg += dmg;
    const len = Math.hypot(dx, dy) || 1;
    const kb = base * (1 + o.dmg / KB_GROW);
    o.kvx = (dx / len) * kb;
    o.kvy = (dy / len) * kb * 0.8;
    o.vz = Math.max(o.vz, vz);
    o.z = Math.max(o.z, groundAt(o.x, o.y).h + 1);
    o.stun = Math.max(o.stun, 0.28 + Math.min(0.35, o.dmg / 500));
    o.rig.jolt(0.9, true);
    this.cry(o, 'aie');
    o.flash = 0.1;
    if (by && by !== o.pid) o.lastHit = { pid: by, t: this.clock };
    if (Math.abs(dx) > 0.2) o.facing = dx > 0 ? -1 : 1;
    this.fx.impact(o.x, o.y - o.z - 70, Math.min(1, dmg / 14), 0xff9a3a);
    o.rig.squash(3);
  }

  bleed(x: number, y: number, n: number): void {
    this.gore.burst(x, y, n);
  }

  ignite(f: Fighter, secs: number, by: string | null = null): void {
    if (f.state !== 'alive') return;
    if (f.burn <= 0) { this.sfx('fire', f.x, 0.6); this.popText(f.x, f.y - f.z - 140, 'アチッ', '#ff8c3a'); this.cry(f, 'brule', true); }
    f.burn = Math.max(f.burn, secs);
    if (by && by !== f.pid) f.lastHit = { pid: by, t: this.clock };
  }

  /** Une flammèche sur un combattant en feu. */
  private flame(f: Fighter): void {
    const c = this.add.image(f.x + (Math.random() - 0.5) * 40, f.y - f.z - 20 - Math.random() * 70, 'glow')
      .setTint(Math.random() < 0.5 ? 0xff5a36 : 0xffb347).setScale(0.25 + Math.random() * 0.2)
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.actors + f.y + 0.5);
    this.tweens.add({ targets: c, y: c.y - 50 - Math.random() * 30, scale: 0, alpha: 0, duration: 380 + Math.random() * 200, onComplete: () => c.destroy() });
  }

  /** Ce que les événements d'arène peuvent faire. */
  private eventApi = {
    fighters: this.order as Iterable<Fighter>,
    announce: (t: string) => this.hud.announce(t),
    say: (k: LineKind) => voice.say(line(k).clips),
    sfx: (n: Sfx, x?: number, v?: number) => this.sfx(n, x, v),
    shake: (i: number, ms?: number) => this.shake(i, ms),
    popText: (x: number, y: number, t: string, c?: string) => this.popText(x, y, t, c),
    dropWeapons: (n: number) => this.armory.rain(n),
    setEventLabel: (t: string | null) => this.hud.setEvent(t),
    blast: (x: number, y: number, r: number, dmg: number, base: number) => {
      this.flash(x, y - 40, r * 2, 0.4);
      for (const o of this.order) {
        if (o.state !== 'alive' || o.heldBy) continue;
        const d = floorDist(x, y, o.x, o.y);
        if (d >= r || o.z > 90) continue;
        const k = 1 - d / (r * 1.2);
        o.dmg += Math.round(dmg * k);
        const dx = o.x - x || 1, dy = (o.y - y) / 0.62, len = Math.hypot(dx, dy) || 1;
        const kb = base * k * (1 + o.dmg / KB_GROW);
        o.kvx = (dx / len) * kb; o.kvy = (dy / len) * kb * 0.8;
        o.vz = Math.max(o.vz, 260);
        o.stun = Math.max(o.stun, 0.4);
        o.flash = 0.1;
      }
    },
  };

  sfx(name: Sfx, x?: number, vol = 1): void {
    const cam = this.cameras.main;
    audio.play(name, x === undefined ? 0 : (x - cam.midPoint.x) / (VIEW_W / 2 / cam.zoom), vol);
  }

  /** Commentaire écrit en bas à gauche, et lu à voix haute. */
  private comment(l: Line, urgent = false): void {
    this.hud.comment(l.text);
    voice.say(l.clips, urgent);
  }

  /** Un personnage crie, avec la bouche qui bouge. */
  private cry(f: Fighter, kind: Cry, force = false): boolean {
    const cam = this.cameras.main;
    const ok = voice.cry(f.color, kind, (f.x - cam.midPoint.x) / (VIEW_W / 2 / cam.zoom), force);
    if (ok) f.rig.talk(0.7);
    return ok;
  }

  /** L'adversaire vivant le plus proche (pour le regard et la garde). */
  private nearest(f: Fighter): Fighter | null {
    let best: Fighter | null = null, bd = Infinity;
    for (const o of this.order) {
      if (o === f || o.state !== 'alive' || o.heldBy === f) continue;
      const d = floorDist(f.x, f.y, o.x, o.y);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  setWeapon(f: Fighter, w: WeaponId | null, ammo?: number): void {
    f.weapon = w;
    f.ammo = w ? ammo ?? WEAPONS[w].uses : 0;
    if (!w) f.revving = false;
    else if (ammo === undefined) this.cry(f, 'arme');
    const label = !w ? null
      : w === 'tronco' ? `${WEAPONS[w].name} · ${Math.ceil(f.ammo)} s`
      : w === 'grenade' ? WEAPONS[w].name
      : `${WEAPONS[w].name} · ${f.ammo}`;
    this.net.setWeapon(f.pid, label);
  }
}

