import { setTextureFilter } from '../texture-filter';
import Phaser from 'phaser';

export interface EncounterIntroOptions {
  reduced: boolean;
  holdScale: number;
  minimumReadableMs: number;
  width: number;
  height: number;
  district: string;
  encounter: string;
  enemies?: string[];
  purpose?: string;
  confirm: string;
  texture: string;
  plaque: string;
  font: string;
  displayFont: string;
  bold: string;
  gold: string;
  cyan: string;
  soft: string;
  dismiss(): void;
  finish(dismissed: boolean): void;
  accent(): void;
}

/** Pure presentation, fetched with the encounter's existing FX bundle. */
export function playEncounterIntro(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, o: EncounterIntroOptions) {
  const c = scene.add.container(0, 0);
  const { width: w, height: h } = o;
  const ids = o.enemies ?? [];
  const lesson = o.purpose ?? (ids.includes('tar_crowned_crow') ? 'Break the toll road. Winded disrupts the Crow once; its escorts still act.'
    : ids.includes('wire_hawk') ? 'Watch precedes Heavy Strike. Find your safe burst window.'
    : ids.includes('signal_gull') && ids.length > 1 ? 'The gull can recover. Thin the attackers or stop its next Tell.'
    : ids.includes('roof_rat') && ids.length === 1 ? 'Bring everyone across. Cover absorbs hits and preserves Flow.'
    : 'Read the Tells. Choose which threat needs your Wingbeats first.');
  const ruleColor = o.district === 'High Roost' ? 0xffe094 : o.district === 'Signal Spires' ? 0x8df4ff : o.district === 'Canal Markets' ? 0xf0b865 : 0x8abed8;
  const topBar = scene.add.rectangle(w / 2, 108, w, 96, 0x05080e, 1);
  const botBar = scene.add.rectangle(w / 2, 626, w, 106, 0x05080e, 1);
  const topRule = scene.add.rectangle(w / 2, 155, w - 120, 1.5, ruleColor, 0.65);
  const botRule = scene.add.rectangle(w / 2, 574, w - 120, 1.5, ruleColor, 0.65);
  c.add([
    scene.add.rectangle(w / 2, h / 2, w, h, 0x020409, 0.54),
    topBar,
    botBar,
    topRule,
    botRule,
  ]);
  let crestGlow: Phaser.GameObjects.Image | undefined;
  if (scene.textures.exists(o.texture)) {
    setTextureFilter(scene.textures.get(o.texture), Phaser.Textures.FilterMode.LINEAR);
    crestGlow = scene.add.image(w / 2, 356, o.texture).setDisplaySize(706, 282)
      .setAlpha(o.reduced ? 0.34 : 0.48).setBlendMode(Phaser.BlendModes.ADD).setName('combat-encounter-intro');
    c.add([
      crestGlow,
      scene.add.image(w / 2, 356, o.texture).setDisplaySize(566, 226)
        .setAlpha(o.reduced ? 0.76 : 0.9).setName('combat-encounter-intro'),
    ]);
  }
  // The authored crest supplies the accent; no diagonal flat line across art.
  const kicker = scene.add.text(74, 80, o.district === 'High Roost' ? 'SUMMIT CROSSING' : o.district === 'Signal Spires' ? 'SIGNAL CROSSING' : o.district === 'Canal Markets' ? 'CANAL CROSSING' : 'ROOFLINE CONTACT', { fontFamily: o.font, fontSize: '19px', fontStyle: o.bold, color: o.cyan });
  const distTitle = scene.add.text(74, 112, o.district, { fontFamily: o.displayFont, fontSize: '23px', fontStyle: o.bold,
    color: o.gold, stroke: '#000000', strokeThickness: 4 });
  c.add([kicker, distTitle]);
  if (scene.textures.exists(o.plaque)) {
    setTextureFilter(scene.textures.get(o.plaque), Phaser.Textures.FilterMode.LINEAR);
    const plaque = scene.add.image(w - 180, 598, o.plaque);
    c.add(plaque.setScale(Math.min(328 / plaque.width, 58 / plaque.height))
      .setAlpha(o.reduced ? 0.66 : 0.76).setName('combat-encounter-plaque'));
  }
  const encTitle = scene.add.text(w - 74, 588, o.encounter, { fontFamily: o.font, fontSize: '21px', fontStyle: o.bold,
    color: '#ffd5cc', stroke: '#000000', strokeThickness: 4 }).setOrigin(1, 0);
  const purposeText = scene.add.text(w - 74, o.purpose ? 622 : 634, lesson, { fontFamily: o.font, fontSize: o.purpose ? '16px' : '18px', color: o.soft,
    wordWrap: { width: o.purpose ? 1020 : 760 }, align: 'right', resolution: 2 }).setOrigin(1, 0).setName('opening-encounter-purpose');
  c.add([encTitle, purposeText]);
  const hit = scene.add.rectangle(w / 2, h / 2, w, h, 0, 0.001)
    .setInteractive({ useHandCursor: true }).setName('combat-intro-dismiss-hit').on('pointerdown', o.dismiss);
  c.add([
    hit,
    scene.add.text(w / 2, h - 44, `${o.confirm.toUpperCase()} / TAP  TAKE THE BEAT`, {
      fontFamily: o.font, fontSize: '21px', fontStyle: o.bold, color: '#dffbff', stroke: '#020409', strokeThickness: 3,
    }).setOrigin(0.5).setName('combat-intro-dismiss-label'),
  ]);
  layer.add(c);
  let finished = false;
  let timer: Phaser.Time.TimerEvent | undefined;
  const animated = [c, topBar, botBar, topRule, botRule, kicker, distTitle, encTitle, purposeText, ...(crestGlow ? [crestGlow] : [])];
  const finish = (dismissed: boolean) => {
    if (finished) return;
    finished = true;
    timer?.remove(false);
    scene.tweens.killTweensOf(animated);
    c.destroy(true);
    o.finish(dismissed);
  };
  c.once(Phaser.GameObjects.Events.DESTROY, () => { timer?.remove(false); scene.tweens.killTweensOf(animated); });
  if (o.reduced) timer = scene.time.delayedCall(o.minimumReadableMs, () => finish(false));
  else {
    c.setAlpha(0);
    topBar.y -= 28; topRule.y -= 28; topRule.scaleX = 0.25;
    botBar.y += 28; botRule.y += 28; botRule.scaleX = 0.25;
    scene.tweens.add({ targets: [topBar, topRule], y: '+=28', scaleX: 1, duration: 165, ease: 'Cubic.easeOut' });
    scene.tweens.add({ targets: [botBar, botRule], y: '-=28', scaleX: 1, duration: 165, ease: 'Cubic.easeOut' });
    if (crestGlow) {
      const sx = crestGlow.scaleX, sy = crestGlow.scaleY;
      crestGlow.setScale(sx * 1.07, sy * 1.07);
      scene.tweens.add({ targets: crestGlow, scaleX: sx, scaleY: sy, duration: 280, ease: 'Cubic.easeOut' });
    }
    [kicker, distTitle].forEach((t, idx) => {
      const ox = t.x;
      t.setX(ox - 10);
      scene.tweens.add({ targets: t, x: ox, delay: 25 + idx * 38, duration: 170, ease: 'Cubic.easeOut' });
    });
    [encTitle, purposeText].forEach((t, idx) => {
      const ox = t.x;
      t.setX(ox + 10);
      scene.tweens.add({ targets: t, x: ox, delay: 55 + idx * 38, duration: 170, ease: 'Cubic.easeOut' });
    });
    scene.tweens.add({ targets: c, alpha: 1, duration: 180, ease: 'Quad.easeOut', yoyo: true,
      hold: Math.round(1360 * o.holdScale), onComplete: () => finish(false) });
    o.accent();
  }
  return () => finish(true);
}
