import type Phaser from 'phaser';
import { supplyCompactArtAssets, UI_FIELD } from './shared/runtime-bridge';
import { bindChoiceHint } from './choice-input-hints';
import { controlBindingLabel } from './input-bindings';
import { decisionExcerpt, decisionText, measuredReadingPages } from './decision-surface';
import { quietButton } from './quiet-ui';
import { UI_DISPLAY_FONT } from './ui-tokens';
import { cardKeywordSections } from './keyword-definitions';

type Reading = { page: number; total: number; title: string; text: string };
const readings = new WeakMap<Phaser.Scene, { key: string; page: number; reading?: Reading; turn?: (delta: number) => void }>();
export function supplyDrawerReading(scene: Phaser.Scene) { return readings.get(scene)?.reading; }
export function turnSupplyDrawerPage(scene: Phaser.Scene, delta = 1) { readings.get(scene)?.turn?.(delta); }

export interface RouteSupplyDrawerEntry {
  id?: string;
  glyph?: string;
  accent?: number;
  name?: string;
  summary?: string;
  timing?: 'route' | 'combat' | 'either';
  usable?: boolean;
}

export interface RouteSupplyDrawerView {
  entries: RouteSupplyDrawerEntry[];
  recent?: Array<{ name: string; summary: string }>;
  filled: number;
  capacity: number;
  focusIndex: number;
  inputActive: boolean;
  armedIndex?: number;
  confirmLabel: string;
  backLabel: string;
  addTo?: (object: Phaser.GameObjects.GameObject) => void;
  onClose: () => void;
  onActivate: (index: number) => void;
  onBrowse: (direction: -1 | 1) => void;
}

export function renderRouteSupplyDrawer(scene: Phaser.Scene, view: RouteSupplyDrawerView) {
  const add = <T extends Phaser.GameObjects.GameObject>(object: T): T => { view.addTo?.(object); return object; };
  const text = (x: number, y: number, value: string, width: number, size = 21, color = '#dbe8f2') =>
    add(decisionText(scene, x, y, value, width, Math.max(19, size), color));
  const button = (x: number, width: number, label: string, name: string, action: () => void, y = 608) => {
    const hit = quietButton(scene, { x, y, width, label, name: `supply-drawer-${name}`,
      kind: name === 'use' ? 'primary' : 'secondary', onActivate: action });
    if (name === 'use' && view.armedIndex !== undefined) hit.setData({ statusLabel: label, status: 'armed' });
    add(hit); add(hit.getData('labelObject'));
  };
  const rect = (x: number, y: number, w: number, h: number, c: number, a = 1) => add(scene.add.rectangle(x, y, w, h, c, a));
  const timing = (e: RouteSupplyDrawerEntry) => e.timing === 'either' ? 'Route or combat' : e.timing === 'route' ? 'Route only' : 'Combat only';
  rect(640, 360, 1280, 720, 0x020409, 0.88).setInteractive();
  const empty = !view.entries.some(e => e.id) && !view.recent?.length;
  rect(640, 360, empty ? 720 : 1060, empty ? 340 : 600, 0x070d15).setStrokeStyle(1, 0x536574, 0.8).setName('supply-drawer-frame');
  text(empty ? 312 : 142, empty ? 226 : 104, 'Packed Supplies', 656, 34, '#ffe1a3').setFontFamily(UI_DISPLAY_FONT);
  const none = (x: number, y: number, w: number) => {
    text(x, y, 'No Supplies packed', w, 22);
    text(x, y + 44, 'Find tools at Caches, Basins and Markets.', w, 21, '#abc4d4');
  };
  if (empty) {
    none(312, 310, 656);
    button(640, 300, 'Close', 'close', view.onClose, 474);
    return;
  }
  text(1138, 127, `${view.filled} / ${view.capacity} packed`, 250, 21, '#abc4d4').setOrigin(1, 0.5);
  rect(640, 168, 996, 1, 0x536574, 0.5);
  const items = view.entries.map((e, index) => ({ ...e, index })).filter(e => e.id);
  const focus = items.find(e => e.index === view.focusIndex) ?? items[0]
    ?? (view.recent?.length ? { index: -1, name: 'Recent Supply use' } as RouteSupplyDrawerEntry & {index:number} : undefined);
  scene.events.emit('supply-drawer', view.filled, view.capacity, focus?.timing, view.armedIndex !== undefined, add);
  const start = Math.floor(Math.max(0, items.findIndex(e => e.index === focus?.index)) / 4) * 4;
  items.slice(start, start + 4).forEach((entry, i) => {
    const y = 230 + i * 84, sel = focus?.index === entry.index, arm = view.armedIndex === entry.index;
    const row = rect(322, y, 360, 76, sel ? 0x14232e : 0x0b151f)
      .setStrokeStyle(sel ? 2 : 1, arm ? UI_FIELD.gold : sel ? UI_FIELD.cyan : 0x344653, sel ? 0.9 : 0.5)
      .setInteractive({ useHandCursor: true }).setName(`supply-drawer-item-${entry.index}`);
    row.on('pointerdown', () => view.onActivate(entry.index));
    row.setData({ selected: sel, armed: arm });
    decisionExcerpt(text(158, y - 25, entry.name ?? entry.id!, 328, 21, sel ? '#ffe1a3' : '#dbe8f2'), 28).setName('supply-drawer-item-name');
    text(158, y + 5, arm ? 'Selected · Confirm to use' : timing(entry), 328, 16, arm ? '#ffe1a3' : '#abc4d4');
  });
  if (items.length) {
    text(142, 542, items.length > 4 ? `${start + 1}–${Math.min(start + 4, items.length)} of ${items.length}` : `Open slots: ${Math.max(0, view.capacity - view.filled)}`, 360, 19, '#abc4d4');
    button(228, 172, '← Previous', 'previous', () => view.onBrowse(-1));
    button(416, 172, 'Next →', 'next', () => view.onBrowse(1));
  } else none(158, 224, 328);
  rect(526, 376, 1, 368, 0x536574, 0.35);
  if (focus) {
    const key = supplyCompactArtAssets[focus.id!]?.key;
    if (key && scene.textures.exists(key)) add(scene.add.image(594, 234, key).setDisplaySize(80, 80));
    else text(594, 234, focus.glyph ?? '◇', 80, 32, '#ffe1a3').setOrigin(0.5);
    const full = focus.name ?? focus.id!;
    const title = decisionExcerpt(text(654, 194, full, 484, 26, '#ffe1a3'), 70).setName('supply-drawer-title');
    text(654, 270, focus.id ? `${timing(focus)} · Single use` : 'Read-only record', 484, 18, '#abc4d4');
    const hdg = text(554, 306, '', 584, 16, '#abc4d4').setName('supply-drawer-heading');
    const body = text(554, 332, '', 584, 22).setName('supply-drawer-rules');
    const secs = [...(focus.id ? [{ heading: 'EFFECT', body: focus.summary || 'No additional rules.' }] : []),
      ...cardKeywordSections(focus.summary ?? ''),
      ...(view.recent ?? []).map(e => ({heading:'RECENT USE',body:`${e.name}\n${e.summary}`})),
      ...(title.text !== full ? [{ heading: 'FULL NAME', body: full }] : [])];
    const pages = measuredReadingPages(body, secs, 444);
    const rKey = JSON.stringify([focus.index, focus.id, secs]);
    const st = readings.get(scene)?.key === rKey ? readings.get(scene)! : { key: rKey, page: 0 };
    readings.set(scene, st);
    const pg = text(846, 480, '', 176, 16, '#abc4d4').setOrigin(0.5);
    const own = scene as Phaser.Scene & { pauseOverlayOpen?: boolean; settingsOverlayOpen?: boolean; updateTextState?: () => void };
    const turn = (d: number) => {
      if (d && (own.pauseOverlayOpen || own.settingsOverlayOpen)) return;
      st.page = (st.page + d + pages.length) % pages.length;
      st.reading = { ...pages[st.page], page: st.page + 1, total: pages.length };
      hdg.setText(st.reading.title); body.setText(st.reading.text);
      pg.setText(pages.length > 1 ? `${st.page + 1} / ${pages.length}` : '');
      if (d) own.updateTextState?.();
    };
    st.turn = turn;
    body.once('destroy', () => { if (st.turn === turn) { st.turn = undefined; st.reading = undefined; } });
    if (pages.length > 1) {
      button(644, 180, '← Read back', 'read-previous', () => turn(-1), 480);
      button(1048, 180, 'Read more →', 'read-next', () => turn(1), 480);
    }
    turn(0);
    const armed = view.armedIndex === focus.index;
    const hint = text(554, 526, '', 584, 18, armed ? '#ffe1a3' : '#abc4d4').setName('supply-drawer-command-copy');
    bindChoiceHint(scene, hint, mode => {
      const read = pages.length > 1 && mode !== 'pointer' ? `\n${mode === 'controller' ? 'Y' : controlBindingLabel('roost')}: read more` : '';
      if (!focus.id) return `Recent use · Read only.${read}`;
      if (!focus.usable) return `Keep packed · Use ${focus.timing === 'route' ? 'on the route' : 'in combat'}.${read}`;
      if (mode === 'pointer') return armed ? 'Confirm use, or cancel to keep it packed.' : 'Select an item, then confirm to use it.';
      const confirm = mode === 'controller' ? 'A' : view.confirmLabel;
      const back = mode === 'controller' ? 'B' : view.backLabel;
      const move = mode === 'controller' ? 'D-pad' : `${controlBindingLabel('previous')}/${controlBindingLabel('next')}`;
      return `${move}: browse · ${confirm}: ${armed ? 'use' : 'select'} · ${back}: ${armed ? 'cancel' : 'close'}${read}`;
    });
    if (focus.usable) button(705, 302, armed ? 'Confirm use' : 'Select Supply', 'use', () => view.onActivate(focus.index));
  }
  button(1007, 262, view.armedIndex === undefined ? 'Close' : 'Cancel selection', 'close', view.onClose);
}
