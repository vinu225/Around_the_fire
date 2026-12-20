export type GamePhase =
  | 'lobby'
  | 'prologue'
  | 'playing'
  | 'radio_cinematic'
  | 'flare_cinematic'
  | 'helicopter_cinematic'
  | 'victory'
  | 'defeat';

export type MissionId = 'day1' | 'day2' | 'mission3' | 'mission4' | 'mission5';

export type LogKind = 'pine' | 'cedar' | 'oak';

export type ItemKind =
  | 'wood'
  | 'food'
  | 'water'
  | 'medkit'
  | 'blade'
  | 'tentKit'
  | 'battery'
  | 'flare';

export type WeatherKind = 'clear' | 'snow' | 'heavy_snow' | 'blizzard' | 'fog';

export type TransportMode = 'aws-ws' | 'local-ws' | 'tab-sync' | 'solo';

export interface Vec2 {
  x: number;
  y: number;
}

export interface PlayerInventory {
  wood: number;
  food: number;
  water: number;
  medkit: number;
  blade: boolean;
  tentKit: boolean;
  battery: boolean;
  flare: boolean;
}

export interface PlayerStats {
  logsCollected: number;
  logsStoked: number;
  foodCollected: number;
  waterCollected: number;
  missionItemsFound: number;
  gustsBlocked: number;
  wildlifeSurvived: number;
  wildlifeDefeated: number;
  teammatesRevived: number;
  itemsShared: number;
  raceWins: number;
  raceConflicts: number;
  score: number;
}

export interface PlayerState {
  id: string;
  name: string;
  color: string;
  hatColor: string;
  scarfColor: string;
  x: number;
  y: number;
  facingX: number;
  facingY: number;
  // Core survival vitals (0..100)
  health: number;
  hunger: number;
  thirst: number;
  bodyTemp: number; // 0..100 (maps visually to 30.0°C - 37.5°C)
  energy: number;
  // States
  ready: boolean;
  downed: boolean;
  hidingInTent: boolean;
  boardedHeli: boolean;
  carrying: LogKind | null; // Preserved from original mechanic for quick stoke
  shielding: boolean;
  shieldAngle: number;
  stamina: number;
  connected: boolean;
  lastSeenAt: number;
  isBot?: boolean;
  attackCooldownAt: number;
  inventory: PlayerInventory;
  stats: PlayerStats;
  lastAction?: {
    kind: 'claim' | 'conflict' | 'stoke' | 'block' | 'drop' | 'hurt' | 'heal' | 'fight' | 'item' | 'revive';
    text: string;
    at: number;
  };
}

export interface WorldItem {
  id: string;
  x: number;
  y: number;
  kind: ItemKind;
  amount: number;
  missionCritical?: boolean;
  label: string;
  spawnedAt: number;
}

export interface LogItem {
  id: string;
  x: number;
  y: number;
  kind: LogKind;
  warmthValue: number;
  angle: number;
  spawnedAt: number;
}

export interface WildlifeEntity {
  id: string;
  kind: 'wolf' | 'bear' | 'bigfoot';
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  health: number;
  maxHealth: number;
  state: 'patrol' | 'stalk' | 'attack' | 'flee';
  targetPlayerId: string | null;
  attackCooldownAt: number;
  fleeUntil: number;
  facingX: number;
}

export interface WindState {
  angle: number;
  strength: number; // 0..1
  phase: 'calm' | 'telegraph' | 'gust';
  nextChangeAt: number;
  wave: number;
  warningText: string;
}

export interface MissionObjective {
  id: string;
  label: string;
  done: boolean;
  current?: number;
  target?: number;
}

export interface MissionState {
  id: MissionId;
  title: string;
  subtitle: string;
  objectives: MissionObjective[];
  completedMissions: MissionId[];
  flareActive: boolean;
  flareFiredAt: number;
  radioEstablished: boolean;
  heliArrived: boolean;
  rescueCountdownMs: number; // 3 simulated hours mapped cleanly
  rescueMaxMs: number;
  startedAt: number;
}

export interface CampsiteStructures {
  fireBuilt: boolean;
  tentDeployed: boolean;
  tentX: number;
  tentY: number;
  radioX: number;
  radioY: number;
  radioBatteryInstalled: boolean;
  radioActive: boolean;
}

export interface GameEventLog {
  id: string;
  at: number;
  kind: 'info' | 'warn' | 'race' | 'stoke' | 'shield' | 'system' | 'wildlife' | 'mission';
  message: string;
}

export interface AwsMetrics {
  version: number;
  lastUpdatedAt: number;
  conditionalWrites: number;
  conflictCount: number;
  lazyTicksProcessed: number;
  reconnectsHandled: number;
  lastDeltaMs: number;
  roomTtlEpoch: number;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  roomCode: string;
  missionsCompleted: number;
  resourcesCollected: number;
  wildlifeSurvived: number;
  missionItemsFound: number;
  teammatesRevived: number;
  rescued: boolean;
  rescueTimeSec: number;
  recordedAt: string;
}

export interface TeamLeaderboardEntry {
  id: string;
  teamName: string;
  roomCode: string;
  teamScore: number;
  playersRescued: number;
  totalPlayers: number;
  missionsCompleted: number;
  totalResources: number;
  rescueTimeSec: number;
  recordedAt: string;
}

export interface RoomState {
  code: string;
  phase: GamePhase;
  warmth: number; // 0..100 campfire warmth
  temperatureC: number;
  durationMs: number;
  elapsedMs: number;
  /** Simulated Taipei mountain clock in minutes (0..1440, e.g. 1080 = 18:00 evening) */
  clockMinutes: number;
  day: number;
  weather: WeatherKind;
  nextWeatherAt: number;
  wave: number;
  wind: WindState;
  mission: MissionState;
  campsite: CampsiteStructures;
  players: Record<string, PlayerState>;
  logs: Record<string, LogItem>;
  items: Record<string, WorldItem>;
  wildlife: Record<string, WildlifeEntity>;
  recentKills?: {
    id: string;
    kind: 'wolf' | 'bear' | 'bigfoot';
    x: number;
    y: number;
    facingX: number;
    at: number;
  }[];
  shieldCoverage: number;
  nextLogSpawnAt: number;
  nextWildlifeCheckAt: number;
  hostId: string;
  seed: number;
  defeatReason?: string;
  events: GameEventLog[];
  metrics: AwsMetrics;
  lastBurst?: {
    id: string;
    kind: 'stoke' | 'claim' | 'conflict' | 'gust-block' | 'gust-hit' | 'wave-clear' | 'flare' | 'wildlife' | 'mission' | 'heal';
    x: number;
    y: number;
    value?: string;
    color?: string;
    at: number;
  };
}

export type ClientAction =
  | { type: 'createRoom'; playerId: string; name: string; colorIdx?: number; soloBots?: boolean }
  | { type: 'joinRoom'; code: string; playerId: string; name: string; colorIdx?: number }
  | { type: 'toggleReady'; playerId: string }
  | { type: 'startGame'; playerId: string; skipPrologue?: boolean }
  | { type: 'finishPrologue'; playerId: string }
  | { type: 'finishRadioCinematic'; playerId: string }
  | { type: 'finishFlareCinematic'; playerId: string }
  | { type: 'finishHeliCinematic'; playerId: string }
  | { type: 'restartGame'; playerId: string }
  | { type: 'move'; playerId: string; x: number; y: number; facingX?: number; facingY?: number }
  | { type: 'claimLog'; playerId: string; logId?: string }
  | { type: 'pickupItem'; playerId: string; itemId?: string }
  | { type: 'dropItem'; playerId: string; kind: ItemKind }
  | { type: 'useItem'; playerId: string; kind: 'food' | 'water' | 'medkit' | 'wood' }
  | { type: 'shareItem'; playerId: string; targetPlayerId: string; kind: ItemKind }
  | { type: 'stokeFire'; playerId: string }
  | { type: 'interact'; playerId: string } // Smart context action: pick up, stoke, deploy tent, install battery, fire flare, revive, board heli!
  | { type: 'deployTent'; playerId: string }
  | { type: 'toggleHideTent'; playerId: string }
  | { type: 'hideAdvanceHour'; playerId: string }
  | { type: 'attackWildlife'; playerId: string }
  | { type: 'revivePlayer'; playerId: string; targetPlayerId: string }
  | { type: 'setShield'; playerId: string; active: boolean; angle?: number }
  | { type: 'disconnect'; playerId: string }
  | { type: 'reconnect'; playerId: string }
  | { type: 'simulateRace'; playerId: string }
  | { type: 'triggerBlizzard'; playerId: string }
  | { type: 'spawnWolf'; playerId: string }
  | { type: 'spawnBigfoot'; playerId: string }
  | { type: 'ping'; playerId: string };

export interface ActionResult {
  state: RoomState;
  ok: boolean;
  reason?: string;
  conflict?: boolean;
}

export const WORLD_LANDMARKS = {
  camp: { x: 0, y: 0, radius: 0.65, label: 'Campsite' },
  crashSite: { x: -1.35, y: -0.35, radius: 0.52, label: 'Flight TP-204 Wreckage' },
  landingZone: { x: 0.08, y: -1.28, radius: 0.48, label: 'North Ridge Clearing (LZ)' },
  stream: { x: 1.32, y: 0.16, radius: 0.46, label: 'Frozen Stream' },
  deepForest: { x: 0.92, y: 0.96, radius: 0.55, label: 'Bear Hollow Woods' },
} as const;

export const SCORE_VALUES = {
  wood: 20,
  food: 30,
  water: 20,
  medkit: 25,
  missionItem: 100,
  wildlifeSurvived: 100,
  bigfootBoss: 500,
  missionComplete: 200,
  flareActivated: 300,
  rescueComplete: 1000,
  reviveBonus: 120,
  shareBonus: 25,
} as const;

export const LOG_META: Record<LogKind, { label: string; warmth: number; color: string; glow: string }> = {
  pine: { label: 'Pine', warmth: 14, color: '#9c633c', glow: '#f5b461' },
  cedar: { label: 'Cedar', warmth: 21, color: '#b85c38', glow: '#ff9a44' },
  oak: { label: 'Oak', warmth: 28, color: '#7a4a2a', glow: '#ffd166' },
};

export const ITEM_META: Record<
  ItemKind,
  { label: string; short: string; color: string; glow: string; mission?: boolean }
> = {
  wood: { label: 'Firewood', short: 'Wood', color: '#9c633c', glow: '#f5b461' },
  food: { label: 'Trail Ration', short: 'Food', color: '#d97706', glow: '#fcd34d' },
  water: { label: 'Spring Water', short: 'Water', color: '#0284c7', glow: '#7dd3fc' },
  medkit: { label: 'First Aid', short: 'Med', color: '#dc2626', glow: '#fca5a5' },
  blade: { label: 'Survival Blade', short: 'Blade', color: '#cbd5e1', glow: '#e2e8f0', mission: true },
  tentKit: { label: 'Survival Tent', short: 'Tent', color: '#0f766e', glow: '#5eead4', mission: true },
  battery: { label: 'Radio Battery', short: 'Battery', color: '#eab308', glow: '#fef08a', mission: true },
  flare: { label: 'Emergency Flare', short: 'Flare', color: '#ef4444', glow: '#ff6b6b', mission: true },
};

export const PLAYER_PALETTES = [
  { name: 'Crimson', coat: '#d1495b', hat: '#8f2636', scarf: '#f4d35e' },
  { name: 'Teal', coat: '#2a9d8f', hat: '#1d6f65', scarf: '#f4a261' },
  { name: 'Amber', coat: '#e07a5f', hat: '#9b4832', scarf: '#f2e8cf' },
  { name: 'Indigo', coat: '#5e60ce', hat: '#3d3f9c', scarf: '#80ed99' },
] as const;

export const RADIO_DIALOGUE: { speaker: 'PROTAGONIST' | 'RESCUE CONTROL'; line: string }[] = [
  {
    speaker: 'PROTAGONIST',
    line: 'Mayday! Mayday! This is an emergency. Our aircraft has crashed in the mountains outside Taipei. We have survivors. Can anyone hear me?',
  },
  {
    speaker: 'RESCUE CONTROL',
    line: 'We received your transmission. Rescue teams are being dispatched. Can you confirm your exact location?',
  },
  {
    speaker: 'PROTAGONIST',
    line: 'We are surrounded by dense forest. I cannot identify our exact location. Please send help immediately!',
  },
  {
    speaker: 'RESCUE CONTROL',
    line: 'We have identified your approximate location. However, heavy mountain fog over Taipei is preventing us from locating your campsite.',
  },
  {
    speaker: 'RESCUE CONTROL',
    line: 'Find an emergency flare and activate it in an open area. Keep your fire burning. We will attempt to reach you.',
  },
];
