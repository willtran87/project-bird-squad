import { UI_FONT as TOKEN_FONT, UI_DISPLAY_FONT as TOKEN_DISPLAY_FONT } from './ui-tokens';
import Phaser from 'phaser';
import { quietButton } from './quiet-ui';
import { addTarotMark } from './world-glyphs';
import { fitTextExcerpt } from './text-excerpt';
import { consumeSaveRecoveryGamepad } from './save-recovery-dialog';
import { lazyModule } from './lazy-module';
import { sceneCanQueueRuntimeAssets } from './shared/runtime-bridge';
const loadReserveEnemyArtAssetsModule = lazyModule(() => import('./reserve-enemy-art-assets'));

function queueReserveEnemyArtAssets(
  scene: Phaser.Scene,
  ids: readonly string[],
  warning: string,
  onComplete?: () => void
) {
  if (!ids.length) return;
  void loadReserveEnemyArtAssetsModule()
    .then(({ reserveEnemyArtAssetsFor }) => {
      if (!sceneCanQueueRuntimeAssets(scene)) return;
      queueRuntimeImageAssets(scene, reserveEnemyArtAssetsFor(ids), warning, onComplete);
    })
    .catch((error) => console.warn(`${warning}:`, error));
}
import { codexLeaderArtAssets } from './leader-portrait-assets';
import { supplySynergyTags } from './supply-synergy';
import { itemKeywordSections } from './keyword-definitions';
import { getRelicMasteryStore } from './relic-supply-impact';
import { createCardJournalEditor } from './card-journal-editor';
import { MIN_SUPPORTED_TOUCH_TARGET } from './theme';
import { safeStorageGet, safeStorageSet, writeJournaledJson } from './safe-storage';
import { saveAccount, type CardPersonalTag } from './meta';
import { CARD_PERSONAL_TAGS, sanitizeCardPersonalTags } from './card-personal-tags';
import {
  CODEX_SEARCH_FUZZY_MIN_LENGTH,
  matchCodexSearchText,
  normalizeCodexSearchText,
} from './codex-card-search';
import {
  CARD_JOURNAL_NOTE_LIMIT,
  sanitizeCardJournalNote,
  sanitizeCardJournalNotes,
  type CardJournalNotes,
} from './card-journal';
import { CARD_SHOWCASE_LIMIT, sanitizeCardShowcase } from './card-showcase';
import { sanitizeLockedCards } from './card-protection';
import {
  loadActiveFlightCardUsage,
  type ActiveFlightCardUsage,
} from './active-flight-card-usage';
import {
  CARD_ACQUISITION_PATHS,
  cardAcquisitionProfile,
} from './card-acquisition-paths';
import {
  cardFolioUsageIndex,
  type CardFolioUsageIndex,
} from './card-folio-usage';
import {
  CODEX_SAVED_VIEW_LIMIT,
  CODEX_SAVED_VIEW_STORAGE_KEY,
  CODEX_SAVED_VIEW_TABS,
  codexSavedViewMatches,
  createCodexSavedView,
  sanitizeCodexSavedViews,
  type CodexSavedView,
  type CodexSavedViewCriteria,
} from './codex-saved-views';
import { collectionMilestoneSnapshots } from './collection-milestones';
import { unlockCollectionMilestones } from './collection-milestone-progress';
import { retireCeremony } from './ceremony-queue';
import { motion, renderPose } from './spectacle/life/kit';
import {
  activateRenderedAudioToggleControl, addSupplyArtImage,
  addUiIconImage, addWaymarkArtImage,
  advanceGameTime, alphaEnemyLibrary, alphaRouteMarkLibrary, alphaRouteMarkSet, alphaSupplyLibrary,
  bindControlActions, birdAudio, cardArtAssets, cardCompactArtAsset, cardLabel, cardLibrary, clamp,
  codexUiIconIds, compactCardArtKey, compactEffectSummary,
  controlActionForCode, controlBindingLabel,
  countTextureInGameObjects, displayName, enemyArtAssets, flockLeaders, formatEffects, formatWaymarkTrigger,
  GAME_HEIGHT, GAME_WIDTH, getLeader, hideKwTooltip, isAviaryCard, isLeaderUnlocked, isSnagCard,
  KEYWORDS, keywordTooltipState, killTweensForTree, LAZY_LOAD_FAILED, leaderUnlockHints,
  loadAccount, loadBossDossierModule, loadedCardArtKey, playUiSound,
  queueRuntimeImageAssets, queueUiIconAssets, renderAudioToggleControl, renderRichText,
  renderSnagCardBorder, reserveEnemyArtAsset, routeMarkEffectText,
  showKwTooltip, suitAccentColor, supplyArtAssets, supplyCompactArtAssets,
  UI_BODY, UI_BOLD, UI_CYAN, UI_FIELD, UI_FONT, UI_GOLD, UI_MUTED, UI_SOFT,
  uiIconAssets, waymarkArtAssets, waymarkCompactArtAssets, waymarkGlyph,
  waymarkSynergyTags,
  type BossDossierModule, type Card, type CodexDataModule, type CodexEnemyEntry,
  type CodexEnemySource, type CodexGlossaryTerm, type CodexItemEntry, type CodexItemTab,
  type CodexSection, type ReserveEnemyContract, type RuntimeEnemy, type RuntimeImageAsset,
  type RuntimeRouteMark, type RuntimeSupply, type TextureVisibleBounds,
} from './shared/runtime-bridge';

type CodexFocusZone = 'sections' | 'tools' | 'search' | 'sort' | 'savedViews' | 'savedViewsOverlay' | 'primaryTabs' | 'progress' | 'secondaryTabs' | 'activeFilters' | 'newCards' | 'entries' | 'back' | 'detail' | 'progressOverlay';
type CardCollectionLens = 'all' | 'collected' | 'new' | 'tagged' | 'uncollected' | 'seen' | 'folio';
type CardSortMode = 'binder' | 'name' | 'rarity' | 'recent';
type CollectionFamilyId = 'major' | 'aviary' | 'plumes' | 'quills' | 'basins' | 'nests' | 'snags';
type CollectionRarityId = 'common' | 'uncommon' | 'rare' | 'legendary';
const COLLECTION_TARGET_LIMIT = 3;
const CARD_COLLECTION_LENS_KEY = 'birdsquad.codexCardLens';
const CARD_SEARCH_KEY = 'birdsquad.codexCardSearch';
const CARD_SORT_KEY = 'birdsquad.codexCardSort';
const CARD_SEARCH_MAX_LENGTH = 40;
const CODEX_DIAGNOSTIC_ID_LIMIT = 256;
const CODEX_NAV_Y = 34;
/** Back's right edge meets the 1240 edge shared by the tools, the rule and the grid. */
const CODEX_BACK_X = 1174;
const CODEX_SECTION_X = 244;
const CODEX_SECTION_STEP = 174;
const CARD_SEARCH_X = 230;
const CARD_SEARCH_Y = 100;
const CARD_SEARCH_WIDTH = 380;
const CARD_SEARCH_HEIGHT = 52;
const CARD_SORT_WIDTH = 136;
const CARD_SEARCH_ACTION_WIDTH = CARD_SEARCH_WIDTH - CARD_SORT_WIDTH;
const CARD_SEARCH_ACTION_X = CARD_SEARCH_X - CARD_SORT_WIDTH / 2;
const CARD_SORT_X = CARD_SEARCH_X + CARD_SEARCH_ACTION_WIDTH / 2;
const CARD_LENS_X = 522;
const CARD_LENS_WIDTH = 180;
const CARD_VIEWS_X = 698;
const CARD_VIEWS_WIDTH = 156;
const CARD_ATLAS_X = 882;
const CARD_ATLAS_WIDTH = 196;
const CARD_NEW_X = 1052;
const CARD_NEW_WIDTH = 128;
const CARD_TAB_Y = 166;
const CARD_GRID_TOP = 198;
const CARD_FILTER_CHIP_Y = 232;
const CARD_FILTER_GRID_TOP = 262;
// A complete card row fits between the filtered toolbar and the fixed footer.
const CARD_TILE_HEIGHT = 390;
const CARD_ROW_HEIGHT = 400;
const SAVED_VIEW_ROW_Y = 262;
const SAVED_VIEW_ROW_STEP = 86;
const SAVED_VIEW_ROW_WIDTH = 1104;
const SAVED_VIEW_ROW_HEIGHT = 78;
const SAVED_VIEW_SAVE_X = 1087;
const SAVED_VIEW_SAVE_Y = 171;
const ATLAS_ROW_X = 340;
const ATLAS_ROW_Y = 212;
const ATLAS_ROW_WIDTH = 552;
const ATLAS_ROW_STEP = 66;
const codexShortcutBound = (code: string) => ['confirm', 'previous', 'next', 'back', 'mute', 'fullscreen']
  .includes(controlActionForCode(code) ?? '');

interface CodexFocusEntry {
  id: string;
  label: string;
  canOpen: boolean;
}

interface CodexFocusGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ActiveCardFilterChip {
  id: 'search' | 'lens' | 'clear';
  label: string;
  value: string;
  x: number;
  width: number;
}

interface CodexDetailReturnContext {
  section: CodexSection;
  activeTab: number;
  activeItemTypeTab: number;
  activeItemFilterTab: number;
  activeEnemyTab: number;
  cardCollectionLens: CardCollectionLens;
  cardSearchQuery: string;
  cardSortMode: CardSortMode;
  entryId: string;
  entryIndex: number;
  gridScroll: number;
  gridScrollTarget: number;
}

interface CodexDetailReturnResult {
  entryId: string;
  exact: boolean;
  membershipChanged: boolean;
  gridScroll: number;
}

interface CollectionProgress {
  id: string;
  name: string;
  found: number;
  owned: number;
  discovered: number;
  total: number;
  stage: string;
  complete: boolean;
}

const sharedCodexBoundsCache = new Map<string, TextureVisibleBounds>();
let codexBoundsCanvas: HTMLCanvasElement | undefined;
let codexBoundsCtx: CanvasRenderingContext2D | null | undefined;

export class CodexScene extends Phaser.Scene {
  private root!: Phaser.GameObjects.Container;
  private returnScene: 'MenuScene' | 'RouteScene' = 'MenuScene';
  private returnData?: object;
  private openAtlasOnCreate = false;
  private openCardOnCreate?: string;
  private activeSection: CodexSection = 'cards';
  private activeTab = 0;
  private activeEnemyTab = 0;
  private activeItemTypeTab = 0;
  private activeItemFilterTab = 0;
  private discovered = new Set<string>();
  private favoriteCards = new Set<string>();
  private lockedCards = new Set<string>();
  private collectionTargets = new Set<string>();
  private newlyAcquiredCards = new Set<string>();
  private cardFolioUsage: CardFolioUsageIndex = {};
  private activeFlightCardUsage?: ActiveFlightCardUsage;
  private cardTags: Partial<Record<string, CardPersonalTag>> = {};
  private cardJournal: CardJournalNotes = {};
  private cardJournalInput?: HTMLTextAreaElement;
  private cardJournalEditor?: ReturnType<typeof createCardJournalEditor>;
  private cardJournalEditingId?: string;
  private cardJournalStatus: 'idle' | 'saved' | 'failed' = 'idle';
  private cardShowcase: string[] = [];
  private accountAchievements = new Set<string>();
  private cardCollectionLens: CardCollectionLens = 'all';
  private cardSortMode: CardSortMode = 'binder';
  private cardSearchQuery = '';
  private collectionToolsOpen = false;
  private pendingArt = new Set<string>();
  private failedArt = new Set<string>();
  private cardSearchBeforeEdit = '';
  private cardSearchEditing = false;
  private cardSearchInput?: HTMLInputElement;
  private cardCollection: ReturnType<typeof loadAccount>['cardCollection'] = {};
  private collectionAtlasOpen = false;
  private collectionAtlasFamilyIndex = 0;
  private savedCollectionViews: CodexSavedView[] = [];
  private savedCollectionViewsOpen = false;
  private savedCollectionViewIndex = 0;
  private savedCollectionViewStatus: 'idle' | 'saved' | 'duplicate' | 'full' | 'deleted' | 'applied' | 'failed' = 'idle';
  private overlayAction = '';
  private savedViewRemoval?: string;
  private searchReturn?: { scroll: number; target: number; entry: number };
  private activeCardFilterIndex = 0;
  private detailReturnContext?: CodexDetailReturnContext;
  private lastDetailReturnResult?: CodexDetailReturnResult;
  private observedEnemyMoves = new Set<string>();
  private detailId?: string;
  private detailScroll = 0;
  private detailMaxScroll = 0;
  private detailScrollTarget = 0;
  private gridScroll = 0;
  private gridMaxScroll = 0;
  private gridScrollTarget = 0;
  private gridLayer?: Phaser.GameObjects.Container;
  private gridRenderScroll = 0;
  private gridRenderCellH = 0;
  private lastScrollRenderAt = 0;
  private codexData?: CodexDataModule;
  private codexBossDossierModule?: BossDossierModule;
  private codexDataLoad?: Promise<void>;
  private codexDataFailed = false;
  private activationId = 0;
  private textureBoundsCache = new Map<string, TextureVisibleBounds>();
  private focusZone: CodexFocusZone = 'sections';
  private entryFocusIndex = 0;
  private focusRing?: Phaser.GameObjects.Rectangle;
  private detailClosePoint?: { x: number; y: number };
  private static readonly GRID_TOP = 158;
  private static readonly ITEM_GRID_TOP = 190;
  private static readonly GRID_BOTTOM = 658;
  private static readonly GRID_BOTTOM_FADE_HEIGHT = 72;
  private static readonly GRID_BOTTOM_FADE_STEPS = 8;
  private static readonly CARD_TAB_START_X = 112;
  private static readonly CARD_TAB_STEP = 136;
  private static readonly CARD_TAB_WIDTH = 128;
  private readonly tabs: Array<{ label: string; match: (c: Card) => boolean; view?: 'favorites' | 'targets' }> = [
    { label: 'Major', match: (c) => c.id.startsWith('major_') },
    { label: 'Aviary', match: (c) => c.id.startsWith('aviary_') },
    { label: 'Plumes', match: (c) => c.runtime.suit === 'plumes' },
    { label: 'Quills', match: (c) => c.runtime.suit === 'quills' },
    { label: 'Basins', match: (c) => c.runtime.suit === 'basins' },
    { label: 'Nests', match: (c) => c.runtime.suit === 'nests' },
    { label: 'Snags', match: (c) => c.runtime.kind === 'snag' },
    { label: 'Favorites', match: (c) => this.favoriteCards.has(c.id), view: 'favorites' },
    { label: 'Hunt List', match: (c) => this.collectionTargets.has(c.id), view: 'targets' },
  ];
  private readonly cardCollectionLenses: Array<{
    id: CardCollectionLens;
    label: string;
    match: (card: Card) => boolean;
  }> = [
    { id: 'all', label: 'All', match: () => true },
    { id: 'collected', label: 'Collected', match: (card) => Boolean(this.cardCollection[card.id]) },
    { id: 'new', label: 'New', match: (card) => this.newlyAcquiredCards.has(card.id) },
    { id: 'tagged', label: 'Tagged', match: (card) => Boolean(this.cardTags[card.id]) },
    { id: 'uncollected', label: 'Uncollected', match: (card) => !this.cardCollection[card.id] },
    { id: 'seen', label: 'Seen', match: (card) => this.discovered.has(card.id) && !this.cardCollection[card.id] },
    { id: 'folio', label: 'In Folios', match: (card) => Boolean(this.cardFolioUsage[card.id]) },
  ];
  private readonly cardSortModes: Array<{ id: CardSortMode; label: string }> = [
    { id: 'binder', label: 'Binder' },
    { id: 'name', label: 'Name' },
    { id: 'rarity', label: 'Rarity' },
    { id: 'recent', label: 'Recent' },
  ];
  private readonly enemyTabs: Array<{ label: string; match: (e: CodexEnemyEntry) => boolean }> = [
    { label: 'All', match: () => true },
    { label: 'Rooftops', match: (e) => e.district === 'Rooftop Blocks' },
    { label: 'Canals', match: (e) => e.district === 'Canal Markets' },
    { label: 'Signals', match: (e) => e.district === 'Signal Spires' },
    { label: 'Roost', match: (e) => e.district === 'High Roost' },
  ];
  private readonly itemTypeTabs: CodexItemTab[] = [
    { label: 'All', match: () => true },
    { label: 'Waymarks', match: (item) => item.kind === 'waymark' },
    { label: 'Supplies', match: (item) => item.kind === 'supply' },
  ];
  private readonly waymarkFilterTabs: CodexItemTab[] = [
    { label: 'All', match: (item) => item.kind === 'waymark' },
    { label: 'Shelter', match: (item) => item.kind === 'waymark' && item.mark.family === 'safety' },
    { label: 'Tempo', match: (item) => item.kind === 'waymark' && item.mark.family === 'route' },
    { label: 'Economy', match: (item) => item.kind === 'waymark' && item.mark.family === 'economy' },
    { label: 'Suit', match: (item) => item.kind === 'waymark' && item.mark.family === 'suit' },
    { label: 'Molt', match: (item) => item.kind === 'waymark' && item.mark.family === 'molt' },
    { label: 'Boss', match: (item) => item.kind === 'waymark' && item.mark.family === 'bossPrep' },
  ];
  private readonly supplyFilterTabs: CodexItemTab[] = [
    { label: 'All', match: (item) => item.kind === 'supply' },
    { label: 'Combat', match: (item) => item.kind === 'supply' && item.supply.timing === 'combat' },
    { label: 'Route', match: (item) => item.kind === 'supply' && item.supply.timing === 'route' },
    { label: 'Flexible', match: (item) => item.kind === 'supply' && item.supply.timing === 'either' },
    { label: 'Defense', match: (item) => item.kind === 'supply' && (['coverNow', 'openSkySafety', 'cleanseNow'] as RuntimeSupply['answerType'][]).includes(item.supply.answerType) },
    { label: 'Recovery', match: (item) => item.kind === 'supply' && (['healNow', 'cleanseNow'] as RuntimeSupply['answerType'][]).includes(item.supply.answerType) },
    { label: 'Momentum', match: (item) => item.kind === 'supply' && (['drawNow', 'wingbeatNow', 'handFix', 'moltNow'] as RuntimeSupply['answerType'][]).includes(item.supply.answerType) },
    { label: 'Pressure', match: (item) => item.kind === 'supply' && (['damageNow', 'antiCover', 'burstNow'] as RuntimeSupply['answerType'][]).includes(item.supply.answerType) },
    { label: 'Plan', match: (item) => item.kind === 'supply' && item.supply.answerType === 'tellControl' },
  ];
  private readonly sections: Array<{ id: CodexSection; label: string }> = [
    { id: 'cards', label: 'Cards' },
    { id: 'items', label: 'Items' },
    { id: 'leaders', label: 'Leaders' },
    { id: 'enemies', label: 'Enemies' },
    { id: 'glossary', label: 'Glossary' },
  ];
  private get glossaryTerms(): CodexGlossaryTerm[] {
    return this.codexData?.codexGlossaryTerms ?? [];
  }

  constructor() {
    super('CodexScene');
  }

  init(data: { returnScene?: string; returnData?: object; openCollectionAtlas?: boolean; openCardId?: string } = {}) {
    this.pendingArt.clear();
    this.failedArt.clear();
    this.collectionToolsOpen = false;
    this.activationId += 1;
    this.returnScene = data.returnScene === 'RouteScene' ? 'RouteScene' : 'MenuScene';
    this.returnData = data.returnData;
    this.openAtlasOnCreate = data.openCollectionAtlas === true;
    this.openCardOnCreate = typeof data.openCardId === 'string' ? data.openCardId : undefined;
    this.focusZone = this.openAtlasOnCreate ? 'progressOverlay' : 'sections';
    this.overlayAction = '';
    this.savedViewRemoval = undefined;
  }

  get activeItemTab() {
    if (this.activeItemTypeTab === 2) return 1;
    if (this.activeItemTypeTab === 1) return 2;
    return 0;
  }

  set activeItemTab(value: number) {
    // Legacy smoke/debug hook: old tab indexes were 1 = Supplies, 2 = Waymarks.
    this.activeItemTypeTab = value === 1 ? 2 : value === 2 ? 1 : 0;
    this.activeItemFilterTab = 0;
  }

  create() {
    birdAudio.setMood('menu');
    // New cards, Leaders and achievements get their reveal here as well as on
    // the title. Opening straight to a card's dossier is that card's reveal,
    // and nothing else may cover the dossier the player asked for.
    if (this.openCardOnCreate) retireCeremony('card', this.openCardOnCreate);
    else void import('./engagement').then((module) => { if (this.scene.isActive()) module.presentCeremony(this); }).catch(() => {});
    this.cameras.main.fadeIn(180);
    this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'splash').setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setAlpha(0.32);
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x05070c, 0.82);
    this.root = this.add.container(0, 0);
    const account = loadAccount();
    this.discovered = new Set(account.discoveredCards);
    this.favoriteCards = new Set(account.favoriteCards);
    let storedLockedCards: unknown;
    try {
      storedLockedCards = (JSON.parse(safeStorageGet('birdsquad.account') ?? '{}') as { lockedCards?: unknown }).lockedCards;
    } catch {
      storedLockedCards = undefined;
    }
    const lockedCards = sanitizeLockedCards(storedLockedCards, account.cardCollection);
    const repairedLockedState = JSON.stringify(lockedCards) !== JSON.stringify(storedLockedCards ?? []);
    account.lockedCards = lockedCards;
    this.lockedCards = new Set(lockedCards);
    const cardTags = sanitizeCardPersonalTags(account.cardTags, account.discoveredCards);
    const repairedTagState = Object.keys(cardTags).length !== Object.keys(account.cardTags ?? {}).length;
    account.cardTags = cardTags;
    this.cardTags = cardTags;
    const cardJournal = sanitizeCardJournalNotes(account.cardJournal, account.discoveredCards);
    let storedCardJournal: unknown;
    try {
      storedCardJournal = (JSON.parse(safeStorageGet('birdsquad.account') ?? '{}') as { cardJournal?: unknown }).cardJournal;
    } catch {
      storedCardJournal = undefined;
    }
    const repairedJournalState = JSON.stringify(cardJournal) !== JSON.stringify(storedCardJournal ?? {});
    account.cardJournal = cardJournal;
    this.cardJournal = cardJournal;
    const cardShowcase = sanitizeCardShowcase(account.showcase, account.discoveredCards);
    const repairedShowcase = JSON.stringify(cardShowcase) !== JSON.stringify(account.showcase ?? []);
    account.showcase = cardShowcase;
    this.cardShowcase = cardShowcase;
    this.cardCollection = account.cardCollection;
    this.cardFolioUsage = cardFolioUsageIndex(account.decks);
    this.activeFlightCardUsage = loadActiveFlightCardUsage(new Set(Object.keys(cardLibrary)));
    this.collectionAtlasOpen = this.openAtlasOnCreate;
    this.collectionAtlasFamilyIndex = 0;
    if (this.collectionAtlasOpen) this.focusZone = 'progressOverlay';
    let repairedNewCardState = false;
    Object.values(account.cardCollection).forEach((record) => {
      if (!('isNew' in record) || record.isNew === true) return;
      delete record.isNew;
      repairedNewCardState = true;
    });
    const repairedCollectionMilestones = unlockCollectionMilestones(account);
    this.accountAchievements = new Set(account.achievements);
    if (
      repairedNewCardState
      || repairedTagState
      || repairedJournalState
      || repairedShowcase
      || repairedLockedState
      || repairedCollectionMilestones.length > 0
    ) {
      writeJournaledJson('birdsquad.account', account);
    }
    this.newlyAcquiredCards = new Set(Object.entries(account.cardCollection)
      .filter(([, record]) => record.isNew === true)
      .map(([id]) => id));
    const directCardId = this.openCardOnCreate && this.cardCollection[this.openCardOnCreate]
      ? this.openCardOnCreate
      : undefined;
    if (directCardId) {
      const directCard = cardLibrary[directCardId];
      this.collectionAtlasOpen = false;
      this.activeSection = 'cards';
      this.activeTab = Math.max(0, this.tabs.findIndex((tab) => tab.match(directCard)));
      this.cardCollectionLens = 'all';
      this.cardSearchQuery = '';
      queueMicrotask(() => {
        if (this.sys.settings.active) this.openCodexDetail(directCardId, false);
      });
    }
    const savedLens = safeStorageGet(CARD_COLLECTION_LENS_KEY);
    this.cardCollectionLens = this.cardCollectionLenses.some((lens) => lens.id === savedLens)
      ? savedLens as CardCollectionLens
      : 'all';
    this.cardSearchQuery = this.sanitizeCardSearchQuery(safeStorageGet(CARD_SEARCH_KEY) ?? '', true);
    const savedSort = safeStorageGet(CARD_SORT_KEY);
    this.cardSortMode = this.cardSortModes.some((mode) => mode.id === savedSort)
      ? savedSort as CardSortMode
      : 'binder';
    const savedViewsRaw = safeStorageGet(CODEX_SAVED_VIEW_STORAGE_KEY);
    let savedViewsValue: unknown = [];
    try {
      savedViewsValue = JSON.parse(savedViewsRaw ?? '[]');
    } catch {
      savedViewsValue = [];
    }
    this.savedCollectionViews = sanitizeCodexSavedViews(savedViewsValue);
    this.savedCollectionViewsOpen = false;
    this.savedCollectionViewIndex = 0;
    this.savedCollectionViewStatus = 'idle';
    const repairedSavedViews = JSON.stringify(this.savedCollectionViews);
    if (savedViewsRaw !== repairedSavedViews) {
      safeStorageSet(CODEX_SAVED_VIEW_STORAGE_KEY, repairedSavedViews);
    }
    this.collectionTargets = new Set((account.hunt ?? []).filter((id) => (
      this.discovered.has(id) && !this.cardCollection[id] && Boolean(cardLibrary[id])
    )));
    this.observedEnemyMoves = new Set(account.observedEnemyMoves);
    void this.ensureCodexData();
    queueUiIconAssets(this, codexUiIconIds, 'Codex UI', () => this.renderAll(true));
    this.queueArt();
    this.renderAll();
    bindControlActions(this, {
      confirm: (event) => { if (!event?.repeat) this.activateCodexFocus(); },
      previous: () => this.moveCodexHorizontal(-1),
      next: () => this.moveCodexHorizontal(1),
      back: (event) => { if (!event?.repeat) this.handleCodexBack(); },
      mute: () => {
        if (!activateRenderedAudioToggleControl(this)) birdAudio.toggleMute();
      },
      fullscreen: () => this.scale.toggleFullscreen(),
    });
    const onTab = (event: KeyboardEvent) => {
      if (this.cardSearchEditing) return;
      event.preventDefault();
      event.stopPropagation();
      this.cycleCodexFocusZone(event.shiftKey ? -1 : 1);
    };
    const onUp = (event?: KeyboardEvent) => {
      if (this.cardSearchEditing) return;
      if (event?.code && controlActionForCode(event.code)) return;
      this.moveCodexVertical(-1);
    };
    const onDown = (event?: KeyboardEvent) => {
      if (this.cardSearchEditing) return;
      if (event?.code && controlActionForCode(event.code)) return;
      this.moveCodexVertical(1);
    };
    const onFavorite = (event: KeyboardEvent) => {
      if (codexShortcutBound(event.code)) return;
      if (this.nativeTextInputActive()) return;
      if (event.repeat || this.activeSection !== 'cards' || !this.detailId) return;
      this.toggleCurrentCardFavorite();
    };
    const onTarget = (event: KeyboardEvent) => {
      if (codexShortcutBound(event.code)) return;
      if (this.nativeTextInputActive()) return;
      if (event.repeat || this.activeSection !== 'cards' || !this.detailId) return;
      this.toggleCurrentCollectionTarget();
    };
    const onCardTag = (event: KeyboardEvent) => {
      if (codexShortcutBound(event.code)) return;
      if (this.nativeTextInputActive() || event.repeat || this.activeSection !== 'cards' || !this.detailId) return;
      this.cycleCurrentCardTag();
    };
    const onOpenFlightDeck = (event: KeyboardEvent) => {
      if (codexShortcutBound(event.code)) return;
      if (this.nativeTextInputActive() || event.repeat || this.activeSection !== 'cards' || !this.detailId) return;
      this.openCurrentCardInFlightDeck();
    };
    const onCardJournal = (event: KeyboardEvent) => {
      if (codexShortcutBound(event.code)) return;
      if (this.nativeTextInputActive() || event.repeat || this.activeSection !== 'cards' || !this.detailId) return;
      event.preventDefault();
      this.openCardJournal();
    };
    const onCollectionLens = (event: KeyboardEvent) => {
      if (codexShortcutBound(event.code)) return;
      if (this.cardSearchEditing) return;
      if (event.repeat || this.activeSection !== 'cards' || this.detailId || this.collectionAtlasOpen || this.savedCollectionViewsOpen) return;
      this.cycleCardCollectionLens(1);
    };
    const onCardSort = (event: KeyboardEvent) => {
      if (codexShortcutBound(event.code)) return;
      if (this.cardSearchEditing) return;
      if (event.repeat || this.activeSection !== 'cards' || this.detailId || this.collectionAtlasOpen || this.savedCollectionViewsOpen) return;
      this.cycleCardSortMode(1);
    };
    const onNewCards = (event: KeyboardEvent) => {
      if (codexShortcutBound(event.code)) return;
      if (this.cardSearchEditing || event.repeat || this.activeSection !== 'cards' || this.collectionAtlasOpen || this.savedCollectionViewsOpen) return;
      if (this.detailId) this.acknowledgeCurrentNewCard();
      else this.clearAllNewCards();
    };
    const onCollectionAtlas = (event: KeyboardEvent) => {
      if (codexShortcutBound(event.code)) return;
      if (
        this.cardSearchEditing
        || event.repeat
        || this.activeSection !== 'cards'
        || this.savedCollectionViewsOpen
      ) return;
      if (this.detailId) {
        this.toggleCurrentCardShowcase();
        return;
      }
      if (this.collectionAtlasOpen) this.closeCollectionAtlas();
      else this.openCollectionAtlas();
    };
    const onCardSearch = (event: KeyboardEvent) => {
      if (
        this.cardSearchEditing
        || event.repeat
        || this.activeSection !== 'cards'
        || this.detailId
        || this.collectionAtlasOpen
        || this.savedCollectionViewsOpen
        || (event.key !== '/' && event.code !== 'Slash')
      ) return;
      event.preventDefault();
      event.stopPropagation();
      this.openCardSearch();
    };
    const onCardSearchPointer = (pointer: Phaser.Input.Pointer) => {
      if (
        this.cardSearchEditing
        || this.activeSection !== 'cards'
        || this.detailId
        || this.collectionAtlasOpen
        || this.savedCollectionViewsOpen
        || Math.abs(pointer.x - CARD_SEARCH_X) > CARD_SEARCH_WIDTH / 2
        || Math.abs(pointer.y - CARD_SEARCH_Y) > MIN_SUPPORTED_TOUCH_TARGET / 2
      ) return;
      const sortBoundary = CARD_SEARCH_X - CARD_SEARCH_WIDTH / 2 + CARD_SEARCH_ACTION_WIDTH;
      if (pointer.x >= sortBoundary && !this.collectionToolsOpen) return;
      if (pointer.x >= sortBoundary) this.cycleCardSortMode(1);
      else this.scheduleCardSearchOpen();
    };
    const onNewCardsPointer = (pointer: Phaser.Input.Pointer) => {
      if (
        !this.collectionToolsOpen
        ||
        this.cardSearchEditing
        || this.activeSection !== 'cards'
        || this.detailId
        || this.collectionAtlasOpen
        || this.savedCollectionViewsOpen
        || this.newlyAcquiredCards.size === 0
        || Math.abs(pointer.x - CARD_NEW_X) > CARD_NEW_WIDTH / 2
        || Math.abs(pointer.y - CARD_SEARCH_Y) > MIN_SUPPORTED_TOUCH_TARGET / 2
      ) return;
      this.focusZone = 'newCards';
      this.clearAllNewCards();
    };
    const onSavedViewsPointer = (pointer: Phaser.Input.Pointer) => {
      if (
        !this.collectionToolsOpen
        ||
        this.cardSearchEditing
        || this.activeSection !== 'cards'
        || this.detailId
        || this.collectionAtlasOpen
        || this.savedCollectionViewsOpen
        || Math.abs(pointer.x - CARD_VIEWS_X) > CARD_VIEWS_WIDTH / 2
        || Math.abs(pointer.y - CARD_SEARCH_Y) > MIN_SUPPORTED_TOUCH_TARGET / 2
      ) return;
      this.focusZone = 'savedViews';
      this.openSavedCollectionViews();
    };
    const onSavedCollectionViews = (event: KeyboardEvent) => {
      if (
        this.nativeTextInputActive()
        || event.repeat
        || controlActionForCode(event.code)
        || this.activeSection !== 'cards'
        || this.detailId
        || this.collectionAtlasOpen
      ) return;
      event.preventDefault();
      event.stopPropagation();
      if (this.savedCollectionViewsOpen) this.closeSavedCollectionViews();
      else this.openSavedCollectionViews();
    };
    const onSaveCollectionView = (event: KeyboardEvent) => {
      if (
        this.nativeTextInputActive()
        || event.repeat
        || !event.ctrlKey
        || !this.savedCollectionViewsOpen
      ) return;
      event.preventDefault();
      event.stopPropagation();
      this.saveCurrentCollectionView();
    };
    const onDeleteCollectionView = (event: KeyboardEvent) => {
      if (
        this.nativeTextInputActive()
        || event.repeat
        || controlActionForCode(event.code)
      ) return;
      const deleteSavedView = this.savedCollectionViewsOpen;
      const clearFilter = !deleteSavedView && this.focusZone === 'activeFilters';
      if (!deleteSavedView && !clearFilter) return;
      event.preventDefault();
      event.stopPropagation();
      if (deleteSavedView) this.deleteSelectedCollectionView();
      else this.clearActiveCardFilter();
    };
    const onGamepadDown = (_pad: Phaser.Input.Gamepad.Gamepad, button: Phaser.Input.Gamepad.Button) => {
      if (consumeSaveRecoveryGamepad(button.index)) return;
      if (this.cardJournalInput) {
        if (button.index === 0) this.finishCardJournal(true);
        else if (button.index === 1) this.finishCardJournal(false);
        return;
      }
      if (this.cardSearchEditing) {
        if (button.index === 0) this.finishCardSearch(true);
        else if (button.index === 1) this.finishCardSearch(false);
        return;
      }
      if (this.savedCollectionViewsOpen) {
        if (button.index === 12) this.moveSavedCollectionViewSelection(-1);
        else if (button.index === 13) this.moveSavedCollectionViewSelection(1);
        else if (button.index === 14) this.cycleCodexFocusZone(-1);
        else if (button.index === 15) this.cycleCodexFocusZone(1);
        else if (button.index === 0) this.activateCodexFocus();
        else if (button.index === 1 || button.index === 8) this.handleCodexBack();
        else if (button.index === 2) this.saveCurrentCollectionView();
        else if (button.index === 3) this.deleteSelectedCollectionView();
        return;
      }
      if (this.collectionAtlasOpen) {
        if (button.index === 12) this.moveCodexVertical(-1);
        else if (button.index === 13) this.moveCodexVertical(1);
        else if (button.index === 14) this.cycleCodexFocusZone(-1);
        else if (button.index === 15) this.cycleCodexFocusZone(1);
        else if (button.index === 0) this.activateCodexFocus();
        else if (button.index === 1 || button.index === 11) this.closeCollectionAtlas();
        return;
      }
      if (button.index === 12) this.moveCodexVertical(-1);
      else if (button.index === 13) this.moveCodexVertical(1);
      else if (button.index === 14) this.moveCodexHorizontal(-1);
      else if (button.index === 15) this.moveCodexHorizontal(1);
      else if (button.index === 0) this.activateCodexFocus();
      else if (button.index === 1) this.handleCodexBack();
      else if (button.index === 2 && this.activeSection === 'cards' && this.detailId) this.toggleCurrentCardFavorite();
      else if (button.index === 3 && this.activeSection === 'cards' && this.detailId) this.toggleCurrentCollectionTarget();
      else if (button.index === 4 && this.activeSection === 'cards' && !this.detailId) this.cycleCardCollectionLens(1);
      else if (button.index === 5 && this.activeSection === 'cards') {
        if (this.detailId) this.openCurrentCardInFlightDeck();
        else this.openCardSearch();
      }
      else if (button.index === 6 && this.activeSection === 'cards') {
        if (this.detailId) this.acknowledgeCurrentNewCard();
        else this.clearAllNewCards();
      }
      else if (button.index === 7 && this.activeSection === 'cards' && !this.detailId) this.cycleCardSortMode(1);
      else if (button.index === 8 && this.activeSection === 'cards' && !this.detailId) this.openSavedCollectionViews();
      else if (button.index === 9 && this.activeSection === 'cards' && this.detailId) this.openCardJournal();
      else if (button.index === 10 && this.activeSection === 'cards' && this.detailId) this.cycleCurrentCardTag();
      else if (button.index === 11 && this.activeSection === 'cards') {
        if (this.detailId) this.toggleCurrentCardShowcase();
        else this.openCollectionAtlas();
      }
    };
    this.input.keyboard?.on('keydown-TAB', onTab);
    this.input.keyboard?.on('keydown-UP', onUp);
    this.input.keyboard?.on('keydown-DOWN', onDown);
    this.input.keyboard?.on('keydown-C', onFavorite);
    this.input.keyboard?.on('keydown-T', onTarget);
    this.input.keyboard?.on('keydown-V', onCardTag);
    this.input.keyboard?.on('keydown-D', onOpenFlightDeck);
    this.input.keyboard?.on('keydown-J', onCardJournal);
    this.input.keyboard?.on('keydown-L', onCollectionLens);
    this.input.keyboard?.on('keydown-R', onCardSort);
    this.input.keyboard?.on('keydown-N', onNewCards);
    this.input.keyboard?.on('keydown-G', onCollectionAtlas);
    this.input.keyboard?.on('keydown-B', onSavedCollectionViews);
    this.input.keyboard?.on('keydown-S', onSaveCollectionView);
    this.input.keyboard?.on('keydown-DELETE', onDeleteCollectionView);
    this.input.keyboard?.on('keydown-BACKSPACE', onDeleteCollectionView);
    this.input.keyboard?.on('keydown', onCardSearch);
    this.input.on('pointerdown', onCardSearchPointer);
    this.input.on('pointerdown', onNewCardsPointer);
    this.input.on('pointerdown', onSavedViewsPointer);
    this.input.gamepad?.on('down', onGamepadDown);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown-TAB', onTab);
      this.input.keyboard?.off('keydown-UP', onUp);
      this.input.keyboard?.off('keydown-DOWN', onDown);
      this.input.keyboard?.off('keydown-C', onFavorite);
      this.input.keyboard?.off('keydown-T', onTarget);
      this.input.keyboard?.off('keydown-V', onCardTag);
      this.input.keyboard?.off('keydown-D', onOpenFlightDeck);
      this.input.keyboard?.off('keydown-J', onCardJournal);
      this.input.keyboard?.off('keydown-L', onCollectionLens);
      this.input.keyboard?.off('keydown-R', onCardSort);
      this.input.keyboard?.off('keydown-N', onNewCards);
      this.input.keyboard?.off('keydown-G', onCollectionAtlas);
      this.input.keyboard?.off('keydown-B', onSavedCollectionViews);
      this.input.keyboard?.off('keydown-S', onSaveCollectionView);
      this.input.keyboard?.off('keydown-DELETE', onDeleteCollectionView);
      this.input.keyboard?.off('keydown-BACKSPACE', onDeleteCollectionView);
      this.input.keyboard?.off('keydown', onCardSearch);
      this.input.off('pointerdown', onCardSearchPointer);
      this.input.off('pointerdown', onNewCardsPointer);
      this.input.off('pointerdown', onSavedViewsPointer);
      this.input.gamepad?.off('down', onGamepadDown);
      this.finishCardSearch(true, false);
      this.finishCardJournal(false, false);
    });
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      // These dialogs own input; their stationary content must not scroll the shelf underneath.
      if (this.collectionAtlasOpen || this.savedCollectionViewsOpen || this.cardJournalInput) return;
      if (this.detailId) {
        if (this.detailMaxScroll <= 0) return;
        this.detailScrollTarget = clamp(
          this.detailScrollTarget + this.normalizedWheelDelta(dy),
          0,
          this.detailMaxScroll
        );
        return;
      }
      if (this.gridMaxScroll <= 0) return;
      this.gridScrollTarget = clamp(
        this.gridScrollTarget + this.normalizedWheelDelta(dy),
        0,
        this.gridMaxScroll
      );
    });
  }

  update(time: number, delta: number) {
    if (this.detailId) {
      this.updateDetailScroll(time, delta);
      return;
    }
    this.updateGridScroll(delta);
  }

  private updateDetailScroll(time: number, delta: number) {
    if (this.detailMaxScroll <= 0) return;
    const target = clamp(this.detailScrollTarget, 0, this.detailMaxScroll);
    const distance = target - this.detailScroll;
    if (Math.abs(distance) < 0.1) return;

    const ease = 1 - Math.pow(0.0015, Math.min(delta, 50) / 180);
    const next = Math.abs(distance) < 0.75 ? target : this.detailScroll + distance * ease;
    this.detailScroll = clamp(next, 0, this.detailMaxScroll);
    if (time - this.lastScrollRenderAt >= 16 || next === target) {
      this.lastScrollRenderAt = time;
      this.renderAll();
    }
  }

  private updateGridScroll(delta: number) {
    if (this.gridMaxScroll <= 0) return;
    const target = clamp(this.gridScrollTarget, 0, this.gridMaxScroll);
    const distance = target - this.gridScroll;
    if (Math.abs(distance) < 0.1) return;

    const ease = 1 - Math.pow(0.0015, Math.min(delta, 50) / 180);
    const next = Math.abs(distance) < 0.75 ? target : this.gridScroll + distance * ease;
    this.gridScroll = clamp(next, 0, this.gridMaxScroll);
    if (this.gridLayer?.active) {
      this.gridLayer.y = -this.gridScroll;
    }

    const drift = Math.abs(this.gridScroll - this.gridRenderScroll);
    const rerenderDistance = Math.max(128, this.gridRenderCellH * 1.5);
    if (drift >= rerenderDistance || (next === target && drift > 1)) {
      this.renderAll();
    }
  }

  private normalizedWheelDelta(dy: number) {
    if (!Number.isFinite(dy) || dy === 0) return 0;
    const magnitude = clamp(Math.abs(dy) * 0.78, 4, 128);
    return Math.sign(dy) * magnitude;
  }

  private resetCodexScroll() {
    this.detailScroll = 0;
    this.detailScrollTarget = 0;
    this.gridScroll = 0;
    this.gridScrollTarget = 0;
  }

  private openCodexDetail(id: string, sound = true) {
    const entries = this.codexFocusEntries();
    const entryIndex = entries.findIndex((entry) => entry.id === id);
    if (entryIndex >= 0) this.entryFocusIndex = entryIndex;
    this.detailReturnContext = {
      section: this.activeSection,
      activeTab: this.activeTab,
      activeItemTypeTab: this.activeItemTypeTab,
      activeItemFilterTab: this.activeItemFilterTab,
      activeEnemyTab: this.activeEnemyTab,
      cardCollectionLens: this.cardCollectionLens,
      cardSearchQuery: this.cardSearchQuery,
      cardSortMode: this.cardSortMode,
      entryId: id,
      entryIndex: entryIndex >= 0 ? entryIndex : this.entryFocusIndex,
      gridScroll: this.gridScroll,
      gridScrollTarget: this.gridScrollTarget,
    };
    this.lastDetailReturnResult = undefined;
    this.detailId = id;
    this.overlayAction = 'codex-detail-close-hit';
    this.focusZone = 'detail';
    this.detailScroll = 0;
    this.detailScrollTarget = 0;
    if (this.activeSection === 'cards' && this.discovered.has(id) && cardLibrary[id]) this.retryCardArt(id, false);
    if (sound) playUiSound('confirm');
    this.renderAll();
  }

  private closeCodexDetail(sound = true) {
    const context = this.detailReturnContext;
    this.detailId = undefined;
    if (context) {
      this.activeSection = context.section;
      this.activeTab = context.activeTab;
      this.activeItemTypeTab = context.activeItemTypeTab;
      this.activeItemFilterTab = context.activeItemFilterTab;
      this.activeEnemyTab = context.activeEnemyTab;
      this.cardCollectionLens = context.cardCollectionLens;
      this.cardSearchQuery = context.cardSearchQuery;
      this.cardSortMode = context.cardSortMode;
      const entryIndex = this.codexFocusEntries().findIndex((entry) => entry.id === context.entryId);
      const membershipChanged = entryIndex < 0;
      this.entryFocusIndex = membershipChanged
        ? clamp(context.entryIndex, 0, Math.max(0, this.codexFocusEntries().length - 1))
        : entryIndex;
      this.gridScroll = context.gridScroll;
      this.gridScrollTarget = context.gridScrollTarget;
      if (membershipChanged) this.ensureFocusedEntryVisible();
      this.lastDetailReturnResult = {
        entryId: context.entryId,
        exact: !membershipChanged,
        membershipChanged,
        gridScroll: this.gridScroll,
      };
    } else {
      this.ensureFocusedEntryVisible();
    }
    this.detailReturnContext = undefined;
    this.focusZone = 'entries';
    this.detailScroll = 0;
    this.detailScrollTarget = 0;
    if (sound) playUiSound('close');
    this.renderAll();
  }

  private allCards(): Card[] {
    return Object.values(cardLibrary);
  }

  private collectionStage(owned: number, total: number) {
    if (total > 0 && owned >= total) return 'Collection Complete';
    const ratio = owned / Math.max(1, total);
    if (owned === 0) return 'Ready to Begin';
    if (ratio < 0.25) return 'First Shelf';
    if (ratio < 0.5) return 'Growing Library';
    if (ratio < 0.75) return 'Established Archive';
    return 'Near Complete';
  }

  private collectionFamilyId(card: Card): CollectionFamilyId | undefined {
    if (card.id.startsWith('major_')) return 'major';
    if (card.id.startsWith('aviary_')) return 'aviary';
    if (card.runtime.kind === 'snag') return 'snags';
    const suit = card.runtime.suit;
    return suit === 'plumes' || suit === 'quills' || suit === 'basins' || suit === 'nests'
      ? suit
      : undefined;
  }

  private collectionProgress(
    id: string,
    name: string,
    cards: Card[],
  ): CollectionProgress {
    const owned = cards.filter((card) => Boolean(this.cardCollection[card.id])).length;
    const discovered = cards.filter((card) => this.discovered.has(card.id)).length;
    return {
      id,
      name,
      found: owned,
      owned,
      discovered,
      total: cards.length,
      stage: this.collectionStage(owned, cards.length),
      complete: cards.length > 0 && owned >= cards.length,
    };
  }

  private collectionAtlasSnapshot() {
    const all = this.allCards();
    const familyDefs: Array<{ id: CollectionFamilyId; name: string }> = [
      { id: 'major', name: 'Major Arcana' },
      { id: 'aviary', name: 'Aviary' },
      { id: 'plumes', name: 'Plumes' },
      { id: 'quills', name: 'Quills' },
      { id: 'basins', name: 'Basins' },
      { id: 'nests', name: 'Nests' },
      { id: 'snags', name: 'Snags' },
    ];
    const families = familyDefs.map(({ id, name }) => this.collectionProgress(
      id,
      name,
      all.filter((card) => this.collectionFamilyId(card) === id),
    ));
    const rarityDefs: Array<{ id: CollectionRarityId; name: string }> = [
      { id: 'common', name: 'Common' },
      { id: 'uncommon', name: 'Uncommon' },
      { id: 'rare', name: 'Rare' },
      { id: 'legendary', name: 'Legendary' },
    ];
    const rarities = rarityDefs.map(({ id, name }) => this.collectionProgress(
      id,
      name,
      all.filter((card) => card.runtime.rarity === id),
    ));
    const sources = CARD_ACQUISITION_PATHS.map(({ id, label }) => ({
      id,
      name: label,
      count: all.filter((card) => this.cardCollection[card.id]?.firstSource === id).length,
    }));
    const milestones = collectionMilestoneSnapshots({
      achievements: [...this.accountAchievements],
      discoveredCards: [...this.discovered],
      cardCollection: this.cardCollection,
      cardTags: this.cardTags,
    });
    const overall = this.collectionProgress('all', 'All Cards', all);
    const selectedIndex = clamp(Math.round(this.collectionAtlasFamilyIndex), 0, families.length - 1);
    const selectedFamilyId = familyDefs[selectedIndex]?.id;
    const selectedCards = all.filter((card) => this.collectionFamilyId(card) === selectedFamilyId);
    const selectedMissingCards = selectedCards.filter((card) => !this.cardCollection[card.id]);
    const missingPaths = CARD_ACQUISITION_PATHS.map((path) => ({
      id: path.id,
      name: path.label,
      description: path.description,
      count: selectedMissingCards.filter((card) => (
        cardAcquisitionProfile(card.id, card.runtime.kind).paths.some((candidate) => candidate.id === path.id)
      )).length,
    })).filter((path) => path.count > 0);
    return {
      open: this.collectionAtlasOpen,
      keyboard: 'G',
      controller: 'R3',
      revealsUndiscoveredIdentities: false,
      overall,
      families,
      rarities,
      sources,
      milestones,
      completedMilestones: milestones.filter((milestone) => milestone.complete).length,
      nextMilestone: milestones.find((milestone) => !milestone.complete) ?? milestones.at(-1),
      selectedIndex,
      selectedFamily: families[selectedIndex],
      selectedMissing: {
        count: selectedMissingCards.length,
        encountered: selectedMissingCards.filter((card) => this.discovered.has(card.id)).length,
        concealed: selectedMissingCards.filter((card) => !this.discovered.has(card.id)).length,
        paths: missingPaths,
        revealsIdentities: false,
        permanentAvailability: true,
        rotating: false,
      },
    };
  }

  private activeCollectionProgress() {
    const atlas = this.collectionAtlasSnapshot();
    return this.activeTab >= 0 && this.activeTab < atlas.families.length
      ? atlas.families[this.activeTab]
      : atlas.overall;
  }

  private openCollectionAtlas() {
    if (this.activeSection !== 'cards' || this.detailId || this.savedCollectionViewsOpen || this.cardSearchInput) return;
    this.overlayAction = '';
    this.collectionToolsOpen = true;
    this.gridScrollTarget = this.gridScroll;
    const familyCount = this.collectionAtlasSnapshot().families.length;
    this.collectionAtlasFamilyIndex = this.activeTab >= 0 && this.activeTab < familyCount
      ? this.activeTab
      : 0;
    this.collectionAtlasOpen = true;
    this.focusZone = 'progressOverlay';
    playUiSound('confirm');
    this.renderAll();
  }

  private closeCollectionAtlas(sound = true) {
    if (!this.collectionAtlasOpen) return;
    this.collectionAtlasOpen = false;
    this.focusZone = 'progress';
    if (sound) playUiSound('close');
    this.renderAll();
  }

  private moveCollectionAtlasSelection(direction: -1 | 1) {
    this.overlayAction = '';
    const families = this.collectionAtlasSnapshot().families;
    if (families.length === 0) return;
    this.collectionAtlasFamilyIndex = (
      this.collectionAtlasFamilyIndex + direction + families.length
    ) % families.length;
    playUiSound('confirm');
    this.renderAll();
  }

  private selectCollectionAtlasFamily(index = this.collectionAtlasFamilyIndex) {
    const families = this.collectionAtlasSnapshot().families;
    const next = clamp(Math.round(index), 0, families.length - 1);
    this.collectionAtlasFamilyIndex = next;
    this.collectionAtlasOpen = false;
    this.activeTab = next;
    this.focusZone = 'primaryTabs';
    this.entryFocusIndex = 0;
    this.resetCodexScroll();
    playUiSound('confirm');
    this.renderAll();
  }

  private currentSavedCollectionViewCriteria(): CodexSavedViewCriteria {
    return {
      tab: CODEX_SAVED_VIEW_TABS[this.activeTab]?.id ?? 'major',
      lens: this.cardCollectionLens,
      query: this.sanitizeCardSearchQuery(this.cardSearchQuery, true),
      sort: this.cardSortMode,
    };
  }

  private persistSavedCollectionViews(views: CodexSavedView[]) {
    return safeStorageSet(CODEX_SAVED_VIEW_STORAGE_KEY, JSON.stringify(views));
  }

  private openSavedCollectionViews() {
    if (this.activeSection !== 'cards' || this.detailId || this.collectionAtlasOpen) return;
    this.collectionToolsOpen = true;
    this.gridScrollTarget = this.gridScroll;
    const current = this.currentSavedCollectionViewCriteria();
    const matching = this.savedCollectionViews.findIndex((view) => codexSavedViewMatches(view, current));
    this.savedCollectionViewIndex = matching >= 0
      ? matching
      : clamp(this.savedCollectionViewIndex, 0, Math.max(0, this.savedCollectionViews.length - 1));
    this.savedCollectionViewStatus = 'idle';
    this.savedCollectionViewsOpen = true;
    this.overlayAction = '';
    this.savedViewRemoval = undefined;
    this.focusZone = 'savedViewsOverlay';
    playUiSound('confirm');
    this.renderAll();
  }

  private closeSavedCollectionViews(sound = true) {
    if (!this.savedCollectionViewsOpen) return;
    this.savedCollectionViewsOpen = false;
    this.savedViewRemoval = undefined;
    this.savedCollectionViewStatus = 'idle';
    this.focusZone = 'savedViews';
    if (sound) playUiSound('close');
    this.renderAll();
  }

  private moveSavedCollectionViewSelection(direction: -1 | 1) {
    if (!this.savedCollectionViewsOpen || this.savedCollectionViews.length === 0) return;
    this.overlayAction = '';
    this.savedViewRemoval = undefined;
    this.savedCollectionViewIndex = (
      this.savedCollectionViewIndex + direction + this.savedCollectionViews.length
    ) % this.savedCollectionViews.length;
    this.savedCollectionViewStatus = 'idle';
    playUiSound('confirm');
    this.renderAll();
  }

  private saveCurrentCollectionView() {
    if (!this.savedCollectionViewsOpen) return;
    this.savedViewRemoval = undefined;
    const criteria = this.currentSavedCollectionViewCriteria();
    const duplicate = this.savedCollectionViews.findIndex((view) => codexSavedViewMatches(view, criteria));
    if (duplicate >= 0) {
      this.savedCollectionViewIndex = duplicate;
      this.savedCollectionViewStatus = 'duplicate';
      playUiSound('locked');
      this.renderAll();
      return;
    }
    if (this.savedCollectionViews.length >= CODEX_SAVED_VIEW_LIMIT) {
      this.savedCollectionViewStatus = 'full';
      playUiSound('locked');
      this.renderAll();
      return;
    }
    const previous = this.savedCollectionViews;
    const next = [...previous, createCodexSavedView(criteria)];
    if (!this.persistSavedCollectionViews(next)) {
      this.savedCollectionViewStatus = 'failed';
      playUiSound('locked');
      this.renderAll();
      return;
    }
    this.savedCollectionViews = next;
    this.savedCollectionViewIndex = next.length - 1;
    this.savedCollectionViewStatus = 'saved';
    playUiSound('confirm');
    this.renderAll();
  }

  private deleteSelectedCollectionView() {
    if (!this.savedCollectionViewsOpen || this.savedCollectionViews.length === 0) return;
    const index = clamp(this.savedCollectionViewIndex, 0, this.savedCollectionViews.length - 1);
    const id = this.savedCollectionViews[index].id;
    if (this.savedViewRemoval !== id) {
      this.savedViewRemoval = id;
      this.overlayAction = 'codex-saved-view-close-hit';
      this.renderAll();
      return;
    }
    this.savedViewRemoval = undefined;
    const next = this.savedCollectionViews.filter((_, candidate) => candidate !== index);
    if (!this.persistSavedCollectionViews(next)) {
      this.savedCollectionViewStatus = 'failed';
      playUiSound('locked');
      this.renderAll();
      return;
    }
    this.savedCollectionViews = next;
    this.savedCollectionViewIndex = clamp(index, 0, Math.max(0, next.length - 1));
    this.savedCollectionViewStatus = 'deleted';
    playUiSound('close');
    this.renderAll();
  }

  private applySelectedCollectionView(index = this.savedCollectionViewIndex) {
    if (!this.savedCollectionViewsOpen) return;
    if (this.savedCollectionViews.length === 0) {
      this.saveCurrentCollectionView();
      return;
    }
    const next = this.savedCollectionViews[clamp(index, 0, this.savedCollectionViews.length - 1)];
    if (!next) return;
    const tabIndex = CODEX_SAVED_VIEW_TABS.findIndex((tab) => tab.id === next.tab);
    this.activeTab = tabIndex >= 0 ? tabIndex : 0;
    this.cardCollectionLens = next.lens;
    this.cardSearchQuery = this.sanitizeCardSearchQuery(next.query, true);
    this.cardSortMode = next.sort;
    safeStorageSet(CARD_COLLECTION_LENS_KEY, this.cardCollectionLens);
    safeStorageSet(CARD_SEARCH_KEY, this.cardSearchQuery);
    safeStorageSet(CARD_SORT_KEY, this.cardSortMode);
    this.detailId = undefined;
    this.entryFocusIndex = 0;
    this.resetCodexScroll();
    this.savedCollectionViewsOpen = false;
    this.savedCollectionViewStatus = 'applied';
    this.savedViewRemoval = undefined;
    this.focusZone = 'entries';
    playUiSound('confirm');
    this.renderAll();
  }

  private activeCardCollectionLens() {
    return this.cardCollectionLenses.find((lens) => lens.id === this.cardCollectionLens)
      ?? this.cardCollectionLenses[0];
  }

  private activeCardSortMode() {
    return this.cardSortModes.find((mode) => mode.id === this.cardSortMode)
      ?? this.cardSortModes[0];
  }

  private compareDiscoveredCardNames(a: Card, b: Card) {
    const aDiscovered = this.discovered.has(a.id);
    const bDiscovered = this.discovered.has(b.id);
    if (aDiscovered !== bDiscovered) return aDiscovered ? -1 : 1;
    if (!aDiscovered) return a.id.localeCompare(b.id);
    return displayName(a).localeCompare(displayName(b)) || a.id.localeCompare(b.id);
  }

  private sortCodexCards(cards: Card[]) {
    const rarityOrder: Record<string, number> = {
      legendary: 0,
      rare: 1,
      uncommon: 2,
      common: 3,
    };
    return [...cards].sort((a, b) => {
      if (this.cardSortMode === 'binder') return a.id.localeCompare(b.id);
      if (this.cardSortMode === 'name') return this.compareDiscoveredCardNames(a, b);
      if (this.cardSortMode === 'rarity') {
        const aDiscovered = this.discovered.has(a.id);
        const bDiscovered = this.discovered.has(b.id);
        if (aDiscovered !== bDiscovered) return aDiscovered ? -1 : 1;
        if (!aDiscovered) return a.id.localeCompare(b.id);
        return (
          (rarityOrder[a.runtime.rarity] ?? 9) - (rarityOrder[b.runtime.rarity] ?? 9)
          || this.compareDiscoveredCardNames(a, b)
        );
      }
      const aCollection = this.cardCollection[a.id];
      const bCollection = this.cardCollection[b.id];
      if (Boolean(aCollection) !== Boolean(bCollection)) return aCollection ? -1 : 1;
      if (aCollection && bCollection) {
        return (
          bCollection.firstAcquiredAt - aCollection.firstAcquiredAt
          || this.compareDiscoveredCardNames(a, b)
        );
      }
      return this.compareDiscoveredCardNames(a, b);
    });
  }

  private currentCardTabCards(): Card[] {
    const tab = this.tabs[this.activeTab];
    return this.sortCodexCards(this.allCards().filter(tab?.match ?? (() => true)));
  }

  private sanitizeCardSearchQuery(value: string, trim: boolean) {
    const clean = value
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .slice(0, CARD_SEARCH_MAX_LENGTH);
    return trim ? clean.trim() : clean.replace(/^\s+/, '');
  }

  private normalizeCardSearchText(value: string) {
    return normalizeCodexSearchText(value);
  }

  private cardSearchText(card: Card) {
    const discovered = this.discovered.has(card.id);
    const ownership = this.cardCollection[card.id]
      ? 'collected owned permanent'
      : discovered
        ? 'seen discovered uncollected unowned'
        : 'unfound undiscovered unowned';
    const family = [
      card.runtime.suit,
      card.runtime.kind,
      this.tabs.find((tab) => tab.match(card))?.label,
      ownership,
    ];
    if (!discovered) return this.normalizeCardSearchText(family.filter(Boolean).join(' '));
    return this.normalizeCardSearchText([
      ...family,
      displayName(card),
      card.name,
      card.bird,
      card.type,
      card.role,
      card.target,
      card.runtime.target,
      card.runtime.rarity,
      this.cardTags[card.id],
      this.cardJournal[card.id],
      this.cardShowcase.includes(card.id) ? 'showcase presented flock record' : '',
      this.lockedCards.has(card.id) ? 'protected locked card lock safety' : '',
      this.cardFolioUsage[card.id]
        ? `folio folios saved deck deck used ${this.cardFolioUsage[card.id].active ? 'active' : ''} ${this.cardFolioUsage[card.id].archived ? 'archive archived' : ''}`
        : '',
      this.activeFlightCardUsage?.cards[card.id]
        ? `active flight current deck playable copy ${this.activeFlightCardUsage.cards[card.id]}`
        : this.activeFlightCardUsage
          ? 'outside current flight deck zero playable copies'
          : '',
      `cost ${card.cost}`,
      `${card.cost} cost`,
      card.text,
      card.upgradedText,
      card.heldText,
      card.moltText,
      card.moltTextUpgraded,
      ...card.runtime.tags,
      ...card.runtime.effects,
      ...(card.runtime.moltEffects ?? []),
      ...(card.runtime.heldEffects ?? []),
      ...card.runtime.upgrade.effects,
      // Glossary aliases/glosses: "energy" finds Wingbeat cards, "block" finds Cover.
      this.codexData?.glossarySearchSynonyms([card.text, card.upgradedText, card.moltText].filter(Boolean).join(' ')),
    ].filter(Boolean).join(' '));
  }

  private cardMatchesSearch(card: Card) {
    return this.cardSearchMatch(card).matches;
  }

  private cardSearchMatch(card: Card) {
    return matchCodexSearchText(this.cardSearchQuery, this.cardSearchText(card));
  }

  private currentCardSearchMatches() {
    return this.currentCardTabCards().filter((card) => this.cardMatchesSearch(card));
  }

  private currentCodexCards(): Card[] {
    const lens = this.activeCardCollectionLens();
    return this.currentCardSearchMatches().filter(lens.match);
  }

  private activeCardFilterChips(): ActiveCardFilterChip[] {
    if (this.activeSection !== 'cards') return [];
    const definitions: Array<Omit<ActiveCardFilterChip, 'x' | 'width'>> = [];
    const query = this.sanitizeCardSearchQuery(this.cardSearchQuery, true);
    if (query) definitions.push({ id: 'search', label: 'Search', value: query });
    if (this.cardCollectionLens !== 'all') {
      definitions.push({
        id: 'lens',
        label: 'Lens',
        value: this.activeCardCollectionLens().label,
      });
    }
    if (definitions.length === 0) return [];
    definitions.push({
      id: 'clear',
      label: 'Clear filters',
      value: `${definitions.length} active`,
    });
    let cursor = 52;
    return definitions.map((definition) => {
      const width = definition.id === 'clear'
        ? 180
        : clamp(112 + definition.value.length * 9, 188, definition.id === 'search' ? 520 : 260);
      const chip = {
        ...definition,
        x: cursor + width / 2,
        width,
      };
      cursor += width + 10;
      return chip;
    });
  }

  private clearAllActiveCardFilters() {
    if (this.activeSection !== 'cards') return;
    const hadFilters = this.activeCardFilterChips().length > 0;
    this.cardSearchQuery = '';
    this.cardCollectionLens = 'all';
    this.activeCardFilterIndex = 0;
    this.entryFocusIndex = 0;
    this.resetCodexScroll();
    safeStorageSet(CARD_SEARCH_KEY, '');
    safeStorageSet(CARD_COLLECTION_LENS_KEY, 'all');
    this.focusZone = 'search';
    playUiSound(hadFilters ? 'close' : 'locked');
    this.renderAll();
  }

  private clearActiveCardFilter(index = this.activeCardFilterIndex) {
    const chips = this.activeCardFilterChips();
    const chip = chips[clamp(index, 0, Math.max(0, chips.length - 1))];
    if (!chip) return;
    if (chip.id === 'clear') {
      this.clearAllActiveCardFilters();
      return;
    }
    if (chip.id === 'search') {
      this.cardSearchQuery = '';
      safeStorageSet(CARD_SEARCH_KEY, '');
    } else {
      this.cardCollectionLens = 'all';
      safeStorageSet(CARD_COLLECTION_LENS_KEY, 'all');
    }
    this.entryFocusIndex = 0;
    this.resetCodexScroll();
    const next = this.activeCardFilterChips();
    this.activeCardFilterIndex = clamp(index, 0, Math.max(0, next.length - 1));
    this.focusZone = next.length > 0 ? 'activeFilters' : 'search';
    playUiSound('close');
    this.renderAll();
  }

  private setCardSortMode(index: number, persist = true) {
    const next = this.cardSortModes[
      (index + this.cardSortModes.length) % this.cardSortModes.length
    ];
    if (!next) return;
    this.cardSortMode = next.id;
    this.detailId = undefined;
    this.entryFocusIndex = 0;
    this.resetCodexScroll();
    if (persist) safeStorageSet(CARD_SORT_KEY, next.id);
  }

  private cycleCardSortMode(direction: -1 | 1) {
    this.collectionToolsOpen = true;
    const current = Math.max(
      0,
      this.cardSortModes.findIndex((mode) => mode.id === this.cardSortMode),
    );
    playUiSound('confirm');
    this.focusZone = 'sort';
    this.setCardSortMode(current + direction);
    this.renderAll();
  }

  private positionCardSearchInput = () => {
    const input = this.cardSearchInput;
    const canvas = this.game?.canvas;
    if (!input || !canvas?.isConnected) return;
    const gameContainer = document.getElementById('game-container');
    if (gameContainer && window.getComputedStyle(gameContainer).display === 'none') {
      this.finishCardSearch(true);
      return;
    }
    const bounds = canvas.getBoundingClientRect();
    const scaleX = bounds.width / GAME_WIDTH;
    const scaleY = bounds.height / GAME_HEIGHT;
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportWidth = viewport?.width ?? window.innerWidth;
    const viewportHeight = viewport?.height ?? window.innerHeight;
    const viewportRight = viewportLeft + viewportWidth;
    const viewportBottom = viewportTop + viewportHeight;
    const width = Math.min(Math.max(CARD_SEARCH_ACTION_WIDTH * scaleX, 190), Math.max(120, viewportWidth - 16));
    const height = Math.min(Math.max(CARD_SEARCH_HEIGHT * scaleY, MIN_SUPPORTED_TOUCH_TARGET), 56);
    const centerX = bounds.left + CARD_SEARCH_ACTION_X * scaleX;
    const centerY = bounds.top + CARD_SEARCH_Y * scaleY;
    const minLeft = viewportLeft + 8;
    const maxLeft = Math.max(minLeft, viewportRight - width - 8);
    input.style.left = `${clamp(centerX - width / 2, minLeft, maxLeft)}px`;
    input.style.top = `${clamp(
      centerY - height / 2,
      viewportTop + 8,
      Math.max(viewportTop + 8, viewportBottom - height - 8),
    )}px`;
    input.style.width = `${width}px`;
    input.style.height = `${height}px`;
    input.style.fontSize = `${clamp(18 * Math.min(scaleX, scaleY), 16, 22)}px`;
  };

  private openCardSearch() {
    if (this.activeSection !== 'cards' || this.detailId || this.cardSearchInput || this.savedCollectionViewsOpen || this.collectionAtlasOpen) return;
    this.searchReturn = { scroll: this.gridScroll, target: this.gridScrollTarget, entry: this.entryFocusIndex };
    this.focusZone = 'search';
    this.cardSearchBeforeEdit = this.cardSearchQuery;
    this.cardSearchEditing = true;
    playUiSound('confirm');
    this.renderAll();

    const input = document.createElement('input');
    input.id = 'codex-card-search-input';
    input.type = 'search';
    input.value = this.cardSearchQuery;
    input.maxLength = CARD_SEARCH_MAX_LENGTH;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.enterKeyHint = 'search';
    input.setAttribute('aria-label', 'Find cards by name, rules, keyword, character, set, type, cost, rarity, ownership, personal tag, private journal, or showcase');
    input.setAttribute('aria-keyshortcuts', '/');
    Object.assign(input.style, {
      position: 'fixed',
      zIndex: '2147483000',
      boxSizing: 'border-box',
      margin: '0',
      padding: '0 11px',
      border: '2px solid #8df4ff',
      borderRadius: '5px',
      outline: 'none',
      background: 'rgba(8, 20, 32, 0.99)',
      color: '#e7f8ff',
      caretColor: '#f5d38a',
      boxShadow: '0 0 0 2px rgba(5, 7, 12, 0.9), 0 0 16px rgba(141, 244, 255, 0.34)',
      fontFamily: UI_FONT,
      fontWeight: '700',
      letterSpacing: '0.02em',
      appearance: 'none',
    });
    this.cardSearchInput = input;
    input.addEventListener('input', () => {
      if (this.cardSearchInput !== input) return;
      this.cardSearchQuery = this.sanitizeCardSearchQuery(input.value, false);
      if (input.value !== this.cardSearchQuery) input.value = this.cardSearchQuery;
      this.entryFocusIndex = 0;
      this.resetCodexScroll();
      safeStorageSet(CARD_SEARCH_KEY, this.sanitizeCardSearchQuery(this.cardSearchQuery, true));
      this.renderAll();
      this.positionCardSearchInput();
    });
    input.addEventListener('keydown', (event) => {
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        if (!event.repeat) this.finishCardSearch(true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        if (!event.repeat) this.finishCardSearch(false);
      }
    });
    input.addEventListener('blur', () => {
      if (this.cardSearchInput === input && !document.getElementById('update-recovery')) this.finishCardSearch(true);
    });
    document.body.append(input);
    window.addEventListener('resize', this.positionCardSearchInput);
    window.addEventListener('scroll', this.positionCardSearchInput, true);
    window.visualViewport?.addEventListener('resize', this.positionCardSearchInput);
    window.visualViewport?.addEventListener('scroll', this.positionCardSearchInput);
    this.positionCardSearchInput();
    window.requestAnimationFrame(() => {
      if (this.cardSearchInput !== input) return;
      input.focus({ preventScroll: true });
      input.select();
    });
  }

  private scheduleCardSearchOpen() {
    this.focusZone = 'search';
    const owner = this.root;
    window.setTimeout(() => {
      if (this.root === owner && this.sys.settings.active && this.activeSection === 'cards' && !this.detailId) {
        this.openCardSearch();
      }
    }, 0);
  }

  private finishCardSearch(commit: boolean, rerender = true) {
    const input = this.cardSearchInput;
    if (!input) return;
    const next = commit
      ? this.sanitizeCardSearchQuery(input.value, true)
      : this.cardSearchBeforeEdit;
    this.cardSearchInput = undefined;
    this.cardSearchEditing = false;
    window.removeEventListener('resize', this.positionCardSearchInput);
    window.removeEventListener('scroll', this.positionCardSearchInput, true);
    window.visualViewport?.removeEventListener('resize', this.positionCardSearchInput);
    window.visualViewport?.removeEventListener('scroll', this.positionCardSearchInput);
    input.remove();
    this.cardSearchQuery = next;
    this.entryFocusIndex = 0;
    this.resetCodexScroll();
    safeStorageSet(CARD_SEARCH_KEY, next);
    if (!commit && this.searchReturn) {
      this.gridScroll = this.searchReturn.scroll;
      this.gridScrollTarget = this.searchReturn.target;
      this.entryFocusIndex = this.searchReturn.entry;
    }
    this.searchReturn = undefined;
    this.focusZone = 'search';
    this.game.canvas.focus();
    if (rerender && this.sys.settings.active && this.root?.active) this.renderAll();
  }

  private nativeTextInputActive() {
    return this.cardSearchEditing || Boolean(this.cardJournalInput);
  }

  private openCardJournal() {
    const id = this.activeSection === 'cards' ? this.detailId : undefined;
    if (!id || !this.discovered.has(id) || this.cardJournalInput) {
      playUiSound('locked');
      return;
    }
    this.detailScrollTarget = this.detailScroll;
    this.overlayAction = 'codex-card-journal-hit';
    this.revealOverlayAction();
    this.cardJournalEditor = createCardJournalEditor({
      canvas: this.game.canvas,
      name: displayName(cardLibrary[id]),
      note: this.cardJournal[id] ?? '',
      limit: CARD_JOURNAL_NOTE_LIMIT,
      save: () => this.finishCardJournal(true),
      cancel: () => this.finishCardJournal(false),
    });
    this.cardJournalInput = this.cardJournalEditor.input;
    this.cardJournalEditingId = id;
    this.cardJournalStatus = 'idle';
    playUiSound('confirm');
    this.renderAll();
  }

  private finishCardJournal(commit: boolean, rerender = true) {
    const input = this.cardJournalInput;
    const id = this.cardJournalEditingId;
    if (!input || !id) return;
    if (commit) {
      const account = loadAccount();
      account.cardJournal = sanitizeCardJournalNotes(account.cardJournal, account.discoveredCards);
      const note = sanitizeCardJournalNote(input.value);
      if (note) account.cardJournal[id] = note;
      else delete account.cardJournal[id];
      if (saveAccount(account)) {
        this.cardJournal = account.cardJournal;
        this.cardJournalStatus = 'saved';
        playUiSound('confirm');
      } else {
        this.cardJournalStatus = 'failed';
        this.cardJournalEditor?.showError();
        playUiSound('locked');
        if (rerender && this.sys.settings.active && this.root?.active) this.renderAll();
        return; // Keep both the previous saved note and the unsaved draft.
      }
    } else {
      this.cardJournalStatus = 'idle';
      playUiSound('close');
    }
    this.cardJournalInput = undefined;
    this.cardJournalEditingId = undefined;
    this.cardJournalEditor?.destroy();
    this.cardJournalEditor = undefined;
    this.game.canvas.focus();
    if (rerender && this.sys.settings.active && this.root?.active) this.renderAll();
  }

  private setCardCollectionLens(index: number, persist = true) {
    const next = this.cardCollectionLenses[
      (index + this.cardCollectionLenses.length) % this.cardCollectionLenses.length
    ];
    if (!next) return;
    this.cardCollectionLens = next.id;
    this.detailId = undefined;
    this.entryFocusIndex = 0;
    this.resetCodexScroll();
    if (persist) safeStorageSet(CARD_COLLECTION_LENS_KEY, next.id);
  }

  private cycleCardCollectionLens(direction: -1 | 1) {
    this.collectionToolsOpen = true;
    const current = Math.max(
      0,
      this.cardCollectionLenses.findIndex((lens) => lens.id === this.cardCollectionLens),
    );
    playUiSound('confirm');
    this.focusZone = 'secondaryTabs';
    this.setCardCollectionLens(current + direction);
    this.renderAll();
  }

  private allReserveEnemies(): CodexEnemyEntry[] {
    return (this.codexData?.reserveEnemyContracts ?? [])
      .filter((enemy) => !alphaEnemyLibrary.has(enemy.id))
      .map((enemy) => this.reserveEnemyEntry(enemy));
  }

  private allEncounterEnemies(): CodexEnemyEntry[] {
    return [...alphaEnemyLibrary.values()].map((enemy) => this.runtimeEnemyEntry(enemy));
  }

  private allCodexEnemies(): CodexEnemyEntry[] {
    const entries = this.allEncounterEnemies();
    const seen = new Set(entries.map((enemy) => enemy.id));
    this.allReserveEnemies().forEach((enemy) => {
      if (!seen.has(enemy.id)) entries.push(enemy);
    });
    return entries;
  }

  private allLeaders() {
    return [...flockLeaders];
  }

  private currentCodexEnemies(): CodexEnemyEntry[] {
    const sourceOrder: Record<CodexEnemySource, number> = { encounter: 0, reserve: 1 };
    return this.allCodexEnemies()
      .filter(this.enemyTabs[this.activeEnemyTab].match)
      .sort((a, b) => (
        a.district.localeCompare(b.district)
        || sourceOrder[a.source] - sourceOrder[b.source]
        || a.name.localeCompare(b.name)
      ));
  }

  private reserveEnemyEntry(enemy: ReserveEnemyContract): CodexEnemyEntry {
    return {
      ...enemy,
      moveKit: enemy.moveKit.map((text) => ({ text })),
      source: 'reserve',
    };
  }

  private runtimeEnemyEntry(enemy: RuntimeEnemy): CodexEnemyEntry {
    const typeLabel = this.runtimeEnemyTypeLabel(enemy);
    return {
      id: enemy.id,
      name: enemy.name,
      species: 'Encounter cast',
      district: this.runtimeEnemyDistrict(enemy.id),
      role: `${typeLabel} / ${enemy.health} HP`,
      typeHint: typeLabel,
      varietyContribution: enemy.lesson ?? `${typeLabel} enemy from the playable encounter roster.`,
      description: enemy.description,
      visualBrief: enemy.visualBrief,
      silhouette: enemy.silhouette,
      artPose: enemy.artPose,
      moveKit: enemy.moves.map((move) => ({ id: move.id, text: `${move.label}: ${formatEffects(move.effects)}` })),
      source: 'encounter',
      health: enemy.health,
    };
  }

  private runtimeEnemyDistrict(enemyId: string) {
    if (enemyId.startsWith('canal_')) return 'Canal Markets';
    if (enemyId.startsWith('spire_')) return 'Signal Spires';
    if (enemyId.startsWith('roost_')) return 'High Roost';
    return 'Rooftop Blocks';
  }

  private runtimeEnemyTypeLabel(enemy: RuntimeEnemy) {
    switch (enemy.type) {
      case 'boss': return 'Boss';
      case 'elite': return 'Elite';
      case 'rival': return 'Rival';
      default: return 'Encounter';
    }
  }

  private allWaymarks(): RuntimeRouteMark[] {
    return [...alphaRouteMarkSet.routeMarks];
  }

  private allSupplies(): RuntimeSupply[] {
    return [...alphaSupplyLibrary.values()];
  }

  private allCodexItems(): CodexItemEntry[] {
    return [
      ...this.allWaymarks().map((mark) => ({ kind: 'waymark' as const, id: mark.id, mark })),
      ...this.allSupplies().map((supply) => ({ kind: 'supply' as const, id: supply.id, supply })),
    ];
  }

  private currentGridTop() {
    if (this.activeSection === 'items') return CodexScene.ITEM_GRID_TOP;
    if (this.activeSection === 'cards') {
      return this.activeCardFilterChips().length > 0 ? CARD_FILTER_GRID_TOP : CARD_GRID_TOP;
    }
    return CodexScene.GRID_TOP;
  }

  private activeItemTypeDef() {
    return this.itemTypeTabs[this.activeItemTypeTab] ?? this.itemTypeTabs[0];
  }

  private currentItemFilterTabs(): CodexItemTab[] {
    const type = this.itemTypeTabs[this.activeItemTypeTab]?.label;
    if (type === 'Waymarks') return this.waymarkFilterTabs;
    if (type === 'Supplies') return this.supplyFilterTabs;
    return [];
  }

  private activeItemFilterDef() {
    const tabs = this.currentItemFilterTabs();
    return tabs[this.activeItemFilterTab] ?? tabs[0];
  }

  private normalizeItemTabs() {
    this.activeItemTypeTab = clamp(this.activeItemTypeTab, 0, this.itemTypeTabs.length - 1);
    const filters = this.currentItemFilterTabs();
    this.activeItemFilterTab = filters.length > 0 ? clamp(this.activeItemFilterTab, 0, filters.length - 1) : 0;
  }

  private currentCodexItems(): CodexItemEntry[] {
    const rarityOrder: Record<string, number> = { common: 0, uncommon: 1, rare: 2, boss: 3 };
    const kindOrder: Record<CodexItemEntry['kind'], number> = { supply: 0, waymark: 1 };
    const itemName = (item: CodexItemEntry) => item.kind === 'waymark' ? item.mark.name : item.supply.name;
    const itemRarity = (item: CodexItemEntry) => item.kind === 'waymark' ? item.mark.rarity : item.supply.rarity;
    const itemType = this.activeItemTypeDef();
    const itemFilter = this.activeItemFilterDef();
    return this.allCodexItems()
      .filter((item) => itemType.match(item) && (!itemFilter || itemFilter.match(item)))
      .sort((a, b) => (
        kindOrder[a.kind] - kindOrder[b.kind]
        || (rarityOrder[itemRarity(a)] ?? 9) - (rarityOrder[itemRarity(b)] ?? 9)
        || itemName(a).localeCompare(itemName(b))
      ));
  }

  private codexFocusEntries(): CodexFocusEntry[] {
    if (this.activeSection === 'cards') {
      const family = this.tabs[this.activeTab]?.label ?? 'Card';
      return this.currentCodexCards()
        .map((card, index) => ({
          id: card.id,
          label: this.discovered.has(card.id) ? displayName(card) : `Undiscovered ${family} card ${index + 1}`,
          canOpen: this.discovered.has(card.id),
        }));
    }
    if (this.activeSection === 'items') {
      return this.currentCodexItems().map((item) => ({
        id: item.id,
        label: item.kind === 'waymark' ? item.mark.name : item.supply.name,
        canOpen: true,
      }));
    }
    if (this.activeSection === 'leaders') {
      return this.allLeaders().map((leader) => ({ id: leader.id, label: leader.name, canOpen: true }));
    }
    if (this.activeSection === 'enemies') {
      return this.currentCodexEnemies().map((enemy) => ({ id: enemy.id, label: enemy.name, canOpen: true }));
    }
    return this.glossaryTerms.map((term) => ({ id: term.term,
      label: `${term.term}. ${term.summary}${term.aliases.length ? ` Also called ${term.aliases.join(', ')}.` : ''}`, canOpen: true }));
  }

  private codexFocusZones(): CodexFocusZone[] {
    if (this.savedCollectionViewsOpen) return ['savedViewsOverlay'];
    if (this.collectionAtlasOpen) return ['progressOverlay'];
    if (this.detailId) return ['detail'];
    const zones: CodexFocusZone[] = ['sections'];
    if (this.activeSection === 'cards') {
      zones.push('search', 'tools');
      if (this.collectionToolsOpen) zones.push('sort', 'savedViews');
    }
    if (this.activeSection === 'cards' || this.activeSection === 'items' || this.activeSection === 'enemies') {
      zones.push('primaryTabs');
    }
    if (
      (this.activeSection === 'cards' && this.collectionToolsOpen)
      || (this.activeSection === 'items' && this.currentItemFilterTabs().length > 0)
    ) zones.push('secondaryTabs');
    if (this.activeSection === 'cards' && this.activeCardFilterChips().length > 0) zones.push('activeFilters');
    if (this.activeSection === 'cards' && this.collectionToolsOpen && this.newlyAcquiredCards.size > 0) zones.push('newCards');
    if (this.codexFocusEntries().length > 0) zones.push('entries');
    if (this.activeSection === 'cards' && this.collectionToolsOpen) zones.push('progress');
    zones.push('back');
    return zones;
  }

  private normalizeCodexFocus() {
    if (this.activeSection === 'items') this.normalizeItemTabs();
    if (this.savedCollectionViewsOpen) {
      this.savedCollectionViewIndex = clamp(
        Math.round(this.savedCollectionViewIndex),
        0,
        Math.max(0, this.savedCollectionViews.length - 1),
      );
      this.focusZone = 'savedViewsOverlay';
      return;
    }
    if (this.collectionAtlasOpen) {
      this.collectionAtlasFamilyIndex = clamp(
        Math.round(this.collectionAtlasFamilyIndex),
        0,
        this.collectionAtlasSnapshot().families.length - 1,
      );
      this.focusZone = 'progressOverlay';
      return;
    }
    if (this.detailId) {
      this.focusZone = 'detail';
      return;
    }
    if (this.focusZone === 'detail') this.focusZone = 'entries';
    const zones = this.codexFocusZones();
    if (!zones.includes(this.focusZone)) this.focusZone = zones[0];
    const entries = this.codexFocusEntries();
    this.entryFocusIndex = entries.length > 0
      ? clamp(Math.round(this.entryFocusIndex), 0, entries.length - 1)
      : 0;
    const activeFilters = this.activeCardFilterChips();
    this.activeCardFilterIndex = activeFilters.length > 0
      ? clamp(Math.round(this.activeCardFilterIndex), 0, activeFilters.length - 1)
      : 0;
  }

  private primaryTabLabels(): string[] {
    if (this.activeSection === 'cards') return this.tabs.map((tab) => tab.label);
    if (this.activeSection === 'items') return this.itemTypeTabs.map((tab) => tab.label);
    if (this.activeSection === 'enemies') return this.enemyTabs.map((tab) => tab.label);
    return [];
  }

  private activePrimaryTabIndex(): number {
    if (this.activeSection === 'cards') return this.activeTab;
    if (this.activeSection === 'items') return this.activeItemTypeTab;
    if (this.activeSection === 'enemies') return this.activeEnemyTab;
    return 0;
  }

  private detailFocusLabel() {
    if (!this.detailId) return 'Detail';
    const entry = this.codexFocusEntries().find((candidate) => candidate.id === this.detailId);
    if (entry) return `Close ${entry.label} detail`;
    if (cardLibrary[this.detailId]) return `Close ${displayName(cardLibrary[this.detailId])} detail`;
    if (alphaRouteMarkLibrary.has(this.detailId)) return `Close ${alphaRouteMarkLibrary.get(this.detailId)?.name ?? 'Waymark'} detail`;
    if (alphaSupplyLibrary.has(this.detailId)) return `Close ${alphaSupplyLibrary.get(this.detailId)?.name ?? 'Supply'} detail`;
    const leader = flockLeaders.find((candidate) => candidate.id === this.detailId);
    if (leader) return `Close ${leader.name} detail`;
    const enemy = this.allCodexEnemies().find((candidate) => candidate.id === this.detailId);
    return `Close ${enemy?.name ?? 'Codex'} detail`;
  }

  private codexFocusState() {
    this.normalizeCodexFocus();
    const entries = this.codexFocusEntries();
    const sectionIndex = Math.max(0, this.sections.findIndex((section) => section.id === this.activeSection));
    const primaryLabels = this.primaryTabLabels();
    const secondaryLabels = this.activeSection === 'cards'
      ? this.cardCollectionLenses.map((lens) => lens.label)
      : this.currentItemFilterTabs().map((tab) => tab.label);
    let index = 0;
    let count = 1;
    let label = 'Codex';
    if (this.focusZone === 'sections') {
      index = sectionIndex;
      count = this.sections.length;
      label = `${this.sections[index]?.label ?? 'Cards'} section`;
    } else if (this.focusZone === 'tools') {
      label = this.collectionToolsOpen ? 'Hide collection tools' : 'Show collection tools';
    } else if (this.focusZone === 'search') {
      label = this.cardSearchQuery
        ? `Find cards, current query ${this.cardSearchQuery}`
        : 'Find cards';
    } else if (this.focusZone === 'sort') {
      label = `Sort cards, ${this.activeCardSortMode().label}`;
    } else if (this.focusZone === 'savedViews') {
      label = `Open saved collection views, ${this.savedCollectionViews.length} of ${CODEX_SAVED_VIEW_LIMIT} saved`;
    } else if (this.focusZone === 'savedViewsOverlay') {
      index = this.savedCollectionViewIndex;
      count = this.savedCollectionViews.length;
      label = this.savedCollectionViews[index]?.name
        ?? 'No saved views; save the current collection view';
    } else if (this.focusZone === 'primaryTabs') {
      index = this.activePrimaryTabIndex();
      count = primaryLabels.length;
      label = `${primaryLabels[index] ?? 'All'} filter`;
    } else if (this.focusZone === 'secondaryTabs') {
      index = this.activeSection === 'cards'
        ? Math.max(0, this.cardCollectionLenses.findIndex((lens) => lens.id === this.cardCollectionLens))
        : this.activeItemFilterTab;
      count = secondaryLabels.length;
      label = `${secondaryLabels[index] ?? 'All'} filter`;
    } else if (this.focusZone === 'activeFilters') {
      const filters = this.activeCardFilterChips();
      index = this.activeCardFilterIndex;
      count = filters.length;
      const filter = filters[index];
      label = filter?.id === 'clear'
        ? `Clear filters, all active card filters, ${filter.value}`
        : `Remove ${filter?.label ?? 'card'} filter, ${filter?.value ?? ''}`;
    } else if (this.focusZone === 'newCards') {
      label = `Mark all ${this.newlyAcquiredCards.size} new cards as seen`;
    } else if (this.focusZone === 'progress') {
      const progress = this.activeCollectionProgress();
      label = `Open Collection Atlas, ${progress.name}, ${progress.owned} of ${progress.total} collected`;
    } else if (this.focusZone === 'progressOverlay') {
      const atlas = this.collectionAtlasSnapshot();
      index = atlas.selectedIndex;
      count = atlas.families.length;
      label = `${atlas.selectedFamily?.name ?? 'Collection'} collection, ${atlas.selectedFamily?.owned ?? 0} of ${atlas.selectedFamily?.total ?? 0} collected`;
    } else if (this.focusZone === 'entries') {
      index = this.entryFocusIndex;
      count = entries.length;
      label = entries[index]?.label ?? 'Codex entry';
    } else if (this.focusZone === 'back') {
      label = this.returnScene === 'RouteScene' ? 'Back to route' : 'Back to title';
    } else {
      label = this.detailFocusLabel();
    }
    const actions = this.overlayControls();
    const actionIndex = actions.findIndex(action => action.name === this.overlayAction);
    if (actionIndex >= 0 && this.overlayAction) {
      index = actionIndex; count = actions.length; label = actions[actionIndex].label;
    }
    return {
      action: this.detailId || this.savedCollectionViewsOpen || this.collectionAtlasOpen ? this.overlayAction : undefined,
      zone: this.focusZone,
      index,
      count,
      label,
      previous: controlBindingLabel('previous'),
      next: controlBindingLabel('next'),
      confirm: controlBindingLabel('confirm'),
      back: controlBindingLabel('back'),
      ringRendered: Boolean(this.focusRing?.active),
      gridScroll: Math.round(this.gridScroll),
      gridMaxScroll: Math.round(this.gridMaxScroll),
      detailScroll: Math.round(this.detailScroll),
      detailMaxScroll: Math.round(this.detailMaxScroll),
    };
  }

  private codexGridShape() {
    const cardMode = this.activeSection === 'cards';
    const itemMode = this.activeSection === 'items';
    const glossaryMode = this.activeSection === 'glossary';
    return {
      top: this.currentGridTop(),
      bottom: CodexScene.GRID_BOTTOM,
      cols: cardMode ? 5 : glossaryMode ? 2 : 3,
      cellW: cardMode ? 240 : glossaryMode ? 580 : 400,
      cellH: cardMode ? CARD_ROW_HEIGHT : itemMode ? 208 : glossaryMode ? 154 : 254,
    };
  }

  private entryFocusGeometry(): CodexFocusGeometry | undefined {
    const entries = this.codexFocusEntries();
    if (entries.length === 0) return undefined;
    const shape = this.codexGridShape();
    const index = clamp(this.entryFocusIndex, 0, entries.length - 1);
    const gridLeft = (GAME_WIDTH - shape.cols * shape.cellW) / 2;
    const cardMode = this.activeSection === 'cards';
    const itemMode = this.activeSection === 'items';
    const glossaryMode = this.activeSection === 'glossary';
    return {
      x: gridLeft + (index % shape.cols) * shape.cellW + shape.cellW / 2,
      y: shape.top + Math.floor(index / shape.cols) * shape.cellH + shape.cellH / 2 - this.gridScroll,
      width: cardMode ? 232 : glossaryMode ? shape.cellW - 16 : 384,
      height: cardMode ? CARD_TILE_HEIGHT : itemMode ? 194 : glossaryMode ? shape.cellH - 10 : 238,
    };
  }

  private ensureFocusedEntryVisible() {
    const entries = this.codexFocusEntries();
    if (entries.length === 0) return;
    const shape = this.codexGridShape();
    const row = Math.floor(clamp(this.entryFocusIndex, 0, entries.length - 1) / shape.cols);
    const cardMode = this.activeSection === 'cards';
    const focusInset = cardMode ? (shape.cellH - CARD_TILE_HEIGHT) / 2 : 0;
    const rowTop = shape.top + row * shape.cellH + focusInset;
    const rowBottom = shape.top + (row + 1) * shape.cellH - focusInset;
    const margin = cardMode ? 2 : 6;
    const rows = Math.ceil(entries.length / shape.cols);
    const maxScroll = Math.max(0, rows * shape.cellH - (shape.bottom - shape.top) + (cardMode ? 0 : 12));
    let next = this.gridScroll;
    if (rowTop - next < shape.top + margin) next = rowTop - shape.top - (cardMode ? margin : 0);
    if (rowBottom - next > shape.bottom - margin) next = rowBottom - shape.bottom + margin;
    next = clamp(next, 0, maxScroll);
    this.gridScroll = next;
    this.gridScrollTarget = next;
  }

  private setActiveSection(index: number) {
    const next = this.sections[(index + this.sections.length) % this.sections.length];
    if (!next) return;
    this.activeSection = next.id;
    this.savedCollectionViewsOpen = false;
    this.collectionAtlasOpen = false;
    this.detailId = undefined;
    this.entryFocusIndex = 0;
    this.resetCodexScroll();
  }

  private setActivePrimaryTab(index: number) {
    const labels = this.primaryTabLabels();
    if (labels.length === 0) return;
    const next = (index + labels.length) % labels.length;
    if (this.activeSection === 'cards') this.activeTab = next;
    else if (this.activeSection === 'items') {
      this.activeItemTypeTab = next;
      this.activeItemFilterTab = 0;
    } else if (this.activeSection === 'enemies') this.activeEnemyTab = next;
    this.detailId = undefined;
    this.entryFocusIndex = 0;
    this.resetCodexScroll();
  }

  private setActiveSecondaryTab(index: number) {
    if (this.activeSection === 'cards') {
      this.setCardCollectionLens(index);
      return;
    }
    const tabs = this.currentItemFilterTabs();
    if (tabs.length === 0) return;
    this.activeItemFilterTab = (index + tabs.length) % tabs.length;
    this.detailId = undefined;
    this.entryFocusIndex = 0;
    this.resetCodexScroll();
  }

  /** Stable names survive decorative redraws and native child-dialog lifetimes. */
  private overlayControls() {
    const controls = this.savedCollectionViewsOpen ? [
      ['', 'Saved views'], ['codex-saved-view-save-hit', 'Save current view'],
      ['codex-saved-view-apply-hit', 'Apply selected view'],
      ['codex-saved-view-delete-hit', this.savedViewRemoval ? 'Confirm removal' : 'Remove selected view'],
      ['codex-saved-view-close-hit', this.savedViewRemoval ? 'Cancel removal' : 'Close saved views'],
    ] : this.collectionAtlasOpen ? [
      ['', 'Collection sets'], ['codex-detail-close-hit', 'Close Collection Atlas'],
    ] : this.detailId ? [
      ['codex-detail-close-hit', this.detailFocusLabel()],
      ['codex-card-mark-seen-hit', 'Mark card seen'],
      ['codex-card-favorite-hit', 'Favorite card'], ['codex-card-protect-hit', 'Protect card'],
      ['codex-card-target-hit', 'Collection target'], ['codex-card-tag-hit', 'Personal tag'],
      ['codex-card-showcase-hit', 'Showcase card'], ['codex-card-journal-hit', 'Edit private journal'],
      ['codex-card-flight-deck-hit', 'Open flight deck'],
    ] : [];
    return controls.filter(([name]) => !name || this.root.getByName(name))
      .map(([name, label]) => ({ name, label }));
  }

  private revealOverlayAction() {
    if (this.overlayAction !== 'codex-card-journal-hit') return;
    const hit = this.root.getByName(this.overlayAction) as Phaser.GameObjects.Rectangle | undefined;
    if (!hit) return;
    const b = hit.getBounds();
    if (b.top < 100 || b.bottom > 574) {
      this.detailScroll = clamp(this.detailScroll + b.top - 112, 0, this.detailMaxScroll);
      this.detailScrollTarget = this.detailScroll;
    }
  }

  private cycleCodexFocusZone(direction: -1 | 1, sound = true) {
    this.normalizeCodexFocus();
    const actions = this.overlayControls();
    if (actions.length) {
      const current = Math.max(0, actions.findIndex(action => action.name === this.overlayAction));
      this.overlayAction = actions[(current + direction + actions.length) % actions.length].name;
      this.revealOverlayAction();
      if (sound) playUiSound('confirm');
      this.renderAll();
      return;
    }
    const zones = this.codexFocusZones();
    if (zones.length <= 1) return;
    const current = Math.max(0, zones.indexOf(this.focusZone));
    this.focusZone = zones[(current + direction + zones.length) % zones.length];
    if (this.focusZone === 'entries') this.ensureFocusedEntryVisible();
    if (sound) playUiSound('confirm');
    this.renderAll();
  }

  private moveCodexHorizontal(direction: -1 | 1) {
    this.normalizeCodexFocus();
    if (this.focusZone === 'savedViewsOverlay') {
      this.moveSavedCollectionViewSelection(direction);
      return;
    }
    if (this.focusZone === 'progressOverlay') {
      this.moveCollectionAtlasSelection(direction);
      return;
    }
    if (this.focusZone === 'detail') {
      this.cycleCodexFocusZone(direction);
      return;
    }
    playUiSound('confirm');
    if (this.focusZone === 'sections') {
      const current = Math.max(0, this.sections.findIndex((section) => section.id === this.activeSection));
      this.setActiveSection(current + direction);
    } else if (this.focusZone === 'primaryTabs') {
      this.setActivePrimaryTab(this.activePrimaryTabIndex() + direction);
    } else if (this.focusZone === 'secondaryTabs') {
      const current = this.activeSection === 'cards'
        ? Math.max(0, this.cardCollectionLenses.findIndex((lens) => lens.id === this.cardCollectionLens))
        : this.activeItemFilterTab;
      this.setActiveSecondaryTab(current + direction);
    } else if (this.focusZone === 'sort') {
      const current = Math.max(0, this.cardSortModes.findIndex((mode) => mode.id === this.cardSortMode));
      this.setCardSortMode(current + direction);
    } else if (this.focusZone === 'activeFilters') {
      const filters = this.activeCardFilterChips();
      if (filters.length > 0) {
        this.activeCardFilterIndex = (
          this.activeCardFilterIndex + direction + filters.length
        ) % filters.length;
      }
    } else if (this.focusZone === 'entries') {
      const entries = this.codexFocusEntries();
      if (entries.length > 0) this.entryFocusIndex = (this.entryFocusIndex + direction + entries.length) % entries.length;
      this.ensureFocusedEntryVisible();
    } else {
      this.cycleCodexFocusZone(direction, false);
      return;
    }
    this.renderAll();
  }

  private moveCodexVertical(direction: -1 | 1) {
    this.normalizeCodexFocus();
    if (this.focusZone === 'savedViewsOverlay') {
      this.moveSavedCollectionViewSelection(direction);
      return;
    }
    if (this.focusZone === 'progressOverlay') {
      this.moveCollectionAtlasSelection(direction);
      return;
    }
    if (this.focusZone === 'detail') {
      this.scrollCodexDetail(direction);
      return;
    }
    if (this.focusZone !== 'entries') {
      this.cycleCodexFocusZone(direction);
      return;
    }
    const entries = this.codexFocusEntries();
    const cols = this.codexGridShape().cols;
    const next = this.entryFocusIndex + direction * cols;
    if (next < 0 || next >= entries.length) {
      this.cycleCodexFocusZone(direction);
      return;
    }
    playUiSound('confirm');
    this.entryFocusIndex = next;
    this.ensureFocusedEntryVisible();
    this.renderAll();
  }

  private activateCodexFocus() {
    this.normalizeCodexFocus();
    if (this.overlayAction && (this.savedCollectionViewsOpen || this.collectionAtlasOpen || this.detailId)) {
      const hit = this.root.getByName(this.overlayAction) as Phaser.GameObjects.Rectangle | undefined;
      if (hit?.active && hit.input?.enabled && hit.getData('enabled') !== false) {
        this.revealOverlayAction();
        hit.emit('pointerdown');
      }
      return;
    }
    if (this.focusZone === 'tools') {
      this.toggleCollectionTools();
      return;
    }
    if (this.focusZone === 'savedViewsOverlay') {
      this.applySelectedCollectionView();
      return;
    }
    if (this.focusZone === 'progressOverlay') {
      this.selectCollectionAtlasFamily();
      return;
    }
    if (this.focusZone === 'search') {
      this.openCardSearch();
      return;
    }
    if (this.focusZone === 'sort') {
      this.cycleCardSortMode(1);
      return;
    }
    if (this.focusZone === 'savedViews') {
      this.openSavedCollectionViews();
      return;
    }
    if (this.focusZone === 'activeFilters') {
      this.clearActiveCardFilter();
      return;
    }
    if (this.focusZone === 'newCards') {
      this.clearAllNewCards();
      return;
    }
    if (this.focusZone === 'progress') {
      this.openCollectionAtlas();
      return;
    }
    if (this.focusZone === 'detail') {
      this.closeCodexDetail(true);
      return;
    }
    if (this.focusZone === 'back') {
      playUiSound('close');
      this.returnToOrigin();
      return;
    }
    if (this.focusZone !== 'entries') {
      this.cycleCodexFocusZone(1);
      return;
    }
    const entry = this.codexFocusEntries()[this.entryFocusIndex];
    if (!entry?.canOpen) {
      playUiSound(this.activeSection === 'glossary' ? 'confirm' : 'locked');
      return;
    }
    this.openCodexDetail(entry.id, true);
  }

  private handleCodexBack() {
    if (this.savedViewRemoval) {
      this.savedViewRemoval = undefined;
      this.overlayAction = 'codex-saved-view-delete-hit';
      this.renderAll();
      return;
    }
    if (this.cardJournalInput) {
      this.finishCardJournal(false);
      return;
    }
    if (this.cardSearchEditing) {
      this.finishCardSearch(false);
      return;
    }
    if (this.collectionAtlasOpen) {
      this.closeCollectionAtlas();
      return;
    }
    if (this.savedCollectionViewsOpen) {
      this.closeSavedCollectionViews();
      return;
    }
    if (this.detailId) {
      this.closeCodexDetail(true);
      return;
    }
    if (this.collectionToolsOpen) {
      this.toggleCollectionTools();
      return;
    }
    playUiSound('close');
    this.returnToOrigin();
  }

  private returnToOrigin() {
    this.scene.start(this.returnScene, this.returnData);
  }

  private scrollCodexDetail(direction: -1 | 1) {
    if (this.detailMaxScroll <= 0) return;
    this.detailScrollTarget = clamp(this.detailScrollTarget + direction * 180, 0, this.detailMaxScroll);
  }

  private ensureCodexData() {
    if (this.codexData) return Promise.resolve();
    if (!this.codexDataLoad) {
      this.codexDataFailed = false;
      const request = Promise.all([import('./codex-data'), loadBossDossierModule()])
        .then(([data, dossier]) => {
          this.codexData = data;
          this.codexBossDossierModule = dossier;
          this.codexDataFailed = false;
        })
        .catch((error) => {
          this.codexDataFailed = true;
          console.warn(LAZY_LOAD_FAILED, error);
          if (this.codexDataLoad === request) this.codexDataLoad = undefined;
        });
      this.codexDataLoad = request;
    }
    const activationId = this.activationId;
    return this.codexDataLoad.then(() => {
      if (activationId !== this.activationId || !this.sys.settings.active || !this.root?.active) return;
      this.renderAll();
    });
  }

  private codexBossView(enemy: CodexEnemyEntry) {
    return this.codexBossDossierModule?.codexBossDossier(
      enemy.id,
      enemy.moveKit,
      this.observedEnemyMoves,
      enemy.typeHint === 'Boss'
    ) ?? {
      observed: 0,
      total: enemy.moveKit.length,
      rows: enemy.moveKit.map((move) => ({
        text: enemy.typeHint === 'Boss' ? '- Undocumented tactic - face this boss to reveal' : `- ${move.text}`,
        revealed: enemy.typeHint !== 'Boss'
      }))
    };
  }

  private codexDataPending(): boolean {
    return !this.codexData && Boolean(this.codexDataLoad) && !this.codexDataFailed;
  }

  private visibleGridEntries<T>(entries: T[], cols: number, cellH: number): T[] {
    const top = this.currentGridTop();
    const overscan = cellH * 2;
    return entries.filter((_entry, i) => {
      const cy = top + Math.floor(i / cols) * cellH + cellH / 2;
      return cy - this.gridScroll >= top - overscan && cy - this.gridScroll <= CodexScene.GRID_BOTTOM + overscan;
    });
  }

  private currentDetailArtAsset(): RuntimeImageAsset | undefined {
    if (!this.detailId) return undefined;
    if (this.activeSection === 'items') {
      if (alphaRouteMarkLibrary.has(this.detailId)) return waymarkArtAssets[this.detailId];
      if (alphaSupplyLibrary.has(this.detailId)) return supplyArtAssets[this.detailId];
      return undefined;
    }
    if (this.activeSection === 'leaders') return codexLeaderArtAssets[this.detailId];
    if (this.activeSection === 'enemies') {
      const enemy = this.currentCodexEnemies().find((candidate) => candidate.id === this.detailId);
      return enemy ? this.enemyArtAsset(enemy) : undefined;
    }
    return this.discovered.has(this.detailId) ? cardArtAssets[this.detailId] : undefined;
  }

  private queueArt() {
    const cards = this.currentCodexCards();
    const items = this.currentCodexItems();
    const leaders = this.allLeaders();
    const enemies = this.currentCodexEnemies();
    const reserveEnemyIds = new Set<string>();
    const enemyGridArtAsset = (enemy: CodexEnemyEntry) => {
      if (enemy.source === 'reserve') {
        reserveEnemyIds.add(enemy.id);
        return undefined;
      }
      return this.enemyArtAsset(enemy);
    };
    const { cols, cellH } = this.codexGridShape();
    const source = this.activeSection === 'items'
      ? this.visibleGridEntries(items, cols, cellH).map((item) => item.kind === 'waymark' ? waymarkCompactArtAssets[item.id] : supplyCompactArtAssets[item.id])
      : this.activeSection === 'leaders'
        ? this.visibleGridEntries(leaders, cols, cellH).map((leader) => codexLeaderArtAssets[leader.id])
        : this.activeSection === 'enemies'
          ? this.visibleGridEntries(enemies, cols, cellH).map((enemy) => enemyGridArtAsset(enemy))
          : this.activeSection === 'glossary'
            ? []
            : this.visibleGridEntries(cards, cols, cellH)
            .filter((c) => this.discovered.has(c.id))
            .map((c) => cardCompactArtAsset(c));
    let detailArt = this.currentDetailArtAsset();
    if (this.activeSection === 'enemies' && this.detailId) {
      const enemy = enemies.find((candidate) => candidate.id === this.detailId);
      if (enemy?.source === 'reserve') {
        reserveEnemyIds.add(enemy.id);
        detailArt = undefined;
      }
    }
    const requested = [...source, detailArt].filter((asset): asset is RuntimeImageAsset => Boolean(asset
      && !this.textures.exists(asset.key) && !this.pendingArt.has(asset.key) && !this.failedArt.has(asset.key)));
    requested.forEach(asset => this.pendingArt.add(asset.key));
    const activationId = this.activationId;
    queueRuntimeImageAssets(this, requested, 'Codex art', result => {
      if (activationId !== this.activationId || !this.sys.settings.active) return;
      for (const key of result.loadedKeys) { this.pendingArt.delete(key); this.failedArt.delete(key); }
      for (const key of result.failedKeys) {
        this.failedArt.add(key);
        if (!result.timedOut) this.pendingArt.delete(key);
      }
      if (this.activeSection === 'cards' && !this.detailId && this.gridLayer?.active) {
        // Asset arrival must not replace the registered tile under a pointer.
        // Refresh only its visual slot; browsing, hover and input ownership stay put.
        for (const entry of this.gridLayer.list) {
          if (!(entry instanceof Phaser.GameObjects.Container) || entry.name !== 'codex-card-tile') continue;
          const card = cardLibrary[entry.getData('cardId')];
          const hit = entry.getByName('codex-card-entry-hit') as Phaser.GameObjects.Rectangle;
          if (card && hit) this.renderThumbArtwork(entry, card, hit.x, hit.y + 11);
        }
      } else if (this.activeSection === 'cards' && this.detailId && this.root.getByName('codex-card-detail-panel')) {
        this.refreshCardDetailArt(cardLibrary[this.detailId]);
      } else this.renderAll();
    });
    queueReserveEnemyArtAssets(this, [...reserveEnemyIds], 'Codex enemy art', () => this.renderAll());
  }

  private renderAll(preserveCardGrid = false) {
    // Decorative assets must not retire live detail actions between input frames.
    if (preserveCardGrid && this.activeSection === 'cards' && this.detailId
      && this.root.getByName('codex-card-detail-panel')) {
      this.refreshCardDetailArt(cardLibrary[this.detailId]);
      return;
    }
    // Late decorative chrome may refresh the surrounding shell, but not the
    // live card targets beneath it. Reattach below the new curtains and overlays.
    const retainedGrid = preserveCardGrid && this.activeSection === 'cards' && !this.detailId
      && this.gridLayer?.active ? this.gridLayer : undefined;
    if (retainedGrid) this.root.remove(retainedGrid, false);
    hideKwTooltip();
    killTweensForTree(this, this.root);
    this.root.removeAll(true);
    this.gridLayer = undefined;
    this.focusRing = undefined;
    this.detailClosePoint = undefined;
    this.normalizeCodexFocus();
    this.queueArt();
    const all = this.allCards();
    const diagnosticIds = <T extends { id: string }>(entries: T[]) => (
      entries.slice(0, CODEX_DIAGNOSTIC_ID_LIMIT).map((entry) => entry.id)
    );
    const found = all.filter((c) => this.discovered.has(c.id)).length;
    const collectedIds = all.filter((card) => Boolean(this.cardCollection[card.id])).map((card) => card.id);
    const lockedIds = all.filter((card) => this.lockedCards.has(card.id)).map((card) => card.id);
    const taggedIds = all.filter((card) => Boolean(this.cardTags[card.id])).map((card) => card.id);
    const newlyAcquiredIds = all.filter((card) => this.newlyAcquiredCards.has(card.id)).map((card) => card.id);
    const folioUsageEntries = all
      .filter((card) => this.discovered.has(card.id) && Boolean(this.cardFolioUsage[card.id]))
      .map((card) => ({ id: card.id, ...this.cardFolioUsage[card.id] }));
    const activeFlightEntries = Object.entries(this.activeFlightCardUsage?.cards ?? {})
      .map(([id, state]) => ({ id, state, playableQuantity: 1 }));
    const enemyAll = this.allCodexEnemies();
    const encounterEnemyCount = this.allEncounterEnemies().length;
    const enemies = this.currentCodexEnemies();
    const waymarkAll = this.allWaymarks();
    const supplyAll = this.allSupplies();
    const itemAll = this.allCodexItems();
    if (this.activeSection === 'items') this.normalizeItemTabs();
    const items = this.currentCodexItems();
    const leaders = this.allLeaders();
    const top = this.currentGridTop();
    const bottom = CodexScene.GRID_BOTTOM;
    const glossaryTerms = this.glossaryTerms;
    const cardMode = this.activeSection === 'cards';
    const itemMode = this.activeSection === 'items';
    const leaderMode = this.activeSection === 'leaders';
    const cardView = cardMode ? this.tabs[this.activeTab]?.view : undefined;
    const favoriteView = cardView === 'favorites';
    const targetView = cardView === 'targets';
    const cardTabCards = cardMode ? this.currentCardTabCards() : [];
    const cardSearchResults = cardMode
      ? cardTabCards.map((card) => ({ card, result: this.cardSearchMatch(card) }))
      : [];
    const cardSearchMatches = cardSearchResults
      .filter(({ result }) => result.matches)
      .map(({ card }) => card);
    const cardTypoMatchedIds = cardSearchResults
      .filter(({ result }) => result.matches && result.usedTypoTolerance)
      .map(({ card }) => card.id);
    const cardSearchActive = Boolean(this.normalizeCardSearchText(this.cardSearchQuery));
    const activeLens = this.activeCardCollectionLens();
    const targetMilestones = Object.values(this.cardCollection).filter((record) => Boolean(record.targetCompletedAt)).length;
    const cards = cardMode ? cardSearchMatches.filter(activeLens.match) : [];
    const collectionAtlas = this.collectionAtlasSnapshot();
    const activeCardCollection = cardMode ? this.activeCollectionProgress() : undefined;
    const activeCardDiscovery = cardMode && this.activeTab < collectionAtlas.families.length
      ? this.codexBossDossierModule?.cardDiscoverySets(
        all,
        this.discovered
      )[this.activeTab]
      : undefined;
    window.advanceTime = (ms: number) => advanceGameTime(this.game, ms);
    window.render_game_to_text = () => JSON.stringify({
      mode: 'codex',
      keywordTooltip: keywordTooltipState(this),
      section: this.activeSection,
      origin: {
        scene: this.returnScene,
        label: this.returnScene === 'RouteScene' ? 'Route' : 'Title',
        preservesActiveRun: this.returnScene === 'RouteScene',
      },
      audio: birdAudio.snapshot(),
      cardsDiscovered: found,
      cardsTotal: all.length,
      collectionToolsOpen: this.collectionToolsOpen,
      cardFavorites: {
        count: this.favoriteCards.size,
        ids: [...this.favoriteCards],
        detailId: this.activeSection === 'cards' ? this.detailId ?? '' : '',
        detailFavorite: Boolean(this.activeSection === 'cards' && this.detailId && this.favoriteCards.has(this.detailId)),
        keyboard: 'C',
        controller: 'X',
        viewActive: favoriteView,
        viewEmpty: favoriteView && cardTabCards.length === 0,
        visibleIds: favoriteView ? cards.map((card) => card.id) : [],
      },
      cardProtection: {
        count: lockedIds.length,
        ids: lockedIds,
        detailId: this.activeSection === 'cards' ? this.detailId ?? '' : '',
        detailProtected: Boolean(
          this.activeSection === 'cards'
          && this.detailId
          && this.lockedCards.has(this.detailId)
        ),
        detailEligible: Boolean(
          this.activeSection === 'cards'
          && this.detailId
          && this.cardCollection[this.detailId]
        ),
        keyboard: 'T',
        controller: 'Y',
        private: true,
        includedInBackups: true,
        protectsFutureDestructiveActions: true,
        currentDestructiveActions: false,
        affectsPower: false,
        affectsRewardOdds: false,
        persisted: true,
        searchable: true,
      },
      personalCardTags: {
        count: taggedIds.length,
        ids: taggedIds,
        entries: taggedIds.map((id) => ({ id, tag: this.cardTags[id] })),
        available: ['staple', 'experiment', 'keepsake'],
        detailId: this.activeSection === 'cards' ? this.detailId ?? '' : '',
        detailTag: this.activeSection === 'cards' && this.detailId
          ? this.cardTags[this.detailId] ?? ''
          : '',
        visibleIds: cards.filter((card) => Boolean(this.cardTags[card.id])).map((card) => card.id),
        lensActive: activeLens.id === 'tagged',
        keyboard: 'V',
        controller: 'L3',
        private: true,
        affectsPower: false,
        persisted: true,
      },
      cardJournal: {
        count: Object.keys(this.cardJournal).length,
        ids: Object.keys(this.cardJournal),
        detailId: this.activeSection === 'cards' ? this.detailId ?? '' : '',
        detailName: this.activeSection === 'cards' && this.detailId && cardLibrary[this.detailId]
          ? displayName(cardLibrary[this.detailId])
          : '',
        detailNote: this.activeSection === 'cards' && this.detailId
          ? this.cardJournal[this.detailId] ?? ''
          : '',
        editing: Boolean(this.cardJournalInput),
        editingId: this.cardJournalEditingId ?? '',
        status: this.cardJournalStatus,
        keyboard: 'J',
        controller: 'Start',
        maxLength: CARD_JOURNAL_NOTE_LIMIT,
        private: true,
        includedInBackups: true,
        includedInShareCodes: false,
        affectsPower: false,
        persisted: true,
        searchable: true,
      },
      savedCollectionViews: {
        open: this.savedCollectionViewsOpen,
        count: this.savedCollectionViews.length,
        capacity: CODEX_SAVED_VIEW_LIMIT,
        selectedIndex: this.savedCollectionViewIndex,
        selectedId: this.savedCollectionViews[this.savedCollectionViewIndex]?.id ?? '',
        status: this.savedCollectionViewStatus,
        removalPending: Boolean(this.savedViewRemoval),
        current: {
          ...this.currentSavedCollectionViewCriteria(),
          tabLabel: CODEX_SAVED_VIEW_TABS[this.activeTab]?.label ?? 'Cards',
          lensLabel: this.activeCardCollectionLens().label,
          sortLabel: this.activeCardSortMode().label,
        },
        currentMatchesSaved: this.savedCollectionViews.some((view) => (
          codexSavedViewMatches(view, this.currentSavedCollectionViewCriteria())
        )),
        items: this.savedCollectionViews.map((view) => ({
          ...view,
          tabLabel: CODEX_SAVED_VIEW_TABS.find((tab) => tab.id === view.tab)?.label ?? 'Cards',
          lensLabel: this.cardCollectionLenses.find((lens) => lens.id === view.lens)?.label ?? 'All',
          sortLabel: this.cardSortModes.find((sort) => sort.id === view.sort)?.label ?? 'Binder',
        })),
        keyboard: {
          open: 'B',
          save: 'Ctrl+S',
          delete: 'Delete',
          apply: controlBindingLabel('confirm'),
          close: controlBindingLabel('back'),
        },
        controller: {
          open: 'Select',
          save: 'X',
          delete: 'Y',
          apply: 'A',
          close: 'B',
        },
        includedInBackups: true,
        private: true,
        affectsPower: false,
        persisted: true,
        replacesAtCapacity: false,
      },
      cardShowcase: {
        count: this.cardShowcase.length,
        capacity: CARD_SHOWCASE_LIMIT,
        ids: [...this.cardShowcase],
        detailId: this.activeSection === 'cards' ? this.detailId ?? '' : '',
        detailShowcased: Boolean(this.detailId && this.cardShowcase.includes(this.detailId)),
        detailCanAdd: Boolean(
          this.detailId
          && this.discovered.has(this.detailId)
          && (this.cardShowcase.includes(this.detailId) || this.cardShowcase.length < CARD_SHOWCASE_LIMIT)
        ),
        full: this.cardShowcase.length >= CARD_SHOWCASE_LIMIT,
        keyboard: 'G',
        controller: 'R3',
        location: 'Flock Record',
        affectsPower: false,
        persisted: true,
        replacesAtCapacity: false,
      },
      collectionHunt: {
        count: this.collectionTargets.size,
        capacity: COLLECTION_TARGET_LIMIT,
        ids: [...this.collectionTargets],
        completed: targetMilestones,
        detailId: this.activeSection === 'cards' ? this.detailId ?? '' : '',
        detailTargeted: Boolean(this.activeSection === 'cards' && this.detailId && this.collectionTargets.has(this.detailId)),
        detailCanTarget: Boolean(
          this.activeSection === 'cards'
          && this.detailId
          && this.discovered.has(this.detailId)
          && !this.cardCollection[this.detailId]
          && (this.collectionTargets.has(this.detailId) || this.collectionTargets.size < COLLECTION_TARGET_LIMIT)
        ),
        keyboard: 'T',
        controller: 'Y',
        changesRewardOdds: false,
        viewActive: targetView,
        viewEmpty: targetView && cardTabCards.length === 0,
        visibleIds: targetView ? cards.map((card) => card.id) : [],
      },
      cardOwnership: {
        collectedCount: collectedIds.length,
        collectedIds,
        detailId: this.activeSection === 'cards' ? this.detailId ?? '' : '',
        detail: this.activeSection === 'cards' && this.detailId
          ? this.cardCollection[this.detailId] ?? null
          : null,
        discoveredNotCollected: all
          .filter((card) => this.discovered.has(card.id) && !this.cardCollection[card.id])
          .slice(0, CODEX_DIAGNOSTIC_ID_LIMIT)
          .map((card) => card.id),
        idListLimit: CODEX_DIAGNOSTIC_ID_LIMIT,
        discoveredNotCollectedTruncated: all.filter((card) => (
          this.discovered.has(card.id) && !this.cardCollection[card.id]
        )).length > CODEX_DIAGNOSTIC_ID_LIMIT,
        runCopiesTemporary: true,
      },
      cardAcquisition: {
        detailId: this.activeSection === 'cards' ? this.detailId ?? '' : '',
        detail: this.activeSection === 'cards' && this.detailId && cardLibrary[this.detailId]
          ? cardAcquisitionProfile(
            this.detailId,
            cardLibrary[this.detailId].runtime.kind,
          )
          : null,
        selectedSetMissing: collectionAtlas.selectedMissing,
        allCardsPermanentlyAvailable: true,
        hasSeasonalCards: false,
        hasRotatingCards: false,
        requiresStore: false,
        revealsUndiscoveredIdentities: false,
        pathlessCardCount: all.filter((card) => (
          cardAcquisitionProfile(card.id, card.runtime.kind).paths.length === 0
        )).length,
      },
      cardFolioUsage: {
        cardCount: folioUsageEntries.length,
        activeCardCount: folioUsageEntries.filter((entry) => entry.active > 0).length,
        archivedOnlyCardCount: folioUsageEntries.filter((entry) => entry.active === 0 && entry.archived > 0).length,
        ids: folioUsageEntries.map((entry) => entry.id),
        entries: folioUsageEntries,
        detailId: this.activeSection === 'cards' ? this.detailId ?? '' : '',
        detail: this.activeSection === 'cards' && this.detailId
          ? this.cardFolioUsage[this.detailId] ?? null
          : null,
        visibleIds: cards.filter((card) => Boolean(this.cardFolioUsage[card.id])).map((card) => card.id),
        lensActive: activeLens.id === 'folio',
        derivedFromPrivateFolios: true,
        affectsPower: false,
      },
      activeFlightCards: {
        active: Boolean(this.activeFlightCardUsage),
        deckSize: this.activeFlightCardUsage?.deckSize ?? 0,
        ids: activeFlightEntries.map((entry) => entry.id),
        entries: activeFlightEntries,
        detailId: this.activeSection === 'cards' ? this.detailId ?? '' : '',
        detail: this.activeSection === 'cards' && this.detailId
          ? {
              id: this.detailId,
              inDeck: Boolean(this.activeFlightCardUsage?.cards[this.detailId]),
              playableQuantity: this.activeFlightCardUsage?.cards[this.detailId] ? 1 : 0,
              state: this.activeFlightCardUsage?.cards[this.detailId]
                ?? (this.activeFlightCardUsage ? 'not-in-flight' : 'no-active-flight'),
              canOpenDeckReview: this.canOpenCurrentCardInFlightDeck(this.detailId),
            }
          : null,
        source: 'autosaved route checkpoint',
        temporary: true,
        singletonCopies: true,
        affectsPermanentOwnership: false,
        affectsSavedFolios: false,
        readOnly: true,
        searchable: true,
        deckReviewHandoff: {
          pointer: true,
          keyboard: 'D',
          controller: 'RB',
          requiresRouteOrigin: true,
          exactCardSelection: true,
          preservesRun: true,
          editsDeck: false,
          savesFolio: false,
        },
      },
      newlyAcquiredCards: {
        count: newlyAcquiredIds.length,
        ids: newlyAcquiredIds,
        detailId: this.activeSection === 'cards' ? this.detailId ?? '' : '',
        detailNew: Boolean(
          this.activeSection === 'cards'
          && this.detailId
          && this.newlyAcquiredCards.has(this.detailId)
        ),
        visibleIds: cards.filter((card) => this.newlyAcquiredCards.has(card.id)).map((card) => card.id),
        lensActive: activeLens.id === 'new',
        bulkControlRendered: cardMode && !this.detailId && newlyAcquiredIds.length > 0,
        keyboard: 'N',
        controller: 'LT',
        affectsOwnership: false,
        persisted: true,
      },
      cardCollectionLens: {
        id: activeLens.id,
        label: activeLens.label,
        index: this.cardCollectionLenses.indexOf(activeLens),
        count: this.cardCollectionLenses.length,
        visibleCount: cards.length,
        baseCount: cardSearchMatches.length,
        setCount: cardTabCards.length,
        empty: cardMode && cardSearchMatches.length > 0 && cards.length === 0,
        visibleIds: diagnosticIds(cards),
        visibleIdsTruncated: cards.length > CODEX_DIAGNOSTIC_ID_LIMIT,
        keyboard: 'L',
        controller: 'LB',
        persisted: true,
      },
      activeCardFilters: {
        visible: cardMode && !this.detailId && this.activeCardFilterChips().length > 0,
        count: this.activeCardFilterChips().filter((chip) => chip.id !== 'clear').length,
        selectedIndex: this.activeCardFilterIndex,
        chips: this.activeCardFilterChips().map((chip) => ({
          id: chip.id,
          label: chip.label,
          value: chip.value,
          removable: true,
          clearAll: chip.id === 'clear',
          width: chip.width,
        })),
        gridTop: this.currentGridTop(),
        individualRemoval: true,
        clearAllRendered: cardMode && !this.detailId && this.activeCardFilterChips().length > 0,
        keyboard: {
          focus: 'Tab',
          choose: `${controlBindingLabel('previous')} / ${controlBindingLabel('next')}`,
          remove: `${controlBindingLabel('confirm')} / Delete`,
        },
        controller: {
          choose: 'D-pad Left / Right',
          remove: 'A',
        },
        clearsSet: false,
        clearsSort: false,
        affectsOwnership: false,
        persisted: true,
      },
      cardSearch: {
        query: this.cardSearchQuery,
        normalizedQuery: this.normalizeCardSearchText(this.cardSearchQuery),
        active: cardSearchActive,
        editing: this.cardSearchEditing,
        scope: this.tabs[this.activeTab]?.label ?? 'Cards',
        setCount: cardTabCards.length,
        matchCount: cardSearchMatches.length,
        exactMatchCount: cardSearchActive ? cardSearchMatches.length - cardTypoMatchedIds.length : 0,
        typoMatchCount: cardTypoMatchedIds.length,
        typoMatchedIds: cardTypoMatchedIds,
        typoToleranceUsed: cardTypoMatchedIds.length > 0,
        typoTolerance: {
          enabled: true,
          minimumTokenLength: CODEX_SEARCH_FUZZY_MIN_LENGTH,
          fourCharacterRule: 'adjacent transposition only',
          fiveToEightCharacterEdits: 1,
          ninePlusCharacterEdits: 2,
          numericTermsRequireExactMatch: true,
          everyQueryTermMustMatch: true,
        },
        visibleCount: cards.length,
        matchedIds: diagnosticIds(cardSearchMatches),
        matchedIdsTruncated: cardSearchMatches.length > CODEX_DIAGNOSTIC_ID_LIMIT,
        visibleIds: diagnosticIds(cards),
        visibleIdsTruncated: cards.length > CODEX_DIAGNOSTIC_ID_LIMIT,
        empty: cardMode && cardSearchActive && cardSearchMatches.length === 0,
        keyboard: '/',
        controller: 'RB',
        nativeInput: Boolean(this.cardSearchInput),
        maxLength: CARD_SEARCH_MAX_LENGTH,
        fields: ['name', 'rules', 'keyword', 'character', 'set', 'type', 'cost', 'rarity', 'ownership', 'active flight usage', 'saved Folio usage', 'personal tag', 'private journal', 'showcase', 'protection'],
        revealsUndiscoveredDetails: false,
        persisted: true,
      },
      cardSort: {
        id: this.cardSortMode,
        label: this.activeCardSortMode().label,
        index: this.cardSortModes.findIndex((mode) => mode.id === this.cardSortMode),
        count: this.cardSortModes.length,
        visibleIds: diagnosticIds(cards),
        visibleIdsTruncated: cards.length > CODEX_DIAGNOSTIC_ID_LIMIT,
        discoveredIds: diagnosticIds(cards.filter((card) => this.discovered.has(card.id))),
        collectedIds: diagnosticIds(cards.filter((card) => Boolean(this.cardCollection[card.id]))),
        keyboard: 'R',
        controller: 'RT',
        hidesUndiscoveredMetadata: true,
        persisted: true,
      },
      collectionAtlas,
      itemCount: itemAll.length,
      leaderCount: leaders.length,
      enemyCount: enemyAll.length,
      detailOpen: this.detailId ?? '',
      glossaryEntry: this.activeSection === 'glossary' && this.detailId
        ? this.glossaryTerms.find((term) => term.term === this.detailId) : undefined,
      inspectionReturn: {
        detailOpen: Boolean(this.detailId),
        captured: Boolean(this.detailReturnContext),
        selectedId: this.detailReturnContext?.entryId ?? this.lastDetailReturnResult?.entryId ?? '',
        entryIndex: this.detailReturnContext?.entryIndex ?? this.entryFocusIndex,
        gridScroll: Math.round(this.detailReturnContext?.gridScroll ?? this.gridScroll),
        gridScrollTarget: Math.round(this.detailReturnContext?.gridScrollTarget ?? this.gridScrollTarget),
        section: this.detailReturnContext?.section ?? this.activeSection,
        set: this.tabs[this.detailReturnContext?.activeTab ?? this.activeTab]?.label ?? '',
        lens: this.detailReturnContext?.cardCollectionLens ?? this.cardCollectionLens,
        query: this.detailReturnContext?.cardSearchQuery ?? this.cardSearchQuery,
        sort: this.detailReturnContext?.cardSortMode ?? this.cardSortMode,
        lastRestoredExact: this.lastDetailReturnResult?.exact ?? false,
        membershipChanged: this.lastDetailReturnResult?.membershipChanged ?? false,
        oneActionOpen: true,
        restoresExactContextWhenMembershipUnchanged: true,
        keyboard: { open: controlBindingLabel('confirm'), close: `${controlBindingLabel('confirm')} / ${controlBindingLabel('back')}` },
        controller: { open: 'A', close: 'A / B' },
        pointer: { open: 'Card', close: 'Close / backdrop' },
      },
      gridVirtualization: {
        enabled: true,
        sourceEntryCount: cardMode ? cards.length : undefined,
        renderedEntryCount: cardMode
          ? this.gridLayer?.list.filter((entry) => entry.name === 'codex-card-tile').length ?? 0
          : undefined,
        offscreenEntriesSkipped: cardMode
          ? Math.max(
            0,
            cards.length - (this.gridLayer?.list.filter((entry) => entry.name === 'codex-card-tile').length ?? 0),
          )
          : undefined,
        overscanRows: 2,
        artQueueScopedToVisibleRows: true,
        scrollMovesExistingLayerBetweenRenders: true,
        rerenderDistance: Math.max(128, this.gridRenderCellH * 1.5),
        placeholderStrategy: 'card identity and family remain visible while art streams',
        diagnosticIdListLimit: CODEX_DIAGNOSTIC_ID_LIMIT,
      },
      codexFocus: this.codexFocusState(),
      cardCollection: activeCardCollection,
      cardDiscovery: activeCardDiscovery,
      bossDossier: this.activeSection === 'enemies' && this.detailId
        ? (() => {
          const enemy = enemyAll.find((candidate) => candidate.id === this.detailId);
          if (enemy?.typeHint !== 'Boss') return undefined;
          const { observed, total } = this.codexBossView(enemy);
          return { enemyId: enemy.id, observed, total };
        })()
        : undefined,
      codexDossierFrame: {
        loaded: this.textures.exists(uiIconAssets['codex-dossier-frame'].key),
        rendered: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-dossier-frame'].key) > 0,
        count: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-dossier-frame'].key)
      },
      codexEntryFrame: {
        loaded: this.textures.exists(uiIconAssets['codex-entry-frame'].key),
        rendered: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-entry-frame'].key) > 0,
        count: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-entry-frame'].key)
      },
      codexArtPreviewFrame: {
        loaded: this.textures.exists(uiIconAssets['codex-art-preview-frame'].key),
        rendered: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-art-preview-frame'].key) > 0,
        count: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-art-preview-frame'].key)
      },
      codexBackCommandFrame: {
        loaded: this.textures.exists(uiIconAssets['codex-back-command-frame'].key),
        rendered: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-back-command-frame'].key) > 0,
        count: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-back-command-frame'].key)
      },
      codexTabFrame: {
        loaded: this.textures.exists(uiIconAssets['codex-tab-frame'].key),
        rendered: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-tab-frame'].key) > 0,
        count: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-tab-frame'].key)
      },
      codexCloseCommandFrame: {
        loaded: this.textures.exists(uiIconAssets['codex-close-command-frame'].key),
        rendered: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-close-command-frame'].key) > 0,
        count: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-close-command-frame'].key)
      },
      codexScrollCueFrame: {
        loaded: this.textures.exists(uiIconAssets['codex-scroll-cue-frame'].key),
        rendered: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-scroll-cue-frame'].key) > 0,
        count: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-scroll-cue-frame'].key)
      },
      codexGridScrollCueFrame: {
        loaded: this.textures.exists(uiIconAssets['codex-grid-scroll-cue-frame'].key),
        rendered: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-grid-scroll-cue-frame'].key) > 0,
        count: countTextureInGameObjects(this.root?.list ?? [], uiIconAssets['codex-grid-scroll-cue-frame'].key)
      },
      glossaryTerms: this.activeSection === 'glossary'
        ? glossaryTerms.map((term) => term.term)
        : undefined,
    });

    // 1) Scrollable grid. Drawn FIRST so the
    //    header/footer curtains below can hide anything scrolled out of view
    //    (WebGL doesn't support geometry masks, so we clip with opaque strips).
    const glossaryMode = this.activeSection === 'glossary';
    const { cols, cellW, cellH } = this.codexGridShape();
    const gridLeft = (GAME_WIDTH - cols * cellW) / 2;
    const rows = Math.ceil((cardMode ? cards.length : itemMode ? items.length : leaderMode ? leaders.length : glossaryMode ? glossaryTerms.length : enemies.length) / cols);
    this.gridMaxScroll = Math.max(0, rows * cellH - (bottom - top) + (cardMode ? -4 : 12));
    this.gridScrollTarget = clamp(this.gridScrollTarget, 0, this.gridMaxScroll);
    this.gridScroll = clamp(this.gridScroll, 0, this.gridMaxScroll);

    const gridOverscan = cellH * 2;
    const grid = retainedGrid ?? this.add.container(0, -this.gridScroll);
    grid.setY(-this.gridScroll);
    this.gridLayer = grid;
    this.gridRenderScroll = this.gridScroll;
    this.gridRenderCellH = cellH;
    if (retainedGrid) {
      for (const entry of grid.list) {
        if (!(entry instanceof Phaser.GameObjects.Container) || entry.name !== 'codex-card-tile') continue;
        const card = cardLibrary[entry.getData('cardId')];
        const hit = entry.getByName('codex-card-entry-hit') as Phaser.GameObjects.Rectangle;
        if (card && hit) this.renderThumbArtwork(entry, card, hit.x, hit.y + 11);
      }
    } else if (cardMode) {
      const searchEmpty = cardSearchActive && cardSearchMatches.length === 0;
      const lensEmpty = cardSearchMatches.length > 0 && cards.length === 0;
      if (favoriteView && cardTabCards.length === 0) this.renderFavoriteEmptyState(grid, top, bottom);
      else if (targetView && cardTabCards.length === 0) this.renderHuntListEmptyState(grid, top, bottom);
      else if (searchEmpty) this.renderCardSearchEmptyState(grid, top, bottom);
      else if (lensEmpty) this.renderCardCollectionLensEmptyState(grid, top, bottom, activeLens.label);
      cards.forEach((card, i) => {
        const cx = gridLeft + (i % cols) * cellW + cellW / 2;
        const cy = top + Math.floor(i / cols) * cellH + cellH / 2;
        // Cull rows fully outside the viewport (cheap + avoids drawing offscreen).
        if (cy - this.gridScroll < top - gridOverscan || cy - this.gridScroll > bottom + gridOverscan) return;
        this.renderThumb(grid, card, cx, cy);
      });
    } else if (itemMode) {
      items.forEach((item, i) => {
        const cx = gridLeft + (i % cols) * cellW + cellW / 2;
        const cy = top + Math.floor(i / cols) * cellH + cellH / 2;
        if (cy - this.gridScroll < top - gridOverscan || cy - this.gridScroll > bottom + gridOverscan) return;
        if (item.kind === 'waymark') this.renderWaymarkThumb(grid, item.mark, cx, cy);
        else this.renderSupplyThumb(grid, item.supply, cx, cy);
      });
    } else if (leaderMode) {
      leaders.forEach((leader, i) => {
        const cx = gridLeft + (i % cols) * cellW + cellW / 2;
        const cy = top + Math.floor(i / cols) * cellH + cellH / 2;
        if (cy - this.gridScroll < top - gridOverscan || cy - this.gridScroll > bottom + gridOverscan) return;
        this.renderLeaderThumb(grid, leader, cx, cy);
      });
    } else if (glossaryMode) {
      glossaryTerms.forEach((term, i) => {
        const cx = gridLeft + (i % cols) * cellW + cellW / 2;
        const cy = top + Math.floor(i / cols) * cellH + cellH / 2;
        if (cy - this.gridScroll < top - gridOverscan || cy - this.gridScroll > bottom + gridOverscan) return;
        this.renderGlossaryEntry(grid, term, cx, cy, cellW - 24, cellH - 16);
      });
    } else {
      enemies.forEach((enemy, i) => {
        const cx = gridLeft + (i % cols) * cellW + cellW / 2;
        const cy = top + Math.floor(i / cols) * cellH + cellH / 2;
        if (cy - this.gridScroll < top - gridOverscan || cy - this.gridScroll > bottom + gridOverscan) return;
        this.renderEnemyThumb(grid, enemy, cx, cy);
      });
    }
    this.root.add(grid);

    // 2) Curtains hide grid overflow above/below the viewport. While more rows
    //    remain, a short ink fade lets the partial next row recede into the
    //    command rail instead of ending on a hard crop.
    if (this.gridScroll < this.gridMaxScroll - 0.5) {
      const fadeStepH = CodexScene.GRID_BOTTOM_FADE_HEIGHT / CodexScene.GRID_BOTTOM_FADE_STEPS;
      for (let step = 0; step < CodexScene.GRID_BOTTOM_FADE_STEPS; step += 1) {
        const progress = (step + 1) / CodexScene.GRID_BOTTOM_FADE_STEPS;
        const alpha = 0.04 + progress * progress * 0.86;
        const strip = this.add.rectangle(
          GAME_WIDTH / 2,
          bottom - CodexScene.GRID_BOTTOM_FADE_HEIGHT + fadeStepH * (step + 0.5),
          GAME_WIDTH,
          fadeStepH,
          0x070a11,
          alpha,
        )
          .setName('codex-grid-bottom-fade-strip')
          .setData('step', step)
          .setData('progress', progress)
          .setData('fadeAlpha', alpha)
          .setData('gridBottom', bottom);
        this.root.add(strip);
      }
    }
    if (this.gridScroll > 0.5) {
      const fadeStepH = CodexScene.GRID_BOTTOM_FADE_HEIGHT / CodexScene.GRID_BOTTOM_FADE_STEPS;
      for (let step = 0; step < CodexScene.GRID_BOTTOM_FADE_STEPS; step += 1) {
        const progress = (step + 1) / CodexScene.GRID_BOTTOM_FADE_STEPS;
        const alpha = 0.9 - progress * progress * 0.84;
        const strip = this.add.rectangle(
          GAME_WIDTH / 2,
          top + fadeStepH * (step + 0.5),
          GAME_WIDTH,
          fadeStepH,
          0x070a11,
          alpha,
        )
          .setName('codex-grid-top-fade-strip')
          .setData('step', step)
          .setData('progress', progress)
          .setData('fadeAlpha', alpha)
          .setData('gridTop', top);
        this.root.add(strip);
      }
    }
    this.root.add(this.add.rectangle(GAME_WIDTH / 2, top / 2, GAME_WIDTH, top, 0x070a11, 1));
    this.root.add(this.add.rectangle(GAME_WIDTH / 2, (bottom + GAME_HEIGHT) / 2, GAME_WIDTH, GAME_HEIGHT - bottom, 0x070a11, 1));

    // 3) Header (title / counter / Back / tabs) on top of the curtain.
    const headerH = itemMode
      ? 188
      : cardMode ? this.currentGridTop() : 156;
    this.root.add(this.add.rectangle(GAME_WIDTH / 2, headerH / 2, GAME_WIDTH, headerH, 0x08111e, 0.96));
    this.root.add(this.add.rectangle(GAME_WIDTH / 2, headerH - 6, GAME_WIDTH - 80, 2, 0x1b2c3e, 0.82));
    this.root.add(this.add.text(40, 12, 'Codex', { fontFamily: TOKEN_DISPLAY_FONT, fontSize: '28px', fontStyle: UI_BOLD, color: UI_GOLD }).setResolution(2));
    const subtitle = cardMode
      ? favoriteView
        ? `${cardTabCards.length} favorite card${cardTabCards.length === 1 ? '' : 's'} / ${found} discovered${activeLens.id === 'all' ? '' : ` / ${activeLens.label} lens: ${cards.length}`}`
        : targetView
          ? `${cardTabCards.length}/${COLLECTION_TARGET_LIMIT} active hunts / ${targetMilestones} completed${activeLens.id === 'all' ? '' : ` / ${activeLens.label} lens: ${cards.length}`}`
          : activeLens.id === 'all'
            ? `${collectedIds.length} collected / ${found} discovered / ${all.length} total`
            : `${activeLens.label} lens: ${cards.length}/${cardTabCards.length} in ${this.tabs[this.activeTab]?.label ?? 'Cards'} / ${collectedIds.length} collected`
      : itemMode
        ? `${itemAll.length} items (${waymarkAll.length} Waymarks / ${supplyAll.length} Supplies)`
        : glossaryMode
          ? (() => {
            const tiers = this.codexData?.glossaryTierCounts();
            return tiers ? `${glossaryTerms.length} keywords · ${tiers.core} core · ${tiers.intermediate} intermediate · ${tiers.advanced} advanced`
              : `${glossaryTerms.length} keywords`;
          })()
          : leaderMode
            ? `${flockLeaders.filter((leader) => isLeaderUnlocked(loadAccount(), leader.id)).length} / ${flockLeaders.length} Flock Leaders rallied`
            : this.codexDataPending()
            ? `${encounterEnemyCount} enemies`
            : `${enemyAll.length} enemies · ${encounterEnemyCount} appear in flights`;
    if (!cardMode && !itemMode) {
      const summary = this.add.text(42, 66, subtitle,
        { fontFamily: UI_FONT, fontSize: '18px', color: UI_MUTED }).setResolution(2).setName('codex-section-summary');
      // Enemies have a tab row here: the count takes its free right-hand end.
      if (this.activeSection === 'enemies') summary.setPosition(GAME_WIDTH - 51, 107).setOrigin(1, 0);
      this.root.add(summary);
    }
    const codexStatus = this.codexDataFailed
      ? 'Extended Codex notes unavailable'
      : this.codexDataPending()
        ? 'Loading extended Codex notes...'
        : '';
    if (codexStatus && !cardMode) {
      this.codexPreviewText(this.root, codexStatus, 600, 68, 640, 22, 14,
        this.codexDataFailed ? '#ff9b6a' : '#8df4ff', 'codex-section-status');
    }

    const backX = CODEX_BACK_X;
    const backHit = quietButton(this, { x: backX, y: CODEX_NAV_Y, width: 132,
      label: this.returnScene === 'RouteScene' ? 'Route' : 'Back', name: 'codex-back-hit',
      focused: this.focusZone === 'back', onActivate: () => { playUiSound('close'); this.returnToOrigin(); } });
    this.root.add([backHit, backHit.getData('labelObject')]);
    renderAudioToggleControl(this, (obj) => this.root.add(obj), CODEX_BACK_X - 103, CODEX_NAV_Y);
    if (cardMode) {
      this.renderCardSearchControl();
      this.renderCollectionTool(1184, 112, 'Collection', this.collectionToolsOpen ? 'Less −' : 'Tools +',
        'codex-tools', this.focusZone === 'tools' || this.collectionToolsOpen)
        .on('pointerdown', () => this.toggleCollectionTools());
      if (this.collectionToolsOpen) this.renderCardCollectionLensControl();
      else this.codexPreviewText(this.root, subtitle, 316, 81, 790, 30, 18,
        UI_SOFT, 'codex-browse-summary');
      if (this.collectionToolsOpen && !this.detailId && this.newlyAcquiredCards.size > 0) {
        this.renderClearNewCardsControl();
      }
    }

    const sectionMeta: Record<CodexSection, string> = {
      cards: `${found}/${all.length}`,
      items: `${itemAll.length}`,
      glossary: `${glossaryTerms.length}`,
      leaders: `${flockLeaders.filter((leader) => isLeaderUnlocked(loadAccount(), leader.id)).length}/${flockLeaders.length}`,
      enemies: `${enemyAll.length}`,
    };
    const sectionAccent: Record<CodexSection, number> = {
      cards: 0x7ab8d6,
      items: 0xc9a6ff,
      glossary: 0x8df4ff,
      leaders: 0xe8c24a,
      enemies: 0xff9b6a,
    };
    this.sections.forEach(({ id: section, label }, i) => {
      const tx = CODEX_SECTION_X + i * CODEX_SECTION_STEP;
      const active = section === this.activeSection;
      this.renderCodexTab(tx, CODEX_NAV_Y, 164, 52, label, sectionMeta[section], active, sectionAccent[section], () => {
        this.focusZone = 'sections';
        playUiSound('confirm');
        this.setActiveSection(i);
        this.renderAll();
      }, 18);
    });

    if (cardMode) {
      this.tabs.forEach((tab, i) => {
        const tx = CodexScene.CARD_TAB_START_X + i * CodexScene.CARD_TAB_STEP;
        const active = i === this.activeTab;
        const tabCards = this.allCards().filter(tab.match);
        const got = tabCards.filter((c) => this.discovered.has(c.id)).length;
        const sampleCard = tabCards[0];
        const accent = tab.view === 'favorites'
          ? UI_FIELD.gold
          : tab.view === 'targets'
            ? 0xff9b6a
            : sampleCard ? this.cardAccent(sampleCard) : 0x7ab8d6;
        const meta = tab.view === 'targets'
          ? `${tabCards.length}/${COLLECTION_TARGET_LIMIT}`
          : tab.view === 'favorites'
            ? `${tabCards.length}`
            : `${got}/${tabCards.length}`;
        this.renderCodexTab(tx, CARD_TAB_Y, CodexScene.CARD_TAB_WIDTH, 48, tab.label, meta, active, accent, () => {
          this.focusZone = 'primaryTabs';
          playUiSound('confirm');
          this.setActivePrimaryTab(i);
          this.renderAll();
        }, 14);
      });
      if (activeCardCollection && this.collectionToolsOpen) {
        const activeCards = this.allCards().filter(this.tabs[this.activeTab].match);
        this.renderCollectionAtlasRail(
          activeCardCollection,
          activeCards[0] ? this.cardAccent(activeCards[0]) : 0x7ab8d6,
        );
      }
      if (!this.detailId && this.activeCardFilterChips().length > 0) {
        this.renderActiveCardFilters();
      }
    } else if (itemMode) {
      this.itemTypeTabs.forEach((tab, i) => {
        const tx = 112 + i * 132;
        const active = i === this.activeItemTypeTab;
        const tabItems = this.allCodexItems().filter(tab.match);
        const accent = tab.label === 'Supplies' ? 0xffb86b : tab.label === 'Waymarks' ? 0xc9a6ff : 0xd8a840;
        this.renderCodexTab(tx, 102, 120, 32, tab.label, `${tabItems.length}`, active, accent, () => {
          this.focusZone = 'primaryTabs';
          playUiSound('confirm');
          this.setActivePrimaryTab(i);
          this.renderAll();
        }, 11);
      });
      const contextTabs = this.currentItemFilterTabs();
      const typeDef = this.activeItemTypeDef();
      const typeItems = this.allCodexItems().filter(typeDef.match);
      contextTabs.forEach((tab, i) => {
        const tx = 102 + i * 108;
        const active = i === this.activeItemFilterTab;
        const tabItems = typeItems.filter(tab.match);
        const accent = tabItems[0]
          ? tabItems[0].kind === 'waymark' ? this.waymarkAccent(tabItems[0].mark) : this.supplyAccent(tabItems[0].supply)
          : typeDef.label === 'Supplies' ? 0xffb86b : 0xc9a6ff;
        this.renderCodexTab(tx, 160, 100, 30, tab.label, `${tabItems.length}`, active, accent, () => {
          this.focusZone = 'secondaryTabs';
          playUiSound('confirm');
          this.setActiveSecondaryTab(i);
          this.renderAll();
        }, 10);
      });
    } else if (!leaderMode && !glossaryMode) {
      this.enemyTabs.forEach((tab, i) => {
        const tx = 122 + i * 150;
        const active = i === this.activeEnemyTab;
        const tabEnemies = this.allCodexEnemies().filter(tab.match);
        const accent = tabEnemies[0] ? this.enemyAccent(tabEnemies[0]) : 0x7ab8d6;
        this.renderCodexTab(tx, 116, 140, 40, tab.label, `${tabEnemies.length}`, active, accent, () => {
          this.focusZone = 'primaryTabs';
          playUiSound('confirm');
          this.setActivePrimaryTab(i);
          this.renderAll();
        }, 13);
      });
    }

    if (this.gridMaxScroll > 0) {
      this.renderCodexGridScrollCue(GAME_WIDTH - 88, bottom + 19, this.gridScroll >= this.gridMaxScroll);
    }

    if (this.detailId) {
      if (this.activeSection === 'items') {
        if (alphaSupplyLibrary.has(this.detailId)) this.renderSupplyDetail(this.detailId);
        else this.renderWaymarkDetail(this.detailId);
      }
      else if (this.activeSection === 'leaders') this.renderLeaderDetail(this.detailId);
      else if (this.activeSection === 'enemies') this.renderEnemyDetail(this.detailId);
      else if (this.activeSection === 'glossary') this.renderGlossaryDetail(this.detailId);
      else this.renderDetail(this.detailId);
    }
    if (this.collectionAtlasOpen) this.renderCollectionAtlas();
    if (this.savedCollectionViewsOpen) this.renderSavedCollectionViews();
    this.renderCodexFocusRing();
    this.renderCodexInputHint();
  }

  private hexColor(color: number) {
    return `#${color.toString(16).padStart(6, '0')}`;
  }


  private addCodexChip(
    layer: Phaser.GameObjects.Container,
    x: number,
    y: number,
    w: number,
    label: string,
    accent: number,
    active = false,
  ) {
    const chip = this.add.rectangle(x, y, w, 22, active ? 0x1d3047 : 0x08111e, active ? 0.98 : 0.9)
      .setStrokeStyle(1, accent, active ? 0.95 : 0.68);
    layer.add(chip);
    layer.add(this.add.text(x, y, label, {
      fontFamily: UI_FONT,
      fontSize: '10px',
      fontStyle: UI_BOLD,
      color: active ? '#ffe1a3' : '#aebed0',
      align: 'center',
      fixedWidth: w - 8,
    }).setResolution(2).setOrigin(0.5));
  }

  private addCodexTagRow(
    layer: Phaser.GameObjects.Container,
    x: number,
    y: number,
    tags: string[],
    accent: number,
    maxWidth: number,
    active = false,
  ) {
    let cursor = x;
    tags.slice(0, 4).forEach((tag) => {
      const w = clamp(tag.length * 7 + 24, 72, 138);
      if (cursor + w > x + maxWidth) return;
      this.addCodexChip(layer, cursor + w / 2, y, w, tag, accent, active);
      cursor += w + 8;
    });
  }

  private renderReaderFade(x: number, width: number, viewTop: number, viewBottom: number) {
    if (this.detailMaxScroll <= 0) return;
    const fade = this.add.graphics(), ink = 0x0c1420;
    if ('fillGradientStyle' in fade) {
      if (this.detailScroll > 0) fade.fillGradientStyle(ink, ink, ink, ink, 1, 1, 0, 0).fillRect(x - 6, viewTop, width + 12, 22);
      if (this.detailScroll < this.detailMaxScroll - 1) fade.fillGradientStyle(ink, ink, ink, ink, 0, 0, 1, 1).fillRect(x - 6, viewBottom - 28, width + 12, 28);
    }
    this.root.add(fade);
  }

  private renderCodexCloseControl(x: number, y: number, onClick: () => void) {
    this.detailClosePoint = { x, y };
    const hit = quietButton(this, { x, y, width: 80, label: 'Back',
      name: 'codex-detail-close-hit', kind: 'secondary', focused: this.overlayAction === 'codex-detail-close-hit', onActivate: onClick });
    this.root.add([hit, hit.getData('labelObject')]);
  }
  private renderCollectionAtlasRail(progress: CollectionProgress, accent: number) {
    const hit = this.renderCollectionTool(CARD_ATLAS_X, CARD_ATLAS_WIDTH, 'Collection Atlas',
      `${progress.owned}/${progress.total} collected`, 'codex-card-collection-atlas',
      this.focusZone === 'progress', accent);
    this.root.getByName('codex-card-collection-atlas-control')?.setName('codex-card-collection-rail');
    hit.setData('owned', progress.owned).setData('total', progress.total);
    hit.on('pointerdown', () => {
      this.focusZone = 'progress';
      queueMicrotask(() => this.openCollectionAtlas());
    });
  }

  private collectionDialogText(
    text: string, x: number, y: number, width: number, size: number,
    name: string, color = UI_BODY,
  ) {
    const label = this.add.text(x, y, text, {
      fontFamily: UI_FONT, fontSize: size + 'px', color,
      wordWrap: { width }, lineSpacing: 2,
    }).setResolution(2).setName(name);
    this.root.add(label);
    return label;
  }

  private renderCollectionAtlas() {
    const atlas = this.collectionAtlasSnapshot();
    const text = (value: string, x: number, y: number, width: number, size: number, name: string, color = UI_BODY) =>
      this.collectionDialogText(value, x, y, width, size, 'codex-atlas-' + name, color);
    const scrim = this.add.rectangle(640, 360, 1280, 720, 0x02050a, 0.92)
      .setInteractive().setName('codex-collection-atlas-scrim');
    scrim.on('pointerdown', () => this.closeCollectionAtlas());
    this.root.add(scrim);
    this.root.add(this.add.rectangle(640, 352, 1200, 676, 0x09131f, 1)
      .setRounded(10).setStrokeStyle(1.4, 0xc9b079, 0.68).setInteractive().setName('codex-collection-atlas-panel'));
    const atlasTrim = this.add.graphics().setName('codex-collection-atlas-trim');
    if ('fillGradientStyle' in atlasTrim) {
      atlasTrim.fillGradientStyle(0x1a3247, 0x1a3247, 0x09131f, 0x09131f, 0.38, 0.38, 0, 0).fillRect(42, 16, 1196, 108);
    }
    atlasTrim.fillStyle(0xd8bc77, 0.78).fillRect(64, 22, 1152, 2);
    for (const [cx0, cy0, sx, sy] of [[52, 26, 1, 1], [1228, 26, -1, 1], [52, 678, 1, -1], [1228, 678, -1, -1]] as const) {
      atlasTrim.lineStyle(1.6, 0xffe29a, 0.75).lineBetween(cx0, cy0, cx0 + sx * 16, cy0).lineBetween(cx0, cy0, cx0, cy0 + sy * 16);
    }
    this.root.add(atlasTrim);
    text('Collection Atlas', 64, 45, 900, 30, 'title', UI_GOLD).setFontFamily(TOKEN_DISPLAY_FONT).setFontStyle(UI_BOLD);
    text('A permanent record of cards brought home from your flights.', 64, 86, 1060, 18, 'intro', UI_SOFT);
    text(atlas.overall.owned + ' collected  ·  ' + atlas.overall.discovered + ' encountered  ·  ' + atlas.overall.total + ' total',
      64, 123, 850, 22, 'totals', '#dffbff');
    text(atlas.overall.stage, 1216, 125, 280, 18, 'stage', UI_GOLD).setOrigin(1, 0);
    this.root.add(this.add.rectangle(64, 157, 1152, 5, 0x1d2e3d, 1).setOrigin(0, 0.5));
    if (atlas.overall.discovered > atlas.overall.owned) this.root.add(this.add.rectangle(64, 157,
      1152 * atlas.overall.discovered / Math.max(1, atlas.overall.total), 5, 0x5ca8c2, 0.5).setOrigin(0, 0.5));
    if (atlas.overall.owned > 0) this.root.add(this.add.rectangle(64, 157,
      1152 * atlas.overall.owned / Math.max(1, atlas.overall.total), 5, UI_FIELD.gold, 1).setOrigin(0, 0.5));
    this.renderCodexCloseControl(1176, 66, () => this.closeCollectionAtlas());

    const famColors: Record<string, number> = {
      major: 0xe8b830, aviary: 0xe8c24a, plumes: 0xff9d4d, quills: 0xc9a6ff, basins: 0x6fd0e6, nests: 0x8fd6a0, snags: 0xff7a6e,
    };
    text('Sets · collected / total', 64, 160, 552, 18, 'sets-heading', UI_CYAN);
    atlas.families.forEach((family, index) => {
      const y = ATLAS_ROW_Y + index * ATLAS_ROW_STEP;
      const selected = index === atlas.selectedIndex;
      const fCol = famColors[family.id] ?? UI_FIELD.cyan;
      const row = this.add.rectangle(ATLAS_ROW_X, y, ATLAS_ROW_WIDTH, 58, selected ? 0x173148 : 0x0b1826, 1)
        .setRounded(6).setStrokeStyle(1, selected ? 0x8df4ff : fCol, selected ? 0.85 : 0.28);
      this.root.add(row);
      const barTrack = this.add.graphics();
      barTrack.fillStyle(fCol, selected ? 0.95 : 0.72).fillRoundedRect(65, y - 27, 4, 54, 2);
      barTrack.fillStyle(fCol, 0.9).fillPoints([
        new Phaser.Math.Vector2(76, y - 14 - 4), new Phaser.Math.Vector2(76 + 4, y - 14),
        new Phaser.Math.Vector2(76, y - 14 + 4), new Phaser.Math.Vector2(76 - 4, y - 14),
      ], true);
      barTrack.fillStyle(0x06101a, 0.9).fillRoundedRect(88, y + 23, 508, 3.5, 1.5);
      if (family.discovered > 0) {
        barTrack.fillStyle(0x64b8d0, 0.45).fillRoundedRect(88, y + 23, Math.max(4, 508 * (family.discovered / Math.max(1, family.total))), 3.5, 1.5);
      }
      if (family.owned > 0) {
        barTrack.fillStyle(fCol, 0.95).fillRoundedRect(88, y + 23, Math.max(4, 508 * (family.owned / Math.max(1, family.total))), 3.5, 1.5);
      }
      this.root.add(barTrack);
      const hit = this.add.rectangle(ATLAS_ROW_X, y, ATLAS_ROW_WIDTH, 58, 0, 0.001)
        .setInteractive({ useHandCursor: true }).setName('codex-collection-atlas-family-hit')
        .setData('family', family.id).setData('index', index);
      hit.on('pointerover', () => row.setFillStyle(0x173148, 1));
      hit.on('pointerout', () => row.setFillStyle(selected ? 0x173148 : 0x0b1826, 1));
      hit.on('pointerdown', () => this.selectCollectionAtlasFamily(index));
      this.root.add(hit);
      text(family.name, 88, y - 25, 394, 22, 'family-name', selected ? UI_GOLD : '#dffbff').setFontStyle(UI_BOLD);
      text(family.stage + ' · ' + family.discovered + ' encountered', 88, y + 1, 504, 18, 'family-stage', UI_SOFT);
      text(family.owned + '/' + family.total, 598, y - 24, 100, 22, 'family-count', family.complete ? UI_GOLD : '#b8e8f4').setOrigin(1, 0);
    });
    text('Permanent cards. No rotation, season, or store gate.\nMilestones grant badges, never power.',
      88, 641, 528, 18, 'availability', UI_SOFT);

    const rarColors = [0xaebec9, 0x6fd0e6, 0xf2c97d, 0xdf9eff] as const;
    text('Rarity · collected / total', 672, 183, 544, 18, 'rarity-heading', UI_CYAN);
    atlas.rarities.forEach((rarity, index) => {
      const y = 214 + index * 36, rCol = rarColors[index] ?? 0x8df4ff;
      atlasTrim.fillStyle(rCol, 0.92).fillPoints([
        new Phaser.Math.Vector2(678, y + 11 - 4.5), new Phaser.Math.Vector2(678 + 4.5, y + 11),
        new Phaser.Math.Vector2(678, y + 11 + 4.5), new Phaser.Math.Vector2(678 - 4.5, y + 11),
      ], true);
      atlasTrim.fillStyle(0x06101a, 0.9).fillRoundedRect(690, y + 27, 526, 3, 1.5);
      if (rarity.owned > 0) {
        atlasTrim.fillStyle(rCol, 0.92).fillRoundedRect(690, y + 27, Math.max(4, 526 * (rarity.owned / Math.max(1, rarity.total))), 3, 1.5);
      }
      text(rarity.name, 690, y, 150, 20, 'rarity-name', '#dffbff');
      text(rarity.stage, 856, y + 2, 240, 18, 'rarity-stage', UI_SOFT);
      text(rarity.owned + '/' + rarity.total, 1216, y, 100, 20, 'rarity-count',
        rarity.complete ? UI_GOLD : '#b8e8f4').setOrigin(1, 0);
    });
    this.root.add(this.add.rectangle(944, 359, 544, 1, 0x29404f, 1));
    const missing = atlas.selectedMissing;
    text(missing.count > 0 ? atlas.selectedFamily.name + ' · ' + missing.count + ' still to collect'
      : atlas.selectedFamily.name + ' · set complete', 672, 374, 544, 20, 'missing-title', UI_CYAN);
    const pathLabels: Record<string, string> = {
      starter_flock: 'Starter', combat_reward: 'Fights', route_reward: 'Route', market: 'Market', snag: 'Snags',
    };
    text(missing.count > 0 ? missing.paths.map(path => (pathLabels[path.id] ?? path.name) + ' ' + path.count).join(' · ')
      : 'Every card on this shelf has a permanent collection record.',
    672, 406, 544, 18, 'missing-paths', '#dffbff');
    text('Milestones · ' + atlas.completedMilestones + '/' + atlas.milestones.length + ' earned',
      672, 464, 544, 18, 'milestones-heading', UI_CYAN);
    const featured = [...atlas.milestones.filter(m => !m.complete).slice(0, 3),
      ...atlas.milestones.filter(m => m.complete).reverse()].slice(0, 3);
    featured.forEach((milestone, index) => {
      const y = 498 + index * 60;
      const mCol = milestone.complete ? 0xf2c97d : 0x56829a;
      this.root.add(this.add.rectangle(944, y + 23, 544, 56, 0x0b1826, 1)
        .setRounded(6).setStrokeStyle(1, mCol, milestone.complete ? 0.65 : 0.28)
        .setName('codex-collection-milestone-row').setData('milestoneId', milestone.id).setData('complete', milestone.complete));
      const mTrim = this.add.graphics();
      mTrim.fillStyle(mCol, milestone.complete ? 0.95 : 0.55).fillRoundedRect(673, y - 4, 4, 54, 2);
      this.root.add(mTrim);
      text(milestone.name, 686, y, 360, 20, 'milestone-name', milestone.complete ? UI_GOLD : '#dffbff');
      text(milestone.complete ? 'Earned' : milestone.current + '/' + milestone.target, 1206, y, 100, 20,
        'milestone-count', milestone.complete ? UI_GOLD : '#b8e8f4').setOrigin(1, 0);
      text(milestone.complete ? milestone.reward : milestone.description, 686, y + 25, 520, 18,
        'milestone-description', UI_SOFT);
    });
  }

  private codexFocusGeometry(): CodexFocusGeometry | undefined {
    this.normalizeCodexFocus();
    if (this.overlayAction && (this.savedCollectionViewsOpen || this.collectionAtlasOpen || this.detailId) && !this.cardJournalInput) {
      const hit = this.root.getByName(this.overlayAction) as Phaser.GameObjects.Rectangle | undefined;
      if (hit) {
        const b = hit.getBounds();
        if (this.overlayAction === 'codex-card-journal-hit') {
          const top = Math.max(100, b.top), bottom = Math.min(574, b.bottom);
          if (bottom <= top) return;
          return { x: b.centerX, y: (top + bottom) / 2, width: b.width, height: bottom - top };
        }
        return { x: b.centerX, y: b.centerY, width: b.width, height: b.height };
      }
    }
    if (this.focusZone === 'tools') return { x: 1184, y: CARD_SEARCH_Y, width: 112, height: MIN_SUPPORTED_TOUCH_TARGET };
    if (this.focusZone === 'savedViewsOverlay') {
      return this.savedCollectionViews.length > 0
        ? {
          x: 640,
          y: SAVED_VIEW_ROW_Y + this.savedCollectionViewIndex * SAVED_VIEW_ROW_STEP,
          width: SAVED_VIEW_ROW_WIDTH,
          height: SAVED_VIEW_ROW_HEIGHT,
        }
        : {
          x: SAVED_VIEW_SAVE_X,
          y: SAVED_VIEW_SAVE_Y,
          width: 210,
          height: MIN_SUPPORTED_TOUCH_TARGET,
        };
    }
    if (this.focusZone === 'progressOverlay') {
      return {
        x: ATLAS_ROW_X,
        y: ATLAS_ROW_Y + this.collectionAtlasFamilyIndex * ATLAS_ROW_STEP,
        width: ATLAS_ROW_WIDTH,
        height: MIN_SUPPORTED_TOUCH_TARGET,
      };
    }
    if (this.focusZone === 'entries') return this.entryFocusGeometry();
    if (this.focusZone === 'back') return { x: CODEX_BACK_X, y: CODEX_NAV_Y, width: 140, height: MIN_SUPPORTED_TOUCH_TARGET };
    if (this.focusZone === 'detail') {
      const point = this.detailClosePoint ?? { x: GAME_WIDTH - 206, y: 74 };
      return { x: point.x, y: point.y, width: MIN_SUPPORTED_TOUCH_TARGET, height: MIN_SUPPORTED_TOUCH_TARGET };
    }
    if (this.focusZone === 'sections') {
      const index = Math.max(0, this.sections.findIndex((section) => section.id === this.activeSection));
      return { x: CODEX_SECTION_X + index * CODEX_SECTION_STEP, y: CODEX_NAV_Y, width: 168, height: MIN_SUPPORTED_TOUCH_TARGET };
    }
    if (this.focusZone === 'search') {
      return {
        x: CARD_SEARCH_ACTION_X,
        y: CARD_SEARCH_Y,
        width: CARD_SEARCH_ACTION_WIDTH + 4,
        height: MIN_SUPPORTED_TOUCH_TARGET,
      };
    }
    if (this.focusZone === 'sort') {
      return {
        x: CARD_SORT_X,
        y: CARD_SEARCH_Y,
        width: CARD_SORT_WIDTH + 4,
        height: MIN_SUPPORTED_TOUCH_TARGET,
      };
    }
    if (this.focusZone === 'savedViews') {
      return {
        x: CARD_VIEWS_X,
        y: CARD_SEARCH_Y,
        width: CARD_VIEWS_WIDTH,
        height: MIN_SUPPORTED_TOUCH_TARGET,
      };
    }
    if (this.focusZone === 'newCards') {
      return {
        x: CARD_NEW_X,
        y: CARD_SEARCH_Y,
        width: CARD_NEW_WIDTH,
        height: MIN_SUPPORTED_TOUCH_TARGET,
      };
    }
    if (this.focusZone === 'progress') {
      return {
        x: CARD_ATLAS_X,
        y: CARD_SEARCH_Y,
        width: CARD_ATLAS_WIDTH,
        height: MIN_SUPPORTED_TOUCH_TARGET,
      };
    }
    if (this.focusZone === 'primaryTabs') {
      const index = this.activePrimaryTabIndex();
      if (this.activeSection === 'cards') {
        return {
          x: CodexScene.CARD_TAB_START_X + index * CodexScene.CARD_TAB_STEP,
          y: CARD_TAB_Y,
          width: CodexScene.CARD_TAB_WIDTH,
          height: MIN_SUPPORTED_TOUCH_TARGET,
        };
      }
      if (this.activeSection === 'items') return { x: 72 + index * 132, y: 102, width: 126, height: MIN_SUPPORTED_TOUCH_TARGET };
      return { x: 72 + index * 150, y: 116, width: 146, height: MIN_SUPPORTED_TOUCH_TARGET };
    }
    if (this.focusZone === 'secondaryTabs') {
      if (this.activeSection === 'cards') {
        return { x: CARD_LENS_X, y: CARD_SEARCH_Y, width: CARD_LENS_WIDTH, height: MIN_SUPPORTED_TOUCH_TARGET };
      }
      return { x: 62 + this.activeItemFilterTab * 108, y: 160, width: 106, height: MIN_SUPPORTED_TOUCH_TARGET };
    }
    if (this.focusZone === 'activeFilters') {
      const chip = this.activeCardFilterChips()[this.activeCardFilterIndex];
      return chip
        ? { x: chip.x, y: CARD_FILTER_CHIP_Y, width: chip.width, height: MIN_SUPPORTED_TOUCH_TARGET }
        : undefined;
    }
    return undefined;
  }

  private renderCodexFocusRing() {
    const geometry = this.codexFocusGeometry();
    if (!geometry) return;
    const state = this.codexFocusState();
    const accent = this.focusZone === 'back' || this.focusZone === 'detail' ? UI_FIELD.gold : UI_FIELD.cyan;
    this.focusRing = this.add.rectangle(geometry.x, geometry.y, geometry.width, geometry.height, 0x06151b, 0.04)
      .setStrokeStyle(3, accent, 0.98)
      .setName('codex-focus-ring')
      .setData('zone', state.zone)
      .setData('index', state.index)
      .setData('label', state.label);
    this.root.add(this.focusRing);
  }

  private renderCodexInputHint() {
    const detail = Boolean(this.detailId);
    const readOnlyDetail = detail && this.activeSection !== 'cards';
    const label = this.savedCollectionViewsOpen
      ? this.savedCollectionViews.length > 0
        ? `↑ / ↓: Choose view · Tab / D-pad ← →: Actions · ${controlBindingLabel('confirm')} / A: Choose · ${controlBindingLabel('back')} / B: Back`
        : 'Tab / D-pad ← →: Actions · Save current to keep this combination for later'
      : this.collectionAtlasOpen
      ? `Up / Down: Browse sets   |   Tab: Actions   |   ${controlBindingLabel('confirm')}: Select   |   ${controlBindingLabel('back')}: Close atlas`
      : readOnlyDetail
      ? `Up / Down: Scroll   |   ${controlBindingLabel('confirm')} / ${controlBindingLabel('back')}: Close`
      : detail
      ? `↑ / ↓: Read · Tab / ← →: Actions · ${controlBindingLabel('confirm')} / A: Choose · J / Start: Journal · ${controlBindingLabel('back')} / B: Close`
      : this.activeSection === 'cards'
        ? `Tab: Focus · Arrows: Browse · ${controlBindingLabel('confirm')}: Open · /: Find · Tools: Sort, filters & saved views`
        : `Tab: Focus   |   ${controlBindingLabel('previous')} / ${controlBindingLabel('next')}: Navigate   |   ${controlBindingLabel('confirm')}: Select   |   ${controlBindingLabel('back')}: Back`;
    const width = this.savedCollectionViewsOpen || this.collectionAtlasOpen ? 1168 : readOnlyDetail ? 530 : detail ? 1180 : this.activeSection === 'cards' ? 1240 : 710;
    this.root.add(this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT - 13, width, 22, 0x05070c, 0.86)
      .setName('codex-input-hint-backdrop'));
    this.root.add(this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 13, label, {
      fontFamily: UI_FONT,
      fontSize: '18px',
      color: '#9fb6c4',
    }).setResolution(2).setOrigin(0.5).setName('codex-input-hint'));
  }

  private renderCodexGridScrollCue(x: number, y: number, atEnd: boolean) {
    this.root.add(this.add.rectangle(x, y, 132, 30, 0x07101c, 0.96)
      .setName('codex-grid-scroll-cue-frame'));
    this.root.add(this.add.text(x, y, atEnd ? 'Back up ↑' : 'More ↓', {
      fontFamily: UI_FONT, fontSize: '19px', color: atEnd ? '#f5d38a' : UI_SOFT, resolution: 2,
    }).setOrigin(0.5));
  }

  private renderCodexTab(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    meta: string,
    active: boolean,
    accent: number,
    onClick: () => void,
    labelSize = 13,
  ) {
    const fill = active ? 0x1d3047 : 0x0d1420;
    const surfaceH = Math.max(58, h);
    const rect = this.add.rectangle(x, y, w, surfaceH, fill, active ? 1 : 0.45)
      .setStrokeStyle(1, accent, active ? 0.7 : 0)
      .setName('codex-tab-surface').setData('active', active).setData('label', label);
    this.root.add(rect);
    const hit = this.add.rectangle(x, y, Math.max(w, MIN_SUPPORTED_TOUCH_TARGET), MIN_SUPPORTED_TOUCH_TARGET, 0x020409, 0.001)
      .setInteractive({ useHandCursor: true })
      .setName('codex-tab-hit')
      .setData('label', label);
    hit.on('pointerover', () => rect.setFillStyle(active ? 0x243954 : 0x121d2b, 1));
    hit.on('pointerout', () => rect.setFillStyle(fill, active ? 1 : 0.45));
    hit.on('pointerdown', onClick);
    this.root.add(hit);
    if (active) this.root.add(this.add.rectangle(x, y + surfaceH / 2 - 1, w - 12, 2, accent, 0.95));
    // Leave room for platform font-metric differences between label and count.
    this.root.add(fitTextExcerpt(this.add.text(x, y - 13, label, {
      fontFamily: UI_FONT,
      fontSize: `${Math.max(21, labelSize)}px`,
      fontStyle: UI_BOLD,
      color: active ? '#ffe1a3' : '#b9c8d7',
      wordWrap: { width: w - 12, useAdvancedWrap: true },
    }).setResolution(2).setOrigin(0.5).setName('codex-tab-label').setData('label', label), label, 1));
    this.root.add(this.add.text(x, y + 15, meta, {
      fontFamily: UI_FONT,
      fontSize: '18px',
      color: active ? this.hexColor(accent) : '#9aafc0',
    }).setResolution(2).setOrigin(0.5).setName('codex-tab-meta').setData('label', label));
  }

  private renderGlossaryEntry(
    layer: Phaser.GameObjects.Container,
    term: CodexGlossaryTerm,
    cx: number,
    cy: number,
    w: number,
    h: number,
  ) {
    const accent = 0x8df4ff;
    const left = cx - w / 2, top = cy - h / 2;
    const tile = this.add.container().setName('codex-glossary-tile').setData('id', term.term);
    layer.add(tile);
    const bg = this.add.rectangle(cx, cy, w, h, 0x0c1420, 1).setStrokeStyle(1, accent, 0.3)
      .setName('codex-entry-hit').setData('id', term.term).setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setFillStyle(0x142334, 1));
    bg.on('pointerout', () => bg.setFillStyle(0x0c1420, 1));
    bg.on('pointerdown', () => this.openCodexDetail(term.term));
    tile.add(bg);
    const icon = addUiIconImage(this, term.icon, left + 36, top + 32, 14);
    if (icon) tile.add(icon.setName('codex-glossary-icon').setData('term', term.term).setData('icon', term.icon));
    this.codexPreviewText(tile, term.term, left + 64, top + 16, w - 232, 28, 21, UI_GOLD, 'codex-entry-title', true);
    // Tier tells a new player which terms matter first; category stays in the reader.
    const tier = this.codexData?.GLOSSARY_TIER_LABELS[term.tier] ?? term.category;
    this.codexPreviewText(tile, tier, left + w - 164, top + 18, 144, 24, 18,
      term.tier === 'core' ? '#ffe7a8' : '#a9c5d5', 'codex-entry-meta');
    this.codexPreviewText(tile, term.summary, left + 20, top + 56, w - 40, h - 72, 18, UI_BODY, 'codex-entry-summary');
  }

  private renderGlossaryDetail(id: string) {
    const term = this.glossaryTerms.find((entry) => entry.term === id);
    if (!term) return;
    const left = 220, right = 1060, top = 80, bottom = 640;
    const tx = left + 36, wrap = right - tx - 36, viewTop = 148, viewBottom = 562;
    const close = () => this.closeCodexDetail();
    this.root.add(this.add.rectangle(640, 360, GAME_WIDTH, GAME_HEIGHT, 0x05070c, 0.84)
      .setInteractive().on('pointerdown', close));
    this.root.add(this.add.rectangle(640, 360, right - left, bottom - top, 0x0c1420, 1)
      .setInteractive().setName('codex-glossary-dossier'));
    const reader = this.add.container().setName('codex-glossary-reader');
    this.root.add(reader);
    let yy = viewTop - this.detailScroll;
    const icon = addUiIconImage(this, term.icon, tx + 24, yy + 18, 22);
    if (icon) reader.add(icon.setName('codex-glossary-detail-icon').setData('term', term.term).setData('icon', term.icon));
    const tierLabel = this.codexData?.GLOSSARY_TIER_LABELS[term.tier];
    const category = [tierLabel ? `${tierLabel} term` : '', term.category,
      term.aliases.length ? `Also called ${term.aliases.join(', ')}` : ''].filter(Boolean).join(' · ');
    for (const [value, size, color, name] of [
      [term.gloss ? `${term.term} (${term.gloss})` : term.term, 28, UI_GOLD, 'title'], [category, 19, '#a9c5d5', 'category'],
      [term.summary, 20, UI_BODY, 'summary'], [term.detail, 22, '#e4edf5', 'definition'],
    ] as const) {
      const headerOffset = name === 'title' || name === 'category' ? 64 : 0;
      const text = this.add.text(tx + headerOffset, yy, value, {
        fontFamily: UI_FONT, fontSize: `${size}px`, color, fontStyle: name === 'title' ? UI_BOLD : 'normal',
        lineSpacing: 6, wordWrap: { width: wrap - headerOffset, useAdvancedWrap: true },
      }).setResolution(2).setName(`codex-glossary-${name}`);
      reader.add(text); yy += text.height + (name === 'category' ? 28 : 20);
    }
    this.detailMaxScroll = Math.max(0, yy + this.detailScroll - 20 - viewBottom);
    this.detailScrollTarget = clamp(this.detailScrollTarget, 0, this.detailMaxScroll);
    this.detailScroll = clamp(this.detailScroll, 0, this.detailMaxScroll);
    // Opaque curtains keep a long definition inside the reading window in Phaser 4 WebGL.
    this.root.add(this.add.rectangle(0, 0, GAME_WIDTH, top, 0x070a11, 1).setOrigin(0).setInteractive().on('pointerdown', close));
    this.root.add(this.add.rectangle(0, bottom, GAME_WIDTH, GAME_HEIGHT - bottom, 0x070a11, 1).setOrigin(0).setInteractive().on('pointerdown', close));
    this.root.add(this.add.rectangle(left, top, right - left, viewTop - top, 0x0c1420, 1).setOrigin(0).setInteractive());
    this.root.add(this.add.rectangle(left, viewBottom, right - left, bottom - viewBottom, 0x0c1420, 1).setOrigin(0).setInteractive());
    this.root.add(this.add.rectangle(640, 360, right - left, bottom - top, 0x0c1420, 0).setStrokeStyle(1, 0x8df4ff, 0.6));
    if (this.detailMaxScroll > 0) {
      for (const [x, delta, label, name] of [[right - 256, -1, 'Earlier ↑', 'back'], [right - 100, 1, 'More ↓', 'more']] as const) {
        const enabled = delta < 0 ? this.detailScrollTarget > 0 : this.detailScrollTarget < this.detailMaxScroll;
        const hit = quietButton(this, { x, y: bottom - 45, width: 144, label, enabled,
          name: `codex-glossary-scroll-${name}`, onActivate: () => {
          this.detailScrollTarget = clamp(this.detailScrollTarget + delta * (viewBottom - viewTop) * 0.7, 0, this.detailMaxScroll);
        } });
        this.root.add([hit, hit.getData('labelObject')]);
      }
    }
    this.renderCodexCloseControl(right - 68, top + 46, close);
  }

  private cardAccent(card: Card) {
    if (isSnagCard(card)) return 0xff6b57;
    if (isAviaryCard(card)) return 0xe8c24a;
    if (card.type === 'major') return 0xd8a840;
    if (card.type === 'molt') return 0xc56cff;
    return suitAccentColor(card);
  }

  private cardFamilyLabel(card: Card) {
    if (isSnagCard(card)) return 'Snag';
    if (isAviaryCard(card)) return 'Aviary';
    if (card.type === 'major') return 'Major Arcana';
    if (card.type === 'molt') return 'Molt';
    switch (card.runtime.suit) {
      case 'plumes': return 'Plumes';
      case 'quills': return 'Quills';
      case 'basins': return 'Basins';
      case 'nests': return 'Nests';
      default: return 'Aviary';
    }
  }

  private cardDossierLabel(card: Card) {
    if (isSnagCard(card)) return 'SNAG DOSSIER';
    if (isAviaryCard(card)) return 'AVIARY DOSSIER';
    if (card.type === 'major') return 'LEGEND DOSSIER';
    if (card.type === 'molt') return 'MOLT DOSSIER';
    return `${this.cardFamilyLabel(card).toUpperCase()} DOSSIER`;
  }

  private drawLockedCardBack(layer: Phaser.GameObjects.Container, card: Card, cx: number, cy: number, aw: number, ah: number, accent: number) {
    layer.add(this.add.rectangle(cx, cy, aw, ah, 0x08111c, 0.98).setRounded(8).setStrokeStyle(1.4, accent, 0.36));
    layer.add(this.add.rectangle(cx, cy, aw - 16, ah - 16, 0x0c1826, 0.82).setRounded(6).setStrokeStyle(1, accent, 0.56));
    const foil = this.add.graphics();
    foil.fillStyle(accent, 0.06).fillCircle(cx, cy - 10, 46);
    foil.lineStyle(1, accent, 0.32).strokeCircle(cx, cy - 10, 36).strokeCircle(cx, cy - 10, 26);
    for (let k = 0; k < 8; k += 1) {
      const a = (k * Math.PI) / 4, r0 = 26, r1 = k % 2 === 0 ? 41 : 34;
      foil.lineStyle(1, accent, k % 2 === 0 ? 0.45 : 0.24)
        .lineBetween(cx + Math.cos(a) * r0, cy - 10 + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy - 10 + Math.sin(a) * r1);
    }
    const il = cx - aw / 2 + 12, ir = cx + aw / 2 - 12, it = cy - ah / 2 + 12, ib = cy + ah / 2 - 12;
    for (const [bx, by, sx, sy] of [[il, it, 1, 1], [ir, it, -1, 1], [il, ib, 1, -1], [ir, ib, -1, -1]] as const) {
      foil.lineStyle(1.4, 0xffe29a, 0.48).lineBetween(bx, by, bx + sx * 10, by).lineBetween(bx, by, bx, by + sy * 10);
    }
    foil.fillStyle(accent, 0.72)
      .fillTriangle(cx, it - 3, cx + 3.5, it + 0.5, cx, it + 4).fillTriangle(cx, it - 3, cx - 3.5, it + 0.5, cx, it + 4)
      .fillTriangle(cx, ib - 4, cx + 3.5, ib - 0.5, cx, ib + 3).fillTriangle(cx, ib - 4, cx - 3.5, ib - 0.5, cx, ib + 3);
    layer.add(foil);
    const lockedIcon = addUiIconImage(this, 'codex-locked-card-medallion', cx, cy - 10, 28);
    if (lockedIcon) {
      layer.add(lockedIcon.setAlpha(0.68).setTint(accent).setName('codex-undiscovered-medallion'));
    } else {
      layer.add(this.add.circle(cx, cy - 10, 20, 0x142334).setStrokeStyle(1.2, accent, 0.55));
    }
    layer.add(this.add.text(cx, cy + 54, 'Find in flight', {
      fontFamily: UI_FONT,
      fontSize: '18px',
      fontStyle: UI_BOLD,
      color: '#9db4c6',
      align: 'center',
      fixedWidth: aw - 34,
    }).setResolution(2).setOrigin(0.5));
  }

  private renderThumb(layer: Phaser.GameObjects.Container, card: Card, cx: number, cy: number) {
    // Preserve the complete 2:3 illustration. Collection metadata lives outside it.
    const w = 224, h = CARD_TILE_HEIGHT;
    const left = cx - w / 2, top = cy - h / 2, artY = cy + 11;
    const found = this.discovered.has(card.id), accent = this.cardAccent(card);
    const tile = this.add.container().setName('codex-card-tile').setData('cardId', card.id);
    layer.add(tile);
    const bg = this.add.rectangle(cx, cy, w, h, 0x0c1420, 1)
      .setStrokeStyle(1, found ? accent : 0x344558, found ? 0.55 : 0.6)
      .setInteractive({ useHandCursor: found }).setName('codex-card-entry-hit').setData('cardId', card.id);
    bg.on('pointerover', () => bg.setFillStyle(0x142334, 1));
    bg.on('pointerout', () => bg.setFillStyle(0x0c1420, 1));
    if (found) bg.on('pointerdown', () => this.openCodexDetail(card.id));
    tile.add(bg);
    this.codexPreviewText(tile, found ? displayName(card) : 'Undiscovered', left + 14, top + 8,
      w - 28, 48, 21, found ? UI_GOLD : UI_MUTED, 'codex-card-title', true).setData('cardId', card.id);
    // Transparent marker bounds preserve the existing semantic hooks and full-tile click target.
    const marker = (name: string, label: string, x: number, y: number, width: number, color: string) => {
      const rect = this.add.rectangle(x, y, width, 26, 0x0c1420, 0)
        .setName(name).setData('cardId', card.id);
      tile.add(rect);
      const text = this.codexPreviewText(tile, label, x - width / 2, y - 12, width, 26, 18, color,
        name + '-label').setData('cardId', card.id);
      return { rect, text };
    };
    this.renderThumbArtwork(tile, card, cx, artY);
    if (!found) {
      this.codexPreviewText(tile, this.cardFamilyLabel(card), left + 14, top + 62, w - 28, 26, 18,
        '#a9c5d5', 'codex-card-family');
      return;
    }
    tile.add(this.add.circle(left + 26, top + 70, 14, card.cost === 0 ? 0x24d0d6 : 0xe8b830, 1)
      .setName('codex-card-cost-badge'));
    tile.add(this.add.text(left + 26, top + 70, String(card.cost), { fontFamily: UI_FONT,
      fontSize: '21px', fontStyle: UI_BOLD, color: '#06101c' }).setResolution(2).setOrigin(0.5)
      .setName('codex-card-cost-label'));
    const collected = Boolean(this.cardCollection[card.id]);
    const ownership = marker('codex-card-ownership-marker', collected ? 'COLLECTED' : 'SEEN',
      left + 130, top + 70, 148, collected ? '#ffe08a' : '#b8e8f4');
    ownership.rect.setData('collected', collected);
    ownership.text.setName('codex-card-ownership-label');

    let markerX = left + 14;
    if (this.newlyAcquiredCards.has(card.id)) {
      marker('codex-new-card-marker', 'NEW', markerX + 24, top + 345, 48, '#eadcff');
      markerX += 54;
    }
    const personalTag = this.cardTags[card.id];
    if (personalTag) marker('codex-card-tag-marker', this.cardTagLabel(personalTag),
      markerX + 43, top + 345, 86, this.hexColor(this.cardTagAccent(personalTag))).rect.setData('tag', personalTag);
    if (this.favoriteCards.has(card.id)) marker('codex-favorite-marker', '★', left + w - 46, top + 345, 20, '#ffe08a');
    if (this.collectionTargets.has(card.id)) marker('codex-hunt-marker', '◎', left + w - 20, top + 345, 20, '#ffc09f');

    const folioUsage = this.cardFolioUsage[card.id];
    if (folioUsage) {
      const archiveOnly = folioUsage.active === 0;
      const label = archiveOnly ? `ARCHIVE ${folioUsage.archived}` : `FOLIO ${folioUsage.total}`;
      const folio = marker('codex-card-folio-marker', label, cx, top + 371, w - 28,
        archiveOnly ? '#eadcff' : '#b8e8f4');
      folio.rect.setData('total', folioUsage.total).setData('active', folioUsage.active).setData('archived', folioUsage.archived);
      folio.text.setName('codex-card-folio-marker-label');
    }
  }

  private renderThumbArtwork(tile: Phaser.GameObjects.Container, card: Card, cx: number, artY: number) {
    const key = compactCardArtKey(card), found = this.discovered.has(card.id);
    const failed = Boolean(key && this.failedArt.has(key));
    const ready = Boolean(key && this.textures.exists(key));
    const lockReady = this.textures.exists(uiIconAssets['codex-locked-card-medallion'].key);
    const state = `${found}:${ready}:${failed}:${key}:${lockReady}`;
    if (tile.getData('artState') === state) return;
    for (const object of (tile.getData('artObjects') ?? []) as Phaser.GameObjects.GameObject[]) object.destroy();
    const start = tile.list.length, ah = 244, aw = ah * 2 / 3, w = 224, left = cx - w / 2;
    if (found && key && ready) {
      tile.add(this.add.image(cx, artY, key).setDisplaySize(aw, ah).setAlpha(0.99)
        .setName('codex-card-art').setData('cardId', card.id));
    } else if (found && renderSnagCardBorder(this, (obj) => tile.add(obj), card, cx, artY, aw, ah, 0.99)) {
      // Snag identity remains recognizable while its illustration is unavailable.
    } else if (found) {
      this.codexPreviewText(tile, displayName(card), left + 24, artY - 35, w - 48, 76, 18,
        UI_BODY, 'codex-card-art-placeholder').setData('cardId', card.id).setData('status', failed ? 'failed' : key ? 'streaming' : 'fallback');
      if (failed) {
        const retry = this.add.rectangle(cx, artY + 80, aw - 16, MIN_SUPPORTED_TOUCH_TARGET, 0x172c3e, 1)
          .setInteractive({ useHandCursor: true }).setName('codex-card-art-retry-hit').setData('cardId', card.id);
        retry.on('pointerdown', (_p: unknown, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
          event.stopPropagation(); this.retryCardArt(card.id);
        });
        tile.add(retry);
        tile.add(this.add.text(cx, artY + 80, 'Retry artwork', {fontFamily:UI_FONT, fontSize:'18px',color:'#dffbff',resolution:2})
          .setOrigin(0.5).setName('codex-card-art-retry-label'));
      }
      if (key) this.codexPreviewText(tile, failed ? 'Art unavailable' : 'Loading artwork', left + 24, artY + 24, w - 48, 24, 18,
        '#91a6b8', 'codex-card-art-streaming-label').setData('cardId', card.id);
    } else this.drawLockedCardBack(tile, card, cx, artY, aw, ah, this.cardAccent(card));
    tile.setData('artState', state).setData('artObjects', tile.list.slice(start));
  }

  private renderFavoriteEmptyState(layer: Phaser.GameObjects.Container, top: number, bottom: number) {
    const cx = GAME_WIDTH / 2;
    const cy = (top + bottom) / 2 - 6;
    layer.add(this.add.rectangle(cx, cy, 620, 248, 0x0b1521, 0.98)
      .setStrokeStyle(2, UI_FIELD.gold, 0.82)
      .setName('codex-favorites-empty-state'));
    layer.add(this.add.circle(cx, cy - 52, 38, 0x2a2211, 0.96).setStrokeStyle(2, UI_FIELD.gold, 0.9));
    layer.add(this.add.text(cx, cy - 52, '☆', {
      fontFamily: TOKEN_DISPLAY_FONT,
      fontSize: '42px',
      color: '#ffe08a',
      stroke: '#05070c',
      strokeThickness: 3,
    }).setResolution(2).setOrigin(0.5));
    layer.add(this.add.text(cx, cy + 8, 'NO FAVORITES YET', {
      fontFamily: UI_FONT,
      fontSize: '22px',
      fontStyle: UI_BOLD,
      color: UI_GOLD,
      stroke: '#05070c',
      strokeThickness: 3,
    }).setResolution(2).setOrigin(0.5));
    layer.add(this.add.text(
      cx,
      cy + 58,
      'Open any discovered card and choose ☆ FAVORITE.\nFavorite cards are saved locally and gathered here.',
      {
        fontFamily: UI_FONT,
        fontSize: '19px',
        color: UI_SOFT,
        align: 'center',
        lineSpacing: 5,
        wordWrap: { width: 520 },
      },
    ).setResolution(2).setOrigin(0.5));
  }

  private renderHuntListEmptyState(layer: Phaser.GameObjects.Container, top: number, bottom: number) {
    const cx = GAME_WIDTH / 2;
    const cy = (top + bottom) / 2 - 6;
    layer.add(this.add.rectangle(cx, cy, 660, 260, 0x11131a, 0.98)
      .setStrokeStyle(2, 0xff9b6a, 0.86)
      .setName('codex-hunt-empty-state'));
    layer.add(this.add.circle(cx, cy - 58, 38, 0x28130e, 0.96).setStrokeStyle(2, 0xff9b6a, 0.94));
    layer.add(this.add.text(cx, cy - 58, '◎', {
      fontFamily: UI_FONT,
      fontSize: '42px',
      fontStyle: UI_BOLD,
      color: '#ffc09f',
      stroke: '#05070c',
      strokeThickness: 3,
    }).setResolution(2).setOrigin(0.5));
    layer.add(this.add.text(cx, cy + 4, 'YOUR HUNT LIST IS OPEN', {
      fontFamily: UI_FONT,
      fontSize: '22px',
      fontStyle: UI_BOLD,
      color: '#ffc09f',
      stroke: '#05070c',
      strokeThickness: 3,
    }).setResolution(2).setOrigin(0.5));
    layer.add(this.add.text(
      cx,
      cy + 64,
      `Open a discovered, uncollected card and choose ◎ TRACK.\nKeep up to ${COLLECTION_TARGET_LIMIT} personal goals. Hunts never change reward odds.`,
      {
        fontFamily: UI_FONT,
        fontSize: '19px',
        color: UI_SOFT,
        align: 'center',
        lineSpacing: 5,
        wordWrap: { width: 560 },
      },
    ).setResolution(2).setOrigin(0.5));
  }

  private renderCardCollectionLensEmptyState(
    layer: Phaser.GameObjects.Container,
    top: number,
    bottom: number,
    lensLabel: string,
  ) {
    const cx = GAME_WIDTH / 2;
    const cy = (top + bottom) / 2 - 6;
    layer.add(this.add.rectangle(cx, cy, 610, 226, 0x0b1521, 0.98)
      .setStrokeStyle(2, UI_FIELD.cyan, 0.8)
      .setName('codex-card-lens-empty-state'));
    layer.add(this.add.text(cx, cy - 40, `${lensLabel.toUpperCase()} LENS`, {
      fontFamily: UI_FONT,
      fontSize: '22px',
      fontStyle: UI_BOLD,
      color: '#b8e8f4',
      stroke: '#05070c',
      strokeThickness: 3,
    }).setResolution(2).setOrigin(0.5));
    layer.add(this.add.text(
      cx,
      cy + 28,
      lensLabel === 'Tagged'
        ? 'No cards in this set have a personal tag yet.\nOpen a discovered card and choose PERSONAL TAG, or press V / L3.'
        : `No cards in this set match the ${lensLabel} lens.\nChoose COLLECTION LENS or press L / LB to keep browsing.`,
      {
        fontFamily: UI_FONT,
        fontSize: '19px',
        color: UI_SOFT,
        align: 'center',
        lineSpacing: 5,
        wordWrap: { width: 520 },
      },
    ).setResolution(2).setOrigin(0.5));
  }

  private renderCardSearchEmptyState(
    layer: Phaser.GameObjects.Container,
    top: number,
    bottom: number,
  ) {
    const cx = GAME_WIDTH / 2;
    const cy = (top + bottom) / 2 - 6;
    const query = this.cardSearchQuery.length > 28
      ? `${this.cardSearchQuery.slice(0, 27)}…`
      : this.cardSearchQuery;
    layer.add(this.add.rectangle(cx, cy, 650, 238, 0x0b1521, 0.98)
      .setStrokeStyle(2, UI_FIELD.cyan, 0.8)
      .setName('codex-card-search-empty-state'));
    layer.add(this.add.text(cx, cy - 46, 'NO CARDS FOUND', {
      fontFamily: UI_FONT,
      fontSize: '22px',
      fontStyle: UI_BOLD,
      color: '#b8e8f4',
      stroke: '#05070c',
      strokeThickness: 3,
    }).setResolution(2).setOrigin(0.5));
    layer.add(this.add.text(cx, cy - 10, `“${query}”`, {
      fontFamily: UI_FONT,
      fontSize: '21px',
      fontStyle: UI_BOLD,
      color: '#f5d38a',
      stroke: '#05070c',
      strokeThickness: 2,
    }).setResolution(2).setOrigin(0.5));
    layer.add(this.add.text(
      cx,
      cy + 52,
      `No cards in ${this.tabs[this.activeTab]?.label ?? 'this set'} match every search term.\nCheck spelling, remove SEARCH above, or choose Clear filters.`,
      {
        fontFamily: UI_FONT,
        fontSize: '19px',
        color: UI_SOFT,
        align: 'center',
        lineSpacing: 5,
        wordWrap: { width: 560 },
      },
    ).setResolution(2).setOrigin(0.5));
  }

  /** Collection tools share readable type and stable 58px input bounds. */
  private renderCollectionTool(x: number, width: number, kicker: string, value: string,
    prefix: string, active = false, _accent = UI_FIELD.cyan) {
    const y = CARD_SEARCH_Y;
    const hit = quietButton(this, { x, y, width, label: value, name: prefix + '-hit',
      focused: active, onActivate: () => {} });
    const caption = hit.getData('labelObject') as Phaser.GameObjects.Text;
    caption.setName(prefix + '-label').setPosition(x - width / 2 + 12, y).setOrigin(0, 0);
    caption.setWordWrapWidth(width - 24, true).setAlign('left').setMaxLines(1);
    fitTextExcerpt(caption, value, 1);
    this.root.add([hit, caption]);
    this.codexPreviewText(this.root, kicker, x - width / 2 + 12, y - 24, width - 24, 22, 18,
      '#a9c5d5', prefix + '-kicker');
    return hit;
  }

  private renderCardSearchControl() {
    const matchingCards = this.currentCardSearchMatches();
    const typoToleranceUsed = matchingCards.some((card) => this.cardSearchMatch(card).usedTypoTolerance);
    const query = this.cardSearchQuery;
    this.renderCollectionTool(CARD_SEARCH_ACTION_X, CARD_SEARCH_ACTION_WIDTH - 8,
      query ? `FIND · ${matchingCards.length}${typoToleranceUsed ? ' · TYPO' : ''}` : 'Find cards',
      query || 'Name or keyword', 'codex-card-search',
      this.focusZone === 'search' || this.cardSearchEditing).setData('query', query);
    if (this.collectionToolsOpen) this.renderCollectionTool(CARD_SORT_X, CARD_SORT_WIDTH - 8, 'Sort cards',
      this.activeCardSortMode().label, 'codex-card-sort', this.focusZone === 'sort')
      .setData('sort', this.activeCardSortMode().id);
  }

  private retryCardArt(id: string, rerender = true) {
    for (const asset of [cardCompactArtAsset(cardLibrary[id]), cardArtAssets[id]]) {
      if (asset && !this.pendingArt.has(asset.key)) this.failedArt.delete(asset.key);
    }
    if (rerender) this.renderAll();
  }

  private toggleCollectionTools() {
    this.collectionToolsOpen = !this.collectionToolsOpen;
    this.focusZone = 'tools';
    playUiSound(this.collectionToolsOpen ? 'confirm' : 'close');
    this.renderAll();
  }

  private renderActiveCardFilters() {
    const chips = this.activeCardFilterChips();
    if (chips.length === 0) return;
    chips.forEach((chip, index) => {
      const selected = this.focusZone === 'activeFilters' && index === this.activeCardFilterIndex;
      const clearAll = chip.id === 'clear';
      const panel = this.add.rectangle(chip.x, CARD_FILTER_CHIP_Y, chip.width, 50,
        selected ? 0x183047 : 0x0b1724, 0.99)
        .setStrokeStyle(1, clearAll ? 0xff9b6a : UI_FIELD.cyan, selected ? 0.9 : 0.38)
        .setName('codex-active-filter-chip').setData('filterId', chip.id)
        .setData('index', index).setData('value', chip.value);
      this.root.add(panel);
      const hit = this.add.rectangle(chip.x, CARD_FILTER_CHIP_Y, chip.width, MIN_SUPPORTED_TOUCH_TARGET, 0x020409, 0.001)
        .setInteractive({ useHandCursor: true }).setName('codex-active-filter-chip-hit')
        .setData('filterId', chip.id).setData('index', index).setData('value', chip.value);
      hit.on('pointerover', () => panel.setFillStyle(0x183047, 1));
      hit.on('pointerout', () => panel.setFillStyle(selected ? 0x183047 : 0x0b1724, 0.99));
      hit.on('pointerdown', () => {
        this.focusZone = 'activeFilters';
        this.activeCardFilterIndex = index;
        this.clearActiveCardFilter(index);
      });
      this.root.add(hit);
      const chipLabel = this.codexPreviewText(this.root,
        clearAll ? 'Clear filters' : `${chip.label}: ${chip.value}  ×`,
        chip.x - chip.width / 2 + 14, CARD_FILTER_CHIP_Y - 12, chip.width - 28, 26, 18,
        clearAll ? '#ffd0c4' : '#dffbff', 'codex-active-filter-chip-label', true)
        .setData('filterId', chip.id);
      if (clearAll) chipLabel.setX(chip.x).setOrigin(0.5, 0);
    });
  }

  private renderCardCollectionLensControl() {
    const lens = this.activeCardCollectionLens();
    this.renderCollectionTool(CARD_LENS_X, CARD_LENS_WIDTH, 'Collection lens',
      lens.label, 'codex-card-lens', this.focusZone === 'secondaryTabs')
      .setData('lens', lens.id).on('pointerdown', () => this.cycleCardCollectionLens(1));
    this.renderCollectionTool(CARD_VIEWS_X, CARD_VIEWS_WIDTH, 'Saved views',
      `${this.savedCollectionViews.length} / ${CODEX_SAVED_VIEW_LIMIT} saved`, 'codex-saved-views',
      this.focusZone === 'savedViews' || this.savedCollectionViewsOpen);
    this.root.getByName('codex-saved-views-label')?.setName('codex-saved-views-count');
  }

  private renderSavedCollectionViews() {
    const current = this.currentSavedCollectionViewCriteria();
    const text = (value: string, x: number, y: number, width: number, size: number, name: string, color = UI_BODY) =>
      this.collectionDialogText(value, x, y, width, size, 'codex-saved-' + name, color);
    const criteriaLabel = (view: CodexSavedViewCriteria) => [
      CODEX_SAVED_VIEW_TABS.find(tab => tab.id === view.tab)?.label ?? 'Cards',
      (this.cardCollectionLenses.find(lens => lens.id === view.lens)?.label ?? 'All') + ' lens',
      (this.cardSortModes.find(sort => sort.id === view.sort)?.label ?? 'Binder') + ' order',
    ].join(' · ');
    const searchLabel = (view: CodexSavedViewCriteria) => view.query ? 'Search: “' + view.query + '”' : 'No search';
    const scrim = this.add.rectangle(640, 360, 1280, 720, 0x02050a, 0.92)
      .setInteractive().setName('codex-saved-views-scrim');
    scrim.on('pointerdown', () => this.closeSavedCollectionViews());
    this.root.add(scrim);
    this.root.add(this.add.rectangle(640, 358, 1168, 648, 0x09131f, 1)
      .setStrokeStyle(1, UI_FIELD.cyan, 0.6).setInteractive().setName('codex-saved-views-panel'));
    text('Saved Collection Views', 88, 54, 980, 30, 'title', UI_GOLD).setFontFamily(TOKEN_DISPLAY_FONT).setFontStyle(UI_BOLD);
    text('Keep up to four combinations of set, lens, search, and sorting.', 88, 96, 1020, 18, 'intro', UI_SOFT);
    this.renderCodexCloseControl(1152, 74, () => this.closeSavedCollectionViews());
    text('Current: ' + criteriaLabel(current), 88, 134, 890, 18, 'current-criteria', UI_CYAN);
    text(searchLabel(current), 88, 163, 870, 20, 'current-query', '#dffbff');
    this.renderSavedCollectionViewButton(SAVED_VIEW_SAVE_X, SAVED_VIEW_SAVE_Y, 210,
      this.savedCollectionViews.length >= CODEX_SAVED_VIEW_LIMIT ? 'Shelf full' : 'Save current',
      'Ctrl+S / X', () => this.saveCurrentCollectionView(), 'codex-saved-view-save-hit',
      this.savedCollectionViews.length >= CODEX_SAVED_VIEW_LIMIT);
    this.root.add(this.add.rectangle(640, 219, 1104, 1, 0x29404f, 1));

    if (this.savedCollectionViews.length === 0) {
      text('No saved views yet', 150, 294, 980, 26, 'empty-title', '#dffbff').setFontStyle(UI_BOLD);
      text('Set up the card shelf you want, then save it here.\nSaved views never change drops, ownership, or card power.',
        150, 341, 980, 22, 'empty-body', UI_SOFT);
    } else {
      this.savedCollectionViews.forEach((view, index) => {
        const y = SAVED_VIEW_ROW_Y + index * SAVED_VIEW_ROW_STEP;
        const selected = index === this.savedCollectionViewIndex;
        this.root.add(this.add.rectangle(640, y, SAVED_VIEW_ROW_WIDTH, SAVED_VIEW_ROW_HEIGHT,
          selected ? 0x173148 : 0x0b1826, 1).setName('codex-saved-view-row').setData('viewId', view.id).setData('index', index));
        const hit = this.add.rectangle(640, y, SAVED_VIEW_ROW_WIDTH, SAVED_VIEW_ROW_HEIGHT, 0, 0.001)
          .setInteractive({ useHandCursor: true }).setName('codex-saved-view-row-hit').setData('viewId', view.id).setData('index', index);
        hit.on('pointerdown', () => {
          this.overlayAction = '';
          this.savedViewRemoval = undefined;
          this.savedCollectionViewIndex = index;
          this.savedCollectionViewStatus = 'idle';
          playUiSound('confirm');
          this.renderAll();
        });
        this.root.add(hit);
        text(String(index + 1).padStart(2, '0'), 104, y - 27, 36, 18, 'row-index', selected ? UI_GOLD : UI_SOFT);
        this.codexPreviewText(this.root, view.name, 150, y - 31, 1008, 26, 20,
          selected ? UI_GOLD : '#dffbff', 'codex-saved-row-name', true);
        text(criteriaLabel(view), 150, y - 5, 1008, 18, 'row-criteria', UI_CYAN);
        text(searchLabel(view), 150, y + 18, 1008, 18, 'row-query', UI_SOFT);
      });
    }
    const hasSelection = this.savedCollectionViews.length > 0;
    this.renderSavedCollectionViewButton(248, 596, 320, hasSelection ? 'Apply selected' : 'Save first view',
      hasSelection ? controlBindingLabel('confirm') + ' / A' : 'Ctrl+S / X',
      () => hasSelection ? this.applySelectedCollectionView() : this.saveCurrentCollectionView(), 'codex-saved-view-apply-hit', false);
    this.renderSavedCollectionViewButton(640, 596, 320, this.savedViewRemoval ? 'Confirm removal' : 'Remove selected', 'Delete / Y',
      () => this.deleteSelectedCollectionView(), 'codex-saved-view-delete-hit', !hasSelection);
    this.renderSavedCollectionViewButton(1032, 596, 320, this.savedViewRemoval ? 'Cancel removal' : 'Close', controlBindingLabel('back') + ' / B / Select',
      () => this.handleCodexBack(), 'codex-saved-view-close-hit', false);
    const status: Record<typeof this.savedCollectionViewStatus, string> = {
      idle: this.savedCollectionViews.length + '/' + CODEX_SAVED_VIEW_LIMIT + ' saved · Included in complete save backups · Never affects power',
      saved: 'View saved. The current combination now has a permanent shortcut.',
      duplicate: 'That exact combination is already saved and selected.',
      full: 'The four-view shelf is full. Remove one before saving another.',
      deleted: 'Saved view removed. Card ownership and collection data were untouched.',
      applied: 'Saved view applied.',
      failed: 'Could not write this view safely. Nothing was changed.',
    };
    text(this.savedViewRemoval ? 'Remove only this saved view? Cards and ownership are unchanged. Cancel keeps the shortcut.'
      : status[this.savedCollectionViewStatus], 88, 645, 1104, 18, 'status',
      ['failed', 'full'].includes(this.savedCollectionViewStatus) ? '#ffb38a' : '#b8e8f4');
  }

  private renderSavedCollectionViewButton(
    x: number, y: number, width: number, label: string, shortcut: string,
    onClick: () => void, name: string, disabled: boolean,
  ) {
    const hit = quietButton(this, { x, y, width, label, name, enabled: !disabled,
      focused: this.overlayAction === name,
      kind: name.includes('-delete-') ? 'destructive' : (!this.savedViewRemoval && name.includes('-apply-')) || (this.savedViewRemoval && name.includes('-close-')) ? 'primary' : 'secondary',
      onActivate: () => { this.overlayAction = name; onClick(); } });
    hit.setData('disabled', disabled);
    if (this.savedViewRemoval && name.includes('-delete-')) hit.setData('statusLabel', label).setData('status', 'armed');
    const caption = hit.getData('labelObject') as Phaser.GameObjects.Text;
    caption.setY(y - 12);
    this.root.add([hit, caption]);
    this.collectionDialogText(shortcut, x, y + 3, width - 24, 18, name + '-shortcut', disabled ? '#8d9baa'
      : hit.getData('controlKind') === 'primary' ? '#0b151f' : '#91cbdc')
      .setOrigin(0.5, 0);
  }

  private waymarkAccent(mark: RuntimeRouteMark) {
    switch (mark.family) {
      case 'safety': return 0x8fd6a0;
      case 'route': return 0x7ab8d6;
      case 'economy': return 0xe8c24a;
      case 'suit': return 0xc9a6ff;
      case 'molt': return 0xff9b6a;
      case 'bossPrep': return 0xff6b57;
      default: return 0x8fa3b6;
    }
  }

  private waymarkFamilyLabel(mark: RuntimeRouteMark) {
    switch (mark.family) {
      case 'safety': return 'Shelter';
      case 'route': return 'Tempo';
      case 'economy': return 'Economy';
      case 'suit': return 'Suit Engine';
      case 'molt': return 'Molt';
      case 'bossPrep': return 'Boss';
      default: return mark.family;
    }
  }

  private supplyAccent(supply: RuntimeSupply) {
    switch (supply.category) {
      case 'snack': return 0x8fd6a0;
      case 'flare': return 0xffb86b;
      case 'tool': return 0x7ab8d6;
      case 'call': return 0xc9a6ff;
      default: return 0x8fa3b6;
    }
  }

  private supplyCategoryLabel(supply: RuntimeSupply) {
    switch (supply.category) {
      case 'snack': return 'Snack';
      case 'flare': return 'Flare';
      case 'tool': return 'Tool';
      case 'call': return 'Call';
      default: return supply.category;
    }
  }

  private supplyTimingLabel(supply: RuntimeSupply) {
    switch (supply.timing) {
      case 'combat': return 'Combat';
      case 'route': return 'Route';
      case 'either': return 'Either';
      default: return supply.timing;
    }
  }

  private supplyAnswerLabel(supply: RuntimeSupply) {
    switch (supply.answerType) {
      case 'coverNow': return 'Cover';
      case 'drawNow': return 'Draw';
      case 'wingbeatNow': return 'Wingbeat';
      case 'healNow': return 'Healing';
      case 'openSkySafety': return 'Open Sky';
      case 'tellControl': return 'Plan';
      case 'damageNow': return 'Damage';
      case 'antiCover': return 'Anti-Cover';
      case 'cleanseNow': return 'Cleanse';
      case 'handFix': return 'Hand Fix';
      case 'moltNow': return 'Molt';
      case 'burstNow': return 'Burst';
      default: return supply.answerType;
    }
  }

  private supplyGlyph(supply: RuntimeSupply) {
    switch (supply.category) {
      case 'snack': return 'S';
      case 'flare': return 'F';
      case 'tool': return 'T';
      case 'call': return 'C';
      default: return '?';
    }
  }

  /** Compact previews may shorten text, but always mark it and keep full rules in the dossier. */
  private codexPreviewText(layer: Phaser.GameObjects.Container, value: string, x: number, y: number,
    width: number, height: number, size: number, color: string, name: string, bold = false) {
    const node = this.add.text(x, y, value, {
      fontFamily: UI_FONT, fontSize: `${size}px`, fontStyle: bold ? UI_BOLD : 'normal',
      color, lineSpacing: 3, wordWrap: { width, useAdvancedWrap: true },
    }).setResolution(2).setName(name).setData('fullText', value);
    if (node.height > height || node.width > width) {
      let low = 0, high = value.length;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        node.setText(value.slice(0, mid).trimEnd() + '…');
        if (node.height <= height && node.width <= width) low = mid;
        else high = mid - 1;
      }
      node.setText(value.slice(0, low).trimEnd() + '…');
    }
    layer.add(node);
    return node;
  }

  private renderItemThumb(layer: Phaser.GameObjects.Container, item: {
    id: string; name: string; meta: string; summary: string; accent: number;
    kind: 'Supply' | 'Waymark'; art?: RuntimeImageAsset; glyph: string;
  }, cx: number, cy: number) {
    const w = 376, h = 186, left = cx - w / 2, top = cy - h / 2;
    const tile = this.add.container().setName('codex-item-tile').setData('id', item.id);
    layer.add(tile);
    const bg = this.add.rectangle(cx, cy, w, h, 0x0c1420, 1)
      .setStrokeStyle(1, item.accent, 0.55).setName('codex-entry-hit')
      .setData('id', item.id).setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setFillStyle(0x142334, 1));
    bg.on('pointerout', () => bg.setFillStyle(0x0c1420, 1));
    bg.on('pointerdown', () => this.openCodexDetail(item.id));
    tile.add(bg);
    if (item.art && this.textures.exists(item.art.key)) {
      const image = item.kind === 'Supply' ? addSupplyArtImage(this, left + 64, cy, item.art.key)
        : addWaymarkArtImage(this, left + 64, cy, item.art.key);
      tile.add(image.setDisplaySize(112, 112).setName('codex-entry-art'));
    } else {
      tile.add(this.add.text(left + 64, cy, item.glyph, {
        fontFamily: UI_FONT, fontSize: '36px', color: UI_BODY,
      }).setResolution(2).setOrigin(0.5).setName('codex-entry-fallback'));
    }
    const tx = left + 128, width = w - 144;
    const title = this.codexPreviewText(tile, item.name, tx, top + 16, width, 50, 21, UI_GOLD, 'codex-entry-title', true);
    const meta = this.codexPreviewText(tile, item.meta, tx, title.y + title.height + 8, width, 24, 18, '#a9c5d5', 'codex-entry-meta');
    const sy = meta.y + meta.height + 12;
    this.codexPreviewText(tile, item.summary, tx, sy, width, top + h - 16 - sy, 18, UI_BODY, 'codex-entry-summary');
  }

  private renderSupplyThumb(layer: Phaser.GameObjects.Container, supply: RuntimeSupply, cx: number, cy: number) {
    this.renderItemThumb(layer, {
      id: supply.id, name: supply.name, kind: 'Supply', accent: this.supplyAccent(supply),
      meta: `${this.supplyTimingLabel(supply)} · ${this.supplyAnswerLabel(supply)} · ${supply.rarity}`,
      summary: formatEffects(supply.effects), art: supplyCompactArtAssets[supply.id], glyph: this.supplyGlyph(supply),
    }, cx, cy);
  }

  private renderSupplyDetail(id: string) {
    const supply = alphaSupplyLibrary.get(id);
    if (!supply) return;
    const sections = [
      { title: 'USE', text: supply.description },
      { title: 'RULES', text: formatEffects(supply.effects) },
      { title: 'WHEN TO USE', text: this.supplyTimingLabel(supply) },
      { title: 'BUILD SYNERGIES', text: supplySynergyTags(supply).join(' · '), secondary: true },
      { title: 'PACKING', text: `${this.supplyAnswerLabel(supply)} answer. Can be packed in a supply slot and consumed once.`, secondary: true },
    ];
    sections.push(...itemKeywordSections(sections));
    this.renderItemDossier({
      id, kind: 'Supply', name: supply.name, accent: this.supplyAccent(supply),
      meta: `${this.supplyCategoryLabel(supply)} · ${supply.rarity} · Single use`,
      art: supplyArtAssets[id], glyph: this.supplyGlyph(supply),
      sections,
    });
  }

  /** One measured, clipped reader for passive items and consumables; inspection never uses either. */
  private renderItemDossier(item: {
    id: string; kind: 'Supply' | 'Waymark'; name: string; accent: number; meta: string;
    art?: RuntimeImageAsset; glyph: string;
    sections: Array<{ title: string; text: string; secondary?: boolean }>;
  }) {
    const left = 180, right = 1100, top = 48, bottom = 672;
    const tx = 440, wrap = right - tx - 32, viewTop = 92, viewBottom = 594;
    const close = () => this.closeCodexDetail();
    this.root.add(this.add.rectangle(640, 360, GAME_WIDTH, GAME_HEIGHT, 0x05070c, 0.84)
      .setInteractive().on('pointerdown', close));
    this.root.add(this.add.rectangle(640, 360, right - left, bottom - top, 0x0c1420, 1)
      .setStrokeStyle(1, item.accent, 0.8).setInteractive().setName('codex-item-dossier'));
    this.root.add(this.add.text(left + 28, top + 22, item.kind.toUpperCase(), {
      fontFamily: UI_FONT, fontSize: '19px', fontStyle: UI_BOLD, color: UI_MUTED,
    }).setResolution(2));
    if (item.art && this.textures.exists(item.art.key)) {
      const art = item.kind === 'Supply' ? addSupplyArtImage(this, 308, 218, item.art.key)
        : addWaymarkArtImage(this, 308, 218, item.art.key);
      this.root.add(art.setDisplaySize(192, 192).setName('codex-item-dossier-art'));
    } else {
      this.root.add(this.add.text(308, 218, item.glyph, {
        fontFamily: UI_FONT, fontSize: '48px', color: UI_BODY,
      }).setOrigin(0.5));
    }
    const mastery = getRelicMasteryStore();
    const wins = item.kind === 'Waymark' ? (mastery.waymarksWon[item.id] ?? 0) : (mastery.suppliesWon[item.id] ?? 0);
    const uses = item.kind === 'Waymark' ? (mastery.waymarksPicked[item.id] ?? 0) : (mastery.suppliesUsed[item.id] ?? 0);
    const stampPlate = this.add.rectangle(308, 362, 206, 62, wins > 0 ? 0x162418 : 0x09131e, 0.94)
      .setRounded(8).setStrokeStyle(1.3, wins > 0 ? 0xffe29a : item.accent, wins > 0 ? 0.88 : 0.45)
      .setName('codex-item-mastery-stamp');
    const stampTitle = this.add.text(308, 349, wins > 0 ? `★ Mastered (${wins} Win${wins === 1 ? '' : 's'})` : 'Flight Record', {
      fontFamily: UI_FONT, fontSize: '18px', fontStyle: UI_BOLD, color: wins > 0 ? UI_GOLD : '#bcd0dc', resolution: 2,
    }).setOrigin(0.5);
    const stampSub = this.add.text(308, 374, item.kind === 'Waymark' ? `Claimed ${uses}×` : `Deployed ${uses}×`, {
      fontFamily: UI_FONT, fontSize: '18px', color: UI_MUTED, resolution: 2,
    }).setOrigin(0.5);
    this.root.add([stampPlate, stampTitle, stampSub]);
    // Phaser 4's WebGL renderer does not support legacy GeometryMask. Use the
    // same opaque reading-window curtains as card dossiers, owned by this render.
    const reader = this.add.container(0, 0).setName('codex-item-reader');
    this.root.add(reader);
    let yy = viewTop - this.detailScroll;
    const text = (value: string, size: number, color: string, bold = false, name = '') => {
      const node = this.add.text(tx, yy, value, {
        fontFamily: UI_FONT, fontSize: `${size}px`, fontStyle: bold ? UI_BOLD : 'normal',
        color, lineSpacing: 4, wordWrap: { width: wrap, useAdvancedWrap: true },
      }).setResolution(2).setName(name);
      reader.add(node); yy += node.height;
      return node;
    };
    text(item.name, 30, UI_GOLD, false, 'codex-item-title').setFontFamily(TOKEN_DISPLAY_FONT); yy += 10;
    text(item.meta, 19, UI_MUTED); yy += 26;
    for (const section of item.sections) {
      if (!section.text) continue;
      text(section.title, 19, '#a9c5d5', true); yy += 8;
      text(section.text, section.secondary ? 19 : 22, section.secondary ? UI_BODY : '#e4edf5',
        false, `codex-item-${section.title.toLowerCase().replaceAll(' ', '-')}`);
      yy += 24;
    }
    this.detailMaxScroll = Math.max(0, yy + this.detailScroll - 24 - viewBottom);
    this.detailScrollTarget = clamp(this.detailScrollTarget, 0, this.detailMaxScroll);
    this.detailScroll = clamp(this.detailScroll, 0, this.detailMaxScroll);
    this.root.add(this.add.rectangle(0, 0, GAME_WIDTH, top, 0x070a11, 1).setOrigin(0)
      .setInteractive().on('pointerdown', close));
    this.root.add(this.add.rectangle(0, bottom, GAME_WIDTH, GAME_HEIGHT - bottom, 0x070a11, 1).setOrigin(0)
      .setInteractive().on('pointerdown', close));
    this.renderReaderFade(tx, wrap, viewTop, viewBottom);
    this.root.add(this.add.rectangle(tx - 6, top, wrap + 12, viewTop - top, 0x0c1420, 1).setOrigin(0)
      .setInteractive().setName('codex-item-reader-clip-top'));
    this.root.add(this.add.rectangle(tx - 6, viewBottom, wrap + 12, bottom - viewBottom, 0x0c1420, 1).setOrigin(0)
      .setInteractive().setName('codex-item-reader-clip-bottom'));
    this.root.add(this.add.rectangle(640, 360, right - left, bottom - top, 0x0c1420, 0)
      .setStrokeStyle(1, item.accent, 0.8));
    if (this.detailMaxScroll > 0) {
      this.root.add(this.add.text(tx, bottom - 50,
        this.detailScroll >= this.detailMaxScroll - 1 ? 'End of entry' : 'Scroll · ↑ / ↓', {
          fontFamily: UI_FONT, fontSize: '19px', color: UI_MUTED,
        }).setResolution(2).setName('codex-item-scroll-hint'));
      for (const [x, delta, label, name] of [[right - 256, -1, 'Earlier ↑', 'back'], [right - 100, 1, 'More ↓', 'more']] as const) {
        const enabled = delta < 0 ? this.detailScrollTarget > 0 : this.detailScrollTarget < this.detailMaxScroll;
        const hit = quietButton(this, { x, y: bottom - 45, width: 144, label, enabled,
          name: `codex-item-scroll-${name}`, onActivate: () => {
          this.detailScrollTarget = clamp(this.detailScrollTarget + delta * (viewBottom - viewTop) * 0.7, 0, this.detailMaxScroll);
        } });
        this.root.add([hit, hit.getData('labelObject')]);
      }
    }
    this.renderCodexCloseControl(right - 68, top + 46, close);
  }

  private renderWaymarkThumb(layer: Phaser.GameObjects.Container, mark: RuntimeRouteMark, cx: number, cy: number) {
    this.renderItemThumb(layer, {
      id: mark.id, name: mark.name, kind: 'Waymark', accent: this.waymarkAccent(mark),
      meta: `${this.waymarkFamilyLabel(mark)} · ${mark.rarity}`,
      summary: routeMarkEffectText(mark), art: waymarkCompactArtAssets[mark.id], glyph: waymarkGlyph(mark),
    }, cx, cy);
  }

  private renderWaymarkDetail(id: string) {
    const mark = alphaRouteMarkLibrary.get(id);
    if (!mark) return;
    const sections = [
      { title: 'EFFECT', text: mark.description },
      { title: 'TRIGGER', text: formatWaymarkTrigger(mark.trigger, mark.effects ?? (mark.effect ? [mark.effect] : [])) },
      { title: 'RULES', text: routeMarkEffectText(mark) },
      { title: 'BUILD SYNERGIES', text: waymarkSynergyTags(mark).join(' · '), secondary: true },
      { title: 'FIELD NOTE', text: mark.flavorText ?? 'A Waymark carried by the flock.', secondary: true },
    ];
    sections.push(...itemKeywordSections(sections));
    this.renderItemDossier({
      id, kind: 'Waymark', name: mark.name, accent: this.waymarkAccent(mark),
      meta: `${this.waymarkFamilyLabel(mark)} · ${mark.rarity} · ${mark.source}`,
      art: waymarkArtAssets[id], glyph: waymarkGlyph(mark),
      sections,
    });
  }

  private leaderAccent(leader: typeof flockLeaders[number]) {
    switch (leader.suit) {
      case 'Plumes': return 0xf2a54a;
      case 'Quills': return 0x9fb7d7;
      case 'Basins': return 0x2fc6c9;
      case 'Nests': return 0xe8c24a;
      default: return 0x8fd6a0;
    }
  }

  private renderLeaderThumb(layer: Phaser.GameObjects.Container, leader: typeof flockLeaders[number], cx: number, cy: number) {
    const account = loadAccount(), unlocked = isLeaderUnlocked(account, leader.id);
    const wins = account.winsByLeader[leader.id] ?? 0;
    const lore = this.codexData?.getLeaderLore(leader.id);
    const w = 376, h = 230, left = cx - w / 2, top = cy - h / 2, accent = this.leaderAccent(leader);
    const tile = this.add.container().setName('codex-leader-tile').setData('id', leader.id);
    layer.add(tile);
    const bg = this.add.rectangle(cx, cy, w, h, 0x0c1420, 1)
      .setStrokeStyle(1, accent, unlocked ? 0.65 : 0.35).setName('codex-entry-hit')
      .setData('id', leader.id).setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setFillStyle(0x142334, 1));
    bg.on('pointerout', () => bg.setFillStyle(0x0c1420, 1));
    bg.on('pointerdown', () => this.openCodexDetail(leader.id));
    tile.add(bg);
    const art = codexLeaderArtAssets[leader.id];
    if (art && this.textures.exists(art.key)) {
      const fit = this.fittedTextureSize(art.key, 112, 166);
      tile.add(this.add.image(left + 68, cy, art.key).setDisplaySize(fit.w, fit.h)
        .setAlpha(unlocked ? 0.99 : 0.65).setName('codex-entry-art'));
    } else {
      this.codexPreviewText(tile, leader.bird, left + 16, cy - 30, 108, 72, 18, UI_BODY, 'codex-entry-fallback');
    }
    const tx = left + 140, width = w - 156;
    const title = this.codexPreviewText(tile, leader.name, tx, top + 18, width, 52, 21, UI_GOLD, 'codex-entry-title', true);
    const meta = this.codexPreviewText(tile, `${leader.suit} · ${unlocked ? 'Rallied' : 'Locked'}`,
      tx, title.y + title.height + 10, width, 24, 18, '#a9c5d5', 'codex-entry-meta');
    const sy = meta.y + meta.height + 14;
    this.codexPreviewText(tile, lore?.codexSummary ?? leader.blurb, tx, sy, width, top + h - 52 - sy, 18, UI_BODY, 'codex-entry-summary');
    this.codexPreviewText(tile, unlocked ? `${wins} career ${wins === 1 ? 'win' : 'wins'}` : 'View unlock path',
      tx, top + h - 34, width, 24, 18, '#b7cbd7', 'codex-entry-footer');
  }

  private renderLeaderDetail(id: string) {
    const leader = getLeader(id);
    const lore = this.codexData?.getLeaderLore(leader.id);
    if (!lore) return;
    const account = loadAccount();
    const unlocked = isLeaderUnlocked(account, leader.id);
    const wins = account.winsByLeader[leader.id] ?? 0;
    const left = 150, right = 1130, top = 48, bottom = 672;
    const tx = 560, wrap = right - tx - 32, viewTop = 96, viewBottom = 594;
    const accent = this.leaderAccent(leader);
    const accentText = `#${accent.toString(16).padStart(6, '0')}`;
    const close = () => this.closeCodexDetail();
    this.root.add(this.add.rectangle(640, 360, GAME_WIDTH, GAME_HEIGHT, 0x05070c, 0.76)
      .setInteractive().on('pointerdown', close));
    this.root.add(this.add.rectangle(640, 360, right - left, bottom - top, 0x0c1420, 1)
      .setStrokeStyle(1, accent, 0.8).setInteractive());

    const art = codexLeaderArtAssets[leader.id];
    if (art && this.textures.exists(art.key)) {
      const fit = this.fittedTextureSize(art.key, 340, 500);
      this.root.add(this.add.image(355, 384, art.key).setDisplaySize(fit.w, fit.h)
        .setAlpha(unlocked ? 0.99 : 0.65).setName('codex-leader-dossier-art'));
    } else {
      this.root.add(this.add.text(355, 384, leader.bird, {
        fontFamily: UI_FONT, fontSize: '20px', color: UI_BODY,
        align: 'center', wordWrap: { width: 260, useAdvancedWrap: true },
      }).setResolution(2).setOrigin(0.5));
    }

    const reader = this.add.container(0, 0).setName('codex-leader-reader');
    this.root.add(reader);
    let yy = viewTop - this.detailScroll;
    const text = (value: string, size: number, color: string, name: string, style = 'normal') => {
      const node = this.add.text(tx, yy, value, {
        fontFamily: style === 'italic' || name === 'title' ? TOKEN_DISPLAY_FONT : UI_FONT,
        fontSize: `${size}px`, fontStyle: style, color, lineSpacing: 5,
        wordWrap: { width: wrap, useAdvancedWrap: true },
      }).setResolution(2).setName(`codex-leader-${name}`);
      reader.add(node); yy += node.height;
    };
    const section = (title: string, value: string, primary = false, italic = false) => {
      const name = title.toLowerCase().replaceAll(' ', '-');
      text(title, 19, '#a9c5d5', `${name}-heading`, UI_BOLD); yy += 8;
      text(value, primary ? 22 : 19, primary ? '#e4edf5' : UI_BODY, name, italic ? 'italic' : 'normal'); yy += 24;
    };
    text(leader.name, 30, UI_GOLD, 'title'); yy += 10;
    text(lore.epithet, 18, '#d9c8ff', 'epithet', 'italic'); yy += 12;
    text(`${leader.bird} · ${leader.suit} Leader · ${unlocked ? `${wins} career ${wins === 1 ? 'win' : 'wins'}` : 'Locked'}`,
      18, UI_MUTED, 'meta'); yy += 24;
    section('ROLE', lore.flockRole);
    section('COMBAT READ', lore.playstyleRead, true);
    section('SIGNATURE', `${leader.signatureName}: ${leader.signatureText}`, true);
    const starterNames = leader.startingDeckIds.map((cardId) => cardLibrary[cardId])
      .filter((card): card is Card => Boolean(card)).map((card) => displayName(card));
    section('STARTING DECK', starterNames.join(' / '));
    if (!unlocked) section('HOW TO UNLOCK', leaderUnlockHints[leader.id] ?? 'Locked', true);
    section('BACKSTORY', lore.backstory);
    section('NARRATIVE BEATS', lore.narrativeBeats.map((beat) => `· ${beat}`).join('\n\n'));
    section(unlocked ? 'FIELD QUOTE' : 'LOCKED NOTE', unlocked ? `"${lore.quote}"` : lore.unlockFlavor, false, true);

    this.detailMaxScroll = Math.max(0, yy + this.detailScroll - 24 - viewBottom);
    this.detailScrollTarget = clamp(this.detailScrollTarget, 0, this.detailMaxScroll);
    this.detailScroll = clamp(this.detailScroll, 0, this.detailMaxScroll);
    // Opaque curtains work in Phaser 4 WebGL and leave the portrait stationary.
    this.root.add(this.add.rectangle(0, 0, GAME_WIDTH, top, 0x070a11, 1).setOrigin(0)
      .setInteractive().on('pointerdown', close));
    this.root.add(this.add.rectangle(0, bottom, GAME_WIDTH, GAME_HEIGHT - bottom, 0x070a11, 1).setOrigin(0)
      .setInteractive().on('pointerdown', close));
    this.root.add(this.add.rectangle(tx - 6, top, wrap + 12, viewTop - top, 0x0c1420, 1).setOrigin(0)
      .setInteractive().setName('codex-leader-reader-clip-top'));
    this.root.add(this.add.rectangle(tx - 6, viewBottom, wrap + 12, bottom - viewBottom, 0x0c1420, 1).setOrigin(0)
      .setInteractive().setName('codex-leader-reader-clip-bottom'));
    this.renderReaderFade(tx, wrap, viewTop, viewBottom);
    this.root.add(this.add.rectangle(640, 360, right - left, bottom - top, 0x0c1420, 0)
      .setStrokeStyle(1, accent, 0.8));
    this.root.add(this.add.text(left + 28, top + 22, 'FLOCK LEADER', {
      fontFamily: UI_FONT, fontSize: '19px', color: accentText,
    }).setResolution(2));
    if (this.detailMaxScroll > 0) {
      for (const [x, delta, label, name] of [[right - 256, -1, 'Earlier ↑', 'back'], [right - 100, 1, 'More ↓', 'more']] as const) {
        const enabled = delta < 0 ? this.detailScrollTarget > 0 : this.detailScrollTarget < this.detailMaxScroll;
        const hit = quietButton(this, { x, y: bottom - 45, width: 144, label, enabled,
          name: `codex-leader-scroll-${name}`, onActivate: () => {
          this.detailScrollTarget = clamp(this.detailScrollTarget + delta * (viewBottom - viewTop) * 0.7, 0, this.detailMaxScroll);
        } });
        this.root.add([hit, hit.getData('labelObject')]);
      }
    }
    this.renderCodexCloseControl(right - 68, top + 46, close);
  }

  private fittedTextureSize(key: string, maxW: number, maxH: number) {
    const src = this.textures.get(key).getSourceImage() as { width?: number; height?: number };
    const iw = Math.max(1, src.width ?? maxW);
    const ih = Math.max(1, src.height ?? maxH);
    const scale = Math.min(maxW / iw, maxH / ih);
    return { w: iw * scale, h: ih * scale };
  }


  private textureVisibleBounds(key: string): TextureVisibleBounds {
    const cached = sharedCodexBoundsCache.get(key) ?? this.textureBoundsCache.get(key);
    if (cached) return cached;

    const src = this.textures.get(key).getSourceImage() as CanvasImageSource & { width?: number; height?: number };
    const srcW = Math.max(1, Number(src.width ?? 1));
    const srcH = Math.max(1, Number(src.height ?? 1));
    const width = Math.min(srcW, 192);
    const height = Math.max(1, Math.round((srcH * width) / srcW));
    let bounds: TextureVisibleBounds = { left: 0, right: 1, top: 0, bottom: 1 };

    try {
      if (!codexBoundsCanvas) codexBoundsCanvas = document.createElement('canvas');
      if (codexBoundsCanvas.width !== width) codexBoundsCanvas.width = width;
      if (codexBoundsCanvas.height !== height) codexBoundsCanvas.height = height;
      codexBoundsCtx ??= codexBoundsCanvas.getContext('2d', { willReadFrequently: true });
      const ctx = codexBoundsCtx;
      if (ctx) {
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(src, 0, 0, width, height);
        const alpha = ctx.getImageData(0, 0, width, height).data;
        let minX = width;
        let minY = height;
        let maxX = -1;
        let maxY = -1;
        const alphaThreshold = 28;
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            if (alpha[(y * width + x) * 4 + 3] <= alphaThreshold) continue;
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
        if (maxX >= minX && maxY >= minY) {
          bounds = {
            left: minX / width,
            right: (maxX + 1) / width,
            top: minY / height,
            bottom: (maxY + 1) / height,
          };
        }
      }
    } catch {
      // Fall back to the full texture box if the browser refuses pixel reads.
    }

    sharedCodexBoundsCache.set(key, bounds);
    this.textureBoundsCache.set(key, bounds);
    return bounds;
  }

  private enemyShadowMetrics(key: string, imageX: number, imageY: number, fitW: number, fitH: number, maxW: number, maxH: number) {
    const bounds = this.textureVisibleBounds(key);
    const visibleW = fitW * Math.max(0.05, bounds.right - bounds.left);
    const visibleH = fitH * Math.max(0.05, bounds.bottom - bounds.top);
    const visibleCenterX = imageX - fitW / 2 + fitW * ((bounds.left + bounds.right) / 2);
    const visibleBottom = imageY - fitH / 2 + fitH * bounds.bottom;
    const shadowW = Math.max(maxW * 0.34, Math.min(maxW * 0.84, visibleW * 0.78));
    const shadowH = Math.max(8, Math.min(maxH * 0.18, visibleH * 0.11));
    return {
      x: visibleCenterX,
      y: Math.min(imageY + maxH / 2 - shadowH * 0.45, visibleBottom - shadowH * 0.18),
      w: shadowW,
      h: shadowH,
    };
  }

  private enemyArtAsset(enemy: CodexEnemyEntry) {
    return enemy.source === 'reserve' ? reserveEnemyArtAsset(enemy.id) : enemyArtAssets[enemy.id];
  }

  private renderEnemyThumb(layer: Phaser.GameObjects.Container, enemy: CodexEnemyEntry, cx: number, cy: number) {
    const w = 376, h = 230, left = cx - w / 2, top = cy - h / 2;
    const accent = this.enemyAccent(enemy);
    const artX = left + 72, artY = top + 76, artW = 116, artH = 128;
    const tile = this.add.container().setName('codex-enemy-tile').setData('id', enemy.id);
    layer.add(tile);
    const bg = this.add.rectangle(cx, cy, w, h, 0x0c1420, 1)
      .setStrokeStyle(1, accent, 0.45).setName('codex-entry-hit').setData('id', enemy.id)
      .setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setFillStyle(0x142334, 1));
    bg.on('pointerout', () => bg.setFillStyle(0x0c1420, 1));
    bg.on('pointerdown', () => this.openCodexDetail(enemy.id));
    tile.add(bg);
    const art = this.enemyArtAsset(enemy);
    if (art && this.textures.exists(art.key)) {
      const fit = this.fittedTextureSize(art.key, artW, artH);
      const shadow = this.enemyShadowMetrics(art.key, artX, artY, fit.w, fit.h, artW, artH);
      tile.add(this.add.ellipse(shadow.x, shadow.y, shadow.w, shadow.h, 0x020409, 0.3));
      tile.add(this.add.image(artX, artY, art.key).setDisplaySize(fit.w, fit.h).setAlpha(0.99).setName('codex-entry-art'));
    } else {
      this.codexPreviewText(tile, enemy.typeHint, left + 16, top + 48, 112, 72, 18, UI_MUTED, 'codex-entry-fallback');
    }
    const tx = left + 144, width = w - 160;
    const title = this.codexPreviewText(tile, enemy.name, tx, top + 14, width, 48, 21, UI_GOLD, 'codex-entry-title', true);
    this.codexPreviewText(tile, `${enemy.source === 'reserve' ? 'Concept · ' : ''}${enemy.role}`,
      tx, title.y + title.height + 8, width, 42, 18, '#a9c5d5', 'codex-entry-meta');
    this.codexPreviewText(tile, enemy.district, tx, top + 119, width, 24, 18, '#b7cbd7', 'codex-entry-district');
    const bossProgress = this.codexBossView(enemy);
    const footer = enemy.typeHint === 'Boss'
      ? `${bossProgress.observed} / ${bossProgress.total} tactics observed`
      : enemy.varietyContribution;
    this.codexPreviewText(tile, footer, left + 16, top + 150, w - 32, h - 166, 18, UI_BODY, 'codex-entry-summary');
  }

  private enemyAccent(enemy: CodexEnemyEntry) {
    if (enemy.district === 'Canal Markets') return 0x2fc6c9;
    if (enemy.district === 'Signal Spires') return 0xc9a6ff;
    if (enemy.district === 'High Roost') return 0xe8c24a;
    return 0x7ab8d6;
  }

  private acknowledgeNewCardIds(ids: Iterable<string>) {
    const acknowledged = new Set(ids);
    const account = loadAccount();
    let changed = false;
    acknowledged.forEach((id) => {
      const record = account.cardCollection[id];
      if (!record?.isNew) return;
      delete record.isNew;
      changed = true;
    });
    if (!changed) {
      playUiSound('locked');
      return;
    }
    writeJournaledJson('birdsquad.account', account);
    this.cardCollection = account.cardCollection;
    this.newlyAcquiredCards = new Set(Object.entries(account.cardCollection)
      .filter(([, record]) => record.isNew === true)
      .map(([id]) => id));
    playUiSound('confirm');
    this.renderAll();
  }

  private acknowledgeCurrentNewCard() {
    const id = this.activeSection === 'cards' ? this.detailId : undefined;
    if (!id || !this.newlyAcquiredCards.has(id)) {
      playUiSound('locked');
      return;
    }
    this.acknowledgeNewCardIds([id]);
  }

  private clearAllNewCards() {
    if (this.activeSection !== 'cards' || this.newlyAcquiredCards.size === 0) {
      playUiSound('locked');
      return;
    }
    this.acknowledgeNewCardIds(this.newlyAcquiredCards);
  }

  private cardTagLabel(tag?: CardPersonalTag) {
    if (tag === 'staple') return 'Staple';
    if (tag === 'experiment') return 'Experiment';
    if (tag === 'keepsake') return 'Keepsake';
    return 'None';
  }

  private cardTagAccent(tag?: CardPersonalTag) {
    if (tag === 'staple') return 0x74d7f2;
    if (tag === 'experiment') return 0xc9a6ff;
    if (tag === 'keepsake') return 0x8fd7b2;
    return 0x627184;
  }

  private cycleCurrentCardTag() {
    const id = this.activeSection === 'cards' ? this.detailId : undefined;
    if (!id || !this.discovered.has(id)) {
      playUiSound('locked');
      return;
    }
    const account = loadAccount();
    account.cardTags = sanitizeCardPersonalTags(account.cardTags, account.discoveredCards);
    const order: Array<CardPersonalTag | undefined> = [undefined, ...CARD_PERSONAL_TAGS];
    const current = order.indexOf(account.cardTags[id]);
    const next = order[(Math.max(0, current) + 1) % order.length];
    if (next) account.cardTags[id] = next;
    else delete account.cardTags[id];
    const newMilestones = unlockCollectionMilestones(account);
    writeJournaledJson('birdsquad.account', account);
    this.cardTags = account.cardTags;
    this.accountAchievements = new Set(account.achievements);
    if (newMilestones.length > 0) birdAudio.play('objectiveComplete', 1);
    else playUiSound('confirm');
    this.renderAll();
  }

  private toggleCurrentCardFavorite() {
    const id = this.activeSection === 'cards' ? this.detailId : undefined;
    if (!id || !this.discovered.has(id)) {
      playUiSound('locked');
      return;
    }
    const account = loadAccount();
    const favorites = new Set(account.favoriteCards);
    const favorite = !favorites.has(id);
    if (favorite) favorites.add(id);
    else favorites.delete(id);
    account.favoriteCards = [...favorites];
    writeJournaledJson('birdsquad.account', account);
    if (favorite) this.favoriteCards.add(id);
    else this.favoriteCards.delete(id);
    playUiSound('confirm');
    this.renderAll();
  }

  private toggleCurrentCardShowcase() {
    const id = this.activeSection === 'cards' ? this.detailId : undefined;
    if (!id || !this.discovered.has(id)) {
      playUiSound('locked');
      return;
    }
    const account = loadAccount();
    const showcase = sanitizeCardShowcase(account.showcase, account.discoveredCards);
    const index = showcase.indexOf(id);
    if (index >= 0) showcase.splice(index, 1);
    else if (showcase.length >= CARD_SHOWCASE_LIMIT) {
      playUiSound('locked');
      return;
    } else showcase.push(id);
    account.showcase = showcase;
    writeJournaledJson('birdsquad.account', account);
    this.cardShowcase = showcase;
    playUiSound('confirm');
    this.renderAll();
  }

  private toggleCurrentCardProtection() {
    const id = this.activeSection === 'cards' ? this.detailId : undefined;
    if (!id || !this.cardCollection[id]) {
      playUiSound('locked');
      return;
    }
    const account = loadAccount();
    if (!account.cardCollection[id]) {
      playUiSound('locked');
      return;
    }
    const lockedCards = new Set(this.lockedCards);
    if (lockedCards.has(id)) lockedCards.delete(id);
    else lockedCards.add(id);
    account.lockedCards = [...lockedCards];
    if (!writeJournaledJson('birdsquad.account', account)) {
      playUiSound('locked');
      return;
    }
    this.lockedCards = lockedCards;
    playUiSound('confirm');
    this.renderAll();
  }

  private canOpenCurrentCardInFlightDeck(id = this.detailId) {
    return Boolean(
      id
      && this.returnScene === 'RouteScene'
      && this.activeFlightCardUsage?.cards[id]
    );
  }

  private openCurrentCardInFlightDeck() {
    const id = this.activeSection === 'cards' ? this.detailId : undefined;
    if (!this.canOpenCurrentCardInFlightDeck(id)) {
      playUiSound('locked');
      return;
    }
    playUiSound('confirm');
    this.scene.start('RouteScene', {
      ...(this.returnData ?? {}),
      card: id,
    });
  }

  private toggleCurrentCollectionTarget() {
    const id = this.activeSection === 'cards' ? this.detailId : undefined;
    if (id && this.cardCollection[id]) {
      this.toggleCurrentCardProtection();
      return;
    }
    if (!id || !this.discovered.has(id)) {
      playUiSound('locked');
      return;
    }
    const account = loadAccount();
    const targets = new Set((account.hunt ?? []).filter((targetId) => (
      this.discovered.has(targetId) && !this.cardCollection[targetId] && Boolean(cardLibrary[targetId])
    )));
    const targeted = targets.has(id);
    if (targeted) targets.delete(id);
    else if (targets.size >= COLLECTION_TARGET_LIMIT) {
      playUiSound('locked');
      return;
    } else targets.add(id);
    account.hunt = [...targets];
    writeJournaledJson('birdsquad.account', account);
    this.collectionTargets = targets;
    playUiSound('confirm');
    this.renderAll();
  }

  private renderDossierAction(x: number, y: number, card: Card, name: string,
    label: string, hint: string, action: () => void, selected = false, enabled = true) {
    const prefix = 'codex-card-' + name;
    const hit = quietButton(this, { x, y, width: 264, label, name: prefix + '-hit',
      selected, enabled, kind: 'secondary', focused: this.overlayAction === prefix + '-hit',
      onActivate: () => { this.overlayAction = prefix + '-hit'; action(); } }).setData('cardId', card.id);
    const caption = hit.getData('labelObject') as Phaser.GameObjects.Text;
    caption.setY(y + 11).setName(prefix + '-label').setData('cardId', card.id);
    const shortcut = this.add.text(x, y - 14, hint, {
      fontFamily: UI_FONT, fontSize: '19px', resolution: 2,
      color: enabled ? '#b6c8d2' : '#a2b1ba',
    }).setOrigin(0.5).setName(prefix + '-hint').setData('cardId', card.id);
    this.root.add([hit, caption, shortcut]);
    return hit;
  }

  private renderCardFavoriteControl(x: number, y: number, card: Card) {
    const favorite = this.favoriteCards.has(card.id);
    this.renderDossierAction(x, y, card, 'favorite', favorite ? '★ FAVORITED' : '☆ FAVORITE',
      'Favorite · C / X', () => this.toggleCurrentCardFavorite(), favorite).setData('favorite', favorite);
  }

  private renderCardTagControl(x: number, y: number, card: Card) {
    const tag = this.cardTags[card.id];
    this.renderDossierAction(x, y, card, 'tag', this.cardTagLabel(tag).toUpperCase(),
      'Personal tag · V / L3', () => this.cycleCurrentCardTag(), Boolean(tag)).setData('tag', tag ?? '');
  }

  private renderCardShowcaseControl(x: number, y: number, card: Card) {
    const shown = this.cardShowcase.includes(card.id);
    const full = !shown && this.cardShowcase.length >= CARD_SHOWCASE_LIMIT;
    this.renderDossierAction(x, y, card, 'showcase', shown ? 'SHOWCASED' : full ? 'SHOWCASE FULL' : 'ADD TO SHOWCASE',
      `Flock · G / R3 · ${this.cardShowcase.length}/${CARD_SHOWCASE_LIMIT}`,
      () => this.toggleCurrentCardShowcase(), shown, !full).setData('showcased', shown).setData('full', full);
  }

  private renderCardFlightDeckControl(x: number, y: number, card: Card) {
    this.renderDossierAction(x, y, card, 'flight-deck', 'VIEW IN FLIGHT DECK', 'Active flight · D / RB',
      () => this.openCurrentCardInFlightDeck()).setData('state', this.activeFlightCardUsage?.cards[card.id] ?? '');
  }

  private renderClearNewCardsControl() {
    const count = this.newlyAcquiredCards.size;
    const hit = this.renderCollectionTool(CARD_NEW_X, CARD_NEW_WIDTH, `${count} new card${count === 1 ? '' : 's'}`,
      'Mark seen', 'codex-clear-new-cards', this.focusZone === 'newCards', 0xc9a6ff);
    hit.setData('count', count);
    this.root.getByName('codex-clear-new-cards-kicker')?.setName('codex-clear-new-cards-count');
  }

  private renderCardTargetControl(x: number, y: number, card: Card) {
    if (this.newlyAcquiredCards.has(card.id)) {
      this.renderDossierAction(x, y, card, 'mark-seen', 'NEW / MARK SEEN', 'New card · N / LT',
        () => this.acknowledgeCurrentNewCard());
      return;
    }
    if (this.cardCollection[card.id]) {
      const protectedCard = this.lockedCards.has(card.id);
      this.renderDossierAction(x, y, card, 'protect', protectedCard ? 'PROTECTED' : 'PROTECT CARD',
        'Card safety · T / Y', () => this.toggleCurrentCardProtection(), protectedCard)
        .setData('protected', protectedCard);
      return;
    }
    const targeted = this.collectionTargets.has(card.id);
    const full = !targeted && this.collectionTargets.size >= COLLECTION_TARGET_LIMIT;
    this.renderDossierAction(x, y, card, 'target', targeted ? '◎ TRACKED'
      : full ? `${COLLECTION_TARGET_LIMIT}/${COLLECTION_TARGET_LIMIT} HUNT FULL` : '◎ TRACK',
      'Hunt list · T / Y', () => this.toggleCurrentCollectionTarget(), targeted, !full)
      .setData('targeted', targeted);
  }

  private cardAcquisitionSourceLabel(source: string) {
    switch (source) {
      case 'starter_flock': return 'Starter flock';
      case 'combat_reward': return 'Fight reward';
      case 'route_reward': return 'Route choice';
      case 'market': return 'Canal market';
      case 'snag': return 'Enemy Snag';
      default: return 'Flight claim';
    }
  }

  private cardAcquisitionDateLabel(timestamp: number) {
    const date = new Date(timestamp);
    return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toISOString().slice(0, 10);
  }

  private renderCardJournalPrompt() {
    // The native dialog owns every editor label, field and action in one layout.
    this.root.add(this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2,
      GAME_WIDTH, GAME_HEIGHT, 0x02050a, 0.3).setInteractive().setName('codex-card-journal-scrim'));
  }

  private refreshCardDetailArt(card: Card) {
    if (!card) return;
    const names = new Set(['codex-card-detail-art', 'codex-card-detail-art-pending',
      'codex-detail-art-status', 'codex-detail-art-retry-hit', 'codex-detail-art-retry-label',
      'codex-detail-art-retry-hint', 'codex-card-detail-rarity-frame', 'codex-card-detail-rarity-sheen']);
    for (const node of [...this.root.list]) if (names.has(node.name)) this.root.remove(node, true);
    const index = this.root.list.indexOf(this.root.getByName('codex-card-detail-panel')) + 1;
    const before = this.root.length;
    const key = loadedCardArtKey(this, card), artX = 224, artW = 320, artH = 480;
    if (key && this.textures.exists(key)) {
      const art = this.add.image(artX, 344, key).setDisplaySize(artW, artH).setName('codex-card-detail-art');
      const rarity = String(card.runtime?.rarity ?? 'common');
      const rimColor = rarity === 'legendary' ? 0xf6cf6a : rarity === 'rare' ? 0xf0c050 : rarity === 'uncommon' ? 0x92decc : 0xa4b2c2;
      const frame = this.add.graphics().setName('codex-card-detail-rarity-frame');
      frame.lineStyle(rarity === 'legendary' ? 2.5 : rarity === 'rare' ? 2 : 1.25, rimColor, rarity === 'common' ? 0.45 : 0.88)
        .strokeRoundedRect(artX - artW / 2 + 5, 344 - artH / 2 + 5, artW - 10, artH - 10, 8);
      if (rarity !== 'common') {
        const b = rarity === 'legendary' ? 26 : 18, l = artX - artW / 2 + 3, r = artX + artW / 2 - 3, t = 344 - artH / 2 + 3, bt = 344 + artH / 2 - 3;
        frame.lineStyle(2.5, 0xfff3c9, 0.9);
        for (const [x, y, sx, sy] of [[l, t, 1, 1], [r, t, -1, 1], [l, bt, 1, -1], [r, bt, -1, -1]]) {
          frame.lineBetween(x, y, x + sx * b, y).lineBetween(x, y, x, y + sy * b);
        }
      }
      this.root.add([art, frame]);
      for (const obj of [art, frame]) {
        renderPose(obj, () => {
          if (motion() !== 'full') return undefined;
          const ptr = this.input?.activePointer;
          if (!ptr || (!ptr.x && !ptr.y) || Math.abs(ptr.x - artX) > artW * 0.65 || Math.abs(ptr.y - 344) > artH * 0.6) return undefined;
          const ux = clamp((ptr.x - artX) / (artW / 2), -1, 1), uy = clamp((ptr.y - 344) / (artH / 2), -1, 1);
          return { dx: ux * 3.5, dy: uy * 2.8, scale: 1.015 };
        }, 'dossier-tilt');
      }
    } else {
      this.root.add(this.add.rectangle(artX, 344, artW, artH, 0x141d2b, 0.9).setName('codex-card-detail-art-pending'));
      const failed = Boolean(key && this.failedArt.has(key));
      this.root.add(this.add.text(artX, 320, failed ? 'Artwork unavailable' : 'Loading artwork', {
        fontFamily:UI_FONT, fontSize:'22px', color:UI_SOFT, resolution:2,
      }).setOrigin(0.5).setName('codex-detail-art-status'));
      if (failed) {
        const retry = this.add.rectangle(artX, 382, 240, MIN_SUPPORTED_TOUCH_TARGET, 0x172c3e, 1)
          .setInteractive({useHandCursor:true}).setName('codex-detail-art-retry-hit');
        retry.on('pointerdown', () => this.retryCardArt(card.id));
        this.root.add(retry);
        this.root.add(this.add.text(artX, 382, 'Retry artwork', {fontFamily:UI_FONT,fontSize:'20px',color:UI_BODY,resolution:2})
          .setOrigin(0.5).setName('codex-detail-art-retry-label'));
        this.root.add(this.add.text(artX, 438, 'Or close and reopen this card', {fontFamily:UI_FONT,fontSize:'18px',color:UI_SOFT,resolution:2})
          .setOrigin(0.5).setName('codex-detail-art-retry-hint'));
      }
    }
    for (const [offset, node] of this.root.list.slice(before).entries()) this.root.moveTo(node, index + offset);
  }

  private renderDetail(id: string) {
    const card = cardLibrary[id];
    if (!card) return;
    const scrim = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x05070c, 0.76).setInteractive();
    scrim.on('pointerdown', () => this.closeCodexDetail());
    this.root.add(scrim);

    const px = GAME_WIDTH / 2;
    const py = GAME_HEIGHT / 2;
    const MW = 1200;
    const MH = 672;
    const left = px - MW / 2;
    const right = px + MW / 2;
    const mTop = py - MH / 2;
    const mBottom = py + MH / 2;
    const accentColor = this.cardAccent(card);
    const accentText = this.hexColor(accentColor);
    const isAviary = isAviaryCard(card);
    this.root.add(this.add.rectangle(px, py, MW, MH, 0x0c1420, 0.995).setStrokeStyle(1, accentColor, 0.8).setInteractive().setName('codex-card-detail-panel'));

    // Large card art on the left, at the art's true 2:3 aspect (no distortion).
    const artW = 320;
    const artX = left + 24 + artW / 2;
    this.refreshCardDetailArt(card);

    // Right column is a scrollable viewport (lots of content now). Text is drawn
    // in absolute coords offset by -detailScroll, then clipped by opaque curtains
    // top & bottom (WebGL has no geometry masks).
    const tx = artX + artW / 2 + 26;
    const wrap = right - tx - 32;
    const flightDeckAction = this.canOpenCurrentCardInFlightDeck(card.id);
    const viewTop = 104;
    const viewBottom = 554;
    const viewH = viewBottom - viewTop;
    const flav = this.codexData?.getCardFlavor(card.id);
    const meaning = this.codexData?.getCardMeaning(card.id);
    const accent = accentText;
    let yy = viewTop - this.detailScroll;
    const heading = (t: string, color: string) => {
      const label = this.add.text(tx, yy, t, { fontFamily: UI_FONT, fontSize: '19px', fontStyle: UI_BOLD, color, resolution: 2, wordWrap: { width: wrap } });
      label.setName('codex-card-detail-heading'); this.root.add(label); yy += label.height + 8;
    };
    const para = (t: string, opts: { color?: string; size?: number; italic?: boolean }) => {
      const o = this.add.text(tx, yy, t, { fontFamily: opts.italic ? TOKEN_DISPLAY_FONT : TOKEN_FONT, fontSize: `${Math.max(21, opts.size ?? 21)}px`, resolution: 2, fontStyle: opts.italic ? 'italic' : 'normal', color: opts.color ?? '#cfe0ef', lineSpacing: 3, wordWrap: { width: wrap, useAdvancedWrap: true } });
      o.setName('codex-card-detail-paragraph'); this.root.add(o); yy += o.height;
    };

    // Title block.
    const title = this.add.text(tx, yy, displayName(card), {
      fontFamily: TOKEN_DISPLAY_FONT, fontSize: '29px', color: UI_GOLD, resolution: 2, wordWrap: { width: wrap - 40 }
    });
    title.setName('codex-card-detail-title'); this.root.add(title);
    yy += Math.max(38, title.height + 7);
    const meta = this.add.text(tx, yy, `${cardLabel(card)} / Cost ${card.cost}${flav?.bird ? ` / ${flav.bird}` : ''}`, {
      fontFamily: UI_FONT, fontSize: '19px', fontStyle: UI_BOLD, color: UI_MUTED, resolution: 2, wordWrap: { width: wrap }
    });
    meta.setName('codex-card-detail-meta'); this.root.add(meta);
    yy += Math.max(26, meta.height + 8);

    const artTitle = this.codexData?.getCardArtTitle(card.id);
    const collection = this.cardCollection[card.id];

    // Gameplay first; collection administration remains below the complete rules.
    const rule = (label: string, text: string, color: string) => {
      heading(label, color);
      yy += renderRichText(this, this.root, tx, yy, text, { wrap, fontSize: 22, resolution: 2, baseColor: '#dbe6f2', tooltips: true }) + 18;
    };
    rule('EFFECT', card.text, '#b8cbdc');
    if (card.upgradedText && card.upgradedText !== card.text) rule('PREENED +', card.upgradedText, '#7fe39a');
    if (card.moltText) {
      rule('MOLT ABILITY', card.moltText, '#ffc78f');
      if (card.moltTextUpgraded && card.moltTextUpgraded !== card.moltText) rule('MOLT · PREENED +', card.moltTextUpgraded, '#7fe39a');
    }

    const statLabels: Record<string, string> = {
      cohesion: 'Cohesion', damage: 'Damage', cover: 'Cover', draw: 'Hand Size',
      resonance: 'Resonance/turn', regen: 'Regen/turn', moltPower: 'Molt Power', openSkyGuard: 'Open Sky Guard',
    };
    const statStr = Object.entries(card.runtime.flockStats).map(([k, v]) => `${statLabels[k] ?? k} +${v}`).join(' / ') || 'None';
    heading('FLOCK STATS', '#b8cbdc');
    const statText = this.add.text(tx, yy, statStr, { fontFamily: UI_FONT, fontSize: '21px', resolution: 2, fontStyle: UI_BOLD, color: UI_CYAN, wordWrap: { width: wrap } });
    const statKw = Object.keys(card.runtime.flockStats).map((k) => statLabels[k] ?? k).find((label) => KEYWORDS[label]);
    if (statKw) {
      statText.setInteractive({ useHandCursor: true });
      statText.on('pointerover', () => {
        const bounds = statText.getBounds();
        showKwTooltip(this, statKw, bounds.centerX, bounds.top, statText);
      });
      statText.on('pointerout', () => hideKwTooltip());
    }
    this.root.add(statText);
    yy += statText.height + 24;

    if (artTitle && artTitle !== card.name) {
      para(`Illustration: ${artTitle}\nGameplay name: ${card.name}`, { color: '#a9c5d5' });
      yy += 20;
    }
    heading('COLLECTION STATUS', '#e8c24a');
    para(collection ? 'Collected · Permanent record' : 'Discovered · Not yet collected', { color: accentText });
    yy += 20;
    if (collection) {
      if (this.newlyAcquiredCards.has(card.id)) {
        para('NEW TO COLLECTION / Choose MARK SEEN, press N, or use controller LT to acknowledge this marker.', {
          color: '#eadcff',
          size: 12,
        });
        yy += 5;
      }
      para(
        `COLLECTED / ${collection.timesClaimed} FLIGHT CLAIM${collection.timesClaimed === 1 ? '' : 'S'} / FIRST: ${this.cardAcquisitionSourceLabel(collection.firstSource).toUpperCase()} / ${this.cardAcquisitionDateLabel(collection.firstAcquiredAt)}`,
        { color: '#ffe08a', size: 12 },
      );
      yy += 5;
      para('Permanent collection record. Playable copies, Preens, and transformations remain specific to each flight.', {
        color: '#b8e8f4',
        size: 12,
      });
      yy += 5;
      para(
        this.lockedCards.has(card.id)
          ? 'PROTECTED / Reserved against future conversion or destruction tools. Private, backup-safe, and no effect on play.'
          : 'UNPROTECTED / Choose PROTECT CARD, press T, or use controller Y to reserve it against future destructive tools.',
        { color: this.lockedCards.has(card.id) ? '#ffe08a' : '#91a6b8', size: 12 },
      );
      if (collection.targetCompletedAt) {
        yy += 5;
        para(
          `HUNT COMPLETED / ${this.cardAcquisitionSourceLabel(collection.targetSource ?? collection.firstSource).toUpperCase()} / ${this.cardAcquisitionDateLabel(collection.targetCompletedAt)}`,
          { color: '#ffc09f', size: 12 },
        );
      }
    } else {
      para('DISCOVERED / NOT YET COLLECTED', { color: '#b8e8f4', size: 12 });
      yy += 5;
      para('Seen in an offer or preview. Claim it during a flight to create its permanent collection record.', {
        color: '#a9b9c8',
        size: 12,
      });
      yy += 5;
      para(
        this.collectionTargets.has(card.id)
          ? 'ACTIVE HUNT TARGET / Claiming it records a personal milestone. Reward odds are unchanged.'
          : `Choose ◎ TRACK to add this card to your Hunt List (${this.collectionTargets.size}/${COLLECTION_TARGET_LIMIT}). Reward odds are unchanged.`,
        { color: this.collectionTargets.has(card.id) ? '#ffc09f' : '#91a6b8', size: 12 },
      );
    }
    const folioUsage = this.cardFolioUsage[card.id];
    const activeFlightState = this.activeFlightCardUsage?.cards[card.id];
    yy += 5;
    if (this.activeFlightCardUsage) {
      para(
        activeFlightState
          ? `ACTIVE FLIGHT / 1 PLAYABLE COPY / ${activeFlightState.toUpperCase()}`
          : 'ACTIVE FLIGHT / 0 PLAYABLE COPIES / NOT IN CURRENT DECK',
        { color: activeFlightState ? '#8df4ff' : '#91a6b8', size: 12 },
      );
      yy += 5;
      para(
        activeFlightState
          ? 'Run-specific checkpoint state. Preening or removing this copy does not change permanent ownership or saved Folios.'
          : 'This card remains permanently owned or discovered as shown above; the current flight deck is separate.',
        { color: '#91a6b8', size: 12 },
      );
    } else {
      para('NO ACTIVE FLIGHT / 0 FLIGHT-SPECIFIC PLAYABLE COPIES', {
        color: '#91a6b8',
        size: 12,
      });
      yy += 5;
      para('Permanent ownership and saved Folios remain available independently of a suspended flight.', {
        color: '#91a6b8',
        size: 12,
      });
    }
    if (folioUsage) {
      yy += 5;
      para(
        `SAVED FOLIOS / ${folioUsage.total} TOTAL / ${folioUsage.active} ACTIVE / ${folioUsage.archived} ARCHIVED`,
        { color: folioUsage.active > 0 ? '#b8e8f4' : '#eadcff', size: 12 },
      );
      yy += 5;
      para('Private organization only. Removing or archiving a Folio does not change this card or its collection record.', {
        color: '#91a6b8',
        size: 12,
      });
    }
    yy += 12;

    const acquisition = cardAcquisitionProfile(card.id, card.runtime.kind);
    heading('HOW TO ACQUIRE', '#8df4ff');
    para('PERMANENT / NO ROTATION / NO SEASON / NO STORE GATE', {
      color: '#dffbff',
      size: 12,
    });
    yy += 5;
    para(`AVAILABLE FROM / ${acquisition.paths.map((path) => path.label.toUpperCase()).join(' / ')}`, {
      color: '#b8e8f4',
      size: 12,
    });
    if (acquisition.starterLeaderNames.length > 0) {
      yy += 5;
      para(`STARTER OPTIONS / ${acquisition.starterLeaderNames.map((name) => name.toUpperCase()).join(' / ')}`, {
        color: '#ffe08a',
        size: 11,
      });
    }
    yy += 5;
    para(
      card.runtime.kind === 'snag'
        ? 'Encounter an enemy that inserts this Snag during combat; its permanent collection record is created immediately.'
        : acquisition.paths.some((path) => path.id === 'combat_reward')
          ? 'This card may appear after fights, in card-bearing route choices, or in Canal Market stock.'
          : 'Begin a flight with one of the listed starter Flocks to create its permanent collection record.',
      { color: '#91a6b8', size: 12 },
    );
    yy += 12;

    heading('CARD JOURNAL', '#c9a6ff');
    const journalNote = this.cardJournal[card.id] ?? '';
    const journalText = this.add.text(
      tx + 12,
      yy + 32,
      journalNote || 'No private note yet. Record a combo idea, memory, or collection goal.',
      {
        fontFamily: journalNote ? TOKEN_FONT : TOKEN_DISPLAY_FONT,
        fontSize: '18px',
        fontStyle: journalNote ? 'normal' : 'italic',
        color: journalNote ? '#e7dcff' : '#a99abd',
        lineSpacing: 3,
        wordWrap: { width: wrap - 24, useAdvancedWrap: true },
      },
    );
    const journalHeight = Math.max(72, journalText.height + 56);
    const journalHit = this.add.rectangle(
      tx + wrap / 2,
      yy + journalHeight / 2,
      wrap,
      journalHeight,
      0x17172b,
      0.98,
    )
      .setStrokeStyle(2, UI_FIELD.violet, 0.82)
      .setInteractive({ useHandCursor: true })
      .setName('codex-card-journal-hit')
      .setData('cardId', card.id)
      .setData('hasNote', Boolean(journalNote))
      .setData('noteLength', journalNote.length);
    journalHit.on('pointerover', () => journalHit.setFillStyle(0x211f3a, 1));
    journalHit.on('pointerout', () => journalHit.setFillStyle(0x17172b, 0.98));
    journalHit.on('pointerdown', () => this.openCardJournal());
    this.root.add(journalHit);
    this.root.add(this.add.text(tx + 12, yy + 8, 'PRIVATE  ·  J / START  ·  EDIT', {
      fontFamily: UI_FONT,
      fontSize: '18px',
      fontStyle: UI_BOLD,
      color: '#d9c7ff',
    }).setResolution(2).setName('codex-card-journal-control-label').setData('cardId', card.id));
    this.root.add(journalText.setResolution(2).setName('codex-card-journal-note').setData('cardId', card.id));
    yy += journalHeight + 8;
    para(
      this.cardJournalStatus === 'saved'
        ? 'JOURNAL SAVED / Included in local save backups / excluded from shared deck codes / never affects power.'
        : this.cardJournalStatus === 'failed'
          ? 'JOURNAL SAVE FAILED / The previous note remains unchanged.'
          : 'Included in local save backups / excluded from shared deck codes / never affects power.',
      { color: this.cardJournalStatus === 'failed' ? '#ffb6a6' : '#91a6b8', size: 10 },
    );
    yy += 12;

    if (!this.codexData && this.codexDataPending()) {
      heading(isAviary ? 'AVIARY LEGEND' : 'TAROT MEANING', '#c9a6ff');
      para(isAviary ? 'Loading Aviary notes and bird facts...' : 'Loading tarot notes and bird facts...', { color: '#d9c8ff', italic: true, size: 13 });
      yy += 8;
      heading(isAviary ? 'SIGNAL' : 'UPRIGHT', '#bda8df');
      para('Loading note...', { color: '#cfd9ea', size: 13 }); yy += 8;
      heading(isAviary ? 'SHADOW' : 'REVERSED', '#bda8df');
      para('Loading note...', { color: '#b9a7bd', size: 13 }); yy += 14;
      heading(`ABOUT THE ${(flav?.bird ?? card.bird).toUpperCase()}`, '#e8c24a');
      para('Loading field note...', { color: '#cfe0ef', size: 13 });
      yy += 14;
    } else if (this.codexDataFailed) {
      heading('CODEX NOTES', '#ff9b6a');
      para('Extended Codex notes are unavailable. Gameplay data is still ready.', { color: '#ffd0bd', size: 13 });
      yy += 14;
    }

    // Card meaning - keyword line plus orientation variants.
    if (meaning) {
      heading(isAviary ? 'AVIARY LEGEND' : 'TAROT MEANING', '#c9a6ff');
      if (meaning.core) { para(meaning.core, { color: '#d9c8ff', italic: true, size: 13 }); yy += 8; }
      heading(isAviary ? 'SIGNAL' : 'UPRIGHT', '#bda8df');
      para(meaning.upright, { color: '#cfd9ea', size: 13 }); yy += 8;
      heading(isAviary ? 'SHADOW' : 'REVERSED', '#bda8df');
      para(meaning.reversed, { color: '#b9a7bd', size: 13 }); yy += 14;
    }

    // Real-world bird facts.
    const fact = this.codexData?.getBirdFact(flav?.bird ?? card.bird);
    if (fact) {
      heading(`ABOUT THE ${(flav?.bird ?? card.bird).toUpperCase()}`, '#e8c24a');
      para(fact, { color: '#cfe0ef', size: 13 }); yy += 14;
    }

    const contentBottom = yy + this.detailScroll; // absolute end if scroll were 0
    const SCROLL_PAD = 16; // breathing room below the last line at max scroll
    this.detailMaxScroll = Math.max(0, (contentBottom - viewTop) - viewH + SCROLL_PAD);
    this.detailScrollTarget = clamp(this.detailScrollTarget, 0, this.detailMaxScroll);
    this.detailScroll = clamp(this.detailScroll, 0, this.detailMaxScroll);

    // Clip the scroll viewport (WebGL has no geometry masks, so we paint over the
    // overflow). Two layers: opaque "outside" covers hide anything that bled past
    // the panel edges (above mTop / below mBottom), and panel-bg "inside" curtains
    // restore the panel face over the header/footer scroll gaps. All interactive so
    // they also swallow hovers on keyword tokens scrolled out of view; the outside
    // covers double as click-to-close, matching the scrim.
    const closeDetail = () => this.closeCodexDetail();
    this.root.add(this.add.rectangle(0, 0, GAME_WIDTH, mTop, 0x070a11, 1).setOrigin(0, 0).setInteractive().on('pointerdown', closeDetail));
    this.root.add(this.add.rectangle(0, mBottom, GAME_WIDTH, GAME_HEIGHT - mBottom, 0x070a11, 1).setOrigin(0, 0).setInteractive().on('pointerdown', closeDetail));
    this.root.add(this.add.rectangle(tx - 2, mTop + 1, right - tx + 1, viewTop - mTop - 1, 0x0c1420, 1).setOrigin(0, 0).setInteractive());
    this.root.add(this.add.rectangle(tx - 2, viewBottom, right - tx + 1, mBottom - viewBottom - 1, 0x0c1420, 1).setOrigin(0, 0).setInteractive());
    // Redraw the panel border crisply over the covers.
    this.root.add(this.add.rectangle(px, py, MW, MH, 0x000000, 0).setStrokeStyle(2, accentColor, 1));
    // Artwork, reading navigation and collection actions occupy separate bands.
    const dossierLabel = this.add.text(left + 24, 64, this.cardDossierLabel(card), {
      fontFamily: UI_FONT, fontSize: '18px', fontStyle: UI_BOLD, color: accentText,
    }).setResolution(2).setOrigin(0, 0.5).setName('codex-card-detail-dossier');
    this.root.add(dossierLabel);
    // Tarot identity beside the dossier kicker: suit sigil and numeral.
    const tarot = addTarotMark(this, card.id, 0, 64, 30, 160);
    if (tarot) this.root.add(tarot.setX(dossierLabel.x + dossierLabel.width + 12 + tarot.displayWidth / 2).setName('codex-card-detail-tarot-mark'));
    this.root.add(this.add.rectangle(tx - 14, (viewTop + viewBottom) / 2, 1, viewH, accentColor, 0.35));
    this.root.add(this.add.text(tx, 64, 'CARD REFERENCE', {
      fontFamily: UI_FONT, fontSize: '19px', fontStyle: UI_BOLD, color: UI_MUTED,
    }).setResolution(2).setOrigin(0, 0.5).setName('codex-card-detail-kicker'));
    if (this.detailMaxScroll > 0) {
      this.root.add(this.add.text(tx, 586, this.detailScroll >= this.detailMaxScroll - 1
        ? 'End of entry' : 'Read more · Scroll / ↑ ↓', {
        fontFamily: UI_FONT, fontSize: '18px', color: UI_SOFT,
      }).setResolution(2).setOrigin(0, 0.5).setName('codex-card-detail-reading-status'));
      for (const [name, label, x, delta] of [
        ['back', 'Earlier', right - 200, -1], ['more', '↓ More', right - 80, 1],
      ] as const) {
        const enabled = delta < 0 ? this.detailScrollTarget > 0 : this.detailScrollTarget < this.detailMaxScroll;
        const hit = quietButton(this, { x, y: 586, width: 112, label, enabled,
          name: `codex-card-scroll-${name}`, onActivate: () => {
          this.detailScrollTarget = clamp(this.detailScrollTarget + delta * viewH * 0.7, 0, this.detailMaxScroll);
        } });
        this.root.add(hit);
        this.root.add(hit.getData('labelObject'));
      }
    }
    this.renderCardFavoriteControl(196, 652, card);
    this.renderCardTargetControl(492, 652, card);
    this.renderCardTagControl(788, 652, card);
    this.renderCardShowcaseControl(1084, 652, card);
    if (flightDeckAction) this.renderCardFlightDeckControl(right - 252, 68, card);
    this.renderCodexCloseControl(right - 64, 68, closeDetail);
    if (this.cardJournalInput && this.cardJournalEditingId === card.id) {
      this.renderCardJournalPrompt();
    }
  }

  private renderEnemyDetail(id: string) {
    const enemy = this.allCodexEnemies().find((entry) => entry.id === id);
    if (!enemy) return;
    const scrim = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x05070c, 0.76).setInteractive();
    scrim.on('pointerdown', () => this.closeCodexDetail());
    this.root.add(scrim);

    const px = GAME_WIDTH / 2;
    const py = GAME_HEIGHT / 2;
    const MW = 980;
    const MH = 624;
    const left = px - MW / 2;
    const right = px + MW / 2;
    const mTop = py - MH / 2;
    const mBottom = py + MH / 2;
    const accent = this.enemyAccent(enemy);
    const accentText = `#${accent.toString(16).padStart(6, '0')}`;
    this.root.add(this.add.rectangle(px, py, MW, MH, 0x0c1420, 1).setStrokeStyle(1, accent, 0.8).setInteractive());

    const art = this.enemyArtAsset(enemy);
    const artBoxX = left + 220;
    const artBoxY = py + 24;
    if (art && this.textures.exists(art.key)) {
      const fit = this.fittedTextureSize(art.key, 360, 500);
      const shadow = this.enemyShadowMetrics(art.key, artBoxX, artBoxY, fit.w, fit.h, 360, 500);
      this.root.add(this.add.ellipse(shadow.x, shadow.y, shadow.w, shadow.h, 0x020409, 0.34));
      this.root.add(this.add.image(artBoxX, artBoxY, art.key).setDisplaySize(fit.w, fit.h).setAlpha(0.99).setName('codex-enemy-dossier-art'));
    } else {
      this.root.add(this.add.rectangle(artBoxX, artBoxY, 340, 480, 0x141d2b, 0.9).setStrokeStyle(1, 0x2a3a4d, 0.8));
      this.root.add(this.add.text(artBoxX, artBoxY, enemy.typeHint, {
        fontFamily: UI_FONT, fontSize: '20px', fontStyle: UI_BOLD, color: UI_BODY,
        align: 'center', wordWrap: { width: 280 }
      }).setOrigin(0.5));
    }

    const tx = left + 430;
    const wrap = right - tx - 32;
    const viewTop = mTop + 80;
    const viewBottom = mBottom - 82;
    const viewH = viewBottom - viewTop;
    let yy = viewTop - this.detailScroll;
    const heading = (t: string, color: string) => {
      const label = this.add.text(tx, yy, t, {
        fontFamily: UI_FONT, fontSize: '19px', fontStyle: UI_BOLD, color,
        wordWrap: { width: wrap, useAdvancedWrap: true },
      }).setResolution(2);
      this.root.add(label);
      yy += label.height + 8;
    };
    const para = (t: string, opts: { color?: string; size?: number; italic?: boolean; bold?: boolean; title?: boolean } = {}) => {
      const o = this.add.text(tx, yy, t, {
        fontFamily: opts.italic || opts.title ? TOKEN_DISPLAY_FONT : TOKEN_FONT,
        fontSize: `${Math.max(21, opts.size ?? 21)}px`,
        fontStyle: opts.bold ? 'bold' : opts.italic ? 'italic' : 'normal',
        color: opts.color ?? '#cfe0ef',
        lineSpacing: 3,
        wordWrap: { width: wrap, useAdvancedWrap: true }
      }).setResolution(2);
      this.root.add(o);
      yy += o.height;
    };

    para(enemy.name, { size: 30, title: true, color: UI_GOLD });
    yy += 10;
    para(`${enemy.source === 'encounter' ? 'Appears in flights' : enemy.species} · ${enemy.district} · ${enemy.role}`, { color: UI_MUTED });
    yy += 24;

    heading(enemy.source === 'encounter' ? 'COMBAT ROLE' : 'VARIETY ROLE', '#8df4ff');
    para(enemy.varietyContribution, { size: 13, bold: true, color: '#bceff4' });
    yy += 12;

    const dossier = this.codexBossView(enemy);
    heading(
      enemy.typeHint === 'Boss'
        ? `COMBAT KIT  /  ${dossier.observed} OF ${dossier.total} OBSERVED`
        : enemy.source === 'encounter' ? 'COMBAT KIT' : 'MOVE KIT',
      accentText
    );
    dossier.rows.filter((move) => move.revealed).forEach((move) => {
      para(move.text, {
        size: 20,
        color: move.revealed ? '#dbe6f0' : '#a8b6c5',
        italic: !move.revealed
      });
      yy += 14;
    });
    const hiddenCount = dossier.rows.filter((move) => !move.revealed).length;
    if (hiddenCount) {
      para(`${hiddenCount} Undocumented tactic${hiddenCount === 1 ? '' : 's'} · Face this boss to reveal.`, {
        size: 20, color: '#a8b6c5', italic: true,
      });
      yy += 14;
    }
    yy += 8;

    heading('FIELD NOTE', '#a9c5d5');
    para(enemy.description);
    yy += 20;

    heading('SILHOUETTE', '#e8c24a');
    para(enemy.silhouette, { size: 13 });
    yy += 12;

    heading('FASHION DIRECTION', '#c9a6ff');
    const fashionDirection = enemy.source === 'reserve'
      ? this.codexData?.reserveEnemyFashionDirections[enemy.id]
        ?? (this.codexDataPending() ? 'Loading reserve fashion direction...' : enemy.visualBrief)
      : enemy.visualBrief;
    para(fashionDirection, { size: 13 });
    yy += 12;

    heading('ART CONTRACT', '#7f93a8');
    para(enemy.artPose, { size: 12, italic: true, color: UI_SOFT });

    const contentBottom = yy + this.detailScroll;
    const SCROLL_PAD = 16;
    this.detailMaxScroll = Math.max(0, (contentBottom - viewTop) - viewH + SCROLL_PAD);
    this.detailScrollTarget = clamp(this.detailScrollTarget, 0, this.detailMaxScroll);
    this.detailScroll = clamp(this.detailScroll, 0, this.detailMaxScroll);

    const closeDetail = () => this.closeCodexDetail();
    const curtainX = tx - 24;
    const curtainW = right - curtainX - 1;
    this.root.add(this.add.rectangle(0, 0, GAME_WIDTH, mTop, 0x070a11, 1).setOrigin(0, 0).setInteractive().on('pointerdown', closeDetail));
    this.root.add(this.add.rectangle(0, mBottom, GAME_WIDTH, GAME_HEIGHT - mBottom, 0x070a11, 1).setOrigin(0, 0).setInteractive().on('pointerdown', closeDetail));
    this.root.add(this.add.rectangle(curtainX, mTop + 1, curtainW, viewTop - mTop - 1, 0x0c1420, 1).setOrigin(0, 0).setInteractive());
    this.root.add(this.add.rectangle(curtainX, viewBottom, curtainW, mBottom - viewBottom - 1, 0x0c1420, 1).setOrigin(0, 0).setInteractive());
    this.renderReaderFade(tx, wrap, viewTop, viewBottom);
    this.root.add(this.add.rectangle(px, py, MW, MH, 0x000000, 0).setStrokeStyle(2, accent, 1));
    this.root.add(this.add.text(left + 28, mTop + 18, 'ENEMY FIELD NOTES', {
      fontFamily: UI_FONT, fontSize: '19px', fontStyle: UI_BOLD, color: UI_MUTED,
    }).setResolution(2));

    if (this.detailMaxScroll > 0) {
      for (const [x, delta, label, name] of [[right - 256, -1, 'Earlier ↑', 'back'], [right - 100, 1, 'More ↓', 'more']] as const) {
        const enabled = delta < 0 ? this.detailScrollTarget > 0 : this.detailScrollTarget < this.detailMaxScroll;
        const hit = quietButton(this, { x, y: mBottom - 45, width: 144, label, enabled,
          name: `codex-enemy-scroll-${name}`, onActivate: () => {
          this.detailScrollTarget = clamp(this.detailScrollTarget + delta * viewH * 0.7, 0, this.detailMaxScroll);
        } });
        this.root.add([hit, hit.getData('labelObject')]);
      }
    }

    this.renderCodexCloseControl(right - 68, mTop + 46, closeDetail);
  }
}
