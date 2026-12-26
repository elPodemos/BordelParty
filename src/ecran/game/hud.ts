// Affichage par-dessus l'arène : chrono, annonces, commentaires et bandeau des joueurs.
import Phaser from 'phaser';
import { PLAYER_COLORS } from '../../shared/protocol';
import { VIEW_H, VIEW_W } from './geometry';
import type { Fighter } from './fighter';
import { rigKey } from './rig';
import { weaponTexture } from './weapons';

const FD = "'Reggae One', sans-serif";
const FB = "'Zen Maru Gothic', sans-serif";

export class Hud {
  private timerBg: Phaser.GameObjects.Graphics;
  private timerLabel: Phaser.GameObjects.Text;
  private timerText: Phaser.GameObjects.Text;
  private banner: Phaser.GameObjects.Text;
  private bannerT = 0;
  private lastSec = -1;
  private suddenT = 0;
  private center: Phaser.GameObjects.Text;
  private eventText: Phaser.GameObjects.Text;
  private feed: { text: Phaser.GameObjects.Text; t: number }[] = [];
  private chips = new Map<string, {
    bg: Phaser.GameObjects.Graphics; head: Phaser.GameObjects.Image; name: Phaser.GameObjects.Text;
    dmg: Phaser.GameObjects.Text; kills: Phaser.GameObjects.Text; weapon: Phaser.GameObjects.Image; lastDmg: number; lastState: string;
  }>();

  constructor(private scene: Phaser.Scene) {
    this.timerBg = scene.add.graphics().setDepth(100);
    this.timerBg.fillStyle(0x141a3a, 0.9).fillRoundedRect(18, 16, 150, 76, 12).lineStyle(2, 0xffb347).strokeRoundedRect(18, 16, 150, 76, 12);
    this.timerLabel = scene.add.text(34, 24, 'TEMPS', { fontFamily: FB, fontSize: '13px', color: '#ffd9b0' }).setDepth(100);
    this.timerText = scene.add.text(93, 62, '3:00', { fontFamily: FD, fontSize: '38px', color: '#fff6e8' }).setOrigin(0.5).setDepth(100);
    this.banner = scene.add.text(VIEW_W / 2, 118, '', { fontFamily: FD, fontSize: '28px', color: '#fff6e8', backgroundColor: '#c8102e', padding: { x: 18, y: 8 } })
      .setOrigin(0.5).setDepth(100).setVisible(false);
    this.eventText = scene.add.text(18, 100, '', { fontFamily: FB, fontSize: '15px', fontStyle: 'bold', color: '#141a3a', backgroundColor: '#ffb347', padding: { x: 10, y: 5 } })
      .setDepth(100).setVisible(false);
    this.center = scene.add.text(VIEW_W / 2, VIEW_H / 2 - 40, '', { fontFamily: FD, fontSize: '120px', color: '#ffb347' })
      .setOrigin(0.5).setStroke('#141a3a', 14).setDepth(100).setVisible(false);
  }

  setTimer(seconds: number, sudden: boolean): void {
    if (sudden) {
      this.timerLabel.setText('MORT SUBITE').setColor('#ff8c8c');
      this.timerText.setText('∞').setColor('#ff5a36');
      this.timerText.setScale(1 + Math.max(0, Math.sin((this.suddenT += 1 / 60) * 8)) * 0.12);
      return;
    }
    const s = Math.max(0, Math.ceil(seconds));
    if (s !== this.lastSec && s <= 10 && s > 0) {
      // les dernières secondes battent comme un tambour
      this.timerText.setScale(1.35);
      this.scene.tweens.add({ targets: this.timerText, scale: 1, duration: 300, ease: 'Quad.easeOut' });
    }
    this.lastSec = s;
    this.timerText.setText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`).setColor(s <= 10 ? '#ff5a36' : '#fff6e8');
  }

  /** Événement en cours, sous le chrono. */
  setEvent(text: string | null): void {
    if (!text) { this.eventText.setVisible(false); return; }
    if (this.eventText.text !== text) this.eventText.setText(text);
    this.eventText.setVisible(true);
  }

  /** Grand texte au centre (compte à rebours, « BASTON ! »). */
  big(text: string | null, color = '#ffb347'): void {
    if (!text) { this.center.setVisible(false); return; }
    if (this.center.text !== text) {
      this.center.setText(text).setColor(color).setVisible(true).setScale(1.6);
      this.scene.tweens.add({ targets: this.center, scale: 1, duration: 260, ease: 'Back.easeOut' });
    }
  }

  /** Éclaboussures de sang sur l'écran (mort tout près de la caméra) : elles coulent puis s'effacent. */
  bloodScreen(sx: number, sy: number, power: number): void {
    const sc = this.scene;
    for (let v = 0; v < 3; v++) {
      const key = `scr-blood-${v}`;
      if (sc.textures.exists(key)) continue;
      const c = sc.textures.createCanvas(key, 256, 320)!;
      const ctx = c.getContext();
      let seed = (v + 1) * 7919;
      const r = () => { seed = (seed * 16807) % 2147483647; return (seed % 10000) / 10000; };
      ctx.fillStyle = 'rgba(150,0,18,0.92)';
      const blob = (x: number, y: number, rad: number) => { ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill(); };
      blob(128, 110, 46 + r() * 20);
      for (let i = 0; i < 16; i++) { const a = r() * Math.PI * 2, d = 40 + r() * 80; blob(128 + Math.cos(a) * d, 110 + Math.sin(a) * d, 4 + r() * 14); }
      for (let i = 0; i < 5; i++) {
        // coulures
        const x = 90 + r() * 80, len = 80 + r() * 120, w = 5 + r() * 6;
        ctx.fillRect(x - w / 2, 110, w, len);
        blob(x, 110 + len, w * 0.9);
      }
      ctx.fillStyle = 'rgba(255,120,130,0.35)';
      blob(110, 92, 14);
      c.refresh();
    }
    const n = Math.round(1 + power * 3);
    for (let i = 0; i < n; i++) {
      const x = Phaser.Math.Clamp(sx + (Math.random() - 0.5) * 520, 40, VIEW_W - 40);
      const y = Phaser.Math.Clamp(sy + (Math.random() - 0.5) * 300, 40, VIEW_H - 120);
      const img = sc.add.image(x, y, `scr-blood-${i % 3}`).setDepth(90).setAngle((Math.random() - 0.5) * 30)
        .setScale(0.3).setAlpha(0.9);
      const s1 = 0.5 + Math.random() * 0.6 * power;
      sc.tweens.add({ targets: img, scale: s1, duration: 90, ease: 'Back.easeOut' });
      sc.tweens.add({ targets: img, y: y + 70, scaleY: s1 * 1.15, duration: 3200, ease: 'Sine.easeIn' });
      sc.tweens.add({ targets: img, alpha: 0, delay: 1800, duration: 1400, onComplete: () => img.destroy() });
    }
  }

  /** Une mort : lignes de vitesse autour de l'écran, façon case de manga. Brèves et douces (pas de flash). */
  impact(): void {
    const g = this.scene.add.graphics().setDepth(80).setAlpha(0.55), cx = VIEW_W / 2, cy = VIEW_H / 2;
    g.fillStyle(0xfff6e8);
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + Math.random() * 0.1, w = 0.006 + Math.random() * 0.014, r = 440 + Math.random() * 170;
      g.fillTriangle(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.62, cx + Math.cos(a - w) * 900, cy + Math.sin(a - w) * 900, cx + Math.cos(a + w) * 900, cy + Math.sin(a + w) * 900);
    }
    this.scene.tweens.add({ targets: g, alpha: 0, duration: 260, onComplete: () => g.destroy() });
  }

  announce(text: string): void {
    this.banner.setText(text).setVisible(true).setScale(0.6);
    this.scene.tweens.add({ targets: this.banner, scale: 1, duration: 220, ease: 'Back.easeOut' });
    this.bannerT = 2.8;
  }

  comment(text: string): void {
    const t = this.scene.add.text(22, 0, text, {
      fontFamily: FB, fontSize: '19px', fontStyle: 'bold', color: '#141a3a', backgroundColor: '#fff6e8',
      padding: { x: 12, y: 7 }, wordWrap: { width: 560 },
    }).setDepth(100);
    this.feed.push({ text: t, t: 7 });
    while (this.feed.length > 3) this.feed.shift()!.text.destroy();
    this.layoutFeed();
  }

  private layoutFeed(): void {
    let y = VIEW_H - 72;
    for (let i = this.feed.length - 1; i >= 0; i--) {
      const it = this.feed[i];
      y -= it.text.height + 6;
      it.text.setY(y);
    }
  }

  update(dt: number, fighters: Fighter[]): void {
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.banner.setVisible(false); }
    let changed = false;
    for (const it of this.feed) {
      it.t -= dt;
      if (it.t < 1) it.text.setAlpha(Math.max(0, it.t));
    }
    while (this.feed.length && this.feed[0].t <= 0) { this.feed.shift()!.text.destroy(); changed = true; }
    if (changed) this.layoutFeed();
    this.updateChips(fighters);
  }

  private updateChips(fighters: Fighter[]): void {
    const n = fighters.length;
    if (!n) return;
    const gap = 8, w = Math.min(156, (VIEW_W - 40 - gap * (n - 1)) / n), h = 56, y = VIEW_H - h - 8;
    const x0 = (VIEW_W - (w * n + gap * (n - 1))) / 2;
    fighters.forEach((f, i) => {
      let c = this.chips.get(f.pid);
      const col = Phaser.Display.Color.HexStringToColor(PLAYER_COLORS[f.color]).color;
      if (!c) {
        const sc = this.scene;
        c = {
          bg: sc.add.graphics().setDepth(100),
          head: sc.add.image(0, 0, rigKey(f, 'portrait-calm')).setDepth(101).setScale(0.19),
          name: sc.add.text(0, 0, f.name, { fontFamily: FB, fontSize: '13px', fontStyle: 'bold', color: PLAYER_COLORS[f.color] }).setDepth(101).setStroke('#141a3a', 3),
          dmg: sc.add.text(0, 0, '0%', { fontFamily: FD, fontSize: '24px', color: '#fff6e8' }).setDepth(101).setStroke('#141a3a', 5).setOrigin(0, 0.5),
          kills: sc.add.text(0, 0, '', { fontFamily: FB, fontSize: '13px', fontStyle: 'bold', color: '#ffd166' }).setDepth(101).setOrigin(1, 0),
          weapon: sc.add.image(0, 0, 'w-batte').setDepth(101).setScale(0.38).setVisible(false),
          lastDmg: 0, lastState: '',
        };
        this.chips.set(f.pid, c);
      }
      const x = x0 + i * (w + gap);
      const out = f.state === 'ghost' || f.state === 'dead' || f.state === 'falling';
      const d = Math.round(f.dmg);
      // la couleur des dégâts passe du blanc au rouge sang
      const heat = Math.min(1, d / 150);
      const C = Phaser.Display.Color;
      const [c0, c1, k] = heat < 0.5 ? [0xfff6e8, 0xffb347, heat * 2] : [0xffb347, 0xff2a3c, (heat - 0.5) * 2];
      const dcol = C.Interpolate.ColorWithColor(C.ValueToColor(c0), C.ValueToColor(c1), 100, Math.round(k * 100));

      c.bg.clear()
        .fillStyle(0x141a3a, out ? 0.6 : 0.92).fillRoundedRect(x, y, w, h, 12)
        .fillStyle(col, out ? 0.3 : 1).fillRoundedRect(x, y, 6, h, { tl: 12, bl: 12, tr: 0, br: 0 })
        .lineStyle(2, col, out ? 0.35 : 0.9).strokeRoundedRect(x, y, w, h, 12);
      if (f.stun > 0 && !out) c.bg.lineStyle(3, 0xffd166, 0.9).strokeRoundedRect(x, y, w, h, 12);

      const mood = f.state === 'alive' ? (f.stun > 0 || f.heldBy || f.burn > 0 ? 'portrait-hurt' : d > 100 ? 'portrait-angry' : 'portrait-calm') : 'portrait-hurt';
      const hk = rigKey(f, mood as 'portrait-calm');
      if (c.head.texture.key !== hk && this.scene.textures.exists(hk)) c.head.setTexture(hk);
      c.head.setPosition(x + 30, y + h / 2 + 4).setAlpha(out ? 0.45 : 1);
      if (out) c.head.setTint(0x8fa0d0); else if (f.burn > 0) c.head.setTint(0xff9a6a); else c.head.clearTint();

      const tx = x + 56;
      c.name.setPosition(tx, y + 5).setAlpha(out ? 0.6 : 1);
      if (c.name.width > w - 62) c.name.setCrop(0, 0, w - 62, 30);
      const state = out ? 'out' : 'in';
      if (out) {
        c.dmg.setText(f.state === 'ghost' ? 'おばけ' : '✝').setColor('#c9d2ee').setFontSize(18);
      } else {
        if (d !== c.lastDmg || state !== c.lastState) c.dmg.setText(`${d}%`).setColor(Phaser.Display.Color.RGBToString(dcol.r, dcol.g, dcol.b)).setFontSize(24);
        if (d >= c.lastDmg + 3) {
          // ça tape : le chiffre saute
          this.scene.tweens.killTweensOf(c.dmg);
          c.dmg.setScale(1.45);
          this.scene.tweens.add({ targets: c.dmg, scale: 1, duration: 220, ease: 'Back.easeOut' });
        }
      }
      if (d >= c.lastDmg + 3 || d < c.lastDmg || state !== c.lastState) c.lastDmg = d;
      c.lastState = state;
      const shake = !out && f.flash > 0 ? (Math.random() - 0.5) * 6 : 0;
      c.dmg.setPosition(tx + shake, y + 36);
      c.kills.setPosition(x + w - 8, y + 6).setText(f.kills ? `☠${f.kills}` : '');
      const wt = f.weapon && !out ? weaponTexture(f.weapon) : null;
      c.weapon.setVisible(!!wt);
      if (wt) {
        if (c.weapon.texture.key !== wt) c.weapon.setTexture(wt);
        c.weapon.setPosition(x + w - 26, y + 38);
      }
    });
  }
}

/** Scène posée par-dessus l'arène, sans zoom ni défilement : l'interface y vit. */
export class HudScene extends Phaser.Scene {
  constructor() { super({ key: 'hud', active: true }); }
  create(): void { this.scene.bringToTop(); }

  /** Assombrit les bords de l'écran : l'œil va au centre, et ça fait plus « nuit ». */
  vignette(): void {
    if (!this.textures.exists('vignette')) {
      const c = this.textures.createCanvas('vignette', VIEW_W, VIEW_H)!;
      const ctx = c.getContext();
      const grd = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.35, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.62);
      grd.addColorStop(0, 'rgba(7,5,13,0)');
      grd.addColorStop(1, 'rgba(7,5,13,0.78)');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      c.refresh();
    }
    this.add.image(0, 0, 'vignette').setOrigin(0).setDepth(-5);
  }
}
