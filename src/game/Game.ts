import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  createBottle,
  createBottleParts,
  createGrenade,
  createGrenadeParts,
  createSmokeCanister,
} from "../vfx/ThrowableMeshes";

import { Renderer } from "../rendering/Renderer";
import {
  CULLED_ROOMS,
  loadVisibilityData,
  roomCullingWanted,
} from "../rendering/visibility";
import { RoomVisibility } from "../rendering/visibility/runtime";
import { addDepthFirst, depthFirstWanted } from "../rendering/DepthFirst";
import { ShadowCache, shadowCacheWanted } from "../rendering/ShadowCache";
import { PileDetail, pileDetailWanted } from "../world/PileDetail";
import { NO_ROOM_CULLING, roomBoxes } from "../rendering/visibility/signature";
import { InputManager } from "../input/InputManager";
import { Player } from "../player/Player";
import { Arena } from "../world/Arena";
import {
  DYNAMIC_DECAY,
  dynamicDecayAt,
  syncLightLists,
} from "../world/LightRegions";
import { ArenaCollision } from "../world/ArenaCollision";
import {
  ARMORY,
  ChainShutter,
  OneWayHatch,
  chainInReach,
  chainNear,
  doorAim,
  doorSweepBlocked,
  type HatchResult,
} from "../world/ArmoryMechanisms";
import { ArmoryMechanismView } from "../world/ArmoryMechanismView";
import { createTubeGlow } from "../world/ArmoryLighting";
import { createChamberGlow } from "../world/ChamberGlow";
import { createHangingTubeGlow } from "../world/HangingTubes";
import {
  BARRACKS_BULB,
  BREAK_BULB,
  JUNK_BULBS,
  POWER_BULB,
  YARD_BULB,
  createJunkBulbGlow,
} from "../world/JunkRoom";
import {
  ARMORY_VENT_HATCHES,
  ARMORY_VENT_TOP,
  isVentHatchId,
  ventDripPoints,
} from "../world/ArmoryVent";
import { SLIDE_SECONDS, isSlideHatch } from "../world/SlideHatch";
import {
  CEILING_SLAB_BULB_LIGHT,
  CEILING_SLAB_ID,
  CeilingSlabState,
  canBreakCeilingSlab,
  onCeilingSlab,
  type PlayerRole,
} from "../world/CeilingSlab";
import { slabBulb } from "../world/CeilingSlabMesh";
import { canShutDown } from "../world/PowerCircuits";
import { SlabDebris } from "../vfx/SlabDebris";
import { GeneratorView, generatorMarkId } from "../vfx/GeneratorView";
import { GeneratorSmoke } from "../vfx/GeneratorSmoke";
import { VenomBreach } from "../vfx/VenomBreach";
import { VenomTank } from "../vfx/VenomTank";
import { VenomVessels } from "../vfx/VenomVessels";
import { FacilityMarkings } from "../world/FacilitySigns";
import { FACILITY_BEACONS, FACILITY_SIGNS } from "../world/VenomFacility";
import { PowerState, type Circuit } from "../world/PowerCircuits";
import { VentDrips } from "../vfx/VentDrips";
import type { BoxSolid, GeneratorDefinition } from "../world/ArenaLayout";
import { CHAMBER_FLOOR } from "../world/RuinsChamber";
import { ShutterCrush } from "../combat/ShutterCrush";
import { ArenaDebug } from "../world/ArenaDebug";
import { CLIMB, angleBetween, ladderYaw } from "../player/Climb";
import {
  ARENA_HALF_X,
  ARENA_MAX_X,
  ARENA_HALF_Z,
  PERIMETER_WALL_HEIGHT,
  ROOF_HIGH,
  UPPER_FLOOR_Y,
} from "../world/ArenaLayout";
import { ARENA_LAYOUT } from "../world/UpperFloorMap";
import { EXTRACTION_POINT } from "../world/VaultCase";
import {
  inTunnel,
  ventCeilingY,
  ventFloorY,
  type VentBlock,
} from "../world/Vents";
import { assignSpawns } from "../world/SpawnSystem";
import { Character } from "../character/Character";
import type { CharacterMovementState } from "../character/Character";
import { CHARACTER_ASSET_PATH } from "../character/CharacterConfig";
import { AimedHand } from "../combat/AimedHand";
import { CharacterRig } from "../combat/CharacterRig";
import { CombatDebug } from "../combat/CombatDebug";
import { logCombatEvent } from "../combat/CombatLog";
import { CombatSystem } from "../combat/CombatSystem";
import { PlayerCombatant } from "../combat/PlayerCombatant";
import { ProjectileSystem, PROFILES } from "../combat/Projectiles";
import {
  FireSystem,
  fireAge,
  fireIntensity,
  zoneRadius,
} from "../combat/FireZones";
import { ExplosionSystem } from "../combat/Explosions";
import { FuelHazard } from "../combat/FuelHazard";
import { BreachBarrels } from "../combat/BreachBarrels";
import { SmokeSystem } from "../combat/Smoke";
import { canPerceive } from "../combat/Awareness";
import {
  aimThrow,
  perimeterClearFraction,
  traceThrowPath,
  type ThrowBounds,
  type ThrowWorld,
} from "../combat/ThrowableFlight";
import { createCapsule, segmentCapsuleEntry } from "../combat/Shapes";
import { TrainingDummy } from "../combat/TrainingDummy";
import { ElectricHazard } from "../combat/ElectricHazard";
import { CUTOFF_MARK_ID, ElectricPuddleView } from "../vfx/ElectricPuddleView";
import { HitFeedback } from "../ui/HitFeedback";
import { EquippedHud } from "../ui/EquippedHud";
import { ObjectivesView } from "../ui/ObjectivesView";
import { PerfReadout } from "../ui/PerfReadout";
import { OBJECTIVE_ID, ObjectiveLog, OBJECTIVES } from "../mission/Objectives";
import {
  ContainerState,
  newMatchSeed,
  planMatch,
  type PlacedContainer,
} from "../mission/MatchContainers";
import {
  componentForPickup,
  isMissionPickup,
  VENOM_COMPONENTS,
} from "../mission/VenomComponents";
import { ALL_CONTAINER_SLOTS, slotBox } from "../world/ContainerSlots";
import {
  MissionContainersView,
  containerMarkId,
} from "../world/MissionContainersView";
import { AccessMarks, accessPaint } from "../world/materials/AccessPaint";
import { Minimap } from "../ui/Minimap";
import { PlayerHealthBar } from "../ui/PlayerHealthBar";
import { PlayerUtilities } from "../inventory/PlayerUtilities";
import { ThrowStance, type HeldKind } from "../inventory/ThrowStance";
import type { UtilityType } from "../inventory/PlayerUtilities";
import { WeaponWheel } from "../inventory/WeaponWheel";
import { FireZoneView } from "../vfx/FireZoneView";
import { FuelSpillView } from "../vfx/FuelSpillView";
import { ThrowAimPreview } from "../vfx/ThrowAimPreview";
import { ThrownItemView } from "../vfx/ThrownItemView";
import { ExplosionView } from "../vfx/ExplosionView";
import { DRUMS_MARK_ID, RuinsExitView } from "../vfx/RuinsExitView";
import {
  EXIT_BARRELS,
  PLUG_IDS,
  exitSight,
  type ExitSight,
} from "../world/RuinsExit";
import { SmokeCloudView } from "../vfx/SmokeCloudView";
import { TacticalMap, type TeamMarker } from "../ui/TacticalMap";
import { doorPassage } from "../world/DoorPassage";
import { WeaponWheelView } from "../ui/WeaponWheelView";

/** The inventory slot behind each throwable. */
const THROWABLE_TYPE: Record<HeldKind, UtilityType> = {
  grenade: "GRENADE",
  molotov: "MOLOTOV",
  smoke: "SMOKE",
  dynamite: "DYNAMITE",
};

/** A pickup is taken only when the view's middle is this close to it (cosine of about 25 degrees). */
const PICKUP_LOOK_DOT = 0.9;
/** Seconds a container takes to search. */
const SEARCH_TIME = 1.2;
/** How far (m) from a container's side the player can search it. */
const SEARCH_REACH = 1.1;
/** How squarely a container must be looked at to be searched (~37 degrees). */
const SEARCH_LOOK_DOT = 0.8;
/** Moving further than this (m) from where a search began breaks it off. */
const SEARCH_MOVE_LIMIT = 0.25;

/** While hauling the chain: the most the view may turn from it, and tip up or down (rad). */
const CHAIN_LOOK_YAW = CLIMB.LOOK_RANGE;
const CHAIN_LOOK_PITCH = 0.9;
/** How far from the chain's line the player stands to haul it, so the hands are on it (m). */
const CHAIN_STAND_OFF = 0.5;

/** How far an opened hatch panel swings up on its hinge (radians). */
const HATCH_OPEN_ANGLE = 1.75;

/** How far a block of vent grating swings up on its hinge when it opens (radians). */
const VENT_PANEL_OPEN = 1.85;

/** Told when a start-up stage begins: its label and how many stages are done. */
export type StageReporter = (label: string, done: number) => void;

type ShadowLight = THREE.DirectionalLight | THREE.SpotLight | THREE.PointLight;

export class Game {
  // ============================================================
  // CORE SYSTEMS
  // ============================================================

  private readonly renderer: Renderer;
  private readonly arena: Arena;
  private readonly collision = new ArenaCollision();
  private readonly arenaDebug = new ArenaDebug(ARENA_LAYOUT);
  private readonly input: InputManager;
  private readonly player: Player;
  private crouchCancelled = false;
  private punchTimeLeft = 0;
  /** Flying punch: sprint-jump state, one punch per jump, held until landing. */
  private wasGrounded = true;
  private jumpPunchReady = false;
  private flyPunchUsed = false;
  private flyPunchActive = false;
  /** Heavy landing recovery after a flying punch; early clicks are ignored. */
  private flyLandTimeLeft = 0;
  private readonly flyLandIgnoreClicksTime = 0.35;
  private flyLandDuration = 0;
  /** Walking (not sprinting) jump punch: lighter punch and landing. */
  private flyPunchLight = false;
  /**
   * Heavy attacks need a build-up: you must have been sprinting forward for this
   * long. Starting a sprint (or standing still) and attacking gives the light
   * version instead.
   */
  private sprintBuildTime = 0;
  private readonly heavyBuildUpSeconds = 0.6;
  /** Heavy running punch in progress (first click while sprinting forward). */
  private runPunchTimeLeft = 0;
  /** An early click is remembered this long so fast spamming isn't dropped. */
  private punchBufferLeft = 0;
  private readonly punchBufferTime = 0.2;
  /** Alternating combo survives this long after a punch ends. */
  private comboTimeLeft = 0;
  private readonly comboGraceTime = 0.25;
  private readonly character: Character;

  // ============================================================
  // COMBAT (hit detection, damage, training dummy)
  // ============================================================

  private readonly combat = new CombatSystem();
  private readonly combatDebug = new CombatDebug();
  private readonly dummy: TrainingDummy;
  private readonly playerRig: CharacterRig;
  private readonly playerCombatant: PlayerCombatant;

  /** Last round's spawn assignment (player id -> spawn id), so a new round differs. */
  private lastSpawns: Record<string, string> | undefined;
  private previousF10 = false;

  /** F4 toggles the combat debug overlay, F6 toggles the dummy's guard. */
  private previousF4 = false;

  /** Floating damage numbers and the BLOCKED tag (no health over anyone's head). */
  private readonly hitFeedback: HitFeedback;

  /** This player's utilities and what they have selected (not shared). */
  private readonly utilities = new PlayerUtilities();

  /** The hold-TAB weapon wheel and its drawing. */
  private readonly weaponWheel = new WeaponWheel(this.utilities);
  private readonly weaponWheelView: WeaponWheelView;
  /** The M-key paper plan: drawn only, the game keeps running under it. */
  private readonly tacticalMap: TacticalMap;
  /** The small corner plan, and the player's own health bar. */
  private readonly minimap: Minimap;
  private readonly healthBar: PlayerHealthBar;
  private readonly equippedHud: EquippedHud;
  /** What the mission asks of the player, and the HUD list that shows it. */
  private readonly objectives = new ObjectiveLog(OBJECTIVES);
  private readonly objectivesView: ObjectivesView;
  private readonly perfReadout: PerfReadout;
  /** The bottom-left cluster: the heart and the equipped item, on one centreline. */
  private readonly hudCluster = document.createElement("div");

  // ============================================================
  // THROWABLES (grenade, Molotov, smoke grenade: equip, aim with right
  // click, throw with left click)
  // ============================================================

  private readonly throwStance = new ThrowStance();
  /** The outer wall: not a solid of the collision field, so thrown things check it too. */
  private readonly throwBounds: ThrowBounds = {
    halfX: ARENA_HALF_X,
    maxX: ARENA_MAX_X,
    halfZ: ARENA_HALF_Z,
    height: PERIMETER_WALL_HEIGHT,
  };
  private readonly throwWorld: ThrowWorld = {
    clearFraction: (from, to) =>
      Math.min(
        this.collision.segmentClearFraction(
          from.x,
          from.y,
          from.z,
          to.x,
          to.y,
          to.z,
        ),
        perimeterClearFraction(from, to, this.throwBounds),
      ),
    // Fires and landed bottles come to rest on real surfaces, not in mid-air.
    surfaceY: (x, z, fromY) => this.collision.groundHeight(x, z, fromY),
    // The bare ground (lower over the sunk Ruins chamber).
    groundY: (x, z) => this.collision.groundBase(x, z),
  };
  private readonly projectiles: ProjectileSystem;
  private readonly fires: FireSystem;
  private readonly explosions: ExplosionSystem;
  private readonly smoke: SmokeSystem;
  private readonly fireView = new FireZoneView();
  /** The Generator Room's wooden slab: one state for the round (see CeilingSlab). */
  private readonly ceilingSlab = new CeilingSlabState();
  private readonly slabDebris = new SlabDebris();
  /** The mission's extraction marker (shown while the last objective is current). */
  private readonly extractionMarker = new THREE.Group();
  /** Whether each generator runs (and so each lighting circuit): see PowerCircuits. */
  private readonly power = new PowerState();
  /**
   * The Ruins' blocked exit: its barrels and what is drawn of it.
   */
  private readonly breach: BreachBarrels;
  private readonly ruinsExitView: RuinsExitView;
  /** Where the camera looks (see ruinsExitPrompt). */
  private readonly lookDirection = new THREE.Vector3();
  /** Set while a barrel's own blast is being resolved. */
  private barrelBlast = false;
  /** The camera's shake from a blast: how strong, and when it began (ms). */
  private shakeStrength = 0;
  private shakeStart = 0;
  private readonly generatorView = new GeneratorView();
  /**
   * The access paint on everything that can be used (containers, the cutoff
   * lever, the generators' panels, the stash's throwables): which one is in
   * focus, and which are spent. See AccessPaint.
   */
  private readonly accessMarks = new AccessMarks();
  private readonly generatorSmoke = new GeneratorSmoke(ARENA_LAYOUT.generators);
  /** Who this client plays (testing: either role may break the slab). */
  private readonly localRole: PlayerRole = "batman";
  private readonly fuelSpillView = new FuelSpillView(
    ARENA_LAYOUT.fuelSpills ?? [],
  );
  private fuelHazard!: FuelHazard;
  private readonly thrownView: ThrownItemView;
  private readonly explosionView = new ExplosionView();
  private readonly smokeView: SmokeCloudView;
  private readonly throwPreview = new ThrowAimPreview();
  /** The grey tint over the screen while the camera is inside smoke. */
  private smokeOverlay: HTMLElement | null = null;
  private crosshair: HTMLElement | null = null;
  /** The left click of this frame, if the throw stance did not use it. */
  private punchClick = false;

  /** The "E to climb" hint, made on first use. */
  private climbPrompt: HTMLElement | null = null;

  private climbKeyDown = false;

  /** The Armory's chain shutter and inside-lockable door (see ArmoryMechanisms). */
  private readonly armoryShutter = new ChainShutter();
  private readonly armoryDoor = new OneWayHatch();
  private readonly armoryView = new ArmoryMechanismView();
  /** The Armory's tubes (they glow, and the loose one dips with its lamp). */
  private readonly tubeGlow = createTubeGlow();
  private readonly chamberGlow = createChamberGlow();
  /** The Ruins' Venom vessels: the bubbling fluid, the vapour, their dim light. */
  private readonly venomVessels = new VenomVessels();
  /** The burst containment tube, its spill, the research corner's screens and paper. */
  private readonly venomBreach = new VenomBreach();
  /** The whole containment tube beside it, full of Venom. */
  private readonly venomTank = new VenomTank();
  /** The Ruins facility's printed signs and pulsing containment beacons. */
  private readonly facilityMarkings = new FacilityMarkings(
    FACILITY_SIGNS,
    FACILITY_BEACONS,
  );
  /** The Warehouse's hanging tubes. */
  private readonly hangingTubes = createHangingTubeGlow();
  private readonly junkBulbs = createJunkBulbGlow(UPPER_FLOOR_Y);
  /** Rain through the Armory vent's grille. */
  private readonly ventDrips = new VentDrips(
    ventDripPoints(),
    ARMORY.FLOOR + 6.44,
    ARMORY.FLOOR,
  );
  private tubeLamp: THREE.Light | null | undefined;
  private tubeBase = 0;
  private shutterCrush!: ShutterCrush;
  /** The live puddle at the Power Room's door, and its cutoff lever. */
  private electricHazard!: ElectricHazard;
  private electricView: ElectricPuddleView | null = null;
  private readonly shutterSolid: BoxSolid = {
    kind: "box",
    id: "armory-shutter",
    role: "wall",
    minX: ARMORY.SHUTTER_X - ARMORY.SHUTTER_THICKNESS / 2,
    maxX: ARMORY.SHUTTER_X + ARMORY.SHUTTER_THICKNESS / 2,
    minZ: ARMORY.SHUTTER_Z0,
    maxZ: ARMORY.SHUTTER_Z1,
    bottom: ARMORY.FLOOR,
    height: ARMORY.FLOOR + ARMORY.SHUTTER_HEIGHT,
  };
  private readonly doorSolid: BoxSolid = {
    kind: "box",
    id: "armory-hatch",
    role: "wall",
    minX: ARMORY.DOOR_OPENING_MIN_X,
    maxX: ARMORY.DOOR_OPENING_MAX_X,
    minZ: ARMORY.DOOR_Z - ARMORY.DOOR_THICKNESS / 2,
    maxZ: ARMORY.DOOR_Z + ARMORY.DOOR_THICKNESS / 2,
    bottom: ARMORY.FLOOR,
    height: ARMORY.FLOOR + ARMORY.DOOR_OPENING_HEIGHT,
  };
  /**
   * The leaf once it stands wide open against the Hall side of the west jamb
   * (a little past square, so its free end is clear of the way through).
   */
  private readonly openLeafSolid: BoxSolid = {
    kind: "box",
    id: "armory-hatch-open",
    role: "wall",
    minX: ARMORY.DOOR_HINGE_X - 0.22,
    maxX: ARMORY.DOOR_HINGE_X + 0.05,
    minZ: ARMORY.DOOR_Z + 0.15,
    maxZ: ARMORY.DOOR_Z + 0.15 + ARMORY.DOOR_WIDTH,
    bottom: ARMORY.FLOOR,
    height: ARMORY.FLOOR + ARMORY.DOOR_HEIGHT,
  };

  /** Whether the chain is being hauled this frame. */
  private chainHeld = false;
  /** Whether it was last frame, so a haul keeps its hold when you look away. */
  private chainHauling = false;
  /** A message about the door or the chain, and how long it stays up (s). */
  private armoryMessage = "";
  private armoryMessageTime = 0;

  /** Roof hatches that have been opened this round (they stay open). */
  private readonly openHatches = new Set<string>();

  /**
   * Grenades lying on the spawn-area workbenches: each one's drawn model and
   * when it is back (ms; 0 = there now).
   */
  private readonly pickupState = new Map<
    string,
    { mesh: THREE.Object3D; readyAt: number; marks?: THREE.Mesh }
  >();
  /** A short message after using a generator panel, and when it goes away (ms). */
  private fuelNotice = "";
  private fuelNoticeUntil = 0;

  // ---- The Venom mission's containers (see MatchContainers).
  /** This match's containers and what has been opened and taken (the authority). */
  private containerState = new ContainerState(planMatch(0));
  private stopContainerSync: () => void = () => undefined;
  private readonly containerView = new MissionContainersView(this.accessMarks);
  /** A collision box for every place a solid container stands (off while unused). */
  private readonly containerSolids = new Map<string, BoxSolid>();
  /** The search under way: the container, its time, where it began, the health then. */
  private search: {
    id: string;
    time: number;
    x: number;
    z: number;
    health: number;
  } | null = null;
  /** A short message after a search (empty, found, broken off), and when it goes (ms). */
  private missionNotice = "";
  private missionNoticeUntil = 0;
  /** The bar under the prompt that fills while a container is searched. */
  private searchBar: HTMLDivElement | null = null;
  /** The container round each component lying in the open (by pickup id): its reach is from the container's side. */
  private readonly missionReach = new Map<string, ReturnType<typeof slotBox>>();
  private readonly throwOrigin = new THREE.Vector3();
  private readonly aimedHand = new AimedHand();
  /**
   * The glow of a lit Molotov in hand: one warm light that follows the flame.
   * It is always in the scene (at no strength when nothing burns), so lighting
   * it never changes the number of lights and never stalls a frame.
   */
  private readonly flameLight = new THREE.PointLight(
    0xff9a3c,
    0,
    8,
    DYNAMIC_DECAY,
  );
  private readonly flamePosition = new THREE.Vector3();
  /**
   * The flash of a grenade going off: one warm light kept in the scene at no
   * strength, moved to each blast and let die away in under a second (so a
   * blast never adds a light or stalls a frame).
   */
  private readonly blastLight = new THREE.PointLight(
    0xffb066,
    0,
    18,
    DYNAMIC_DECAY,
  );
  private blastAge = Number.POSITIVE_INFINITY;
  /**
   * The glow of fires burning after a Molotov is thrown: a few warm lights kept
   * in the scene at no strength, given to the nearest fires (so the number of
   * lights never changes, and lighting a fire never stalls a frame).
   */
  private readonly fireLights = Array.from(
    { length: 4 },
    () => new THREE.PointLight(0xff8a30, 0, 10, DYNAMIC_DECAY),
  );
  private readonly fireGlow: Array<{
    position: THREE.Vector3;
    strength: number;
  }> = [];
  private readonly throwDirection = new THREE.Vector3();
  private readonly throwCameraDirection = new THREE.Vector3();
  private readonly throwTarget = new THREE.Vector3();
  private readonly explosionPoint = new THREE.Vector3();

  private previousF6 = false;
  private previousF7 = false;
  private previousF8 = false;
  private previousF9 = false;
  /** Body turn (radians, + = left) toward the direction of travel while moving diagonally. */
  private bodyYawOffset = 0;

  private lastFrameTime: number;

  // ============================================================
  // CAMERA MODE
  // ============================================================

  /**
   * false = first person
   * true  = third person
   */
  private isThirdPerson = false;

  /**
   * Used so F3 toggles only once per key press.
   */
  private previousF3 = false;

  // ============================================================
  // FIRST PERSON CAMERA
  // ============================================================

  /**
   * Move camera slightly down from the center of the Polyfork Head bone. A small
   * value keeps the eye high, so the fists sit lower in the view.
   */
  private readonly firstPersonHeadDownOffset = 0.04;

  /**
   * Move camera slightly forward from the head.
   *
   * This prevents the camera from being inside the character's head. Pulled
   * back a little (0.18 to 0.10) so the fists and forearms sit farther away and
   * look smaller; closer than about 0.05 the hair shows at the top of the view.
   */
  private readonly firstPersonForwardOffset = 0.1;

  /** Extra eye distance (m) eased in during a running or airborne punch. */
  private readonly leaningPunchMargin = 0.12;
  private punchCameraMargin = 0;

  // ============================================================
  // THIRD PERSON CAMERA
  // ============================================================

  private readonly thirdPersonDistance = 3.2;

  private readonly thirdPersonHeight = 1.25;

  private readonly thirdPersonLookHeight = 1.0;

  // ============================================================
  // REUSABLE VECTORS
  // ============================================================

  private readonly headWorldPosition = new THREE.Vector3();

  private readonly playerForward = new THREE.Vector3();

  private readonly firstPersonCameraPosition = new THREE.Vector3();
  private readonly cameraOffsetDirection = new THREE.Vector3();
  private readonly cameraUp = new THREE.Vector3(0, 1, 0);
  private readonly cameraHeadQuat = new THREE.Quaternion();
  private readonly cameraHipsQuat = new THREE.Quaternion();
  private headLocalEye: THREE.Vector3 | null = null;

  private readonly characterFeet = new THREE.Vector3();

  private readonly thirdPersonCameraPosition = new THREE.Vector3();

  private readonly thirdPersonLookTarget = new THREE.Vector3();

  private headBone: THREE.Bone | null = null;

  private headBoneSearched = false;

  // ============================================================
  // CONSTRUCTOR
  // ============================================================

  /**
   * Settles once the game can be played: the characters are in and every
   * shader is built, so the first frame shown does not stall. The loop only
   * starts then.
   */
  public readonly ready: Promise<void>;

  /**
   * `onStage` is told when each start-up stage begins (its label and how many
   * stages are already done), so a loading screen can show real progress.
   */
  constructor(container: HTMLElement, onStage?: StageReporter) {
    performance.mark("rr:game-start");

    // The character model (the one big download) travels while the world is
    // built below. Three's file cache holds it for the loaders that ask for it
    // later (a request already on its way is joined, not repeated).
    THREE.Cache.enabled = true;
    void new THREE.FileLoader()
      .setResponseType("arraybuffer")
      .loadAsync(CHARACTER_ASSET_PATH)
      .catch(() => undefined);

    // ----------------------------------------------------------
    // Renderer
    // ----------------------------------------------------------

    this.renderer = new Renderer(container);

    // ----------------------------------------------------------
    // Arena
    // ----------------------------------------------------------

    this.arena = new Arena();

    // ----------------------------------------------------------
    // Input
    // ----------------------------------------------------------

    this.input = new InputManager(this.renderer.renderer.domElement);

    // ----------------------------------------------------------
    // Player controller
    // ----------------------------------------------------------

    this.player = new Player();
    this.player.setWorld(this.collision);
    this.player.setLadders(ARENA_LAYOUT.ladders);
    this.player.setVents([ARENA_LAYOUT.vents, ARENA_LAYOUT.upperVents]);
    this.player.isHatchShut = (id) => !this.openHatches.has(id);

    // ----------------------------------------------------------
    // Complete Polyfork character
    // ----------------------------------------------------------

    this.character = new Character();

    // ----------------------------------------------------------
    // Combat: player combatant, training dummy, debug overlay
    // ----------------------------------------------------------

    this.playerRig = new CharacterRig(this.character.group);

    this.playerCombatant = new PlayerCombatant(
      this.playerRig,
      () => this.player.yaw,
      () => this.player.isBlocking,
      () => this.getAimDirection(),
      () => this.getPlayerFeet(),
      () => this.player.isCrouching,
      () => this.player.pitch,
    );

    this.combat.register(this.playerCombatant);

    // (Every thug starts with one grenade, one smoke grenade and one Molotov:
    // the utilities' starting quantities. Nothing else is added here.)
    this.createPickups();

    this.projectiles = new ProjectileSystem(this.combat, this.throwWorld);
    this.thrownView = new ThrownItemView(this.projectiles);
    this.fires = new FireSystem(this.combat, this.throwWorld);
    this.explosions = new ExplosionSystem(this.combat, this.throwWorld);
    // The fuel pools: a Molotov or a close blast sets them alight (once a round).
    this.fuelHazard = new FuelHazard(
      ARENA_LAYOUT.fuelSpills ?? [],
      this.combat,
      this.fires,
    );
    this.ruinsExitView = new RuinsExitView(this.accessMarks);
    this.breach = new BreachBarrels(
      EXIT_BARRELS,
      this.combat,
      this.fires,
      this.throwWorld,
      {
        ignited: () => this.showNotice("BARREL ALIGHT  ·  get clear"),
        detonate: (ownerId, at, index) =>
          this.detonateBarrel(ownerId, at, index),
        cleared: () => this.setExitOpen(true),
      },
    );
    this.smoke = new SmokeSystem(this.combat, this.throwWorld);
    this.smokeView = new SmokeCloudView(this.smoke);
    // Smoke is stopped by walls, props and the ceiling: nothing of it is drawn
    // past one.
    this.smokeView.reach = (x0, y0, z0, x1, y1, z1) =>
      this.collision.segmentClearFraction(x0, y0, z0, x1, y1, z1);
    // A Molotov that breaks starts a fire where it landed.
    this.projectiles.onBurst = (item, point) => {
      this.burstFire(item.ownerId, point, item.velocity);
    };
    // A grenade whose fuse ran out explodes; a smoke grenade starts to emit.
    // Each item is gone before this is called, so it goes off exactly once.
    this.projectiles.onDetonate = (item, point) => {
      if (item.kind === "grenade") {
        this.explosions.detonate(item.ownerId, point);
      } else if (item.kind === "smoke") {
        this.smoke.emit(item.ownerId, point);
      }
    };
    // The picture of an explosion follows the combat event, never the throw.
    this.combat.events.subscribe((event) => {
      if (event.type === "explosion") {
        this.explosionView.spawn(
          this.explosionPoint.set(event.x, event.y, event.z),
          // (A barrel's has fewer puffs: four go off close together.)
          this.barrelBlast ? 1.05 : 1,
          this.barrelBlast ? 0.55 : 1,
          this.barrelBlast ? 0.7 : 1,
        );
        this.blastLight.position.set(event.x, event.y + 0.8, event.z);
        this.blastLight.decay = dynamicDecayAt(event.x, event.y + 0.8, event.z);
        this.blastAge = 0;
      }
    });

    this.dummy = new TrainingDummy(
      this.combat.events,
      new THREE.Vector3(0, 0, 4),
      ARENA_HALF_X - 0.6,
    );

    // Knockback can't push the dummy through cover, platforms or walls.
    this.dummy.constrain = (fromX, fromZ, toX, toZ) =>
      this.collision.moveHorizontal(
        fromX,
        fromZ,
        toX - fromX,
        toZ - fromZ,
        0,
        0.4,
      );

    this.combat.register(this.dummy);

    // The Armory's movable solids join the collision (they are not in the
    // layout: the map has the doorways open), and its crush hazard watches
    // everyone's position.
    this.collision.addMovable(this.shutterSolid);
    this.collision.addMovable(this.doorSolid);
    this.collision.addMovable(this.openLeafSolid);
    this.syncArmory();
    this.shutterCrush = new ShutterCrush(
      this.combat,
      this.armoryShutter,
      () => this.playerCombatant.id,
    );

    this.electricHazard = new ElectricHazard(
      this.combat,
      ARENA_LAYOUT.electricPuddles ?? [],
    );

    const puddles = ARENA_LAYOUT.electricPuddles ?? [];

    if (puddles.length > 0) {
      this.electricView = new ElectricPuddleView(
        puddles,
        ARENA_LAYOUT.powerCutoff,
        this.accessMarks,
      );
      this.arena.group.add(this.electricView.group);
    }

    this.hitFeedback = new HitFeedback(
      document.body,
      this.combat.events,
      () => this.combat.getCombatants(),
      this.playerCombatant.id,
    );

    // The old floating dev label is only for debugging now (F4).
    this.dummy.setLabelVisible(false);

    // Cover, pillars and platforms stop punches.
    this.combat.lineOfSight = (from, to) =>
      !this.collision.segmentBlocked(from.x, from.y, from.z, to.x, to.y, to.z);

    // The tag hides behind cover like anything else, and in thick smoke: what
    // can't be seen through smoke can't be seen at all.
    this.hitFeedback.lineOfSight = (from, to) =>
      canPerceive(from, to, this.combat.lineOfSight, this.smoke);

    this.weaponWheelView = new WeaponWheelView(
      document.body,
      this.utilities,
      this.weaponWheel,
    );

    this.tacticalMap = new TacticalMap(
      document.body,
      ARENA_LAYOUT,
      (room, door) => doorPassage(this.collision, room, door),
    );

    // Friendly players on the plan. There are no remote players in the game
    // yet (the training dummy is a target, never a teammate, and no enemy is
    // ever reported here): the networking that brings teammates in supplies
    // their id, position, facing and whether they are up, through this feed.
    this.tacticalMap.setTeammateSource(() => this.teammateMarkers());

    // The corner minimap is the same plan and the same feed, small.
    this.minimap = new Minimap(document.body, ARENA_LAYOUT, (room, door) =>
      doorPassage(this.collision, room, door),
    );
    this.minimap.setTeammateSource(() => this.teammateMarkers());
    this.hudCluster.className = "hud-cluster";
    document.body.append(this.hudCluster);
    this.healthBar = new PlayerHealthBar(this.hudCluster);
    this.equippedHud = new EquippedHud(
      this.hudCluster,
      this.utilities,
      (type) => Game.carryMax(type),
    );
    // (Before the objectives in the page, so they make room for it.)
    this.perfReadout = new PerfReadout(document.body);
    this.objectivesView = new ObjectivesView(document.body, this.objectives);

    // Arms and fists stop at cover and walls instead of sinking into them.
    this.character.armProbe = (from, to) => this.armClearFraction(from, to);

    // Every place a solid container can stand gets its collision box now,
    // switched off; each match switches on the ones it uses.
    for (const slot of ALL_CONTAINER_SLOTS) {
      if (!slot.solid) continue;

      const b = slotBox(slot);
      const solid: BoxSolid = {
        kind: "box",
        id: `container-${slot.id}`,
        role: "prop",
        minX: b.minX,
        maxX: b.maxX,
        minZ: b.minZ,
        maxZ: b.maxZ,
        bottom: b.bottom,
        height: b.top,
      };

      this.collision.addMovable(solid);
      this.collision.setSolidActive(solid, false);
      this.containerSolids.set(slot.id, solid);
    }

    this.startRound();
    this.combat.events.subscribe(logCombatEvent);

    // ----------------------------------------------------------
    // Frame timing
    // ----------------------------------------------------------

    this.lastFrameTime = performance.now();

    // ----------------------------------------------------------
    // Add arena to scene
    // ----------------------------------------------------------

    this.renderer.scene.add(this.arena.group);
    this.arena.group.add(this.armoryView.group);
    this.arena.group.add(this.tubeGlow.group);
    this.arena.group.add(this.chamberGlow.group);
    this.arena.group.add(this.containerView.group);
    this.arena.group.add(this.venomVessels.group);
    this.arena.group.add(this.venomBreach.group);
    this.arena.group.add(this.venomTank.group);
    // (The facility's signs are set out on the chamber's own floor, sunk in
    // the world.)
    this.facilityMarkings.group.position.y = CHAMBER_FLOOR;
    this.arena.group.add(this.facilityMarkings.group);
    this.arena.group.add(this.hangingTubes.group);
    // (The bulbs' glass goes out with its lamp: never hidden by room culling.)
    this.junkBulbs.group.userData[NO_ROOM_CULLING] = true;
    this.arena.group.add(this.junkBulbs.group);
    this.arena.group.add(this.ventDrips.group);
    this.arena.group.add(this.slabDebris.group);
    this.arena.group.add(this.ruinsExitView.group);
    // The vault entrance is collapsed from the start: its tape is torn and its
    // floodlight smashed and dark.
    this.arena.setBreached(true);
    this.buildExtractionMarker();
    this.generatorView.attach(
      this.arena.group,
      ARENA_LAYOUT.generators,
      this.accessMarks,
    );
    this.arena.group.add(this.generatorSmoke.group);

    // The lights that go wherever a flame or a blast is: the lamp lists ask
    // them at every pixel (see syncLightLists).
    for (const light of [this.flameLight, this.blastLight, ...this.fireLights]) {
      light.userData.roaming = true;
    }

    this.renderer.scene.add(
      this.flameLight,
      this.blastLight,
      ...this.fireLights,
      // (Added with the rest at start, so the count of lights never changes.)
      this.venomVessels.light,
      this.venomVessels.rackLight,
      this.venomVessels.workLight,
      this.venomBreach.spillLight,
      this.venomBreach.deskLight,
      this.venomTank.light,
    );

    // ----------------------------------------------------------
    // Add complete character
    // ----------------------------------------------------------
    //
    // IMPORTANT:
    //
    // We are NOT using:
    //
    // FirstPersonArms
    // ViewModel
    // Separate fists
    // Hidden character body
    //
    // The complete Polyfork character stays active.
    //

    this.renderer.scene.add(this.character.group);
    this.renderer.scene.add(this.dummy.root);
    this.renderer.scene.add(this.combatDebug.group);
    this.renderer.scene.add(this.thrownView.group);
    this.fireView.surfaceY = (x, z, fromY) =>
      this.collision.groundHeight(x, z, fromY);
    this.fireView.lineClear = (x0, y, z0, x1, z1) =>
      this.collision.segmentClearFraction(x0, y, z0, x1, y, z1) >= 0.999;
    this.fireView.worldChanges = () => this.collision.changes;
    this.renderer.scene.add(this.fireView.group);
    this.renderer.scene.add(this.fuelSpillView.group);
    this.renderer.scene.add(this.explosionView.group);
    this.renderer.scene.add(this.smokeView.group);
    this.renderer.scene.add(this.throwPreview.group);
    this.renderer.scene.add(this.arenaDebug.group);

    // ----------------------------------------------------------
    // Load characters, build the shaders, then start the game loop
    // ----------------------------------------------------------

    this.animate = this.animate.bind(this);
    this.ready = this.startUp(
      onStage ?? (() => undefined),
      Promise.all([this.dummy.load(), this.loadCharacter()]),
    );
  }

  /**
   * The start-up after the world is built. The characters download while the
   * shaders compile would otherwise wait, so both are started at once. The
   * shaders are compiled in parallel by the graphics driver without holding
   * up the page (a first draw compiles them one after another and freezes the
   * page for tens of seconds).
   */
  private async startUp(
    report: StageReporter,
    loading: Promise<unknown>,
  ): Promise<void> {
    // (User Timing marks: `performance.getEntriesByType("mark")` shows where
    // the start-up time goes.)
    performance.mark("rr:world-built");
    report("Loading characters", 1);
    await loading;
    performance.mark("rr:characters-loaded");
    // Done with the prefetch cache (each file is now in the loaded scene).
    THREE.Cache.clear();
    THREE.Cache.enabled = false;

    // (Before the warm-up, so the copies' shaders are built there too.)
    if (depthFirstWanted()) {
      addDepthFirst(this.arena.group);
    }

    // (Heaps far from the eye are drawn from a coarser cut: see PileDetail.ts.)
    if (pileDetailWanted()) {
      this.pileDetail = new PileDetail(this.arena.group);
    }

    report("Compiling shaders", 2);
    await this.warmUpPrompt();
    await this.warmUp();
    // (After the warm-up: it shows everything and culls nothing while it runs.)
    await this.startRoomVisibility();

    // (After the culling, so it sees the camera as the culling sets it up.)
    if (shadowCacheWanted() && !this.disposed) {
      this.shadowCache = new ShadowCache(
        this.renderer.renderer,
        this.renderer.scene,
      );
      this.shadowCache.install();
    }

    performance.mark("rr:ready");

    this.lastFrameTime = performance.now();
    requestAnimationFrame(this.animate);
    requestAnimationFrame(() => performance.mark("rr:first-frame"));
  }

  // ============================================================
  // LOAD CHARACTER
  // ============================================================

  private async loadCharacter(): Promise<void> {
    const loaded = await this.character.load(CHARACTER_ASSET_PATH);

    if (!loaded) {
      console.error("Game: failed to load player character.");

      return;
    }

    this.findHeadBone();

    // ----------------------------------------------------------
    // Character visibility
    // ----------------------------------------------------------

    this.character.group.visible = true;

    // ----------------------------------------------------------
    // Initial character position
    // ----------------------------------------------------------

    this.updateCharacterTransform();

    // ----------------------------------------------------------
    // Initial camera position
    // ----------------------------------------------------------

    this.updateCamera();
  }

  // ============================================================
  // MAIN GAME LOOP
  // ============================================================

  private animate(): void {
    const currentTime = performance.now();

    const elapsedSeconds = (currentTime - this.lastFrameTime) / 1000;

    this.lastFrameTime = currentTime;
    this.perfReadout.frame(currentTime);

    /**
     * Prevent a huge physics step if
     * the browser tab was inactive.
     */
    const dt = Math.min(elapsedSeconds, 0.05);

    // ----------------------------------------------------------
    // Camera toggle
    // ----------------------------------------------------------

    this.updateCameraToggle();

    // ----------------------------------------------------------
    // PLAYER PHYSICS
    // ----------------------------------------------------------
    //
    // Player handles:
    //
    // W/A/S/D
    // Sprint
    // Jump
    // Gravity
    // Ground collision
    // Arena bounds
    //

    this.updateCrouchState();
    this.duckThroughVent();

    // The weapon wheel and the throw stance come first: whether the player is
    // aiming a throwable decides if they can guard or punch this frame.
    this.updateWeaponWheel(dt);
    this.updateTacticalMap(dt);
    this.updateClimb();
    this.updateArmory(dt);
    this.updateHatches(dt);
    this.updateGrates(dt);
    this.updateThrowStance(dt);
    this.updateMission(dt);
    this.venomVessels.update(dt);
    this.venomBreach.update(dt);
    this.venomTank.update(dt);
    this.facilityMarkings.update(performance.now() / 1000);

    // Holding F guards. Sprinting wins only when it changes the
    // animation to a run: Shift + W / S while standing. Fast strafing keeps the
    // guard, and Shift does nothing special while crouched.
    const sprintRequested =
      (this.input.isPressed("ShiftLeft") ||
        this.input.isPressed("ShiftRight")) &&
      (this.input.isPressed("KeyW") || this.input.isPressed("KeyS")) &&
      !this.player.isCrouching;

    this.player.isBlocking =
      this.isBlockHeld() && this.player.isGrounded && !sprintRequested;

    this.updatePunchState(dt);

    // Hauling the chain: no walking about, only looking round.
    this.player.movementLocked = this.chainHeld;
    this.player.update(dt, this.input);

    this.resolveDummyCollision();

    // ----------------------------------------------------------
    // CHARACTER ANIMATION
    // ----------------------------------------------------------
    //
    // IMPORTANT:
    //
    // We DO NOT calculate airborne state from
    // player.position.y.
    //
    // Player already knows whether it is grounded.
    //

    const movementState = this.getCharacterMovementState();

    // Turn the body toward the direction of travel on forward diagonals; the
    // head keeps pointing at the crosshair.
    const sideInput =
      (this.input.isPressed("KeyA") ? 1 : 0) -
      (this.input.isPressed("KeyD") ? 1 : 0);
    const diagonalForward =
      sideInput !== 0 &&
      this.input.isPressed("KeyW") &&
      !this.input.isPressed("KeyS") &&
      (movementState === "walk" ||
        movementState === "run" ||
        movementState === "runPunch");

    const ladder = this.player.climbLadder;

    if (ladder) {
      // On a ladder the body stays facing it; only the head turns.
      this.bodyYawOffset = angleBetween(ladderYaw(ladder), this.player.yaw);
    } else if (this.chainHeld) {
      // Hauling the chain: the body faces it (easing round to it), the head
      // turns where the player looks.
      this.bodyYawOffset +=
        (angleBetween(ARMORY.CHAIN_YAW, this.player.yaw) - this.bodyYawOffset) *
        (1 - Math.exp(-10 * dt));
    } else {
      this.bodyYawOffset +=
        ((diagonalForward ? sideInput * (Math.PI / 4) : 0) -
          this.bodyYawOffset) *
        (1 - Math.exp(-10 * dt));
    }

    this.character.setBodyYawOffset(this.bodyYawOffset, !this.isThirdPerson);

    this.character.setAim(
      this.player.pitch,
      this.punchTimeLeft > 0 ||
        this.runPunchTimeLeft > 0 ||
        this.flyPunchActive ||
        this.player.isBlocking ||
        this.throwStance.pointsAtCrosshair ||
        // In first person the upper body always follows the pitch, so the
        // camera does not swing over the fists when looking down at a table.
        !this.isThirdPerson,
      !this.player.isGrounded && !this.player.isClimbing,
      (this.punchTimeLeft > 0 || this.runPunchTimeLeft > 0) &&
        this.player.isGrounded,
    );

    // The hands stay on the rails (which end a metre above the top) and the
    // feet on the rungs (never below the foot of the ladder).
    const climbing = this.player.climbLadder;

    this.character.setClimb(
      this.player.isClimbing,
      this.player.position.y - this.player.eyeHeight,
      climbing
        ? { topHand: climbing.topY + 0.85, bottomFoot: climbing.bottomY + 0.1 }
        : undefined,
    );

    this.character.setChainPull(
      this.chainHeld ? { travel: this.armoryShutter.chainTravel } : null,
    );
    this.character.setVault(this.player.vaultPose);
    this.character.setVentMove(this.player.ventPose);
    this.character.setLegsHidden(this.player.isInVent && !this.isThirdPerson);
    this.character.setCastsShadow(
      !(this.player.isInVent && !this.isThirdPerson),
    );
    this.updateVentArms();

    this.character.setThrowable(
      this.throwStance.pose,
      this.throwStance.itemVisible ? this.throwStance.heldKind : null,
      this.throwStance.lit,
      this.throwStance.lighting,
      this.throwStance.pinPull,
    );

    this.character.update(
      dt,
      movementState,
      this.punchTimeLeft > 0 &&
        movementState !== "punch" &&
        movementState !== "runPunch",
      this.flyPunchActive,
      this.player.isBlocking &&
        this.flyLandTimeLeft <= 0 &&
        this.punchTimeLeft <= 0 &&
        this.runPunchTimeLeft <= 0 &&
        (movementState === "block" ||
          movementState === "crouch" ||
          movementState === "crouchWalk" ||
          movementState === "crouchWalkBackwards" ||
          movementState === "crouchStrafeLeft" ||
          movementState === "crouchStrafeRight" ||
          movementState === "walk" ||
          movementState === "walkBackwards" ||
          movementState === "strafeLeft" ||
          movementState === "strafeRight"),
    );

    // ----------------------------------------------------------
    // Character world transform
    // ----------------------------------------------------------

    this.updateCharacterTransform();

    // ----------------------------------------------------------
    // Combat (after animation, so hitboxes follow the posed skeleton)
    // ----------------------------------------------------------

    this.updateCombat(dt);

    // ----------------------------------------------------------
    // Camera
    // ----------------------------------------------------------

    this.updateCamera();

    // Throwables: the throw (from the posed hand), the aim line, the items in
    // flight, the explosions and the smoke.
    this.updateThrowables(dt);

    // Damage numbers follow the heads, from the final camera.
    this.hitFeedback.update(dt, this.renderer.camera);

    // ----------------------------------------------------------
    // Render
    // ----------------------------------------------------------

    this.arena.update(dt);
    this.ruinsExitView.update(dt, this.breach, this.arena.lightningLevel);
    this.updateFlameLight();
    this.updateFireLights();
    this.updateBlastLight(dt);
    this.updateShadowBudget();
    // (Each room's lamp lists, as three will draw the lights: nothing to do
    // unless a light was shown, hidden or added.)
    syncLightLists(this.renderer.scene);
    this.pileDetail?.update(this.renderer.camera.position);
    this.renderer.render();

    // ----------------------------------------------------------
    // Next frame
    // ----------------------------------------------------------

    requestAnimationFrame(this.animate);
  }

  // ============================================================
  // CROUCH
  // ============================================================
  //
  // Holding C crouches. Pressing Space while crouched stands the
  // player up instead of jumping, and stays standing until C is
  // released.
  //
  // ============================================================

  private isCrouching(): boolean {
    // In the vents (and climbing in or out) the vigilante is always crouched.
    if (this.player.isInVent) {
      return true;
    }

    // Under something too low to stand beneath, they stay down even when C is
    // let go, until they are clear.
    if (this.player.isCrouching && this.player.mustStayLow) {
      return true;
    }

    return (
      this.player.isGrounded &&
      !this.crouchCancelled &&
      this.input.isPressed("KeyC")
    );
  }

  private updateCrouchState(): void {
    if (!this.input.isPressed("KeyC")) {
      this.crouchCancelled = false;
      this.player.isCrouching = this.isCrouching();
      return;
    }

    // Consuming the jump here keeps Player from jumping on the same press.
    if (this.isCrouching() && this.input.consumeJump()) {
      this.crouchCancelled = true;
    }

    this.player.isCrouching = this.isCrouching();
  }

  /** In the vents (and on the way in or out) the vigilante is always crouched. */
  private duckThroughVent(): void {
    if (this.player.isInVent) {
      this.player.isCrouching = true;
    }
  }

  // ============================================================
  // PUNCH
  // ============================================================
  //
  // Left click throws a punch while standing on the ground. Clicking again
  // near the end of a punch chains the next one. Movement is slowed while
  // the punch plays; jumping or crouching cancels it.
  //
  // ============================================================

  // ============================================================
  // WEAPON WHEEL
  // ============================================================
  //
  // Scrolling the mouse wheel at any time brings it up and equips the next
  // (or previous) slot at once; it fades out by itself a moment after the last
  // scroll. It never blocks anything: punching, blocking and moving carry on.
  //
  // ============================================================

  /**
   * M unrolls the paper plan and M rolls it up again. A held key is one press
   * (the toggle works on the key going down, not on its repeats), and the plan
   * is only drawn: movement, the camera and every other control carry on. The
   * marker follows the local player and the camera's horizontal heading.
   */
  /**
   * The friendly players, as the map should show them: this client's side only
   * (a thug sees thugs; Batman has no side to share). Empty until the game has
   * synchronised players; each entry is one connected player on the local
   * player's team, and a player who leaves or is down is simply left out.
   */
  private teammateMarkers(): readonly TeamMarker[] {
    return [];
  }

  private updateTacticalMap(dt: number): void {
    if (this.input.consumeMapToggle()) {
      this.tacticalMap.toggle();
    }

    this.minimap.setVisible(!this.tacticalMap.isOpen);
    this.minimap.update(
      this.player.position.x,
      this.player.position.y,
      this.player.position.z,
      this.input.yaw,
      dt,
    );
    this.healthBar.update(this.playerCombatant.health);
    this.equippedHud.update();
    this.tacticalMap.update(
      this.player.position.x,
      this.player.position.z,
      this.input.yaw,
      performance.now() / 1000,
    );
  }

  private updateWeaponWheel(dt: number): void {
    const steps = this.input.consumeWheelSteps();

    this.weaponWheel.scroll(steps);

    this.weaponWheel.update(dt);
    this.weaponWheelView.render();
  }

  /** The selected slot as something in the hand, or null (fists). The dynamite is carried, never thrown. */
  private selectedThrowable(): HeldKind | null {
    const selected = this.utilities.selected;

    return selected === "GRENADE"
      ? "grenade"
      : selected === "MOLOTOV"
        ? "molotov"
        : selected === "SMOKE"
          ? "smoke"
          : selected === "DYNAMITE"
            ? "dynamite"
            : null;
  }

  /** Guard is the F key, and is off while a throwable is being aimed or thrown. */
  private isBlockHeld(): boolean {
    return this.input.isPressed("KeyF") && this.throwStance.canBlock;
  }

  /**
   * Throw states. Right click aims, left click while aiming throws (and is never
   * also a punch), and switching to another slot puts the item back.
   */
  /**
   * E grabs the ladder you are looking at (close, from its foot or from the top
   * edge) and lets go again. While on a ladder the player cannot punch, guard
   * or throw: the clicks are thrown away and the held item is put away.
   */
  private updateClimb(): void {
    const key = this.input.isPressed("KeyE");
    let pressed = key && !this.climbKeyDown;

    this.climbKeyDown = key;

    // The Armory's chain and door take E first when you are at them.
    const armoryText = this.updateArmoryControls(key, pressed);

    if (armoryText !== null) {
      pressed = false;
    }

    if (pressed && this.player.isInVent) {
      // Underground: E climbs out through the grate overhead (any grate).
      this.player.leaveVent();
    } else if (pressed && !this.player.isClimbing && this.player.enterVent()) {
      // Standing on the grating wins over a ladder that happens to be in view.
      // E on a grate: the vigilante climbs down into the vents.
      this.throwStance.reset();
    } else if (pressed) {
      if (this.player.isClimbing) {
        const hatch = this.player.climbLadder?.hatch;

        // With a hatch still shut above, E opens it (from anywhere on the
        // ladder, so it never lets go by mistake); Space jumps off instead.
        if (hatch && this.player.hasShutHatch) {
          this.setHatchOpen(hatch.id, true);
        } else {
          this.player.releaseLadder();
        }
      } else if (this.breakCeilingSlabIfOn()) {
        // Broke through the Generator Room's wooden slab from the roof.
      } else if (this.slideCoverIfNear()) {
        // Slid an Armory roof vent's cover open or shut.
      } else if (this.liftVentGrilleIfNear()) {
        // Lifted the Armory vent's grille from the roof.
      } else if (this.takePickupIfNear()) {
        // Took a grenade off a workbench (or a component from its container).
      } else if (this.startSearchIfNear()) {
        // Began searching a mission container.
      } else if (this.useCutoffIfNear()) {
        // Threw the Power Room's cutoff lever.
      } else if (this.usePanelIfNear()) {
        // Used a generator's control panel.
      } else {
        const ladder = this.player.ladderInReach();

        if (
          ladder &&
          this.player.grabLadder({
            up: this.input.isPressed("KeyW"),
            down: this.input.isPressed("KeyS"),
          })
        ) {
          this.throwStance.reset();
          this.input.yaw = ladderYaw(ladder);
        }
      }
    }

    // Looking round is limited: the head turns, the body does not.
    const onLadder = this.player.climbLadder;

    if (onLadder) {
      const turn = angleBetween(this.input.yaw, ladderYaw(onLadder));

      if (Math.abs(turn) > CLIMB.LOOK_RANGE) {
        this.input.yaw =
          ladderYaw(onLadder) + Math.sign(turn) * CLIMB.LOOK_RANGE;
      }
    }

    const prompt = this.promptElement();
    const text = this.player.isClimbing
      ? this.player.hasShutHatch
        ? "PRESS {E} TO OPEN HATCH"
        : ""
      : this.player.isInVent
        ? this.player.ventExitInReach()
          ? "PRESS {E} TO CLIMB OUT"
          : ""
        : armoryText
          ? armoryText
          : this.player.ventEntryInReach()
            ? "PRESS {E} TO ENTER VENT"
            : this.ceilingSlabInReach()
              ? "PRESS {E} TO BREAK THROUGH"
              : this.slideCoverPrompt()
                ? this.slideCoverPrompt()
                : this.ventGrilleInReach()
                  ? "PRESS {E} TO LIFT GRILLE"
                  : this.pickupPrompt()
                    ? this.pickupPrompt()
                    : this.searchPrompt()
                      ? this.searchPrompt()
                      : this.cutoffPrompt()
                        ? this.cutoffPrompt()
                        : this.powerPrompt()
                          ? this.powerPrompt()
                          : this.noticePrompt()
                            ? this.noticePrompt()
                            : this.ruinsExitPrompt()
                              ? this.ruinsExitPrompt()
                              : this.player.ladderInReach()
                              ? "PRESS {E} TO CLIMB"
                              : "";

    if (prompt.dataset.text !== text) {
      this.writePrompt(text);
    }

    prompt.style.visibility = text ? "visible" : "hidden";
    this.updateAccessMarks(armoryText !== null);
  }

  /** The one box the game's hints and messages are written in. */
  private promptElement(): HTMLElement {
    if (!this.climbPrompt) {
      this.climbPrompt = document.createElement("div");
      this.climbPrompt.className = "climb-prompt";
      document.body.appendChild(this.climbPrompt);
    }

    return this.climbPrompt;
  }

  /** Writes the box: a key in braces, {E}, is drawn in the key colour. */
  private writePrompt(text: string): void {
    const prompt = this.promptElement();

    prompt.dataset.text = text;
    prompt.replaceChildren(
      ...text.split(/(\{[^}]+\})/).map((part) => {
        if (!/^\{[^}]+\}$/.test(part)) {
          return document.createTextNode(part);
        }

        const key = document.createElement("b");

        key.textContent = part.slice(1, -1);

        return key;
      }),
    );
  }

  /**
   * Draws that box once, all but invisible, while loading. The first one a
   * browser draws makes it build GPU programs for the soft shadow and round
   * corners, which froze play for up to a second (as the first drum at the
   * Ruins' exit caught).
   */
  private async warmUpPrompt(): Promise<void> {
    const prompt = this.promptElement();

    this.writePrompt("PRESS {E}  ·  loading");
    // (Over the loading screen, so that it is really drawn.)
    prompt.style.zIndex = "10000";
    prompt.style.opacity = "0.01";
    prompt.style.visibility = "visible";

    for (let frame = 0; frame < 3; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }

    prompt.style.cssText = "";
    this.writePrompt("");
  }

  /**
   * The access paint follows what can be done: the marked thing E would act
   * on now is in focus (a little brighter); the cutoff lever once thrown, and
   * a generator cooling down, are spent (dimmed); a stash item's marks go
   * with it. Drawn only: nothing here changes what E does.
   */
  private updateAccessMarks(atArmory: boolean): void {
    for (const state of this.pickupState.values()) {
      if (state.marks) state.marks.visible = state.mesh.visible;
    }

    this.accessMarks.setSpent(CUTOFF_MARK_ID, !this.electricHazard.live);

    const now = performance.now() / 1000;

    for (const g of ARENA_LAYOUT.generators) {
      this.accessMarks.setSpent(
        generatorMarkId(g.id),
        !this.power.isOn(g.circuit) &&
          this.power.secondsUntilRestart(g.circuit, now) > 0,
      );
    }

    this.accessMarks.focus(this.accessFocus(atArmory));
  }

  /**
   * The marked thing E would act on now, taken in E's own order (see
   * updateClimb), or null: nothing marked, or something unmarked first (the
   * Armory's chain and door, a vent, the slab, a roof cover).
   */
  private accessFocus(atArmory: boolean): string | null {
    if (this.search) {
      return containerMarkId(this.search.id);
    }

    if (
      atArmory ||
      this.player.isClimbing ||
      this.player.isInVent ||
      this.playerCombatant.isDead() ||
      this.player.ventEntryInReach() ||
      this.ceilingSlabInReach() ||
      this.slideCoverInReach() ||
      this.ventGrilleInReach()
    ) {
      return null;
    }

    const pickup = this.pickupInReach();

    if (pickup) {
      if (!isMissionPickup(pickup.type)) {
        return `pickup:${pickup.id}`;
      }

      // A component is taken out of its open container: that is what is marked.
      const at = this.containerState.whereRevealed(
        componentForPickup(pickup.type).id,
      );

      return at ? containerMarkId(at) : null;
    }

    const container = this.containerInReach();

    if (container) {
      return containerMarkId(container.id);
    }

    if (this.electricHazard.live && this.atCutoff()) {
      return CUTOFF_MARK_ID;
    }

    const g = this.generatorAtPanel();

    // (A running generator is nothing to a thug: it is not lit up for one.)
    if (g && (!this.power.isOn(g.circuit) || canShutDown(this.localRole))) {
      return generatorMarkId(g.id);
    }

    // The exit's drums, looked at from close by.
    if (this.exitInSight() === "barrel") {
      return DRUMS_MARK_ID;
    }

    return null;
  }

  private readonly armoryReach = {
    feet: { x: 0, y: 0, z: 0 },
    eye: { x: 0, y: 0, z: 0 },
    dir: { x: 0, y: 0, z: -1 },
  };

  /** Fills `armoryReach` from the player: feet, eye and the direction looked along. */
  private fillArmoryReach(): typeof this.armoryReach {
    const r = this.armoryReach;
    const yaw = this.player.yaw;
    const pitch = this.player.pitch;
    const flat = Math.cos(pitch);

    r.eye.x = this.player.position.x;
    r.eye.y = this.player.position.y;
    r.eye.z = this.player.position.z;
    r.feet.x = r.eye.x;
    r.feet.y = r.eye.y - this.player.eyeHeight;
    r.feet.z = r.eye.z;
    r.dir.x = -Math.sin(yaw) * flat;
    r.dir.y = Math.sin(pitch);
    r.dir.z = -Math.cos(yaw) * flat;

    return r;
  }

  /** Where everyone stands (for the door's swing), the dead excluded. */
  private armoryStandingFeet(): Array<{ x: number; y: number; z: number }> {
    const feet = [{ ...this.fillArmoryReach().feet }];

    if (!this.dummy.isDead()) {
      const at = this.dummy.getPosition();

      feet.push({ x: at.x, y: at.y, z: at.z });
    }

    return feet;
  }

  /**
   * The Armory's chain and door under E. Hauling the chain is a hold (the
   * shutter only rises while it is held, and falls when it is let go); the
   * door is a press. Returns the hint to show, or null if neither is in reach
   * (so the rest of E is untouched).
   */
  private updateArmoryControls(key: boolean, pressed: boolean): string | null {
    this.chainHeld = false;

    if (
      this.playerCombatant.isDead() ||
      this.player.isClimbing ||
      this.player.isInVent ||
      this.player.isUnderground
    ) {
      return null;
    }

    const reach = this.fillArmoryReach();
    const wasHauling = this.chainHauling;

    this.chainHauling = false;

    // Taking hold needs the chain under the crosshair; keeping hold only needs
    // you to stay near it and keep E down, wherever you look.
    if (chainInReach(reach) || (wasHauling && key && chainNear(reach))) {
      // Fighting wins: blocking or a punch in progress lets go of the chain
      // (so the arms are free to react).
      const busy =
        this.isBlockHeld() || this.combat.getAttack("player") !== undefined;

      this.chainHeld = key && !busy;
      this.chainHauling = this.chainHeld;

      if (this.chainHeld) {
        // Both hands are needed: whatever was in them is put away first, and
        // nothing is taken out while the chain is hauled.
        if (this.utilities.selected !== "FISTS") {
          this.utilities.select("FISTS");
        }

        this.throwStance.reset();

        // The hands reach the chain from one place: eased there (as the ladder
        // draws the body to its rungs), so they are on the links, not near them.
        this.player.position.x +=
          (ARMORY.CHAIN_X + CHAIN_STAND_OFF - this.player.position.x) * 0.12;
        this.player.position.z +=
          (ARMORY.CHAIN_Z + 0.05 - this.player.position.z) * 0.08;

        // The body stays facing the chain; only the head turns, so far.
        // (Near enough to the chain that the hands stay in view, and the
        // camera never ends up inside the arms: a narrower range than a
        // ladder's, and not too far up or down either.)
        // (Measured the way the ladder's is: from the chain's yaw to the view's,
        // so the limit is on the side the view has gone to.)
        const turn = angleBetween(this.input.yaw, ARMORY.CHAIN_YAW);

        if (Math.abs(turn) > CHAIN_LOOK_YAW) {
          this.input.yaw = ARMORY.CHAIN_YAW + Math.sign(turn) * CHAIN_LOOK_YAW;
        }

        this.input.pitch = THREE.MathUtils.clamp(
          this.input.pitch,
          -CHAIN_LOOK_PITCH,
          CHAIN_LOOK_PITCH,
        );
      }

      // While it is being hauled the hands say it all.
      return key ? "" : "HOLD {E} TO RAISE SHUTTER";
    }

    const aim = doorAim(reach, this.armoryDoor);

    if (!aim) {
      return this.armoryMessageTime > 0 ? this.armoryMessage : null;
    }

    const door = this.armoryDoor;

    if (pressed) {
      // The leaf swings out into the Hall: it will not start with anyone there.
      const blocked =
        aim.side === "inside" &&
        doorSweepBlocked(this.armoryStandingFeet(), door.dir);
      const result = door.interact(aim.side, blocked);

      this.armoryMessage = this.doorMessage(result);
      this.armoryMessageTime = this.armoryMessage ? 1.4 : 0;
    }

    if (this.armoryMessageTime > 0) {
      return this.armoryMessage;
    }

    return aim.side === "outside" ? "LOCKED" : "PRESS {E} TO PULL LEVER";
  }

  private doorMessage(result: HatchResult): string {
    switch (result) {
      case "refused-outside":
        return "Locked";
      case "refused-blocked":
        return "BLOCKED";
      default:
        return "";
    }
  }

  /** The shutter's and the door's collision follow what they are doing now. */
  private syncArmory(): void {
    this.shutterSolid.bottom = ARMORY.FLOOR + this.armoryShutter.lift;
    this.collision.setSolidActive(
      this.shutterSolid,
      this.armoryShutter.lift < ChainShutter.MAX_LIFT - 0.02,
    );
    this.collision.setSolidActive(this.doorSolid, this.armoryDoor.isSolid);
    this.collision.setSolidActive(
      this.openLeafSolid,
      this.armoryDoor.leafStands,
    );
  }

  /** Moves the shutter and the door, then checks the crush before bodies are moved out. */
  private updateArmory(dt: number): void {
    this.armoryShutter.update(dt, this.chainHeld);
    // The leaf stops short of anyone who steps into its sweep.
    this.armoryDoor.update(
      dt,
      this.armoryDoor.isMoving &&
        doorSweepBlocked(this.armoryStandingFeet(), this.armoryDoor.dir),
    );
    this.armoryMessageTime = Math.max(0, this.armoryMessageTime - dt);
    this.ventDrips.update(dt);
    this.slabDebris.update(dt);
    this.generatorSmoke.update(dt);
    this.syncArmory();
    this.shutterCrush.update();
    this.electricHazard.update(dt);
    this.updateShocked(dt);
    this.electricView?.update(
      performance.now() / 1000,
      this.electricHazard.live,
    );
    this.armoryView.update(
      this.armoryShutter,
      this.armoryDoor,
      performance.now() / 1000,
    );
    this.updateTubes();
    this.updatePowerVisuals();
  }

  /** Seconds the player stays slowed after standing in the live water (the shock holds them). */
  private shockedFor = 0;

  /** Caught by the current: no sprinting and a slow walk while in it and a moment after. */
  private updateShocked(dt: number): void {
    const feetY = this.player.position.y - this.player.eyeHeight;

    if (
      this.electricHazard.live &&
      this.electricHazard.inWater(
        this.player.position.x,
        this.player.position.z,
        feetY,
      )
    ) {
      this.shockedFor = 1.2;
    } else {
      this.shockedFor = this.electricHazard.live
        ? Math.max(this.shockedFor - dt, 0)
        : 0;
    }

    this.player.isShocked = this.shockedFor > 0;
  }

  /** The loose tube dips when its lamp does (the weather system stutters the lamp). */
  private updateTubes(): void {
    this.tubeLamp ??=
      (this.arena.group.getObjectByName("tube-armory-3") as THREE.Light) ??
      null;

    if (!this.tubeLamp) {
      return;
    }

    this.tubeBase = Math.max(this.tubeBase, this.tubeLamp.intensity);
    this.tubeGlow.setLevel(
      "tube-armory-3",
      (this.tubeBase > 0 ? this.tubeLamp.intensity / this.tubeBase : 1) *
        this.arena.lampLevelOf("tube-armory-3"),
    );
  }

  /**
   * Everything that first appears mid-game (a throwable taken out, a throw, a
   * blast, a fire, smoke, the lights they cast) would be compiled and sent to
   * the graphics card the first time it is drawn, a stutter right when you
   * act. So once, when the characters are in and before the loop starts, the held
   * items are built, every hidden object is made visible and uncullable and
   * its programs are compiled (in parallel, without freezing the page), then
   * drawn once (geometry and textures uploaded) and put back. Nothing is shown
   * on screen until the loop starts, so that draw is never seen.
   */
  /**
   * The first time each action runs, its code is compiled and its objects
   * built: a hitch right when you first use it. So each is run once here,
   * behind the loading screen, and put back: the chain pose, and the weapon
   * wheel through every slot (its view drawn each time).
   */
  private warmActions(): void {
    this.character.warmChainPull();

    const first = this.utilities.selected;

    for (let i = 0; i < this.utilities.slots.length; i++) {
      this.weaponWheel.scroll(1);
      this.weaponWheel.update(0);
      this.weaponWheelView.render();
    }

    this.weaponWheelView.warm();
    this.utilities.select(first);
    this.weaponWheel.update(10);
    this.weaponWheelView.render();
  }

  /** Skips drawing what cannot be seen from inside the NW yard or the Ruins. */
  private roomVisibility: RoomVisibility | null = null;
  /** The still scenery's shadow depth, kept between frames. */
  private shadowCache: ShadowCache | null = null;
  private pileDetail: PileDetail | null = null;
  private disposed = false;

  /**
   * Starts room culling (see rendering/visibility). The game never depends on
   * it: with the switch off, or no data, or data that does not match the scene,
   * everything is drawn.
   */
  private async startRoomVisibility(): Promise<void> {
    if (!roomCullingWanted()) {
      console.info("[visibility] room culling switched off");

      return;
    }

    try {
      const data = await loadVisibilityData();

      if (this.disposed) {
        return;
      }

      this.roomVisibility = new RoomVisibility({
        renderer: this.renderer.renderer,
        scene: this.renderer.scene,
        camera: this.renderer.camera,
        data,
        rooms: roomBoxes(ARENA_LAYOUT),
        allowedRooms: CULLED_ROOMS,
        isInVent: () => this.player.isInVent,
      });
    } catch (error) {
      console.warn("[visibility] room culling is off:", error);
    }
  }

  private async warmUp(): Promise<void> {
    this.character.prepareHeldItems();
    this.dummy.character.prepareHeldItems();
    this.warmActions();

    const scene = this.renderer.scene;
    const saved: Array<[THREE.Object3D, boolean, boolean]> = [];

    scene.traverse((object) => {
      saved.push([object, object.visible, object.frustumCulled]);
      object.visible = true;
      object.frustumCulled = false;
    });

    // The depth programs a shadow pass uses (one for each kind of caster: the
    // skinned body, the instanced and the plain meshes) are not built by
    // `compile`: they are built the first time a caster is drawn into a map.
    // The lamps' maps are only redrawn while the camera is near them, so the
    // first time the body came inside one's range (the stairs up from the
    // spawn) the game froze to build them. Draw every map once, with everything
    // in it, here.
    const shadowed: Array<[ShadowLight, boolean]> = [];

    scene.traverse((object) => {
      const light = object as ShadowLight;

      if ((object as THREE.Light).isLight && light.castShadow && light.shadow) {
        shadowed.push([light, light.shadow.autoUpdate]);
        light.shadow.autoUpdate = true;
        light.shadow.needsUpdate = true;
      }
    });

    this.renderer.camera.updateMatrixWorld(true);
    // The lamp lists before any shader is built (the shaders are written to
    // loop over them once they are made).
    syncLightLists(scene);
    performance.mark("rr:warmup-compile-start");
    await this.renderer.renderer.compileAsync(scene, this.renderer.camera);
    performance.mark("rr:shaders-compiled");
    this.renderer.renderer.render(scene, this.renderer.camera);
    performance.mark("rr:warmup-render-done");

    for (const [light, auto] of shadowed) {
      light.shadow.autoUpdate = auto;
    }

    // The fuel fire's flames are their own geometry: draw them once as well.
    this.fireView.previewFuel(true);
    this.renderer.renderer.render(scene, this.renderer.camera);
    this.fireView.previewFuel(false);
    performance.mark("rr:warmup-fuel-done");

    for (const [object, visible, culled] of saved) {
      object.visible = visible;
      object.frustumCulled = culled;
    }
  }

  /**
   * The shut vent grille of the Armory's roof the player is beside (within
   * 1.4 m of its edge), the nearest one; null if none, or off the roof.
   */
  private ventGrilleInReach(): string | null {
    if (this.player.isClimbing || this.player.isInVent) {
      return null;
    }

    const feetY = this.player.position.y - this.player.eyeHeight;

    if (Math.abs(feetY - ROOF_HIGH) >= 0.4) {
      return null;
    }

    let best: string | null = null;
    let bestDistance = 1.4;

    for (const { id, area } of ARMORY_VENT_HATCHES) {
      // (A sliding cover has its own prompt: see slideCoverInReach.)
      if (this.openHatches.has(id) || isSlideHatch(id)) {
        continue;
      }

      // Distance from the player to the grille's rectangle.
      const dx = Math.max(
        area.minX - this.player.position.x,
        0,
        this.player.position.x - area.maxX,
      );
      const dz = Math.max(
        area.minZ - this.player.position.z,
        0,
        this.player.position.z - area.maxZ,
      );
      const distance = Math.hypot(dx, dz);

      if (distance < bestDistance) {
        bestDistance = distance;
        best = id;
      }
    }

    return best;
  }

  /** The body, for the wooden slab's checks. */
  private slabBody(): { x: number; z: number; feetY: number } {
    return {
      x: this.player.position.x,
      z: this.player.position.z,
      feetY: this.player.position.y - this.player.eyeHeight,
    };
  }

  /** Whether the prompt to break the wooden slab shows: intact, allowed, standing on it. */
  private ceilingSlabInReach(): boolean {
    return (
      !this.ceilingSlab.broken &&
      !this.player.isClimbing &&
      !this.player.isInVent &&
      canBreakCeilingSlab(this.localRole) &&
      onCeilingSlab(this.slabBody())
    );
  }

  /** E on the slab: it breaks (once) and the boards go from under the player's feet. */
  private breakCeilingSlabIfOn(): boolean {
    if (!this.ceilingSlabInReach()) {
      return false;
    }

    // (A networked game sends this request and applies the answer.)
    const result = this.ceilingSlab.tryBreak(
      "player",
      this.localRole,
      this.slabBody(),
    );

    if (result === "broken") {
      this.applySlabBroken();
    }

    return result !== "denied";
  }

  /**
   * The slab is broken (whoever broke it): its collision goes, so the opening
   * is genuinely passable, its boards are hidden and the splinters fall. Safe
   * to apply again.
   */
  private applySlabBroken(): void {
    if (this.collision.setOpen(CEILING_SLAB_ID, true)) {
      const boards = this.arena.group.getObjectByName(
        `slab:${CEILING_SLAB_ID}`,
      );

      if (boards?.visible) {
        boards.visible = false;
        this.slabDebris.spawn();
      }

      // The bulb under it goes with the boards, and the rain comes in.
      this.junkBulbs.setLit(POWER_BULB, false);
      slabBulb.power.value = 0;
      this.arena.setLampBroken(CEILING_SLAB_BULB_LIGHT, true);
      this.arena.setRainOpening(true);
    }
  }

  /** A new round: the slab is whole again. */
  private restoreSlab(): void {
    this.ceilingSlab.setBroken(null);
    this.collision.setOpen(CEILING_SLAB_ID, false);
    this.slabDebris.clear();
    this.junkBulbs.setLit(POWER_BULB, true);
    slabBulb.power.value = 1;
    this.arena.setLampBroken(CEILING_SLAB_BULB_LIGHT, false);
    this.arena.setRainOpening(false);

    const boards = this.arena.group.getObjectByName(`slab:${CEILING_SLAB_ID}`);

    if (boards) {
      boards.visible = true;
    }
  }

  /**
   * The sliding cover of an Armory roof vent that the player is beside (within
   * 1.8 m of its opening) and looking at, with whether it is open now; null if
   * none. When two are in view the one nearer the middle of the view is meant.
   */
  private slideCoverInReach(): { id: string; open: boolean } | null {
    if (this.player.isClimbing || this.player.isInVent) {
      return null;
    }

    const feetY = this.player.position.y - this.player.eyeHeight;

    if (Math.abs(feetY - ROOF_HIGH) >= 0.5) {
      return null;
    }

    const eye = this.renderer.camera.position;
    const forward = this.renderer.camera.getWorldDirection(new THREE.Vector3());
    let best: { id: string; open: boolean } | null = null;
    let bestAim = 0.6;

    for (const { id, area } of ARMORY_VENT_HATCHES) {
      if (!isSlideHatch(id)) {
        continue;
      }

      const dx = Math.max(area.minX - eye.x, 0, eye.x - area.maxX);
      const dz = Math.max(area.minZ - eye.z, 0, eye.z - area.maxZ);

      if (Math.hypot(dx, dz) > 1.8) {
        continue;
      }

      // How squarely the opening is in the middle of the view.
      const toward = new THREE.Vector3(
        (area.minX + area.maxX) / 2 - eye.x,
        ROOF_HIGH - eye.y,
        (area.minZ + area.maxZ) / 2 - eye.z,
      ).normalize();
      const aim = forward.dot(toward);

      if (aim > bestAim) {
        bestAim = aim;
        best = { id, open: this.openHatches.has(id) };
      }
    }

    return best;
  }

  // ============================================================
  // THE VAULT MISSION: find it, go in, take the component, get out
  // ============================================================

  /** The extraction point: a flat ring and a faint column, drawn only. */
  private buildExtractionMarker(): void {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(
        EXTRACTION_POINT.radius - 0.18,
        EXTRACTION_POINT.radius,
        48,
      ),
      new THREE.MeshBasicMaterial({
        color: 0x78be86,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(
        EXTRACTION_POINT.radius,
        EXTRACTION_POINT.radius,
        4,
        32,
        1,
        true,
      ),
      new THREE.MeshBasicMaterial({
        color: 0x78be86,
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );

    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    column.position.y = 2;
    this.extractionMarker.add(ring, column);
    this.extractionMarker.position.set(
      EXTRACTION_POINT.x,
      EXTRACTION_POINT.y,
      EXTRACTION_POINT.z,
    );
    this.extractionMarker.visible = false;
    this.extractionMarker.name = "extraction-marker";
    this.arena.group.add(this.extractionMarker);
  }

  /**
   * The mission from where the player is: a search under way goes on (or is
   * broken off), the lids move, and, with every component taken, the
   * extraction point shows and is reached (the log completes each step once).
   */
  private updateMission(dt: number): void {
    this.updateSearch(dt);
    this.containerView.update(dt);

    if (this.player.isInVent) {
      return;
    }

    const p = this.player.position;
    const feetY = p.y - this.player.eyeHeight;
    const extract = this.objectives.stateOf(OBJECTIVE_ID.EXTRACT) === "current";

    this.extractionMarker.visible = extract;

    if (
      extract &&
      Math.abs(feetY - EXTRACTION_POINT.y) < 1.5 &&
      Math.hypot(p.x - EXTRACTION_POINT.x, p.z - EXTRACTION_POINT.z) <
        EXTRACTION_POINT.radius
    ) {
      this.objectives.complete(OBJECTIVE_ID.EXTRACT);
    }
  }

  // ------------------------------------------------ the mission containers

  /**
   * A new match's containers: a new seed, so new places and a new holder at
   * each site, fixed for the whole match. (A networked game's host does this
   * and sends every player the seed.)
   */
  private startMatchContainers(seed = newMatchSeed()): void {
    this.stopContainerSync();
    this.containerState = new ContainerState(planMatch(seed));
    this.stopContainerSync = this.containerState.subscribe(() =>
      this.showContainerState(),
    );

    const used = new Set(this.containerState.containers.map((c) => c.id));

    for (const [id, solid] of this.containerSolids) {
      this.collision.setSolidActive(solid, used.has(id));
    }

    this.containerView.layout(this.containerState.plan);
    this.cancelSearch(null);
    this.missionNoticeUntil = 0;
  }

  /**
   * Draws the containers as the state says (whoever opened them): the open
   * ones open, a found component lying in its container until it is taken.
   * Safe to run again; a networked game runs it after applying a snapshot.
   */
  private showContainerState(): void {
    for (const c of this.containerState.containers) {
      if (this.containerState.isOpen(c.id)) {
        this.containerView.open(c.id);
      }
    }

    for (const component of VENOM_COMPONENTS) {
      this.containerView.placeItem(
        component.id,
        this.containerState.whereRevealed(component.id) ?? null,
      );
    }
  }

  /** The shut container in reach and looked at (the one nearest the middle of the view), if any. */
  private containerInReach(): PlacedContainer | null {
    if (
      this.search ||
      this.player.isClimbing ||
      this.player.isInVent ||
      this.playerCombatant.isDead()
    ) {
      return null;
    }

    const feetY = this.player.position.y - this.player.eyeHeight;
    const eye = this.renderer.camera.position;
    const forward = this.renderer.camera.getWorldDirection(this.pickupAim);
    let best: PlacedContainer | null = null;
    let bestAim = SEARCH_LOOK_DOT;

    for (const c of this.containerState.containers) {
      if (this.containerState.isOpen(c.id)) continue;

      const b = slotBox(c.slot);
      const px = this.player.position.x;
      const pz = this.player.position.z;
      const away = Math.hypot(
        Math.max(b.minX - px, 0, px - b.maxX),
        Math.max(b.minZ - pz, 0, pz - b.maxZ),
      );
      const rise = b.top - feetY;

      if (away > SEARCH_REACH || rise < -0.3 || rise > 1.9) continue;

      this.pickupToward
        .set(c.slot.x - eye.x, (b.bottom + b.top) / 2 - eye.y, c.slot.z - eye.z)
        .normalize();

      const aim = forward.dot(this.pickupToward);

      if (aim > bestAim) {
        bestAim = aim;
        best = c;
      }
    }

    return best;
  }

  /** The prompt at a container, the search under way, or the message after one ("" if none). */
  private searchPrompt(): string {
    if (this.search) {
      return "SEARCHING CONTAINER";
    }

    if (performance.now() < this.missionNoticeUntil) {
      return this.missionNotice;
    }

    return this.containerInReach() ? "PRESS {E} TO SEARCH CONTAINER" : "";
  }

  /** E at a shut container: the search begins (it takes SEARCH_TIME). */
  private startSearchIfNear(): boolean {
    const c = this.containerInReach();

    if (!c) {
      return false;
    }

    this.search = {
      id: c.id,
      time: 0,
      x: this.player.position.x,
      z: this.player.position.z,
      health: this.playerCombatant.health.current,
    };
    this.missionNoticeUntil = 0;

    return true;
  }

  /**
   * A search goes on; moving away, being hurt, leaving the ground or dying
   * breaks it off. At its end the container opens and shows what it held.
   */
  private updateSearch(dt: number): void {
    const s = this.search;

    if (!s) {
      this.setSearchBar(null);

      return;
    }

    const moved =
      Math.hypot(this.player.position.x - s.x, this.player.position.z - s.z) >
      SEARCH_MOVE_LIMIT;
    const hurt = this.playerCombatant.health.current < s.health;

    if (
      moved ||
      hurt ||
      !this.player.isGrounded ||
      this.player.isClimbing ||
      this.player.isInVent ||
      this.playerCombatant.isDead()
    ) {
      this.cancelSearch("SEARCH INTERRUPTED");

      return;
    }

    s.time += dt;
    this.containerView.setSearch(s.id, s.time / SEARCH_TIME);
    this.setSearchBar(s.time / SEARCH_TIME);

    if (s.time < SEARCH_TIME) {
      return;
    }

    this.search = null;
    this.setSearchBar(null);

    // (A networked game sends this request and applies the answer.)
    const result = this.containerState.search(s.id, "player");

    this.showContainerState();

    if (result.kind === "found") {
      const component = VENOM_COMPONENTS.find(
        (c) => c.id === result.componentId,
      );

      this.showMissionNotice(
        `${(component?.label ?? "Component").toUpperCase()} FOUND`,
      );
    } else if (result.kind === "empty") {
      this.showMissionNotice("EMPTY  ·  NOTHING USEFUL INSIDE");
    }
  }

  /** Breaks off a search under way (with a message, or quietly: null). */
  private cancelSearch(message: string | null): void {
    if (this.search) {
      this.containerView.setSearch(this.search.id, null);
      this.search = null;

      if (message) {
        this.showMissionNotice(message);
      }
    }

    this.setSearchBar(null);
  }

  private showMissionNotice(text: string): void {
    this.missionNotice = text;
    this.missionNoticeUntil = performance.now() + 1600;
  }

  /** The search bar under the prompt: how full (0 to 1), or hidden (null). */
  private setSearchBar(progress: number | null): void {
    if (progress === null && !this.searchBar) {
      return;
    }

    if (!this.searchBar) {
      this.searchBar = document.createElement("div");
      this.searchBar.className = "search-progress";
      this.searchBar.append(document.createElement("span"));
      document.body.append(this.searchBar);
    }

    this.searchBar.style.visibility = progress === null ? "hidden" : "visible";
    (this.searchBar.firstElementChild as HTMLElement).style.transform =
      `scaleX(${Math.min(Math.max(progress ?? 0, 0), 1)})`;
  }

  /** The components lying in open containers, as pickups (taken with E). */
  private missionPickups(): (typeof ARENA_LAYOUT.pickups)[number][] {
    const out: (typeof ARENA_LAYOUT.pickups)[number][] = [];

    this.missionReach.clear();

    for (const component of VENOM_COMPONENTS) {
      const at = this.containerState.whereRevealed(component.id);
      const where = at ? this.containerView.itemPosition(at) : null;
      const slot = this.containerState.containers.find(
        (c) => c.id === at,
      )?.slot;

      if (!where || !slot) continue;

      this.missionReach.set(`mission-${component.id}`, slotBox(slot));
      out.push({
        id: `mission-${component.id}`,
        type: component.pickupType,
        x: where.x,
        // (Taken where it is looked into: at least as high as just under
        // the container's rim, so one lying low in a deep crate is still
        // aimed at and in reach.)
        y: Math.max(where.y, slotBox(slot).top - 0.1),
        z: where.z,
        amount: 1,
        respawn: 1e9,
      });
    }

    return out;
  }

  /**
   * Whether the player is where the cover would be: over its opening (with a
   * body's width round it), at or just above the grating. Sliding the cover
   * shut on them (or out from under them) is not allowed.
   */
  private overOpening(id: string): boolean {
    const area = ARMORY_VENT_HATCHES.find((h) => h.id === id)?.area;

    if (!area) {
      return false;
    }

    const feetY = this.player.position.y - this.player.eyeHeight;
    const reach = 0.5;

    return (
      feetY > ARMORY_VENT_TOP - 0.6 &&
      feetY < ROOF_HIGH + 2.5 &&
      this.player.position.x > area.minX - reach &&
      this.player.position.x < area.maxX + reach &&
      this.player.position.z > area.minZ - reach &&
      this.player.position.z < area.maxZ + reach
    );
  }

  /** The prompt at a sliding cover ("" when there is none, or nothing can be done). */
  private slideCoverPrompt(): string {
    const near = this.slideCoverInReach();

    if (!near || this.overOpening(near.id)) {
      return "";
    }

    return near.open
      ? "PRESS {E} TO SLIDE COVER SHUT"
      : "PRESS {E} TO SLIDE COVER OPEN";
  }

  /** E at a sliding cover: it slides open, or back shut (never over the player). */
  private slideCoverIfNear(): boolean {
    const near = this.slideCoverInReach();

    if (!near) {
      return false;
    }

    if (!this.overOpening(near.id)) {
      this.setHatchOpen(near.id, !near.open);
    }

    return true;
  }

  /** E on the roof beside a vent: its grille lifts on its hinge and stays up for good. */
  private liftVentGrilleIfNear(): boolean {
    const id = this.ventGrilleInReach();

    if (!id) {
      return false;
    }

    this.setHatchOpen(id, true);

    return true;
  }

  /**
   * A Molotov broke at `point` (moving with `velocity`): the fire starts on
   * the floor, never on a wall. Against a wall, or on the top of one, the
   * bottle falls and burns on the floor beside it (the first free spot,
   * backing away from the way it flew). On a vent grating it burns the grating
   * and, through it, the floor of the room below as well.
   */
  private burstFire(
    ownerId: string,
    point: THREE.Vector3,
    velocity: THREE.Vector3,
  ): void {
    const back = Math.atan2(-velocity.z, -velocity.x);
    const offsets: Array<[number, number]> = [[0, 0]];

    for (const r of [0.4, 0.8, 1.2]) {
      for (let k = 0; k < 8; k++) {
        const a = back + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.785;

        offsets.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
    }

    const isVent = (id: string): boolean =>
      id.startsWith("vent-grating-") || isVentHatchId(id);

    for (const [dx, dz] of offsets) {
      const x = point.x + dx;
      const z = point.z + dz;
      const surface = this.collision.floorBelow(x, z, point.y);

      // Free of walls and blocks at that spot (a body's width is not needed).
      if (this.collision.isBlocked(x, z, surface.y, 0.15)) {
        continue;
      }

      this.fires.ignite(ownerId, new THREE.Vector3(x, surface.y, z));

      if (isVent(surface.id)) {
        const below = this.collision.floorBelow(x, z, surface.y - 0.2, isVent);

        this.fires.ignite(ownerId, new THREE.Vector3(x, below.y, z));
      }

      return;
    }

    this.fires.ignite(ownerId, point);
  }

  /** The most of each a player may carry (a pickup gives none past this): 2 grenades, 2 smokes, 1 Molotov. */
  private static carryMax(type: string): number {
    return type === "MOLOTOV" ? 1 : 2;
  }

  /** Draws every pickup in the layout as its real item model. */
  private createPickups(): void {
    const PICKUP_SCALE = 1;
    const parts = createGrenadeParts();
    const bottleParts = createBottleParts();

    for (const pickup of ARENA_LAYOUT.pickups) {
      let mesh: THREE.Object3D;
      let lift: number;

      if (pickup.type === "SMOKE") {
        mesh = createSmokeCanister(parts);
        mesh.scale.setScalar(PICKUP_SCALE);
        lift = 0.085 * PICKUP_SCALE;
      } else if (pickup.type === "MOLOTOV") {
        mesh = createBottle(bottleParts);
        mesh.scale.setScalar(PICKUP_SCALE);
        // A bottle on a shelf has no flame.
        const flame = mesh.getObjectByName("flame");

        if (flame) {
          flame.visible = false;
        }

        lift = 0.08 * PICKUP_SCALE;
      } else {
        mesh = createGrenade(parts);
        mesh.scale.setScalar(PICKUP_SCALE);
        lift = 0.065 * PICKUP_SCALE;
      }

      mesh.position.set(pickup.x, pickup.y + lift, pickup.z);
      // (Turned by where they are, so no two lie the same way.)
      mesh.rotation.set(0, pickup.x * 3.1, 0);
      mesh.name = pickup.id;
      // (Taken and back again in play: never hidden by room culling.)
      mesh.userData[NO_ROOM_CULLING] = true;
      this.arena.group.add(mesh);

      const marks = Game.pickupMarks(mesh, pickup.y);

      this.arena.group.add(marks);
      this.accessMarks.add(`pickup:${pickup.id}`, marks);
      this.pickupState.set(pickup.id, { mesh, readyAt: 0, marks });
    }
  }

  /**
   * Access paint for an item lying where it can be taken: four small corner
   * angles painted on the surface round it (`surfaceY`), clear of its
   * outline. Shown while the item is there.
   */
  private static pickupMarks(item: THREE.Object3D, surfaceY: number): THREE.Mesh {
    const box = new THREE.Box3().setFromObject(item);
    const cx = (box.min.x + box.max.x) / 2;
    const cz = (box.min.z + box.max.z) / 2;
    const hx = (box.max.x - box.min.x) / 2 + 0.03;
    const hz = (box.max.z - box.min.z) / 2 + 0.03;
    const leg = 0.045;
    const w = 0.012;
    const t = 0.003;
    const y = surfaceY + t / 2 + 0.0005;
    const parts: THREE.BufferGeometry[] = [];

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        parts.push(
          new THREE.BoxGeometry(leg, t, w).translate(
            cx + sx * (hx - leg / 2),
            y,
            cz + sz * (hz - w / 2),
          ),
          new THREE.BoxGeometry(w, t, leg - w).translate(
            cx + sx * (hx - w / 2),
            y,
            cz + sz * (hz - w - (leg - w) / 2),
          ),
        );
      }
    }

    const mesh = new THREE.Mesh(mergeGeometries(parts, false), accessPaint());

    for (const p of parts) p.dispose();

    mesh.name = "access-marks";

    return mesh;
  }

  /** Brings back any pickup whose time is up. */
  private updatePickups(): void {
    const now = performance.now();

    for (const state of this.pickupState.values()) {
      if (state.readyAt > 0 && now >= state.readyAt) {
        state.readyAt = 0;
        state.mesh.visible = true;
      }
    }
  }

  private readonly pickupAim = new THREE.Vector3();
  private readonly pickupToward = new THREE.Vector3();

  /** The nearest pickup that is there, within reach and looked at, if any. */
  private pickupInReach(): (typeof ARENA_LAYOUT.pickups)[number] | null {
    const feetY = this.player.position.y - this.player.eyeHeight;
    const eye = this.renderer.camera.position;
    const forward = this.renderer.camera.getWorldDirection(this.pickupAim);
    let best: (typeof ARENA_LAYOUT.pickups)[number] | null = null;
    let bestDistance = 1.5;

    for (const pickup of [...ARENA_LAYOUT.pickups, ...this.missionPickups()]) {
      if ((this.pickupState.get(pickup.id)?.readyAt ?? 0) > 0) {
        continue;
      }

      // It is taken only when looked at (within about 25 degrees of the
      // middle of the view), not merely stood beside.
      this.pickupToward
        .set(pickup.x - eye.x, pickup.y + 0.05 - eye.y, pickup.z - eye.z)
        .normalize();

      if (forward.dot(this.pickupToward) < PICKUP_LOOK_DOT) {
        continue;
      }

      const rise = pickup.y - feetY;
      const px = this.player.position.x;
      const pz = this.player.position.z;
      // (A component is reached from anywhere its container can be searched
      // from: the distance is to the container's side, not its middle.)
      const around = this.missionReach.get(pickup.id);
      const distance = around
        ? Math.hypot(
            Math.max(around.minX - px, 0, px - around.maxX),
            Math.max(around.minZ - pz, 0, pz - around.maxZ),
          )
        : Math.hypot(px - pickup.x, pz - pickup.z);
      // (A component in an open container may be reached into from a little
      // above it: from a rubble mound beside a chest on the floor.)
      const lowest = isMissionPickup(pickup.type) ? -0.45 : 0.1;

      if (rise > lowest && rise < 1.8 && distance < bestDistance) {
        best = pickup;
        bestDistance = distance;
      }
    }

    return best;
  }

  /** The prompt at a pickup ("" away from any). */
  private pickupPrompt(): string {
    this.updatePickups();

    const pickup = this.pickupInReach();

    if (!pickup || this.player.isClimbing) {
      return "";
    }

    // A Venom component is a mission item: one of each is all there is.
    if (isMissionPickup(pickup.type)) {
      const { label } = componentForPickup(pickup.type);

      return `PRESS {E} TO TAKE THE ${label.toUpperCase()}`;
    }

    const have = this.utilities.quantityOf(pickup.type) ?? 0;

    const name =
      pickup.type === "SMOKE"
        ? "smoke grenade"
        : pickup.type === "MOLOTOV"
          ? "Molotov"
          : "grenade";

    return have >= Game.carryMax(pickup.type)
      ? "CAN'T CARRY MORE"
      : `PRESS {E} TO TAKE ${name.toUpperCase()}`;
  }

  /** E at a pickup: adds it to the player's utilities and hides it for a while. */
  private takePickupIfNear(): boolean {
    const pickup = this.pickupInReach();

    if (!pickup) {
      return false;
    }

    if (isMissionPickup(pickup.type)) {
      const component = componentForPickup(pickup.type);

      // Carried by the mission state alone (no slot, nothing to throw).
      // (A networked game sends this request and applies the answer: only
      // the first player to ask gets it.)
      if (this.containerState.take(component.id, "player")) {
        this.objectives.pickupTaken(pickup.type);
        this.showMissionNotice(`${component.label.toUpperCase()} RECOVERED`);
      }

      return true;
    } else {
      const have = this.utilities.quantityOf(pickup.type) ?? 0;

      // Anything below the carry limit can be topped up (used ones are replaced).
      if (have >= Game.carryMax(pickup.type)) {
        return true;
      }

      this.utilities.add(
        pickup.type,
        Math.min(pickup.amount, Game.carryMax(pickup.type) - have),
      );
    }

    const state = this.pickupState.get(pickup.id);

    if (state) {
      state.mesh.visible = false;
      state.readyAt = performance.now() + pickup.respawn * 1000;
    }

    // The pickup really happened: this is what the mission listens for.
    this.objectives.pickupTaken(pickup.type);

    return true;
  }

  /**
   * The generator whose control panel the player stands at: within 1.1 m of
   * the spot in front of it, on its floor, and nearer the panel than its filler
   * cap.
   */
  private generatorAtPanel(): GeneratorDefinition | null {
    if (this.player.isClimbing || this.player.isInVent) {
      return null;
    }

    const feetY = this.player.position.y - this.player.eyeHeight;

    for (const g of ARENA_LAYOUT.generators) {
      const toPanel = Math.hypot(
        this.player.position.x - g.panel.x,
        this.player.position.z - g.panel.z,
      );
      const toCap = Math.hypot(
        this.player.position.x - g.x,
        this.player.position.z - g.z,
      );

      if (
        Math.abs(feetY - (g.y - 1.1)) < 0.6 &&
        toPanel <= 1.1 &&
        toPanel <= toCap
      ) {
        return g;
      }
    }

    return null;
  }

  /** Whether the player stands at the cutoff lever (on its floor, within reach of it). */
  private atCutoff(): boolean {
    const c = ARENA_LAYOUT.powerCutoff;

    if (!c || this.player.isClimbing || this.player.isInVent) {
      return false;
    }

    const feetY = this.player.position.y - this.player.eyeHeight;

    return (
      Math.abs(feetY - (c.y - 1.35)) < 0.6 &&
      Math.hypot(
        this.player.position.x - c.x,
        this.player.position.z - (c.z + c.nz * 0.6),
      ) <= 1.1
    );
  }

  /** "PRESS E TO CUT POWER" at the lever while the current is on. */
  private cutoffPrompt(): string {
    return this.electricHazard.live && this.atCutoff()
      ? "PRESS {E} TO CUT POWER"
      : "";
  }

  /** E at the lever: the current through the puddle is cut. True if E was used here. */
  private useCutoffIfNear(): boolean {
    if (!this.atCutoff() || !this.electricHazard.live) {
      return false;
    }

    // (A networked game sends this request and applies the answer.)
    this.electricHazard.setLive(false);
    this.fuelNotice = "Power Room entrance  ·  power CUT";
    this.fuelNoticeUntil = performance.now() + 2200;

    return true;
  }

  /** The prompt at a generator's control panel ("" elsewhere). */
  private powerPrompt(): string {
    const g = this.generatorAtPanel();

    if (!g || performance.now() < this.fuelNoticeUntil) {
      return "";
    }

    if (this.power.isOn(g.circuit)) {
      // Only Batman switches one off: a thug is left with nothing to press.
      return canShutDown(this.localRole) ? "PRESS {E} TO SWITCH OFF" : "";
    }

    const wait = this.power.secondsUntilRestart(
      g.circuit,
      performance.now() / 1000,
    );

    return wait > 0
      ? `COOLING DOWN  ·  ${Math.ceil(wait)}`
      : "PRESS {E} TO SWITCH ON";
  }

  /**
   * E at a generator's panel: a running one stops (Batman) and its circuit
   * goes dark; one that has stood off for ten seconds starts again, with a
   * plume of smoke, as often as you like. True if E was used here.
   */
  private usePanelIfNear(): boolean {
    const g = this.generatorAtPanel();

    if (!g) {
      return false;
    }

    const now = performance.now() / 1000;
    let notice = "";

    // (A networked game sends these requests and applies the answers.)
    if (this.power.isOn(g.circuit)) {
      if (!canShutDown(this.localRole)) {
        return false;
      }

      if (this.power.shutDown(g.id, this.localRole, now) === "off") {
        this.arena.setCircuitPower(g.circuit, false);
        this.generatorSmoke.setRunning(g.id, false);
        notice = `${g.name}  ·  switched OFF`;
      }
    } else {
      const result = this.power.switchOn(g.id, now);

      if (result === "on") {
        this.arena.setCircuitPower(g.circuit, true);
        this.generatorSmoke.startUp(g.id);
        this.generatorView.kick(g.id, now);
        notice = `${g.name}  ·  switched ON`;
      } else if (result === "cooling") {
        notice = `${g.name}  ·  cooling down  ·  ${Math.ceil(
          this.power.secondsUntilRestart(g.circuit, now),
        )} s`;
      }
    }

    if (notice) {
      this.fuelNotice = notice;
      this.fuelNoticeUntil = performance.now() + 2200;
    }

    return true;
  }

  /** A new round: both generators run again. */
  private restorePower(): void {
    this.power.reset();
    this.arena.setCircuitPower("interior", true);
    this.arena.setCircuitPower("exterior", true);

    for (const g of ARENA_LAYOUT.generators) {
      this.generatorSmoke.setRunning(g.id, true);
    }
  }

  /**
   * Everything drawn for a lamp that the light itself does not carry follows
   * its circuit's level: the hanging bulbs' glass, the tube fixtures, the wood
   * the slab's bulb lights; and the generators shake and glow while they run.
   */
  private updatePowerVisuals(): void {
    const bulbs: Array<[{ x: number; z: number }, string]> = [
      [JUNK_BULBS[0], "bulb-junk-a"],
      [JUNK_BULBS[1], "bulb-junk-b"],
      [BREAK_BULB, "bulb-break-a"],
      [BARRACKS_BULB, "light-room-barracks"],
      [YARD_BULB, "light-room-yard"],
    ];

    // Each bulb's glass fades with its own lamp.
    for (const [bulb, id] of bulbs) {
      this.junkBulbs.setLevel(bulb, this.arena.lampLevelOf(id));
    }

    // The slab's bulb is gone for good once the slab breaks.
    const slabLamp = this.arena.lampLevelOf("bulb-power-a");

    this.junkBulbs.setLevel(
      POWER_BULB,
      this.ceilingSlab.broken ? 0 : slabLamp,
    );
    slabBulb.power.value = this.ceilingSlab.broken ? 0 : slabLamp;

    for (const id of ["tube-warehouse-1", "tube-warehouse-2"]) {
      this.hangingTubes.setLevel(id, this.arena.lampLevelOf(id));
    }

    for (const id of ["tube-armory-1", "tube-armory-2", "tube-armory-4"]) {
      this.tubeGlow.setLevel(id, this.arena.lampLevelOf(id));
    }

    // The chamber's green tubes: the water, the drips and the stutter of some
    // of them; the lamps over those follow the stutter.
    const tubeLevels = this.chamberGlow.update(performance.now() / 1000);

    for (const [id, tube] of [
      ["indicator-ruins-chamber-far", 4],
      ["indicator-ruins-chamber-east", 5],
    ] as const) {
      const lamp = this.arena.group.getObjectByName(id);

      if (lamp instanceof THREE.Light) {
        lamp.userData.base ??= lamp.intensity;
        lamp.intensity = (lamp.userData.base as number) * tubeLevels[tube];
      }
    }

    this.generatorView.update(performance.now() / 1000, (id) =>
      this.power.isOn(this.circuitOfGenerator(id)),
    );
  }

  private circuitOfGenerator(id: string): Circuit {
    return PowerState.circuitOfGenerator(id) ?? "interior";
  }

  // ------------------------------------------------------- the Ruins' exit

  /** One of the exit's barrels goes off: an ordinary blast where it stood. */
  private detonateBarrel(
    ownerId: string,
    at: THREE.Vector3,
    index: number,
  ): void {
    const barrel = EXIT_BARRELS[index];

    // (Its own block goes first: the blast starts inside it.)
    this.collision.setOpen(barrel.id, true);
    this.barrelBlast = true;

    try {
      this.explosions.detonate(ownerId, at);
    } finally {
      this.barrelBlast = false;
    }

    this.addShake(this.blastReach(barrel));
  }

  /** The rubble that stops the exit is gone from the collision (or back). */
  private setExitOpen(open: boolean): void {
    for (const id of PLUG_IDS) {
      this.collision.setOpen(id, open);
    }

    if (open) {
      this.showNotice("The way to the ground floor is open");
    }
  }

  /** A new round: the rubble and the barrels stand again. */
  private resetRuinsExit(): void {
    this.breach.reset();
    this.ruinsExitView.reset();
    this.setExitOpen(false);

    for (const barrel of EXIT_BARRELS) {
      this.collision.setOpen(barrel.id, false);
    }
  }

  /** How strongly something at the exit reaches the player (0 to 1). */
  private blastReach(at: { x: number; y: number; z: number }): number {
    const away = this.player.position.distanceTo(
      this.explosionPoint.set(at.x, at.y, at.z),
    );

    return THREE.MathUtils.clamp(1 - (away - 3) / 28, 0.08, 1);
  }

  private addShake(strength: number): void {
    const now = performance.now();
    const left = this.shakeStrength * this.shakeFade(now);

    this.shakeStrength = Math.min(Math.max(strength, left + strength * 0.3), 1);
    this.shakeStart = now;
  }

  private shakeFade(now: number): number {
    const t = (now - this.shakeStart) / 1000;

    return t >= 0.6 ? 0 : (1 - t / 0.6) ** 2;
  }

  /** A short jolt of the view (the camera is placed afresh every frame). */
  private applyShake(): void {
    if (this.shakeStrength <= 0) {
      return;
    }

    const now = performance.now();
    const amount = this.shakeStrength * this.shakeFade(now);

    if (amount <= 0) {
      this.shakeStrength = 0;

      return;
    }

    const t = now / 1000;
    const camera = this.renderer.camera;

    camera.position.x += Math.sin(t * 83) * 0.035 * amount;
    camera.position.y += Math.sin(t * 97 + 1.3) * 0.03 * amount;
    camera.rotateZ(Math.sin(t * 71 + 0.4) * 0.022 * amount);
    camera.rotateX(Math.sin(t * 59 + 2.1) * 0.016 * amount);
  }

  private showNotice(text: string): void {
    this.fuelNotice = text;
    this.fuelNoticeUntil = performance.now() + 2200;
  }

  /** Which of the still-bricked exit's parts is looked at from close by. */
  private exitInSight(): ExitSight {
    if (this.breach.phase !== "sealed" || this.playerCombatant.isDead()) {
      return null;
    }

    const camera = this.renderer.camera;

    return exitSight(
      camera.position,
      camera.getWorldDirection(this.lookDirection),
      this.player.position.y - this.player.eyeHeight,
    );
  }

  /**
   * What the bricked exit or one of its barrels is, when looked at from close
   * by ("" otherwise). It tells; nothing here is pressed.
   */
  private ruinsExitPrompt(): string {
    const sight = this.exitInSight();

    if (!sight) {
      return "";
    }

    return sight === "barrel"
      ? "FUEL BARRELS  ·  set one alight to blow the wall"
      : "MARKED FOR DEMOLITION  ·  set the barrels beside it alight";
  }

  /** The short message after using a generator's panel, while it lasts. */
  private noticePrompt(): string {
    return performance.now() < this.fuelNoticeUntil ? this.fuelNotice : "";
  }

  /** Opens or shuts a roof hatch: its solid goes (or comes back) and its panel is hidden (or shown). */
  private setHatchOpen(id: string, open: boolean): void {
    if (open) {
      this.openHatches.add(id);
    } else {
      this.openHatches.delete(id);
    }

    this.collision.setOpen(id, open);

    const panel = this.arena.group.getObjectByName(`hatch:${id}`);

    // The panel swings up on its hinge (see updateHatches) and stays in view.
    if (panel) {
      // (A sliding cover moves from 0 to 1; a hinged one swings to an angle.)
      panel.userData.target = open
        ? isSlideHatch(id)
          ? 1
          : HATCH_OPEN_ANGLE
        : 0;
    }
  }

  private ventArmFade = 1;

  /**
   * Underground, the hands draw in as a tunnel wall, the ceiling or the floor
   * comes within reach along the view (and 35 degrees either side), so they
   * never poke through solid surfaces. Outside the vents they are untouched.
   */
  private updateVentArms(): void {
    let wanted = 1;

    if (this.player.isUnderground && !this.isThirdPerson) {
      const vents = this.player.ventNetwork ?? ARENA_LAYOUT.vents;
      // The camera, at the head (the crouched head is well below the body's
      // eye point).
      const eye = this.renderer.camera.position;
      let nearest = Number.POSITIVE_INFINITY;

      for (const turn of [0, 0.6, -0.6]) {
        const yaw = this.player.yaw + turn;
        const pitch = this.player.pitch;
        const dx = -Math.sin(yaw) * Math.cos(pitch);
        const dy = Math.sin(pitch);
        const dz = -Math.cos(yaw) * Math.cos(pitch);

        for (let s = 0.1; s <= 1.2; s += 0.05) {
          const x = eye.x + dx * s;
          const y = eye.y + dy * s;
          const z = eye.z + dz * s;

          if (
            y > ventCeilingY(vents) - 0.05 ||
            y < ventFloorY(vents) + 0.05 ||
            !inTunnel(vents, x, z)
          ) {
            nearest = Math.min(nearest, s);

            break;
          }
        }
      }

      // Full size with 1.2 m clear, gone by 0.55 m.
      wanted = THREE.MathUtils.clamp((nearest - 0.55) / 0.65, 0, 1);
    }

    this.ventArmFade += (wanted - this.ventArmFade) * 0.3;
    this.character.setVentArmFade(this.ventArmFade);
  }

  private ventBlockObjects: THREE.Object3D[] | null = null;

  /**
   * Only the blocks of grating under (and touching) the body swing open on
   * their hinges while the vigilante climbs in or out, fast, and drop shut
   * after; the rest of the path stays put.
   */
  private updateGrates(dt: number): void {
    if (!this.ventBlockObjects) {
      this.ventBlockObjects = [];
      this.arena.group.traverse((object) => {
        if (object.name.startsWith("ventblock:")) {
          this.ventBlockObjects?.push(object);
        }
      });
    }

    const point = this.player.ventTransitionPoint;

    for (const object of this.ventBlockObjects) {
      const block = object.userData.block as VentBlock;
      const touched =
        point !== null &&
        Math.abs(block.y - point.y) < 0.05 &&
        point.x + 0.45 >= block.minX &&
        point.x - 0.45 <= block.maxX &&
        point.z + 0.45 >= block.minZ &&
        point.z - 0.45 <= block.maxZ;
      // Swings up fast to open, and drops shut faster still.
      const target = touched ? VENT_PANEL_OPEN : 0;
      const rate = touched ? 26 : 22;

      object.rotation.z +=
        (target - object.rotation.z) * (1 - Math.exp(-rate * dt));
    }
  }

  /** Swings every hatch panel toward its open or shut angle. */
  private updateHatches(dt: number): void {
    for (const hatch of ARENA_LAYOUT.hatches) {
      const panel = this.arena.group.getObjectByName(`hatch:${hatch.id}`);

      if (panel) {
        const target = (panel.userData.target as number | undefined) ?? 0;
        const slide = panel.userData.slide as
          | {
              baseY: number;
              baseZ: number;
              distance: number;
              restY: number;
              hump: number;
              progress: number;
            }
          | undefined;

        if (slide) {
          // Slides at a steady pace and eases at both ends: it rises off the
          // opening, crosses the curb and settles on the roof.
          const step = dt / SLIDE_SECONDS;

          slide.progress +=
            Math.sign(target - slide.progress) *
            Math.min(step, Math.abs(target - slide.progress));

          const ease = (t: number): number => t * t * (3 - 2 * t);
          const clamp01 = (t: number): number => Math.min(Math.max(t, 0), 1);
          const lift = ease(clamp01(slide.progress * 2.5));
          const along = ease(clamp01((slide.progress - 0.2) / 0.8));

          panel.position.z = slide.baseZ - slide.distance * along;
          panel.position.y =
            slide.baseY +
            (slide.restY - slide.baseY) * lift +
            slide.hump * Math.sin(Math.PI * along);

          continue;
        }

        panel.rotation.z +=
          (target - panel.rotation.z) * (1 - Math.exp(-9 * dt));
      }
    }
  }

  private updateThrowStance(dt: number): void {
    if (
      this.player.isClimbing ||
      this.player.isVaulting ||
      this.player.isInVent
    ) {
      // Both hands are on the ladder (or the obstacle being vaulted).
      this.input.consumeAttack();
      this.punchClick = false;

      return;
    }

    const click = this.input.consumeAttack();
    const armBusy =
      this.punchTimeLeft > 0 ||
      this.runPunchTimeLeft > 0 ||
      this.flyPunchActive ||
      this.flyLandTimeLeft > 0 ||
      this.player.isBlocking;

    const kind = this.selectedThrowable();
    const heldType = THROWABLE_TYPE[this.throwStance.heldKind];

    this.throwStance.update(dt, {
      selected: kind !== null,
      kind: kind ?? "grenade",
      count: kind ? (this.utilities.quantityOf(THROWABLE_TYPE[kind]) ?? 0) : 0,
      heldCount: this.utilities.quantityOf(heldType) ?? 0,
      aimHeld: this.input.isMouseDown(2),
      throwPressed: click,
      armBusy,
    });

    // The click goes to a punch only when the throwable did not take it, the
    // player is not mid-aim and the dynamite is not in hand: it is carried,
    // not thrown or swung, so there is nothing to do with a click.
    this.punchClick =
      click &&
      !this.throwStance.consumedClick &&
      this.throwStance.canPunch &&
      !this.utilities.missionSelected;
  }

  /**
   * Where a throwable would leave the hand and which way it would go: from the
   * hand toward the crosshair line (so it heads for what you are looking at,
   * not parallel to it). The preview and the real throw both use this.
   */
  private computeThrow(): boolean {
    const camera = this.renderer.camera;
    // The look direction and eye are the player's, not the camera's: the third
    // person camera sits in front of the character, looking back at them.
    const eye = this.player.position;
    const aim = this.throwCameraDirection.copy(this.getAimDirection());

    if (!this.character.getThrowReleasePoint(this.throwOrigin)) {
      return false;
    }

    // An aimed throw leaves from where its line was drawn from, not from
    // where the swing has carried the hand by the release.
    let aimed = this.throwStance.isAiming;

    if (aimed) {
      this.aimedHand.remember(
        this.throwOrigin,
        eye,
        this.player.yaw,
        this.player.pitch,
      );
    } else {
      aimed = this.aimedHand.recall(
        this.throwOrigin,
        eye,
        this.player.yaw,
        this.player.pitch,
      );
    }

    // Never start behind scenery: standing right up to a wall puts the hand
    // beyond it, so the throw leaves from the last clear point on the way
    // from the eye to the hand.
    const clearToHand = this.throwWorld.clearFraction(eye, this.throwOrigin);

    if (clearToHand < 1) {
      this.throwOrigin
        .sub(eye)
        .multiplyScalar(Math.max(clearToHand - 0.05, 0))
        .add(eye);
    }

    // Never start inside the lens (first person): use a point just ahead of it.
    if (
      !this.isThirdPerson &&
      this.throwOrigin.distanceTo(camera.position) < 0.35
    ) {
      this.throwOrigin.copy(camera.position).addScaledVector(aim, 0.35);
    }

    aimThrow(aimed, eye, aim, this.throwWorld, this.throwTarget);
    this.throwDirection.subVectors(this.throwTarget, this.throwOrigin);

    if (this.throwDirection.lengthSq() < 1e-6) {
      this.throwDirection.copy(aim);
    }

    this.throwDirection.normalize();

    return true;
  }

  private shadowLights: ShadowLight[] | null = null;
  private readonly shadowLamp = new THREE.Vector3();

  /**
   * The map's shadow-casting lamps (a dozen shadow passes of the whole room,
   * six of them for a point light) and the sky light's 4096 map were all
   * redrawn every frame. A lamp's shadow is only needed while its light can
   * reach what you see, so each lamp's map is redrawn only while the camera is
   * within its range (and a little past it); out of range it keeps its last
   * map. The sky light's map is redrawn every frame (it carries the moving bodies' shadows). The lights
   * stay in the scene (taking one out changes every shader: a hitch).
   */
  private updateShadowBudget(): void {
    if (!this.shadowLights) {
      const found: ShadowLight[] = [];

      this.arena.group.traverse((object) => {
        if ((object as THREE.Light).isLight && object.castShadow) {
          found.push(object as ShadowLight);
        }
      });
      this.shadowLights = found;
    }

    const eye = this.renderer.camera.position;

    for (const light of this.shadowLights) {
      const shadow = light.shadow;

      // A map that has never been drawn is drawn now, whatever the range: a
      // material that samples a shadow map nobody has made is an error on
      // every draw (a sampler type mismatch), not just a missing shadow.
      if (!shadow.map) {
        shadow.autoUpdate = true;

        continue;
      }

      // The sky light's map follows the moving bodies (a player's own shadow
      // and body shading), so it is redrawn every frame: a map redrawn only
      // every third frame made them judder.
      if (light instanceof THREE.DirectionalLight) {
        shadow.autoUpdate = true;

        continue;
      }

      const reach = light.distance * 1.5 + 3;

      // Its place in the world: a fire drum's light hangs in the drum's group
      // (its own position is only its height in the drum).
      light.getWorldPosition(this.shadowLamp);

      const near = this.shadowLamp.distanceToSquared(eye) <= reach * reach;

      // A lamp whose circuit is dead casts nothing: no map to redraw.
      const powered = light.color.r + light.color.g + light.color.b > 0.02;

      shadow.autoUpdate = near && powered;
    }
  }

  /** A lit Molotov in hand lights what is round it, flickering with the flame. */
  private updateFlameLight(): void {
    if (!this.character.getHeldFlame(this.flamePosition)) {
      this.flameLight.intensity = 0;
      this.arena.setHeldLight(null, 0);

      return;
    }

    const t = performance.now() / 1000;
    const flicker = 0.8 + 0.15 * Math.sin(t * 31) + 0.08 * Math.sin(t * 53);

    // Held out a little from the flame, so the hands near it are warmed, not blown out.
    this.flameLight.position.copy(this.flamePosition);
    this.flameLight.position.y += 0.35;
    this.flameLight.decay = dynamicDecayAt(
      this.flameLight.position.x,
      this.flameLight.position.y,
      this.flameLight.position.z,
    );
    this.flameLight.intensity = 0.5 * flicker;
    // The rain shows in it too, as it does in the lamps' light.
    this.arena.setHeldLight(this.flameLight.position, 0.5 * flicker);
  }

  /** The blast's flash: a hard white-orange spike that dies away quickly. */
  private updateBlastLight(dt: number): void {
    if (this.blastAge > 1.1) {
      this.blastLight.intensity = 0;

      return;
    }

    this.blastAge += dt;

    const rise = Math.min(this.blastAge / 0.04, 1);
    const fall = Math.exp(-this.blastAge * 5.5);

    this.blastLight.intensity = 260 * rise * fall;
    // From near-white at the flash to a deep orange as it dies.
    this.blastLight.color.setRGB(
      1,
      0.78 - 0.3 * Math.min(this.blastAge, 1),
      0.5 - 0.35 * Math.min(this.blastAge, 1),
    );
  }

  /** Every fire burning lights what is round it: the nearest few get real lights. */
  private updateFireLights(): void {
    const t = performance.now() / 1000;
    const eye = this.player.position;
    const burning = this.fires.zones
      .map((zone) => ({
        zone,
        strength: fireIntensity(fireAge(zone)),
        distance: zone.position.distanceTo(eye),
      }))
      .filter((f) => f.strength > 0)
      .sort((a, b) => a.distance - b.distance);

    this.fireGlow.length = 0;

    this.fireLights.forEach((light, i) => {
      const fire = burning[i];

      if (!fire) {
        // Out: it eases to nothing, never a step.
        light.intensity *= 0.82;

        if (light.intensity < 0.05) {
          light.intensity = 0;
        }

        return;
      }

      const flicker =
        0.82 +
        0.14 * Math.sin(t * 17 + fire.zone.seed * 9) +
        0.08 * Math.sin(t * 41 + fire.zone.seed * 5);

      // The light grows and shrinks with the fire: its reach follows the
      // burning radius, and it sinks as the tongues die back.
      const radius = zoneRadius(fire.zone);

      light.position.copy(fire.zone.position);
      light.position.y += 0.4 + 0.5 * fire.strength;
      light.decay = dynamicDecayAt(
        light.position.x,
        light.position.y,
        light.position.z,
      );
      light.distance = 3 + radius * 3.2;
      // (Eased toward its value: a light handed from one fire to another, or
      // a fire put out, never steps.)
      const wanted = 26 * fire.strength * flicker * (0.4 + 0.6 * (radius / 3));

      light.intensity += (wanted - light.intensity) * 0.35;
      this.fireGlow.push({
        position: light.position,
        strength: 0.9 * fire.strength * flicker,
      });
    });

    // The rain shows in the fires' light as it does in the lamps'.
    this.arena.setFireLights(this.fireGlow);
  }

  private updateThrowables(dt: number): void {
    // The throw: the item leaves the hand at the release point of the animation.
    if (this.throwStance.consumeRelease() && this.computeThrow()) {
      const kind = this.throwStance.heldKind;
      const type = THROWABLE_TYPE[kind];

      // Spent when it actually leaves the hand, never when aiming starts, and
      // never below zero: an empty inventory does not throw.
      // (The dynamite is carried, never thrown: the stance never releases it.)
      if (kind !== "dynamite" && this.utilities.remove(type)) {
        this.projectiles.throwProjectile(
          kind,
          this.playerCombatant.id,
          this.throwOrigin,
          this.throwDirection,
        );

        // Out of them: back to fists.
        if (
          (this.utilities.quantityOf(type) ?? 0) <= 0 &&
          this.utilities.selected === type
        ) {
          this.utilities.select("FISTS");
        }
      }
    }

    // (Once neither aimed nor on its way, the next throw is a fresh one.)
    if (
      !this.throwStance.isAiming &&
      this.throwStance.state !== "THROW_THROWING"
    ) {
      this.aimedHand.forget();
    }

    // The aim line (local only), from the same numbers the
    // throw uses.
    if (
      this.throwStance.isAiming &&
      this.throwStance.heldKind !== "dynamite" &&
      this.computeThrow()
    ) {
      traceThrowPath(
        this.throwOrigin,
        this.throwDirection,
        this.throwWorld,
        this.throwPreview.path,
        1,
        PROFILES[this.throwStance.heldKind],
      );
      this.throwPreview.show(this.renderer.camera);
    } else if (this.throwPreview.isVisible) {
      this.throwPreview.hide();
    }

    // The crosshair gives way to the aim line while aiming a throwable; a
    // quick throw (no right click) keeps it, since that is what it follows.
    const aimingThrow =
      this.throwStance.isAiming ||
      (this.throwStance.state === "THROW_THROWING" &&
        this.input.isMouseDown(2));

    this.crosshair ??= document.querySelector<HTMLElement>(".crosshair");

    if (this.crosshair) {
      // (It is hidden under the tactical map too: the map is a glance, not a
      // sight.)
      this.crosshair.style.visibility =
        aimingThrow || this.tacticalMap.isOpen ? "hidden" : "";
    }

    this.thrownView.update(this.renderer.camera.position);
    this.fireView.update(this.fires.zones, performance.now() / 1000);
    this.fuelSpillView.update((id) => this.fuelHazard.stateOf(id));
    this.explosionView.update(dt);
    this.smokeView.update(this.renderer.camera, performance.now() / 1000);
    this.updateSmokeOverlay();
  }

  /** The screen greys out as the camera goes into smoke (thick smoke hides almost everything). */
  private updateSmokeOverlay(): void {
    if (!this.smokeOverlay) {
      if (this.smoke.clouds.length === 0) {
        return;
      }

      this.smokeOverlay = document.createElement("div");
      this.smokeOverlay.className = "smoke-overlay";
      this.smokeOverlay.setAttribute("aria-hidden", "true");
      document.body.appendChild(this.smokeOverlay);
    }

    const inside = this.smokeView.interior(this.renderer.camera);

    this.smokeOverlay.style.opacity = String(Math.min(inside * 0.9, 0.88));
  }

  private updatePunchState(dt: number): void {
    // The click was read in updateThrowStance: a throw click is not a punch.
    const attackClick = this.punchClick;
    const grounded = this.player.isGrounded;
    const sprintingForward =
      this.player.isSprinting && this.input.isPressed("KeyW");

    // Build-up for heavy attacks: time spent sprinting forward on the ground.
    // It holds while airborne (so a sprint jump keeps its build-up) and drops
    // as soon as the sprint stops.
    if (grounded) {
      this.sprintBuildTime = sprintingForward ? this.sprintBuildTime + dt : 0;
    }

    const builtUp = this.sprintBuildTime >= this.heavyBuildUpSeconds;

    // Sprint-jump -> one flying punch on the first click in the air; every
    // other click while airborne is ignored.
    if (this.wasGrounded && !grounded) {
      // Sprint-jump = heavy; jumping while walking/strafing = light version.
      this.jumpPunchReady = sprintingForward || this.isMovementInputActive();
      // Heavy only with a built-up sprint; otherwise the light version.
      this.flyPunchLight = !(sprintingForward && builtUp);
      this.flyPunchUsed = false;
    }
    this.wasGrounded = grounded;

    this.flyLandTimeLeft = Math.max(0, this.flyLandTimeLeft - dt);

    if (!grounded || this.player.isCrouching) {
      this.flyLandTimeLeft = 0;
    }

    let landingClick = attackClick;

    if (this.flyLandTimeLeft > 0 && attackClick) {
      const elapsed = this.flyLandDuration - this.flyLandTimeLeft;
      const ignoreFor = this.flyPunchLight
        ? this.flyLandIgnoreClicksTime * 0.5
        : this.flyLandIgnoreClicksTime;

      if (elapsed < ignoreFor) {
        landingClick = false;
      } else {
        // Spamming again once the impact has settled breaks out of the landing.
        this.flyLandTimeLeft = 0;
      }
    }

    if (!grounded) {
      if (attackClick && this.jumpPunchReady && !this.flyPunchUsed) {
        this.flyPunchUsed = true;
        this.flyPunchActive = true;
        this.character.startFlyingPunch(this.flyPunchLight);
        this.combat.startAttack(
          "player",
          this.flyPunchLight ? "flying-light-punch" : "flying-heavy-punch",
          "right",
        );
      }
      this.punchBufferLeft = 0;
    } else {
      if (this.flyPunchActive) {
        // Landed: spamming now continues with the normal combo (left hook first).
        this.flyPunchActive = false;
        this.combat.cancelAttack("player");
        this.character.setFlyLandLight(this.flyPunchLight);
        this.flyLandDuration = this.character.flyLandDuration;
        this.flyLandTimeLeft = this.flyLandDuration;
        this.comboTimeLeft = this.flyLandDuration + this.comboGraceTime;
        landingClick = false;
      }
      this.jumpPunchReady = false;

      // Clicks are ignored while holding a block (standing still).
      const blocking = this.player.isBlocking;

      if (landingClick && !blocking) {
        this.punchBufferLeft = this.punchBufferTime;
      }
    }

    // The heavy running punch always plays out in full: clicks during it are dropped.
    if (this.runPunchTimeLeft > 0) {
      this.punchBufferLeft = 0;
    }

    const canPunch =
      grounded && !this.player.isCrouching && !this.player.isInVent;
    const duration = this.character.punchDuration;
    const runDuration = this.character.runPunchDuration;

    if (!canPunch || (this.runPunchTimeLeft > 0 && !sprintingForward)) {
      this.runPunchTimeLeft = 0;
    }

    // A cancelled punch (jump, crouch, sprint released) can no longer hit.
    if (
      this.runPunchTimeLeft <= 0 &&
      this.combat.getAttackId("player") === "heavy-run-punch"
    ) {
      this.combat.cancelAttack("player");
    }

    if (!canPunch) {
      if (!this.flyPunchActive) {
        this.combat.cancelAttack("player");
      }

      this.punchTimeLeft = 0;
      this.punchBufferLeft = 0;
      this.comboTimeLeft = 0;
      if (!this.flyPunchActive) {
        this.character.resetPunchCombo();
      }
    } else if (
      this.punchBufferLeft > 0 &&
      sprintingForward &&
      builtUp &&
      runDuration > 0 &&
      this.punchTimeLeft <= 0 &&
      this.runPunchTimeLeft <= 0 &&
      this.comboTimeLeft <= 0
    ) {
      // First click of a sprint: one heavy right-hand punch, then keep running.
      this.character.startRunPunch();
      this.combat.startAttack("player", "heavy-run-punch", "right");
      this.runPunchTimeLeft = runDuration;
      this.punchBufferLeft = 0;
      this.comboTimeLeft = runDuration + this.comboGraceTime;
    } else if (
      this.punchBufferLeft > 0 &&
      this.punchTimeLeft <= duration * 0.35 &&
      this.runPunchTimeLeft <= 0
    ) {
      // Clicks after the heavy punch has finished: normal alternating combo.
      this.character.startPunch();
      this.combat.startAttack(
        "player",
        "light-punch",
        this.character.lastPunchWasLeft ? "left" : "right",
      );
      this.punchTimeLeft = duration;
      this.runPunchTimeLeft = 0;
      this.punchBufferLeft = 0;
      this.comboTimeLeft = duration + this.comboGraceTime;
    } else {
      this.punchTimeLeft = Math.max(0, this.punchTimeLeft - dt);
      this.runPunchTimeLeft = Math.max(0, this.runPunchTimeLeft - dt);
      this.punchBufferLeft = Math.max(0, this.punchBufferLeft - dt);
      if (this.comboTimeLeft > 0) {
        this.comboTimeLeft -= dt;
        if (this.comboTimeLeft <= 0) {
          this.character.resetPunchCombo();
        }
      }
    }

    this.player.isPunching = this.punchTimeLeft > 0 || this.flyLandTimeLeft > 0;
    this.player.punchSpeedFactor =
      this.flyLandTimeLeft > 0
        ? this.flyPunchLight
          ? 0.55
          : 0.2
        : this.isThirdPerson
          ? 0.8
          : 0.3;
  }

  // ============================================================
  // CHARACTER MOVEMENT STATE
  // ============================================================
  //
  // Priority:
  //
  // 1. Jump
  // 2. Crouch (hold C), crouch walk forward / backwards
  // 3. Punch
  // 4. Strafe left
  // 5. Strafe right
  // 6. Walk / run / backwards
  // 7. Idle
  //
  // ============================================================

  private getCharacterMovementState(): CharacterMovementState {
    /**
     * --------------------------------------------------------
     * JUMP
     * --------------------------------------------------------
     *
     * Jump has highest priority.
     *
     * We use the REAL physics state from Player.
     *
     * No Y-position guessing.
     */
    // On a ladder: stepping while climbing, still when holding on.
    if (this.player.isClimbing) {
      return this.input.isPressed("KeyW") || this.input.isPressed("KeyS")
        ? "walk"
        : "idle";
    }

    if (!this.player.isGrounded) {
      return "jump";
    }

    // Hauling the chain: feet planted, whatever keys are down.
    if (this.chainHeld) {
      return "idle";
    }

    /**
     * --------------------------------------------------------
     * CROUCH
     * --------------------------------------------------------
     *
     * Plays for as long as C is held, unless Space was pressed
     * to stand up (see updateCrouchState). Moves slower while crouched.
     */

    if (this.isCrouching()) {
      // W/S net input picks the crouch walk; otherwise A/D pick the crouch strafe.
      const crouchForward =
        (this.input.isPressed("KeyW") ? 1 : 0) -
        (this.input.isPressed("KeyS") ? 1 : 0);

      if (crouchForward > 0) {
        return "crouchWalk";
      }

      if (crouchForward < 0) {
        return "crouchWalkBackwards";
      }

      const crouchSide =
        (this.input.isPressed("KeyA") ? 1 : 0) -
        (this.input.isPressed("KeyD") ? 1 : 0);

      if (crouchSide > 0) {
        return "crouchStrafeLeft";
      }

      if (crouchSide < 0) {
        return "crouchStrafeRight";
      }

      return "crouch";
    }

    /**
     * --------------------------------------------------------
     * PUNCH
     * --------------------------------------------------------
     */

    // Idle block: hold F while standing still.
    if (
      this.isBlockHeld() &&
      this.flyLandTimeLeft <= 0 &&
      this.punchTimeLeft <= 0 &&
      this.runPunchTimeLeft <= 0 &&
      !this.isMovementInputActive()
    ) {
      return "block";
    }

    // Heavy landing after a flying punch.
    if (this.flyLandTimeLeft > 0) {
      return "flyLand";
    }

    // Standing punches use the full-body clip. In third person, a moving punch
    // only drives the upper body so the legs keep their locomotion cycle. In
    // first person the camera rides the head bone, so the steady full-body
    // clip is kept to avoid walk-bob jitter.
    if (
      this.punchTimeLeft > 0 &&
      (!this.isThirdPerson || !this.isMovementInputActive())
    ) {
      return "punch";
    }

    if (this.runPunchTimeLeft > 0) {
      return "runPunch";
    }

    /**
     * --------------------------------------------------------
     * STRAFE LEFT
     * --------------------------------------------------------
     */

    // Diagonal movement (W/S together with A/D) uses the walk/run animations,
    // with the body turned toward the direction of travel; only pure sideways
    // movement plays a strafe.
    const straightAhead =
      (this.input.isPressed("KeyW") ? 1 : 0) -
      (this.input.isPressed("KeyS") ? 1 : 0);

    if (straightAhead === 0 && this.input.isPressed("KeyA")) {
      return "strafeLeft";
    }

    /**
     * --------------------------------------------------------
     * STRAFE RIGHT
     * --------------------------------------------------------
     */

    if (straightAhead === 0 && this.input.isPressed("KeyD")) {
      return "strafeRight";
    }

    /**
     * --------------------------------------------------------
     * WALK / RUN / BACKWARDS
     * --------------------------------------------------------
     *
     * W = forward walk (Shift + W = run)
     * S = backward walk (Shift + S = backward run)
     *
     * Matches Player movement: W and S together cancel out.
     */
    const forwardInput =
      (this.input.isPressed("KeyW") ? 1 : 0) -
      (this.input.isPressed("KeyS") ? 1 : 0);

    if (forwardInput > 0) {
      // Holding Shift (sprint) turns the forward walk into a run.
      return this.player.isSprinting ? "run" : "walk";
    }

    if (forwardInput < 0) {
      return this.player.isSprinting ? "runBackwards" : "walkBackwards";
    }

    /**
     * --------------------------------------------------------
     * IDLE
     * --------------------------------------------------------
     */

    return "idle";
  }

  private isMovementInputActive(): boolean {
    return (
      this.input.isPressed("KeyW") ||
      this.input.isPressed("KeyA") ||
      this.input.isPressed("KeyS") ||
      this.input.isPressed("KeyD")
    );
  }

  // ============================================================
  // COMBAT
  // ============================================================

  private updateCombat(dt: number): void {
    const f4 = this.input.isPressed("F4");
    const f6 = this.input.isPressed("F6");

    if (f4 && !this.previousF4) {
      this.combatDebug.toggle();
      this.arenaDebug.toggle();
      this.dummy.setLabelVisible(this.combatDebug.isEnabled);
    }

    if (f6 && !this.previousF6) {
      this.dummy.blockHeld = !this.dummy.blockHeld;
    }

    // F7: make the dummy turn to face you (off = it keeps its facing, so you
    // can attack it from the side and from behind).
    // F10: start a new round (everyone is re-assigned a random spawn point).
    const f10 = this.input.isPressed("F10");

    if (f10 && !this.previousF10) {
      this.startRound();
    }

    this.previousF10 = f10;

    const f7 = this.input.isPressed("F7");

    if (f7 && !this.previousF7) {
      this.dummy.trackPlayer = !this.dummy.trackPlayer;
    }

    this.previousF7 = f7;

    // F8: crouch the dummy (a crouched guard also protects the legs).
    const f8 = this.input.isPressed("F8");

    if (f8 && !this.previousF8) {
      this.dummy.crouched = !this.dummy.crouched;
    }

    this.previousF8 = f8;

    // F9: the dummy looks up (its guard aims up with it).
    const f9 = this.input.isPressed("F9");

    if (f9 && !this.previousF9) {
      this.dummy.lookUp = !this.dummy.lookUp;
    }

    this.previousF9 = f9;

    this.previousF4 = f4;
    this.previousF6 = f6;

    this.characterFeet.set(
      this.player.position.x,
      this.player.position.y - this.player.eyeHeight,
      this.player.position.z,
    );

    this.dummy.update(dt, this.characterFeet);
    this.playerRig.refresh();

    this.updatePunchReach();

    this.combat.update(dt);
    this.projectiles.update(dt);
    this.fires.update(dt);
    this.fuelHazard.update();
    this.breach.update(dt);
    this.smoke.update(dt);
    this.combatDebug.update(this.combat);
  }

  /**
   * Straighten the striking arm as the attack goes live (eases in over the
   * last part of the startup, holds through the active window, relaxes during
   * recovery).
   */
  private updatePunchReach(): void {
    const attack = this.combat.getAttack("player");

    if (!attack) {
      this.character.setPunchReach("right", 0);

      return;
    }

    const { startup, active, recovery } = attack.definition;
    const t = attack.elapsed;
    const smooth = (x: number): number => {
      const c = THREE.MathUtils.clamp(x, 0, 1);

      return c * c * (3 - 2 * c);
    };

    // The arm stays as authored while the punch is being loaded (bent, drawn
    // back) and only straightens/aims during the last part of the startup.
    const amount =
      t < startup
        ? smooth((t - startup * 0.6) / (startup * 0.4))
        : t < startup + active
          ? 1
          : 1 - smooth((t - startup - active) / recovery);

    this.character.setPunchReach(attack.hand, amount);
  }

  private readonly aimDirection = new THREE.Vector3();
  private readonly playerFeet = new THREE.Vector3();

  private getPlayerFeet(): THREE.Vector3 {
    return this.playerFeet.set(
      this.player.position.x,
      this.player.position.y - this.player.eyeHeight,
      this.player.position.z,
    );
  }
  private readonly pitchLimitEuler = new THREE.Euler();
  private readonly pitchLimitGroupQuat = new THREE.Quaternion();

  /**
   * The head pitches with your look direction, which swings an eye point fixed
   * in the head frame down toward the chest when you look straight down (and
   * the camera ends up inside the body). The camera therefore only follows a
   * few degrees of that pitch; yaw and roll still follow the head.
   */
  private limitHeadPitch(headQuat: THREE.Quaternion): void {
    const limit = 0.3;

    this.character.group.getWorldQuaternion(this.pitchLimitGroupQuat);

    // Head orientation in the character's own frame; x is pitch there.
    headQuat.premultiply(this.pitchLimitGroupQuat.clone().invert());
    this.pitchLimitEuler.setFromQuaternion(headQuat, "YXZ");
    this.pitchLimitEuler.x = THREE.MathUtils.clamp(
      this.pitchLimitEuler.x,
      -limit,
      limit,
    );
    headQuat.setFromEuler(this.pitchLimitEuler);
    headQuat.premultiply(this.pitchLimitGroupQuat);
  }

  /** Unit vector from the camera through the crosshair. */
  private getAimDirection(): THREE.Vector3 {
    const { yaw, pitch } = this.player;
    const horizontal = Math.cos(pitch);

    return this.aimDirection.set(
      -Math.sin(yaw) * horizontal,
      Math.sin(pitch),
      -Math.cos(yaw) * horizontal,
    );
  }

  private readonly armBodyShape = createCapsule();

  /**
   * How much of the line from `from` to `to` an arm can travel before it meets
   * something: cover, walls and platforms, or another fighter's body. Used so
   * fists stop at contact instead of passing through.
   */
  private armClearFraction(from: THREE.Vector3, to: THREE.Vector3): number {
    let fraction = this.collision.segmentClearFraction(
      from.x,
      from.y,
      from.z,
      to.x,
      to.y,
      to.z,
    );

    for (const other of this.combat.getCombatants()) {
      if (other === this.playerCombatant || other.isDead()) {
        continue;
      }

      for (const hurtbox of other.getHurtboxes()) {
        if (!hurtbox.getShape(this.armBodyShape)) {
          continue;
        }

        const entry = segmentCapsuleEntry(from, to, this.armBodyShape);

        // (A shoulder already inside the other body's shape, standing against
        // it, gives 0: the arm does not fold to a stub for that. The fist stops
        // at a body it is coming up to, not at one it is already touching.)
        if (entry !== null && Number.isFinite(entry) && entry > 0) {
          fraction = Math.min(fraction, entry);
        }
      }
    }

    return fraction;
  }

  /**
   * Starts a round: every active fighter (the player and the dummy for now)
   * is given its own randomly chosen spawn point, full health and a clean
   * state. Free-for-all: nothing about a fighter decides where it starts.
   */
  private startRound(): void {
    // The Armory's shutter is down again. The hatch is not reset: once opened it
    // stays open for the whole session.
    this.armoryShutter.reset();
    this.shutterCrush.reset();
    this.electricHazard.reset();

    // The stash is full again (and the mission starts over): the dynamite
    // goes back on its table, so it is no longer carried (the wheel locks it).
    this.objectives.reset();
    this.utilities.remove(
      "DYNAMITE",
      this.utilities.quantityOf("DYNAMITE") ?? 0,
    );

    for (const [id, state] of this.pickupState) {
      if (id.startsWith("armory-")) {
        state.readyAt = 0;
        state.mesh.visible = true;
      }
    }

    // New places for the mission's containers, and new holders.
    this.startMatchContainers();

    this.chainHeld = false;
    this.syncArmory();

    this.restoreSlab();
    this.restorePower();

    // Every roof hatch is shut again for a new round.
    // (The Armory's vent hatch is not: once lifted it stays up.)
    for (const id of [...this.openHatches]) {
      // (A vent's hinged grille stays up for the session; a sliding cover
      // goes back to its start, shut, with the round.)
      if (!isVentHatchId(id) || isSlideHatch(id)) {
        this.setHatchOpen(id, false);
      }
    }

    const spawns = assignSpawns(["player", "dummy"], {
      previous: this.lastSpawns,
    });

    this.lastSpawns = Object.fromEntries(
      Object.entries(spawns).map(([id, point]) => [id, point.id]),
    );

    const own = spawns.player;
    const foe = spawns.dummy;

    this.combat.cancelAttack("player");
    this.projectiles.clear();
    this.fires.clear();
    this.fuelHazard.reset();
    this.resetRuinsExit();
    this.smoke.clear();
    this.throwStance.reset();
    this.playerCombatant.health.reset();

    this.player.teleport(own.x, own.y, own.z);
    this.input.yaw = own.yaw;
    this.input.pitch = -0.1;

    // The dummy faces the way its spawn point faces (its yaw convention is the
    // opposite of the camera's).
    this.dummy.startRound(
      new THREE.Vector3(foe.x, foe.y, foe.z),
      foe.yaw + Math.PI,
    );
  }

  /** The dummy is solid: the player can't walk through it. */
  private resolveDummyCollision(): void {
    const dummyPosition = this.dummy.getPosition();
    const minimumDistance = 0.55;

    // Standing on a platform above (or below) the dummy is not touching it.
    const feetY = this.player.position.y - this.player.eyeHeight;

    if (Math.abs(feetY - dummyPosition.y) > 1) {
      return;
    }

    const dx = this.player.position.x - dummyPosition.x;
    const dz = this.player.position.z - dummyPosition.z;
    const distance = Math.hypot(dx, dz);

    if (distance >= minimumDistance) {
      return;
    }

    if (distance < 1e-4) {
      this.player.position.z += minimumDistance;

      return;
    }

    const push = (minimumDistance - distance) / distance;

    this.player.position.x += dx * push;
    this.player.position.z += dz * push;

    // Being shoved must never put the player inside cover or a wall.
    const free = this.collision.pushOut(
      this.player.position.x,
      this.player.position.z,
      feetY,
    );

    this.player.position.x = free.x;
    this.player.position.z = free.z;
  }

  // ============================================================
  // CAMERA TOGGLE
  // ============================================================

  private updateCameraToggle(): void {
    const f3Pressed = this.input.isPressed("F3");

    /**
     * Toggle only when F3 changes
     * from released -> pressed.
     */
    if (f3Pressed && !this.previousF3) {
      this.isThirdPerson = !this.isThirdPerson;
    }

    this.previousF3 = f3Pressed;
  }

  // ============================================================
  // CHARACTER PRESENTATION
  // ============================================================

  private updatePresentation(): void {
    /**
     * The complete character is always visible.
     */
    this.character.group.visible = true;
  }

  // ============================================================
  // CHARACTER TRANSFORM
  // ============================================================

  private updateCharacterTransform(): void {
    /**
     * Player position represents the eyes.
     *
     * Character position represents the feet.
     *
     * Therefore:
     *
     *     feetY = eyeY - eyeHeight
     */
    this.characterFeet.set(
      this.player.position.x,

      this.player.position.y - this.player.eyeHeight - this.player.stepLag,

      this.player.position.z,
    );

    /**
     * Keep the character upright.
     *
     * Only rotate around Y.
     */
    this.character.setTransform(
      this.characterFeet,
      this.player.yaw + Math.PI + this.bodyYawOffset,
    );
  }

  // ============================================================
  // CAMERA
  // ============================================================

  /**
   * The camera never enters a wall, platform or block that is taller than it
   * is, so you can't see the inside of scenery (or through it).
   */
  private keepCameraOutOfScenery(position: THREE.Vector3, margin = 0.15): void {
    // In the vents the tunnel walls are the bounds; the solid block of the upper
    // floor around an upper tunnel must not push the camera out of it.
    if (this.player.isInVent) {
      return;
    }

    const free = this.collision.pushOut(
      position.x,
      position.z,
      0,
      margin,
      position.y - 0.05,
      // Only what is at the camera's height gets in its way, not a roof above.
      position.y + 0.1,
    );

    position.x = free.x;
    position.z = free.z;
  }

  /** Underground the camera stays under the floor slab (so it never pokes out of the vent). */
  private keepUndergroundCameraBelowFloor(position: THREE.Vector3): void {
    if (this.player.isUnderground) {
      const net = this.player.ventNetwork;

      if (net) {
        position.y = Math.min(
          Math.max(position.y, ventFloorY(net) + 0.2),
          ventCeilingY(net) - 0.15,
        );

        // Never outside the tunnel, the same on both sides: the camera is slid
        // sideways into the nearest tunnel (15 cm off its walls) and stays in the
        // head. (It is not pulled back toward the body: that put the camera
        // inside the torso and the legs.)
        let bestX = position.x;
        let bestZ = position.z;
        let bestD = Infinity;

        for (const tun of net.tunnels) {
          const x = Math.min(
            Math.max(position.x, tun.minX + 0.15),
            tun.maxX - 0.15,
          );
          const z = Math.min(
            Math.max(position.z, tun.minZ + 0.15),
            tun.maxZ - 0.15,
          );
          const d = Math.hypot(x - position.x, z - position.z);

          if (d < bestD) {
            bestD = d;
            bestX = x;
            bestZ = z;
          }
        }

        position.x = bestX;
        position.z = bestZ;
      }
    }
  }

  private updateCamera(): void {
    this.updatePresentation();

    if (this.isThirdPerson) {
      this.character.clipBodyBehindEye(null, 0);
      this.updateThirdPersonCamera();
      this.applyShake();

      return;
    }

    this.updateFirstPersonCamera();
    // (The collar and shoulder never show in the corner of the view.)
    this.character.clipBodyBehindEye(
      this.renderer.camera.position,
      this.player.yaw,
    );
    this.applyShake();
  }

  // ============================================================
  // FIRST PERSON CAMERA
  // ============================================================

  private updateFirstPersonCamera(): void {
    const head = this.findHeadBone();

    // Player forward direction (horizontal).
    this.playerForward.set(
      -Math.sin(this.player.yaw),

      0,

      -Math.cos(this.player.yaw),
    );

    this.playerForward.normalize();

    if (head) {
      // Make sure all skeleton transforms are current before reading the head.
      this.character.group.updateMatrixWorld(true);

      head.getWorldPosition(this.headWorldPosition);
      head.getWorldQuaternion(this.cameraHeadQuat);
      this.limitHeadPitch(this.cameraHeadQuat);

      // Eye point: slightly forward of and below the head bone. It is stored
      // in the head's own frame, so however the head leans, twists or pitches
      // during punches, the camera stays in front of the face.
      if (!this.headLocalEye) {
        const punching =
          this.punchTimeLeft > 0 ||
          this.runPunchTimeLeft > 0 ||
          this.flyPunchActive;

        // Calibrate once, from a neutral (non-punching) pose.
        if (!punching) {
          this.headLocalEye = this.cameraOffsetDirection
            .copy(this.playerForward)
            .multiplyScalar(this.firstPersonForwardOffset)
            .addScaledVector(this.cameraUp, -this.firstPersonHeadDownOffset)
            .applyQuaternion(
              this.cameraHipsQuat.copy(this.cameraHeadQuat).invert(),
            )
            .clone();
        }
      }

      this.firstPersonCameraPosition.copy(this.headWorldPosition);

      if (this.headLocalEye) {
        this.firstPersonCameraPosition.add(
          this.cameraOffsetDirection
            .copy(this.headLocalEye)
            .applyQuaternion(this.cameraHeadQuat),
        );
      } else {
        this.firstPersonCameraPosition.y -= this.firstPersonHeadDownOffset;
        this.firstPersonCameraPosition.addScaledVector(
          this.playerForward,
          this.firstPersonForwardOffset,
        );
      }

      // Small extra margin while looking up, where the forehead/brow sweeps
      // closest to the camera.
      this.firstPersonCameraPosition.addScaledVector(
        this.playerForward,
        0.05 * THREE.MathUtils.clamp(this.player.pitch / 1.0, 0, 1),
      );

      // A running or airborne punch pitches the head and chest forward and the
      // chin comes up toward the camera: ease the eye out while one is in
      // progress (and back in after it).
      const leaning =
        this.runPunchTimeLeft > 0 ||
        this.flyPunchActive ||
        (this.punchTimeLeft > 0 && !this.player.isGrounded);

      this.punchCameraMargin +=
        ((leaning ? this.leaningPunchMargin : 0) - this.punchCameraMargin) *
        0.3;
      this.firstPersonCameraPosition.addScaledVector(
        this.playerForward,
        this.punchCameraMargin,
      );

      // Looking down tips the head forward and the forehead sweeps toward the
      // camera, so move the eye out a little as the pitch increases.
      this.firstPersonCameraPosition.addScaledVector(
        this.playerForward,
        0.1 * THREE.MathUtils.clamp(-Math.sin(this.player.pitch), 0, 1),
      );
    } else {
      // Fallback: Polyfork normally always has a Head bone.
      this.firstPersonCameraPosition.copy(this.player.position);
    }

    // ----------------------------------------------------------
    // Apply camera position
    // ----------------------------------------------------------

    this.keepUndergroundCameraBelowFloor(this.firstPersonCameraPosition);
    // A small margin: the eye sits at the front of the head, and a wide one
    // pushes it back into the head when looking down against a wall.
    this.keepCameraOutOfScenery(this.firstPersonCameraPosition, 0.05);
    this.renderer.camera.position.copy(this.firstPersonCameraPosition);
    this.character.aimEye = this.firstPersonCameraPosition;

    // ----------------------------------------------------------
    // Apply FPS look
    // ----------------------------------------------------------

    this.renderer.camera.rotation.set(
      this.player.pitch,
      this.player.yaw,
      0,
      "YXZ",
    );
  }

  // ============================================================
  // FIND HEAD BONE
  // ============================================================

  private findHeadBone(): THREE.Bone | null {
    if (!this.character.isLoaded || this.headBoneSearched) {
      return this.headBone;
    }

    this.headBoneSearched = true;

    this.character.group.traverse((object) => {
      if (this.headBone) {
        return;
      }

      if (
        object.name.toLowerCase() === "head" &&
        (object instanceof THREE.Bone || object.type === "Bone")
      ) {
        this.headBone = object as THREE.Bone;
      }
    });

    if (!this.headBone) {
      console.warn(
        "Game: Head bone not found; using player position for FPP camera.",
      );
    }

    return this.headBone;
  }

  // ============================================================
  // THIRD PERSON CAMERA
  // ============================================================

  private updateThirdPersonCamera(): void {
    this.character.aimEye = null;

    // ----------------------------------------------------------
    // Character feet
    // ----------------------------------------------------------

    this.characterFeet.set(
      this.player.position.x,

      this.player.position.y - this.player.eyeHeight - this.player.stepLag,

      this.player.position.z,
    );

    // ----------------------------------------------------------
    // Player forward
    // ----------------------------------------------------------

    this.playerForward.set(
      -Math.sin(this.player.yaw),

      0,

      -Math.cos(this.player.yaw),
    );

    this.playerForward.normalize();

    // ----------------------------------------------------------
    // Start at character feet
    // ----------------------------------------------------------

    this.thirdPersonCameraPosition.copy(this.characterFeet);

    // ----------------------------------------------------------
    // Raise camera
    // ----------------------------------------------------------

    this.thirdPersonCameraPosition.y += this.thirdPersonHeight;

    // ----------------------------------------------------------
    // Put camera in front of character
    // ----------------------------------------------------------

    // On a ladder the wall is straight ahead, so the camera goes to the other
    // side: behind the climber, looking at their back.
    this.thirdPersonCameraPosition.addScaledVector(
      this.playerForward,
      this.player.isClimbing
        ? -this.thirdPersonDistance
        : this.thirdPersonDistance,
    );

    // ----------------------------------------------------------
    // Apply camera position
    // ----------------------------------------------------------

    this.keepUndergroundCameraBelowFloor(this.thirdPersonCameraPosition);
    this.keepCameraOutOfScenery(this.thirdPersonCameraPosition);
    this.renderer.camera.position.copy(this.thirdPersonCameraPosition);

    // ----------------------------------------------------------
    // Look at upper body
    // ----------------------------------------------------------

    this.thirdPersonLookTarget.copy(this.characterFeet);

    this.thirdPersonLookTarget.y += this.thirdPersonLookHeight;

    this.renderer.camera.lookAt(this.thirdPersonLookTarget);
  }

  // ============================================================
  // DISPOSE
  // ============================================================

  public dispose(): void {
    this.disposed = true;
    this.shadowCache?.dispose();
    this.pileDetail?.dispose();
    this.roomVisibility?.dispose();
    this.armoryView.dispose();
    this.tacticalMap.dispose();
    this.minimap.dispose();
    this.healthBar.dispose();
    this.equippedHud.dispose();
    this.objectivesView.dispose();
    this.perfReadout.dispose();
    this.extractionMarker.removeFromParent();
    this.hudCluster.remove();
    this.tubeGlow.dispose();
    this.chamberGlow.dispose();
    this.stopContainerSync();
    this.containerView.dispose();
    this.venomVessels.dispose();
    this.venomBreach.dispose();
    this.venomTank.dispose();
    this.facilityMarkings.dispose();
    this.searchBar?.remove();
    this.hangingTubes.dispose();
    this.junkBulbs.dispose();
    this.fuelSpillView.dispose();
    this.fuelHazard.dispose();
    this.breach.dispose();
    this.ruinsExitView.dispose();
    this.ventDrips.dispose();
    this.slabDebris.dispose();
    this.generatorView.dispose();
    this.generatorSmoke.dispose();
    this.input.dispose();

    this.thrownView.dispose();
    this.explosionView.dispose();
    this.smokeView.dispose();
    this.throwPreview.dispose();
    this.smokeOverlay?.remove();

    this.character.dispose();

    this.arena.dispose();
    this.flameLight.removeFromParent();
    this.blastLight.removeFromParent();
    this.fireLights.forEach((light) => light.removeFromParent());
    this.renderer.dispose();
  }
}
