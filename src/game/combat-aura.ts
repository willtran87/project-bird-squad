import Phaser from 'phaser';
import type { BattleScene } from '../scenes/battle-scene';
import type { battleActors } from './battle/actors';
import { prefersLeanEffects } from './graphics-quality';
import type { HapticMoment } from './haptic-dispatch';
import { pulseHaptic } from './haptics';
import { birdAudio } from './shared/bird-audio-director';

export function fireCombatHaptic(scene: Phaser.Scene, moment: HapticMoment) {
  pulseHaptic(scene, moment);
}

let cursorStyleInstalled = false;
function installCursorStyles() {
  if (cursorStyleInstalled || typeof document === 'undefined') return;
  cursorStyleInstalled = true;
  const el = document.createElement('style');
  el.id = 'bs-tactical-cursors';
  el.textContent = [
    `canvas[data-cursor="grab"]{cursor:grab !important;}`,
    `canvas[data-cursor="grabbing"]{cursor:grabbing !important;}`,
    `canvas[data-cursor="target"]{cursor:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='7' fill='none' stroke='%23ffe1a3' stroke-width='1.8'/%3E%3Cpath d='M12 2v4M12 18v4M2 12h4M18 12h4' stroke='%238df4ff' stroke-width='1.8' stroke-linecap='round'/%3E%3Ccircle cx='12' cy='12' r='1.8' fill='%23ffe1a3'/%3E%3C/svg%3E") 12 12,crosshair !important;}`,
  ].join('');
  document.head.appendChild(el);
}

const auraInstalled = new WeakSet<Phaser.Scene>();

export function dressCombatAura(scene: BattleScene) {
  if (auraInstalled.has(scene)) return;
  auraInstalled.add(scene);
  installCursorStyles();
  const onNum = (group: Phaser.GameObjects.Container, plate: Phaser.GameObjects.Rectangle, kind: string, reduced: boolean) =>
    dressNumberMotion(scene, group, plate, kind, reduced);
  const onTrig = (card: Phaser.GameObjects.Container, reduced: boolean) =>
    dressTriggerGlint(scene, card, reduced);
  const onHaptic = (moment: HapticMoment) => fireCombatHaptic(scene, moment);
  const onSupply = (filled: number, cap: number, timing: string | undefined, armed: boolean, add: (o: Phaser.GameObjects.GameObject) => void) => {
    const g = scene.add.graphics().setName('supply-satchel-trim');
    const bezel = timing === 'combat' ? 0x8df4ff : timing === 'route' ? 0xf2c97d : 0xffe1a3;
    if (timing) {
      g.fillStyle(bezel, armed ? 0.2 : 0.1).fillCircle(594, 234, 48);
      g.lineStyle(armed ? 2.2 : 1.5, armed ? 0xffe1a3 : bezel, armed ? 0.95 : 0.68).strokeCircle(594, 234, 46);
    }
    const slots = Math.min(8, Math.max(0, cap));
    for (let i = 0; i < slots; i += 1) {
      const sx = 936 - (slots - 1 - i) * 20, sy = 127;
      if (i < filled) g.fillStyle(0xf2c97d, 0.88).fillRoundedRect(sx - 6, sy - 6, 12, 12, 3);
      else g.lineStyle(1.3, 0x6f8799, 0.65).strokeRoundedRect(sx - 6, sy - 6, 12, 12, 3);
    }
    add(g);
  };
  let tether: Phaser.GameObjects.Graphics | undefined;
  let lastBlock: number | undefined;
  let lastMolt: boolean | undefined;
  let lastCritical: boolean | undefined;
  let lastSatchel = false;
  let lastTerm = '';
  const enemyBlocks = new Map<string, number>();
  const enemyLive = new Map<string, { alive: boolean; x: number; y: number; s: number }>();
  const onPaint = (
    top: Phaser.GameObjects.Container,
    aura: Phaser.GameObjects.Graphics | undefined,
    point: { x: number; y: number } | undefined,
    stage: ReturnType<typeof battleActors> | undefined,
    lean: boolean,
    still: boolean,
    t: number,
    flashScale: number,
  ) => {
    const flock = scene.flock;
    const live = scene.mode === 'battle' && !scene.combatIntroActive;
    if (flock) {
      paintFlockStanceAura(aura, point, flock, lean, still, t, flashScale);
      const molt = Boolean(flock.molt);
      const crit = live && flock.hp > 0 && flock.hp / Math.max(1, flock.maxHp) <= 0.2;
      if (crit !== lastCritical) {
        lastCritical = crit;
        void import('./audio-ambience').then(m => m.setAmbienceCritical(crit)).catch(() => undefined);
      }
      if (live && lastMolt === false && molt) pulseHaptic(scene, 'molt');
      if (live && lastBlock !== undefined && lastBlock > 0 && flock.block === 0 && point) {
        burstCoverShatter(scene, top, point.x + 18, point.y - 74, true, lean, still);
      }
      lastMolt = molt;
      lastBlock = flock.block;
    }
    const satchelOpen = Boolean(scene.supplyDrawerOpen);
    if (satchelOpen && !lastSatchel) birdAudio.play('satchelOpen');
    lastSatchel = satchelOpen;
    for (const enemy of scene.enemies ?? []) {
      const prev = enemyBlocks.get(enemy.id);
      const ep = stage?.visualPoint(`enemy:${enemy.id}`);
      const sc = stage?.actors.get(`enemy:${enemy.id}`)?.scale ?? 1;
      if (live && prev !== undefined && prev > 0 && enemy.block === 0 && ep) {
        burstCoverShatter(scene, top, ep.x, ep.y - 44, false, lean, still);
      }
      const was = enemyLive.get(enemy.id);
      if (live && was?.alive && enemy.hp <= 0) {
        burstEnemyDissolve(scene, top, ep?.x ?? was.x, ep?.y ?? was.y, sc || was.s, lean, still);
      }
      enemyBlocks.set(enemy.id, enemy.block);
      enemyLive.set(enemy.id, { alive: enemy.hp > 0, x: ep?.x ?? was?.x ?? 900, y: ep?.y ?? was?.y ?? 320, s: sc });
    }
    const termNow = (scene as unknown as { activeTermIntroduction?: { term?: string; accent?: number } }).activeTermIntroduction?.term ?? '';
    if (termNow && termNow !== lastTerm && !still && !lean) {
      const gBanner = scene.root?.getByName('first-combat-guidance') as (Phaser.GameObjects.Rectangle & { strokeColor: number }) | null;
      if (gBanner) {
        const sweep = scene.add.rectangle(gBanner.x - 280, gBanner.y, 28, 52, gBanner.strokeColor || 0x8df4ff, 0.36).setBlendMode(Phaser.BlendModes.ADD);
        top.add(sweep);
        scene.tweens.add({ targets: sweep, x: gBanner.x + 280, alpha: 0, duration: 280, ease: 'Cubic.easeOut', onComplete: () => sweep.destroy() });
      }
    }
    if (flock) {
      const cradle = scene.root?.getByName('combat-flow-cradle') as Phaser.GameObjects.Graphics | null;
      if (cradle && !cradle.getData('auraPainted')) {
        const prevPips = scene.root?.list.filter(c => c.name === 'combat-flow-preview-pip').length ?? 0;
        paintFlockFlow(cradle, flock.flow, flock.flowMax, flock.flow + prevPips, 0xd8bc77, () => {});
      }
    }
    lastTerm = termNow;
    tether = paintSelectionTether(scene, top, tether, stage, lean, still, t, flashScale);
  };
  const onFxChoreo = (
    kind: 'cast' | 'hit' | 'ward' | 'draw',
    layer: Phaser.GameObjects.Container,
    x: number,
    y: number,
    color: number,
    scale = 1,
  ) => {
    if (prefersLeanEffects() || !layer?.active) return;
    const g = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setName(`combat-${kind}-choreo`);
    layer.add(g);
    const star = (cx: number, cy: number, ro: number, ri: number, rot: number, col: number, al: number) => {
      if (al <= 0.01) return;
      const pts: Phaser.Math.Vector2[] = [];
      for (let k = 0; k < 8; k += 1) {
        const a = rot + (k * Math.PI) / 4, r = k % 2 === 0 ? ro : ri;
        pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
      }
      g.fillStyle(col, al).fillPoints(pts, true);
    };
    const plume = (cx: number, cy: number, len: number, wid: number, ang: number, bank: number, col: number, al: number) => {
      if (al <= 0.01) return;
      const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
      const w = wid * (0.35 + 0.65 * Math.abs(bank)), nx = -Math.sin(ang) * w, ny = Math.cos(ang) * w;
      g.fillStyle(col, al)
        .fillTriangle(cx + dx, cy + dy, cx + dx * 0.1 + nx, cy + dy * 0.1 + ny, cx - dx * 0.85, cy - dy * 0.85)
        .fillTriangle(cx + dx, cy + dy, cx - dx * 0.85, cy - dy * 0.85, cx - dx * 0.15 - nx * 0.72, cy - dy * 0.15 - ny * 0.72);
      g.lineStyle(1, 0xfff9ea, al * 0.8).lineBetween(cx - dx * 0.95, cy - dy * 0.95, cx + dx * 0.9, cy + dy * 0.9);
    };
    const dur = kind === 'hit' ? 280 : kind === 'ward' ? 340 : kind === 'cast' ? 380 : 520;
    const st = { u: 0.04 };
    const drawAt = (u: number) => {
      if (!g.active) return;
      g.clear();
      const fade = 1 - Math.pow(u, 1.65);
      if (kind === 'cast') {
        const rOut = (46 + u * 54) * scale, rIn = (28 + u * 32) * scale;
        g.lineStyle(1.8, color, 0.72 * fade).strokeCircle(x, y, rOut);
        g.lineStyle(1.2, 0xffe6a8, 0.58 * fade).strokeCircle(x, y, rIn);
        for (let k = 0; k < 4; k += 1) {
          const a = u * 0.6 + (k * Math.PI) / 2;
          star(x + Math.cos(a) * rOut, y + Math.sin(a) * rOut, 6.5 * scale, 1.8 * scale, a, 0xfff3d0, 0.86 * fade);
          const b = -u * 0.75 + (k * Math.PI) / 2 + Math.PI / 4;
          plume(x + Math.cos(b) * (rIn + u * 18 * scale), y + Math.sin(b) * (rIn + u * 18 * scale), 10 * scale, 3 * scale, b, Math.cos(u * 7 + k), color, 0.78 * fade);
        }
      } else if (kind === 'hit') {
        const r = (18 + u * 58) * scale;
        g.lineStyle(2.2 * scale, color, 0.78 * fade).strokeEllipse(x, y, r * 2.1, r * 1.65);
        g.lineStyle(1.1 * scale, 0xfff9ea, 0.62 * fade).strokeCircle(x, y, r * 0.78);
        if (u < 0.42) {
          const sf = (1 - u / 0.42) * 0.92;
          star(x, y, (26 + u * 22) * scale, 3.6 * scale, 0.24, 0xfff9ea, sf);
        }
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * Math.PI * 2 + 0.2, r0 = (12 + u * 32) * scale, r1 = (24 + u * 64) * scale;
          g.lineStyle((i % 2 === 0 ? 2 : 1.3) * scale, i % 2 === 0 ? 0xfff3d0 : color, 0.84 * fade)
            .lineBetween(x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * r1, y + Math.sin(a) * r1);
        }
      } else if (kind === 'ward') {
        const rx = (68 + u * 62) * scale, ry = (28 + u * 26) * scale;
        g.lineStyle(2 * scale, 0x8df4ff, 0.72 * fade).strokeEllipse(x, y, rx * 2, ry * 2);
        g.lineStyle(1.2 * scale, 0xffe6a8, 0.54 * fade).strokeEllipse(x, y, rx * 1.68, ry * 1.62);
        for (let k = 0; k < 6; k += 1) {
          const a = -Math.PI * 0.82 + (k / 5) * Math.PI * 0.64;
          star(x + Math.cos(a) * rx * 0.88, y + Math.sin(a) * ry * 1.15, 5.5 * scale, 1.6 * scale, a + u, 0xdff8ff, 0.82 * fade);
        }
      } else {
        const head = Math.min(1, 0.16 + u * 1.32), tail = Math.max(0, u * 1.22 - 0.52);
        for (let s = 0; s < 10; s += 1) {
          const a = tail + (head - tail) * (s / 10), b = tail + (head - tail) * ((s + 1) / 10);
          const px0 = x - 52 * scale + a * 124 * scale, py0 = y + 26 * scale - a * 52 * scale - Math.sin(a * Math.PI) * 14 * scale;
          const px1 = x - 52 * scale + b * 124 * scale, py1 = y + 26 * scale - b * 52 * scale - Math.sin(b * Math.PI) * 14 * scale;
          const env = Math.sin((Math.PI * (s + 1)) / 10);
          g.lineStyle((1.4 + env * 4.2) * scale, 0x8df4ff, 0.42 * fade * env).lineBetween(px0, py0, px1, py1);
          g.lineStyle((0.8 + env * 1.8) * scale, 0xffe6a8, 0.74 * fade * env).lineBetween(px0, py0 - 1.5, px1, py1 - 1.5);
        }
        for (let i = 0; i < 5; i += 1) {
          const px = x - 34 * scale + (i * 18 + u * 54) * scale, py = y + (16 - i * 8 - u * 24) * scale;
          plume(px, py, 10 * scale, 3.2 * scale, -0.38 + Math.sin(u * 5 + i) * 0.25, Math.cos(u * 7 + i), i % 2 ? 0xffe6a8 : 0x8df4ff, 0.8 * fade);
        }
      }
    };
    drawAt(0.04);
    scene.tweens.add({ targets: st, u: 1, duration: dur, ease: 'Cubic.easeOut', onUpdate: () => drawAt(st.u), onComplete: () => g.destroy() });
  };
  scene.events.on('combat-aura-number', onNum);
  scene.events.on('combat-aura-trigger', onTrig);
  scene.events.on('combat-aura-haptic', onHaptic);
  scene.events.on('combat-aura-paint', onPaint);
  scene.events.on('supply-drawer', onSupply);
  scene.events.on('paint-life-icon', paintLifeIcon);
  scene.events.on('paint-rarity-frame', paintRarityFrame);
  scene.events.on('combat-shield', paintWingShield);
  scene.events.on('paint-flock-flow', paintFlockFlow);
  scene.events.on('combat-flourish', paintLeaderFlourish);
  scene.events.on('fx-streak', paintFxStreak);
  scene.events.on('combat-setpiece', paintCombatSetPiece);
  scene.events.on('combat-fx-choreo', onFxChoreo);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    auraInstalled.delete(scene);
    if (scene.game?.canvas) delete scene.game.canvas.dataset.cursor;
    scene.events.off('combat-aura-number', onNum);
    scene.events.off('combat-aura-trigger', onTrig);
    scene.events.off('combat-aura-haptic', onHaptic);
    scene.events.off('combat-aura-paint', onPaint);
    scene.events.off('supply-drawer', onSupply);
    scene.events.off('paint-life-icon', paintLifeIcon);
    scene.events.off('paint-rarity-frame', paintRarityFrame);
    scene.events.off('combat-shield', paintWingShield);
    scene.events.off('paint-flock-flow', paintFlockFlow);
    scene.events.off('combat-flourish', paintLeaderFlourish);
    scene.events.off('fx-streak', paintFxStreak);
    scene.events.off('combat-setpiece', paintCombatSetPiece);
    scene.events.off('combat-fx-choreo', onFxChoreo);
  });
}

function paintFxStreak(
  slash: Phaser.GameObjects.Graphics, x1: number, y1: number, x2: number, y2: number, color: number, mark: () => void,
) {
  const dx = x2 - x1, dy = y2 - y1, distance = Math.max(1, Math.hypot(dx, dy));
  const bow = Math.min(34, distance * 0.085) * (dx >= 0 ? -1 : 1);
  const cx = (x1 + x2) * 0.5 - (dy / distance) * bow, cy = (y1 + y2) * 0.5 + (dx / distance) * bow;
  for (let s = 0; s < 8; s += 1) {
    const u0 = s / 8, u1 = (s + 1) / 8, w = Math.sin(Math.PI * Math.pow(u1, 0.72));
    const qx = (u: number) => (1 - u) * (1 - u) * x1 + 2 * (1 - u) * u * cx + u * u * x2;
    const qy = (u: number) => (1 - u) * (1 - u) * y1 + 2 * (1 - u) * u * cy + u * u * y2;
    slash.lineStyle(1.2 + w * 5.2, color, 0.24 + w * 0.68).lineBetween(qx(u0), qy(u0), qx(u1), qy(u1));
    slash.lineStyle(0.6 + w * 1.8, 0xffffff, 0.2 + w * 0.52).lineBetween(qx(u0), qy(u0), qx(u1), qy(u1));
  }
  mark();
}

function paintCombatSetPiece(kind: string, g: Phaser.GameObjects.Graphics, p: Record<string, unknown>, mark: () => void) {
  if (kind === 'boss') {
    const bx = p.bx as number, y = p.y as number, alpha = p.alpha as number, fs = p.fs as number;
    const glow = p.glow as Phaser.GameObjects.Graphics;
    glow.clear().fillStyle(0xff5a42, 0.18 * alpha * fs).fillEllipse(bx, y, 660, 110);
    g.clear().lineStyle(1.4, 0xffe1a3, 0.78 * alpha)
      .lineBetween(bx - 330, y, bx - 262, y).lineBetween(bx + 262, y, bx + 330, y);
    for (const [cx0, cy0, sx, sy] of [[bx - 250, y - 28, 1, 1], [bx + 250, y - 28, -1, 1], [bx - 250, y + 28, 1, -1], [bx + 250, y + 28, -1, -1]] as const) {
      g.lineBetween(cx0, cy0, cx0 + sx * 12, cy0).lineBetween(cx0, cy0, cx0, cy0 + sy * 10);
    }
    g.fillStyle(0xff8a6b, 0.9 * alpha).fillTriangle(bx, y - 39, bx + 6, y - 34, bx, y - 29).fillTriangle(bx, y - 39, bx - 6, y - 34, bx, y - 29);
  } else if (kind === 'ring') {
    const x = p.x as number, y = p.y as number, color = p.color as number, radius = p.radius as number;
    const k = p.k as number, t = p.t as number, count = p.count as number, fs = p.fs as number, fade = 1 - t;
    g.clear().lineStyle(3.2 * (1 - t * 0.4), color, 0.85 * fade).strokeEllipse(x, y, radius * 2 * k, radius * 1.45 * k);
    g.lineStyle(1.6, 0xffffff, 0.55 * fade * fs).strokeCircle(x, y, radius * 0.62 * k);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + i * 0.21, r = radius * (0.78 + (i % 3) * 0.18) * k;
      const tip = r + (14 - 8 * t), px = -Math.sin(a) * 2.6, py = Math.cos(a) * 2.6;
      const bx = x + Math.cos(a) * r, by = y + Math.sin(a) * r * 0.82;
      const tx = x + Math.cos(a) * tip, ty = y + Math.sin(a) * tip * 0.82;
      g.fillStyle(i % 2 ? color : 0xfff3d0, 0.92 * fade).fillTriangle(tx, ty, bx + px, by + py, bx - px, by - py);
    }
  } else if (kind === 'finishing') {
    const cx = p.cx as number, cy = p.cy as number, s = p.s as number, t = p.t as number, k = p.k as number;
    const a = k * (1 - t) * (t < 0.1 ? t / 0.1 : 1), sc = 1 + t * 0.85, arm = (95 * s) * (1 - t * 0.35);
    g.clear().fillStyle(0xffcf78, a * 0.42).fillCircle(cx, cy, 82 * s * sc);
    g.fillStyle(0xfff9e6, a * 0.88).fillCircle(cx, cy, 34 * s * (1 - t * 0.4));
    for (const ang of [-0.35, 1.22]) {
      const dx = Math.cos(ang) * arm, dy = Math.sin(ang) * arm, nx = -Math.sin(ang) * 4, ny = Math.cos(ang) * 4;
      g.fillStyle(0xfff9e6, a * 0.92).fillTriangle(cx + dx, cy + dy, cx + nx, cy + ny, cx - nx, cy - ny)
        .fillTriangle(cx - dx, cy - dy, cx + nx, cy + ny, cx - nx, cy - ny);
    }
  } else if (kind === 'victory') {
    const cx = p.cx as number, h = p.h as number, fade = p.fade as number;
    g.clear();
    for (const [off, bw, al] of [[-95, 85, 0.11], [0, 150, 0.2], [105, 95, 0.12]] as const) {
      const rx = cx + off;
      g.fillStyle(0xffe4a0, al * fade)
        .fillTriangle(rx - bw * 0.35, 0, rx + bw * 0.35, 0, rx - bw * 0.85, h)
        .fillTriangle(rx + bw * 0.35, 0, rx + bw * 0.15, h, rx - bw * 0.85, h);
    }
  } else if (kind === 'waymark') {
    const sx = p.sx as number, sy = p.sy as number, t = p.t as number, head = p.head as number, tail = p.tail as number;
    const curves = p.curves as Phaser.Curves.QuadraticBezier[];
    const fade = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
    g.clear();
    if (t < 0.4) g.lineStyle(1.5, 0xc9a6ff, (1 - t / 0.4) * 0.7).strokeCircle(sx, sy, 8 + t * 44);
    for (const curve of curves) {
      for (let i = 0; i < 10; i += 1) {
        const u0 = tail + (head - tail) * (i / 10), u1 = tail + (head - tail) * ((i + 1) / 10);
        const p0 = curve.getPoint(u0), p1 = curve.getPoint(u1);
        g.lineStyle(1 + (i / 10) * 3.2, 0xc9a6ff, (0.2 + 0.65 * (i / 10)) * fade).lineBetween(p0.x, p0.y, p1.x, p1.y);
      }
      const hp = curve.getPoint(head);
      g.fillStyle(0xc9a6ff, 0.35 * fade).fillCircle(hp.x, hp.y, 10);
      g.fillStyle(0xf8f0ff, 0.95 * fade).fillCircle(hp.x, hp.y, 4);
    }
  } else if (kind === 'enemy-cover') {
    const point = p.point as { x: number; y: number }, s = p.s as number, pulse = p.pulse as number, k = p.k as number;
    const cx = point.x + 18 * s, cy = point.y - 52 * s, r = 96 * s;
    for (let seg = -5; seg <= 5; seg++) {
      const a0 = Math.PI + seg * 0.064, a1 = a0 + 0.06, taper = 1 - Math.abs(seg) / 6;
      g.lineStyle((1.2 + 3.4 * taper) * s, 0x7acbff, (0.2 + 0.28 * pulse) * taper * k);
      g.lineBetween(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
      g.lineStyle((0.8 + 1.4 * taper) * s, 0xe8f9ff, (0.24 + 0.32 * pulse) * taper * k);
      g.lineBetween(cx + 4 * s + Math.cos(a0) * (r - 6 * s), cy + Math.sin(a0) * (r - 6 * s), cx + 4 * s + Math.cos(a1) * (r - 6 * s), cy + Math.sin(a1) * (r - 6 * s));
    }
  } else if (kind === 'edge') {
    const w = p.w as number, h = p.h as number, color = p.color as number, a = p.a as number;
    if (p.webgl) {
      g.fillGradientStyle(color, color, color, color, a, a, 0, 0).fillRect(0, 0, w, 58);
      g.fillGradientStyle(color, color, color, color, 0, 0, a, a).fillRect(0, h - 58, w, 58);
      g.fillGradientStyle(color, color, color, color, a * 0.85, 0, a * 0.85, 0).fillRect(0, 0, 72, h);
      g.fillGradientStyle(color, color, color, color, 0, a * 0.85, 0, a * 0.85).fillRect(w - 72, 0, 72, h);
    } else g.lineStyle(10, color, a).strokeRect(5, 5, w - 10, h - 10);
  } else if (kind === 'defeat') {
    const w = p.w as number, h = p.h as number, a = p.a as number;
    if (p.webgl) {
      g.fillGradientStyle(0x03060c, 0x03060c, 0x03060c, 0x03060c, a, a, 0, 0).fillRect(0, 0, w, 130);
      g.fillGradientStyle(0x03060c, 0x03060c, 0x03060c, 0x03060c, 0, 0, a, a).fillRect(0, h - 130, w, 130);
      g.fillGradientStyle(0x03060c, 0x03060c, 0x03060c, 0x03060c, a * 0.85, 0, a * 0.85, 0).fillRect(0, 0, 160, h);
      g.fillGradientStyle(0x03060c, 0x03060c, 0x03060c, 0x03060c, 0, a * 0.85, 0, a * 0.85).fillRect(w - 160, 0, 160, h);
    } else g.fillStyle(0x03060c, a * 0.5).fillRect(0, 0, w, h);
  } else if (kind === 'feathers') {
    const objs = p.objs as Array<Phaser.GameObjects.Image | Phaser.GameObjects.Graphics>;
    const x = p.x as number, y = p.y as number, count = p.count as number, color = p.color as number;
    const spread = p.spread as number, down = p.down as boolean, hasTex = p.hasTex as boolean, k = p.k as number, t = p.t as number;
    objs.forEach((obj, i) => {
      if (!hasTex && !obj.getData('drawn')) {
        const pts = [[0, -10], [3.8, -4], [2.8, 4], [0, 10], [-2.2, 5], [-3.2, -3]].map(([px, py]) => new Phaser.Math.Vector2(px, py));
        (obj as Phaser.GameObjects.Graphics).clear().fillStyle(color, 0.94).fillPoints(pts, true).lineStyle(1.2, 0xfff6e5, 0.72).lineBetween(0, -9, 0, 10);
        obj.setData('drawn', true);
      }
      const a = count === 1 ? Math.PI / 2 : down ? Math.PI * (0.15 + 0.7 * i / (count - 1)) : (i / count) * Math.PI * 2 + 0.3;
      const v = spread * (0.6 + ((i * 37) % 10) / 25), spin = (i % 2 ? 1 : -1) * (68 + i * 9);
      const sway = Math.sin(t * 6.5 + i * 1.7) * 14 * t;
      const bank = hasTex ? 0.22 + 0.26 * Math.abs(Math.cos(t * 7.5 + i)) : 0.75 + 0.25 * Math.abs(Math.cos(t * 7.5 + i));
      obj.setPosition(x + Math.cos(a) * v * k + sway, y + Math.sin(a) * v * k + (count === 1 ? 58 * t : 32 * t * t))
        .setAngle(spin * k + Math.cos(t * 6.5 + i) * 18)
        .setScale(hasTex ? 0.48 : 1, bank)
        .setAlpha(1 - t * t);
    });
  }
  mark();
}

const FRAME_INK: Record<string, { line: string; bright: string; width: number; bracket: number }> = {
  common: { line: 'rgba(164,178,194,0.5)', bright: '#c5d0dc', width: 1, bracket: 0 },
  uncommon: { line: 'rgba(146,222,204,0.8)', bright: '#d6fff5', width: 1.25, bracket: 15 },
  rare: { line: '#f0c050', bright: '#ffe69a', width: 1.75, bracket: 21 },
  legendary: { line: '#f6cf6a', bright: '#fff3c9', width: 2.5, bracket: 27 },
};

function paintRarityFrame(ctx: CanvasRenderingContext2D, rarity: string, w: number, h: number, mark: () => void) {
  const ink = FRAME_INK[rarity] ?? FRAME_INK.common, inset = 5.5;
  const rPath = (x: number, y: number, rw: number, rh: number, r: number) => {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + rw, y, x + rw, y + rh, r); ctx.arcTo(x + rw, y + rh, x, y + rh, r);
    ctx.arcTo(x, y + rh, x, y, r); ctx.arcTo(x, y, x + rw, y, r); ctx.closePath();
  };
  const dia = (x: number, y: number, r: number) => {
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill();
  };
  ctx.lineJoin = 'round';
  const lip = (y0: number, y1: number, c0: string, c1: string, y: number, hh: number) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, c0); g.addColorStop(1, c1);
    ctx.fillStyle = g; rPath(inset, y, w - inset * 2, hh, 6); ctx.fill();
  };
  lip(inset, inset + 26, 'rgba(235,248,255,0.12)', 'rgba(235,248,255,0)', inset, 26);
  lip(h - inset - 30, h - inset, 'rgba(2,5,10,0)', 'rgba(2,5,10,0.34)', h - inset - 30, 30);
  let stroke: string | CanvasGradient = ink.line, bright: string | CanvasGradient = ink.bright;
  if (rarity === 'legendary') {
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    for (const [stop, color] of [[0, '#ffe08a'], [0.3, '#ff9fb4'], [0.55, '#c9a2ff'], [0.8, '#8fe6ff'], [1, '#ffe08a']] as const) gradient.addColorStop(stop, color);
    stroke = gradient; bright = gradient;
  }
  ctx.strokeStyle = stroke; ctx.lineWidth = ink.width;
  rPath(inset, inset, w - inset * 2, h - inset * 2, 6); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,252,240,0.3)'; ctx.lineWidth = 0.85;
  ctx.beginPath(); ctx.moveTo(inset + 8, inset + 1.2); ctx.lineTo(w - inset - 8, inset + 1.2); ctx.stroke();
  if (rarity === 'legendary' || rarity === 'rare') {
    ctx.globalAlpha = rarity === 'legendary' ? 0.55 : 0.28; ctx.strokeStyle = stroke; ctx.lineWidth = 0.9;
    rPath(inset + 3.5, inset + 3.5, w - inset * 2 - 7, h - inset * 2 - 7, 4); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const b = ink.bracket || 9, e = ink.bracket ? 3.5 : 5.5;
  ctx.strokeStyle = bright; ctx.fillStyle = bright; ctx.lineCap = 'round';
  ctx.lineWidth = !ink.bracket ? 1.4 : rarity === 'uncommon' ? 2.5 : 3;
  for (const [x, y, sx, sy] of [[e, e, 1, 1], [w - e, e, -1, 1], [e, h - e, 1, -1], [w - e, h - e, -1, -1]]) {
    ctx.beginPath(); ctx.moveTo(x, y + sy * b); ctx.lineTo(x, y + sy * 4.5); ctx.quadraticCurveTo(x, y, x + sx * 4.5, y); ctx.lineTo(x + sx * b, y); ctx.stroke();
    if (ink.bracket && rarity !== 'uncommon') dia(x + sx * 9.5, y + sy * 9.5, rarity === 'legendary' ? 4 : 3.2);
  }
  if (ink.bracket && rarity !== 'uncommon') { dia(inset, h / 2, 3.6); dia(w - inset, h / 2, 3.6); }
  if (rarity === 'legendary') {
    dia(w / 2, inset, 4.6); dia(w / 2 - 11, inset, 2.6); dia(w / 2 + 11, inset, 2.6);
    dia(w / 2, h - inset, 4.2);
  }
  mark();
}

function paintLifeIcon(ctx: CanvasRenderingContext2D, icon: string, r: number, hex: string, mark: () => void) {
  ctx.save();
  ctx.strokeStyle = hex;
  ctx.fillStyle = hex;
  ctx.lineWidth = Math.max(1.45, r * 0.23);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (icon === 'cover' || icon === 'defend' || icon === 'guard') {
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.84);
    ctx.quadraticCurveTo(r * 0.82, -r * 0.64, r * 0.72, r * 0.06);
    ctx.quadraticCurveTo(r * 0.48, r * 0.68, 0, r * 0.9);
    ctx.quadraticCurveTo(-r * 0.48, r * 0.68, -r * 0.72, r * 0.06);
    ctx.quadraticCurveTo(-r * 0.82, -r * 0.64, 0, -r * 0.84);
    ctx.globalAlpha = 0.25; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
    ctx.strokeStyle = '#eefaff'; ctx.lineWidth *= 0.65;
    ctx.beginPath(); ctx.moveTo(0, -r * 0.54); ctx.lineTo(0, r * 0.56); ctx.stroke();
  } else if (icon === 'attack') {
    for (const o of [-0.46, 0, 0.46]) {
      ctx.beginPath();
      ctx.moveTo((-0.55 + o * 0.35) * r, (-0.65 + o * 0.25) * r);
      ctx.quadraticCurveTo((0.1 + o * 0.3) * r, (-0.1 + o * 0.2) * r, (0.55 + o * 0.3) * r, (0.62 + o * 0.2) * r);
      ctx.stroke();
    }
  } else if (icon === 'winded') {
    for (const [y0, dir] of [[-0.28, 1], [0.32, -1]] as const) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, y0 * r);
      ctx.bezierCurveTo(-r * 0.15, (y0 - 0.36 * dir) * r, r * 0.55, (y0 - 0.34 * dir) * r, r * 0.52, (y0 + 0.08 * dir) * r);
      ctx.arc(r * 0.26, (y0 + 0.08 * dir) * r, r * 0.22, 0, Math.PI * 1.35 * dir, dir < 0);
      ctx.stroke();
    }
  } else if (icon === 'ruffled') {
    ctx.beginPath();
    ctx.moveTo(-r * 0.64, -r * 0.62);
    ctx.lineTo(r * 0.22, -r * 0.14);
    ctx.lineTo(-r * 0.22, r * 0.16);
    ctx.lineTo(r * 0.64, r * 0.64);
    ctx.stroke();
  } else if (icon === 'openSky') {
    ctx.beginPath();
    ctx.arc(0, r * 0.2, r * 0.78, Math.PI * 1.14, Math.PI * 1.86);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.48, r * 0.48); ctx.lineTo(0, -r * 0.1); ctx.lineTo(r * 0.48, r * 0.48);
    ctx.stroke();
  } else if (icon === 'resonance') {
    ctx.beginPath();
    ctx.moveTo(r * 0.18, -r * 0.84);
    ctx.lineTo(-r * 0.46, r * 0.04);
    ctx.lineTo(r * 0.06, r * 0.04);
    ctx.lineTo(-r * 0.18, r * 0.84);
    ctx.lineTo(r * 0.48, -r * 0.06);
    ctx.lineTo(-r * 0.04, -r * 0.06);
    ctx.closePath();
    ctx.globalAlpha = 0.32; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
  } else if (icon === 'molt') {
    ctx.beginPath();
    ctx.moveTo(-r * 0.56, r * 0.66);
    ctx.quadraticCurveTo(-r * 0.62, -r * 0.35, r * 0.58, -r * 0.68);
    ctx.quadraticCurveTo(r * 0.35, r * 0.38, -r * 0.56, r * 0.66);
    ctx.globalAlpha = 0.28; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.64, r * 0.72); ctx.quadraticCurveTo(-r * 0.06, -r * 0.04, r * 0.54, -r * 0.64); ctx.stroke();
  } else if (icon === 'fouled') {
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.82);
    ctx.bezierCurveTo(r * 0.68, -r * 0.06, r * 0.64, r * 0.78, 0, r * 0.82);
    ctx.bezierCurveTo(-r * 0.64, r * 0.78, -r * 0.68, -r * 0.06, 0, -r * 0.82);
    ctx.globalAlpha = 0.3; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
  } else if (icon === 'buff' || icon === 'debuff') {
    const d = icon === 'buff' ? -1 : 1;
    for (const o of [-0.26, 0.28]) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.54, (o - d * 0.24) * r);
      ctx.lineTo(0, (o + d * 0.26) * r);
      ctx.lineTo(r * 0.54, (o - d * 0.24) * r);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.arc(0, -r * 0.22, r * 0.38, Math.PI * 0.88, Math.PI * 0.15, false);
    ctx.quadraticCurveTo(0, r * 0.08, 0, r * 0.26);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, r * 0.62, r * 0.13, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  mark();
}

function paintFlockFlow(
  g: Phaser.GameObjects.Graphics,
  flow: number,
  flowMax: number,
  flowPreview: number,
  accent: number,
  mark: () => void,
) {
  const cx = 230, yCrown = 169, surging = flowMax > 0 && flow >= flowMax;
  const span = Math.max(54, ((flowMax - 1) / 2) * 18 + 14);
  g.clear();
  g.fillStyle(0x040b14, 0.52).fillEllipse(244, 171, 314, 25);
  if (surging) g.fillStyle(0x3ad6f0, 0.16).fillEllipse(cx, 170, span * 2.2, 20);
  const segs = 14;
  for (let s = 0; s < segs; s += 1) {
    const u0 = s / segs - 0.5, u1 = (s + 1) / segs - 0.5;
    const w = Math.sin((Math.PI * (s + 0.5)) / segs);
    const x0 = cx + u0 * span * 2, y0 = yCrown + 1 + u0 * u0 * 18;
    const x1 = cx + u1 * span * 2, y1 = yCrown + 1 + u1 * u1 * 18;
    g.lineStyle(1 + w * 0.9, surging ? 0x8df4ff : 0xd8bc77, 0.38 + w * 0.38).lineBetween(x0, y0, x1, y1);
    g.lineStyle(0.8, 0x76d6ec, 0.2 + w * 0.22).lineBetween(x0, y0 - 2, x1, y1 - 2);
  }
  for (const side of [-1, 1] as const) {
    const fx = cx + side * (span + 2), fy = yCrown + 5.5;
    g.fillStyle(0xd8bc77, 0.82)
      .fillTriangle(fx + side * 9, fy + 1.4, fx, fy - 2, fx + side * 1.5, fy + 2.2);
  }
  for (let i = 0; i < flowMax; i += 1) {
    const u = i - (flowMax - 1) / 2;
    const px = cx + u * 18, py = yCrown - 0.5 + u * u * 1.1;
    const filled = i < flow, preview = !filled && i < flowPreview;
    const rx = filled ? 5.6 : preview ? 5.3 : 4.6, ry = filled ? 7.2 : preview ? 6.6 : 5.8;
    const outer = [
      new Phaser.Math.Vector2(px, py - ry), new Phaser.Math.Vector2(px + rx, py),
      new Phaser.Math.Vector2(px, py + ry), new Phaser.Math.Vector2(px - rx, py),
    ];
    if (filled || preview) {
      g.fillStyle(filled ? 0x4ae0f8 : 0xf2c97d, 0.22).fillCircle(px, py, 8.6);
    }
    g.fillStyle(filled ? 0x22b8d6 : preview ? 0xdba84c : 0x091420, filled ? 0.94 : preview ? 0.88 : 0.84).fillPoints(outer, true);
    if (filled || preview) {
      const inner = [
        new Phaser.Math.Vector2(px, py - ry * 0.56), new Phaser.Math.Vector2(px + rx * 0.54, py),
        new Phaser.Math.Vector2(px, py + ry * 0.56), new Phaser.Math.Vector2(px - rx * 0.54, py),
      ];
      g.fillStyle(filled ? 0x9ef8ff : 0xfff0be, 0.88).fillPoints(inner, true);
      g.fillStyle(0xffffff, 0.92).fillCircle(px, py - 0.6, 1.4);
      const dir = u >= 0 ? 1 : -1;
      g.fillStyle(filled ? 0xffe6a8 : 0xfff3d0, 0.78)
        .fillTriangle(px + dir * (rx - 1), py - 1.2, px + dir * (rx + 4.8), py - 3.6, px + dir * rx, py + 1.8);
    }
    g.lineStyle(filled ? 1.5 : 1.2, filled ? 0xe8fcff : preview ? 0xfff3d0 : accent, filled ? 0.95 : preview ? 0.92 : 0.48).strokePoints(outer, true);
  }
  g.setData('auraPainted', true);
  mark();
}

function paintWingShield(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  pulse: number,
  built: number,
  mark: () => void,
  state: 'incoming' | 'shield' = 'shield',
) {
  const cx = x + 16, cy = y - 88, r = 108, span = 0.56 * built;
  if (span <= 0.01) { mark(); return; }
  const kx = cx + r + 3, ky = cy, ks = 12 * built;
  if (state === 'incoming') {
    const segs = 14;
    for (let s = 0; s < segs; s += 1) {
      if (s === 6 || s === 7) continue;
      const u0 = s / segs, u1 = (s + 1) / segs, w = Math.sin((Math.PI * (s + 0.5)) / segs);
      const a0 = -span + u0 * span * 2, a1 = -span + u1 * span * 2;
      g.lineStyle(8 * w, 0xff5247, (0.14 + 0.1 * pulse) * w * built)
        .lineBetween(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * 1.08, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r * 1.08);
      g.lineStyle(0.9 + 1.6 * w, 0xffb4a2, (0.52 + 0.34 * pulse) * w * built)
        .lineBetween(cx + Math.cos(a0) * (r + 3), cy + Math.sin(a0) * (r + 3) * 1.08, cx + Math.cos(a1) * (r + 3), cy + Math.sin(a1) * (r + 3) * 1.08);
    }
    const bSpan = 0.38 * built;
    for (let s = 0; s < 8; s += 1) {
      if (s === 3 || s === 4) continue;
      const a0 = -bSpan + (s / 8) * bSpan * 2, a1 = -bSpan + ((s + 1) / 8) * bSpan * 2;
      g.lineStyle(1.2, 0xff9d4d, (0.42 + 0.2 * pulse) * built)
        .lineBetween(cx + Math.cos(a0) * (r - 6), cy + Math.sin(a0) * (r - 6) * 1.08, cx + Math.cos(a1) * (r - 6), cy + Math.sin(a1) * (r - 6) * 1.08);
    }
    for (const side of [-1, 1] as const) {
      const rx = cx + Math.cos(side * bSpan) * (r - 6), ry = cy + Math.sin(side * bSpan) * (r - 6) * 1.08;
      g.fillStyle(0xffcf7a, 0.78 * built).fillCircle(rx, ry, 2);
    }
    const ix = kx - pulse * 2.2 * built;
    const plate = [
      new Phaser.Math.Vector2(ix, ky - ks * 1.05),
      new Phaser.Math.Vector2(ix + ks * 0.92, ky),
      new Phaser.Math.Vector2(ix, ky + ks * 1.05),
      new Phaser.Math.Vector2(ix - ks * 1.05, ky),
    ];
    g.fillStyle(0x26080c, 0.78 * built).fillPoints(plate, true);
    g.lineStyle(1.4, 0xff6f5f, (0.72 + 0.22 * pulse) * built).strokePoints(plate, true);
    for (const off of [-0.38, 0, 0.38] as const) {
      const x0 = ix + (0.46 + off * 0.26) * ks, y0 = ky + (-0.54 + off * 0.34) * ks;
      const x1 = ix + (-0.42 + off * 0.26) * ks, y1 = ky + (0.46 + off * 0.34) * ks;
      g.lineStyle(2.6, 0xff5a4e, (0.55 + 0.25 * pulse) * built).lineBetween(x0, y0, x1, y1);
      g.lineStyle(1.35, 0xfff0dc, (0.86 + 0.14 * pulse) * built).lineBetween(x0, y0, x1, y1);
    }
    g.lineStyle(1.6, 0xffcf7a, (0.82 + 0.18 * pulse) * built)
      .lineBetween(ix - ks * 0.52, ky - ks * 0.42, ix - ks * 0.96, ky)
      .lineBetween(ix - ks * 0.96, ky, ix - ks * 0.52, ky + ks * 0.42);
    mark();
    return;
  }
  const segs = 14;
  for (let s = 0; s < segs; s += 1) {
    const u0 = s / segs, u1 = (s + 1) / segs, w = Math.sin((Math.PI * (s + 0.5)) / segs);
    const a0 = -span + u0 * span * 2, a1 = -span + u1 * span * 2;
    g.lineStyle(8.5 * w, 0x6fd4ff, (0.12 + 0.08 * pulse) * w * built)
      .lineBetween(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * 1.08, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r * 1.08);
    g.lineStyle(0.8 + 1.6 * w, 0xe6fbff, (0.48 + 0.34 * pulse) * w * built)
      .lineBetween(cx + Math.cos(a0) * (r + 3), cy + Math.sin(a0) * (r + 3) * 1.08, cx + Math.cos(a1) * (r + 3), cy + Math.sin(a1) * (r + 3) * 1.08);
  }
  const bSpan = 0.38 * built;
  for (let s = 0; s < 8; s += 1) {
    const a0 = -bSpan + (s / 8) * bSpan * 2, a1 = -bSpan + ((s + 1) / 8) * bSpan * 2;
    g.lineStyle(1.1, 0xf2c97d, (0.36 + 0.16 * pulse) * built)
      .lineBetween(cx + Math.cos(a0) * (r - 6), cy + Math.sin(a0) * (r - 6) * 1.08, cx + Math.cos(a1) * (r - 6), cy + Math.sin(a1) * (r - 6) * 1.08);
  }
  for (const side of [-1, 1] as const) {
    const rx = cx + Math.cos(side * bSpan) * (r - 6), ry = cy + Math.sin(side * bSpan) * (r - 6) * 1.08;
    g.fillStyle(0xffe6a8, 0.72 * built).fillCircle(rx, ry, 2);
  }
  const shield = [
    new Phaser.Math.Vector2(kx, ky - ks),
    new Phaser.Math.Vector2(kx + ks * 0.76, ky - ks * 0.56),
    new Phaser.Math.Vector2(kx + ks * 0.6, ky + ks * 0.28),
    new Phaser.Math.Vector2(kx, ky + ks * 1.06),
    new Phaser.Math.Vector2(kx - ks * 0.6, ky + ks * 0.28),
    new Phaser.Math.Vector2(kx - ks * 0.76, ky - ks * 0.56),
  ];
  g.fillStyle(0x0b2033, 0.78 * built).fillPoints(shield, true);
  g.fillStyle(0x8df4ff, (0.28 + 0.16 * pulse) * built).fillTriangle(kx, ky - ks * 0.76, kx + ks * 0.5, ky - ks * 0.32, kx, ky + ks * 0.76);
  g.lineStyle(1.65, 0xe8fcff, (0.82 + 0.18 * pulse) * built).strokePoints(shield, true);
  g.lineStyle(1.15, 0xf2c97d, 0.78 * built).lineBetween(kx, ky - ks * 0.65, kx, ky + ks * 0.72);
  mark();
}

function paintLeaderFlourish(
  g: Phaser.GameObjects.Graphics, kind: string, color: number, cx: number, cy: number, py: number, t: number, k: number, mark: () => void,
) {
  const fade = 1 - t;
  if (kind === 'spiral') {
    for (let arm = 0; arm < 3; arm += 1) {
      const base = (arm / 3) * Math.PI * 2 + k * 4.2;
      for (let s = 0; s < 14; s += 1) {
        const u0 = s / 14, u1 = (s + 1) / 14;
        const r0 = (18 + 96 * u0) * k, r1 = (18 + 96 * u1) * k;
        const a0 = base + u0 * 2.6, a1 = base + u1 * 2.6;
        g.lineStyle(1 + u1 * 3.6, color, fade * (0.25 + u1 * 0.65))
          .lineBetween(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0 * 0.78, cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1 * 0.78);
      }
      const ha = base + 2.6, hr = 114 * k;
      g.fillStyle(0xffffff, 0.9 * fade).fillCircle(cx + Math.cos(ha) * hr, cy + Math.sin(ha) * hr * 0.78, 3.2);
    }
  } else if (kind === 'arc') {
    for (const off of [-48, 0, 48]) {
      let lx = cx + off * 0.5, ly = cy - 92;
      for (let s = 1; s <= 6; s += 1) {
        const u = s / 6, nx = cx + off + ((s % 2 ? 1 : -1) * (18 - s * 2)) * (1 - Math.abs(u - 0.5)), ny = cy - 92 + (py - 14 - (cy - 92)) * u * k;
        g.lineStyle(5.2, color, 0.34 * fade).lineBetween(lx, ly, nx, ny);
        g.lineStyle(1.8, 0xf2fbff, 0.92 * fade).lineBetween(lx, ly, nx, ny);
        lx = nx; ly = ny;
      }
      g.lineStyle(1.8, color, 0.65 * fade).strokeEllipse(lx, ly, 36 * k, 11 * k);
    }
  } else if (kind === 'slash') {
    for (let b = -1; b <= 1; b += 1) {
      const r = (74 + b * 22) * (0.55 + 0.55 * k), tilt = -0.65 + b * 0.32 + k * 0.45;
      for (let s = 0; s < 12; s += 1) {
        const u0 = s / 12, u1 = (s + 1) / 12, w = Math.sin(Math.PI * u1);
        const a0 = tilt - 0.85 + u0 * 1.7, a1 = tilt - 0.85 + u1 * 1.7;
        g.lineStyle(1 + w * 7, color, 0.72 * fade * w)
          .lineBetween(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
        g.lineStyle(0.8 + w * 2.2, 0xffffff, 0.88 * fade * w)
          .lineBetween(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
      }
    }
  } else if (kind === 'ripple') {
    for (let i = 0; i < 3; i += 1) {
      const rk = Math.max(0, k - i * 0.14) / (1 - i * 0.14);
      if (rk <= 0) continue;
      g.lineStyle(3 - i * 0.6, color, 0.78 * fade * (1 - i * 0.2)).strokeEllipse(cx, py - 12, 210 * rk, 58 * rk);
      g.lineStyle(1.2, 0xe8fbff, 0.55 * fade).strokeEllipse(cx, py - 12, 192 * rk, 50 * rk);
    }
    for (let d = 0; d < 8; d += 1) {
      const a = (d / 8) * Math.PI * 2 + 0.4, rx = cx + Math.cos(a) * 76 * k, ry = py - 16 - k * (42 + (d % 3) * 18);
      g.fillStyle(0xdff8ff, 0.85 * fade).fillCircle(rx, ry, 2.8 * (1 - t * 0.4));
    }
  } else {
    const r = (58 + 52 * k);
    for (const [sc, lw, col, al] of [[1, 3.2, color, 0.82], [0.76, 1.5, 0xfff1c9, 0.7], [1.22, 1.4, color, 0.36]] as const) {
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2 + k * 0.22;
        return new Phaser.Math.Vector2(cx + Math.cos(a) * r * sc, cy + Math.sin(a) * r * sc * 0.88);
      });
      g.lineStyle(lw, col, al * fade).strokePoints(pts, true);
      if (sc === 1) pts.forEach(pt => g.fillStyle(0xffe1a3, 0.88 * fade).fillCircle(pt.x, pt.y, 2.6));
    }
  }
  mark();
}

export type AuraHost = Phaser.Scene & Partial<Pick<BattleScene,
  | 'flock'
  | 'root'
  | 'mode'
  | 'energy'
  | 'enemies'
  | 'selectedEnemyId'
  | 'selectedInstanceId'
  | 'hand'
  | 'handCardRects'
  | 'discardChoice'
  | 'returnChoice'
  | 'cardObjects'
  | 'activeCardContract'
  | 'effectiveCost'
  | 'drawPilePos'
  | 'discardPilePos'
  | 'combatAnimationPending'
>>;

const lastHoveredCard = new WeakMap<Phaser.Scene, string>();

const DISTRICT_TINTS = [0x111b26, 0x20160d, 0x0e1e26, 0x201a0f] as const;
export function districtEnemyTint(scene: Phaser.Scene): number {
  const idx = (scene as unknown as { runState?: { mapIndex?: number } }).runState?.mapIndex ?? 0;
  return DISTRICT_TINTS[idx] ?? 0x111822;
}

export function dressNumberMotion(scene: Phaser.Scene, group: Phaser.GameObjects.Container, plate: Phaser.GameObjects.Rectangle, kind: string, reducedMotion: boolean) {
  const accent = kind === 'damage' ? 0xf2b556 : kind === 'heal' ? 0x6ee7a8 : 0x7ce8ff;
  plate.setStrokeStyle(1.25, accent, 0.68);
  const pip = scene.add.rectangle(-plate.width / 2 + 4, 0, 3, 24, accent, 0.92);
  group.addAt(pip, 1);
  if (reducedMotion) return;
  const born = scene.time.now, g = group as Phaser.GameObjects.Container & Record<string, unknown>;
  for (const m of ['renderWebGLStep', 'renderCanvas'] as const) {
    const base = g[m] as ((...args: unknown[]) => unknown) | undefined;
    if (typeof base !== 'function') continue;
    g[m] = function (this: unknown, ...args: unknown[]) {
      const dt = scene.time.now - born, dy = dt < 220 ? (1 - dt / 220) ** 2 * 10 : 0;
      if (!dy) return base.apply(this, args);
      const oy = group.y; group.y = oy + dy;
      try { return base.apply(this, args); } finally { group.y = oy; }
    };
  }
}

export function dressTriggerGlint(scene: Phaser.Scene, card: Phaser.GameObjects.Container, reducedMotion: boolean) {
  card.add(scene.add.rectangle(0, -25.5, 492, 1, 0xffffff, 0.12));
  if (reducedMotion) return;
  const glint = scene.add.rectangle(-247, -18, 4, 16, 0xffffff, 0.82).setBlendMode(Phaser.BlendModes.ADD);
  card.add(glint);
  scene.tweens.add({ targets: glint, y: 18, alpha: 0, duration: 280, ease: 'Cubic.easeOut', onComplete: () => glint.destroy() });
  card.once(Phaser.GameObjects.Events.DESTROY, () => scene.tweens.killTweensOf(glint));
}

export function burstCoverShatter(
  scene: Phaser.Scene,
  top: Phaser.GameObjects.Container,
  x: number,
  y: number,
  isFlock: boolean,
  lean: boolean,
  still: boolean,
) {
  pulseHaptic(scene, 'coverBreak');
  birdAudio.play('cover.break', { pan: isFlock ? -0.24 : 0.24 });
  if (lean || still || !top.active) return;
  const g = scene.add.graphics().setName('combat-cover-shatter').setBlendMode(Phaser.BlendModes.ADD);
  top.add(g);
  const state = { t: 0 };
  scene.tweens.add({
    targets: state, t: 1, duration: 360, ease: 'Cubic.easeOut',
    onUpdate: () => {
      if (!g.active) return;
      g.clear();
      const u = state.t, fade = 1 - u;
      g.lineStyle(2.5 * fade, 0xc6ecff, 0.72 * fade).strokeCircle(x, y, 22 + u * 72);
      for (let i = 0; i < 7; i += 1) {
        const a = (i / 7) * Math.PI * 2 + 0.35 + u * (i % 2 ? 0.6 : -0.6);
        const r = 16 + u * (54 + (i % 3) * 18);
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.8 + u * u * 24;
        const s = 8 - u * 4;
        g.fillStyle(i % 2 ? 0xdff6ff : 0x7ab8d6, 0.82 * fade);
        g.fillTriangle(px, py - s, px + s * 0.8, py + s * 0.6, px - s * 0.8, py + s * 0.6);
      }
    },
    onComplete: () => g.destroy(),
  });
}

export function burstEnemyDissolve(
  scene: Phaser.Scene,
  top: Phaser.GameObjects.Container,
  x: number,
  y: number,
  s: number,
  lean: boolean,
  still: boolean,
) {
  if (lean || still || !top.active) return;
  const g = scene.add.graphics().setName('combat-enemy-dissolve');
  top.add(g);
  const state = { t: 0 };
  scene.tweens.add({
    targets: state, t: 1, duration: 360, ease: 'Cubic.easeOut',
    onUpdate: () => {
      if (!g.active) return;
      g.clear();
      const u = state.t, fade = 1 - u;
      g.fillStyle(0x0b1520, 0.36 * fade).fillEllipse(x, y - 34 * s - u * 18, 92 * s * (1 - u * 0.25), 118 * s * (1 + u * 0.14));
      for (let i = 0; i < 9; i += 1) {
        const a = -Math.PI * 0.88 + (i / 8) * Math.PI * 0.76 + (i % 2 ? 0.14 : -0.14);
        const r = (18 + u * (68 + (i % 3) * 22)) * s;
        const fx = x + Math.cos(a) * r, fy = y - 36 * s + Math.sin(a) * r * 0.75 - u * 26;
        const fa = a + u * (i % 2 ? 1.1 : -1.1), len = (9 - u * 3) * s;
        const tx = Math.cos(fa) * len, ty = Math.sin(fa) * len, nx = -Math.sin(fa) * 2.8 * s, ny = Math.cos(fa) * 2.8 * s;
        g.fillStyle(i % 3 === 0 ? 0xd8e0ea : 0x5c7285, 0.86 * fade)
          .fillTriangle(fx + tx, fy + ty, fx - tx * 0.4 + nx, fy - ty * 0.4 + ny, fx - tx * 0.4 - nx, fy - ty * 0.4 - ny);
        g.lineStyle(1, 0xf2f7fb, 0.55 * fade).lineBetween(fx - tx * 0.65, fy - ty * 0.65, fx + tx * 0.85, fy + ty * 0.85);
      }
    },
    onComplete: () => g.destroy(),
  });
}

export function paintFlockStanceAura(
  aura: Phaser.GameObjects.Graphics | undefined,
  point: { x: number; y: number } | undefined,
  flock: NonNullable<BattleScene['flock']>,
  lean: boolean,
  still: boolean,
  t: number,
  flashScale: number,
) {
  if (!aura?.active || !point) return;
  const surging = flock.flow >= flock.flowMax;
  const active = !lean && (Boolean(flock.molt) || surging);
  aura.setVisible(active).clear();
  if (!active) return;
  const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 0.0052);
  const color = flock.molt ? 0xd9a2ff : 0x8df4ff;
  const rim = flock.molt ? 0xffbe86 : 0xffe291;
  aura.fillStyle(color, (0.07 + 0.06 * pulse) * flashScale).fillEllipse(point.x, point.y + 38, 134, 22);
  aura.lineStyle(1.6, rim, (0.28 + 0.24 * pulse) * flashScale).strokeEllipse(point.x, point.y + 38, 122 + pulse * 10, 18);
}

export function paintSelectionTether(
  scene: AuraHost,
  top: Phaser.GameObjects.Container,
  existing: Phaser.GameObjects.Graphics | undefined,
  stage: ReturnType<typeof battleActors> | undefined,
  lean: boolean,
  still: boolean,
  t: number,
  flashScale: number,
): Phaser.GameObjects.Graphics | undefined {
  const hov = stage?.hand.hovered;
  if (hov !== lastHoveredCard.get(scene)) {
    lastHoveredCard.set(scene, hov ?? '');
    if (hov && !stage?.hand.dragged && scene.mode === 'battle') {
      const order = stage?.hand.order ?? [];
      const idx = order.indexOf(hov);
      if (idx >= 0) birdAudio.play('card.hover', { index: idx, total: order.length });
    }
  }
  if (lean || scene.mode !== 'battle') {
    existing?.clear().setVisible(false);
    return existing;
  }
  const tether = existing?.active ? existing : (() => {
    const g = scene.add.graphics().setName('combat-target-tether');
    top.add(g);
    return g;
  })();
  const g = tether.clear().setVisible(true);
  const pulse = still ? 0.6 : 0.5 + 0.5 * Math.sin(t * 0.007);
  const breath = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 0.0032);

  const fpShadow = stage?.visualPoint('flock');
  if (fpShadow) {
    g.fillStyle(0x02060c, 0.32 - 0.06 * breath).fillEllipse(fpShadow.x, fpShadow.y + 42, 126 * (1 - 0.05 * breath), 18);
  }
  for (const enemy of scene.enemies ?? []) {
    if (enemy.hp <= 0) continue;
    const ep = stage?.visualPoint(`enemy:${enemy.id}`);
    const sc = stage?.actors.get(`enemy:${enemy.id}`)?.scale ?? 1;
    if (ep) g.fillStyle(0x02060c, 0.3 - 0.05 * breath).fillEllipse(ep.x, ep.y + 42 * sc, 108 * sc * (1 - 0.05 * breath), 16 * sc);
  }

  const gBanner = scene.root?.getByName('first-combat-guidance') as (Phaser.GameObjects.Rectangle & { strokeColor: number }) | null;
  if (gBanner?.visible) {
    const gc = gBanner.strokeColor || 0x8df4ff, gx = gBanner.x - gBanner.width / 2 + 12, gy = gBanner.y;
    g.fillStyle(gc, 0.88).fillPoints([
      new Phaser.Math.Vector2(gx, gy - 5), new Phaser.Math.Vector2(gx + 5, gy),
      new Phaser.Math.Vector2(gx, gy + 5), new Phaser.Math.Vector2(gx - 5, gy),
    ], true);
  }

  const retPanel = scene.root?.getByName('combat-return-choice-panel') as Phaser.GameObjects.Rectangle | null;
  if (retPanel?.visible && scene.returnChoice) {
    g.lineStyle(1.5, 0xffe1a3, 0.55).strokeRect(retPanel.x - 522, retPanel.y - 292, 1044, 584);
    for (let i = 0; i < 5; i += 1) {
      const my = retPanel.y + 180 - ((t * 0.045 + i * 74) % 340);
      g.fillStyle(i % 2 ? 0xffe1a3 : 0x8df4ff, 0.34 * flashScale).fillCircle(retPanel.x + 480 - i * 24, my, 2.2);
    }
  }

  if (
    scene.hand && scene.effectiveCost && !scene.combatAnimationPending
    && !scene.discardChoice && !scene.returnChoice
    && scene.hand.every(c => scene.effectiveCost!(c) > (scene.energy ?? 0))
  ) {
    const roostHit = scene.root?.getByName('combat-roost-hit') as Phaser.GameObjects.Rectangle | null;
    if (roostHit?.visible && roostHit.getData('enabled') !== false) {
      g.lineStyle(2.2, 0xffd98a, (0.36 + 0.36 * pulse) * flashScale)
        .strokeRoundedRect(roostHit.x - 85, roostHit.y - 49, 170, 98, 9);
      if (!still) {
        for (let i = 0; i < 3; i += 1) {
          const u = ((t * 0.0009 + i / 3) % 1);
          g.fillStyle(0xffe7aa, Math.sin(Math.PI * u) * 0.65 * flashScale)
            .fillCircle(roostHit.x - 48 + i * 48, roostHit.y - 46 - u * 18, 2.3);
        }
      }
    }
  }

  if (scene.cardObjects && scene.drawPilePos && scene.discardPilePos) {
    for (const [pile, pos, tint] of [
      ['DRAW', scene.drawPilePos(), 0x7ec8e3],
      ['DISCARD', scene.discardPilePos(), 0xd8b878],
    ] as const) {
      const count = scene.cardObjects.shownPileCount(pile);
      const layers = Math.min(4, Math.ceil(count / 5));
      for (let i = 1; i <= layers; i += 1) {
        g.lineStyle(1.4, tint, (0.24 + i * 0.08) * flashScale)
          .lineBetween(pos.x - 16 + i, pos.y + 18 + i * 2.2, pos.x + 16 + i, pos.y + 18 + i * 2.2);
      }
    }
  }

  if (scene.hand && scene.effectiveCost && !scene.discardChoice && !scene.returnChoice) {
    for (const card of scene.hand) {
      if (card.instanceId === scene.cardObjects?.dragging) continue;
      const cost = scene.effectiveCost(card);
      if (cost > (scene.energy ?? 0)) continue;
      const free = cost === 0, molt = Boolean(scene.flock?.molt && card.runtime.moltEffects?.length);
      if (!free && !molt) continue;
      const pt = stage?.visualPoint(`card:${card.instanceId}`);
      if (!pt) continue;
      g.lineStyle(1.5, molt ? 0xd9a2ff : 0x8df4ff, (0.2 + 0.18 * pulse) * flashScale)
        .strokeRoundedRect(pt.x - 73, pt.y - 109, 146, 218, 8);
    }
  }

  const dragId = scene.cardObjects?.dragging;
  const canvas = scene.game?.canvas;
  if (canvas) {
    const ptr = scene.input?.activePointer;
    const overEnemy = Boolean(ptr && (scene.enemies ?? []).some(e => {
      if (e.hp <= 0) return false;
      const ep = stage?.visualPoint(`enemy:${e.id}`);
      return ep && Math.hypot(ptr.worldX - ep.x, ptr.worldY - (ep.y - 40)) < 78;
    }));
    const cursorMode = dragId
      ? (scene.cardObjects?.dragTarget ? 'target' : 'grabbing')
      : (scene.selectedInstanceId && overEnemy)
        ? 'target'
        : (hov && !scene.discardChoice && !scene.returnChoice) ? 'grab' : '';
    if ((canvas.dataset.cursor ?? '') !== cursorMode) {
      if (cursorMode) canvas.dataset.cursor = cursorMode;
      else delete canvas.dataset.cursor;
    }
  }

  if (scene.discardChoice && scene.hand) {
    const dc = scene.discardChoice;
    for (const card of scene.hand) {
      const pt = stage?.visualPoint(`card:${card.instanceId}`);
      if (!pt) continue;
      const cand = dc.candidateIds.includes(card.instanceId);
      const ord = dc.selectedIds.indexOf(card.instanceId);
      if (!cand) {
        g.fillStyle(0x02050c, 0.42).fillRoundedRect(pt.x - 71, pt.y - 107, 142, 214, 7);
      } else if (ord >= 0) {
        g.lineStyle(2.2, 0xffe1a3, 0.92).strokeRoundedRect(pt.x - 73, pt.y - 109, 146, 218, 8);
        const bx = pt.x + 54, by = pt.y - 94;
        g.fillStyle(0x162634, 0.96).fillCircle(bx, by, 13);
        g.lineStyle(2, 0xffe1a3, 0.96).strokeCircle(bx, by, 13);
        for (let pip = 0; pip <= ord && pip < 3; pip += 1) {
          g.fillStyle(0xffe1a3, 1).fillCircle(bx + (pip - ord / 2) * 6, by, 2.3);
        }
      } else {
        g.lineStyle(1.4, 0x8df4ff, (0.28 + 0.2 * pulse) * flashScale).strokeRoundedRect(pt.x - 72, pt.y - 108, 144, 216, 8);
      }
    }
  }

  const sel = !scene.discardChoice && !scene.returnChoice ? (dragId ?? scene.selectedInstanceId) : undefined;
  if (!sel) return tether;
  const card = scene.hand?.find(c => c.instanceId === sel);
  const from = stage?.visualPoint(`card:${sel}`);
  if (!card || !from || !scene.activeCardContract) return tether;
  if (dragId) {
    g.fillStyle(0x01040a, 0.34).fillRoundedRect(from.x - 42, from.y - 54, 92, 134, 8);
  }
  const kind = scene.activeCardContract(card).target;
  const dragTarget = scene.cardObjects?.dragTarget;
  const targets = dragId
    ? (dragTarget?.kind === 'enemy' ? [dragTarget.id] : [])
    : kind === 'enemy'
      ? (scene.selectedEnemyId ? [scene.selectedEnemyId] : [])
      : kind === 'allEnemies'
        ? (scene.enemies ?? []).filter(e => e.hp > 0).map(e => e.id)
        : [];
  if (dragId && !targets.length) return tether;
  const points = targets.length
    ? targets.map(id => stage?.visualPoint(`enemy:${id}`)).filter((p): p is { x: number; y: number } => Boolean(p)).map(p => ({ x: p.x, y: p.y - 36 }))
    : (() => {
      const fp = stage?.visualPoint('flock');
      return fp ? [{ x: fp.x + 12, y: fp.y - 44 }] : [];
    })();
  if (!points.length) return tether;
  const outcome = (scene.root?.getByName('combat-outcome-preview') as Phaser.GameObjects.Text | null)?.text ?? '';
  const lethal = targets.length > 0 && /defeat/i.test(outcome);
  const color = lethal ? 0xffdf7c : targets.length ? 0xf6c972 : 0x8df4ff;
  const sx = from.x, sy = dragId ? from.y - 58 : from.y - 98;
  for (const to of points) {
    const cx = (sx + to.x) * 0.5 + (to.x - sx) * 0.08, cy = Math.min(sy, to.y) - 68;
    tetherCurve.p0.set(sx, sy);
    tetherCurve.p1.set(cx, cy);
    tetherCurve.p2.set(to.x, to.y);
    g.lineStyle(4, color, 0.13 * flashScale);
    tetherCurve.draw(g, 20);
    const steps = 16, phase = still ? 0 : (t * 0.0024) % 1;
    for (let i = 0; i < steps; i += 1) {
      const u0 = (i + phase) / steps;
      if (u0 >= 0.96) continue;
      tetherCurve.getPoint(u0, tetherP0);
      tetherCurve.getPoint(Math.min(1, u0 + 0.036), tetherP1);
      g.lineStyle(1.4 + u0 * 1.3, color, (0.28 + 0.52 * Math.sin(Math.PI * u0)) * flashScale);
      g.lineBetween(tetherP0.x, tetherP0.y, tetherP1.x, tetherP1.y);
    }
    g.lineStyle(lethal ? 2.2 : 1.5, color, (lethal ? 0.55 + 0.35 * pulse : 0.42) * flashScale)
      .strokeCircle(to.x, to.y, lethal ? 12 + pulse * 5 : 8);
    if (lethal) g.fillStyle(0xfff1ba, 0.75 * flashScale).fillCircle(to.x, to.y, 3.5);
  }
  return tether;
}

const tetherCurve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(), new Phaser.Math.Vector2(), new Phaser.Math.Vector2());
const tetherP0 = new Phaser.Math.Vector2();
const tetherP1 = new Phaser.Math.Vector2();
