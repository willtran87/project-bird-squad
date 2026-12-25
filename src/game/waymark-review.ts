import { setTextureFilter } from './texture-filter';
import Phaser from 'phaser';
import { addRouteWaymarkScrollRailFrame, addUiIconImage, controlBindingLabel, playUiSound } from './shared/runtime-bridge';
import { decisionButton, decisionExcerpt, decisionText } from './decision-surface';
import { bindChoiceHint } from './choice-input-hints';
import { itemKeywordSections } from './keyword-definitions';
import { UI_DISPLAY_FONT } from './ui-tokens';
import type { BattleWaymarkSceneHost, WaymarkSceneHost } from './shared/scene-hosts';

export interface SceneWaymarkReviewEntry {
  id: string; name: string; meta: string; trigger: string; description: string;
  effects: string[]; tags: string[]; accent: number; artKey?: string;
  flavorText: string; glyph: string; tileMeta: string; summary: string;
  family?: string; rarity?: string; source?: string; grammar?: string[];
}
export interface SceneWaymarkReviewView {
  selected: SceneWaymarkReviewEntry; pinned?: SceneWaymarkReviewEntry; onPin: () => void;
}
export interface SceneWaymarkDrawerView extends Omit<SceneWaymarkReviewView, 'selected'> {
  entries: SceneWaymarkReviewEntry[]; selected?: SceneWaymarkReviewEntry; scrollRow: number;
  onClose: () => void; onSelect: (id: string) => void; onScroll: (rows: number) => void;
}

type Reading = { page: number; total: number; headings: string[]; bodies: string[] };
const positions = new WeakMap<Phaser.Scene, { key: string; page: number }>();
const blocked = (s: WaymarkSceneHost) => !s.waymarkDrawerOpen || !!(s.pauseOverlayOpen || s.settingsOverlayOpen);
const readerPanel = (s: WaymarkSceneHost) => (s.root ?? s.children).getByName('route-waymark-review-panel');
const text = (s: Phaser.Scene, x: number, y: number, v: string, w: number, sz = 18, c = '#dce8f2') => decisionText(s, x, y, v, w, sz, c);
const box = (s: Phaser.Scene, x: number, y: number, w: number, h: number, c: number, a = 1) => s.add.rectangle(x, y, w, h, c, a);

function art(scene: Phaser.Scene, entry: SceneWaymarkReviewEntry, x: number, y: number, size: number) {
  scene.events.emit('waymark-curio', entry.accent, x, y, size);
  if (entry.artKey && scene.textures.exists(entry.artKey)) {
    setTextureFilter(scene.textures.get(entry.artKey), Phaser.Textures.FilterMode.LINEAR);
    scene.add.image(x, y, entry.artKey).setDisplaySize(size, size).setName('route-waymark-review-art');
  } else text(scene, x, y, entry.glyph, size, 22, '#ffe1a3').setOrigin(0.5);
}

export function changeWaymarkPage(scene: WaymarkSceneHost, delta: number) {
  if (!blocked(scene)) readerPanel(scene)?.getData('turnRulesPage')?.(delta);
}

export function handleWaymarkWheel(scene: WaymarkSceneHost, p: Phaser.Input.Pointer, delta: number) {
  const w = document.documentElement.dataset.layout === 'compact';
  if (!(readerPanel(scene) as Phaser.GameObjects.Rectangle | null)?.getBounds().contains(w ? p.worldX : p.x, w ? p.worldY : p.y)) return false;
  changeWaymarkPage(scene, delta > 0 ? 1 : -1);
  return true;
}

export function renderSceneWaymarkReview(scene: WaymarkSceneHost, view: SceneWaymarkReviewView) {
  const comparing = Boolean(view.pinned && view.pinned.id !== view.selected.id);
  const entries = comparing ? [view.pinned!, view.selected] : [view.selected];
  const panel = box(scene, 640, 511, 1008, 256, 0x07101b, 0.98)
    .setRounded(10).setStrokeStyle(1.3, 0xc9a6ff, 0.52).setName('route-waymark-review-panel');
  if (comparing) box(scene, 636, 488, 1, 184, 0xc9a6ff, 0.34).setName('route-waymark-compare-divider');
  const key = entries.map(e => e.id).join('|');
  let pos = positions.get(scene);
  if (!pos || pos.key !== key) positions.set(scene, pos = { key, page: 0 });
  const bodies: Phaser.GameObjects.Text[] = [], headings: Phaser.GameObjects.Text[] = [];
  const entrySections = entries.map(e => [
    { title: 'EFFECT ORDER', text: e.effects.map((ef, i) => `${i + 1}. ${ef}`).join('\n') || 'No additional effects.' },
    { title: 'TRIGGER', text: e.trigger },
    { title: 'DESCRIPTION', text: e.description },
    { title: 'DETAILS', text: `${e.name}\n${e.meta}\n${e.tags.join(' / ') || 'General'}` },
    { title: 'FLAVOR', text: e.flavorText },
    ...itemKeywordSections([{ title: 'EFFECT', text: e.description }, { title: 'RULES', text: e.summary }]),
  ]);
  const names = [...new Set(entrySections.flatMap(s => s.map(x => x.title)))];
  const cols = entries.map((e, idx) => {
    const left = comparing ? 156 + idx * 490 : 268, w = comparing ? 444 : 844, nx = comparing ? left + 62 : left;
    art(scene, e, comparing ? left + 25 : 198, comparing ? 419 : 510, comparing ? 50 : 100);
    decisionExcerpt(text(scene, nx, comparing ? 414 : 402, e.name, comparing ? w - 62 : w, comparing ? 20 : 24, '#ffe1a3').setFontStyle('bold'), 30);
    if (comparing) text(scene, nx, 391, idx ? 'SELECTED' : 'PINNED', w - 62, 16, idx ? '#8df4ff' : '#ffc9f5');
    headings.push(text(scene, left, 449, '', w, 16, '#abc4d4'));
    const body = text(scene, left, 477, '', w, comparing ? 18 : 22).setName('route-waymark-reader-body');
    bodies.push(body);
    const map = new Map(entrySections[idx].map(s => [s.title, s.text]));
    return names.map(h => {
      const val = map.get(h) ?? 'Not used by this Waymark.', p: string[] = [];
      let lines: string[] = [];
      for (const l of body.getWrappedText(val)) {
        body.setText([...lines, l].join('\n'));
        if (body.getBounds().bottom > 566 && lines.length) { p.push(lines.join('\n')); lines = []; }
        lines.push(l);
      }
      if (lines.join('').length) p.push(lines.join('\n'));
      return p;
    });
  });
  const pages: Array<{ heading: string; bodies: string[] }> = [];
  names.forEach((heading, s) => {
    const n = Math.max(...cols.map(c => c[s].length));
    for (let p = 0; p < n; p++) pages.push({ heading, bodies: cols.map(c => c[s][p] ?? 'Section complete.') });
  });
  const label = text(scene, 640, 601, '', 190, 18, '#abc4d4').setOrigin(0.5);
  const show = (d: number) => {
    if (d && (blocked(scene) || !panel.active)) return;
    pos!.page = (pos!.page + d + pages.length) % pages.length;
    const p = pages[pos!.page];
    headings.forEach(h => h.setText(p.heading)); bodies.forEach((b, i) => b.setText(p.bodies[i]));
    label.setText(`${pos!.page + 1} / ${pages.length}`);
    panel.setData('reading', { page: pos!.page + 1, total: pages.length, headings: entries.map(e => `${e.name} · ${p.heading}`), bodies: p.bodies } satisfies Reading);
    if (d) scene.updateTextState?.();
  };
  for (const [x, d, lbl, slug] of [[392, -1, '← Previous', 'previous'], [880, 1, 'Next →', 'next']] as const) {
    decisionButton(scene, x, 601, 230, lbl, `route-waymark-reader-${slug}`, () => show(d));
  }
  panel.setData('turnRulesPage', show); show(0);
}

export function renderSceneWaymarkDrawer(scene: WaymarkSceneHost, view: SceneWaymarkDrawerView, target?: Phaser.GameObjects.Container) {
  const previous = target ? new Set(scene.children.list) : undefined;
  renderDrawer(scene, view);
  // Combat owns all drawer objects through its root; route owns its display list.
  if (target) target.add(scene.children.list.filter(object => !previous!.has(object)));
}

function renderDrawer(scene: WaymarkSceneHost, view: SceneWaymarkDrawerView) {
  const empty = !view.entries.length, cy = empty ? 344 : 380, h = empty ? 328 : 622, top = cy - h / 2;
  box(scene, 640, 360, 1280, 720, 0x020409, 0.93).setInteractive();
  box(scene, 640, cy, 1060, h, 0x09121d).setRounded(12).setStrokeStyle(1.5, 0xc9b079, 0.76).setName('route-waymark-drawer-panel');
  box(scene, 640, cy, 1044, h - 16, 0, 0).setRounded(9).setStrokeStyle(1, 0xdcc084, 0.24);
  text(scene, 148, top + 26, 'Found Waymarks', 650, 32, '#ffe1a3').setFontFamily(UI_DISPLAY_FONT);
  text(scene, 148, top + 72, `${view.entries.length} Waymark${view.entries.length === 1 ? '' : 's'} carried this run`, 650, 18, '#abc4d4');
  const [, back] = decisionButton(scene, 1068, top + 58, 152, 'Back', 'route-waymark-close-hit',
    () => { if (!blocked(scene)) view.onClose(); });
  bindChoiceHint(scene, back, m => m === 'pointer' ? 'Back' : `Back · ${m === 'controller' ? 'B' : controlBindingLabel('back')}`);
  if (empty) {
    addUiIconImage(scene, 'waymark-compass', 640, 324, 38)?.setAlpha(0.72);
    text(scene, 640, 376, 'No Waymarks found yet. Discover them along your route.', 820, 22).setOrigin(0.5, 0).setAlign('center');
    return;
  }
  const cols = 3, vis = 2, tileW = 252, startX = 174, startY = 203;
  const rows = Math.ceil(view.entries.length / cols), maxRow = Math.max(0, rows - vis);
  const row = Phaser.Math.Clamp(Math.round(view.scrollRow), 0, maxRow);
  view.entries.slice(row * cols, (row + vis) * cols).forEach((entry, i) => {
    const x = startX + i % cols * 272, y = startY + Math.floor(i / cols) * 88, sel = view.selected?.id === entry.id;
    scene.add.rectangle(x + tileW / 2, y + 40, tileW, 80, sel ? 0x18303b : 0x0c1723, 1)
      .setRounded(8).setStrokeStyle(sel ? 2.5 : 1.2, sel ? entry.accent : 0x3b5362, 1)
      .setName(`route-waymark-tile-${entry.id}`).setInteractive({ useHandCursor: true })
      .on('pointerdown', () => { if (!blocked(scene)) view.onSelect(entry.id); });
    art(scene, entry, x + 36, y + 40, 54);
    const nm = decisionExcerpt(text(scene, x + 74, y + 8, entry.name, 166, 18, '#ffe1a3').setFontStyle('bold').setName('route-waymark-tile-name'), 22);
    if (entry.tileMeta && nm.getBounds().bottom <= y + 40) decisionExcerpt(text(scene, x + 74, y + 44, entry.tileMeta, 166, 18, '#9cb6c6'), 20);
    if (view.pinned?.id === entry.id) scene.add.circle(x + 14, y + 14, 5, 0xffc9f5, 0.96).setStrokeStyle(1.5, 0x0c1723, 1);
  });
  if (maxRow > 0) {
    for (const [d, y, lbl, slug] of [[-1, 232, '↑ Earlier', 'previous'], [1, 342, 'Later ↓', 'next']] as const) {
      const on = d < 0 ? row > 0 : row < maxRow;
      decisionButton(scene, 1052, y, 128, lbl, `route-waymark-shelf-${slug}`, () => { if (on && !blocked(scene)) view.onScroll(d); })[0].setData('enabled', on);
    }
    text(scene, 1052, 287, `${row * cols + 1}–${Math.min(view.entries.length, (row + vis) * cols)} / ${view.entries.length}`,
      144, 18, '#abc4d4').setOrigin(0.5).setName('route-waymark-shelf-position');
    const shelfH = 168, trackH = 110, trackY = startY + shelfH / 2, thumbH = Math.max(34, trackH * (vis / rows));
    addRouteWaymarkScrollRailFrame(scene, () => {}, 1132, trackY, trackH, trackY - trackH / 2 + thumbH / 2 + row / maxRow * (trackH - thumbH), thumbH);
  }
  const pin = view.pinned?.id === view.selected?.id;
  decisionButton(scene, 926, top + 58, 112, pin ? 'Unpin' : 'Pin', 'route-waymark-pin-hit', () => { if (!blocked(scene)) view.onPin(); });
  if (view.selected) renderSceneWaymarkReview(scene, { selected: view.selected, pinned: view.pinned, onPin: view.onPin });
  bindChoiceHint(scene, text(scene, 148, 650, '', 1020, 18, '#abc4d4').setName('route-waymark-reader-hints'),
    m => m === 'pointer' ? 'Choose a Waymark to read · Pin one to compare'
      : m === 'controller' ? 'D-pad: choose · X: pin · LB / RB: rules · B: back'
        : `${controlBindingLabel('previous')} / ${controlBindingLabel('next')}: choose · ${controlBindingLabel('roost')}: pin · PgUp / PgDn: rules · ${controlBindingLabel('back')}: back`);
}

type BattleReading = { entries: SceneWaymarkReviewEntry[]; selected?: string; pinned?: string };
const battles = new WeakMap<Phaser.Scene, BattleReading>();

export function resetBattleWaymarks(scene: Phaser.Scene) { battles.delete(scene); positions.delete(scene); }

export function battleWaymarkAction(scene: BattleWaymarkSceneHost, action: 'choose' | 'pin' | 'page', delta = 1) {
  if (blocked(scene)) return;
  if (action === 'page') return changeWaymarkPage(scene, delta);
  const st = battles.get(scene), n = st?.entries.length ?? 0;
  if (!st || !n) return;
  if (action === 'pin') st.pinned = st.pinned === st.selected ? undefined : st.selected;
  else {
    const next = (Math.max(0, st.entries.findIndex(e => e.id === st.selected)) + delta % n + n) % n;
    st.selected = st.entries[next].id;
    const r = Math.floor(next / 3);
    scene.waymarkDrawerScroll = Phaser.Math.Clamp(scene.waymarkDrawerScroll, Math.max(0, r - 1), r);
  }
  playUiSound('confirm'); scene.requestBattleRender();
}

export function battleWaymarkReading(scene: WaymarkSceneHost & { waymarkDrawerScroll: number }) {
  const st = battles.get(scene);
  if (!scene.waymarkDrawerOpen || !st) return undefined;
  const entry = (id?: string) => {
    const it = st.entries.find(e => e.id === id);
    return it && { id: it.id, name: it.name, trigger: it.trigger, family: it.family ?? '', rarity: it.rarity ?? '',
      source: it.source ?? '', description: it.description, tags: it.tags,
      effects: it.effects.map((t, i) => ({ order: i + 1, text: t, grammar: it.grammar?.[i] ?? '' })) };
  };
  return { open: true, count: st.entries.length, scrollRow: scene.waymarkDrawerScroll,
    selectedIndex: Math.max(0, st.entries.findIndex(e => e.id === st.selected)),
    selected: entry(st.selected), pinned: entry(st.pinned), comparing: Boolean(st.pinned && st.pinned !== st.selected),
    reading: readerPanel(scene)?.getData('reading'), renderer: { requested: true, loaded: true, failed: false },
    controls: { select: 'Arrow keys / Tab / pointer', pin: controlBindingLabel('roost'), pinController: 'X', close: controlBindingLabel('back') } };
}

export function renderBattleWaymarks(scene: BattleWaymarkSceneHost, entries: SceneWaymarkReviewEntry[], onClose: () => void) {
  let st = battles.get(scene);
  if (!st) battles.set(scene, st = { entries });
  st.entries = entries;
  if (!entries.some(e => e.id === st!.selected)) st.selected = entries[0]?.id;
  if (!entries.some(e => e.id === st!.pinned)) st.pinned = undefined;
  renderSceneWaymarkDrawer(scene, { entries, selected: entries.find(e => e.id === st!.selected),
    pinned: entries.find(e => e.id === st!.pinned), scrollRow: scene.waymarkDrawerScroll,
    onClose, onPin: () => battleWaymarkAction(scene, 'pin'), onScroll: r => scene.scrollWaymarkDrawer(r),
    onSelect: id => { if (!blocked(scene) && st!.selected !== id) { st!.selected = id; playUiSound('confirm'); scene.requestBattleRender(); } },
  }, scene.root);
}
