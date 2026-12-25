import { UI_DISPLAY_FONT as TOKEN_DISPLAY_FONT } from './ui-tokens';
import Phaser from 'phaser';
import { quietButton, quietText } from './quiet-ui';
import { DECISION_UI } from './theme';

type Tab = 'leaders' | 'achievements' | 'contracts' | 'showcase' | 'folios';
export interface ProfileDashboardView {
  tab: Tab; focus: string;
  stats: Array<{ label: string; value: string }>;
  progress: Array<{ label: string; value: number; total: number }>;
  leaders: Array<{ id: string; name: string; unlocked: boolean; status: string; detail: string }>;
  badges: Array<{ id: string; name: string; description: string; earned: boolean }>;
  counts: Record<Tab, number>; page: number; pageCount: number; historyCount: number;
  onTab: (tab: Tab) => void; onPage: (delta: -1 | 1) => void;
  onHistory: () => void; onBack: () => void; onSave: () => void;
}

const prevProfileTabX = new WeakMap<Phaser.Scene, number>();
const LEADER_ACCENTS: Record<string, number> = {
  fledgling: 0xf2c97d, spark_caller: 0xff9d4d, talon: 0xd8e0ea, tidewarden: 0x7ab8d6, roostkeeper: 0x8fd6a0,
};

/** One content view at a time. Small-screen readability is authored, not shrunk. */
export function renderProfileDashboard(scene: Phaser.Scene, view: ProfileDashboardView) {
  scene.add.rectangle(640, 360, 1160, 656, DECISION_UI.surface, 1)
    .setStrokeStyle(1.2, 0xc9b079, 0.52)
    .setName('profile-dashboard-surface');
  const trim = scene.add.graphics().setName('profile-dashboard-trim');
  if ('fillGradientStyle' in trim) {
    trim.fillGradientStyle(0x1f3648, 0x1f3648, DECISION_UI.surface, DECISION_UI.surface, 0.36, 0.36, 0, 0)
      .fillRect(61, 33, 1158, 128);
  }
  trim.fillStyle(0xd8bc77, 0.78).fillRect(92, 36, 1096, 2);
  trim.fillStyle(DECISION_UI.surface, 1).fillRect(626, 33, 28, 8);
  for (const [dx, r, col, a] of [[0, 6.5, 0xffe6a8, 0.94], [-14, 2.8, 0xd8bc77, 0.82], [14, 2.8, 0xd8bc77, 0.82]] as const) {
    const x = 640 + dx, y = 37;
    trim.fillStyle(col, a).fillTriangle(x, y - r, x + r, y, x, y + r).fillTriangle(x, y - r, x - r, y, x, y + r);
  }
  trim.lineStyle(1.4, 0xd8bc77, 0.68);
  for (const [bx, by, sx, sy] of [[70, 42, 1, 1], [1210, 42, -1, 1], [70, 678, 1, -1], [1210, 678, -1, -1]] as const) {
    trim.lineBetween(bx, by, bx + sx * 16, by).lineBetween(bx, by, bx, by + sy * 16);
  }
  quietText(scene, 92, 58, 'Flock Record', 700, 38, '#eee8d8').setFontFamily(TOKEN_DISPLAY_FONT);
  quietButton(scene, { x: 1104, y: 82, width: 168, label: 'Back to home', name: 'profile-return-hit',
    kind: 'secondary', focused: view.focus === 'return', onActivate: view.onBack });
  view.stats.forEach((stat, index) => {
    // Five tiles span the same 92–1188 measure as the title, the rule and Back.
    const x = 102 + index * 221.5;
    trim.fillStyle(0x102230, 0.72).fillRoundedRect(x - 10, 120, 210, 70, 6);
    trim.lineStyle(1, 0x3b5869, 0.55).strokeRoundedRect(x - 10, 120, 210, 70, 6);
    trim.fillStyle(0xd8bc77, 0.65).fillRect(x - 2, 121, 194, 1.8);
    quietText(scene, x, 128, stat.label, 194, 20, DECISION_UI.secondary).setName('profile-stat-label');
    quietText(scene, x, 154, stat.value, 194, 26, '#dfc18b').setName('profile-stat-value');
  });
  scene.add.rectangle(640, 201, 1096, 1, DECISION_UI.border, 0.6);
  quietText(scene, 92, 230, 'Your progress', 300, 24, '#dfc18b');
  view.progress.forEach((progress, index) => {
    const y = 286 + index * 87;
    quietText(scene, 92, y, progress.label, 260, 20, DECISION_UI.secondary);
    quietText(scene, 356, y, `${progress.value}/${progress.total}`, 104, 20)
      .setOrigin(1, 0).setName('profile-progress-value');
    scene.add.rectangle(224, y + 39, 264, 12, 0x07111a, 0.98)
      .setRounded(6).setStrokeStyle(1.2, 0x4b6878, 0.78);
    trim.fillStyle(0xd8bc77, 0.85)
      .fillCircle(92, y + 39, 2.5).fillCircle(356, y + 39, 2.5);
    const width = 256 * Phaser.Math.Clamp(progress.value / Math.max(1, progress.total), 0, 1);
    if (width > 0) {
      const fillCol = index === 1 ? 0xd8bc77 : index === 2 ? 0x8ad6e6 : 0x7bc2d4;
      const w = Math.max(8, width);
      scene.add.rectangle(96 + w / 2, y + 39, w, 8, fillCol, 0.96).setRounded(4);
      scene.add.rectangle(96 + w / 2, y + 36.8, Math.max(4, w - 4), 2, 0xffffff, 0.26);
    }
  });
  quietButton(scene, { x: 224, y: 578, width: 264, label: `Flight Log · ${view.historyCount}`,
    name: 'profile-flight-log-hit', enabled: view.historyCount > 0, focused: view.focus === 'flightLog', onActivate: view.onHistory });
  quietButton(scene, { x: 224, y: 644, width: 264, label: 'Manage save data', kind: 'secondary',
    name: 'profile-save-data-hit', focused: view.focus === 'saveData', onActivate: view.onSave });
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'leaders', label: 'Leaders' }, { id: 'achievements', label: 'Badges' },
    { id: 'contracts', label: 'Contracts' }, { id: 'showcase', label: 'Showcase' }, { id: 'folios', label: 'Folios' },
  ];
  tabs.forEach((tab, index) => {
    const x = 478.5 + index * 158.75;
    if (view.tab !== tab.id) trim.lineStyle(1, 0x3a5464, 0.46).strokeRoundedRect(x - 74, 211, 148, 48, 6);
    // y 235: leaves the Folios commands below the row 8 units clear.
    quietButton(scene, { x, y: 235, width: 149, label: tab.label, name: `profile-${tab.id}-tab-hit`,
      kind: 'utility', selected: view.tab === tab.id, focused: view.focus === tab.id,
      onActivate: () => view.onTab(tab.id) });
    if (view.tab === tab.id) {
      const bar = scene.add.rectangle(x, 259, 124, 3, 0xd8bc77, 0.95);
      const prev = prevProfileTabX.get(scene);
      prevProfileTabX.set(scene, x);
      if (prev !== undefined && prev !== x) {
        bar.setX(prev);
        scene.tweens.add({ targets: bar, x, duration: 115, ease: 'Cubic.easeOut' });
      }
    }
  });
  if (view.tab === 'leaders') view.leaders.forEach((leader, index) => {
    const y = 286 + index * 61;
    const accent = LEADER_ACCENTS[leader.id] ?? 0xd8bc77;
    scene.add.rectangle(796, y + 27, 784, 56, index % 2 ? 0x10212c : 0x132632, 1)
      .setRounded(6).setStrokeStyle(1, 0x263c4b, 0.45)
      .setName('profile-leader-row').setData('leaderId', leader.id);
    trim.fillStyle(accent, leader.unlocked ? 0.9 : 0.28).fillRect(405, y + 1, 4, 52);
    if (leader.unlocked) trim.lineStyle(1.4, accent, 0.45).strokeCircle(1176, y + 39, 6);
    quietText(scene, 416, y + 2, leader.name, 320, 20).setFontStyle('bold')
      .setName('profile-leader-name').setData('leaderId', leader.id);
    quietText(scene, 416, y + 29, leader.detail, 726, 20, DECISION_UI.secondary)
      .setName('profile-leader-detail').setData('leaderId', leader.id);
    quietText(scene, 1168, y + 3, leader.status, 384, 20, leader.unlocked ? '#adc9d2' : '#dfc18b')
      .setOrigin(1, 0).setName('profile-leader-status').setData('leaderId', leader.id);
  });
  if (view.tab === 'achievements' || view.tab === 'contracts') {
    if (!view.badges.length) quietText(scene, 430, 332,
      'Complete a district contract to place its mark here.', 670, 22, DECISION_UI.secondary);
    view.badges.forEach((badge, index) => {
      const y = 286 + index * 98;
      scene.add.rectangle(796, y + 44, 784, 90, index % 2 ? 0x10212c : 0x132632, 1)
        .setRounded(6).setStrokeStyle(1, badge.earned ? 0xd8bc77 : 0x2a4354, badge.earned ? 0.55 : 0.45);
      const sealG = scene.add.graphics();
      const bx = 436, by = y + 44, bCol = badge.earned ? 0xffe29a : 0x5c7a8c;
      if (badge.earned) {
        sealG.fillStyle(0xd8bc77, 0.92).fillRect(405, y + 3, 4, 82);
        sealG.fillStyle(0xffe1a3, 0.06).fillRect(409, y + 1, 778, 28);
      }
      sealG.fillStyle(badge.earned ? 0x1d2b1e : 0x0b1620, 0.96).fillCircle(bx, by, 20);
      sealG.lineStyle(badge.earned ? 1.8 : 1.2, bCol, badge.earned ? 0.95 : 0.45).strokeCircle(bx, by, 20);
      sealG.lineStyle(1, bCol, badge.earned ? 0.52 : 0.22).strokeCircle(bx, by, 15);
      const starPts: Phaser.Math.Vector2[] = [];
      for (let k = 0; k < 8; k += 1) {
        const a = (k * Math.PI) / 4, r = k % 2 === 0 ? 10 : 4.2;
        starPts.push(new Phaser.Math.Vector2(bx + Math.cos(a) * r, by + Math.sin(a) * r));
      }
      if (badge.earned) sealG.fillStyle(0xffe29a, 0.95).fillPoints(starPts, true);
      else sealG.lineStyle(1.1, bCol, 0.5).strokePoints(starPts, true);
      const name = quietText(scene, 468, y + 2, badge.name, 560, 20).setFontStyle('bold')
        .setName('profile-badge-name').setData('badgeId', badge.id);
      const status = quietText(scene, 1170, y + 3, badge.earned ? 'Earned' : 'To earn', 100, 20, badge.earned ? '#ffe1a3' : '#adc9d2').setOrigin(1, 0);
      const copy = quietText(scene, 468, y + 29, badge.description, 686, 20, DECISION_UI.secondary)
        .setName('profile-badge-description').setData('badgeId', badge.id);
      const drop = Math.max(0, Math.floor(44 - (27 + copy.height) / 2) - 2);
      for (const line of [name, status, copy]) line.y += drop;
    });
  }
  if (view.pageCount > 1 && view.tab !== 'showcase' && view.tab !== 'leaders') {
    const pagerY = view.tab === 'folios' ? 634 : 625;
    quietButton(scene, { x: 484, y: pagerY, width: 160, label: 'Previous', name: 'profile-badge-page-previous',
      enabled: view.page > 0, onActivate: () => view.onPage(-1) });
    quietText(scene, 796, pagerY, `${view.page + 1} / ${view.pageCount}`, 160, 20).setOrigin(0.5).setName('profile-badge-page-label');
    quietButton(scene, { x: 1108, y: pagerY, width: 160, label: 'Next', name: 'profile-badge-page-next',
      enabled: view.page < view.pageCount - 1, onActivate: () => view.onPage(1) });
  }
}
