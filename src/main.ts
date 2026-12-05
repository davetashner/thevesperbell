import {
  bindMixer,
  CaptionTracker,
  MixController,
  createBrowserAudioEngine,
  createBrowserAudioPage,
  documentVisibility,
  gameSoundRegistry,
  installGestureUnlock,
  listenerPose,
} from '@audio/index';
import {
  climbDifficultyGrants,
  compileElementFeedback,
  controllerTuningFor,
  ELEMENT_FEEDBACK_ID,
  GAME_CONFIG_ID,
  loadBootContent,
  neighbourScenes,
  SceneNavmeshes,
  type SceneNavmesh,
  compileSurfaceTable,
  materialLoudness,
  SURFACE_TABLE_ID,
  materialPresets,
  PLAYER_CAMERA_ID,
  PLAYER_CONTROLLER_ID,
  PLAYER_CLASSES,
  PERSUASION_ID,
  PLAYER_LOCK_ON_ID,
  RESPAWN_RULES_ID,
  type GameContent,
  type PlayerClass,
} from '@content/index';
import {
  arrowReadout,
  bindArrows,
  readWobbledArrowTransform,
  bindSandboxDummies,
  createSandboxHud,
  dummyReadout,
  installSandboxRules,
  prepareTestbedCombat,
  attachCombatHud,
  attachExhaustionCues,
  attachScreenFeedback,
  attachTargetHud,
  liveLock,
  cameraForward,
  horizontalHalfFov,
  readArrowTransform,
  readDummyTransform,
  readSandboxDummyTransform,
  startTestbedCombat,
  TRAINING_DUMMY,
  type CombatHudGlue,
  type ScreenFeedbackGlue,
  type TargetHudGlue,
  type SandboxHud,
} from '@game/combat/index';
import {
  bindCreatures,
  combatVeto,
  COMBAT_VETO_ID,
  creatureReadout,
  CreatureTelegraphs,
  FloatingBarks,
  formatPerceptionStats,
  CreatureIdleLoops,
  prepareCreatures,
  SceneNavigation,
  sceneCreatureErrors,
  startCreatureDrops,
  startCreatures,
  startSceneNoise,
  viewCentrePoint,
  watchCreatureAi,
  watchPresence,
  type GameCreatures,
} from '@game/creatures/index';
import { browserScopeHost, PageScope, resetRoot } from '@game/page-scope';
import { startRopes } from '@game/climb/ropes';
import { bindBreakLeftovers, BreakWatch, hasBreakables } from '@game/breakables/index';
import {
  bindWorldItems,
  ItemWatch,
  prepareConsumables,
  prepareWorldItems,
  startConsumables,
  startCarry,
  startWorldItems,
} from '@game/items/index';
import { startInventoryUi, type InventoryUi } from '@game/items/inventory-screen';
import { startContainerUi, type ContainerUi } from '@game/items/container-window';
import {
  Conversations,
  conversationCapture,
  createGameDispositions,
  creatureIdOf,
  dialogueVeto,
  DIALOGUE_VETO_ID,
  npcResolver,
} from '@game/conversation/index';
import { speakerNameResolver, speakerPortraitResolver } from '@game/portraits';
import type { DialogueDef } from '@content/types/dialogue';
import { dialogueLogicRegistry } from '@sim/logic/dialogue-kinds';
import { createServiceCatalog, SERVICES_SERVICE } from '@sim/services';
import { SCENE_SERVICE } from '@sim/logic/travel-kinds';
import type { ServiceDef } from '@content/types/service';
import type { QuestDef } from '@content/types/quest';
import { arrivalSpawnOf, completeWake, wakeLine, wakeOffer } from '@game/respawn/index';
import { startRestUi } from '@game/rest/rest';
import { startShopUi } from '@game/shop/shop-window';
import { DUEL_BEHAVIOUR, startDuelUi } from '@game/duel/duel';
import { ContestController } from '@game/contest/controller';
import { startShanghaiUi } from '@game/shanghai/shanghai';
import { contestsIn, installContests } from '@game/contest/install';
import { startContraband } from '@game/items/contraband';
import { startBargeRideUi } from '@game/barge/ride-card';
import { startClassBeatUi, type ClassBeatUi } from '@game/class-beats/class-beats';
import { startEpilogueUi, type EpilogueUi } from '@game/epilogue/epilogue';
import { startReaderUi } from '@game/reader/reader';
import { buildJournal, JournalController, journalSources } from '@game/journal/journal';
import { JournalNotices } from '@game/journal/journal-notices';
import { rumoursOf, startRumourUi, type RumourBook } from '@game/rumours/rumours';
import {
  ContainerWatch,
  hasContainers,
  prepareContainers,
  startContainers,
} from '@game/items/containers';
import {
  doorLeafLooks,
  hasMechanisms,
  liftLooks,
  MechanismWatch,
  readDoorLeaf,
  readLiftPlatform,
  sceneCheckpoints,
  startMechanisms,
} from '@game/mechanisms/index';
import { DoorBarViews } from '@game/mechanisms/door-bars';
import { attachLiftCues, readLiftSound } from '@game/mechanisms/lift-cues';
import { hintReadout, PuzzleWatch, sceneHost, startPuzzles } from '@game/puzzles/index';
import { createCapabilityRegistry, createUnlockBook } from '@game/capabilities';
import { createStudyRules } from '@game/items/book-study';
import { BookReaderController } from '@game/items/book-reader';
import { aimScroll, createScrollRules, type ScrollAim } from '@game/items/scroll-read';
import {
  applyClass,
  classCards,
  createClassRules,
  isPlayerClass,
  kitModel,
  newGameRequest,
  playableClasses,
} from '@game/classes';
import { attachGameAudio, attachGameVfx, soundPositions } from '@game/cues/index';
import { attachSoundCaptions, type SoundCaptionsGlue } from '@game/captions/sound-captions';
import { bindMix, type MixBindings } from '@game/music/mix-bindings';
import { AmbienceController, placeZones } from '@game/ambience/index';
import {
  AdaptiveMusic,
  AlertStingerHooks,
  musicSetFor,
  SceneBeds,
  SceneHums,
  ShopStingers,
} from '@game/music/index';
import { layers } from '@game/index';
import { ActionSampler, inputGlyph, type InputDevice } from '@game/input/index';
import { debugConsoleEnabled } from '@game/debug-console-gate';
import { isSlotId, type SlotId } from '@game/save/slots/ids';
import {
  browserFrameSources,
  CommandQueue,
  createGameLoop,
  InputPlayer,
  InputRecorder,
  type InputLogSegment,
  object3DBinding,
} from '@game/loop/index';
import { installFactRegistry } from '@game/facts';
import { installGameLogic, questsOf } from '@game/logic/index';
import { fireSettleOptions, installGameFire, sceneAirOption } from '@game/fire';
import {
  attachSpellBar,
  attachSpellHud,
  attachSpellReadout,
  bindBolts,
  debugSpellLearner,
  givePlayerMagic,
  installGameMagic,
  statusLookup,
  previewRadius,
  readBoltTransform,
  SpellCaster,
  SpellWheelControl,
  viewRay,
  type GameMagic,
  type SpellCommand,
  type SpellHudGlue,
} from '@game/magic/index';
import { bootPhysics } from '@game/physics-loader';
import {
  formatBudgetWarning,
  impactNoiseOptions,
  installGamePhysics,
  playerFocus,
  propBodies,
} from '@game/physics-objects';
import {
  comfortDefaults,
  createSettingsStore,
  bindDifficulty,
  choiceOf,
  loadDifficultyPresets,
  BindingsEditor,
  bindHoldToggle,
  loadBindings,
  openOptionsMenu,
  type SettingsStore,
} from '@game/settings/index';
import {
  createUiGameBridge,
  PauseController,
  SaveProgress,
  SliceCompleteController,
} from '@game/ui/index';
import {
  createGameLight,
  installGameLight,
  isFire,
  lightProbe,
  lightReadout,
  lightSpawns,
  lightTints,
  lightReaches,
  pendingField,
  probeBox,
  probeGrid,
  selectLights,
  type LightSpawn,
  type Tint,
} from '@game/light/index';
import {
  attachPlayerInput,
  climbHintModel,
  climbHintOf,
  CONTROLLER_HOT_EVENT,
  DeathBeat,
  interactPromptModel,
  lockMarkerModel,
  readControllerFile,
  respawnRulesFrom,
  setupTestbedPlayer,
  type ClimbHint,
  type ControllerHotUpdate,
  type TestbedPlayer,
  attachWaterHud,
  playerWater,
  playerModelCache,
  type WaterHudGlue,
} from '@game/player/index';
import {
  readPhysicsObjectTransform,
  readSceneTransform,
  ndcInView,
  resolveSceneRequest,
  SceneLoader,
  watchSpawnVariants,
} from '@game/scene/index';
import {
  applyCarriedPlayer,
  applyCarriedWorld,
  Arrival,
  carriedClassId,
  peekTransit,
  takeTransit,
  TransitionController,
  type Transit,
} from '@game/transit/index';
import {
  DeathReload,
  takePendingLoad,
  type PendingLoad,
  type PendingLoadStorage,
} from '@game/save/death/index';
import {
  bootMenuRequest,
  opensTitle,
  SaveMenus,
  searchWithoutMenu,
  titleSearch,
  type SaveMenuReadout,
} from '@game/save/menus/index';
import { autosaveReadout, GameAutosave, SafetyVetoes } from '@game/save/autosave/index';
import { describeSave } from '@game/save/describe';
import { createGameSaveRegistry } from '@game/save/sections';
import { SaveSlots } from '@game/save/slots/index';
import { openSaveStore, type OpenedSaveStore } from '@game/save/storage/index';
import { missingFeatures } from '@game/support';
import {
  ArrowFx,
  AwarenessFx,
  attachCorpseDissolves,
  type CorpseGlue,
  DamageVignette,
  FlashLimiter,
  type CombinedLook,
  ElementFeedbackBridge,
  GasFieldPresenter,
  pulseFactor,
  SwingTrails,
  trailTints,
  vfxTextureManifest,
  vfxTextureUrls,
  VfxSystem,
  AmbientVfx,
  emberPlacements,
  scatterAmbient,
} from '@game/vfx/index';
import { createBolt, createGroundMarker, disposeBolt } from '@render/magic/index';
import { createGlSurface, createRenderBootstrap, type GlSurface } from '@render/bootstrap/index';
import { createLeftover, disposeLeftover } from '@render/breakables/index';
import { createWorldItemMesh, disposeWorldItemMesh } from '@render/items/index';
import { createThrowArc } from '@render/player/index';
import {
  createDoorBar,
  createDoorLeaf,
  disposeDoorLeaf,
  MODEL_LEAF_THICKNESS,
} from '@render/mechanisms/index';
import { createLiftPlatform, disposeLiftPlatform } from '@render/mechanisms/lift';
import { createHidingSpotMesh, disposeHidingSpotMesh } from '@render/hiding/index';
import {
  hasHiding,
  HIDING_VETO_ID,
  hidingVeto,
  HidingWatch,
  peekView,
  readHidingSpot,
  spotLooks,
  startHiding,
} from '@game/hiding/index';
import {
  breakArrowShaft,
  createArrowFxRenderer,
  createArrowShaft,
  createSandboxDummy,
  createTrainingDummy,
  disposeArrowShaft,
} from '@render/combat/index';
import { createAwarenessRenderer } from '@render/stealth/awareness';
import {
  createCreatureProxy,
  CreatureDeaths,
  HitFlashes,
  showCreatureTelegraph,
} from '@render/creatures/index';
import { creatureLocomotion } from '@game/creatures/animation';
import { installRepopulationOnRest, repopulateOnArrival } from '@game/creatures/repopulation';
import { AnimationDriver, simAnimReader } from '@game/animation/index';
import { pickVariant, randomSalt, variantFromSearch } from '@render/creatures/variant';
import { createHitVolumeOverlay } from '@render/debug/hit-volumes';
import { applyEnvironment, type EnvironmentView } from '@render/environment/index';
import { applyLook, lookAt, type TimeOfDayLook } from '@game/light/time-of-day';
import { Color, type Object3D } from 'three';
import { createGreyboxView } from '@render/greybox/index';
import { createLightRig } from '@render/light/index';
import { lightOccluded } from '@render/light/occlusion';
import { AnimationController, compileGraph } from '@render/animation/index';
import {
  createPlayerBody,
  loadKnight,
  OcclusionFade,
  playerScreen,
  projectToNdc,
  readPlayerBlade,
  type KnightAssets,
} from '@render/player/index';
import { anyHiddenByBody, CameraShake, liveLook, lookSettings } from '@game/camera/index';
import { createVfxRenderer } from '@render/vfx/index';
import { ElementLooks } from '@render/element-look';
import { setStylizedQuality } from '@render/materials/index';
import { ElementGrounds } from '@render/element-ground';
import { DEATH_TINT, MagicDemo } from '@render/magic-materials/demo';
import {
  parseFocusParam,
  parseMagicParam,
  parseQualityParam,
} from '@render/magic-materials/demo-layout';
import { DEATH_DISSOLVE_SECONDS } from '@render/magic-materials/rules';
import { MagicMaterials } from '@render/magic-materials/index';
import { createTrailRenderer } from '@render/vfx/trails';
import { captureCanvasThumbnail, type CapturedThumbnail } from '@render/thumbnail';
import {
  addCapabilities,
  installStudy,
  announceRespawn,
  installSceneTransitions,
  AttackerDummyComponent,
  classOf,
  equipChanged,
  factChanged,
  goldChanged,
  itemAdded,
  itemRemoved,
  checkCreatureSpawn,
  checkSandboxCommand,
  checkSandboxSpawn,
  DAMAGE_COMPONENTS,
  HIT_VOLUME_COMPONENTS,
  installDebugCommands,
  installGameClock,
  installPlayerDeath,
  isFriendlyToPlayer,
  isPlayerDead,
  LineOfSight,
  LEDGE_HANG_CAPABILITY,
  levelDeltasOf,
  arrowSpawner,
  installRestPolicies,
  installRestLamps,
  persistDroppedItems,
  persistRestingArrows,
  physicsBodiesOf,
  PhysicsObjectComponent,
  playerRespawned,
  playerDied,
  BowComponent,
  playerStart,
  RapierCollisionWorld,
  RapierSightWorld,
  invulnerabilityRule,
  waterAt,
  waterVolumes,
  type WaterVolume,
  creaturesInstalled,
  CreatureComponent,
  PlacementComponent,
  elementFieldOf,
  registerPersistence,
  installSlainFacts,
  registerSceneComponents,
  RespawnRules,
  sceneAuthoredEntities,
  sceneDormantEntities,
  SceneSpawnComponent,
  teleportCommand,
  SpilledComponent,
  testPropSpawners,
  tuneCommand,
  volumeEntered,
  readProperty,
  Rng,
  World,
  WorldPersistence,
  worldItemSpawner,
  zeroHealth,
  createPersuasion,
  DialogueRuntime,
  installTalkGate,
  npcBand,
  climbRefused,
  DamageApplied,
  FirstBloodDuels,
  Died,
  hashWorld,
  type ActionFrame,
  type DebugCommand,
  type DifficultyCommand,
  type ContainerActionCommand,
  type InventoryActionCommand,
  type LearnSpellCommand,
  type SandboxCommand,
  type UseQuickSlotCommand,
  type EntityId,
  gameClockOf,
  type VolumeCrossing,
  type LightEmitterView,
  type RapierPhysics,
  type Vec3,
  EquipmentRules,
  InventoryRules,
  createSurfaceMap,
  NavMesh,
  sceneExits,
} from '@sim/index';
import { installLatencyProbe } from '@tools/perf/latency-probe';
import type { AnimDemo, ArrowDemo, SpellVfxDemo, VfxDemo } from '@tools/dev-kit';
import { ShapeVfxDirector, SpellVfxLibrary, SpellVfxPlayer } from '@game/spell-vfx/index';
import { SpellVfxView } from '@render/spell-vfx/index';
import { SpellDemoFigures } from '@render/spell-vfx/demo';
import {
  CombatHud,
  DamageNumbers,
  DialogueBox,
  TargetBar,
  BossBar,
  HitMarkers,
  DeathFade,
  InteractPrompt,
  JournalHud,
  type JournalModel,
  KitPanel,
  BarkText,
  LockMarker,
  openClassSelect,
  Reticle,
  SpellHotbar,
  SpellWheel,
  reducedMotion,
  ScreenFeedback,
  setMotionPreference,
  SoundCaptions,
  setDyslexiaFont,
  setIndicatorPalette,
  awarenessColour,
  setTextBackdrop,
  setHighContrast,
  UiInputAdapter,
  setTextScale,
  UiRoot,
  WakeLine,
  WaterHud,
} from '@ui/index';
import {
  DEBUG_CAMERA_HINT,
  GAMEPAD_DISCONNECTED_HINT,
  playerControlsHint,
  SANDBOX_HINT,
  sceneErrorMessage,
  sceneLabel,
} from '@ui/scene-hud';
import {
  PHYSICS_FAILED_TEXT,
  AREA_FAILED_TEXT,
  PHYSICS_LOADING_TEXT,
  unsupportedMessage,
  type MissingFeature,
} from '@ui/unsupported';

/** The player's placeholder rig: the grey-box humanoid's animation graph (mw-e02.6). */
const PLAYER_RIG_ID = 'greybox-humanoid';

/** Release saves record until playtest builds are versioned (CHANGELOG: Unreleased). */
const GAME_VERSION = '0.0.0';

/** Where each death → reload readout is published on #app (the e2e reads them). */
const READOUT_ATTRIBUTE = { death: 'death', saved: 'savedGame', loaded: 'loadedSave' } as const;

/** Where each save menu readout is published on #app (the e2e reads them). */
const SAVE_MENU_ATTRIBUTE = {
  title: 'saveMenuTitle',
  list: 'saveMenuList',
  saved: 'saveMenuSaved',
  deleted: 'saveMenuDeleted',
} as const;

/** How long a save waits for a drawn frame to take its thumbnail from. */
const THUMBNAIL_WAIT_MS = 5000;
/** The slice's pass fact (docs/design/vertical-slice.md §5); setting it autosaves (mw-e01.7). */
const SLICE_COMPLETE_FACT = 'slice.complete';

/** Placeholder world seed until new-game/save flows choose one. */
const BOOT_SEED = 1;

/** Everything the game feeds `World.step`: sampled input plus queued debug-console commands. */
type GameCommand =
  | ActionFrame
  | ContainerActionCommand
  | DebugCommand
  | DifficultyCommand
  | InventoryActionCommand
  | LearnSpellCommand
  | SpellCommand
  | SandboxCommand
  | UseQuickSlotCommand;

// The demos and probes (src/tools/dev-kit.ts) are debug-build only: a release build folds this
// import away, so none of them reaches any chunk (mw-e32.18). `dev` is undefined there.
const dev = __DEBUG_CONSOLE__ ? await import('@tools/dev-kit') : undefined;

// Declared before the boot below runs: startRenderer reads it during module evaluation, and a
// `let` used before its line throws (a dev build is unbundled, so it did; mw-ju8.28 follow-up).
// Content is parsed once per page: an in-place area swap (mw-ju8.28) boots the next area from it.
// It is the boot content: a scene's navmesh is fetched when a session enters it (mw-e32.29).
let contentLoad: Promise<GameContent> | undefined;
function gameContent(): Promise<GameContent> {
  contentLoad ??= __DEBUG_CONSOLE__
    ? import('@content/dev-content').then(({ loadDevBootContent }) => loadDevBootContent())
    : Promise.resolve(loadBootContent());
  return contentLoad;
}

// The navmeshes of the scenes this page has entered (mw-e32.29), each fetched (a lazy chunk) and
// validated against its scene once.
let navmeshes: SceneNavmeshes | undefined;
/** The scene `search` (a URL query) asks for, or undefined when content has no such scene. */
function requestedScene(content: GameContent, search: string): string | undefined {
  const request = resolveSceneRequest(
    search,
    content.all('scene').map((scene) => scene.id),
    content.get('game', GAME_CONFIG_ID).startScene.id,
  );
  return request.kind === 'scene' ? request.id : undefined;
}
/** The navmesh of the scene `search` asks for; undefined when it has none. */
function requestedNavmesh(search: string): Promise<SceneNavmesh | undefined> {
  return gameContent().then((content) => {
    navmeshes ??= new SceneNavmeshes(content);
    const scene = requestedScene(content, search);
    return scene === undefined ? undefined : navmeshes.load(scene);
  });
}
/**
 * Once the page is idle, fetches the navmeshes of the scenes next to the one `search` asks for on
 * the world map, so crossing into one does not wait on the network (mw-e32.29).
 */
function prefetchNeighbourNavmeshes(content: GameContent, search: string): void {
  const scene = requestedScene(content, search);
  if (scene === undefined) return;
  const fetchAll = (): void => {
    navmeshes ??= new SceneNavmeshes(content);
    for (const near of neighbourScenes(content, scene)) navmeshes.prefetch(near);
  };
  if ('requestIdleCallback' in globalThis) requestIdleCallback(fetchAll, { timeout: 5000 });
  else setTimeout(fetchAll, 1000);
}

// The canvas and renderer of the page, made by the first area session and kept by every one after
// it (mw-ju8.44); only a page reload ends them.
let glSurface: GlSurface | undefined;

// The knight model, loaded by the first area session and reused by every one after it (mw-e01.22).
const knightModel = playerModelCache(loadKnight, (message, error) => {
  console.warn(message, error);
});
// The AudioContext and decoded-buffer cache of the page (mw-ju8.47): each area session's engine
// builds on them and takes down only its own nodes, so audio keeps running across a swap.
let audioPage: ReturnType<typeof createBrowserAudioPage> | undefined;

const app = document.querySelector<HTMLElement>('#app');
if (app) {
  app.dataset['layers'] = [...layers, 'tools'].join(' ');
  // Player settings (mw-e31.1): per-browser, loaded first; in memory when the browser blocks storage.
  const settings = createSettingsStore({
    storage: () => globalThis.localStorage,
    // A system that asks for reduced motion starts with no camera shake and reduced flashing (mw-e31.7).
    initial: comfortDefaults((q) => globalThis.matchMedia(q)),
  });
  app.dataset['settingsStore'] = settings.persistent ? 'local' : 'memory';
  startRenderer(app, startSaves(app), settings);
}

/** The settings store for one area session: its subscriptions end with the session. */
function scopedSettings(store: SettingsStore, scope: PageScope): SettingsStore {
  return new Proxy(store, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property, target);
      if (typeof value !== 'function') return value;
      if (property !== 'on' && property !== 'onChange') {
        return (...args: unknown[]) => (value as (...a: unknown[]) => unknown).apply(target, args);
      }
      const subscribe = value as (...args: unknown[]) => () => void;
      return (...args: unknown[]) => {
        const off = subscribe.apply(target, args);
        scope.onDispose(off);
        return off;
      };
    },
  });
}

// Opens save storage (mw-e30.2). If the browser blocks IndexedDB the game runs on in-memory saves,
// and the player must be told for as long as that lasts.
async function startSaves(root: HTMLElement): Promise<OpenedSaveStore> {
  const saves = await openSaveStore({
    indexedDB: globalThis.indexedDB,
    storage: globalThis.navigator.storage,
  });
  root.dataset['saveStore'] = saves.store.kind;
  if (saves.warning !== undefined) {
    const banner = document.createElement('p');
    banner.setAttribute('role', 'alert');
    banner.dataset['testid'] = 'save-warning';
    banner.textContent = saves.warning;
    root.prepend(banner);
    console.warn(saves.reason);
  }
  return saves;
}

// Renderer and physics bootstrap (mw-e00.19). Checks the minimum features first so a browser
// without WebGL 2 or WebAssembly gets a readable screen instead of a blank page or uncaught error.
function startRenderer(
  root: HTMLElement,
  saves: Promise<OpenedSaveStore>,
  pageSettings: SettingsStore,
): void {
  // One area session (mw-ju8.28): everything it registers on the page is taken down again by
  // `scope.dispose()` when a crossing swaps the scene in place; the settings store, save store and
  // content cache outlive it.
  const scope = new PageScope(browserScopeHost());
  scope.begin();
  const settings = scopedSettings(pageSettings, scope);
  // An area crossing swaps the scene in place (mw-ju8.28): the hand-off is already in session
  // storage, so the next session boots exactly as a reloaded page would, from the URL it names. It
  // runs after the frame that asked, never inside it; if the swap fails the page reloads instead.
  // The next area's navmesh is fetched first, while this area is still up (mw-e32.29): a fetch that
  // fails reloads the page into the next area rather than leave it half swapped.
  let swapping = false;
  const swapArea = (search: string): void => {
    if (swapping) return;
    swapping = true;
    const reload = (error: unknown): void => {
      console.warn(`in-place area swap failed, reloading: ${String(error)}`);
      location.search = search;
    };
    requestedNavmesh(search).then(() => {
      try {
        scope.dispose();
        resetRoot(root);
        history.replaceState(history.state, '', `${location.pathname}?${search}${location.hash}`);
        startRenderer(root, saves, pageSettings);
      } catch (error) {
        reload(error);
      }
    }, reload);
  };
  const missing = missingFeatures(globalThis);
  if (missing.length > 0) {
    scope.dispose();
    showUnsupported(root, missing);
    return;
  }
  let view;
  try {
    // The canvas and WebGL context are made once and outlive each area session (mw-ju8.44): a swap
    // builds the next scene on them, keeping pointer lock and the compiled shader programs.
    glSurface ??= createGlSurface(root);
    view = createRenderBootstrap({
      container: root,
      surface: glSurface,
      // The game loop below draws each frame after stepping the sim (mw-e00.20).
      animationLoop: false,
      // The greybox scene below replaces the mw-e00.19 placeholder (mw-e00.21).
      placeholderScene: false,
      onFirstFrame: () => {
        root.dataset['firstFrameMs'] = String(Math.round(performance.now()));
      },
    });
  } catch {
    // The context can still fail to create (blocklisted GPU, hardware acceleration off).
    scope.dispose();
    showUnsupported(root, ['webgl2']);
    return;
  }
  const { camera } = view;
  // Listeners the session puts on the surviving canvas end with the session, like the page's.
  scope.watch(view.canvas);
  scope.onDispose(() => {
    view.dispose();
  });

  // ?perf (mw-e00.21 AC-6): times each whole frame callback (sim steps + render submission) and the
  // interval between frames, then logs percentiles once. See src/tools/perf/frame-probe.ts.
  const perf = dev?.parsePerfParam(location.search);
  const browserSources = browserFrameSources(globalThis.window);
  let sources = browserSources;
  if (dev !== undefined && perf !== undefined) {
    const probe = new dev.FramePerfProbe(perf);
    const { scheduler } = browserSources;
    sources = {
      ...browserSources,
      scheduler: {
        request: (callback) =>
          scheduler.request(() => {
            const start = performance.now();
            callback();
            const report = probe.frame(start, performance.now() - start);
            if (report !== undefined) {
              root.dataset['perf'] = JSON.stringify(report);
              const { calls, triangles } = view.renderer.info.render;
              root.dataset['renderInfo'] = JSON.stringify({ calls, triangles });
              console.info(dev.formatPerfReport(report));
            }
          }),
        cancel: (handle) => {
          scheduler.cancel(handle);
        },
      },
    };
  }

  // The debug fly camera (mw-e00.21) drives the view camera directly and hands it back on toggle-off.
  const writeCameraData = (): void => {
    const round = (n: number): number => Math.round(n * 1e4) / 1e4;
    root.dataset['camera'] = JSON.stringify({
      position: camera.position.toArray().map(round),
      quaternion: camera.quaternion.toArray().map(round),
    });
  };
  // ?debug=1 pages publish the view camera every frame, so a test can ask what is in view (mw-ju8.42).
  const publishLiveCamera = new URLSearchParams(location.search).get('debug') === '1';
  const debugCamera =
    dev &&
    new dev.DebugCamera({
      read: () => ({
        position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        rotation: {
          x: camera.quaternion.x,
          y: camera.quaternion.y,
          z: camera.quaternion.z,
          w: camera.quaternion.w,
        },
      }),
      write: ({ position, rotation }) => {
        camera.position.set(position.x, position.y, position.z);
        camera.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
      },
    });

  const hud = document.createElement('div');
  hud.dataset['testid'] = 'scene-hud';
  const label = document.createElement('p');
  label.dataset['testid'] = 'scene-label';
  const hint = document.createElement('p');
  hint.dataset['testid'] = 'debug-camera-hint';
  hint.textContent = DEBUG_CAMERA_HINT;
  const controls = document.createElement('p');
  controls.dataset['testid'] = 'player-controls-hint';
  // The fly camera is a debug tool: a release build has neither it nor its hint.
  hud.append(label, controls);
  if (debugCamera !== undefined) hud.append(hint);
  root.append(hud);

  // Keyboard + mouse and gamepad → one ActionFrame per sim tick (mw-e02.1, mw-e02.9); a click on the
  // canvas takes control (pointer lock) of the player, once there is one (mw-e02.23). A gamepad needs
  // no click: the sampler polls it every tick while the page has focus.
  // Custom bindings saved through the settings store apply at startup (mw-e02.22).
  const savedBindings = loadBindings(settings);
  // Hold or toggle for sprint, crouch, block and aim/draw (mw-e31.3): resolved in the sampler, before
  // the sim, so the sim only sees held or not held. Aim toggles only while the bow is out, so a sword
  // swing is never stuck on; a replayed input log stays on hold, as it was recorded.
  let bowEquipped: () => boolean = () => false;
  let toggleLocked = false;
  const sampler = new ActionSampler({
    bindings: savedBindings.bindings,
    padBindings: savedBindings.gamepad,
    toggleApplies: (action) => action !== 'primaryAttack' || bowEquipped(),
  });
  bindHoldToggle(settings, sampler, () => toggleLocked);
  // The options menu's Key bindings panel edits these live (mw-e31.2): each change saves and the
  // sampler maps the next sample through it.
  const bindingsEditor = new BindingsEditor(settings, (bindings) => {
    sampler.setBindings(bindings);
  });

  // The HUD/menu layer (mw-e00.23). Screens pushed onto it may capture input (gameplay action frames
  // are withheld) and pause the sim; menus need the pointer, so capture releases pointer lock.
  const ui = new UiRoot(root);
  // The motion setting (accessibility.motion) reduces scripted motion, the camera shake included.
  setMotionPreference(ui.element, settings.get('accessibility.motion'));
  settings.on('accessibility.motion', (preference) => {
    setMotionPreference(ui.element, preference);
  });
  // The text size setting (accessibility.textScale) scales every menu and HUD text.
  setTextScale(ui.element, settings.get('accessibility.textScale'));
  settings.on('accessibility.textScale', (scale) => {
    setTextScale(ui.element, scale);
  });
  // Dyslexia-friendly font and the plate behind HUD text (accessibility.dyslexiaFont, .textBackground).
  setDyslexiaFont(ui.element, settings.get('accessibility.dyslexiaFont'));
  settings.on('accessibility.dyslexiaFont', (on) => {
    setDyslexiaFont(ui.element, on);
  });
  // Colour-blind palette for the indicator colours (accessibility.indicatorPalette, mw-e31.8).
  setIndicatorPalette(ui.element, settings.get('accessibility.indicatorPalette'));
  settings.on('accessibility.indicatorPalette', (id) => {
    setIndicatorPalette(ui.element, id);
  });
  setHighContrast(ui.element, settings.get('accessibility.highContrast'));
  settings.on('accessibility.highContrast', (on) => {
    setHighContrast(ui.element, on);
  });
  setTextBackdrop(ui.element, settings.get('accessibility.textBackground'));
  settings.on('accessibility.textBackground', (opacity) => {
    setTextBackdrop(ui.element, opacity);
  });
  // The contextual Interact prompt (mw-e02.5): the player's focus, with the bound key or button.
  const interactPrompt = new InteractPrompt();
  ui.hud.append(interactPrompt.element);
  const uiInput = ui.attachInput({
    window: globalThis.window,
    navigator: globalThis.navigator,
    now: () => performance.now(),
  });
  // The Inventory action (I, View) opens and closes the inventory screen (mw-e17.10), once the world
  // has one: seen in gameplay frames while it is closed, and in the frames drained while it pauses.
  let inventoryUi: InventoryUi | undefined;
  // The journal (mw-e23.6): the Journal action (J) toggles it, and the pause menu opens it.
  let journalUi: JournalController | undefined;
  let journalNotices: JournalNotices | undefined;
  let rumourBook: RumourBook | undefined;
  // The container window and pickup toasts (mw-e18.4), once the player exists.
  let containerUi: ContainerUi | undefined;
  // The pause menu (mw-e01.3), once the world has a player: the Pause action (Esc, P, Menu) opens it
  // from gameplay frames, and resumes from the frames drained while it pauses.
  let pauseUi: PauseController | undefined;
  const bridge = createUiGameBridge({
    ui,
    sampleCommands: (tick) => {
      const frames = sampler.sampleCommands(tick);
      if (frames.some((frame) => frame.inventory.pressed)) inventoryUi?.toggle();
      if (frames.some((frame) => frame.journal.pressed)) journalUi?.toggle();
      if (frames.some((frame) => frame.pause.pressed)) pauseUi?.pausePressed();
      return frames;
    },
    drain: () => {
      const frame = sampler.sample();
      if (frame.inventory.pressed) inventoryUi?.toggle();
      if (frame.journal.pressed) journalUi?.toggle();
      pauseUi?.drained(frame.pause.pressed);
    },
  });
  // The lock-on marker (mw-e02.16) rides the HUD layer over the locked target's lock point.
  const lockMarker = new LockMarker();
  ui.hud.append(lockMarker.element);
  ui.subscribe(({ capturesInput }) => {
    root.dataset['uiCapture'] = String(capturesInput);
    if (capturesInput && document.pointerLockElement !== null) document.exitPointerLock();
    // A menu, dialogue or death screen opening lets toggled actions go; they do not resume after.
    if (capturesInput) sampler.releaseToggles();
  });
  // The controls hint follows the device last used (mw-e02.9 AC-5); a disconnect says so (AC-4).
  let shown: InputDevice | 'gone' | undefined;
  let padGone = false;
  const showControls = (): void => {
    if (player === undefined) return;
    const device = sampler.lastDevice;
    const gone = padGone && device === 'gamepad';
    if ((gone ? 'gone' : device) === shown) return;
    shown = gone ? 'gone' : device;
    root.dataset['inputDevice'] = device;
    const bindings = { keyboardMouse: sampler.bindings, gamepad: sampler.padBindings };
    const glyph = (
      action:
        | 'move'
        | 'jump'
        | 'sprint'
        | 'crouch'
        | 'dodge'
        | 'primaryAttack'
        | 'secondaryAttack'
        | 'ability1'
        | 'ability3',
    ) => inputGlyph(action, device, bindings);
    controls.textContent = gone
      ? GAMEPAD_DISCONNECTED_HINT
      : playerControlsHint(device, {
          move: glyph('move'),
          jump: glyph('jump'),
          sprint: glyph('sprint'),
          crouch: glyph('crouch'),
          dodge: glyph('dodge'),
          attack: glyph('primaryAttack'),
          strongAttack: glyph('ability1'),
          leftHand: glyph('ability3'),
          block: glyph('secondaryAttack'),
        });
  };
  const playerInput = attachPlayerInput(sampler, {
    window: globalThis.window,
    document: globalThis.document,
    element: view.canvas,
    // A menu or an open conversation keeps the pointer free: a click on the canvas does not lock it.
    held: () => ui.capturesInput,
    gamepad: {
      navigator: globalThis.navigator,
      hasFocus: () => document.hasFocus(),
      onConnect: () => {
        padGone = false;
        root.dataset['gamepad'] = 'connected';
      },
      onDisconnect: () => {
        padGone = true;
        root.dataset['gamepad'] = 'disconnected';
      },
    },
  });
  let player: TestbedPlayer | undefined;
  // Talking to NPCs (mw-e22.9), once a scene with a talkable NPC has started.
  let conversations: Conversations | undefined;
  let dialogueFrame: ((nowMs: number) => void) | undefined;
  let dialoguePoll: (() => void) | undefined;
  // Area transitions (mw-e01.11): a page that arrives from another area shows the loading overlay
  // (area name) if it takes longer than half a second to become playable, and publishes how long
  // the whole transition took in #app[data-transit]; a page that leaves hands off through
  // `transitions`, whose `leaving` holds the sim while the page reloads.
  const transitStore = sessionStore();
  const incoming = peekTransit(transitStore);
  const arrival =
    incoming === undefined
      ? undefined
      : new Arrival(incoming, {
          overlayParent: root,
          now: () => Date.now(),
          publish: (readout) => {
            root.dataset['transit'] = JSON.stringify(readout);
          },
        });
  let transitions: TransitionController | undefined;
  // The browser ends pointer lock on Esc itself (and on alt-tab), not always passing the key on:
  // losing the player's lock while nothing else is open pauses the game (mw-e01.3).
  let hadLock = false;
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === view.canvas;
    if (hadLock && !locked) pauseUi?.pointerUnlocked();
    hadLock = locked;
  });

  if (dev !== undefined && debugCamera !== undefined) {
    dev.bindDebugCameraInput(debugCamera, {
      keys: globalThis.window,
      surface: view.canvas,
      onToggle: (active) => {
        root.dataset['debugCamera'] = active ? 'on' : 'off';
        hint.textContent = active ? `${DEBUG_CAMERA_HINT} · ON` : DEBUG_CAMERA_HINT;
        // The fly camera shares WASD: the player lets go of input and the camera while it flies.
        playerInput.enabled = !active;
        if (player) player.drivesCamera = !active;
        writeCameraData();
      },
    });
    root.dataset['debugCamera'] = 'off';
  }

  // Fixed-step sim on requestAnimationFrame (mw-e00.20). The sim owns its physics (mw-e03.35), so the
  // world starts once the physics module has loaded; the dynamic import keeps Rapier and its WASM
  // out of the initial bundle.
  const startWorld = (
    physics: RapierPhysics,
    content: GameContent,
    knight: KnightAssets | undefined,
    navmesh: SceneNavmesh | undefined,
  ): void => {
    scope.onDispose(() => {
      physics.dispose();
    });
    const world = registerSceneComponents(new World<GameCommand>({ seed: BOOT_SEED, physics }));
    // The fact registry (mw-e27.2) on the world's facts: typed declarations, and the former keys
    // that let a save's renamed facts load under their current keys (mw-e27.4).
    installFactRegistry(world.facts, content);
    // The in-game clock (mw-e27.12), first so every system sees the tick's time; its data is game.json.
    installGameClock(world, content.get('game', GAME_CONFIG_ID).clock);
    // The capability registry (mw-e19.2) is the world's, built early so the logic host can grant.
    const capabilities = createCapabilityRegistry(content);
    // The logic host and the quest runtime (mw-e23.11), before any save loads so the quests' fact
    // keys are declared. Dialogue (mw-e22.9) and shops run their effects against `gameLogic.host`;
    // content with no quests installs nothing. The save registry refreshes the quests after a load.
    // Dispositions are the NPCs' opinions of the player (mw-e22.4): blows and thefts move them, and
    // dialogue reads and changes them by NPC id (the creature's content id, `npcResolver`). Their
    // component is added on the first change, so a world where nobody's opinion moves hashes as before.
    const dispositions = createGameDispositions(world, content, () => player?.entity);
    dispositions.listen();
    const gameLogic = installGameLogic(world, {
      world,
      player: () => player?.entity,
      inventory: new InventoryRules(content.all('item')),
      capabilities,
      quests: questsOf(content),
      disposition: { dispositions, resolve: npcResolver(world) },
      services: {
        [SERVICES_SERVICE]: createServiceCatalog(
          content.all('service') as unknown as ServiceDef[],
          dialogueLogicRegistry(),
        ),
        // The scene the player is in, for `inScene` (Mags Oakum's barge fares, mw-e25.15).
        get [SCENE_SERVICE]() {
          return root.dataset['scene'];
        },
      },
    });
    root.dataset['quests'] = String(gameLogic.quests?.ids().length ?? 0);
    // The knight's sword and shield (mw-e04.6): moves, socket tracks, the wood shield and the
    // damage model with the shield rule; and the combat sandbox's tuning (mw-e04.9).
    const combat = prepareTestbedCombat(content);
    // Every creature in content, spawnable by id from scene data and the console (mw-e12.4): the
    // bestiary's (the Forgotten miner, mw-e13.1), plus the frozen fixture creatures in debug builds.
    const creatures: GameCreatures = prepareCreatures(content, combat);
    // Debug commands first (mw-e33.1), so a teleport or cheat is what every later system sees. The
    // sim side is always present; only the console that issues them is dev/playtest-only. Props with
    // a body spawn as physics objects (mw-e33.16), like the scene's own movable props. God mode
    // joins the damage model; the sandbox's dummies are spawnable in every scene (mw-e04.9).
    const props = propBodies(content);
    const propSpawners = testPropSpawners(
      content.all('testprop').map((prop) => prop.id),
      { props, materials: materialPresets(content.all('material')) },
    );
    const spawners = new Map([...propSpawners, ...combat.spawners, ...creatures.spawners]);
    installDebugCommands(world, { spawners, damage: combat.damage });
    // The combat sandbox's rules (mw-e04.9): its commands, attacker metronomes (before the player's
    // action timeline, so a swing starts on its beat) and infinite-health refills.
    installSandboxRules(world, combat);
    const commands = new CommandQueue<GameCommand>();
    let magic: GameMagic | undefined;
    let sceneWater: readonly WaterVolume[] = [];
    // A replayed input log carries its recorded cast commands; live aiming must not add its own.
    let replaying = false;
    let spellHud: SpellHudGlue | undefined;
    let publishSpells: (() => void) | undefined;
    let castSelect: ((id: string) => boolean) | undefined;
    // Aims a scroll's spell from the current view (mw-ju8.17), once the player can cast.
    let scrollAim: ((spellId: string | undefined) => ScrollAim | undefined) | undefined;
    // Takes Interact out of the frame while the player holds a Mage Hand tether (mw-e08.25).
    let tetherShape: ((frame: ActionFrame) => ActionFrame) | undefined;
    // The player's casting (mw-e06.15): turns a gameplay frame into cast commands, once there is a player.
    let castFrame: ((frame: ActionFrame) => readonly SpellCommand[]) | undefined;
    let wheelShape: ((frame: ActionFrame) => ActionFrame) | undefined;
    let spellBar: { frame(): void } | undefined;
    const afterStep: (() => void)[] = [];
    // Contests (mw-opf6): the runner over the logic host, installed before any save loads so a carry
    // or a load finds it. It advances the rivals and time limits once a step; the screens and play
    // input start with the shop UI.
    const contests = installContests(world, {
      contests: contestsIn(content),
      host: gameLogic.host,
      player: () => player?.entity,
    });
    afterStep.push(() => {
      contests.update();
    });
    // The input latency and controller cost probe (mw-e02.8): dev server and perf builds only, on a
    // page with ?latency. In any other build `__LATENCY_PROBE__` is false and all of it is dropped.
    const latency =
      (__LATENCY_PROBE__ || import.meta.env.DEV) &&
      new URLSearchParams(location.search).has('latency')
        ? installLatencyProbe(globalThis)
        : undefined;
    // Swept hitboxes and region-tagged hurtboxes (mw-e04.2). No faction table is loaded yet, so
    // nobody counts as an ally; ?hitboxes draws what the system tests each tick. The hit-volume
    // system itself joins after the player (startTestbedCombat), so swings sweep on their first
    // active tick.
    world.register(...HIT_VOLUME_COMPONENTS, ...DAMAGE_COMPONENTS);
    // Physics objects (mw-e03.39): scene props fall, stack and get knocked about in the sim; bodies
    // near the player never get forced to sleep. Budget warnings go to the console and to the
    // `data-physics-budget` debug attribute.
    const focus = playerFocus(world);
    // The scene's air is the element field's ambient (mw-e03.62), so the scene is looked up before
    // the field is installed (the loader below resolves the same request).
    const bootScene = resolveSceneRequest(
      location.search,
      content.all('scene').map((scene) => scene.id),
      content.get('game', GAME_CONFIG_ID).startScene.id,
    );
    const bootAir =
      bootScene.kind === 'scene' ? sceneAirOption(content.get('scene', bootScene.id)) : {};
    // The light field (mw-e03.37): level geometry goes into physics and the field's occluders through
    // one sink, so a piece that burns away stops blocking both.
    const light = createGameLight(physics);
    installGamePhysics(world, {
      // Breaks spill their contents as props (mw-e03.11).
      breakables: { props, materials: materialPresets(content.all('material')) },
      // Impacts are noises by energy and material (mw-e03.25).
      impactNoise: impactNoiseOptions(content),
      focus: focus.read,
      onBudgetExceeded: (warning) => {
        console.warn(formatBudgetWarning(warning));
        root.dataset['physicsBudget'] = JSON.stringify(warning);
      },
      levelColliders: light.colliders,
      // Spells (mw-e06.15): the pipeline and its systems, before the stimulus system so a spell's
      // heat and light resolve in the tick it is cast.
      afterStimuli: (sim) => {
        installGameFire(sim, content, {
          damage: combat.damage,
          focus: focus.read,
          ...bootAir,
        });
      },
      beforeStimuli: (sim) => {
        magic = installGameMagic(sim, {
          spells: content.all('spell'),
          statuses: content.all('status'),
          miscastTables: content.all('miscast-table'),
          insightRules: content.all('insight-rule'),
          damage: combat.damage,
          collision: new RapierCollisionWorld(physics),
          invulnerable: invulnerabilityRule(combat.moves),
          learn: debugSpellLearner(content),
          sight: new RapierSightWorld(physics),
          creatures: creatures.spawn,
          // Flames are put out in the scene's water (the volumes load with the scene, below).
          water: (point) => waterAt(sceneWater, point) !== undefined,
        });
      },
    });
    installGameLight(world, light.field);
    const hitOverlay = createHitVolumeOverlay();
    hitOverlay.enabled = new URLSearchParams(location.search).has('hitboxes');
    view.scene.add(hitOverlay.object);
    root.dataset['hitboxOverlay'] = hitOverlay.enabled ? 'on' : 'off';

    let dummy: EntityId | undefined;
    // The combat sandbox's frame-data overlay and slow motion (mw-e04.9), in the sandbox scene or
    // with ?frames anywhere.
    let sandboxHud: SandboxHud | undefined;
    // The player's health and stamina bars with damage feedback (mw-e04.10), once it is a combatant.
    let combatHud: CombatHudGlue | undefined;
    let targetHud: TargetHudGlue | undefined;
    // Camera shake, the damage vignette and the low-health grade (mw-e29.5). The shake scale
    // setting and reduced motion (accessibility.motion, else the OS) switch the shake off.
    const shake = new CameraShake();
    const configureShake = (): void => {
      shake.configure(
        settings.get('camera.shakeScale'),
        reducedMotion(ui.element, (q) => globalThis.matchMedia(q)),
      );
    };
    configureShake();
    settings.on('camera.shakeScale', configureShake);
    settings.on('accessibility.motion', configureShake);
    let screenFeedback: ScreenFeedbackGlue | undefined;
    let soundCaptions: SoundCaptionsGlue | undefined;
    let publishedCaptions = '';
    // The breath meter and the sinking warning (mw-e02.14).
    let waterHud: WaterHudGlue | undefined;
    let publishedDummy = '';

    // VFX (mw-e29.1): effects from content, simulated each frame after the sim and the camera have
    // moved, drawn by src/render/vfx. Presentation only: the system reads entity transforms and never
    // writes to the sim. Sockets need skeletons, so entity effects emit from the entity's origin for
    // now. `?vfx` shows the stats overlay; `?vfx=demo` / `?vfx=stress` spawn the test effects.
    const vfxAnchor = (entity: EntityId) =>
      readPhysicsObjectTransform(world, entity) ??
      readDummyTransform(world, entity) ?? // any placed entity: the dummies and the player
      readSceneTransform(world, entity) ??
      readArrowTransform(world, entity); // arrows in flight and at rest: their trails follow them
    // Spell VFX (mw-e29.10): templates by slot, tinted. Each spell's `vfx` block is resolved up front
    // so the tinted effects it needs exist when the VfxSystem is built; with no spell using the
    // block (and no `?spells=demo|<slot>`) this adds no effects and nothing runs per frame.
    const spellLibrary = new SpellVfxLibrary(
      content.all('spell-vfx-template'),
      content.all('vfx-effect'),
    );
    for (const spell of content.all('spell')) spellLibrary.resolve(spell.vfx);
    const spellDemoSteps = dev?.parseSpellDemoParam(location.search);
    if (dev !== undefined && spellDemoSteps !== undefined) {
      for (const block of Object.values(dev.spellDemoBlocks())) spellLibrary.resolve(block);
    }
    let spellDemo: SpellVfxDemo | undefined;
    const vfx = new VfxSystem({
      effects: [...content.all('vfx-effect'), ...spellLibrary.derivedEffects()],
      anchors: (entity, socket) => spellDemo?.anchor(entity, socket) ?? vfxAnchor(entity),
    });
    // VFX cue sheets (mw-e29.3): the same sim events as the audio cue sheets spawn effects — hit
    // dust and sparks, the parry flash, impact puffs, break debris, burning loops. Event-driven, so
    // nothing runs per frame while no effect is live.
    attachGameVfx({
      world,
      vfx,
      sheets: content.all('vfx-cue-sheet'),
      materials: content.all('material'),
      arrows: content.all('arrow'),
      locate: vfxAnchor,
      now: () => performance.now(),
    });
    // Arrow effects (mw-e29.11) that are not particles: the wet decal, noise ring, rope unfurl,
    // stuck-arrow wobble and broken shaft, from the same arrowImpact event as the cue sheets.
    const arrowShafts = new Map<EntityId, Object3D>();
    const arrowFx = new ArrowFx({
      world,
      arrows: content.all('arrow'),
      now: () => performance.now(),
      reducedMotion: () => reducedMotion(ui.element, (q) => globalThis.matchMedia(q)),
      breakShaft: (entity) => {
        const shaft = arrowShafts.get(entity);
        if (shaft === undefined) return false;
        breakArrowShaft(shaft);
        return true;
      },
    });
    arrowFx.attach();
    const arrowFxView = createArrowFxRenderer(view.scene);
    // Awareness feedback (mw-e29.12): the indicator over each alerted creature, and the two assists
    // (last-known-position ghost, noise ripple), both off unless the player turns them on. Read-only
    // over the sim; `?awareness=demo` lines up stand-ins in every state for the e2e and screenshots.
    const awarenessDemo = dev?.parseAwarenessDemoParam(location.search) === true;
    // Publishes #app[data-awareness] for the e2e only: this is built every frame otherwise.
    const awarenessProbe =
      awarenessDemo || new URLSearchParams(location.search).get('debug') === '1';
    const awarenessFx = new AwarenessFx({
      world,
      now: () => performance.now(),
      ghostEnabled: () => settings.get('gameplay.lastKnownMarker'),
      ripplesEnabled: () => settings.get('gameplay.noiseRipples'),
      // Shopkeepers and the Watch are friends: they greet, they do not hunt (mw-e09.5).
      friendly: (entity) => isFriendlyToPlayer(world, creatures.spawn.factions, entity),
      reducedMotion: () => reducedMotion(ui.element, (q) => globalThis.matchMedia(q)),
      colourOf: (state) => awarenessColour(settings.get('accessibility.indicatorPalette'), state),
      listener: () =>
        player === undefined ? undefined : world.get(player.entity, PlacementComponent),
      ...(dev !== undefined &&
        awarenessDemo && {
          agents: (into) => {
            const at =
              player === undefined ? undefined : world.get(player.entity, PlacementComponent);
            const origin = at ?? view.camera.position;
            // The camera's forward (0, 0, -1) turned by its rotation, flattened to a heading.
            const q = view.camera.quaternion;
            const forwardX = -2 * (q.x * q.z + q.w * q.y);
            const forwardZ = -(1 - 2 * (q.x * q.x + q.y * q.y));
            return dev.awarenessDemoAgents(origin, Math.atan2(-forwardX, -forwardZ), into);
          },
        }),
    });
    awarenessFx.attach();
    const awarenessView = createAwarenessRenderer(view.scene);
    let publishedAwareness = '';
    let lastDemoNoise = -Infinity;
    let demoNoises = 0;
    // Element state feedback (mw-e03.28): burning, wet, frozen and charged things get their VFX,
    // mesh look and cue from the element-feedback table, by property, never entity type. Gas in
    // the element field (smoke, steam) is drawn as clouds. Both read the sim and never write to it.
    const elementTable = compileElementFeedback(
      content.get('element-feedback', ELEMENT_FEEDBACK_ID),
    );
    const motionReduced = (): boolean => reducedMotion(ui.element, (q) => globalThis.matchMedia(q));
    const elements = new ElementFeedbackBridge({
      table: elementTable,
      vfx,
      events: world.events,
      isAlive: (entity) => world.isAlive(entity),
      boundsOf: (entity) => {
        const placement = world.get(entity, PlacementComponent);
        const at = placement ?? vfxAnchor(entity)?.position;
        return at === undefined
          ? undefined
          : {
              position: { x: at.x, y: at.y, z: at.z },
              radius: placement?.radius ?? 0,
            };
      },
      reducedMotion: motionReduced,
      playCue: (cue, entity) => {
        if (sounds.get(cue) !== undefined && audio.context?.state === 'running') {
          audio.play(cue, { entity });
        }
      },
    });
    elements.attach();
    const gasClouds = new GasFieldPresenter({
      rules: elementTable.fields,
      vfx,
      field: () => {
        try {
          return elementFieldOf(world);
        } catch {
          return undefined;
        }
      },
      reducedMotion: motionReduced,
    });
    const elementLooks = new ElementLooks();
    const elementGrounds = new ElementGrounds(view.scene, {
      textureUrl: vfxTextureUrls(vfxTextureManifest()),
      objectOf: (entity) => sync.objectOf(entity) as Object3D | undefined,
    });
    // The magical material library (mw-e29.7): dissolve, fresnel glow, heat haze, rune decals,
    // emissive pulse and soft particles in one look. Heat haze is High only; ?quality=low forces
    // Low, otherwise the Graphics quality setting decides. ?magic lays the materials out as a testbed.
    const magicLooks = new MagicMaterials({
      renderer: view.renderer,
      tier: parseQualityParam(location.search) ?? settings.get('display.quality'),
      reducedMotion: motionReduced,
    });
    // The stylized material (mw-e37.13) drops normal maps on Low.
    setStylizedQuality(parseQualityParam(location.search) ?? settings.get('display.quality'));
    settings.on('display.quality', (tier) => {
      if (parseQualityParam(location.search) !== undefined) return;
      magicLooks.setTier(tier);
      setStylizedQuality(tier);
    });
    const magicMode = parseMagicParam(location.search);
    let magicDemo: MagicDemo | undefined;
    let publishedMagic = '';
    // ?corpses publishes how many creature corpses are dissolving and how many have gone.
    const corpsesProbe = new URLSearchParams(location.search).has('corpses');
    let publishedCorpses = '';
    let publishedElements = '';
    // ?elements publishes the element feedback counters on #app[data-elements] (the e2e probe).
    const elementsProbe = new URLSearchParams(location.search).has('elements');
    // Textures load by asset id from the texture manifest: generated placeholders (mw-e29.2) until
    // approved art replaces them under the same ids.
    // The spell ring and beam drawings, and the testbed that shows every slot (?spells=...).
    const spellView = new SpellVfxView(view.scene, magicLooks, motionReduced);
    const spellPlayer = new SpellVfxPlayer({
      vfx,
      anchors: (entity, socket) => spellDemo?.anchor(entity, socket) ?? vfxAnchor(entity),
      surfaces: spellView,
    });
    // Area, cone, beam and volume deliveries (mw-e06.26) drawn from their sim events. A crossing
    // swaps this scene out, so it closes every drawing and stops listening with the page scope.
    const spellsById = new Map(content.all('spell').map((spell) => [spell.id, spell] as const));
    const shapeVfx = new ShapeVfxDirector({
      events: world.events,
      player: spellPlayer,
      spells: (id) => spellsById.get(id),
      resolve: (spell) => spellLibrary.resolve(spell.vfx),
    });
    scope.onDispose(() => {
      shapeVfx.dispose();
      spellView.dispose();
    });
    let spellDemoFigures: SpellDemoFigures | undefined;
    let publishedSpellVfx = '';
    if (dev !== undefined && spellDemoSteps !== undefined) {
      spellDemo = new dev.SpellVfxDemo(spellPlayer, spellLibrary, spellDemoSteps);
      spellDemoFigures = new SpellDemoFigures(view.scene, magicLooks);
    }
    // Ambient environment effects (mw-e29.14): the scene's dust, fireflies, leaves, fog and drips,
    // and embers on its burning light sources, made when the scene loads (below). Ambient effects
    // share at most a quarter of the particle budget; nothing here touches the sim.
    let ambientVfx: AmbientVfx | undefined;
    scope.onDispose(() => {
      ambientVfx?.dispose();
    });
    const vfxView = createVfxRenderer(view.scene, {
      textureUrl: vfxTextureUrls(vfxTextureManifest()),
    });
    // Weapon swing trails and the charge glow (mw-e29.6): ribbons along the swept hit volume during
    // a move's active frames, tinted by its dominant damage type, and a glow that steps up while a
    // heavy is held. Created with the player; focused arrows get trails once the focus rule
    // (mw-e05.4) can say which are focused.
    let swingTrails: SwingTrails | undefined;
    const trailView = createTrailRenderer(view.scene);

    // Audio (mw-e28.2): the cue sheets turn sim events (hits, stagger, deaths, physics impacts) into
    // sounds from the sound manifest — the synthesised placeholder pack until final SFX land. The
    // context starts on the first click or key press (autoplay policy); until then nothing plays.
    // Positional sounds follow their entity; the listener follows the camera each frame. The e2e
    // reads the context state and the latest cues from #app[data-audio].
    const sounds = gameSoundRegistry();
    audioPage ??= createBrowserAudioPage();
    const audio = createBrowserAudioEngine({
      registry: sounds,
      page: audioPage,
      dev: import.meta.env.DEV,
      entityPosition: soundPositions(world, [
        readLiftSound, // a lift's sounds ride with its cage (mw-e42.27)
        readPhysicsObjectTransform,
        readDummyTransform, // any placed entity: the dummies and the player
        readSceneTransform,
      ]),
    });
    scope.onDispose(() => {
      audio.dispose();
    });
    installGestureUnlock(document, audio);
    // The saved mix applies now, before the context exists and so before the first sound (mw-e28.5).
    bindMixer(audio, settings, documentVisibility(document));
    // Snapshots and ducks layer over the player's volumes (mw-e28.9); the sim's alert states, parries
    // and the pause menu drive them (bindMix, per world). Ducks release on a presentation timer so
    // they end while the sim is paused too.
    const mix = new MixController(audio);
    let mixBindings: MixBindings | undefined;
    setInterval(() => {
      mix.update(performance.now());
    }, 50);
    const recentCues: string[] = [];
    // How many cues have played in all: a reader of the last ten can tell how many are new (mw-e33.18).
    let playedCues = 0;
    attachGameAudio({
      world,
      engine: audio,
      registry: sounds,
      sheets: content.all('cue-sheet'),
      materials: content.all('material'),
      // Swing whooshes play each move's own sound (mw-e28.4); footsteps read the ground's material.
      moves: content.all('move'),
      // Arrows layer their own impact sounds (a water splash) over the surface's (mw-e05.19).
      arrows: content.all('arrow'),
      // Creatures' own sounds: barks, hurt, death, footsteps and telegraphs (mw-e28.8).
      creatures: content.all('creature'),
      now: () => performance.now(),
      onPlay: (cue) => {
        playedCues++;
        recentCues.push(cue);
        if (recentCues.length > 10) recentCues.shift();
      },
      // Sound captions (mw-e28.14): flagged cues also show as text with a direction, audio or not.
      onCaption: (caption) => {
        soundCaptions?.trigger(caption);
      },
      positionOf: soundPositions(world, [
        readPhysicsObjectTransform,
        readDummyTransform,
        readSceneTransform,
      ]),
    });
    let publishedAudio = '';
    const publishAudio = (): void => {
      const { state, voices } = audio.stats();
      const json = JSON.stringify({ state, voices, cues: recentCues, played: playedCues });
      if (json !== publishedAudio) root.dataset['audio'] = publishedAudio = json;
    };
    const vfxMode = dev?.parseVfxParam(location.search);
    let vfxDemo: VfxDemo | undefined;
    // ?arrows=demo|<id> looses the shipped arrows at the back wall and publishes what the arrow
    // effects are doing on #app[data-arrow-fx] (the e2e probe, mw-e29.11).
    const arrowDemoOrder = dev?.parseArrowDemoParam(location.search);
    let arrowDemo: ArrowDemo | undefined;
    let publishedArrowFx = '';
    let vfxStats: HTMLElement | undefined;
    let vfxStatsAgeMs = Infinity;
    if (vfxMode !== undefined) {
      vfxStats = document.createElement('pre');
      vfxStats.dataset['testid'] = 'vfx-stats';
      hud.append(vfxStats);
    }
    const showVfxStats = (elapsedMs: number): void => {
      vfxStatsAgeMs += elapsedMs;
      if (dev === undefined || vfxStats === undefined || vfxStatsAgeMs < 250) return;
      vfxStatsAgeMs = 0;
      const stats = vfx.stats();
      vfxStats.textContent = dev.formatVfxStats(stats);
      root.dataset['vfx'] = JSON.stringify(stats);
      if (ambientVfx !== undefined) root.dataset['ambientVfx'] = JSON.stringify(ambientVfx.stats());
    };

    // What creatures say as their alert state changes (mw-e09.13), as text over their heads: the
    // barks the player is in earshot of, fading with distance. #app[data-barks] is the e2e's view.
    const barkText = new BarkText();
    ui.hud.append(barkText.element);
    const floatingBarks = new FloatingBarks({
      world,
      player: () => player?.entity,
      now: () => performance.now(),
    });
    let publishedBarks = '';
    scope.onDispose(() => {
      floatingBarks.dispose();
      barkText.element.remove();
    });

    // The creatures now (mw-e12.4 e2e): how many, how many drawn and in view, of which kinds.
    let publishedCreatures = '';
    const publishCreatures = (): void => {
      const readout = creatureReadout(
        world,
        (entity) => sync.has(entity),
        (point) => projectToNdc(camera, point),
      );
      const json = JSON.stringify(readout);
      if (json !== publishedCreatures) root.dataset['creatures'] = publishedCreatures = json;
    };

    // Rendered light mirrors the sim's light field (mw-e03.37): the greybox fill and sun follow its
    // environment, a capped pool of point/spot lights follows the emitters nearest the camera. The
    // e2e reads sim and rendered light of the scene's lit spawns from #app[data-lights], and with
    // ?lightprobe the sim level at visible floor points from #app[data-light-probe]: the first floor
    // piece's, or with ?lightprobe=minX,minZ,maxX,maxZ that box's at the same height (mw-e37.444).
    // Each drawn light is masked to where the sim's field lets it reach (mw-e37.444), so a lamp's
    // glow stops at a wall and shows only through an opening, as guards see it.
    const lightRig = createLightRig(view.scene, {
      reaches: (entity, at) => lightReaches(light.field, entity, at),
    });
    scope.onDispose(() => {
      lightRig.dispose();
    });
    const sightWorld = new RapierSightWorld(physics);
    const probeLight = new URLSearchParams(location.search).has('lightprobe');
    let watchedLights: readonly LightSpawn[] = [];
    let probePoints: readonly Vec3[] = [];
    let shownEnvironment: unknown;
    let shownMinute = -1;
    let sceneLook: TimeOfDayLook | undefined;
    let environmentView: EnvironmentView | undefined;
    let sceneTints: ReadonlyMap<EntityId, Tint> = new Map();
    let publishedLights = '';
    let publishedLightProbe = '';
    const drawLights = (): void => {
      const { field } = light;
      // A scene with a day and night look (mw-ju8.43) has the renderer's ambient, key light and sky
      // follow the game clock; the sim field keeps the static levels.
      const minute = sceneLook === undefined ? -1 : (gameClockOf(world)?.time().minute ?? -1);
      if (field.environment !== shownEnvironment || minute !== shownMinute) {
        shownEnvironment = field.environment;
        shownMinute = minute;
        if (sceneLook === undefined || minute < 0) {
          greybox.setEnvironment(field.environment);
        } else {
          const look = lookAt(sceneLook, minute);
          greybox.setEnvironment(applyLook(field.environment, look));
          if (look.sky !== undefined) view.scene.background = new Color(look.sky);
          // The procedural sky dome (mw sky pipeline) follows the same clock and blended sky colour.
          environmentView?.setSky(look.sky, minute);
          // Its fog colour too (mw-e29.21), so a forest's pale day haze turns to night murk.
          environmentView?.setFog(look.fog);
        }
      }
      const chosen = selectLights(field.lights(), camera.position, lightRig.caps);
      const withFire = (l: LightEmitterView) => ({
        ...l,
        fire: isFire(world, l),
        tint: l.entity === null ? undefined : sceneTints.get(l.entity),
      });
      const drawn = lightRig.sync(chosen.points.map(withFire), chosen.spots.map(withFire));
      if (watchedLights.length > 0) {
        const readout = lightReadout(world, field, watchedLights, drawn);
        const key = JSON.stringify(readout.spawns);
        if (key !== publishedLights) {
          publishedLights = key;
          root.dataset['lights'] = JSON.stringify(readout);
        }
      }
      if (probeLight && probePoints.length > 0) {
        const samples = lightProbe(
          field,
          probePoints,
          (point) => projectToNdc(camera, point),
          (point) => sightWorld.firstCrossing(camera.position, point) === undefined,
        );
        const json = JSON.stringify(samples);
        if (json !== publishedLightProbe) root.dataset['lightProbe'] = publishedLightProbe = json;
      }
    };

    // Arrows (mw-e05.21): every arrow the sim flies or rests gets a grey-box shaft after each step.
    // Once any arrow exists, the e2e reads them from #app[data-arrows]; until then nothing is done.
    let arrowsSeen = false;
    let publishedArrows = '';
    const drawArrows = (): void => {
      const bound = bindArrows(world, sync, (entity) => {
        const shaft = createArrowShaft();
        view.scene.add(shaft);
        arrowShafts.set(entity, shaft);
        return {
          ...object3DBinding(shaft, (v, e) =>
            readWobbledArrowTransform(v, e, arrowFx.wobble.bind(arrowFx)),
          ),
          dispose: (object: Object3D) => {
            arrowShafts.delete(entity);
            disposeArrowShaft(object);
          },
        };
      });
      if (bound > 0) arrowsSeen = true;
    };
    const publishArrows = (): void => {
      if (!arrowsSeen) return;
      const readout = arrowReadout(
        world,
        (entity) => sync.has(entity),
        (point) => projectToNdc(camera, point),
      );
      const json = JSON.stringify(readout);
      if (json !== publishedArrows) root.dataset['arrows'] = publishedArrows = json;
    };

    // The death beat (mw-e01.8): the camera pull-back and fade between the player's death and the
    // death screen. Set up once the player and the death screen exist (below).
    let deathBeat: DeathBeat | undefined;
    // The line shown on waking after a death (mw-e42.5).
    let wakeLineHud: WakeLine | undefined;
    // The slice-complete card (mw-e01.18), opened the frame after slice.complete turns true.
    let sliceCard: SliceCompleteController | undefined;
    // The epilogue slideshow (mw-e39.40): plays when the epilogue quest starts; the console previews it.
    let epilogueUi: EpilogueUi | undefined;
    // The class arrival and class beats (mw-aw1y): the narration window after a class is picked at the
    // front door, and a class's own text when a trigger fires. #app[data-class-beat] is the e2e's readout.
    let classBeatUi: ClassBeatUi | undefined;
    let captureAfterRender: ((capture: Promise<CapturedThumbnail>) => void) | undefined;
    // A save's thumbnail (mw-e30.11): the next drawn frame, or the placeholder when no frame comes
    // (a hidden tab). Manual saves and autosaves both take one.
    const captureThumbnail = (): Promise<CapturedThumbnail> =>
      new Promise<CapturedThumbnail>((resolve, reject) => {
        captureAfterRender = (capture) => {
          capture.then(resolve, reject);
        };
        setTimeout(() => {
          reject(new Error('no frame was drawn for the thumbnail'));
        }, THUMBNAIL_WAIT_MS);
      });
    // The scene's checkpoint volumes (mw-e01.4), which request autosaves (mw-e01.7).
    let isCheckpoint: ((crossing: VolumeCrossing) => boolean) | undefined;
    // The title screen is the front door (mw-e01.2): a page naming no scene, new-game choice or menu
    // boots the game's start scene with the title menu over it, and its New Game opens class
    // selection right there (`startNewGame`), with no reload. The e2e reads the timings (page-relative
    // milliseconds) from #app[data-front-door]: the title shown, New Game pressed, the class applied.
    const titleFirst = opensTitle(location.search);
    let startNewGame: ((back: () => void) => void) | undefined;
    const frontDoor: { titleMs?: number; newGameMs?: number; playableMs?: number } = {};
    const markFrontDoor = (step: keyof typeof frontDoor): void => {
      frontDoor[step] = Math.round(performance.now());
      root.dataset['frontDoor'] = JSON.stringify(frontDoor);
    };
    let lastFrameMs: number | undefined;
    const interactions: { tick: number; verb: string; spawn: string | null }[] = [];
    // Animated demo characters in the testbed (mw-e02.20), and the probe the e2e reads.
    let animation: AnimDemo | undefined;
    let creatureAnimation: AnimationDriver | undefined;
    let creatureDeaths: CreatureDeaths | undefined;
    let corpseDissolves: CorpseGlue | undefined;
    let creatureIds: (() => number[]) | undefined;
    let hitFlashes: HitFlashes | undefined;
    let frameClock: ((ms: number) => void) | undefined;
    let playerFade: OcclusionFade | undefined;
    let climbHint: ClimbHint | undefined;
    let publishedProbe = '';
    // The AI debug overlay (mw-e11.17): loaded with the debug console (below), so release builds
    // never have it. `ai.freeze` holds the sim through simPaused; it draws before each render.
    let aiDebug: { held(): boolean; frame(): void; dispose(): void } | undefined;
    // The field debug overlay (mw-e03.29): loaded with the console too; undefined in release builds.
    let fieldDebug: { frame(): void } | undefined;
    let worldState: { frame(): void } | undefined;
    // Debug pages only (mw-e01.9): the input log's recorder or replay runs just before each sample.
    let beforeSample: ((tick: number) => void) | undefined;
    // While a replay still has inputs to play, the slice-complete card stays shut: its opening (in a
    // draw, so at a tick that depends on how frames batch the steps) would gate the sampled inputs
    // from that tick on, and release the pointer lock, which releases the held keys, so the replay's
    // movement would end a tick or more earlier or later from run to run (mw-e06.8).
    let replayPlaying: () => boolean = () => false;
    const { loop, sync } = createGameLoop({
      world,
      sources,
      // Queued debug-console commands pass even while a UI screen withholds gameplay frames.
      sampleCommands: commands.sampler((tick) => {
        beforeSample?.(tick);
        const frames = bridge.sampleCommands(tick);
        if (castFrame === undefined) return frames;
        // With the quick-select wheel open, look moves its pointer instead of the view.
        const wheeled = wheelShape === undefined ? frames : frames.map(wheelShape);
        const shaped = tetherShape === undefined ? wheeled : wheeled.map(tetherShape);
        // The cast controller reads Interact before the held tether takes it out of the frame.
        return [...shaped, ...wheeled.flatMap(castFrame)];
      }),
      simPaused: () =>
        bridge.simPaused() || aiDebug?.held() === true || transitions?.leaving === true,
      // A pausing menu's queued command (the inventory's Use, Drop…) still runs, one tick a frame;
      // while `ai.freeze` holds the sim, queued commands wait for `ai.step`.
      stepWhilePaused: () => aiDebug?.held() !== true && commands.size > 0,
      onStep: () => {
        player?.onStep();
        animation?.driver.capture();
        creatureAnimation?.capture();
        for (const hook of afterStep) hook();
      },
      draw: (frame) => {
        uiInput.poll();
        dialoguePoll?.();
        bridge.frame();
        const { timeMs } = frame;
        dialogueFrame?.(timeMs);
        const elapsedMs = timeMs - (lastFrameMs ?? timeMs);
        if (debugCamera?.update(elapsedMs) || publishLiveCamera) writeCameraData();
        // The renderer's live GPU resources, every frame on ?debug=1 pages (mw-e32.12).
        if (publishLiveCamera) {
          const { geometries, textures } = view.renderer.info.memory;
          const programs = view.renderer.info.programs?.length ?? 0;
          root.dataset['rendererMemory'] = JSON.stringify({ geometries, textures, programs });
        }
        lastFrameMs = timeMs;
        deathBeat?.frame(frame.alpha);
        wakeLineHud?.frame(timeMs);
        if (!replayPlaying()) sliceCard?.frame();
        containerUi?.frame(timeMs);
        player?.frame(frame);
        if (player !== undefined && playerFade !== undefined) {
          // The body fades while it hides a creature from the camera.
          const at = world.get(player.entity, PlacementComponent);
          let hiding = false;
          if (at !== undefined && creaturesInstalled(world)) {
            const chests: { x: number; y: number; z: number }[] = [];
            world.query(CreatureComponent, PlacementComponent).forEach((_entity, _creature, c) => {
              chests.push({ x: c.x, y: c.y + 1, z: c.z });
            });
            hiding = anyHiddenByBody(camera.position, { x: at.x, y: at.y + 1, z: at.z }, chests);
          }
          playerFade.update(hiding, Math.max(0, elapsedMs) / 1000);
        }
        if (player !== undefined) {
          const glyph = inputGlyph('interact', sampler.lastDevice, {
            keyboardMouse: sampler.bindings,
            gamepad: sampler.padBindings,
          });
          const dead = isPlayerDead(world, player.entity);
          const focus = interactPromptModel(dead ? undefined : player.prompt(), glyph);
          interactPrompt.update(focus ?? climbHintModel(climbHint, performance.now()));
        }
        if (dummy !== undefined) {
          // The e2e reads the dummy's health here (mw-e04.6 AC-7).
          const readout = JSON.stringify(dummyReadout(world, dummy) ?? null);
          if (readout !== publishedDummy) root.dataset['dummy'] = publishedDummy = readout;
        }
        sandboxHud?.frame();
        combatHud?.frame(timeMs);
        screenFeedback?.frame(timeMs);
        if (soundCaptions !== undefined) {
          soundCaptions.frame(timeMs);
          const stats = JSON.stringify(soundCaptions.stats());
          if (stats !== publishedCaptions) root.dataset['captions'] = publishedCaptions = stats;
        }
        waterHud?.frame(timeMs);
        targetHud?.frame(timeMs);
        spellHud?.frame(timeMs);
        spellBar?.frame();
        publishSpells?.();
        lockMarker.update(
          lockMarkerModel(
            liveLock(world, player?.lockTarget()),
            (point) => projectToNdc(camera, point),
            root.clientWidth,
            root.clientHeight,
          ),
        );
        barkText.update(
          floatingBarks.frame(
            timeMs,
            (point) => projectToNdc(camera, point),
            root.clientWidth,
            root.clientHeight,
          ),
        );
        const barks = JSON.stringify(floatingBarks.readout());
        if (barks !== publishedBarks) root.dataset['barks'] = publishedBarks = barks;
        hitOverlay.sync(world);
        publishCreatures();
        publishArrows();
        creatureDeaths?.update(Math.max(0, elapsedMs) / 1000);
        frameClock?.(timeMs);
        hitFlashes?.update(timeMs);
        creatureAnimation?.frame(frame.alpha, Math.max(0, elapsedMs) / 1000, camera.position);
        if (dev !== undefined && animation !== undefined) {
          animation.driver.frame(frame.alpha, Math.max(0, elapsedMs) / 1000, camera.position);
          const probe = JSON.stringify(dev.compactProbe(animation.driver.probe()));
          if (probe !== publishedProbe) root.dataset['animation'] = publishedProbe = probe;
        }
        showControls();
        vfxDemo?.update(elapsedMs / 1000);
        arrowDemo?.update(Math.max(0, elapsedMs) / 1000);
        if (spellDemo !== undefined) {
          // Feet and heading of the player, as the awareness demo reads them.
          const at =
            player === undefined ? undefined : world.get(player.entity, PlacementComponent);
          const q = camera.quaternion;
          const forwardX = -2 * (q.x * q.z + q.w * q.y);
          const forwardZ = -(1 - 2 * (q.x * q.x + q.y * q.y));
          spellDemo.update(Math.max(0, elapsedMs) / 1000, {
            origin: at ?? camera.position,
            yaw: Math.atan2(-forwardX, -forwardZ),
          });
          spellDemoFigures?.update(spellDemo.figures());
          const json = JSON.stringify({ ...spellDemo.stats, ...spellView.drawn });
          if (json !== publishedSpellVfx) root.dataset['spellVfx'] = publishedSpellVfx = json;
        }
        spellPlayer.update(); // live beams follow their cast sockets; nothing with none alive
        shapeVfx.update(Math.max(0, elapsedMs) / 1000); // hold timers of the shape drawings
        if (spellView.active) spellView.update(Math.max(0, elapsedMs) / 1000);
        elements.update(camera.position);
        gasClouds.update(elapsedMs / 1000, camera.position);
        const looked = new Map<Object3D, CombinedLook>();
        for (const [entity, look] of elements.looks()) {
          const object = sync.objectOf(entity) as Object3D | undefined;
          // A dying body is dressed by its dissolve alone (the element look would put the
          // originals back over the dissolve's copies).
          if (object !== undefined && corpseDissolves?.dying(entity) !== true) {
            looked.set(object, look);
          }
        }
        const reducedLooks = motionReduced();
        elementLooks.sync(looked, (look) =>
          pulseFactor((look as CombinedLook).pulseHz, timeMs / 1000, reducedLooks),
        );
        const grounds = elements.grounds();
        elementGrounds.draw(grounds, timeMs / 1000);
        // Creature corpses dissolve and are removed (mw-e29.7 AC-3); after the element looks have
        // settled, so the dissolve's material copies are the last thing on a dying body.
        corpseDissolves?.update(Math.max(0, elapsedMs) / 1000);
        if (corpsesProbe) {
          const json = JSON.stringify({
            dying: corpseDissolves?.size ?? 0,
            gone: corpseDissolves?.removed ?? 0,
            ids: creatureIds?.() ?? [],
            progress: creatureIds?.().map((id) => corpseDissolves?.progressOf(id) ?? null) ?? [],
            // Creature bodies still in the scene (a corpse that has dissolved is taken out of it).
            proxies: view.scene.children.filter((child) => child.name.startsWith('creature:'))
              .length,
            seconds: DEATH_DISSOLVE_SECONDS,
          });
          if (json !== publishedCorpses) root.dataset['corpses'] = publishedCorpses = json;
        }
        if (magicDemo !== undefined) magicDemo.update(Math.max(0, elapsedMs) / 1000, camera);
        else magicLooks.update(Math.max(0, elapsedMs) / 1000);
        if (magicMode !== undefined) {
          const json = JSON.stringify({ ...magicLooks.stats(), demo: magicDemo?.stats() });
          if (json !== publishedMagic) root.dataset['magic'] = publishedMagic = json;
        }
        if (elementsProbe) {
          const json = JSON.stringify({
            ...elements.stats(),
            clouds: gasClouds.clouds,
            looks: elementLooks.size,
            grounds: grounds.length,
            vfx: vfx.stats().effects,
            // Loose bodies the e2e can put into states, with where they sit.
            objects: world
              .query(PhysicsObjectComponent)
              .ids()
              .map((id) => {
                const at = world.get(id, PlacementComponent);
                return { id, x: at?.x ?? 0, y: at?.y ?? 0, z: at?.z ?? 0 };
              }),
          });
          if (json !== publishedElements) root.dataset['elements'] = publishedElements = json;
        }
        ambientVfx?.update();
        vfx.update(elapsedMs / 1000, camera.position);
        vfxView.draw(vfx.batches, vfx.markers);
        if (swingTrails !== undefined) {
          swingTrails.frame();
          trailView.draw(swingTrails);
        }
        arrowFx.frame();
        arrowFxView.draw(arrowFx.view);
        if (
          dev !== undefined &&
          awarenessDemo &&
          performance.now() - lastDemoNoise >= dev.AWARENESS_DEMO_NOISE_MS
        ) {
          lastDemoNoise = performance.now();
          demoNoises++;
          const at =
            player === undefined ? undefined : world.get(player.entity, PlacementComponent);
          awarenessFx.ripple(dev.awarenessDemoNoise(at ?? camera.position, world.tick));
        }
        awarenessFx.frame(camera.position);
        awarenessView.draw(awarenessFx.view, camera);
        if (awarenessProbe) {
          const { view: fx } = awarenessFx;
          const json = JSON.stringify({
            indicators: fx.indicators.map((i) => [
              i.entity,
              i.state,
              i.shape,
              Math.round(i.fill * 100),
            ]),
            ghosts: fx.ghosts.length,
            ripples: fx.ripples.length,
            started: awarenessFx.ripplesStarted,
            demoNoises,
          });
          if (json !== publishedAwareness) root.dataset['awareness'] = publishedAwareness = json;
        }
        if (arrowDemo !== undefined) {
          const { view: fxView } = arrowFx;
          const json = JSON.stringify({
            ...arrowDemo.stats,
            decals: fxView.decals.map((d) => d.radius),
            rings: fxView.rings.length,
            ropes: fxView.ropes.length,
            broken: fxView.broken.length,
            wobbling: arrowFx.wobbling,
            wobbles: arrowFx.wobblesStarted,
            particles: vfx.stats().particles,
          });
          if (json !== publishedArrowFx) root.dataset['arrowFx'] = publishedArrowFx = json;
        }
        showVfxStats(elapsedMs);
        audio.update(listenerPose(camera.position, camera.quaternion));
        publishAudio();
        drawLights();
        aiDebug?.frame();
        fieldDebug?.frame();
        worldState?.frame();
        view.renderFrame(timeMs);
        if (latency !== undefined && player !== undefined) {
          const drawn = (sync.objectOf(player.entity) as Object3D | undefined)?.position;
          if (drawn !== undefined) latency.frame(performance.now(), drawn.x, drawn.y, drawn.z);
        }
        // A save's thumbnail (mw-e30.11) is read straight after a render, while the frame is still
        // in the drawing buffer.
        const capture = captureAfterRender;
        captureAfterRender = undefined;
        capture?.(captureCanvasThumbnail(view.canvas));
      },
    });
    scope.onDispose(() => {
      loop.stop();
    });

    // The scene loader fills the world from content (mw-e00.21); static colliders go into the
    // sim's Rapier world, bound to stone piece entities, and movable props become physics objects
    // drawn from their sim pose (mw-e03.39).
    // The start and arrival cones are a level-building aid: only ?markers pages draw them (mw-e01.22).
    // Not tied to ?debug=1, which the e2e specs and playtest scripts use for the console, so their
    // frames show what a player sees.
    // ?texpreview=_incoming (mw-e37.450): finishes drawn with the local texture candidates, for the
    // owner's review. Dev server and VESPER_TEX_PREVIEW=on builds only; any other build drops it.
    const pageQuery = new URLSearchParams(location.search);
    const texturePreview =
      (__TEX_PREVIEW__ || import.meta.env.DEV) && pageQuery.get('texpreview') === '_incoming'
        ? import('@render/greybox/texture-preview').then((m) =>
            m.incomingTextures(pageQuery.get('texpick')),
          )
        : undefined;
    const greybox = createGreyboxView(view.renderer, view.scene, {
      spawnMarkers: pageQuery.has('markers'),
      ...(texturePreview !== undefined && {
        textures: async (id: string) => (await texturePreview)(id),
      }),
    });
    const scenes = new SceneLoader({
      world,
      sync,
      colliders: light.colliders,
      content,
      objects: greybox,
      binding: (object, read) => object3DBinding(object, read),
      physics: {},
      light: light.field,
    });
    // How creature AI travels (mw-e11.21): the loaded scene's navmesh, when it has one.
    const navigation = new SceneNavigation();
    // No ?scene= boots the game's start scene (game.startScene, mw-e01.2): the slice in m1.
    const startScene = content.get('game', GAME_CONFIG_ID).startScene.id;
    const request = resolveSceneRequest(location.search, scenes.available(), startScene);
    // The transition this page arrived by, once its scene is known to be the one asked for.
    let transit: Transit | undefined;
    if (request.kind === 'scene') {
      const scene = content.get('scene', request.id);
      const loaded = scenes.load(scene.id);
      // An area transition's hand-off (mw-e01.11): the facts, level changes and merchants carried
      // from the area just left go in before anything in this one starts; the player arrives at the
      // spawn the transition names (or the one ?spawn= asks for), facing the way it faces.
      const handOff = takeTransit(transitStore);
      transit = handOff?.to === scene.id ? handOff : undefined;
      if (transit === undefined) arrival?.dismiss();
      // Arriving at a rest point (a wake at a lamp, mw-e42.5) stands the player at its wake marker.
      const named =
        transit?.spawn ?? new URLSearchParams(location.search).get('spawn') ?? undefined;
      const asked = named === undefined ? undefined : arrivalSpawnOf(scene, named);
      const arrivalSpawn =
        asked !== undefined && loaded.layout.spawns.some((spawn) => spawn.id === asked)
          ? asked
          : undefined;
      if (asked !== undefined && arrivalSpawn === undefined) {
        console.warn(`scene ${scene.id} has no spawn "${asked}": starting at its player start`);
      }
      const carryOptions = {
        registry: createGameSaveRegistry({
          knownItem: (id) => content.has('item', id),
          warn: (message) => {
            console.warn(message);
          },
        }),
        knownItem: (id: string) => content.has('item', id),
        warn: (message: string) => {
          console.warn(message);
        },
      };
      if (transit !== undefined) applyCarriedWorld(world, transit.carry, carryOptions);
      // Sky, fog and the painted backdrop of outdoor scenes (mw-ju8.1). The unapproved backdrop images
      // are not in production builds, so only dev loads them.
      environmentView?.dispose();
      environmentView = applyEnvironment(view.scene, scene.environment, {
        load: import.meta.env.DEV,
      });
      // A scene's music plays from the first gesture on (mw-0j5) and follows the creatures' alert
      // states, crossfading layers on bar lines (mw-e28.11). The volume sliders are bound once, with
      // the engine.
      mixBindings?.dispose();
      mixBindings = bindMix({ world, mix, now: () => performance.now() });
      const musicSet = musicSetFor(scene.id);
      const music = musicSet
        ? new AdaptiveMusic({
            world,
            engine: audio,
            set: musicSet,
            stingers: new AlertStingerHooks({ world }),
          })
        : undefined;
      // Diegetic hums follow their creature: Ottilie hums at her counter in Marsh's General Store
      // (mw-ju8.40). The scene's creatures spawn later in this setup, and the hum finds hers by spawn
      // point, so it starts on the first frame after they exist.
      const hums = new SceneHums({ world, engine: audio, scene: scene.id });
      // Each creature's idle loop follows it until it dies (mw-e28.8).
      const idleLoops = new CreatureIdleLoops({
        world,
        engine: audio,
        creatures: content.all('creature'),
        knownCue: (cue) => sounds.get(cue) !== undefined,
      });
      // Marsh's General Store plays one music bed, its shop theme, on both floors (mw-ju8.11).
      const beds = new SceneBeds({ engine: audio, scene: scene.id });
      const shopStingers = new ShopStingers({ engine: audio, now: () => performance.now() });
      // Ambience zones (mw-e28.13): the scene's zone beds and randomised one-shots, seeded from the
      // world so a run sounds the same twice.
      const ambienceRng = Rng.create(world.seed).stream('ambience');
      const ambience = new AmbienceController({
        engine: audio,
        zones: placeZones(scene, loaded.layout.regions, (id) => content.get('ambience', id)),
        random: () => ambienceRng.float(),
      });
      const ambientVfxRng = Rng.create(world.seed).stream('presentation.ambient-vfx');
      ambientVfx = new AmbientVfx({
        vfx,
        placements: [
          ...scatterAmbient(scene, () => ambientVfxRng.float()),
          ...emberPlacements(loaded.spawns),
        ],
        burning: (entity) =>
          world.isAlive(entity) && readProperty(world as World<never>, entity, 'burning'),
        minute: () => gameClockOf(world)?.time().minute,
      });
      afterStep.push(() => {
        music?.update();
        hums.update();
        idleLoops.update();
        beds.update();
        ambience.update(camera.position, performance.now() / 1000);
      });
      // Noise propagation through the scene's rooms and doors (mw-e09.22): footsteps, breaks and
      // creatures' noises reach listeners muffled by shut doors and walls.
      startSceneNoise(world, content, loaded);
      navigation.load(world, navmesh === undefined ? undefined : new NavMesh(navmesh), loaded);
      camera.position.set(...scene.camera.position);
      camera.lookAt(...scene.camera.target);
      watchedLights = lightSpawns(loaded);
      sceneTints = lightTints(loaded);
      sceneLook = scene.light?.timeOfDay;
      shownMinute = -1;
      sceneWater = waterVolumes(loaded.layout.regions);
      // The perf-baseline stress scene (mw-e32.1): blasts at its perf-agitator markers keep its props
      // moving; scenes without markers have no agitator.
      const agitator = dev?.sceneAgitator(loaded.layout.spawns, world.clock.hz);
      if (agitator !== undefined) {
        afterStep.push(() => {
          const blast = agitator.commandFor(world.tick);
          if (blast !== undefined) commands.push(blast);
        });
      }
      const floor = loaded.layout.pieces[0];
      if (probeLight && floor !== undefined) {
        const box = probeBox(new URLSearchParams(location.search).get('lightprobe'));
        probePoints =
          box === undefined
            ? probeGrid(floor.min, floor.max, 0.02)
            : probeGrid(
                { x: box.minX, y: floor.min.y, z: box.minZ },
                { x: box.maxX, y: floor.max.y, z: box.maxZ },
                0.02,
              );
      }
      // A controllable player (mw-e02.23) in scenes with a player start; it collides with the
      // scene through the sim's Rapier world (mw-e02.21) and brings the orbit camera (mw-e02.4),
      // which queries the same world read-only to stay out of walls.
      // The controller, the camera and arrows (mw-e05.21) all collide with the sim's Rapier world.
      const collision = new RapierCollisionWorld(physics);
      // New game (mw-e19.5): ?newgame opens class selection, ?class=<id> applies that class. Only the
      // game configuration's playable classes can start a run (mw-e01.15); a debug build's
      // ?allclasses unlocks every class.
      const playable = playableClasses(content, location.search, __DEBUG_CONSOLE__);
      const newGame = newGameRequest(location.search, playable);
      if (playerStart(loaded.layout.spawns) !== undefined) {
        // No class is chosen yet (mw-e19.5), so the player moves on the base profile.
        const tuning = controllerTuningFor(content.get('controller', PLAYER_CONTROLLER_ID));
        const footstepOffsets = materialLoudness(content.all('material'));
        const armorRules = new EquipmentRules(content.all('item'), content.all('class'));
        // Tagged surface regions (a carpet on a wooden floor) replace the collider's material in
        // footstep events (mw-e09.4); an untagged position warns once in dev.
        const surfaces = createSurfaceMap({
          table: compileSurfaceTable(content.get('surface-table', SURFACE_TABLE_ID)),
          regions: loaded.layout.surfaces,
          warn: (message) => {
            console.warn(message);
          },
        });
        const cameraTuning = content.get('camera', PLAYER_CAMERA_ID);
        camera.fov = settings.get('camera.fov');
        camera.near = cameraTuning.near;
        camera.updateProjectionMatrix();
        // The player's body is the grey-box humanoid, animated from its sim locomotion (mw-e02.6).
        const graph = compileGraph(
          content.get('anim-graph', PLAYER_RIG_ID),
          content.all('anim-clip'),
        );
        // The knight's model (mw-e37.21), loaded before the world started (mw-e01.22); the boxes
        // only if it failed. #app[data-player-model] says which the first frame shows.
        const body = createPlayerBody(graph.rig, knight);
        root.dataset['playerModel'] = body.model;
        playerFade = new OcclusionFade(body.root);
        // The tight-camera e2e's probe (mw-e02.40), ?debug=1 pages only: how much of the view the
        // knight covers, and whether it hides a point.
        if (publishLiveCamera) {
          (window as unknown as { mwPlayerScreen: unknown }).mwPlayerScreen = (
            point?: Parameters<typeof playerScreen>[4],
          ) => playerScreen(view.renderer, view.scene, camera, body.root, point);
        }
        let publishedPlayerProbe = '';
        let publishedSword = '';
        player = setupTestbedPlayer({
          world,
          ...(latency !== undefined && {
            timing: {
              now: () => performance.now(),
              controller: (ms) => {
                latency.controllerTick(ms);
              },
              camera: (ms) => {
                latency.cameraFrame(ms);
              },
            },
          }),
          scene: loaded,
          ...(arrivalSpawn !== undefined && { startSpawn: arrivalSpawn }),
          sync,
          tuning,
          cameraTuning,
          // The camera options (mw-e31.6): look sensitivity, invert and auto-centre reach the sim as
          // input scaling, and a replay keeps the content's values so a recorded run replays as it was.
          lookLive: liveLook(lookSettings(cameraTuning), cameraTuning, settings, () => replaying),
          fov: () => settings.get('camera.fov'),
          collision,
          // The knight's moves: the dodge roll and backstep (mw-e04.8), the light chain and the
          // shield (mw-e04.6) are playable.
          moves: combat.moves,
          statuses: statusLookup(content.all('status')),
          melee: combat.melee,
          // The shortbow and a quiver (mw-e05.21): 4 takes it out, hold the attack button to draw.
          bow: combat.bow,
          // Mantling for every class; ledge hangs are capability-gated (mw-e02.12) and granted
          // through the capability registry below.
          ledges: {},
          // Ladders, ropes and ivy for every class (mw-e02.13); rough walls need the climbing
          // capability, which class data (mw-e02.3) will grant the thief. A climb harder than the
          // player's best (a capability's climbDifficulty, mw-e10.9) is refused with a prompt.
          climb: { difficulty: climbDifficultyGrants(content.all('capability')) },
          // Wading, swimming and sinking in the scene's water regions (mw-e02.14): the armor load
          // class decides swim or sink; breath running out is drowning damage.
          water: playerWater({ content, world, damage: combat.damage, equipment: armorRules }),
          // Armor weight shapes the roll, stamina regen, sprint, absorption, poise and footstep
          // noise through the same load class the water rules read (mw-e04.16).
          equipment: armorRules,
          // Footsteps say how loud the ground is: each material's footstepLoudness (mw-e02.11).
          footstepOffsets: (material) => footstepOffsets.get(material),
          surfaces,
          object: body.root,
          animation: {
            controller: new AnimationController(graph),
            apply: (pose) => {
              body.apply(pose);
            },
            lower: (metres) => {
              body.lower(metres);
            },
            // The e2e animation probe (mw-e02.6 AC-4): each layer's state and clip, and the states
            // and clips entered, oldest first.
            publish: (probe) => {
              const json = dev && JSON.stringify(dev.playerAnimationProbe(probe));
              if (json !== undefined && json !== publishedPlayerProbe) {
                root.dataset['playerAnimation'] = publishedPlayerProbe = json;
              }
              // Where the sword points (mw-a6t), in the body's space: the e2e checks the carry.
              const blade = readPlayerBlade(body.root);
              const sword = blade === undefined ? '' : JSON.stringify(blade);
              if (sword !== publishedSword) root.dataset['sword'] = publishedSword = sword;
            },
          },
          binding: (object, read) => {
            view.scene.add(object);
            return object3DBinding(object, read);
          },
          camera,
          shake: (dt) => shake.update(dt),
          // Lock-on (mw-e02.16): the scene's targetable spawns, seen through the sim's physics.
          lockOn: {
            tuning: content.get('lock-on', PLAYER_LOCK_ON_ID),
            sight: new LineOfSight({ world: new RapierSightWorld(physics) }),
            profile: (id) => content.get('targetable', id),
            defeated: zeroHealth,
          },
          // While the player talks to an NPC the camera frames the two of them (mw-e22.9).
          conversationFocus: () => conversations?.focusPoint(),
          publish: (readout) => {
            root.dataset['player'] = JSON.stringify(readout);
          },
          // The e2e clipping probe (mw-e02.4 AC-5): frames drawn, and how many clipped (must be 0).
          publishCamera: (readout) => {
            root.dataset['orbitCamera'] = JSON.stringify(readout);
          },
          // Hiding in a wardrobe (mw-e03.23): the camera looks out of it and the body is hidden.
          peek: {
            view: (entity) => peekView(world, entity),
            body: (visible) => {
              body.root.visible = visible;
            },
          },
          // Focus and Interact (mw-e02.5): reach is blocked by anything solid in the sim's Rapier
          // world. The e2e reads the player's interactions (latest last) from #app[data-interactions].
          interaction: {
            sight: new RapierSightWorld(physics),
            bodiesOf: (entity) => physicsBodiesOf(world, entity),
            publish: (event) => {
              interactions.push({
                tick: world.tick,
                verb: event.verb,
                spawn: world.get(event.target, SceneSpawnComponent)?.id ?? null,
              });
              root.dataset['interactions'] = JSON.stringify(interactions.slice(-10));
            },
          },
        });
        focus.entity = player.entity; // bodies near the player never get forced to sleep
        swingTrails = new SwingTrails(
          {
            world,
            moves: combat.moves,
            tracks: combat.tracks,
            tints: trailTints(),
            vfx,
            reducedMotion: () => reducedMotion(ui.element, (q) => globalThis.matchMedia(q)),
          },
          [player.entity],
        );
        // The player's capabilities (mw-e19.2). A new game grants the chosen class's own (mw-e19.5,
        // below), as does one started from the title; a scene booted straight from its URL has no
        // class, so ledge hangs come as a class grant.
        addCapabilities(world, player.entity);
        if (newGame.kind === 'none' && !titleFirst) {
          capabilities.grant(world, player.entity, LEDGE_HANG_CAPABILITY, 'class');
        }
        // Dev hot reload (mw-e02.3): a saved player controller file retunes the player from the
        // next tick, through the same recorded command as the console's ctl.set; no page reload.
        const tuned = player.entity;
        import.meta.hot?.on(CONTROLLER_HOT_EVENT, (update: ControllerHotUpdate) => {
          const reload = readControllerFile(update);
          if (!reload.ok) {
            for (const problem of reload.problems) console.warn(problem);
          } else if (reload.id === PLAYER_CONTROLLER_ID) {
            commands.push(tuneCommand(tuned, reload.tuning));
            console.info(`${update.file}: applied to the player`);
          }
        });
        // The mouse wheel zooms the orbit camera while the player has control (2–6 m).
        view.canvas.addEventListener(
          'wheel',
          (event) => {
            if (!playerInput.locked) return;
            event.preventDefault();
            player?.zoom(Math.sign(event.deltaY));
          },
          { passive: false },
        );
        showControls();
      }
      if (dev !== undefined && scene.id === 'testbed') {
        animation = dev.setupAnimationDemo({
          world,
          sync,
          content,
          // The player's combat (mw-e04.8) already runs the action timeline.
          sharedTimeline: player !== undefined,
          binding: (object, read) => {
            view.scene.add(object);
            return object3DBinding(object, read);
          },
        });
      }
      // Hit volumes, melee strikes, hit reactions (mw-e04.7, mw-e04.31), the player as a combatant
      // and the scene's training and sandbox dummies (mw-e04.6, mw-e04.9), after the player.
      // Arrows fly against the level and every hurtbox (mw-e05.21).
      const { dummies } = startTestbedCombat(
        world,
        combat,
        loaded.layout.spawns,
        player?.entity,
        collision,
      );
      drawArrows();
      afterStep.push(drawArrows);
      // Casting (mw-e06.15): the player gets a mana pool, the reticle, the selected spell's aim and
      // placeholder visuals. What it can cast is what it has learned (console `spell learn`, a
      // trainer's lesson); the cast button (V, D-pad up) casts it along the reticle, a held channel
      // ends on release, and B / D-pad down calls a cast off.
      if (player !== undefined && magic !== undefined) {
        const hero = player.entity;
        const spellbook = magic;
        givePlayerMagic(world, hero, content.get('class', 'knight').stats.mana);
        // The perf-combat stress scene (mw-e32.13): the scripted fight casts for the player.
        const start = playerStart(loaded.layout.spawns)?.position;
        const fight =
          start === undefined
            ? undefined
            : dev?.sceneFight(scene.id, hero, start, loaded.layout.spawns, world.clock.hz);
        if (dev !== undefined && fight !== undefined) {
          dev.prepareFight(world, hero);
          afterStep.push(() => {
            for (const cast of fight.commandsFor(world.tick)) commands.push(cast);
          });
        }
        const caster = new SpellCaster({
          world,
          caster: hero,
          spells: spellbook.spells,
          collision,
          locked: () => player?.readout()?.lock,
          canCast: () => !isPlayerDead(world, hero),
          tethering: () => spellbook.tether.tetherOf(hero) !== undefined,
        });
        castSelect = (id) => caster.select(id);
        tetherShape = (frame) => caster.shape(frame);
        const ray = () => viewRay(camera);
        scrollAim = (id) => {
          const spell = id === undefined ? undefined : spellbook.spells(id);
          return spell === undefined
            ? undefined
            : aimScroll(spell, ray(), {
                world,
                caster: hero,
                collision,
                locked: () => player?.readout()?.lock,
              });
        };
        // The hotbar and the quick-select wheel (mw-e06.16): slots above the quick slots, the wheel
        // over the middle of the view; the wheel's pick selects a slot like a slot key does.
        const hotbar = new SpellHotbar({ scale: settings.get('accessibility.hudScale') });
        const wheel = new SpellWheel();
        const wheelControl = new SpellWheelControl();
        ui.hud.append(hotbar.element, wheel.element);
        settings.on('accessibility.hudScale', (scale) => {
          hotbar.setScale(scale);
        });
        wheelShape = (frame) => wheelControl.shape(frame);
        spellBar = attachSpellBar({
          world,
          player: hero,
          spells: spellbook.spells,
          hotbar,
          wheel,
          control: wheelControl,
          slowsTime: () => settings.get('accessibility.wheelSlowsTime'),
          timeScale: () => loop.timeScale,
          setTimeScale: (scale) => {
            loop.timeScale = scale;
          },
          paused: () => bridge.simPaused(),
        });
        castFrame = (frame) => {
          const picks = wheelControl.takePicks();
          if (replaying) return [];
          const out = [
            ...caster.commands(frame, ray),
            ...picks.flatMap((slot) => caster.slotCommands(slot)),
          ];
          for (const command of out) inputRecorder?.record({ op: 'command', command });
          return out;
        };
        const reticle = new Reticle();
        ui.hud.append(reticle.element);
        spellHud = attachSpellHud({
          world,
          player: hero,
          caster,
          reticle,
          ray,
          usable: () => spellbook.tether.canUse(hero),
        });
        const marker = createGroundMarker();
        view.scene.add(marker.object);
        const readout = attachSpellReadout({
          world,
          player: hero,
          caster,
          aim: () => spellHud?.aim(),
          wheel: () => ({ open: wheelControl.open, highlight: wheelControl.highlight }),
          timeScale: () => loop.timeScale,
          spawnOf: (entity) => world.get(entity, SceneSpawnComponent)?.id ?? null,
        });
        let publishedSpells = '';
        publishSpells = () => {
          const aim = spellHud?.aim();
          const spell = caster.spell();
          if (spell !== undefined && aim?.mode === 'ground') {
            marker.show(aim.point, previewRadius(spell), aim.valid);
          } else marker.show(null, 0, true);
          const json = JSON.stringify(readout.read());
          if (json !== publishedSpells) root.dataset['spells'] = publishedSpells = json;
        };
        const drawBolts = (): void => {
          bindBolts(world, sync, spellbook.spells, (_entity, radius) => {
            const bolt = createBolt(radius);
            view.scene.add(bolt);
            return { ...object3DBinding(bolt, readBoltTransform), dispose: disposeBolt };
          });
        };
        afterStep.push(drawBolts);
      }
      // The combat HUD (mw-e04.10): bars top-right, sized by the HUD scale setting, fed by the
      // player's sim state and events; arcs point at off-screen attackers relative to the camera.
      if (player !== undefined) {
        const bars = new CombatHud({
          scale: settings.get('accessibility.hudScale'),
          reducedMotion: () => reducedMotion(ui.element, (q) => globalThis.matchMedia(q)),
        });
        ui.hud.append(bars.element);
        settings.on('accessibility.hudScale', (scale) => {
          bars.setScale(scale);
        });
        combatHud = attachCombatHud({
          world,
          player: player.entity,
          hud: bars,
          view: () => ({
            forward: cameraForward(camera.quaternion),
            halfFov: horizontalHalfFov(camera.fov, camera.aspect),
          }),
        });
        // Out of breath (mw-e04.25): the knight pants on a loop from StaminaExhausted until
        // StaminaRecovered (the gasp and the strained grunt are cue sheet rules; the winded pose is
        // the testbed player's). Like every cue, nothing starts before the context runs.
        scope.onDispose(
          attachExhaustionCues({
            events: world.events,
            player: player.entity,
            play: (cue, options) => {
              if (audio.context?.state !== 'running') return null;
              playedCues++;
              recentCues.push(cue);
              if (recentCues.length > 10) recentCues.shift();
              return audio.play(cue, options);
            },
          }),
        );
        const captionWidget = new SoundCaptions();
        ui.hud.append(captionWidget.element);
        soundCaptions = attachSoundCaptions({
          tracker: new CaptionTracker(() => listenerPose(camera.position, camera.quaternion)),
          widget: captionWidget,
          enabled: () => settings.get('accessibility.captions'),
          size: () => settings.get('accessibility.captionSize'),
          ignore: (source) => source === `e${String(player?.entity)}`,
          now: () => performance.now(),
        });
        const feedback = new ScreenFeedback();
        ui.hud.append(feedback.element);
        // Every full-screen flash goes through this one limiter; reduce-flashing caps its intensity.
        const flashLimiter = new FlashLimiter();
        const configureFlashes = (): void => {
          flashLimiter.configure(settings.get('accessibility.reduceFlashing'));
        };
        configureFlashes();
        settings.on('accessibility.reduceFlashing', configureFlashes);
        screenFeedback = attachScreenFeedback({
          world,
          player: player.entity,
          shake,
          vignette: new DamageVignette(flashLimiter),
          overlay: feedback,
          reduceEffects: () => settings.get('accessibility.reduceScreenEffects'),
        });
        // The breath meter (mw-e02.14): shown only while the player is short of breath, with the
        // armor's warning when it drags the player under.
        const breath = new WaterHud({
          reducedMotion: () => reducedMotion(ui.element, (q) => globalThis.matchMedia(q)),
        });
        ui.hud.append(breath.element);
        waterHud = attachWaterHud({
          world,
          player: player.entity,
          hud: breath,
          tuning: controllerTuningFor(content.get('controller', PLAYER_CONTROLLER_ID)),
        });
        // The target bar and damage numbers (mw-e04.21): the locked (or last-hit) fighter's health,
        // and what each hit did, over whoever took it.
        const reduced = (): boolean => reducedMotion(ui.element, (q) => globalThis.matchMedia(q));
        const targetBar = new TargetBar({ reducedMotion: reduced });
        const bossBar = new BossBar({ reducedMotion: reduced });
        const hitMarkers = new HitMarkers();
        const damageNumbers = new DamageNumbers({ reducedMotion: reduced });
        ui.hud.append(
          targetBar.element,
          bossBar.element,
          hitMarkers.element,
          damageNumbers.element,
        );
        targetHud = attachTargetHud({
          world,
          player: player.entity,
          bar: targetBar,
          boss: bossBar,
          markers: hitMarkers,
          isBoss: (id) => content.get('creature', id).tags.includes('boss'),
          numbers: damageNumbers,
          lock: () => player?.lockTarget(),
          project: (point) => projectToNdc(camera, point),
          size: () => ({ width: root.clientWidth, height: root.clientHeight }),
          numbersEnabled: () => settings.get('gameplay.damageNumbers'),
        });
      }
      // World items (mw-e17.7): the scene's items lie in the world as physics objects; the player
      // takes one with Interact and drops (G) or throws (T) the selected one. Each gets a placeholder
      // box once it exists; the e2e reads the pack and the world items from #app[data-items], which
      // is rebuilt only after a take, drop, throw or refusal.
      const worldItems = prepareWorldItems(content);
      startWorldItems(world, worldItems, loaded.spawns, player?.entity, loaded.id);
      // Carrying (mw-e02.17): Interact lifts a liftable object up to the class's carry limit; Drop
      // (G) lets go, Drop with crouch places it, and Throw (T), held and released, throws it. The
      // arc a charged throw would fly is drawn while the button is held.
      const carry = startCarry(world, content, new RapierCollisionWorld(physics), loaded.spawns);
      const throwArc = createThrowArc();
      view.scene.add(throwArc.object);
      afterStep.push(() => {
        throwArc.update(player === undefined ? undefined : carry.preview(player.entity));
      });
      // Consumables (mw-e17.6): the use pipeline and the player's four quick slots; a thrown
      // consumable flies as a world item carrying its world properties. No buttons use the slots
      // yet (keys 1–4 are the abilities').
      const consumables = prepareConsumables(content, worldItems);
      startConsumables(world, consumables, player?.entity);
      // Ropes (mw-e10.9): the scene's rope anchors take the climbing rope (tie and untie with
      // Interact), and a refused climb says why on the Interact prompt.
      startRopes(world, content, loaded, consumables.items.inventory, navigation);
      // The e2e reads the latest refusal from #app[data-climb-refused] (the prompt itself is gone
      // within a couple of seconds, which a slow runner's polling can miss).
      world.events.on(climbRefused, (refused) => {
        climbHint = climbHintOf(refused, performance.now());
        root.dataset['climbRefused'] = JSON.stringify({
          tick: refused.tick,
          reason: refused.refusal.reason,
          text: refused.text,
        });
      });
      // The inventory screen and the quick-slot strip (mw-e17.10): I or View opens the screen; its
      // actions reach the sim as commands. The e2e reads #app[data-inventory] (open/closed) and
      // #app[data-quick-slots].
      // Studying a spellbook (mw-e07.2): the inventory's Study action starts a session that the
      // study system plays out as game time passes, learning the spell through the unlock book.
      const study = createStudyRules(
        content,
        capabilities,
        createUnlockBook(content, capabilities),
      );
      installStudy(world, study);
      // Forbidden books and spells draw lawful witnesses; some books whisper at night (mw-e07.6).
      startContraband(world, content, () => player?.entity);
      // The console's `give`/`item.give`, `item.remove`, `equip` and `gold` change the pack (mw-e17.12).
      const itemIds = new Set(content.all('item').map((item) => item.id));
      // Reading a spell scroll (mw-ju8.17): casts its spell once, free, and spends it.
      const scrolls =
        magic === undefined
          ? undefined
          : createScrollRules(content, magic.pipeline, consumables.items.inventory);
      // Opening a book from the pack (mw-e07.9): the two-page reader with a Study button, over the pack.
      // #app[data-book-reader] (open/closed) is the e2e's readout.
      const bookReader =
        player === undefined
          ? undefined
          : new BookReaderController({
              ui,
              world,
              player: player.entity,
              content,
              study,
              submit: (command) => {
                commands.push(command);
              },
              matchMedia: (q) => globalThis.matchMedia(q),
              onChange: (open) => {
                root.dataset['bookReader'] = open ? 'open' : 'closed';
              },
            });
      root.dataset['bookReader'] = 'closed';
      afterStep.push(() => {
        bookReader?.afterStep();
      });
      inventoryUi = startInventoryUi({
        ui,
        world,
        content,
        consumables,
        study,
        ...(scrolls !== undefined && { scrolls }),
        giver: { inventory: consumables.items.inventory, known: (id) => itemIds.has(id) },
        scrollAim: (id) => scrollAim?.(id),
        ...(bookReader !== undefined && {
          openBook: (instanceId) => {
            bookReader.open(instanceId);
          },
        }),
        player: player?.entity,
        submit: (command) => {
          commands.push(command);
        },
        hudScale: settings.get('accessibility.hudScale'),
        publish: (key, value) => {
          root.dataset[key] = value;
        },
        closeKeys: () => sampler.bindings.inventory,
      });
      globalThis.window.addEventListener('keydown', (event) => {
        if (inventoryUi?.keydown(event) === true) event.preventDefault();
      });
      settings.on('accessibility.hudScale', (scale) => {
        inventoryUi?.setHudScale(scale);
      });
      afterStep.push(() => {
        inventoryUi?.afterStep();
      });
      // The container window and pickup toasts (mw-e18.4): Interact's Search on a chest opens its
      // window; Take, Take gold and Take All reach the sim as commands. Every pickup (a world item,
      // anything taken from a container) shows a toast bottom-right. The e2e reads
      // #app[data-container-window] (open/closed) and #app[data-pickups] (the visible toasts).
      if (player !== undefined) {
        const loot = startContainerUi({
          ui,
          world,
          content,
          player: player.entity,
          submit: (command) => {
            commands.push(command);
          },
          hudScale: settings.get('accessibility.hudScale'),
          now: () => performance.now(),
          publish: (key, value) => {
            root.dataset[key] = value;
          },
        });
        containerUi = loot;
        settings.on('accessibility.hudScale', (scale) => {
          loot.setHudScale(scale);
        });
        afterStep.push(() => {
          loot.afterStep();
        });
        // The shop (mw-e20.10): talking to a counter tagged `merchant:<id>` opens its screen; deals go
        // straight to the shops engine while the sim is paused. #app[data-shop] (JSON: open,
        // merchant, crowns) is the e2e's readout.
        const shop = startShopUi({
          ui,
          world,
          content,
          player: player.entity,
          // Trainers teach through the unlock book (mw-ju8.13).
          unlocks: createUnlockBook(content, capabilities),
          // Sleeping is refused while any autosave safety veto objects (mw-ju8.6).
          safety: () => safety.active()[0]?.reason ?? null,
          // Greeting, sale and farewell stingers for merchants that have them (mw-ju8.11).
          onEvent: (event) => {
            shopStingers.handle(event);
          },
          publish: (key, value) => {
            root.dataset[key] = value;
          },
        });
        afterStep.push(() => {
          shop.afterStep();
        });
        // Resting (mw-e27.13): a rest point's `rest` verb opens the rest menu (durations plus the rest
        // actions other systems register); the HUD shows the game clock. Refused while an autosave
        // safety veto objects or something hostile is near. #app[data-rest-ui] and #app[data-clock]
        // are the e2e's readouts.
        const restUi = startRestUi({
          ui,
          world,
          content,
          player: player.entity,
          safety: () => safety.active()[0]?.reason ?? null,
          toast: (text) => {
            shop.toast(text);
          },
          publish: (key, value) => {
            root.dataset[key] = value;
          },
        });
        afterStep.push(() => {
          restUi.afterStep();
        });
        // First-blood duels (mw-e39.35): Tereza's dialogue asks for one, the first hit either side lands
        // ends it (nobody is hurt), and the result facts her dialogue reads are written.
        const duelUi = startDuelUi({
          ui,
          world,
          player: player.entity,
          duels: new FirstBloodDuels(world, combat.damage, DUEL_BEHAVIOUR),
          host: gameLogic.host,
          toast: (text) => {
            shop.toast(text);
          },
        });
        afterStep.push(() => {
          duelUi.afterStep();
        });
        // The shanghai loop (mw-e40.30): losing the Drowned Gull crew table wakes the player in the
        // Gilded Tern's hold, and Hesketh waits on deck while he is on the player's articles.
        const shanghaiUi = startShanghaiUi({
          ui,
          world,
          player: player.entity,
          teleport: (entity, to) => {
            commands.push(teleportCommand(entity, to));
          },
          toast: (text) => {
            shop.toast(text);
          },
        });
        afterStep.push(() => {
          shanghaiUi.afterStep();
        });
        // The contest screens (mw-opf6): the entry window, the play panel and the play keys (F plays,
        // H cheats at dice, N walks away). #app[data-contest] is the e2e's readout.
        const contestUi = new ContestController({
          ui,
          world,
          player: player.entity,
          runner: contests.runner,
          contests: contestsIn(content),
          host: gameLogic.host,
          toast: (text) => {
            shop.toast(text);
          },
          positionOf: soundPositions(world, [readPhysicsObjectTransform, readDummyTransform]),
          publish: (key, value) => {
            root.dataset[key] = value;
          },
        });
        afterStep.push(() => {
          contestUi.afterStep();
        });
        globalThis.window.addEventListener('keydown', (event) => {
          if (contestUi.keydown(event)) event.preventDefault();
        });
        // Reading (mw-kf4c): a spawn tagged `readable` plus a text id, read with Interact, opens the
        // reader; the first read writes the text's evidence facts and publishes its logic events.
        // #app[data-reader] (JSON: open, text, read) is the e2e's readout.
        const reader = startReaderUi({
          ui,
          world,
          content,
          player: player.entity,
          publish: (key, value) => {
            root.dataset[key] = value;
          },
        });
        afterStep.push(() => {
          reader.afterStep();
        });
        // Rumours (mw-e22.11): a teller's `rumor.told` records the rumour, its target becomes a lead,
        // visiting the target resolves it. No UI opens; #app[data-rumours] (JSON: heard, leads,
        // investigated, debunked) is the e2e's readout.
        const rumourHero = player.entity;
        const rumours = startRumourUi({
          world,
          rumours: rumoursOf(content),
          quests: gameLogic.quests,
          player: () => rumourHero,
          onChange: () => {
            journalNotices?.syncRumours();
          },
          publish: (key, value) => {
            root.dataset[key] = value;
          },
        });
        rumourBook = rumours.book;
        afterStep.push(() => {
          rumours.afterStep();
        });
        // The epilogue slideshow (mw-e39.40): the ending card and the slides of the epilogue quest,
        // once the main quest resolves. #app[data-epilogue] (JSON: open, slide, preview, ended) is the
        // e2e's readout.
        if (gameLogic.quests !== undefined) {
          const epilogue = startEpilogueUi({
            ui,
            world,
            quests: gameLogic.quests,
            content,
            publish: (key, value) => {
              root.dataset[key] = value;
            },
          });
          epilogueUi = epilogue;
          afterStep.push(() => {
            epilogue.afterStep();
          });
          const classBeats = startClassBeatUi({
            ui,
            world,
            quests: gameLogic.quests,
            content,
            // A debug boot into a named scene (?scene=) fires no beats (it sets arrival facts at once).
            triggers: !new URLSearchParams(location.search).has('scene'),
            publish: (key, value) => {
              root.dataset[key] = value;
            },
          });
          classBeatUi = classBeats;
          afterStep.push(() => {
            classBeats.afterStep();
          });
          // The narrated barge ride (mw-e25.15): plays on arrival after a fare, then resets barge.ride.
          const bargeRide = startBargeRideUi({
            ui,
            world,
            content,
            publish: (key, value) => {
              root.dataset[key] = value;
            },
          });
          afterStep.push(() => {
            bargeRide.afterStep();
          });
        }
      }
      // Class selection (mw-e19.5): the chosen class's capabilities, kit and stats go onto the player
      // once its inventory exists, and the player then moves on the class's controller tuning. The
      // kit panel shows the class and the pack; #app[data-player-class] is the sim's player.class
      // (the e2e reads both).
      if (player !== undefined && (newGame.kind !== 'none' || titleFirst)) {
        const hero = player.entity;
        const classRules = createClassRules(content, capabilities);
        const profile = content.get('controller', PLAYER_CONTROLLER_ID);
        const kitPanel = new KitPanel();
        ui.hud.append(kitPanel.element);
        let kitDirty = false;
        const markKit = (): void => {
          kitDirty = true;
        };
        world.events.on(itemAdded, markKit);
        world.events.on(itemRemoved, markKit);
        world.events.on(goldChanged, markKit);
        world.events.on(equipChanged, markKit);
        const drawKit = (): void => {
          kitDirty = false;
          kitPanel.update(kitModel(world, hero, content));
        };
        afterStep.push(() => {
          if (kitDirty) drawKit();
        });
        const choose = (classId: PlayerClass): void => {
          applyClass(world, hero, classId, classRules);
          commands.push(tuneCommand(hero, controllerTuningFor(profile, classId)));
          root.dataset['playerClass'] = classOf(world, hero) ?? '';
          drawKit();
          if (frontDoor.newGameMs !== undefined) markFrontDoor('playableMs');
        };
        const selectClass = (back?: () => void): void => {
          openClassSelect(ui, {
            onBack: back,
            cards: classCards(content, playable),
            onConfirm: (id) => {
              if (isPlayerClass(id) && playable.has(id)) {
                choose(id);
                classBeatUi?.controller.startNewGame();
              }
            },
          });
        };
        if (newGame.kind === 'class') choose(newGame.classId);
        else if (newGame.kind === 'select') selectClass();
        else if (newGame.kind === 'none') startNewGame = selectClass;
        else if (newGame.kind === 'locked-class') {
          console.warn(
            `?class=${newGame.classId}: not playable in this build (?allclasses unlocks)`,
          );
        } else
          console.warn(`?class=${newGame.classId}: not a class (${PLAYER_CLASSES.join(', ')})`);
      }
      const itemWatch = new ItemWatch(world, player?.entity);
      let publishedItems = -1;
      const drawItems = (): void => {
        bindWorldItems(world, sync, worldItems, (_entity, size, category) => {
          const object = createWorldItemMesh(size, category);
          view.scene.add(object);
          return {
            ...object3DBinding(object, readPhysicsObjectTransform),
            dispose: disposeWorldItemMesh,
          };
        });
        if (itemWatch.version === publishedItems) return;
        publishedItems = itemWatch.version;
        root.dataset['items'] = JSON.stringify(itemWatch.readout());
      };
      drawItems();
      afterStep.push(drawItems);
      // Breakables (mw-e03.11): only in scenes that have them, debris and spilled props get boxes
      // after each step, and the e2e reads what broke from #app[data-breakables].
      if (hasBreakables(loaded.layout)) {
        const breaks = new BreakWatch(world);
        let publishedBreaks = '';
        const drawBreaks = (): void => {
          bindBreakLeftovers(world, sync, (entity, size) => {
            const object = createLeftover(size, world.has(entity, SpilledComponent));
            view.scene.add(object);
            return {
              ...object3DBinding(object, readPhysicsObjectTransform),
              dispose: disposeLeftover,
            };
          });
          const json = JSON.stringify(breaks.readout());
          if (json !== publishedBreaks) root.dataset['breakables'] = publishedBreaks = json;
        };
        drawBreaks();
        afterStep.push(drawBreaks);
      }
      // Mechanisms (mw-e03.18): only in scenes with doors, switches or signal graphs. Started after
      // the player, so doors and switches get their prompts and move the tick they are told to.
      // Door leaves collide in the sim's Rapier world, closed ones occlude the light field, and
      // each leaf follows its sim pose; the e2e reads them from #app[data-mechanisms].
      if (hasMechanisms(loaded.layout)) {
        const made = startMechanisms(world, loaded, {
          content,
          materials: materialPresets(content.all('material')),
          colliders: physics,
          occluders: light.field.statics,
          player: player?.entity,
        });
        const watch = new MechanismWatch(world, made);
        const leaves = doorLeafLooks(world, made, content).map(
          ({ entity, size, centre, material, model }) => {
            const object = createDoorLeaf(size, centre, material, model);
            view.scene.add(object);
            sync.bind(entity, {
              ...object3DBinding(object, readDoorLeaf),
              dispose: disposeDoorLeaf,
            });
            const thickness = model === undefined ? undefined : MODEL_LEAF_THICKNESS;
            return { entity, object, thickness };
          },
        );
        // A lift's travel loop and its caption (mw-e42.27): started and stopped on the lift's events;
        // the winch taking up and the landing clank are cue sheet rules (cue-sheet/lift.json).
        const liftCues = attachLiftCues({
          events: world.events,
          play: (cue, options) => {
            if (audio.context?.state !== 'running') return null;
            playedCues++;
            recentCues.push(cue);
            if (recentCues.length > 10) recentCues.shift();
            return audio.play(cue, options);
          },
          caption: (caption) => {
            soundCaptions?.trigger(caption);
          },
          positionOf: (entity) => readLiftSound(world, entity)?.position,
        });
        scope.onDispose(liftCues.detach);
        afterStep.push(liftCues.refresh);
        // A barred door's beam (mw-e42.26) lies across its barred face until the bar is lifted;
        // the e2e reads the beams on screen from #app[data-door-bars].
        const bars = new DoorBarViews(world, leaves, (entity, { size, centre }) => {
          const beam = createDoorBar(size, centre);
          leaves.find((leaf) => leaf.entity === entity)?.object.add(beam);
          return beam;
        });
        // A lift's platform (mw-e42.6) follows its height; it replaces the spawn's marker.
        for (const { entity, parts } of liftLooks(world, made)) {
          const object = createLiftPlatform(parts);
          view.scene.add(object);
          sync.bind(entity, {
            ...object3DBinding(object, readLiftPlatform),
            dispose: disposeLiftPlatform,
          });
        }
        let publishedMechanisms = '';
        let publishedBars = '';
        const drawMechanisms = (): void => {
          for (const { entity, object } of leaves) object.visible = !watch.broken(entity);
          bars.update();
          const shownBars = JSON.stringify(bars.readout());
          if (shownBars !== publishedBars) root.dataset['doorBars'] = publishedBars = shownBars;
          const json = JSON.stringify(watch.readout());
          if (json !== publishedMechanisms) root.dataset['mechanisms'] = publishedMechanisms = json;
        };
        drawMechanisms();
        afterStep.push(drawMechanisms);
        // Checkpoints (mw-e01.4): the e2e reads the checkpoint volumes the player has entered,
        // oldest first, from #app[data-checkpoints]. Each requests an autosave (mw-e01.7, below).
        const checkpoint = sceneCheckpoints(loaded.layout);
        isCheckpoint = checkpoint;
        const reached: string[] = [];
        world.events.on(volumeEntered, (crossing) => {
          if (!checkpoint(crossing)) return;
          reached.push(crossing.node);
          root.dataset['checkpoints'] = JSON.stringify(reached);
        });
      }
      // Containers (mw-e18.3): only in scenes that have them, after world items (they share the
      // inventory rules) and mechanisms (which unlock a locked chest). Interact on one opens its
      // window (above); the e2e reads what each holds from #app[data-containers].
      if (hasContainers(loaded.layout)) {
        const made = startContainers(
          world,
          prepareContainers(content, worldItems.inventory, worldItems),
          loaded,
          content,
        );
        const watch = new ContainerWatch(world, made);
        let publishedContainers = '';
        const drawContainers = (): void => {
          const json = JSON.stringify(watch.readout());
          if (json !== publishedContainers) root.dataset['containers'] = publishedContainers = json;
        };
        drawContainers();
        afterStep.push(drawContainers);
      }
      // Hiding spots (mw-e03.23): only in scenes that have them. Each is a grey box that follows its
      // sim pose; the e2e reads who hides where from #app[data-hiding].
      if (hasHiding(loaded.layout)) {
        const { spots } = startHiding(world, loaded, {
          collision,
          capsule: controllerTuningFor(content.get('controller', PLAYER_CONTROLLER_ID)).capsule,
        });
        for (const { entity, size, look } of spotLooks(loaded)) {
          const object = createHidingSpotMesh(size, look);
          view.scene.add(object);
          sync.bind(entity, {
            ...object3DBinding(object, (v, e) => readHidingSpot(v, e, size.y)),
            dispose: disposeHidingSpotMesh,
          });
        }
        const watch = new HidingWatch(world, spots, player?.entity);
        let publishedHiding = '';
        const drawHiding = (): void => {
          const json = JSON.stringify(watch.readout());
          if (json !== publishedHiding) root.dataset['hiding'] = publishedHiding = json;
        };
        drawHiding();
        afterStep.push(drawHiding);
      }
      // World facts (mw-e01.4): the e2e reads the set facts, e.g. the slice's pass slice.complete
      // (docs/design/vertical-slice.md §5), from #app[data-facts], rewritten when one changes.
      const publishFacts = (): void => {
        root.dataset['facts'] = JSON.stringify(world.facts.snapshot());
      };
      publishFacts();
      world.events.on(factChanged, publishFacts);
      // The scene's creature spawns (mw-e12.4), after combat so they are hittable and lockable. A
      // spawn naming a creature or faction that does not exist is reported, not fatal. Creatures
      // perceive the player by the light field over the sim's Rapier world (mw-e11.23) and think and
      // walk the scene's navmesh (mw-e11.21); the e2e reads them from #app[data-ai], and ?perf shows
      // perception's spend against its budget.
      const sceneCreatures = startCreatures(world, creatures, combat, loaded.layout.spawns, {
        content,
        player: player?.entity,
        light: light.field,
        sight: sightWorld,
        navigation,
      });
      for (const line of sceneCreatureErrors(sceneCreatures)) console.error(line);
      // Creatures that keep to some phases of the day come and go with the clock (mw-ju8.14).
      watchPresence(world, creatures.spawn, loaded.layout.spawns, undefined, {
        inView: (point) => ndcInView(projectToNdc(camera, point)),
        // People walk to a door, marker or way out to leave and come in by one (mw-8551).
        exits: sceneExits(loaded.layout),
      });
      // Talking to NPCs (mw-e22.9): a creature whose content names a `dialogue` gets Talk on the
      // Interact verb; talking pauses its routine, faces the player, runs the dialogue against the
      // game's logic host and ends in a walk away or danger. Only where content has talkable
      // creatures (the shipped bestiary has none yet; debug builds add the conversation room).
      // #app[data-dialogue] (JSON) is the e2e's readout; the box is mw-e22.10's to replace.
      // Persuasion checks (mw-e22.7) read the NPC's personality from its creature definition; option
      // tags (mw-e22.6) read the class dialogue tag and the item icon from content.
      const dialogueOfCreature = new Map(
        content
          .all('creature')
          .flatMap((creature) =>
            creature.dialogue === undefined ? [] : [[creature.id, creature.dialogue.id] as const],
          ),
      );
      if (player !== undefined && dialogueOfCreature.size > 0) {
        const dialogues = new Map(
          content
            .all('dialogue')
            .map((dialogue) => [dialogue.id, dialogue as unknown as DialogueDef]),
        );
        const personalities = new Map(
          content.all('creature').map((creature) => [creature.id, creature.personality]),
        );
        const persuasion = createPersuasion({
          rules: content.get('persuasion', PERSUASION_ID),
          personality: (npc) => personalities.get(npc),
        });
        const runtime = new DialogueRuntime({
          world,
          host: gameLogic.host,
          dialogues: (id) => dialogues.get(id),
          checks: persuasion.resolve,
          preview: persuasion.preview,
          tags: {
            classTag: (classId) =>
              content.all('class').find((def) => def.id === classId)?.dialogueTag,
            itemIcon: (itemId) => content.all('item').find((item) => item.id === itemId)?.icon,
          },
        });
        const talkable = (entity: EntityId) => {
          const npc = creatureIdOf(world, entity);
          const dialogue = npc === undefined ? undefined : dialogueOfCreature.get(npc);
          return npc === undefined || dialogue === undefined ? undefined : { dialogue, npc };
        };
        installTalkGate(world, {
          talkable,
          hostile: (entity) => npcBand(dispositions.get(entity)) === 'hostile',
          canParley: (dialogue, npc) => runtime.canParley(dialogue, npc),
        });
        // The dialogue screen (mw-e22.10): reveal speed and high contrast come from the settings, the
        // text size and background opacity from the UI root; the mouse picks, the pad is polled below.
        const dialogueBox = new DialogueBox({
          choose: (index) => {
            talking.activate(index);
          },
          focus: (index) => {
            talking.focus(index);
          },
          advance: () => {
            talking.advance();
          },
          toggleHistory: () => {
            talking.toggleHistory();
          },
        });
        ui.hud.append(dialogueBox.element);
        dialogueBox.setRevealSpeed(settings.get('accessibility.revealSpeed'));
        settings.on('accessibility.revealSpeed', (speed) => {
          dialogueBox.setRevealSpeed(speed);
        });
        dialogueFrame = (ms) => {
          dialogueBox.frame(ms);
        };
        const talking: Conversations = new Conversations({
          reveal: {
            active: () => dialogueBox.revealing,
            finish: () => {
              dialogueBox.finishReveal();
            },
          },
          scrollHistory: (pixels) => {
            dialogueBox.scrollHistory(pixels);
          },
          world,
          player: player.entity,
          runtime,
          dialogueOf: (creature) => dialogueOfCreature.get(creature),
          speakerName: speakerNameResolver((dialogue) => dialogues.get(dialogue)),
          speakerPortrait: speakerPortraitResolver(
            (dialogue) => dialogues.get(dialogue),
            content.all('creature'),
          ),
          show: (model) => {
            dialogueBox.update(model);
          },
          // Talking is modal for input (mw-e22.19): gameplay frames are withheld, pointer lock goes.
          capture: conversationCapture(ui),
          publish: (key, value) => {
            root.dataset[key] = value;
          },
        });
        conversations = talking;
        // The pad drives an open conversation (D-pad or stick, A, X for history, B closes it).
        const dialoguePad = new UiInputAdapter((intent) => talking.intent(intent));
        dialoguePad.attach({
          window: { addEventListener: () => undefined, removeEventListener: () => undefined },
          navigator: globalThis.navigator,
          now: () => performance.now(),
        });
        dialoguePoll = () => {
          dialoguePad.poll();
        };
        // An open conversation takes Enter, E and the number keys before the game's own bindings.
        globalThis.window.addEventListener(
          'keydown',
          (event) => {
            if (!talking.keydown(event)) return;
            event.preventDefault();
            event.stopImmediatePropagation();
          },
          true,
        );
        afterStep.push(() => {
          talking.afterStep();
        });
        root.dataset['dialogue'] = JSON.stringify(talking.readout());
      }
      // A placed creature's death sets its slain fact (mw-e01.7), e.g. entity:slice/skeleton.slain.
      installSlainFacts(world, scene.id, loaded.layout.spawns);
      // A dying creature drops what it carries and rolls its loot table (mw-e01.5): the slice's
      // skeleton drops the gallery key at its body.
      startCreatureDrops(world, content, worldItems, scene.id, loaded.layout.spawns);
      // Puzzles (mw-e15.3): only in scenes whose content has some. The e2e reads their state from
      // #app[data-puzzles]; a solve by a route nobody declared goes to the dev log as telemetry.
      const puzzleHost = sceneHost(world, scenes, content);
      afterStep.push(puzzleHost.flush);
      const puzzles = startPuzzles(world, content, scene.id, {
        player: player?.entity,
        host: puzzleHost,
        killY: () => scenes.killPlane,
        report: (line) => {
          console.info(`telemetry ${line}`);
        },
        // A hint tier fired (mw-e15.11): the bark and the entities to pulse. The HUD beads (mw-e31)
        // draw them; until then they are published for the e2e and debug tools.
        onHint: (hint) => {
          root.dataset['puzzleHint'] = hintReadout(hint);
        },
      });
      if (puzzles !== undefined) {
        const puzzleWatch = new PuzzleWatch(puzzles);
        const drawPuzzles = (): void => {
          const json = puzzleWatch.changed();
          if (json !== undefined) root.dataset['puzzles'] = json;
        };
        drawPuzzles();
        afterStep.push(drawPuzzles);
      }
      const watch = watchCreatureAi(world, sceneCreatures.ai, navigation);
      if (watch !== undefined) {
        let publishedAi = '';
        let perfLine: HTMLElement | undefined;
        if (perf !== undefined) {
          perfLine = document.createElement('pre');
          perfLine.dataset['testid'] = 'perf-overlay';
          hud.append(perfLine);
        }
        afterStep.push(() => {
          watch.step();
          const readout = watch.readout();
          const json = JSON.stringify(readout);
          if (json === publishedAi) return;
          root.dataset['ai'] = publishedAi = json;
          if (perfLine !== undefined) perfLine.textContent = formatPerceptionStats(readout);
        });
      }
      // Every creature — the scene's, the console's, respawned ones — gets a placeholder capsule
      // (with bones for the Forgotten's placeholder-capsule-bones mesh, mw-e13.1).
      // Its body glows while it winds up a telegraphed move (mw-e04.20); the telegraph watch exists
      // only where creatures do, and a step with no telegraph change costs one empty check.
      const creatureProxies = new Map<EntityId, ReturnType<typeof createCreatureProxy>>();
      // Which look each Forgotten miner wears: one salt per game session, hashed with the miner's
      // entity, so a new game looks different; ?miner=N pins one (mw-1ja).
      // Their animation: the shared humanoid rig and clips, posed by a driver of their own (the
      // testbed's demo characters use another); creatures walk by how far they moved (mw-e37.402).
      const creatureGraph = compileGraph(
        content.get('anim-graph', PLAYER_RIG_ID),
        content.all('anim-clip'),
      );
      const creatureRead = simAnimReader({
        moves: combat.moves,
        locomotion: creatureLocomotion(),
        // The shield-bearer's raise, hold and lower follow its guard component (mw-ju8.24).
        guard: true,
      });
      const minerDriver = new AnimationDriver(world);
      creatureAnimation = minerDriver;
      // A creature that dies falls where it stood and stays there (src/render/creatures/death.ts).
      const deaths = new CreatureDeaths();
      creatureDeaths = deaths;
      // A creature that takes damage flashes white for 80 ms (mw-e29.4).
      const flashes = new HitFlashes();
      hitFlashes = flashes;
      let frameMs = 0;
      world.events.on(DamageApplied, ({ target, total }) => {
        const proxy = creatureProxies.get(target);
        if (proxy !== undefined && total > 0) flashes.flash(proxy, frameMs);
      });
      frameClock = (ms) => {
        frameMs = ms;
      };
      const creatureHeights = new Map<EntityId, number>();
      const minerSalt = randomSalt();
      const pinnedMiner = variantFromSearch(location.search);
      const drawCreatures = (): void => {
        bindCreatures(world, sync, (entity, look) => {
          const object = createCreatureProxy({
            id: look.id,
            radius: look.nav.radius,
            height: look.nav.height,
            armed: look.armed,
            mesh: creatures.table.get(look.id)?.def.presentation.mesh,
            variant: pinnedMiner ?? pickVariant(minerSalt, entity),
            animation: {
              rig: creatureGraph.rig,
              attach: (view) => {
                if (zeroHealth(world, entity)) return;
                minerDriver.add(entity, {
                  name: look.id,
                  controller: new AnimationController(creatureGraph),
                  read: creatureRead,
                  apply: (pose) => {
                    view.apply(pose);
                  },
                });
              },
            },
          });
          view.scene.add(object);
          creatureProxies.set(entity, object);
          creatureHeights.set(entity, look.nav.height);
          if (zeroHealth(world, entity)) deaths.start(object, look.nav.height, true);
          const binding = object3DBinding(object, readSandboxDummyTransform);
          return {
            ...binding,
            dispose: (target: typeof object) => {
              creatureProxies.delete(entity);
              creatureHeights.delete(entity);
              binding.dispose(target);
            },
          };
        });
      };
      drawCreatures();
      afterStep.push(drawCreatures);
      // A creature's death: it falls, then dissolves over 1.2 s and its render entity is removed
      // (mw-e29.7). Render-only: the sim keeps the entity (its health carries through saves), so
      // its binding stays and only the drawn proxy goes.
      corpseDissolves = attachCorpseDissolves({
        events: world.events,
        proxyOf: (entity) => creatureProxies.get(entity),
        dissolve: (entity, proxy) =>
          magicLooks.dissolve(proxy, {
            tint: DEATH_TINT,
            intensity: 1,
            feet: proxy.position.y,
            height: creatureHeights.get(entity) ?? 1.8,
            seed: entity,
          }),
        progress: (dissolve, progress) => {
          dissolve.setProgress(progress);
        },
        remove: (_entity, proxy, dissolve) => {
          dissolve.dispose();
          proxy.removeFromParent();
        },
      });
      creatureIds = () => [...creatureProxies.keys()].map(Number);
      world.events.on(Died, ({ target }) => {
        const proxy = creatureProxies.get(target);
        if (proxy === undefined) return;
        minerDriver.remove(target);
        deaths.start(proxy, creatureHeights.get(target) ?? 1.8);
      });
      if (creaturesInstalled(world)) {
        const telegraphs = new CreatureTelegraphs(world);
        afterStep.push(() => {
          for (const [entity, look] of telegraphs.drain()) {
            const proxy = creatureProxies.get(entity);
            if (proxy !== undefined) showCreatureTelegraph(proxy, look);
          }
        });
      }
      // Sandbox dummies — the scene's and any the console spawns — get grey-box bodies.
      const bindDummies = (): void => {
        bindSandboxDummies(world, sync, (entity) => {
          const attacker = world.has(entity, AttackerDummyComponent);
          const object = createSandboxDummy({
            radius: combat.sandbox.tuning.dummy.radius,
            attacker,
          });
          view.scene.add(object);
          return object3DBinding(object, readSandboxDummyTransform);
        });
      };
      bindDummies();
      afterStep.push(bindDummies);
      const isSandbox = scene.id === combat.sandbox.tuning.scene;
      if (isSandbox || new URLSearchParams(location.search).has('frames')) {
        sandboxHud = createSandboxHud({
          world,
          root,
          hud: ui.hud,
          keys: globalThis.window,
          loop,
          moves: combat.moves,
          player: () => player?.entity,
          hitboxes: hitOverlay,
          visible: true,
          keysEnabled: () => !ui.capturesInput,
        });
        const sandboxHint = document.createElement('p');
        sandboxHint.dataset['testid'] = 'sandbox-hint';
        sandboxHint.textContent = SANDBOX_HINT;
        hud.append(sandboxHint);
      }
      const { radius, torso } = TRAINING_DUMMY;
      for (const entity of dummies) {
        const object = createTrainingDummy({ radius, height: torso.top });
        view.scene.add(object);
        sync.bind(entity, object3DBinding(object, readDummyTransform));
      }
      dummy = dummies[0];
      if (dev !== undefined && vfxMode !== undefined && vfxMode !== 'stats') {
        const [x, y, z] = scene.camera.target;
        const centre = playerStart(loaded.layout.spawns)?.position ?? { x, y, z };
        vfxDemo = new dev.VfxDemo(vfx, vfxMode, centre);
      }
      if (dev !== undefined && arrowDemoOrder !== undefined) {
        arrowDemo = new dev.ArrowDemo(
          world,
          combat.bow.arrows,
          arrowDemoOrder,
          dev.parseArrowDemoLane(location.search),
        );
      }
      if (magicMode !== undefined) {
        magicDemo = new MagicDemo(
          view.scene,
          magicLooks,
          magicMode,
          parseFocusParam(location.search),
        );
      }
      // Level deltas (mw-e27.3, mw-e27.4): with everything the scene spawned in place, before the
      // first tick, the level's baseline is taken and any changes stored for it are applied. Saves
      // capture how the level differs from it; dropped items persist with the level.
      if (transit !== undefined && player !== undefined) {
        applyCarriedPlayer(world, player.entity, transit.carry, carryOptions);
        // The class's controller tuning (the kit block above applies it for a chosen class).
        const classId = carriedClassId(transit.carry);
        if (classId !== undefined && isPlayerClass(classId)) {
          const profile = content.get('controller', PLAYER_CONTROLLER_ID);
          commands.push(tuneCommand(player.entity, controllerTuningFor(profile, classId)));
          root.dataset['playerClass'] = classId;
        }
      }
      registerPersistence(world);
      // Creature repopulation (mw-ju8.29): opted-in skeletons killed long enough ago (days pass by
      // resting) stand at their spawns again, so their dead entries leave the stored deltas. Sleeping
      // while this scene is loaded brings them back at once, when out of the player's sight.
      repopulateOnArrival(world, scene.id, loaded.layout.spawns);
      installRepopulationOnRest(world, {
        level: scene.id,
        spawns: loaded.layout.spawns,
        spawnOptions: creatures.spawn,
        sight: sightWorld,
        player: player?.entity,
      });
      levelDeltasOf(world).enter(
        world,
        new WorldPersistence({
          spawners: [worldItemSpawner(worldItems), arrowSpawner()],
          settle: fireSettleOptions(content),
          warn: (message) => {
            console.warn(message);
          },
        }),
        scene.id,
        sceneAuthoredEntities(world, loaded),
        sceneDormantEntities(loaded),
      );
      // Rest-reset policies (mw-e27.7): resting puts back what is declared to reset on rest.
      installRestPolicies(world);
      // Rest lamps (mw-e42.4): lighting one sets its lit fact and makes it the current lamp.
      installRestLamps(world, { scene: scene.id });
      // Fact-gated spawns (mw-e27.8): spawnIf, despawnIf and variant groups were settled when the
      // scene loaded; now they follow the facts, swapping only while the spawn is out of view.
      const variants = watchSpawnVariants({
        world,
        loader: scenes,
        content,
        creatures: creatures.spawn,
        inView: (point) => ndcInView(projectToNdc(camera, point)),
      });
      if (variants !== undefined) {
        afterStep.push(() => {
          variants.step();
        });
      }
      persistDroppedItems(world, () => scene.id);
      // Arrows that stick in the level stay with it (mw-e05.7).
      persistRestingArrows(world, () => scene.id);
      // The scene's ways into other scenes (mw-e01.11); answered by `transitions` below.
      if (player !== undefined) installSceneTransitions(world, loaded.layout, player.entity);
      // Size the light pools for the lights the scene starts with before the first frame compiles
      // its materials, so they compile once rather than again on the first tick (mw-e32.26). The
      // same for the light masks: they are compiled in only when a wall cuts into a light
      // (mw-e37.444), so say now whether one cuts into a light the scene starts with.
      const startField = pendingField(world, light.field);
      const startLights = selectLights(startField.lights(), camera.position, lightRig.caps);
      lightRig.reserve(
        startLights.points.length,
        startLights.spots.length,
        [...startLights.points, ...startLights.spots].some((l) => {
          const { entity } = l;
          return entity !== null && lightOccluded(l, (at) => lightReaches(startField, entity, at));
        }),
      );
      label.textContent = sceneLabel(scene, __BUILD_SHA__);
      root.dataset['scene'] = scene.id;
    } else {
      label.textContent = `No scene · build ${__BUILD_SHA__}`;
      arrival?.dismiss();
      showSceneError(root, request.requested, request.available);
    }
    // Death → reload (mw-e30.7): the player's Died opens the death screen; loading a save or
    // restarting the area reloads the page, which tears the whole world down and builds it again.
    const areaId = request.kind === 'scene' ? request.id : undefined;
    const session = sessionStore();
    // Whether the world moved on since it was last saved or loaded: Quit to Title asks first then.
    const progress = new SaveProgress(() => world.tick);
    // The "not safe to save now" checks (mw-e01.7): they hold back autosaves and disable the pause
    // menu's Save with their reason (mw-e01.3). In m1, a creature in Combat.
    const saveVetoes = {
      [COMBAT_VETO_ID]: combatVeto(world),
      // Nor while the player hides in a wardrobe (mw-e03.23).
      [HIDING_VETO_ID]: hidingVeto(world, () => player?.entity),
      // Nor mid-conversation: the dialogue in progress is not saved (mw-e22.9).
      [DIALOGUE_VETO_ID]: dialogueVeto(() => conversations),
    };
    const safety = new SafetyVetoes();
    for (const [id, veto] of Object.entries(saveVetoes)) safety.register(id, veto);
    // Items no longer in content are dropped from a loaded save with a warning (mw-e17.8).
    const saveRegistry = createGameSaveRegistry({
      knownItem: (id) => content.has('item', id),
      warn: (message) => {
        console.warn(message);
      },
    });
    const saveBuild = {
      gameVersion: GAME_VERSION,
      buildSha: __BUILD_SHA__,
      contentHash: 'unversioned',
    };
    // Every save names the player's class (mw-e30.14), the one class selection applied.
    const describe = () => describeSave(world, player?.entity, content, areaId ?? '');
    // Leaves for the title screen: the page reloads into the front door (Quit to Title, the slice's
    // completion card, Restart area with no class chosen).
    const leaveForTitle = (): void => {
      const search = titleSearch(location.search);
      location.assign(`${location.pathname}${search === '' ? '' : `?${search}`}`);
    };
    const deathReload = saves.then(
      ({ store }) =>
        new DeathReload({
          ui,
          world,
          store,
          registry: saveRegistry,
          build: saveBuild,
          now: () => Date.now(),
          session,
          areaId,
          // A reload leaves the menus (?menu=) behind and names its scene, so restarting the area
          // from the front door (no ?scene=) restarts the scene rather than showing the title.
          // Restart area names the session's class too (?class=), so the boot is a New Game as that
          // class (mw-e01.16): the same hand-off as the title's, with fresh world facts.
          navigate: (area, classId) => {
            const scene = area ?? areaId;
            location.search = searchWithoutMenu(location.search, {
              ...(scene !== undefined && { scene }),
              ...(classId !== undefined && { class: classId }),
            });
          },
          chosenClass: () => (player === undefined ? undefined : classOf(world, player.entity)),
          toTitle: leaveForTitle,
          describe,
          publish: (readout) => {
            root.dataset[READOUT_ATTRIBUTE[readout.kind]] = JSON.stringify(readout);
            if (readout.kind !== 'death') progress.mark();
            // A death's reload has loaded its save: the player is back in play (mw-e01.8).
            const respawn = pending?.respawn;
            if (readout.kind === 'loaded' && respawn !== undefined && player !== undefined) {
              announceRespawn(world, {
                player: player.entity,
                mode: 'reload',
                rule: respawn.rule,
                slot: readout.slot,
              });
            }
            // The level changes a save holds, and the loaded level's changes after a load
            // (mw-e27.4): the e2e reads them from #app[data-level-deltas].
            if (readout.kind !== 'death') {
              root.dataset['levelDeltas'] = JSON.stringify(levelDeltasOf(world).capture(world));
            }
          },
          warn: (message) => {
            console.warn(message);
          },
        }),
    );
    // The title menu and the Load / Save screens (mw-e30.11): Continue and Load reload into the
    // save's area through the death screen's hand-off; while saves live only in memory every slot
    // screen warns. `?menu=title|load|save` opens one at boot, and a page with no scene, new-game or
    // menu parameter opens the title (the front door, mw-e01.2); the pause menu's Save and Load are
    // mw-e01.3. The e2e reads #app[data-save-menu-*].
    const saveMenus = Promise.all([saves, deathReload]).then(
      ([{ store, warning }, reload]) =>
        new SaveMenus({
          ui,
          world,
          store,
          registry: saveRegistry,
          build: saveBuild,
          now: () => Date.now(),
          describe,
          captureThumbnail,
          warning,
          load: (load) => {
            reload.reload(load);
          },
          // New Game opens class selection over the scene behind the title; a scene with no player
          // to give a class to reloads into a new game instead.
          newGame: (back) => {
            markFrontDoor('newGameMs');
            if (startNewGame !== undefined) startNewGame(back);
            else location.search = searchWithoutMenu(location.search, { newgame: '' });
          },
          publish: (readout: SaveMenuReadout) => {
            root.dataset[SAVE_MENU_ATTRIBUTE[readout.kind]] = JSON.stringify(readout);
            if (readout.kind === 'saved') progress.mark();
            if (readout.kind === 'title' && frontDoor.titleMs === undefined) {
              markFrontDoor('titleMs');
            }
          },
          warn: (message) => {
            console.warn(message);
          },
        }),
    );
    // Autosaves (mw-e01.7, mw-e30.5): in a scene with a player, entering a checkpoint volume (the
    // slice's CP-1 and CP-2) and finishing the slice write the autosave ring once it is safe, never
    // while a creature is in Combat. The e2e reads each attempt from #app[data-autosave].
    if (player !== undefined && areaId !== undefined) {
      const checkpoints = isCheckpoint;
      sliceCard = new SliceCompleteController({
        ui,
        world,
        fact: SLICE_COMPLETE_FACT,
        className: () => describe().characterName,
        saveBlocked: () => safety.active()[0]?.reason ?? null,
        returnToTitle: leaveForTitle,
        publish: (state) => {
          root.dataset['sliceComplete'] = state;
        },
      });
      const card = sliceCard;
      let autosave: GameAutosave | undefined;
      void saves.then(({ store }) => {
        autosave = new GameAutosave({
          world,
          slots: new SaveSlots({
            store,
            registry: saveRegistry,
            build: saveBuild,
            now: () => Date.now(),
          }),
          describe: () => ({ ...describe(), captureThumbnail }),
          ...(checkpoints !== undefined && { isCheckpoint: checkpoints }),
          milestones: [SLICE_COMPLETE_FACT],
          vetoes: saveVetoes,
          publish: (event) => {
            root.dataset['autosave'] = JSON.stringify(autosaveReadout(event));
            if (event.type === 'saved') progress.mark();
            card.autosave(event);
          },
          warn: (message) => {
            console.warn(message);
          },
        });
        if (transit !== undefined) {
          autosave.scheduler.request({ kind: 'area-transition', source: transit.to });
        }
      });
      afterStep.push(() => {
        void autosave?.afterStep();
      });
      // Leaving by a transition volume (mw-e01.11): saves the area's changes, carries the player and
      // reloads into the target scene. An arrival autosaves once it is safe (the area-transition
      // trigger of mw-e30.5), so Continue resumes in the new area.
      const hero = player.entity;
      const controller = new TransitionController({
        world,
        player: hero,
        sceneId: () => root.dataset['scene'] ?? '',
        registry: saveRegistry,
        areaName: (id) => content.get('scene', id).name,
        session: transitStore,
        now: () => Date.now(),
        // In place (mw-ju8.28): no page reload; the next session boots from the same hand-off.
        navigate: (search) => {
          swapArea(search);
        },
        search: () => location.search,
        overlayParent: root,
        publish: (readout) => {
          root.dataset['transit'] = JSON.stringify(readout);
        },
        warn: (message) => {
          console.warn(message);
        },
      });
      transitions = controller;
      afterStep.push(() => {
        controller.afterStep();
      });
    }
    // The pause menu (mw-e01.3): Esc, P or the pad's Menu while playing. Its Settings, Save and Load
    // open over it (Back returns to it); Save is disabled while a safety veto objects; Quit to Title
    // asks first when there is unsaved progress, then reloads into the front door. The e2e reads
    // #app[data-pause] (open/closed).
    let inPlay = false;
    if (player !== undefined && areaId !== undefined) {
      const hero = player.entity;
      // The journal (mw-e23.6): only on the player's key or the pause menu, never by itself, so
      // debug scene boots stay clear. #app[data-journal] (open or closed) is the e2e's readout.
      const questRuntime = gameLogic.quests;
      const journalModel =
        questRuntime === undefined
          ? undefined
          : (): JournalModel =>
              buildJournal(
                journalSources(content, {
                  quests: questRuntime,
                  facts: world.facts,
                  rumours: rumourBook,
                }),
              );
      if (journalModel !== undefined) {
        // The new-entry toast, the unread mark and the pinned tracker (mw-e23.6.1): small HUD pieces
        // that take no focus, so debug scene boots stay clear.
        const journalHud = new JournalHud({
          trackerEnabled: settings.get('gameplay.questTracker'),
        });
        ui.hud.append(journalHud.element);
        settings.on('gameplay.questTracker', (on) => {
          journalHud.setTrackerEnabled(on);
        });
        journalNotices = new JournalNotices({
          events: world.events,
          defs: content.all('quest') as unknown as readonly QuestDef[],
          model: journalModel,
          hud: journalHud,
          now: () => performance.now(),
          rumours: rumourBook,
        });
        afterStep.push(() => {
          journalNotices?.afterStep();
        });
      }
      const journal =
        journalModel === undefined
          ? undefined
          : new JournalController({
              ui,
              canOpen: () => inPlay && playerInput.enabled && !isPlayerDead(world, hero),
              keys: () => sampler.bindings.journal,
              model: journalModel,
              unread: () => journalNotices?.unread() ?? {},
              onViewed: (tab) => {
                journalNotices?.viewed(tab);
              },
              publish: (state) => {
                root.dataset['journal'] = state;
              },
            });
      journalUi = journal;
      globalThis.window.addEventListener('keydown', (event) => {
        if (journal?.keydown(event) === true) event.preventDefault();
      });
      const pause = new PauseController({
        ui,
        canPause: () => inPlay && playerInput.enabled && !isPlayerDead(world, hero),
        openJournal: () => {
          journal?.open(undefined, true);
        },
        saveBlocked: () => safety.active()[0]?.reason ?? null,
        unsavedProgress: () => progress.unsaved,
        pauseKeys: () => sampler.bindings.pause,
        openSettings: () => {
          openOptionsMenu(ui, settings, { bindings: bindingsEditor });
        },
        openSave: () => {
          void saveMenus.then((menus) => menus.openSave());
        },
        openLoad: () => {
          void saveMenus.then((menus) => menus.openLoad());
        },
        quitToTitle: leaveForTitle,
        publish: (state) => {
          root.dataset['pause'] = state;
          mixBindings?.setPaused(state === 'open');
        },
      });
      pauseUi = pause;
      globalThis.window.addEventListener('keydown', (event) => {
        if (pause.keydown(event)) event.preventDefault();
      });
    }
    const openRequestedMenu = (): void => {
      const menu = bootMenuRequest(location.search);
      if (menu.kind === 'unknown')
        console.warn(`?menu=${menu.value}: not a menu (title, load, save)`);
      if (menu.kind !== 'open') return;
      void saveMenus.then((menus) => menus.open(menu.menu));
    };
    // The player's death (mw-e01.8): its Died freezes its input and starts the death beat (the sim
    // counts it in ticks; the content says how long); when the beat ends, the respawn rule for the
    // scene decides what follows: the death screen, which offers Load last save, and Wake first when
    // the rule wakes the player with the world kept (mw-e42.5: at the current rest lamp). A wake
    // leaves as an area crossing does, to this scene or another, and the arriving session finishes
    // it. The e2e reads the death from #app[data-player-death] and the respawn after a reload or a
    // wake from #app[data-respawned].
    if (player !== undefined && request.kind === 'scene') {
      const rules = content.get('respawn-rules', RESPAWN_RULES_ID);
      const respawnRules = new RespawnRules(respawnRulesFrom(rules));
      installPlayerDeath(world, {
        player: player.entity,
        region: request.id,
        rules: respawnRules,
        beatSeconds: rules.deathBeatSeconds,
        warn: (message) => {
          console.warn(message);
        },
      });
      const fade = new DeathFade();
      ui.hud.append(fade.element);
      const body = player;
      deathBeat = new DeathBeat({
        world,
        player: body.entity,
        view: {
          pullBack: (fraction) => {
            body.pullBack(fraction);
          },
          fade: (progress) => {
            fade.update(progress);
          },
        },
        onReload: ({ rule }) => {
          void deathReload.then((reload) => reload.playerDied({ rule }));
        },
        onWake: (end) => {
          const offer = wakeOffer(end, {
            rules: respawnRules,
            content,
            depart: (scene, spawn, wake) => transitions?.depart(scene, spawn, wake) ?? false,
            // Inside the Wake press, the one gesture that can retake the lock (mw-e42.30).
            takeControl: () => {
              playerInput.takeLock();
            },
            warn: (message) => {
              console.warn(message);
            },
          });
          void deathReload.then((reload) =>
            reload.playerDied(
              { rule: end.rule },
              offer && { text: offer.text, onWake: offer.wake },
            ),
          );
        },
        publish: (readout) => {
          root.dataset['playerDeath'] = JSON.stringify(readout);
        },
        warn: (message) => {
          console.warn(message);
        },
      });
      const wakeHud = new WakeLine();
      wakeLineHud = wakeHud;
      ui.hud.append(wakeHud.element);
      world.events.on(playerRespawned, (respawned) => {
        root.dataset['respawned'] = JSON.stringify(respawned);
        sampler.releaseToggles();
        const line = respawned.text === undefined ? undefined : wakeLine(content, respawned.text);
        if (line !== undefined) wakeHud.show(line, performance.now());
      });
      // Arrived by a wake: the player, already at the lamp with what they carried, is restored.
      completeWake({
        world,
        player: body.entity,
        transit,
        scene: content.get('scene', request.id),
        content,
      });
      world.events.on(playerDied, () => {
        sampler.releaseToggles();
      });
      bowEquipped = () =>
        world.isRegistered(BowComponent) && world.get(body.entity, BowComponent)?.equipped === true;
    }
    const pending: PendingLoad | undefined = takePendingLoad(session);
    // Difficulty presets and assists (mw-e31.10): the settings feed the sim's DifficultyConfig as a
    // command (so replays record it), a loaded save's config shows back in the settings, and each
    // change is logged locally. #app[data-difficulty] reads the choice and the sim's multipliers.
    const difficultyPresets = loadDifficultyPresets(content.get('game', GAME_CONFIG_ID));
    const publishDifficulty = (): void => {
      root.dataset['difficulty'] = JSON.stringify({
        choice: choiceOf(world.difficulty, difficultyPresets),
        config: world.difficulty,
        tick: world.tick,
      });
    };
    const difficulty = bindDifficulty({
      settings,
      world,
      presets: difficultyPresets,
      submit: (command) => {
        commands.push(command);
      },
      telemetry: (event) => {
        console.info(`telemetry ${JSON.stringify(event)}`);
        publishDifficulty();
      },
    });
    publishDifficulty();
    // The debug console (mw-e33.1): its own chunk, loaded only in dev builds or with ?debug=1.
    const consoleGate = {
      built: __DEBUG_CONSOLE__,
      dev: import.meta.env.DEV,
      search: location.search,
    };
    const sandboxScene = request.kind === 'scene' && request.id === combat.sandbox.tuning.scene;
    const debugPage =
      __DEBUG_CONSOLE__ && debugConsoleEnabled({ ...consoleGate, sandbox: sandboxScene });
    // `save [slot]` (mw-e30.7): writes the world into a slot and publishes its state hash.
    // The save reads the world when called, so a replay's save (made mid-frame, between two sim ticks of
    // the loop) must not wait a microtask for the death-reload controller: it is kept once it is ready.
    let reloadReady: Awaited<typeof deathReload> | undefined;
    void deathReload.then((reload) => {
      reloadReady = reload;
    });
    const debugSave = (slot: SlotId): void => {
      const failed = (error: unknown): void => {
        console.error(error);
      };
      if (reloadReady !== undefined) reloadReady.debugSave(slot).catch(failed);
      else void deathReload.then((reload) => reload.debugSave(slot)).catch(failed);
    };
    // Input logs (mw-e01.9): a debug page records the inputs and console commands it is given as
    // window.mwInputRecording, and plays a segment set as window.mwInputReplay (by the e2e's init
    // script) back into the same sim ticks, publishing its progress on #app[data-input-replay].
    const inputRecorder = debugPage ? new InputRecorder(() => world.tick) : undefined;
    if (inputRecorder) {
      // Not logged: what the console swallows (its keys, and everything while it is open), which a
      // replay has no console to take.
      inputRecorder.tap(
        sampler,
        (op) =>
          root.dataset['debugConsole'] === 'open' ||
          ('code' in op && (op.code === 'Backquote' || op.code === 'Escape')),
      );
      (window as unknown as { mwInputRecording: () => unknown }).mwInputRecording = () =>
        inputRecorder.segment();
      const replay = (window as unknown as { mwInputReplay?: InputLogSegment }).mwInputReplay;
      replaying = replay !== undefined;
      if (replaying) {
        toggleLocked = true;
        sampler.setToggled([]);
      }
      const player =
        replay === undefined
          ? undefined
          : new InputPlayer(replay, {
              down: (code) => {
                sampler.down(code);
              },
              up: (code) => {
                sampler.up(code);
              },
              look: (x, y) => {
                sampler.look(x, y);
              },
              releaseAll: () => {
                sampler.releaseAll();
              },
              command: (command) => {
                commands.push(command as GameCommand);
              },
              save: (slot) => {
                if (isSlotId(slot)) debugSave(slot);
              },
            });
      replayPlaying = () => player !== undefined && !player.done;
      let published = '';
      beforeSample = (tick) => {
        inputRecorder.sampled(tick);
        if (player === undefined) return;
        player.advance(tick);
        const json = JSON.stringify({
          startTick: player.startTick,
          remaining: player.remaining,
          done: player.done,
        });
        if (json !== published) root.dataset['inputReplay'] = published = json;
      };
    }
    if (debugPage) {
      void Promise.all([
        import('@tools/console/start'),
        import('@tools/ai-debug/start'),
        import('@tools/field-debug/start'),
        import('@tools/world-state/start'),
        import('@tools/epilogue/commands'),
      ]).then(
        ([
          { startDebugConsole, unboundDebugSpawns },
          { startAiDebug },
          { startFieldDebug },
          { startWorldState },
          { registerEpilogueCommands },
        ]) => {
          const bookmarks = new Map(
            (scenes.current?.layout.spawns ?? []).map(
              (spawn) => [spawn.id, spawn.position] as const,
            ),
          );
          const debugConsole = startDebugConsole({
            world,
            submit: (command) => {
              inputRecorder?.record({ op: 'command', command });
              commands.push(command as GameCommand);
            },
            player: (): EntityId | undefined => player?.entity,
            // ctl.get / ctl.set / ctl.dump (mw-e02.3) over the player's live controller tuning.
            controller: content.get('controller', PLAYER_CONTROLLER_ID),
            spawnables: [...spawners.keys()].sort(),
            items: content
              .all('item')
              .map((item) => item.id)
              .sort(),
            itemCategories: Object.fromEntries(
              content.all('item').map((item) => [item.id, item.category]),
            ),
            spells: magic?.spellIds ?? [],
            selectSpell: (id) => castSelect?.(id) ?? false,
            // Sandbox dummies take options (mw-e04.9: `spawn dummy --poise 60`); props take none.
            // Creatures take a route (mw-e11.21: `spawn fixture-guard --patrol 0,0,12;0,0,20`).
            checkSpawn: (content, options) =>
              combat.spawners.has(content)
                ? checkSandboxSpawn(combat.sandbox, content, options, world.clock.hz)
                : creatures.spawners.has(content)
                  ? checkCreatureSpawn(options)
                  : Object.keys(options).length === 0
                    ? undefined
                    : `${content} takes no options`,
            sandbox: (command) => checkSandboxCommand(combat.sandbox, command, world.clock.hz),
            bookmarks: () => bookmarks,
            // `spawn … at-cursor` (mw-e12.4): where the centre of the view meets the level.
            cursorPoint: () =>
              viewCentrePoint(physics, {
                position: camera.position,
                quaternion: camera.quaternion,
              }),
            scenes: scenes.available(),
            loadScene: (id) => {
              const params = new URLSearchParams(location.search);
              params.set('scene', id);
              location.search = params.toString();
            },
            loop,
            save: (slot) => {
              inputRecorder?.record({ op: 'save', slot });
              debugSave(slot);
            },
            // A UI screen (mw-e00.23): while open it captures input, so the player gets no action
            // frames and pointer lock is released; the sim keeps running.
            dom: { document, keys: globalThis.window, screens: ui },
            storage: globalThis.localStorage,
            onToggle: (open) => {
              root.dataset['debugConsole'] = open ? 'open' : 'closed';
            },
          });
          // ai.debug / ai.freeze / ai.step (mw-e11.17): the overlay reads sim introspection snapshots;
          // a click with the pointer free selects an agent; the probe reads the light under the
          // crosshair. The e2e reads what it drew from #app[data-ai-debug].
          aiDebug = startAiDebug({
            world,
            loop,
            registry: debugConsole.registry,
            scene: view.scene,
            camera,
            root,
            pointerLocked: () => document.pointerLockElement !== null,
            light: light.field,
            cursorPoint: () =>
              viewCentrePoint(physics, {
                position: camera.position,
                quaternion: camera.quaternion,
              }),
            publish: (json) => {
              root.dataset['aiDebug'] = json;
            },
          });
          // Its click listener sits on #app, which outlives the session (mw-e32.12): a swap that
          // left it would keep every earlier area's world reachable from the root.
          scope.onDispose(() => {
            aiDebug?.dispose();
          });
          // fields / inspect / stim (mw-e03.29): element-field and light heatmaps, the property
          // inspector and the stimulus timeline. Off until a command turns it on; it only reads.
          fieldDebug = startFieldDebug({
            world,
            registry: debugConsole.registry,
            scene: view.scene,
            camera,
            root,
            light: light.field,
            cursorPoint: () =>
              viewCentrePoint(physics, {
                position: camera.position,
                quaternion: camera.quaternion,
              }),
            publish: (json) => {
              root.dataset['fieldDebug'] = json;
            },
          });
          // epilogue.preview <ending> (mw-e39.40): plays the slideshow of a headline ending.
          registerEpilogueCommands(debugConsole.registry, {
            preview: (ending) => {
              epilogueUi?.controller.queuePreview(ending);
            },
          });
          // facts.* / deltas.list / state.* (mw-e27.6): inspect, edit, snapshot and diff the world's
          // facts and per-level deltas, against live state, in-memory snapshots or save slots.
          void saves.then(({ store }) => {
            worldState = startWorldState({
              world,
              registry: debugConsole.registry,
              root,
              store,
              saves: saveRegistry,
              publish: (json) => {
                root.dataset['worldState'] = json;
              },
            });
          });
          // Props the console spawned get grey-box objects like the scene's own props: a movable one
          // a body-sized box following its physics pose.
          afterStep.push(() => {
            for (const { entity, placement } of unboundDebugSpawns(world, (id) => sync.has(id))) {
              const size =
                placement.prop !== undefined && world.has(entity, PhysicsObjectComponent)
                  ? props(placement.prop)?.size
                  : undefined;
              sync.bind(
                entity,
                size === undefined
                  ? object3DBinding(greybox.spawn(placement), readSceneTransform)
                  : object3DBinding(greybox.body(placement, size), readPhysicsObjectTransform),
              );
            }
          });
          root.dataset['debugConsole'] = 'closed';
        },
      );
    }
    // Debug attribute (mw-e03.35 AC-4): colliders registered in the physics world.
    root.dataset['colliders'] = String(physics.count());
    // Debug attribute (mw-e32.12): the renderer's live GPU resources, so a test can see repeated
    // in-place area swaps (mw-ju8.28) not growing them. Refreshed every frame by the draw callback.
    const { geometries, textures } = view.renderer.info.memory;
    const programs = view.renderer.info.programs?.length ?? 0;
    root.dataset['rendererMemory'] = JSON.stringify({ geometries, textures, programs });
    // Debug attribute (mw-e03.39): the physics objects the scene spawned.
    root.dataset['physicsObjects'] = String(world.query(PhysicsObjectComponent).ids().length);
    writeCameraData();
    // A save chosen on the death screen (mw-e30.7) reloaded the page into its area; it loads into the
    // freshly built world before the first sim step.
    if (pending === undefined) {
      // The world as booted, before its first step: a Restart area and a New Game as the same class
      // publish the same state hash (mw-e01.16 AC-2, read by the e2e).
      root.dataset['bootState'] = JSON.stringify({ tick: world.tick, hash: hashWorld(world) });
      arrival?.playable();
      // A recorded input replay runs on the difficulty it was recorded with, not the player's.
      if (!replaying) difficulty.start();
      loop.start();
      inPlay = true;
      openRequestedMenu();
    } else
      void deathReload
        .then((reload) => reload.resume(pending))
        .finally(() => {
          // The save's difficulty wins over the settings (an old save has none: Adventurer).
          difficulty.adopt();
          publishDifficulty();
          loop.start();
          inPlay = true;
        });
  };

  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.dataset['testid'] = 'physics-status';
  root.append(status);
  // Debug builds (the console built in) add the frozen fixture creatures and the dev-only scenes
  // that place them (mw-e12.4); a release build loads only the game's content and never downloads
  // them.
  const content = gameContent();
  // The scene's navmesh (mw-e32.29) is fetched alongside them too; after a swap it is already in.
  const navmesh = requestedNavmesh(location.search);
  // Handled below, once physics is in; until then a failure must not count as unhandled.
  void navmesh.catch(() => undefined);
  // The knight model loads alongside physics and content (mw-e01.22); see startWorld's wait below.
  const playerModel = knightModel();
  void bootPhysics(
    () => import('@dimforge/rapier3d-deterministic'),
    (state) => {
      root.dataset['physics'] = state;
      status.textContent = state === 'loading' ? PHYSICS_LOADING_TEXT : '';
    },
  ).then((boot) => {
    if (!boot.ok) {
      // No physics, no sim (AC-5): say so instead of failing with an uncaught exception.
      status.setAttribute('role', 'alert');
      status.textContent = PHYSICS_FAILED_TEXT;
      console.error(boot.error);
      return;
    }
    root.dataset['physicsVersion'] = boot.module.version();
    status.remove();
    // The player's model is in before the world starts (mw-e01.22), so the first frame never shows
    // the grey-box stand-in.
    return Promise.all([content, playerModel, navmesh]).then(
      ([loaded, knight, mesh]) => {
        // A crossing swapped the area before physics, content and the model were ready: nothing to
        // start.
        if (scope.disposed) return;
        startWorld(boot.physics, loaded, knight, mesh);
        prefetchNeighbourNavmeshes(loaded, location.search);
      },
      (error: unknown) => {
        // The area's content failed to load or validate (its navmesh fetch, mw-e32.29): say so
        // instead of starting half a world.
        if (scope.disposed) return;
        status.setAttribute('role', 'alert');
        status.textContent = AREA_FAILED_TEXT;
        root.dataset['boot'] = 'area-failed';
        root.append(status);
        console.error(error);
      },
    );
  });
}

// Session storage for the death → reload hand-off (mw-e30.7); a browser that blocks it gets a
// stand-in for this page only, so the death screen still works (a load then starts the area afresh).
function sessionStore(): PendingLoadStorage {
  try {
    const storage = globalThis.sessionStorage;
    storage.getItem('');
    return storage;
  } catch {
    const items = new Map<string, string>();
    return {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => {
        items.set(key, value);
      },
      removeItem: (key) => {
        items.delete(key);
      },
    };
  }
}

// ?scene= named a scene that does not exist (mw-e00.21 AC-4): say so and link the real ones. The
// renderer keeps running on an empty world.
function showSceneError(root: HTMLElement, requested: string, available: readonly string[]): void {
  const message = sceneErrorMessage(requested, available);
  const panel = document.createElement('section');
  panel.setAttribute('role', 'alert');
  panel.dataset['testid'] = 'scene-error';
  const heading = document.createElement('h2');
  heading.textContent = message.heading;
  const body = document.createElement('p');
  body.textContent = message.body;
  const list = document.createElement('ul');
  for (const scene of message.scenes) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = scene.href;
    link.textContent = scene.id;
    item.append(link);
    list.append(item);
  }
  panel.append(heading, body, list);
  root.dataset['sceneError'] = requested;
  root.append(panel);
}

function showUnsupported(root: HTMLElement, missing: readonly MissingFeature[]): void {
  const message = unsupportedMessage(missing);
  const screen = document.createElement('section');
  screen.setAttribute('role', 'alert');
  screen.dataset['testid'] = 'unsupported-browser';
  const heading = document.createElement('h2');
  heading.textContent = message.heading;
  const body = document.createElement('p');
  body.textContent = message.body;
  const details = document.createElement('ul');
  for (const line of message.details) {
    const item = document.createElement('li');
    item.textContent = line;
    details.append(item);
  }
  screen.append(heading, body, details);
  root.dataset['boot'] = 'unsupported';
  root.append(screen);
}
