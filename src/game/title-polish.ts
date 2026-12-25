import Phaser from 'phaser';
import type { MenuScene } from '../scenes/menu-scene';
import { routeNodePulseAccent } from './combat-aura-rules';
import type { HapticMoment } from './haptic-dispatch';
import { pulseHaptic } from './haptics';
import { controlCaptureRegistryKey } from './input-bindings';
import { birdAudio } from './shared/bird-audio-director';
import { currentMap } from './shared/runtime-bridge';
import { eachFrame, motion, renderPose, sceneNow, wallNow } from './spectacle/life/kit';
import { getMvpWaymarkForRun, makeRelicRunKey } from './relic-supply-impact';

const gamePaintersBound = new WeakSet<Phaser.Game>();
function bindGamePainters(game: Phaser.Game) {
  if (gamePaintersBound.has(game)) return;
  gamePaintersBound.add(game);
  game.events.on('paint-wing-veil', (ctx: CanvasRenderingContext2D, mark: () => void) => {
    const veil = ctx.createLinearGradient(0, 0, 390, 0);
    veil.addColorStop(0, '#050b14');
    veil.addColorStop(0.56, '#07101d');
    veil.addColorStop(0.84, 'rgba(9,20,34,0.55)');
    veil.addColorStop(1, 'rgba(9,20,34,0)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, 390, 1040);
    for (let i = 0; i < 19; i += 1) {
      const u = i / 18, arch = Math.sin(u * Math.PI);
      const bx = 205 + arch * 46 + (i % 2) * 18, by = 18 + i * 55;
      const len = 210 + arch * 125 - (i % 3) * 18, w = 22 + arch * 9;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate((u - 0.5) * 0.34 - 0.06);
      const g = ctx.createLinearGradient(0, 0, len, 0);
      g.addColorStop(0, 'rgba(8,17,29,0.96)');
      g.addColorStop(0.58, 'rgba(28,48,68,0.86)');
      g.addColorStop(0.88, 'rgba(230,244,255,0.72)');
      g.addColorStop(1, 'rgba(255,255,255,0.95)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -w * 0.72);
      ctx.quadraticCurveTo(len * 0.45, -w * 1.05, len * 0.72, -w * 0.42);
      ctx.lineTo(len * 0.68, -w * 0.24);
      ctx.quadraticCurveTo(len * 0.86, -w * 0.22, len, 0);
      ctx.quadraticCurveTo(len * 0.62, w * 0.92, 0, w * 0.66);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.quadraticCurveTo(len * 0.54, -w * 0.14, len - 4, 0);
      ctx.stroke();
      ctx.restore();
    }
    mark();
  });
  game.events.on('paint-spectacle-feather', (ctx: CanvasRenderingContext2D, mark: () => void) => {
    const g = ctx.createLinearGradient(6, 6, 60, 20);
    g.addColorStop(0, 'rgba(232,240,248,0.88)');
    g.addColorStop(0.65, 'rgba(255,255,255,0.98)');
    g.addColorStop(1, 'rgba(220,234,248,0.82)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(9, 15);
    ctx.quadraticCurveTo(22, 4, 38, 6.5);
    ctx.lineTo(35.5, 9.5);
    ctx.lineTo(41, 7);
    ctx.quadraticCurveTo(52, 7.8, 62, 12);
    ctx.quadraticCurveTo(49, 21.5, 31, 21);
    ctx.lineTo(33.5, 17.8);
    ctx.lineTo(27.5, 20.5);
    ctx.quadraticCurveTo(16, 20, 9, 15);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(2, 16.8);
    ctx.quadraticCurveTo(32, 12.2, 60, 12.2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(52,64,82,0.52)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(10, 15.2);
    ctx.quadraticCurveTo(33, 13.1, 58, 12.5);
    ctx.stroke();
    mark();
  });
  let scanCanvas: HTMLCanvasElement | undefined;
  let scanCtx: CanvasRenderingContext2D | null | undefined;
  game.events.on('scan-lit-windows', (src: CanvasImageSource | undefined, found: Array<[number, number, number]>) => {
    if (!src) return;
    try {
      scanCanvas ??= Object.assign(document.createElement('canvas'), { width: 128, height: 72 });
      scanCtx ??= scanCanvas.getContext('2d', { willReadFrequently: true });
      const ctx = scanCtx;
      if (!ctx) return;
      ctx.clearRect(0, 0, 128, 72);
      ctx.drawImage(src, 0, 0, 128, 72);
      const { data } = ctx.getImageData(0, 0, 128, 72);
      const w = (x: number, y: number) => {
        const i = (y * 128 + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
        return r > 140 && r - b > 40 && g > 70 ? r + g - b : 0;
      };
      for (let y = 2; y < 70; y += 1) for (let x = 2; x < 126; x += 1) {
        const s = w(x, y);
        if (!s) continue;
        let peak = true;
        for (let dy = -2; dy <= 2 && peak; dy += 1) for (let dx = -2; dx <= 2; dx += 1) if (w(x + dx, y + dy) > s) { peak = false; break; }
        if (peak && !found.some(([fx, fy]) => Math.hypot(fx - x, fy - y) < 6)) found.push([x, y, s]);
      }
      found.sort((a, b) => b[2] - a[2]);
    } catch { /* ignore unreadable source */ }
  });
}

export function dressScenePolish(scene: Phaser.Scene) {
  bindGamePainters(scene.game);
  if (!scene.data?.get('wing-trail-bound')) {
    scene.data?.set('wing-trail-bound', true);
    const armedBtns: Phaser.GameObjects.Rectangle[] = [];
    const onBtn = (hit: Phaser.GameObjects.Rectangle) => { armedBtns.push(hit); };
    let armLayer = scene.add.graphics().setDepth(9999).setName('armed-button-halo');
    let nextAirAt = wallNow() + 14000;
    const AIR_CUES = ['rooftopAir', 'canalAir', 'spireAir', 'roostAir'] as const;
    eachFrame(scene, () => {
      if (!armLayer.active) armLayer = scene.add.graphics().setDepth(9999).setName('armed-button-halo');
      armLayer.clear();
      const mode = motion();
      if (mode === 'lean') return;
      const nowW = wallNow();
      if (scene.scene.key !== 'BattleScene' && nowW >= nextAirAt && !scene.time.paused) {
        nextAirAt = nowW + 13000 + Math.floor(Math.random() * 6000);
        const idx = scene.scene.key === 'MenuScene' ? 0 : ((scene as unknown as { runState?: { mapIndex?: number } }).runState?.mapIndex ?? 0);
        birdAudio.play(AIR_CUES[idx] ?? 'rooftopAir', 0.85);
      }
      const pulse = mode === 'full' ? 0.5 + 0.5 * Math.sin(nowW * 0.007) : 0.6;
      for (let i = armedBtns.length - 1; i >= 0; i -= 1) {
        const hit = armedBtns[i];
        if (!hit.active) { armedBtns.splice(i, 1); continue; }
        if (!hit.visible || hit.getData('status') !== 'armed') continue;
        const b = hit.getBounds(), l = b.left - 2, t = b.top - 2, r = b.right + 2, bt = b.bottom + 2;
        armLayer.lineStyle(2, 0xffe29a, 0.4 + 0.4 * pulse);
        for (const [cx, cy, sx, sy] of [[l, t, 1, 1], [r, t, -1, 1], [l, bt, 1, -1], [r, bt, -1, -1]] as const) {
          armLayer.lineBetween(cx, cy, cx + sx * 7, cy).lineBetween(cx, cy, cx, cy + sy * 7);
        }
      }
      const sysState = scene as unknown as { pauseOverlayOpen?: boolean; settingsOverlayOpen?: boolean; settingsOverlay?: { active?: boolean } };
      if (!sysState.pauseOverlayOpen && !sysState.settingsOverlayOpen && !sysState.settingsOverlay?.active) return;
      const captureAct = String(scene.registry.get(controlCaptureRegistryKey(scene)) ?? '');
      const ptr = scene.input?.activePointer;
      const visitSys = (obj: Phaser.GameObjects.GameObject, depth: number) => {
        if (!obj.active) return;
        const nm = obj.name;
        if (nm === 'pause-actions' && (obj as Phaser.GameObjects.Rectangle).visible) {
          const dIdx = (scene as unknown as { runState?: { mapIndex?: number } }).runState?.mapIndex ?? 0;
          const dc = ([0x8abed8, 0xf0b865, 0x8df4ff, 0xffe094] as const)[dIdx] ?? 0xd8bc77;
          armLayer.fillStyle(dc, 0.72).fillRect(450, 92, 380, 2);
          armLayer.fillStyle(dc, 0.92).fillTriangle(640, 86, 647, 93, 640, 100).fillTriangle(640, 86, 633, 93, 640, 100);
          armLayer.lineStyle(1.4, 0xffe1a3, 0.24 + 0.22 * pulse).strokeRoundedRect(488, 414, 304, 48, 7);
        } else if (nm.startsWith('system-settings-') && nm.endsWith('-slider-hit')) {
          const sRect = obj as Phaser.GameObjects.Rectangle;
          if (!sRect.visible) return;
          const b = sRect.getBounds(), tx = b.centerX - 94, ty = b.centerY;
          armLayer.lineStyle(1.2, 0x9ec0d1, 0.45);
          for (const f of [0.25, 0.5, 0.75]) armLayer.lineBetween(tx + 176 * f, ty + 6, tx + 176 * f, ty + 11);
          if (ptr && b.contains(ptr.worldX, ptr.worldY)) {
            armLayer.lineStyle(1.6, 0x8df4ff, 0.45 + 0.3 * pulse).strokeRoundedRect(b.left + 8, ty - 16, b.width - 16, 32, 8);
          }
        } else if (nm.startsWith('system-controls-binding-') && nm.endsWith('-hit')) {
          const kRect = obj as Phaser.GameObjects.Rectangle;
          if (!kRect.visible) return;
          const b = kRect.getBounds(), kx = b.right - 110, ky = b.centerY;
          armLayer.fillStyle(0x02060d, 0.55).fillRoundedRect(kx - 96, ky + 16, 192, 4, 2);
          armLayer.lineStyle(1, 0xffffff, 0.16).lineBetween(kx - 92, ky - 18, kx + 92, ky - 18);
          if (captureAct && nm === `system-controls-binding-${captureAct}-hit`) {
            armLayer.lineStyle(2.2, 0xffe1a3, 0.5 + 0.45 * pulse).strokeRoundedRect(kx - 101, ky - 23, 202, 46, 7);
          }
        } else if (depth < 2 && obj instanceof Phaser.GameObjects.Container && obj.visible) {
          obj.list.forEach(c => visitSys(c, depth + 1));
        }
      };
      scene.children.list.forEach(c => visitSys(c, 0));
    });
    const onTrail = (trail: Phaser.GameObjects.Graphics, edge: number, dir: number, tint: number, u: number, height: number) => {
      trail.clear();
      const fade = Math.sin(Math.PI * u);
      if (fade <= 0.01) return;
      for (let r = 0; r < 3; r += 1) {
        const ry = height * (0.24 + r * 0.26) + Math.sin(u * 4.2 + r) * 16;
        const x0 = edge - dir * (16 + r * 28), x1 = x0 - dir * (135 + u * 95);
        trail.lineStyle(2.2 - r * 0.4, 0xdff6ff, fade * (0.22 - r * 0.04))
          .lineBetween(x0, ry, (x0 + x1) * 0.5, ry - 9 + r * 6)
          .lineBetween((x0 + x1) * 0.5, ry - 9 + r * 6, x1, ry + 4);
      }
      for (let i = 0; i < 16; i += 1) {
        const lane = ((i * 0.618) % 1);
        const fx = edge - dir * (22 + ((i * 29) % 150) + u * (64 + (i % 4) * 26));
        const fy = height * (0.07 + lane * 0.86) + Math.sin(u * 6.2 + i * 1.9) * 22;
        const ang = dir * (-0.28 + Math.sin(u * 5.4 + i * 1.3) * 0.52);
        const len = 13 - (i % 5) * 1.4, bank = (3.4 + (i % 3) * 0.9) * (0.45 + 0.55 * Math.abs(Math.cos(u * 7.5 + i)));
        const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len, nx = -Math.sin(ang) * bank, ny = Math.cos(ang) * bank;
        const col = i % 4 === 0 ? 0xffe6b0 : i % 2 === 0 ? tint : 0xdff4ff;
        const al = fade * (0.76 - (i / 16) * 0.38);
        trail.fillStyle(col, al)
          .fillTriangle(fx + dx, fy + dy, fx - dx * 0.35 + nx, fy - dy * 0.35 + ny, fx - dx * 0.85, fy - dy * 0.85)
          .fillTriangle(fx + dx, fy + dy, fx - dx * 0.85, fy - dy * 0.85, fx - dx * 0.35 - nx * 0.65, fy - dy * 0.35 - ny * 0.65);
        trail.lineStyle(1, 0xffffff, al * 0.72).lineBetween(fx - dx * 0.95, fy - dy * 0.95, fx + dx * 0.88, fy + dy * 0.88);
      }
    };
    const onCeremony = (face: Phaser.GameObjects.Container, accent: number) => {
      if (!face.active || face.getData('kind') !== 'achievement' || face.getByName('ceremony-compass-detail')) return;
      const g = scene.add.graphics({ x: 0, y: -36 }).setName('ceremony-compass-detail');
      g.lineStyle(1.4, 0xffe6a8, 0.65).strokeCircle(0, 0, 82).strokeCircle(0, 0, 42);
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * Math.PI * 2, r0 = i % 2 ? 76 : 72;
        g.lineStyle(i % 4 === 0 ? 2 : 1, 0xffe6a8, i % 4 === 0 ? 0.9 : 0.45)
          .lineBetween(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * 82, Math.sin(a) * 82);
      }
      g.fillStyle(0x0b151f, 0.95).fillCircle(0, 0, 18).lineStyle(2, 0xfff3d0, 0.92).strokeCircle(0, 0, 18);
      g.fillStyle(accent, 0.95).fillPoints([
        new Phaser.Math.Vector2(0, -10), new Phaser.Math.Vector2(10, 0),
        new Phaser.Math.Vector2(0, 10), new Phaser.Math.Vector2(-10, 0),
      ], true);
      face.add(g);
    };
    const onLoadingSkyline = (g: Phaser.GameObjects.Graphics, left: number, base: number, t: number, still: boolean, mark: () => void) => {
      const span = 568;
      for (let i = 0; i < 12; i += 1) {
        const x = left + ((i * 48 - (still ? 0 : t * 14)) % span + span) % span;
        const w = 18 + (i % 3) * 8, h = 10 + ((i * 17) % 14);
        if (x + w > left + span) continue;
        g.fillStyle(0x162938, 0.44).fillRect(x, base - h, w, h);
        if (i % 3 === 0) g.fillTriangle(x + w * 0.2, base - h, x + w * 0.5, base - h - 9, x + w * 0.8, base - h);
      }
      for (let i = 0; i < 15; i += 1) {
        const x = left + ((i * 38 - (still ? 0 : t * 28)) % span + span) % span;
        const w = 16 + (i % 4) * 5, h = 6 + ((i * 23) % 11);
        if (x + w > left + span) continue;
        g.fillStyle(0x284558, 0.62).fillRect(x, base - h, w, h);
        if (i % 2 === 0) g.fillTriangle(x - 1, base - h, x + w * 0.5, base - h - 6, x + w + 1, base - h);
        if (i % 4 === 1) g.lineStyle(1.2, 0x56829c, 0.55).lineBetween(x + w * 0.5, base - h, x + w * 0.5, base - h - 9);
        if (h >= 10 && i % 2 === 1) g.fillStyle(0xffd98e, 0.68).fillRect(x + w * 0.4, base - h + 3, 2.5, 3);
      }
      mark();
    };
    const onRouteWake = (wake: Phaser.GameObjects.Graphics, path: Phaser.Curves.QuadraticBezier, t: number, mark: () => void) => {
      const p0 = new Phaser.Math.Vector2(), p1 = new Phaser.Math.Vector2();
      const tail = Math.max(0, t - 0.34), steps = 14;
      for (let s = 0; s < steps; s += 1) {
        const a = tail + (t - tail) * (s / steps), b = tail + (t - tail) * ((s + 1) / steps);
        if (b <= 0.002) continue;
        path.getPoint(a, p0); path.getPoint(b, p1);
        const u = (s + 1) / steps;
        wake.lineStyle(1.5 + u * 6.5, 0xffe6a8, 0.08 + u * 0.28).lineBetween(p0.x, p0.y, p1.x, p1.y);
        wake.lineStyle(0.8 + u * 2.4, 0xfff9e6, 0.16 + u * 0.66).lineBetween(p0.x, p0.y, p1.x, p1.y);
      }
      for (let k = 1; k <= 3; k += 1) {
        const st = t - k * 0.085;
        if (st <= 0) continue;
        path.getPoint(st, p0);
        const r = 3.6 - k * 0.7;
        wake.fillStyle(0xfff3d0, 0.78 - k * 0.18).fillTriangle(p0.x, p0.y - r, p0.x + r, p0.y, p0.x, p0.y + r).fillTriangle(p0.x, p0.y - r, p0.x - r, p0.y, p0.x, p0.y + r);
      }
      mark();
    };
    let lastCurioAt = -1e6;
    const onCurio = (accent: number, x: number, y: number, size: number) => {
      const r = size * 0.54, g = scene.add.graphics().setName('route-waymark-curio-bevel');
      g.fillStyle(accent, 0.11).fillCircle(x, y, r + 4);
      const oct = Array.from({ length: 8 }, (_, i) => new Phaser.Math.Vector2(x + Math.cos(i * 0.7854 + 0.3927) * r, y + Math.sin(i * 0.7854 + 0.3927) * r));
      g.fillStyle(0x08131e, 0.92).fillPoints(oct, true).lineStyle(1.4, accent, 0.68).strokePoints(oct, true);
      if (scene.time.now - lastCurioAt > 650) { lastCurioAt = scene.time.now; birdAudio.play('curioOpen'); }
    };
    const onBridge = (divider: Phaser.GameObjects.Rectangle) => {
      const bridge = scene.add.graphics().setName('deck-review-comparison-bridge');
      bridge.fillStyle(0x0b1622, 0.96).fillCircle(826, 268, 13).lineStyle(1.5, 0xffe1a3, 0.85).strokeCircle(826, 268, 13)
        .lineBetween(821, 268, 831, 268).lineBetween(827, 264, 831, 268).lineBetween(827, 272, 831, 268)
        .lineStyle(1.2, 0x8df4ff, 0.36).strokeRoundedRect(838, 204, 286, 108, 6);
      renderPose(bridge, () => (divider.visible ? {} : { alpha: 0 }), 'bridge-vis');
    };
    const onCopy = () => {
      birdAudio.play('ui.confirm');
      if (motion() === 'lean') return;
      const ptr = scene.input?.activePointer;
      const sx = ptr?.worldX || 640, sy = ptr?.worldY || 514;
      const spark = scene.add.graphics().setDepth(10001).setName('owned-copy-spark');
      const st = { t: 0 };
      scene.tweens.add({
        targets: st, t: 1, duration: 360, ease: 'Cubic.easeOut',
        onUpdate: () => {
          if (!spark.active) return;
          spark.clear();
          const u = st.t, fade = 1 - u, cy = sy - 14 - u * 18;
          spark.lineStyle(2.2, 0xffe1a3, 0.92 * fade).lineBetween(sx - 6, cy, sx - 1, cy + 5).lineBetween(sx - 1, cy + 5, sx + 8, cy - 5);
          for (let i = 0; i < 6; i += 1) {
            const a = (i * Math.PI) / 3 + u * 0.5, r = 10 + u * 20;
            spark.fillStyle(0x8df4ff, 0.8 * fade).fillCircle(sx + Math.cos(a) * r, cy + Math.sin(a) * r, 2);
          }
        },
        onComplete: () => spark.destroy(),
      });
    };
    const paintStar = (g: Phaser.GameObjects.Graphics, cx: number, cy: number, ro: number, ri: number, rot: number, col: number, al: number) => {
      if (al <= 0.01) return;
      const pts: Phaser.Math.Vector2[] = [];
      for (let k = 0; k < 8; k += 1) {
        const a = rot + (k * Math.PI) / 4, r = k % 2 === 0 ? ro : ri;
        pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
      }
      g.fillStyle(col, al).fillPoints(pts, true);
      g.fillStyle(0xffffff, al * 0.85).fillCircle(cx, cy, Math.max(1, ri * 0.65));
    };
    const paintPlume = (g: Phaser.GameObjects.Graphics, cx: number, cy: number, len: number, wid: number, ang: number, bank: number, col: number, al: number) => {
      if (al <= 0.01) return;
      const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
      const w = wid * (0.35 + 0.65 * Math.abs(bank)), nx = -Math.sin(ang) * w, ny = Math.cos(ang) * w;
      g.fillStyle(col, al)
        .fillTriangle(cx + dx, cy + dy, cx + dx * 0.1 + nx, cy + dy * 0.1 + ny, cx - dx * 0.85, cy - dy * 0.85)
        .fillTriangle(cx + dx, cy + dy, cx - dx * 0.85, cy - dy * 0.85, cx - dx * 0.15 - nx * 0.72, cy - dy * 0.15 - ny * 0.72);
      g.lineStyle(1.1, 0xfff9ea, al * 0.82).lineBetween(cx - dx * 0.96, cy - dy * 0.96, cx + dx * 0.92, cy + dy * 0.92);
    };
    const onTitleLaunch = (
      group: Phaser.GameObjects.Container, x: number, y: number, w: number, dur: number, reduced: boolean, lean: boolean, mark: () => void,
    ) => {
      mark();
      const g = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setName('title-run-launch-flourish');
      group.add(g);
      const drawAt = (u: number) => {
        if (!g.active) return;
        g.clear();
        const fade = reduced ? 0.78 : Math.sin(Math.PI * Math.pow(u, 0.68));
        const hw = w * 0.5, pad = 4 + u * 8;
        g.lineStyle(2, 0xf2c97d, 0.85 * fade).strokeRoundedRect(x - hw - pad, y - 24 - u * 4, w + pad * 2, 48 + u * 8, 10);
        g.lineStyle(1, 0x8df4ff, 0.55 * fade).strokeRoundedRect(x - hw - pad - 4, y - 28 - u * 6, w + (pad + 4) * 2, 56 + u * 12, 12);
        for (const [cx0, cy0, sx, sy] of [[x - hw - pad - 2, y - 24, 1, 1], [x + hw + pad + 2, y - 24, -1, 1], [x - hw - pad - 2, y + 24, 1, -1], [x + hw + pad + 2, y + 24, -1, -1]] as const) {
          g.lineStyle(1.8, 0xfff3d0, 0.9 * fade).lineBetween(cx0, cy0, cx0 + sx * 12, cy0).lineBetween(cx0, cy0, cx0, cy0 + sy * 10);
        }
        if (!reduced) {
          const sx = x - hw + 18 + u * (w - 36), sw = Math.sin(Math.PI * u);
          if (sw > 0.04) {
            g.fillStyle(0xfff6dc, 0.46 * sw).fillPoints([
              new Phaser.Math.Vector2(Phaser.Math.Clamp(sx - 18, x - hw + 6, x + hw - 6), y - 21),
              new Phaser.Math.Vector2(Phaser.Math.Clamp(sx + 14, x - hw + 6, x + hw - 6), y - 21),
              new Phaser.Math.Vector2(Phaser.Math.Clamp(sx + 2, x - hw + 6, x + hw - 6), y + 21),
              new Phaser.Math.Vector2(Phaser.Math.Clamp(sx - 30, x - hw + 6, x + hw - 6), y + 21),
            ], true);
          }
          const rOut = 42 + u * 46, rIn = 28 + u * 24, aOut = u * 0.52, aIn = -u * 0.68;
          g.lineStyle(1.4, 0xf2c97d, 0.48 * fade).strokeCircle(x, y, rOut);
          g.lineStyle(1.1, 0x8df4ff, 0.42 * fade).strokeCircle(x, y, rIn);
          for (let k = 0; k < 4; k += 1) {
            const a = aOut + (k * Math.PI) / 2;
            paintStar(g, x + Math.cos(a) * rOut, y + Math.sin(a) * rOut * 0.52, 5.5, 1.6, a, k % 2 ? 0x8df4ff : 0xffe6a8, 0.82 * fade);
            const b = aIn + (k * Math.PI) / 2 + Math.PI / 4;
            g.fillStyle(0xfff3d0, 0.65 * fade).fillCircle(x + Math.cos(b) * rIn, y + Math.sin(b) * rIn * 0.52, 2);
          }
          const head = Math.min(1, u * 1.35), tail = Math.max(0, u * 1.2 - 0.55);
          for (const side of [-1, 1] as const) {
            const x0 = x + side * (hw - 12), x1 = x + side * (hw + 142);
            for (let s = 0; s < 10; s += 1) {
              const t0 = tail + (head - tail) * (s / 10), t1 = tail + (head - tail) * ((s + 1) / 10);
              const px0 = x0 + (x1 - x0) * t0, px1 = x0 + (x1 - x0) * t1;
              const py0 = y + Math.sin(t0 * 4.2) * -10, py1 = y + Math.sin(t1 * 4.2) * -10;
              const wSeg = Math.sin((Math.PI * (s + 1)) / 10);
              g.lineStyle(1.2 + wSeg * 3.8, 0x8df4ff, 0.46 * fade * wSeg).lineBetween(px0, py0, px1, py1);
              g.lineStyle(0.7 + wSeg * 1.6, 0xfff3d0, 0.72 * fade * wSeg).lineBetween(px0, py0 - 1.5, px1, py1 - 1.5);
            }
          }
          const pCount = lean ? 6 : 12;
          for (let i = 0; i < pCount; i += 1) {
            const side = i % 2 === 0 ? -1 : 1, seed = (i * 0.618) % 1;
            const px = x + side * (hw * 0.68 + seed * 42 + u * (58 + (i % 4) * 24));
            const py = y + (seed - 0.5) * 38 - Math.sin(u * 3.4 + i) * (8 + (i % 3) * 4);
            const ang = (side > 0 ? 0 : Math.PI) + side * (-0.18 + Math.sin(u * 5 + i) * 0.34);
            const col = i % 3 === 0 ? 0xffe6a8 : i % 3 === 1 ? 0x8df4ff : 0xdff6ff;
            paintPlume(g, px, py, 13 - (i % 4) * 1.6, 3.8, ang, Math.cos(u * 8.5 + i * 1.7), col, 0.84 * fade);
          }
        }
        paintStar(g, x - hw - pad, y, 7, 2, u * 0.8, 0xffe6a8, 0.9 * fade);
        paintStar(g, x + hw + pad, y, 7, 2, -u * 0.8, 0xffe6a8, 0.9 * fade);
      };
      drawAt(reduced ? 0.35 : 0.08);
      if (!reduced) {
        const st = { u: 0.08 };
        scene.tweens.add({ targets: st, u: 1, duration: dur, ease: 'Cubic.easeOut', onUpdate: () => drawAt(st.u) });
      }
    };
    const onRouteCommit = (
      arc: Phaser.Curves.QuadraticBezier, from: { x: number; y: number }, to: { x: number; y: number }, reduced: boolean, lean: boolean, mark: () => void,
    ) => {
      mark();
      const g = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setName('route-commit-streak');
      const p0 = new Phaser.Math.Vector2(), p1 = new Phaser.Math.Vector2(), tg = new Phaser.Math.Vector2();
      const drawAt = (u: number) => {
        if (!g.active) return;
        g.clear();
        const fade = reduced ? 0.65 : 1 - Math.pow(u, 2.2);
        const rDep = 14 + u * 34;
        g.lineStyle(1.6, 0xf2c97d, 0.62 * fade).strokeCircle(from.x, from.y, rDep);
        g.lineStyle(1, 0x8df4ff, 0.44 * fade).strokeCircle(from.x, from.y, rDep * 0.66);
        const head = reduced ? 1 : Math.min(1, 0.14 + u * 1.38);
        const tail = reduced ? 0 : Math.max(0, u * 1.28 - 0.54);
        const segs = 16;
        for (let s = 0; s < segs; s += 1) {
          const a = tail + (head - tail) * (s / segs), b = tail + (head - tail) * ((s + 1) / segs);
          if (b <= a + 0.002) continue;
          arc.getPoint(a, p0); arc.getPoint(b, p1);
          const env = Math.sin((Math.PI * (s + 1)) / segs);
          g.lineStyle(2 + env * 6.4, 0x62dcf5, 0.34 * fade * env).lineBetween(p0.x, p0.y, p1.x, p1.y);
          g.lineStyle(1.2 + env * 3, 0xf6cc7a, 0.62 * fade * env).lineBetween(p0.x, p0.y - 1.5, p1.x, p1.y - 1.5);
          g.lineStyle(0.8 + env * 1.4, 0xfff9ea, 0.86 * fade * env).lineBetween(p0.x, p0.y - 1, p1.x, p1.y - 1);
        }
        if (!reduced) {
          arc.getPoint(head, p0); arc.getTangent(head, tg);
          paintStar(g, p0.x, p0.y, 10, 2.6, Math.atan2(tg.y, tg.x) + u * 2.2, 0xfff3d0, 0.92 * fade);
          if (head > 0.76) {
            const k = (head - 0.76) / 0.24, rArr = 10 + (1 - fade + k * 0.4) * 28;
            g.lineStyle(1.8, 0xffe6a8, 0.78 * fade).strokeCircle(to.x, to.y, rArr);
            paintStar(g, to.x, to.y, 9, 2.4, u * 1.6, 0xffe6a8, 0.85 * fade);
          }
          const fCount = lean ? 5 : 10;
          for (let i = 0; i < fCount; i += 1) {
            const ft = ((i + 0.5) / fCount) * 0.88;
            if (head < ft) continue;
            const age = Math.min(1, (u - ft * 0.62) * 1.7);
            if (age <= 0 || age >= 1) continue;
            arc.getPoint(ft, p0); arc.getTangent(ft, tg);
            const side = i % 2 === 0 ? 1 : -1, drift = (6 + (i % 3) * 5) * side + age * side * 14;
            const fx = p0.x - tg.y * drift + tg.x * age * 26, fy = p0.y + tg.x * drift + tg.y * age * 26 - age * 6;
            const ang = Math.atan2(tg.y, tg.x) + side * (0.22 + age * 0.45);
            paintPlume(g, fx, fy, 12 - (i % 3) * 1.5, 3.5, ang, Math.cos(age * 7 + i), i % 2 ? 0x8df4ff : 0xffe6a8, (1 - age) * 0.84);
          }
        }
      };
      drawAt(reduced ? 0.3 : 0.04);
      if (reduced) {
        scene.time.delayedCall(150, () => g.destroy());
      } else {
        const st = { u: 0.04 };
        scene.tweens.add({ targets: st, u: 1, duration: 480, ease: 'Cubic.easeOut', onUpdate: () => drawAt(st.u), onComplete: () => g.destroy() });
      }
    };
    const onDistrictAdvance = (x: number, y: number, reduced: boolean, lean: boolean, mark: () => void) => {
      mark();
      const g = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setName('district-advance-flourish');
      const cy = y - 28;
      const drawAt = (u: number) => {
        if (!g.active) return;
        g.clear();
        const fade = reduced ? 0.55 : u < 0.16 ? u / 0.16 : u > 0.72 ? (1 - u) / 0.28 : 1;
        const r = 104 + u * 16, rot = u * 0.32;
        g.lineStyle(1.3, 0xf2c97d, 0.34 * fade).strokeCircle(x, cy, r);
        for (let k = 0; k < 8; k += 1) {
          const a = rot + (k * Math.PI) / 4, r0 = k % 2 === 0 ? r - 12 : r - 6, r1 = k % 2 === 0 ? r + 22 : r + 10;
          g.lineStyle(k % 2 === 0 ? 1.6 : 1, 0xffe6a8, (k % 2 === 0 ? 0.46 : 0.28) * fade)
            .lineBetween(x + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.44, x + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.44);
        }
        paintStar(g, x - 318 - u * 14, cy + 8, 7.5, 2, u * 1.4, 0xffe6a8, 0.78 * fade);
        paintStar(g, x + 318 + u * 14, cy + 8, 7.5, 2, -u * 1.4, 0xffe6a8, 0.78 * fade);
        if (!reduced) {
          const pCount = lean ? 6 : 14;
          for (let i = 0; i < pCount; i += 1) {
            const side = i % 2 === 0 ? -1 : 1, seed = ((i * 0.618) % 1);
            const lu = Phaser.Math.Clamp((u - seed * 0.28) / 0.72, 0, 1);
            if (lu <= 0 || lu >= 1) continue;
            const px = x + side * (96 + seed * 210 + lu * 54);
            const py = y + 54 - seed * 110 - lu * 38 + Math.sin(lu * 5 + i) * 6;
            const ang = (side > 0 ? -0.22 : Math.PI + 0.22) + Math.sin(lu * 4 + i) * 0.25;
            paintPlume(g, px, py, 13 - (i % 4) * 1.4, 3.6, ang, Math.cos(lu * 6.5 + i), i % 3 === 0 ? 0x8df4ff : 0xffe6a8, Math.sin(Math.PI * lu) * 0.78);
          }
        }
      };
      drawAt(reduced ? 0.5 : 0.04);
      if (reduced) {
        scene.time.delayedCall(2600, () => g.destroy());
      } else {
        const st = { u: 0.04 };
        scene.tweens.add({ targets: st, u: 1, duration: 2200, ease: 'Sine.easeOut', onUpdate: () => drawAt(st.u), onComplete: () => g.destroy() });
      }
    };
    const onMarketPurchase = (x: number, y: number, accent: number, reduced: boolean, lean: boolean) => {
      const g = scene.add.graphics().setDepth(23002).setBlendMode(Phaser.BlendModes.ADD).setName('market-purchase-flourish');
      const drawAt = (u: number) => {
        if (!g.active) return;
        g.clear();
        const fade = reduced ? 0.65 : 1 - Math.pow(u, 1.7);
        const r = 22 + u * 68;
        g.lineStyle(2, accent, 0.72 * fade).strokeCircle(x, y, r);
        g.lineStyle(1.1, 0xfff6dc, 0.54 * fade).strokeCircle(x, y, r * 0.76);
        const count = lean ? 6 : 10;
        for (let i = 0; i < count; i += 1) {
          const a = (i / count) * Math.PI * 2 + u * (i % 2 ? 0.42 : -0.36);
          const pr = 16 + u * (48 + (i % 3) * 16);
          const px = x + Math.cos(a) * pr, py = y + Math.sin(a) * pr;
          if (i % 2 === 0) paintStar(g, px, py, 6.5 - u * 2.5, 1.8, a + u * 1.8, i % 4 === 0 ? 0x8df4ff : 0xffe8aa, 0.9 * fade);
          else paintPlume(g, px, py, 11 - u * 3, 3.2, a, Math.cos(u * 7 + i), 0xf6cc7a, 0.82 * fade);
        }
      };
      drawAt(reduced ? 0.35 : 0.05);
      if (reduced) {
        scene.time.delayedCall(650, () => g.destroy());
      } else {
        const st = { u: 0.05 };
        scene.tweens.add({ targets: st, u: 1, duration: 540, ease: 'Cubic.easeOut', onUpdate: () => drawAt(st.u), onComplete: () => g.destroy() });
      }
    };
    scene.events.on('quiet-button', onBtn);
    scene.events.on('wing-trail', onTrail);
    scene.events.on('waymark-curio', onCurio);
    scene.events.on('comparison-bridge', onBridge);
    scene.events.on('owned-copy-sparkle', onCopy);
    scene.events.on('ceremony-face', onCeremony);
    scene.events.on('loading-skyline', onLoadingSkyline);
    scene.events.on('route-wake', onRouteWake);
    scene.events.on('title-launch-choreo', onTitleLaunch);
    scene.events.on('route-commit-choreo', onRouteCommit);
    scene.events.on('district-advance-choreo', onDistrictAdvance);
    scene.events.on('market-purchase-choreo', onMarketPurchase);
    if (scene.scene.key === 'CeremonyScene') {
      const existing = scene.children.getByName('ceremony-card-face') as Phaser.GameObjects.Container | null;
      if (existing) onCeremony(existing, 0xe8b830);
      const haloG = scene.children.getByName('ceremony-sigil-halo') as Phaser.GameObjects.Graphics | null;
      if (haloG && !haloG.getData('sunburstPolished')) {
        haloG.setData('sunburstPolished', true);
        haloG.lineStyle(1, 0xffe6a8, 0.24).strokeCircle(0, 0, 252);
        for (let i = 0; i < 16; i += 2) {
          const a = ((i + 0.5) * Math.PI) / 8;
          haloG.lineStyle(1.2, 0xffe6a8, 0.3).lineBetween(Math.cos(a) * 198, Math.sin(a) * 198, Math.cos(a) * 238, Math.sin(a) * 238);
        }
      }
    }
    if (scene.scene.key === 'RecapScene') {
      const rCard = scene.children.getByName('recap-card') as Phaser.GameObjects.Container | null;
      if (rCard && !rCard.getByName('recap-postcard-trim')) {
        const rg = scene.add.graphics().setName('recap-postcard-trim');
        rg.lineStyle(1, 0xffe6a8, 0.22).strokeRoundedRect(-492, -242, 984, 484, 6);
        for (let c = 0; c < 9; c += 1) {
          const sx = -190 + (c % 3) * 222, sy = -250 + 183 + Math.floor(c / 3) * 70;
          rg.lineStyle(1, 0xd8bc77, 0.2).lineBetween(sx, sy, sx + 184, sy);
        }
        rCard.addAt(rg, 3);
        const lastRun = (window as unknown as { __birdSquadLastRun?: { seed?: string; routeMarks?: string[] } }).__birdSquadLastRun;
        if (lastRun?.routeMarks?.length) {
          const mvp = getMvpWaymarkForRun(makeRelicRunKey(0, lastRun.seed), lastRun.routeMarks);
          if (mvp) {
            const ribbon = scene.add.text(468, -218, `★ Honored Relic: ${mvp.name}`, {
              fontFamily: 'Trebuchet MS, sans-serif', fontSize: '18px', fontStyle: 'bold', color: '#ffe7a8', resolution: 2,
            }).setOrigin(1, 0.5).setName('recap-mvp-waymark');
            rCard.add(ribbon);
          }
        }
      }
    }
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.data?.remove('wing-trail-bound');
      scene.events.off('quiet-button', onBtn);
      scene.events.off('wing-trail', onTrail);
      scene.events.off('waymark-curio', onCurio);
      scene.events.off('comparison-bridge', onBridge);
      scene.events.off('owned-copy-sparkle', onCopy);
      scene.events.off('ceremony-face', onCeremony);
      scene.events.off('loading-skyline', onLoadingSkyline);
      scene.events.off('route-wake', onRouteWake);
      scene.events.off('title-launch-choreo', onTitleLaunch);
      scene.events.off('route-commit-choreo', onRouteCommit);
      scene.events.off('district-advance-choreo', onDistrictAdvance);
      scene.events.off('market-purchase-choreo', onMarketPurchase);
    });
  }
  if (scene.scene.key === 'MenuScene') { dressTitlePolish(scene as MenuScene); return; }
  if (scene.scene.key === 'DailyFlightScene') { dressDailyPolish(scene); return; }
  if (scene.scene.key !== 'RouteScene' || scene.data?.get('route-polished')) return;
  scene.data?.set('route-polished', true);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.data?.remove('route-polished'));
  let markerAngle = 0;
  const onMedallions = () => {
    let nodeTypes: Map<string, string> | undefined;
    try {
      nodeTypes = new Map(currentMap().nodes.map(n => [n.id, n.type] as const));
    } catch { /* fallback if map unavailable */ }
    const routeHost = scene as unknown as {
      runState?: { currentHp?: number; scrap?: number };
      runMaxHp?: () => number;
    };
    const maxHp = Math.max(1, routeHost.runMaxHp?.() ?? 38);
    const hpRatio = (routeHost.runState?.currentHp ?? maxHp) / maxHp;
    const scrap = routeHost.runState?.scrap ?? 0;

    let idx = 0;
    for (const child of scene.children.list) {
      if (child.name === 'route-node-pulse' && nodeTypes) {
        const nodeId = String(child.getData('routeNodeId') ?? '');
        const accent = routeNodePulseAccent(nodeTypes.get(nodeId) ?? 'street', hpRatio, scrap);
        (child as Phaser.GameObjects.Arc).setStrokeStyle(2.2, accent, 1).setData('pulseAccent', accent);
      }
      const st = child.getData('routeNodeState');
      if (child.name === 'route-node-icon' && (st === 'selectable' || st === 'selected')) {
        const p = idx++ * 0.9, node = child as Phaser.GameObjects.GameObject & { x: number; y: number };
        renderPose(child, () => {
          if (motion() !== 'full') return {};
          const ptr = scene.input?.activePointer;
          const hov = Boolean(ptr && Math.hypot(ptr.worldX - node.x, ptr.worldY - node.y) < 38);
          return { dy: Math.sin(sceneNow(scene) / 680 + p) * 1.8 - (hov ? 3.5 : 0), ...(hov ? { scale: 1.08 } : {}) };
        }, 'float');
      }
    }
  };
  scene.events.on('route-medallions', onMedallions);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off('route-medallions', onMedallions));
  const onSlip = (
    g: Phaser.GameObjects.Graphics,
    slips: ReadonlyArray<{ curve: Phaser.Curves.QuadraticBezier; kind: 'primary' | 'available' | 'secondary' }>,
    now: number,
  ) => {
    drawRouteSlipstream(scene, g, slips, now);
    const marker = scene.children.getByName('route-flock-marker') as Phaser.GameObjects.Container | null;
    if (!marker?.active || motion() !== 'full') return;
    const ptr = scene.input?.activePointer;
    let hovered: (Phaser.GameObjects.GameObject & { x: number; y: number }) | undefined;
    let selected: (Phaser.GameObjects.GameObject & { x: number; y: number }) | undefined;
    for (const child of scene.children.list) {
      if (child.name !== 'route-node-icon') continue;
      const st = child.getData('routeNodeState');
      if (st !== 'selectable' && st !== 'selected') continue;
      const node = child as Phaser.GameObjects.GameObject & { x: number; y: number };
      if (st === 'selected') selected = node;
      if (ptr && Math.hypot(ptr.worldX - node.x, ptr.worldY - node.y) < 42) hovered = node;
    }
    const aim = hovered ?? selected;
    const targetDeg = aim
      ? Phaser.Math.Clamp(Phaser.Math.RadToDeg(Math.atan2(aim.y - marker.y, aim.x - marker.x)) * 0.48, -22, 22)
      : 0;
    markerAngle += (targetDeg - markerAngle) * 0.18;
    marker.setAngle(Math.abs(markerAngle) < 0.15 ? 0 : markerAngle)
      .setData('facingNodeId', aim ? String(aim.getData('routeNodeId') ?? '') : '');
  };
  const onHaptic = (moment: HapticMoment) => pulseHaptic(scene, moment);
  const onSupply = (filled: number, cap: number, timing: string | undefined, armed: boolean, add: (o: Phaser.GameObjects.GameObject) => void) =>
    dressSupplySatchel(scene, filled, cap, timing, armed, add);
  const onArrival = (card: Phaser.GameObjects.Container, idx: number, accent: number, elapsed: number, enter: number) =>
    drawArrivalWeather(scene, card, idx, accent, elapsed, enter);
  const onTip = (tip: Phaser.GameObjects.Container, nodeX: number) => {
    const frame = tip.getByName('route-node-tooltip-frame') as Phaser.GameObjects.Rectangle | null;
    if (!frame || motion() === 'lean') return;
    const caret = scene.add.graphics().setName('route-node-tooltip-caret');
    const cx = Phaser.Math.Clamp(nodeX, frame.x - frame.width / 2 + 18, frame.x + frame.width / 2 - 18);
    const by = frame.y + frame.height / 2;
    caret.fillStyle(0x07121c, 0.98).fillTriangle(cx - 7, by - 1, cx + 7, by - 1, cx, by + 7);
    caret.lineStyle(1.2, 0xd8bc77, 0.8).lineBetween(cx - 7, by, cx, by + 7).lineBetween(cx, by + 7, cx + 7, by);
    caret.fillStyle(0xd8bc77, 0.72).fillRect(frame.x - frame.width / 2 + 16, frame.y - frame.height / 2 + 1, frame.width - 32, 2);
    tip.add(caret);
    if (motion() === 'full') {
      const born = wallNow();
      renderPose(tip, () => {
        const dt = wallNow() - born;
        if (dt >= 85) return undefined;
        const k = 1 - (1 - Math.max(0, dt / 85)) ** 3;
        return { dy: (1 - k) * 5, alpha: k };
      }, 'tip-in');
    }
  };
  scene.events.on('route-slipstream', onSlip);
  scene.events.on('route-haptic', onHaptic);
  scene.events.on('supply-drawer', onSupply);
  scene.events.on('arrival-weather', onArrival);
  scene.events.on('route-tooltip', onTip);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.events.off('route-slipstream', onSlip);
    scene.events.off('route-haptic', onHaptic);
    scene.events.off('supply-drawer', onSupply);
    scene.events.off('arrival-weather', onArrival);
    scene.events.off('route-tooltip', onTip);
  });
}

export function dressSupplySatchel(
  scene: Phaser.Scene,
  filled: number,
  cap: number,
  timing: string | undefined,
  armed: boolean,
  add: (o: Phaser.GameObjects.GameObject) => void,
) {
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
}

function drawArrivalWeather(
  scene: Phaser.Scene,
  card: Phaser.GameObjects.Container,
  district: number,
  accent: number,
  elapsed: number,
  enter: number,
) {
  let g = card.getByName('district-arrival-weather') as Phaser.GameObjects.Graphics | null;
  if (!g) {
    g = scene.add.graphics().setName('district-arrival-weather').setBlendMode(Phaser.BlendModes.ADD);
    card.addAt(g, 3);
  }
  g.clear();
  const { width: w, height: h } = scene.scale.gameSize;
  const d = 7 * enter;
  g.fillStyle(accent, 0.9 * enter).fillPoints([
    new Phaser.Math.Vector2(w / 2, 420 - d),
    new Phaser.Math.Vector2(w / 2 + d * 1.4, 420),
    new Phaser.Math.Vector2(w / 2, 420 + d),
    new Phaser.Math.Vector2(w / 2 - d * 1.4, 420),
  ], true);
  const t = elapsed / 1000;
  for (let i = 0; i < 14; i += 1) {
    const seed = i * 97.3;
    if (district === 0) {
      const rx = ((seed * 13 + t * 220) % (w + 120)) - 60;
      const ry = ((seed * 29 + t * 520) % (h - 168)) + 84;
      g.lineStyle(1.3, 0x9bd7f2, 0.34).lineBetween(rx, ry, rx - 9, ry + 22);
    } else if (district === 1) {
      const ex = (seed * 31 + Math.sin(t * 1.6 + i) * 28) % w;
      const ey = h - 90 - ((seed * 19 + t * 48) % (h - 180));
      g.fillStyle(0xffc978, 0.42).fillCircle(ex, ey, 2.2 + (i % 2));
    } else if (district === 2) {
      const sx = (seed * 43 + t * 90) % w;
      const sy = 100 + ((seed * 23) % (h - 200));
      g.lineStyle(1.4, 0x8df4ff, 0.25 + 0.2 * Math.sin(t * 5 + i)).lineBetween(sx - 10, sy, sx + 10, sy);
    } else {
      const fx = (seed * 37 + t * 68) % w;
      const fy = 96 + ((seed * 17 + Math.sin(t * 1.4 + i) * 22) % (h - 192));
      g.fillStyle(0xffe5a3, 0.38).fillEllipse(fx, fy, 7, 2.6);
    }
  }
}

const compassAngles = new WeakMap<Phaser.Scene, number>();

export function drawRouteSlipstream(
  scene: Phaser.Scene,
  g: Phaser.GameObjects.Graphics,
  slips: ReadonlyArray<{ curve: Phaser.Curves.QuadraticBezier; kind: 'primary' | 'available' | 'secondary' }>,
  now: number,
) {
  g.clear();
  const routeHost = scene as unknown as Record<string, unknown> & { runState?: { mapIndex?: number } };
  const mapIdx = routeHost.runState?.mapIndex ?? 0;
  const modalOpen = ['cardPickerMode', 'marketOpen', 'deckOverlayOpen', 'nodeChoiceOpen', 'flockOverlayOpen'].some(f => routeHost[f]);
  if (!modalOpen && motion() !== 'lean') {
    const tSec = now / 1000;
    const dTint = ([0x8bc9e8, 0xffc878, 0x8df4ff, 0xffe6a3] as const)[mapIdx] ?? 0x8bc9e8;
    g.lineStyle(1, dTint, 0.18).lineBetween(48, 184, 1232, 184);
    if (motion() === 'full') {
      for (let i = 0; i < 10; i += 1) {
        const seed = i * 113.7;
        if (mapIdx === 0) {
          const rx = ((seed * 11 + tSec * 140) % 1200) + 40;
          const ry = ((seed * 23 + tSec * 310) % 460) + 195;
          g.lineStyle(1.1, 0x9bd7f2, 0.18).lineBetween(rx, ry, rx - 6, ry + 15);
        } else if (mapIdx === 1) {
          const ex = ((seed * 29 + Math.sin(tSec * 1.4 + i) * 22) % 1160) + 60;
          const ey = 640 - ((seed * 17 + tSec * 34) % 440);
          g.fillStyle(0xffcb7d, 0.24).fillCircle(ex, ey, 2 + (i % 2));
        } else if (mapIdx === 2) {
          const sx = ((seed * 37 + tSec * 72) % 1160) + 60;
          const sy = 205 + ((seed * 19) % 430);
          g.lineStyle(1.2, 0x8df4ff, 0.14 + 0.12 * Math.sin(tSec * 4.2 + i)).lineBetween(sx - 8, sy, sx + 8, sy);
        } else {
          const fx = ((seed * 41 + tSec * 56) % 1160) + 60;
          const fy = 200 + ((seed * 13 + Math.sin(tSec * 1.3 + i) * 18) % 430);
          g.fillStyle(0xffe5a3, 0.22).fillEllipse(fx, fy, 6, 2.2);
        }
      }
    }
  }
  if (Boolean(routeHost.marketOpen) && motion() !== 'lean') {
    for (const child of scene.children.list) {
      if (child.name === 'market-card-offer-frame' && (child as Phaser.GameObjects.Rectangle).visible) {
        const mb = (child as Phaser.GameObjects.Rectangle).getBounds();
        g.lineStyle(1.3, 0xd8bc77, 0.55).lineBetween(mb.left + 10, mb.top + 3, mb.right - 10, mb.top + 3);
        g.fillStyle(0xffe6a8, 0.78).fillCircle(mb.centerX, mb.top + 3, 2.2);
      }
    }
  }
  slips.forEach(({ curve, kind }, idx) => {
    const p = kind === 'primary', n = p ? 3 : kind === 'available' ? 2 : 1;
    for (let i = 0; i < n; i += 1) {
      const u = (now / (p ? 1450 : 2100) + i / n + idx * 0.19) % 1;
      if (u > 0.92) continue;
      const a = curve.getPoint(u), b = curve.getPoint(Math.min(1, u + (p ? 0.08 : 0.055)));
      g.lineStyle(p ? 2.4 : 1.7, p ? 0xffe094 : 0x8ef3ff, Math.sin(Math.PI * u) * (p ? 0.65 : kind === 'available' ? 0.42 : 0.24))
        .lineBetween(a.x, a.y, b.x, b.y);
    }
  });
  if (!modalOpen) {
    const cx = 101, cy = 656, r = 20;
    const sel = scene.children.getByName('route-node-selected-backplate') as (Phaser.GameObjects.Arc & { x: number; y: number }) | null;
    const targetAng = sel ? Math.atan2(sel.y - cy, sel.x - cx) : -Math.PI / 4 + Math.sin(now / 1800) * 0.12;
    const prev = compassAngles.get(scene) ?? targetAng;
    const ang = prev + Phaser.Math.Angle.Wrap(targetAng - prev) * 0.12;
    compassAngles.set(scene, ang);
    g.lineStyle(1.2, 0xd8bc77, 0.34).strokeCircle(cx, cy, r).strokeCircle(cx, cy, r * 0.68);
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2;
      g.lineBetween(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3), cx + Math.cos(a) * (r + 4), cy + Math.sin(a) * (r + 4));
    }
    const nx = Math.cos(ang), ny = Math.sin(ang), px = -ny * 3.6, py = nx * 3.6;
    g.fillStyle(0xffe1a3, 0.58).fillTriangle(cx + nx * (r - 2), cy + ny * (r - 2), cx + px, cy + py, cx - px, cy - py);
    g.fillStyle(0x7ab8d6, 0.32).fillTriangle(cx - nx * (r - 5), cy - ny * (r - 5), cx + px, cy + py, cx - px, cy - py);
  }
}

const LEADER_RAILS = [0xf2c97d, 0xff9d4d, 0xd8e0ea, 0x7ab8d6, 0x8fd6a0] as const;

function dressDailyPolish(scene: Phaser.Scene) {
  if (scene.data?.get('daily-polished')) return;
  scene.data?.set('daily-polished', true);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.data?.remove('daily-polished'));
  const g = scene.add.graphics().setDepth(2).setName('daily-polish-trim');
  if ('fillGradientStyle' in g) {
    g.fillGradientStyle(0x1f3648, 0x1f3648, 0x0b151f, 0x0b151f, 0.34, 0.34, 0, 0)
      .fillRect(81, 208, 538, 96).fillRect(661, 208, 538, 96);
  }
  g.fillStyle(0xd8bc77, 0.78).fillRect(100, 209, 500, 2).fillRect(680, 209, 500, 2);
  const loan = scene.children.getByName('daily-leader-loan') as Phaser.GameObjects.Text | null;
  if (loan) {
    const b = loan.getBounds();
    g.fillStyle(0x0b2530, 0.72).fillRoundedRect(b.left - 8, b.top - 3, b.width + 16, b.height + 6, 5);
    g.lineStyle(1, 0x8df4ff, 0.68).strokeRoundedRect(b.left - 8, b.top - 3, b.width + 16, b.height + 6, 5);
  }
  const scores = scene.children.list.filter((o): o is Phaser.GameObjects.Text => o.name === 'daily-history-score');
  if (scores.length) {
    const nums = scores.map(s => Number(s.text.replace(/[^0-9]/g, '')) || 0);
    const maxS = Math.max(1, ...nums);
    scores.forEach((s, i) => {
      const w = Math.max(8, Math.round((nums[i] / maxS) * 96));
      g.fillStyle(0x132635, 0.75).fillRect(1080, s.y + 24, 96, 3);
      g.fillStyle(0xf2c97d, 0.85).fillRect(1176 - w, s.y + 24, w, 3);
    });
  }
  let portraitTiltBound = false;
  eachFrame(scene, () => {
    if (portraitTiltBound) return;
    const pImg = scene.children.getByName('daily-leader-portrait') as (Phaser.GameObjects.Image & { x: number; y: number }) | null;
    if (!pImg) return;
    portraitTiltBound = true;
    renderPose(pImg, () => {
      if (motion() !== 'full') return {};
      const ptr = scene.input?.activePointer;
      if (!ptr || Math.abs(ptr.worldX - pImg.x) > 84 || Math.abs(ptr.worldY - pImg.y) > 116) return {};
      const nx = (ptr.worldX - pImg.x) / 84;
      return { dy: -3, scale: 1.025, rot: nx * 0.025 };
    }, 'daily-tilt');
  });
}

export function dressTitlePolish(scene: MenuScene) {
  if (scene.data?.get('title-polished')) return;
  scene.data?.set('title-polished', true);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.data?.remove('title-polished'));
  const surface = scene.children.getByName('title-setup-surface');
  if (surface) renderPose(surface, () => ({ alpha: 0.74 }), 'setup-veil');
  const scrim = scene.children.getByName('title-home-scrim');
  if (scrim) renderPose(scrim, () => ({ alpha: 0 }), 'atelier-scrim');

  const homeUnderlay = scene.add.graphics().setName('title-atelier-underlay');
  let logoShadow: Phaser.GameObjects.Image | undefined;
  let logoGlow: Phaser.GameObjects.Image | undefined;
  if (scrim) {
    const baseIdx = scene.children.getIndex(scrim) + 1;
    scene.children.moveTo(homeUnderlay, baseIdx);
    if (scene.textures.exists('spectacle-glow')) {
      logoShadow = scene.add.image(260, 224, 'spectacle-glow').setTint(0x030812).setDisplaySize(540, 310).setAlpha(0.6).setName('title-logo-cushion');
      logoGlow = scene.add.image(260, 220, 'spectacle-glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffba5c).setDisplaySize(440, 236).setAlpha(0.2).setName('title-logo-aura');
      scene.children.moveTo(logoShadow, baseIdx + 1);
      scene.children.moveTo(logoGlow, baseIdx + 2);
    }
  }
  const homeTrim = scene.add.graphics().setDepth(2).setName('title-atelier-trim');

  scene.leaderPanels.forEach((entry) => {
    if (!entry.unlocked) return;
    let hov = false;
    entry.rect.on('pointerover', () => { hov = true; }).on('pointerout', () => { hov = false; });
    renderPose(entry.rect, () => (hov && motion() === 'full' ? { dy: -3 } : {}), 'leader-hover');
  });
  const ornament = scene.add.graphics().setDepth(5).setName('title-leader-tarot-ornament');
  const halo = scene.add.graphics().setDepth(99).setName('title-focus-halo');
  let gx = 0, gy = 0, gw = 0, gh = 0, seeded = false;

  const drawDiamond = (g: Phaser.GameObjects.Graphics, cx: number, cy: number, rx: number, ry: number, color: number, alpha: number) => {
    g.fillStyle(color, alpha).fillTriangle(cx, cy - ry, cx + rx, cy, cx, cy + ry).fillTriangle(cx, cy - ry, cx - rx, cy, cx, cy + ry);
  };
  const drawBrackets = (g: Phaser.GameObjects.Graphics, l: number, t: number, w: number, h: number, arm: number, color: number, alpha: number) => {
    const r = l + w, b = t + h;
    g.lineStyle(1.5, color, alpha);
    for (const [cx, cy, sx, sy] of [[l, t, 1, 1], [r, t, -1, 1], [l, b, 1, -1], [r, b, -1, -1]] as const) {
      g.lineBetween(cx, cy, cx + sx * arm, cy).lineBetween(cx, cy, cx, cy + sy * arm);
    }
  };

  eachFrame(scene, () => {
    const mode = motion();
    const now = wallNow();
    const showHome = !scene.setupOpen;
    const overlayOpen = Boolean(scene.settingsOverlay || scene.helpOverlay);
    homeUnderlay.clear().setVisible(true);
    homeTrim.clear().setVisible(showHome && !overlayOpen);
    const ly = scene.menuHasSavedRun ? 196 : 224;
    logoShadow?.setVisible(showHome && mode !== 'lean').setPosition(260, ly + 4);
    logoGlow?.setVisible(showHome && mode !== 'lean').setPosition(260, ly - 2)
      .setAlpha(mode === 'full' ? 0.19 + 0.05 * Math.sin(now * 0.0024) : 0.2);

    if (showHome) {
      const u = homeUnderlay, saved = scene.menuHasSavedRun, hasGrad = 'fillGradientStyle' in u;
      const grad = (x: number, y: number, w: number, h: number, top: number, bot: number, a: number) => {
        if (hasGrad) u.fillGradientStyle(top, top, bot, bot, a, a, 0, 0).fillRect(x, y, w, h);
      };
      const plaque = (x: number, y: number, w: number, h: number, r: number, fill: number, fa: number, bc: number, ba: number, bw = 1.4, sx = 5, sy = 7, sa = 0.5) => {
        u.fillStyle(0x02050c, sa).fillRoundedRect(x + sx, y + sy, w, h, r + 1)
          .fillStyle(fill, fa).fillRoundedRect(x, y, w, h, r)
          .lineStyle(bw, bc, ba).strokeRoundedRect(x, y, w, h, r);
      };
      grad(0, 0, 1280, 84, 0x030710, 0x030710, 0.56);
      u.fillStyle(0x07101c, 0.74).fillCircle(48, 38, 26).lineStyle(1, 0xc9b079, 0.48).strokeCircle(48, 38, 26);

      const px = 96, pw = 328, py = saved ? 298 : 374, ph = saved ? 398 : 252;
      plaque(px, py, pw, ph, 12, 0x060f1b, 0.78, 0xd8bc77, 0.72);
      grad(px + 2, py + 2, pw - 4, 88, 0x1b3248, 0x07101d, 0.42);
      if (saved) {
        u.fillStyle(0x142638, 0.56).fillRoundedRect(px + 8, py + 8, pw - 16, 94, 8)
          .fillStyle(0xd8bc77, 0.55).fillRect(px + 26, py + 104, pw - 52, 1.2);
      } else {
        const ey = 347;
        u.fillStyle(0x040914, 0.45).fillRoundedRect(138, ey - 8, 244, 16, 8)
          .lineStyle(1.2, 0xd8bc77, 0.68).lineBetween(148, ey, 238, ey).lineBetween(282, ey, 372, ey);
        [-30, -16, 16, 30].forEach((dx, i) => drawDiamond(u, 260 + dx, ey, 2.6, 2.6, [0xff9d4d, 0x7ab8d6, 0xd8e0ea, 0x8fd6a0][i], 0.85));
        drawDiamond(u, 260, ey, 5.5, 5.5, 0xffe1a3, 0.95);
      }
      u.lineStyle(1, 0x5c7e94, 0.28).strokeRoundedRect(px + 5, py + 5, pw - 10, ph - 10, 9);

      for (const tx of scene.menuExtraFocus.includes('opening') ? [1060, 860] : [1060]) {
        plaque(tx, 15, 192, 54, 8, 0x081422, 0.88, 0xc9b079, 0.68, 1.2, 3, 3, 0.46);
        grad(tx + 2, 17, 188, 24, 0x1d354b, 0x081422, 0.36);
      }

      const hasRecap = scene.menuExtraFocus.includes('recap');
      const dx = hasRecap ? 488 : 676, dw = 1252 - dx, dy = 590, dh = 108;
      plaque(dx, dy, dw, dh, 12, 0x060f1b, 0.82, 0xd8bc77, 0.7, 1.4, 4, 6);
      grad(dx + 2, dy + 2, dw - 4, 42, 0x1a3045, 0x060f1b, 0.36);
      u.fillStyle(0xffe1a3, 0.62).fillRect(dx + 24, dy + 1, dw - 48, 1.6);

      const cap = scene.children.getByName('title-daily-caption') as Phaser.GameObjects.Text | null;
      if (cap?.visible) {
        const cb = cap.getBounds();
        u.fillStyle(0x102334, 0.88).fillRoundedRect(cb.left - 10, cb.top - 1, cb.width + 20, cb.height + 2, 9)
          .lineStyle(1, 0xf2c97d, 0.52).strokeRoundedRect(cb.left - 10, cb.top - 1, cb.width + 20, cb.height + 2, 9);
      }

      for (const sx of hasRecap ? [682, 870, 1058] : [870, 1058]) {
        u.lineStyle(1, 0x527185, 0.42).lineBetween(sx, dy + 46, sx, dy + dh - 14);
        drawDiamond(u, sx, 660, 2.5, 2.5, 0xd8bc77, 0.65);
      }

      for (const child of scene.children.list) {
        const hit = child as Phaser.GameObjects.Rectangle;
        if (!hit.visible || !['title-run-action', 'title-utility-hit', 'title-engagement-hit'].includes(hit.name)) continue;
        if (hit.getData('controlKind') === 'primary' || hit.y < 80 || hit.fillAlpha > 0.2) continue;
        const inDock = hit.y > 630 && hit.x > 500;
        const bw = hit.width, bh = inDock ? 54 : hit.height, rad = inDock ? 8 : 6, bl = hit.x - bw / 2, bt = hit.y - bh / 2;
        u.fillStyle(inDock ? 0x0f2030 : 0x112334, inDock ? 0.82 : 0.9).fillRoundedRect(bl, bt, bw, bh, rad)
          .fillStyle(0xffffff, 0.06).fillRoundedRect(bl + 2, bt + 2, bw - 4, bh * 0.44, { tl: rad - 1, tr: rad - 1, bl: 0, br: 0 })
          .lineStyle(1, inDock ? 0x56778a : 0x6b8fa4, inDock ? 0.52 : 0.62).strokeRoundedRect(bl, bt, bw, bh, rad);
      }

      if (!overlayOpen) {
        drawBrackets(homeTrim, px + 4, py + 4, pw - 8, ph - 8, 12, 0xffe1a3, 0.82);
        drawDiamond(homeTrim, 260, py, 5, 5, 0xffe1a3, 0.92);
        drawBrackets(homeTrim, dx + 4, dy + 4, dw - 8, dh - 8, 10, 0xffe1a3, 0.72);
        if (mode === 'full') {
          // Periodic gold-leaf shimmer across the BIRD SQUAD display emblem and gentle canal puddle ripples
          const lSweep = (now % 6400) / 6400;
          if (lSweep < 0.28) {
            const lp = lSweep / 0.28, lx = 118 + lp * 284, la = Math.sin(Math.PI * lp) * 0.34;
            homeTrim.lineStyle(2.2, 0xfff3c4, la).lineBetween(lx - 18, ly + 48, lx + 22, ly - 44);
          }
          const rip = 0.5 + 0.5 * Math.sin(now * 0.0022);
          homeTrim.lineStyle(1, 0x7be4f5, 0.16 + 0.12 * rip).strokeEllipse(796, 514, 72 + rip * 14, 15 + rip * 2);
          homeTrim.lineStyle(1, 0x62d6ff, 0.14 + 0.1 * (1 - rip)).strokeEllipse(1042, 594, 56 + (1 - rip) * 12, 12);
        }
        const prim = scene.children.list.find(c => c.name === 'title-run-action' && c.getData('controlKind') === 'primary') as Phaser.GameObjects.Rectangle | undefined;
        if (prim?.visible) {
          const hot = Boolean(prim.getData('hovered') || prim.getData('focused'));
          const pl = prim.x - prim.width / 2, pt = prim.y - prim.height / 2, sp = hot ? 12 : 9, da = hot ? 0.95 : 0.72;
          homeTrim.lineStyle(1, 0x5c3e10, 0.42).strokeRoundedRect(pl + 4, pt + 4, prim.width - 8, prim.height - 8, 6);
          drawDiamond(homeTrim, pl - sp, prim.y, 4, 4, 0xffe1a3, da);
          drawDiamond(homeTrim, pl + prim.width + sp, prim.y, 4, 4, 0xffe1a3, da);
          const sweep = mode === 'full' ? (now % 4200) / 4200 : 1;
          if (sweep < 0.36) {
            const p = sweep / 0.36, sx = pl + 16 + p * (prim.width - 32);
            homeTrim.lineStyle(2, 0xfff8dc, Math.sin(Math.PI * p) * 0.75).lineBetween(Math.max(pl + 8, sx - 24), pt + 2, Math.min(pl + prim.width - 8, sx + 24), pt + 2);
          }
        }
      }
    }

    ornament.clear().setVisible(scene.setupOpen && !overlayOpen);
    if (scene.setupOpen && !overlayOpen) {
      // Frosted atelier outer frame keeping the living canal sunset visible around the border
      homeUnderlay.fillStyle(0x050d18, 0.64).fillRoundedRect(46, 92, 1188, 608, 14);
      if ('fillGradientStyle' in homeUnderlay) {
        homeUnderlay.fillGradientStyle(0x162c40, 0x162c40, 0x06101c, 0x06101c, 0.42, 0.42, 0, 0).fillRect(48, 94, 1184, 96);
      }
      ornament.lineStyle(1.4, 0xd8bc77, 0.56).strokeRoundedRect(46, 92, 1188, 608, 14);
      drawBrackets(ornament, 54, 100, 1172, 592, 16, 0xffe1a3, 0.76);
      drawDiamond(ornament, 640, 92, 5.5, 5.5, 0xffe1a3, 0.92);
      drawDiamond(ornament, 640, 149, 5, 5, 0xd8bc77, 0.85);
      drawDiamond(ornament, 640, 600, 5, 5, 0xd8bc77, 0.85);
      ornament.fillStyle(0xd8bc77, 0.78).fillRect(88, 434, 524, 2.5);
      ornament.lineStyle(1.3, 0xc9b079, 0.56).strokeRoundedRect(80, 432, 540, 128, 8);
      drawBrackets(ornament, 84, 436, 532, 120, 9, 0xd8bc77, 0.72);
      // Engraved Ascension compass arc & tier gems
      ornament.lineStyle(1.1, 0xd8bc77, 0.34).beginPath().arc(350, 514, 72, Math.PI * 1.15, Math.PI * 1.85, false).strokePath();
      for (let t = 0; t <= 5; t += 1) {
        const active = t <= scene.selectedDifficulty;
        drawDiamond(ornament, 350 + (t - 2.5) * 16, 499, active ? 4.6 : 3.2, active ? 4.6 : 3.2, active ? 0xffe29a : 0x5d7e92, active ? 0.95 : 0.38);
      }
      for (const [mx, rm, stops] of [[818, 'quick', 3], [1022, 'full', 4]] as const) {
        const sel = scene.selectedRunMode === rm, l = mx - 96;
        ornament.fillStyle(sel ? 0xffe29a : 0x6f90a3, sel ? 0.92 : 0.36).fillRect(l + 8, 450, 176, 2.5);
        ornament.lineStyle(sel ? 1.6 : 1.1, sel ? 0xffe29a : 0x6f90a3, sel ? 0.86 : 0.46).strokeRoundedRect(l, 448, 192, 104, 8);
        if (sel) drawBrackets(ornament, l + 4, 452, 184, 96, 8, 0xffe1a3, 0.86);
        const span = (stops - 1) * 14, sx = mx - span / 2;
        ornament.lineStyle(1, sel ? 0xffe29a : 0x6f90a3, sel ? 0.65 : 0.32).lineBetween(sx, 459, sx + span, 459);
        for (let s = 0; s < stops; s += 1) drawDiamond(ornament, sx + s * 14, 459, 2.8, 2.8, sel ? 0xffe29a : 0x89a9bc, sel ? 0.92 : 0.46);
      }
      for (const child of scene.children.list) {
        if (child.name !== 'title-run-action') continue;
        const hit = child as Phaser.GameObjects.Rectangle;
        if (!hit.visible || hit.getData('controlKind') === 'primary' || hit.fillAlpha > 0.2) continue;
        const bl = hit.x - hit.width / 2, bt = hit.y - hit.height / 2;
        homeUnderlay.fillStyle(0x112334, 0.92).fillRoundedRect(bl, bt, hit.width, hit.height, 6)
          .fillStyle(0xffffff, 0.06).fillRoundedRect(bl + 2, bt + 2, hit.width - 4, hit.height * 0.44, { tl: 5, tr: 5, bl: 0, br: 0 });
        ornament.lineStyle(1.2, 0x6b8fa4, 0.68).strokeRoundedRect(bl, bt, hit.width, hit.height, 6);
      }
      scene.leaderPanels.forEach((p, idx) => {
        if (!p.rect.visible) return;
        const c = LEADER_RAILS[idx] ?? 0xf2c97d, sel = p.id === scene.selectedLeaderId;
        const l = p.rect.x - p.rect.width / 2, t = p.rect.y - p.rect.height / 2, w = p.rect.width, h = p.rect.height;
        // Arched tarot portrait niche & suit halo behind the Leader portrait
        const archX = p.rect.x - 72, archY = 272;
        homeUnderlay.fillStyle(c, p.unlocked ? (sel ? 0.18 : 0.1) : 0.04).fillCircle(archX, archY, 32);
        ornament.lineStyle(1.1, c, p.unlocked ? (sel ? 0.72 : 0.42) : 0.18)
          .beginPath().arc(archX, archY - 8, 28, Math.PI, 0, false).strokePath();
        ornament.lineStyle(1, c, p.unlocked ? 0.28 : 0.14).lineBetween(p.rect.x - 36, t + 38, p.rect.x - 36, t + h - 10);
        if (!p.unlocked) {
          const lx = p.rect.x + w / 2 - 14, ly0 = t + 14;
          ornament.lineStyle(1.3, 0x8ea4b4, 0.55).strokeRoundedRect(lx - 4.5, ly0 - 1, 9, 7, 1.5)
            .beginPath().arc(lx, ly0 - 1, 3, Math.PI, 0, false).strokePath();
        }
        ornament.fillStyle(c, p.unlocked ? (sel ? 0.95 : 0.58) : 0.22).fillRect(l + 8, t + 2, w - 16, 2.8);
        ornament.lineStyle(sel ? 1.8 : 1, sel ? 0xffe29a : c, sel ? 0.92 : p.unlocked ? 0.38 : 0.18).strokeRoundedRect(l + 1, t + 1, w - 2, h - 2, 7);
        drawDiamond(ornament, p.rect.x, t + 3.4, sel ? 4.2 : 3, sel ? 4.2 : 3, sel ? 0xffe29a : c, p.unlocked ? 0.9 : 0.3);
        if (sel) drawBrackets(ornament, l + 4, t + 4, w - 8, h - 8, 9, 0xffe1a3, 0.92);
      });
    }
    const ring = scene.menuFocusRing;
    halo.clear();
    if (!ring?.active || !ring.visible || mode === 'lean') { seeded = false; return; }
    if (!seeded || mode !== 'full') { gx = ring.x; gy = ring.y; gw = ring.width; gh = ring.height; seeded = true; }
    else { gx += (ring.x - gx) * 0.34; gy += (ring.y - gy) * 0.34; gw += (ring.width - gw) * 0.34; gh += (ring.height - gh) * 0.34; }
    const l = gx - gw / 2 - 3, t = gy - gh / 2 - 3, r = gx + gw / 2 + 3, b = gy + gh / 2 + 3, k = 10;
    halo.lineStyle(2, 0xffe1a3, 0.85);
    for (const [x, y, sx, sy] of [[l, t, 1, 1], [r, t, -1, 1], [l, b, 1, -1], [r, b, -1, -1]]) {
      halo.lineBetween(x, y, x + sx * k, y).lineBetween(x, y, x, y + sy * k);
    }
  });
}
