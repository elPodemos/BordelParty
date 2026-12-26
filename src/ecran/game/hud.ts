// Affichage par-dessus l'arène : chrono, annonces, commentaires et bandeau des joueurs.
import Phaser from 'phaser';
import { PLAYER_COLORS } from '../../shared/protocol';
import { VIEW_H, VIEW_W } from './geometry';
import type { Fighter } from './fighter';

const FD = "'Reggae One', sans-serif";
const FB = "'Zen Maru Gothic', sans-serif";

export class Hud {
  private timerBg: Phaser.GameObjects.Graphics;
  private timerLabel: Phaser.GameObjects.Text;
  private timerText: Phaser.GameObjects.Text;
  private banner: Phaser.GameObjects.Text;
  private bannerT = 0;
  private center: Phaser.GameObjects.Text;
  private eventText: Phaser.GameObjects.Text;
  private feed: { text: Phaser.GameObjects.Text; t: number }[] = [];
  private chips = new Map<string, { bg: Phaser.GameObjects.Graphics; name: Phaser.GameObjects.Text; state: Phaser.GameObjects.Text }>();

  constructor(private scene: Phaser.Scene) {
    this.timerBg = scene.add.graphics().setDepth(100);
    this.timerBg.fillStyle(0x141a3a, 0.9).fillRoundedRect(18, 16, 150, 76, 12).lineStyle(2, 0xffb347).strokeRoundedRect(18, 16, 150, 76, 12);
    this.timerLabel = scene.add.text(34, 24, 'TEMPS', { fontFamily: FB, fontSize: '13px', color: '#ffd9b0' }).setDepth(100);
    this.timerText = scene.add.text(34, 40, '3:00', { fontFamily: FD, fontSize: '38px', color: '#fff6e8' }).setDepth(100);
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
      return;
    }
    const s = Math.max(0, Math.ceil(seconds));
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
    let y = VIEW_H - 62;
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
    const gap = 8, w = Math.min(150, (VIEW_W - 40 - gap * (n - 1)) / n), y = VIEW_H - 50;
    const x0 = (VIEW_W - (w * n + gap * (n - 1))) / 2;
    fighters.forEach((f, i) => {
      let c = this.chips.get(f.pid);
      if (!c) {
        c = {
          bg: this.scene.add.graphics().setDepth(100),
          name: this.scene.add.text(0, 0, f.name, { fontFamily: FB, fontSize: '15px', fontStyle: 'bold', color: '#fff6e8' }).setDepth(100),
          state: this.scene.add.text(0, 0, '', { fontFamily: FB, fontSize: '12px', color: '#06d6a0' }).setDepth(100),
        };
        this.chips.set(f.pid, c);
      }
      const x = x0 + i * (w + gap);
      const ghost = f.state === 'ghost' || f.state === 'dead';
      c.bg.clear().fillStyle(0x141a3a, ghost ? 0.7 : 0.92).fillRoundedRect(x, y, w, 40, 10)
        .lineStyle(2, Phaser.Display.Color.HexStringToColor(PLAYER_COLORS[f.color]).color, ghost ? 0.4 : 1).strokeRoundedRect(x, y, w, 40, 10)
        .fillStyle(Phaser.Display.Color.HexStringToColor(PLAYER_COLORS[f.color]).color, ghost ? 0.4 : 1).fillCircle(x + 14, y + 20, 6);
      c.name.setPosition(x + 26, y + 3).setAlpha(ghost ? 0.6 : 1);
      if (c.name.width > w - 32) c.name.setCrop(0, 0, w - 32, 30);
      const kills = f.kills ? ` · ${f.kills} kill${f.kills > 1 ? 's' : ''}` : '';
      c.state.setPosition(x + 26, y + 21).setText((ghost ? 'FANTÔME' : `${Math.round(f.dmg)} %`) + kills).setColor(ghost ? '#c9d2ee' : '#06d6a0');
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
