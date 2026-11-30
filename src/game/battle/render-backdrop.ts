import Phaser from 'phaser';

export type BattleBackdropMood = 'street' | 'rival' | 'boss';

export interface BattleBackdropRenderContext {
  scene: Phaser.Scene;
  target: Phaser.GameObjects.Container;
  width: number;
  height: number;
  battlefieldTextureKey: string;
  atmosphereTextureKey: string;
  mapIndex: number;
  mood: BattleBackdropMood;
  leanEffects: boolean;
  reducedMotion: boolean;
}

function renderFallbackBackdrop(context: BattleBackdropRenderContext) {
  const { scene, target, width, height } = context;
  const background = scene.add.graphics();
  background.fillStyle(0x0f1b2a, 1);
  background.fillRect(0, 0, width, height);
  background.fillStyle(0x15263a, 0.75);
  for (let index = 0; index < 14; index += 1) {
    const x = index * 96;
    const buildingHeight = 80 + ((index * 47) % 130);
    background.fillRect(x, 64 + (index % 3) * 20, 62, buildingHeight);
  }
  target.add(background);
}

function renderEncounterTreatment(context: BattleBackdropRenderContext) {
  const { scene, target, width, height, mood, mapIndex } = context;
  const treatment = scene.add.graphics();
  const webgl = scene.game.renderer.type === Phaser.WEBGL;

  if (mood === 'boss') {
    treatment.fillStyle(0x2a0808, 0.11);
    treatment.fillRect(0, 0, width, height);
    if (webgl) {
      treatment.fillGradientStyle(0x5c1118, 0x5c1118, 0x160408, 0x160408, 0, 0, 0.22, 0.22);
      treatment.fillRect(0, height * 0.34, width, height * 0.66);
      treatment.fillGradientStyle(0xffcf7d, 0xffcf7d, 0xffcf7d, 0xffcf7d, 0.08, 0.08, 0, 0);
      treatment.fillRect(0, 0, width, height * 0.22);
    }
  } else if (mood === 'rival') {
    treatment.fillStyle(0x241508, 0.08);
    treatment.fillRect(0, 0, width, height);
    if (webgl) {
      treatment.fillGradientStyle(0x523012, 0x523012, 0x120904, 0x120904, 0, 0, 0.18, 0.18);
      treatment.fillRect(0, height * 0.38, width, height * 0.62);
    }
  } else if (webgl) {
    const rim = [0x6ec7e8, 0xf2b968, 0x7ef0ff, 0xffe09a][mapIndex] ?? 0x6ec7e8;
    treatment.fillGradientStyle(rim, rim, rim, rim, 0.065, 0.065, 0, 0);
    treatment.fillRect(0, 0, width, height * 0.28);
  }

  target.add(treatment);
}

function drawWeatherMotes(g: Phaser.GameObjects.Graphics, width: number, height: number, mapIndex: number, ms: number) {
  g.clear();
  const t = ms * 0.001;
  if (mapIndex === 0) {
    // Rooftop Blocks: fine angled night-rain streaks across the slate skyline.
    g.lineStyle(1.15, 0xaad8f0, 0.2);
    for (let i = 0; i < 26; i += 1) {
      const seed = (i * 97) % 100;
      const x = ((seed * 13.7 + t * (150 + (i % 5) * 26)) % (width + 120)) - 60;
      const y = ((seed * 7.3 + t * (410 + (i % 4) * 55)) % (height * 0.76)) + 36;
      const len = 14 + (i % 4) * 5;
      g.lineBetween(x, y, x + len * 0.34, y + len);
    }
  } else if (mapIndex === 1) {
    // Canal Markets: warm rising lantern embers and soft canal-mist motes.
    for (let i = 0; i < 20; i += 1) {
      const warm = i % 3 !== 0;
      const x = ((i * 71.3 - t * (16 + (i % 4) * 5) + Math.sin(t * 1.4 + i) * 14) % width + width) % width;
      const life = ((i * 0.19 + t * (0.08 + (i % 3) * 0.025)) % 1);
      const y = height * 0.78 - life * height * 0.64;
      g.fillStyle(warm ? 0xffcb7d : 0x90e2e8, Math.sin(Math.PI * life) * (warm ? 0.34 : 0.2));
      g.fillCircle(x, y, warm ? 1.8 + (i % 2) * 0.8 : 2.6);
    }
  } else if (mapIndex === 2) {
    // Signal Spires: fast high-altitude cyan wind-shears and static sparks.
    for (let i = 0; i < 22; i += 1) {
      const x = ((i * 83 + t * (260 + (i % 5) * 48)) % (width + 140)) - 70;
      const y = 78 + ((i * 53) % 340) + Math.sin(t * 2.2 + i) * 6;
      const len = 18 + (i % 5) * 9;
      g.lineStyle(1.2, i % 4 === 0 ? 0xe4fcff : 0x7ceeff, 0.22 + (i % 3) * 0.06);
      g.lineBetween(x, y, x + len, y - 2);
    }
  } else {
    // High Roost: golden thermal dust motes and sunlit feather glints.
    for (let i = 0; i < 20; i += 1) {
      const life = (i * 0.17 + t * (0.065 + (i % 4) * 0.018)) % 1;
      const x = ((i * 67 + t * (34 + (i % 3) * 12)) % width);
      const y = height * 0.72 - life * height * 0.56 + Math.cos(t * 1.3 + i) * 9;
      g.fillStyle(i % 3 === 0 ? 0xfff6dc : 0xffdf8e, Math.sin(Math.PI * life) * 0.32);
      g.fillCircle(x, y, 1.7 + (i % 3) * 0.65);
    }
  }
}

function renderAtmosphere(context: BattleBackdropRenderContext) {
  const {
    scene,
    target,
    width,
    height,
    atmosphereTextureKey,
    mapIndex,
    leanEffects,
    reducedMotion
  } = context;
  if (!scene.textures.exists(atmosphereTextureKey)) return;

  // The canonical 768x96 strip has three 256x96 frames. High Roost shares
  // the signal-wind frame; requesting frame 3 falls back to the wrong tile.
  const frame = Math.max(0, Math.min(2, mapIndex));
  const rows = mapIndex === 1
    ? [160, 252, 344, 414]
    : mapIndex === 3
      ? [138, 224, 314]
      : [134, 226, 318];
  const atmosphere = scene.add.container(0, 0);
  const rowContainers: Array<{ node: Phaser.GameObjects.Container; speed: number; baseAlpha: number }> = [];
  const visibleRows = leanEffects ? rows.slice(0, 2) : rows;
  const dir = mapIndex === 1 ? -1 : 1;
  visibleRows.forEach((y, row) => {
    const rowGroup = scene.add.container(0, 0);
    const baseAlpha = mapIndex === 2 ? 0.3 : 0.24;
    const firstColumn = leanEffects ? 0 : -1;
    const lastColumn = leanEffects ? 4 : 5;
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      const tile = scene.add.image(
        column * 256 + 128 + row * 37,
        y,
        atmosphereTextureKey,
        frame
      )
        .setAlpha(baseAlpha)
        .setScale(1)
        .setName('combat-atmosphere-strip');
      rowGroup.add(tile);
    }
    atmosphere.add(rowGroup);
    rowContainers.push({ node: rowGroup, speed: dir * (11 + row * 5.5), baseAlpha });
  });
  const motes = !reducedMotion && !leanEffects ? scene.add.graphics().setName('combat-weather-motes') : undefined;
  // Separate the ambient movement owner from action-priority opacity.
  const priority = scene.add.container(0, 0, motes ? [atmosphere, motes] : [atmosphere]).setName('combat-weather-priority');
  target.add(priority);

  if (reducedMotion || leanEffects) return;
  let elapsed = 0;
  let last = scene.time.now;
  const step = () => {
    if (!priority.active) return;
    const now = scene.time.now;
    const dt = scene.time.paused ? 0 : Math.max(0, Math.min(80, now - last));
    last = now;
    elapsed += dt;
    const sec = elapsed * 0.001;
    rowContainers.forEach(({ node, speed }, idx) => {
      const shift = (sec * speed) % 256;
      node.x = shift;
      node.alpha = 0.86 + 0.28 * Math.sin(sec * (0.55 + idx * 0.17) + idx);
    });
    if (motes) drawWeatherMotes(motes, width, height, mapIndex, elapsed);
  };
  step();
  scene.events.on('postupdate', step);
  scene.events.on('clock-advanced', step);
  const cleanup = () => {
    scene.events.off('postupdate', step);
    scene.events.off('clock-advanced', step);
  };
  priority.once(Phaser.GameObjects.Events.DESTROY, cleanup);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
}

/** Render the battle-only district art, mood treatment, and atmosphere layer. */
export function renderBattleBackdrop(context: BattleBackdropRenderContext) {
  const { scene, target, width, height, battlefieldTextureKey } = context;
  if (scene.textures.exists(battlefieldTextureKey)) {
    const background = scene.add.image(width / 2, height / 2, battlefieldTextureKey)
      .setDisplaySize(width, height)
      .setAlpha(1);
    target.add(background);
  } else {
    renderFallbackBackdrop(context);
  }

  const shade = scene.add.graphics().setName('combat-stage-vignette');
  shade.fillStyle(0x06101d, 0.06);
  shade.fillRect(0, 0, width, height);
  // Soft stage-relative edges separate the controls without cutting rectangular
  // bands through the district artwork. Four static quads; no new animation.
  const ink = 0x02060c;
  if (scene.game.renderer.type === Phaser.WEBGL) {
    shade.fillGradientStyle(ink, ink, ink, ink, 0.44, 0.44, 0, 0);
    shade.fillRect(0, 0, width, height * 0.26);
    shade.fillGradientStyle(ink, ink, ink, ink, 0, 0, 0.64, 0.64);
    shade.fillRect(0, height * 0.55, width, height * 0.45);
    shade.fillGradientStyle(ink, ink, ink, ink, 0.3, 0, 0.3, 0);
    shade.fillRect(0, 0, width * 0.2, height);
    shade.fillGradientStyle(ink, ink, ink, ink, 0, 0.3, 0, 0.3);
    shade.fillRect(width * 0.8, 0, width * 0.2, height);
  }
  target.add(shade);

  renderEncounterTreatment(context);
  renderAtmosphere(context);
}
