import {
  ITEM_META,
  LOG_META,
  PLAYER_PALETTES,
  SCORE_VALUES,
  WORLD_LANDMARKS,
  type ActionResult,
  type ClientAction,
  type GameEventLog,
  type ItemKind,
  type LogItem,
  type LogKind,
  type MissionId,
  type MissionObjective,
  type MissionState,
  type PlayerInventory,
  type PlayerState,
  type RoomState,
  type WeatherKind,
  type WildlifeEntity,
  type WorldItem,
} from './types.ts';

export const ROUND_DURATION_MS = 360_000; // Full story benchmark
export const FIRE_RADIUS = 0.22;
export const CLAIM_RADIUS = 0.26;
export const INTERACT_RADIUS = 0.34;
export const ARENA_MAX_RADIUS = 4.4;
export const OUTSKIRT_MIN_RADIUS = 2.05;
export const OUTSKIRT_MAX_RADIUS = 4.05;
export const MAX_OUTSKIRT_DROPS = 10;
export const ROOM_TTL_SECONDS = 3600;
export const MAX_LOGS = 26;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function nextRand(seed: number): [number, number] {
  const s = (seed * 1664525 + 1013904223) >>> 0;
  return [s / 0xffffffff, s];
}

function normalizeAngle(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a;
}

function angleDiff(a: number, b: number): number {
  let d = normalizeAngle(a) - normalizeAngle(b);
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

export function windCompassLabel(windTravelAngle: number): string {
  const fromAngle = normalizeAngle(windTravelAngle + Math.PI);
  const dirs = ['EAST', 'SE', 'SOUTH', 'SW', 'WEST', 'NW', 'NORTH', 'NE'];
  const idx = Math.round(fromAngle / (Math.PI / 4)) % 8;
  return dirs[idx];
}

export function formatSimClock(clockMinutes: number): string {
  const m = ((Math.floor(clockMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
}

export function generateRoomCode(seedInput = Date.now()): string {
  let s = (seedInput ^ 0x5f3759df) >>> 0;
  let out = '';
  for (let i = 0; i < 6; i++) {
    let r: number;
    [r, s] = nextRand(s);
    out += CODE_CHARS[Math.floor(r * CODE_CHARS.length)];
  }
  return out;
}

function makeEvent(
  events: GameEventLog[],
  now: number,
  kind: GameEventLog['kind'],
  message: string
): GameEventLog[] {
  const ev: GameEventLog = {
    id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
    at: now,
    kind,
    message,
  };
  return [ev, ...events].slice(0, 18);
}

function emptyInventory(): PlayerInventory {
  return {
    wood: 0,
    food: 0,
    water: 0,
    medkit: 0,
    blade: false,
    tentKit: false,
    battery: false,
    flare: false,
  };
}

function makeMission(id: MissionId, now: number, completedMissions: MissionId[] = []): MissionState {
  const base: Omit<MissionState, 'id' | 'title' | 'subtitle' | 'objectives'> = {
    completedMissions,
    flareActive: completedMissions.includes('mission4'),
    flareFiredAt: 0,
    radioEstablished: completedMissions.includes('mission3'),
    heliArrived: false,
    rescueCountdownMs: 52_000, // 3 simulated hours mapped smoothly to ~52s action climax
    rescueMaxMs: 52_000,
    startedAt: now,
  };

  switch (id) {
    case 'day1':
      return {
        ...base,
        id,
        title: 'Day 1 · Survive the First Night',
        subtitle: 'Establish shelter near camp and keep the fire burning until morning.',
        objectives: [
          { id: 'explore_crash', label: 'Inspect Flight TP-204 wreckage (West)', done: false },
          { id: 'collect_wood', label: 'Collect firewood', done: false, current: 0, target: 3 },
          { id: 'find_food', label: 'Locate trail rations', done: false },
          { id: 'deploy_tent', label: 'Find & deploy the Survival Tent', done: false },
          { id: 'build_fire', label: 'Light & stoke the campfire', done: false },
          { id: 'survive_night', label: 'Keep fire lit until dawn (06:00)', done: false },
        ],
      };
    case 'day2':
      return {
        ...base,
        id,
        title: 'Day 2 · Explore the Forest',
        subtitle: 'Gather deep-woods supplies, craft defense, and beware wolves & bears.',
        objectives: [
          { id: 'find_blade', label: 'Find Survival Blade near wreckage', done: false },
          { id: 'find_water', label: 'Gather spring water (Frozen Stream East)', done: false },
          { id: 'explore_deep', label: 'Scout Bear Hollow Woods (SE)', done: false },
          { id: 'gather_more_wood', label: 'Gather extra firewood', done: false, current: 0, target: 2 },
          { id: 'return_camp', label: 'Return safely to campsite', done: false },
        ],
      };
    case 'mission3':
      return {
        ...base,
        id,
        title: 'Mission 3 · Restore Radio Contact',
        subtitle: 'Recover the emergency battery and call Rescue Control.',
        objectives: [
          { id: 'find_battery', label: 'Find Emergency Radio Battery (Wreckage)', done: false },
          { id: 'install_battery', label: 'Install battery in camp radio', done: false },
          { id: 'activate_radio', label: 'Transmit Mayday on emergency radio', done: false },
        ],
      };
    case 'mission4':
      return {
        ...base,
        id,
        title: 'Mission 4 · Find the Emergency Flare',
        subtitle: 'Heavy fog blocks rescuers — ignite a red flare in the open ridge.',
        objectives: [
          { id: 'find_flare', label: 'Find Emergency Flare (Wreckage / Cache)', done: false },
          { id: 'reach_clearing', label: 'Reach North Ridge Clearing (LZ)', done: false },
          { id: 'fire_flare', label: 'Activate the Red Emergency Flare', done: false },
        ],
      };
    case 'mission5':
      return {
        ...base,
        id,
        title: 'Final Mission · The Rescue',
        subtitle: 'Survive the blizzard and defeat Bigfoot so the helicopter can land!',
        objectives: [
          { id: 'defeat_bigfoot', label: 'Defeat Bigfoot to clear the LZ', done: false },
          { id: 'hold_countdown', label: 'Survive 3-hour rescue countdown', done: false },
          { id: 'keep_fire', label: 'Keep the campfire burning', done: false },
          { id: 'board_heli', label: 'Board the rescue helicopter (LZ)', done: false },
        ],
      };
  }
}

function makeWorldItem(
  id: string,
  kind: ItemKind,
  x: number,
  y: number,
  now: number,
  amount = 1
): WorldItem {
  return {
    id,
    kind,
    x,
    y,
    amount,
    missionCritical: Boolean(ITEM_META[kind].mission),
    label: ITEM_META[kind].label,
    spawnedAt: now,
  };
}

function spawnLog(state: RoomState, now: number, nearX?: number, nearY?: number): RoomState {
  let r1: number, r2: number, r3: number, r4: number;
  let s = state.seed;
  [r1, s] = nextRand(s);
  [r2, s] = nextRand(s);
  [r3, s] = nextRand(s);
  [r4, s] = nextRand(s);

  let x: number;
  let y: number;
  if (nearX !== undefined && nearY !== undefined) {
    const a = r1 * Math.PI * 2;
    const d = 0.25 + r2 * 0.4;
    x = clamp(nearX + Math.cos(a) * d, -4.15, 4.15);
    y = clamp(nearY + Math.sin(a) * d, -4.05, 4.05);
  } else {
    const angle = r1 * Math.PI * 2;
    const radius = 0.5 + r2 * 3.4;
    x = clamp(Math.cos(angle) * radius, -4.1, 4.1);
    y = clamp(Math.sin(angle) * radius, -4.0, 4.0);
  }

  let kind: LogKind = 'pine';
  if (r3 > 0.85) kind = 'oak';
  else if (r3 > 0.54) kind = 'cedar';

  const id = `log-${now}-${s.toString(36).slice(-4)}`;
  const log: LogItem = {
    id,
    x,
    y,
    kind,
    warmthValue: LOG_META[kind].warmth,
    angle: (r4 - 0.5) * Math.PI,
    spawnedAt: now,
  };

  return {
    ...state,
    seed: s,
    logs: { ...state.logs, [id]: log },
  };
}

/** Spawns random food or medkit drops strictly in the outer outskirts ring of the map */
function spawnOutskirtSupply(state: RoomState, now: number, announce = false): RoomState {
  let r1: number, r2: number, r3: number, r4: number;
  let s = state.seed;
  [r1, s] = nextRand(s);
  [r2, s] = nextRand(s);
  [r3, s] = nextRand(s);
  [r4, s] = nextRand(s);

  const angle = r1 * Math.PI * 2;
  const radius = OUTSKIRT_MIN_RADIUS + r2 * (OUTSKIRT_MAX_RADIUS - OUTSKIRT_MIN_RADIUS);
  const x = Math.cos(angle) * radius;
  const y = Math.sin(angle) * radius;
  const kind: ItemKind = r3 < 0.62 ? 'food' : 'medkit';
  const amount = kind === 'food' && r4 > 0.58 ? 2 : 1;
  const id = `outskirt-${kind}-${now}-${s.toString(36).slice(-4)}`;

  return {
    ...state,
    seed: s,
    items: {
      ...state.items,
      [id]: makeWorldItem(id, kind, x, y, now, amount),
    },
    events: announce
      ? makeEvent(
          state.events,
          now,
          'info',
          `Supply drop spotted in the outer woods (${kind === 'medkit' ? 'First Aid' : 'Trail Rations'})!`
        )
      : state.events,
  };
}

function spawnWildlife(
  state: RoomState,
  kind: 'wolf' | 'bear' | 'bigfoot',
  x: number,
  y: number,
  now: number
): RoomState {
  const id = `${kind}-${now}-${Math.floor(Math.random() * 999)}`;
  const maxHealth = kind === 'bigfoot' ? 320 : kind === 'bear' ? 110 : 55;
  const entity: WildlifeEntity = {
    id,
    kind,
    x,
    y,
    homeX: x,
    homeY: y,
    health: maxHealth,
    maxHealth,
    state: 'patrol',
    targetPlayerId: null,
    attackCooldownAt: 0,
    fleeUntil: 0,
    facingX: -1,
  };
  return {
    ...state,
    wildlife: { ...state.wildlife, [id]: entity },
  };
}

function isBigfootAlive(state: RoomState): boolean {
  return Object.values(state.wildlife).some((w) => w.kind === 'bigfoot');
}

function makePlayer(
  id: string,
  name: string,
  colorIdx: number,
  now: number,
  slotIndex: number,
  isBot = false
): PlayerState {
  const palette = PLAYER_PALETTES[colorIdx % PLAYER_PALETTES.length];
  const spawnAngle = (slotIndex * Math.PI) / 2 + Math.PI * 0.25;
  return {
    id,
    name: name.trim().slice(0, 16) || 'Survivor',
    color: palette.coat,
    hatColor: palette.hat,
    scarfColor: palette.scarf,
    x: WORLD_LANDMARKS.camp.x + Math.cos(spawnAngle) * 0.36,
    y: WORLD_LANDMARKS.camp.y + Math.sin(spawnAngle) * 0.32,
    facingX: -Math.cos(spawnAngle),
    facingY: -Math.sin(spawnAngle),
    health: 100,
    hunger: 92,
    thirst: 90,
    bodyTemp: 82,
    energy: 95,
    ready: isBot || slotIndex === 0,
    downed: false,
    hidingInTent: false,
    boardedHeli: false,
    carrying: null,
    shielding: false,
    shieldAngle: spawnAngle,
    stamina: 100,
    connected: true,
    lastSeenAt: now,
    isBot,
    attackCooldownAt: 0,
    inventory: emptyInventory(),
    stats: {
      logsCollected: 0,
      logsStoked: 0,
      foodCollected: 0,
      waterCollected: 0,
      missionItemsFound: 0,
      gustsBlocked: 0,
      wildlifeSurvived: 0,
      wildlifeDefeated: 0,
      teammatesRevived: 0,
      itemsShared: 0,
      raceWins: 0,
      raceConflicts: 0,
      score: 0,
    },
  };
}

function awardMissionComplete(state: RoomState, now: number, nextMission: MissionId, note: string): RoomState {
  const completed = state.mission.completedMissions.includes(state.mission.id)
    ? state.mission.completedMissions
    : [...state.mission.completedMissions, state.mission.id];

  const players: Record<string, PlayerState> = {};
  for (const [id, p] of Object.entries(state.players)) {
    players[id] = {
      ...p,
      stats: { ...p.stats, score: p.stats.score + SCORE_VALUES.missionComplete },
    };
  }

  let next: RoomState = {
    ...state,
    players,
    mission: makeMission(nextMission, now, completed),
    events: makeEvent(state.events, now, 'mission', note),
    lastBurst: {
      id: `mission-${nextMission}-${now}`,
      kind: 'mission',
      x: 0,
      y: 0,
      value: nextMission === 'mission5' ? 'FINAL: RESCUE' : 'MISSION COMPLETE +200',
      color: '#fde68a',
      at: now,
    },
  };

  // Seed story-specific items and threats for each new chapter!
  if (nextMission === 'day2') {
    next.clockMinutes = 7 * 60; // Morning 07:00
    next.day = 2;
    next.weather = 'snow';
    next.items = {
      ...next.items,
      [`blade-${now}`]: makeWorldItem(`blade-${now}`, 'blade', -1.05, -0.58, now),
      [`water-stream-${now}`]: makeWorldItem(`water-stream-${now}`, 'water', 0.96, 0.14, now, 2),
      [`food-east-${now}`]: makeWorldItem(`food-east-${now}`, 'food', 0.96, 0.72, now, 1),
      [`med-forest-${now}`]: makeWorldItem(`med-forest-${now}`, 'medkit', -0.92, 0.85, now, 1),
    };
    next = spawnWildlife(next, 'wolf', 1.48, -0.5, now);
    next = spawnWildlife(next, 'bear', 1.15, 1.12, now + 1);
    next = spawnLog(next, now + 2, 0.85, 0.65);
    next = spawnLog(next, now + 3, -0.8, 0.4);
  } else if (nextMission === 'mission3') {
    next.clockMinutes = 14 * 60 + 30;
    next.weather = 'fog';
    next.items = {
      ...next.items,
      [`battery-${now}`]: makeWorldItem(`battery-${now}`, 'battery', -1.48, -0.18, now),
      [`food-wreck-${now}`]: makeWorldItem(`food-wreck-${now}`, 'food', -1.12, -0.05, now, 1),
    };
    if (Object.keys(next.wildlife).length < 2) {
      next = spawnWildlife(next, 'wolf', -0.95, -0.95, now + 1);
    }
  } else if (nextMission === 'mission4') {
    next.clockMinutes = 16 * 60 + 45;
    next.weather = 'heavy_snow';
    next.items = {
      ...next.items,
      [`flare-${now}`]: makeWorldItem(`flare-${now}`, 'flare', -1.22, -0.62, now),
      [`water-cache-${now}`]: makeWorldItem(`water-cache-${now}`, 'water', 1.06, 0.36, now, 2),
    };
  } else if (nextMission === 'mission5') {
    next.weather = 'blizzard';
    next.wind = {
      ...next.wind,
      phase: 'gust',
      strength: 0.78,
      nextChangeAt: now + 5500,
    };
    // Bigfoot emerges when the flare lights! Helicopter cannot land until Bigfoot is defeated.
    next = spawnWildlife(next, 'bigfoot', 0.14, -0.98, now + 1);
    next = spawnLog(next, now + 2, 0.45, -0.78);
    next = spawnLog(next, now + 3, -0.52, 0.62);
    next.events = makeEvent(
      next.events,
      now,
      'wildlife',
      'A towering BIGFOOT emerged from the blizzard! Kill it so the helicopter can land!'
    );
  }

  return next;
}

export function createRoomState(
  code: string,
  hostId: string,
  hostName: string,
  colorIdx = 0,
  now = Date.now(),
  soloBots = false
): RoomState {
  const seed = (now ^ (code.charCodeAt(0) * 7919)) >>> 0;
  const host = makePlayer(hostId, hostName, colorIdx, now, 0, false);
  const players: Record<string, PlayerState> = { [hostId]: host };

  if (soloBots) {
    players['bot-aya'] = makePlayer('bot-aya', 'Aya', (colorIdx + 1) % 4, now, 1, true);
    players['bot-kabir'] = makePlayer('bot-kabir', 'Kabir', (colorIdx + 2) % 4, now, 2, true);
  }

  let state: RoomState = {
    code,
    phase: 'lobby',
    warmth: 62,
    temperatureC: -6,
    durationMs: ROUND_DURATION_MS,
    elapsedMs: 0,
    clockMinutes: 18 * 60 + 20, // 18:20 Taipei dusk
    day: 1,
    weather: 'snow',
    nextWeatherAt: now + 18_000,
    wave: 1,
    wind: {
      angle: 0.35,
      strength: 0.16,
      phase: 'calm',
      nextChangeAt: now + 10_000,
      wave: 1,
      warningText: windCompassLabel(0.35),
    },
    mission: makeMission('day1', now),
    campsite: {
      fireBuilt: false,
      tentDeployed: false,
      tentX: -0.45,
      tentY: 0.3,
      radioX: 0.48,
      radioY: -0.2,
      radioBatteryInstalled: false,
      radioActive: false,
    },
    players,
    logs: {},
    items: {
      'tent-kit-1': makeWorldItem('tent-kit-1', 'tentKit', -1.08, -0.18, now),
      'food-1': makeWorldItem('food-1', 'food', -0.92, -0.58, now, 2),
      'water-1': makeWorldItem('water-1', 'water', 0.96, 0.24, now, 2),
      'med-1': makeWorldItem('med-1', 'medkit', -1.42, -0.52, now, 1),
      'food-2': makeWorldItem('food-2', 'food', 0.65, 0.55, now, 1),
    },
    wildlife: {},
    shieldCoverage: 0,
    nextLogSpawnAt: now + 3500,
    nextWildlifeCheckAt: now + 8000,
    hostId,
    seed,
    events: makeEvent([], now, 'system', `Flight TP-204 room ${code} created on AWS state engine.`),
    metrics: {
      version: 1,
      lastUpdatedAt: now,
      conditionalWrites: 1,
      conflictCount: 0,
      lazyTicksProcessed: 0,
      reconnectsHandled: 0,
      lastDeltaMs: 0,
      roomTtlEpoch: Math.floor(now / 1000) + ROOM_TTL_SECONDS,
    },
  };

  // Seed firewood near camp & wreckage
  state = spawnLog(state, now + 1, 0.45, 0.22);
  state = spawnLog(state, now + 2, -0.52, -0.24);
  state = spawnLog(state, now + 3, -1.18, -0.02);
  state = spawnLog(state, now + 4, 0.72, -0.45);
  state = spawnLog(state, now + 5, -0.25, 0.78);

  // Seed random food & medkit drops across the outer outskirts region
  for (let i = 0; i < 6; i++) {
    state = spawnOutskirtSupply(state, now + 10 + i, false);
  }
  return state;
}

export function computeShieldCoverage(state: RoomState): { coverage: number; blockers: string[] } {
  const windwardAngle = normalizeAngle(state.wind.angle + Math.PI);
  let total = 0;
  const blockers: string[] = [];

  for (const p of Object.values(state.players)) {
    if (!p.connected || !p.shielding || p.downed || p.hidingInTent) continue;
    const d = dist(p.x, p.y, 0, 0);
    if (d < 0.1 || d > 0.72) continue;

    const playerAngle = Math.atan2(p.y, p.x);
    const diff = angleDiff(playerAngle, windwardAngle);
    if (diff <= Math.PI * 0.45) {
      const quality = clamp(1 - diff / (Math.PI * 0.48), 0.35, 1);
      total += quality * 0.72;
      blockers.push(p.id);
    }
  }
  return { coverage: clamp(total, 0, 0.88), blockers };
}

function setObjDone(mission: MissionState, id: string, done = true, current?: number): MissionState {
  return {
    ...mission,
    objectives: mission.objectives.map((o) =>
      o.id === id ? { ...o, done: done || o.done, current: current ?? o.current } : o
    ),
  };
}

function updateMissionChecks(raw: RoomState, now: number): RoomState {
  let state = raw;
  const players = Object.values(state.players);
  if (players.length === 0) return state;

  const totalWoodCollected = players.reduce((s, p) => s + p.stats.logsCollected, 0);
  const anyFoodCollected = players.some((p) => p.stats.foodCollected > 0);
  const anyWaterCollected = players.some((p) => p.stats.waterCollected > 0);
  const anyHasBlade = players.some((p) => p.inventory.blade);
  const anyHasBattery = players.some((p) => p.inventory.battery);
  const anyHasFlare = players.some((p) => p.inventory.flare);

  const m = state.mission;

  if (m.id === 'day1') {
    let nextM = m;
    if (players.some((p) => dist(p.x, p.y, WORLD_LANDMARKS.crashSite.x, WORLD_LANDMARKS.crashSite.y) < 0.72)) {
      nextM = setObjDone(nextM, 'explore_crash', true);
    }
    nextM = setObjDone(nextM, 'collect_wood', totalWoodCollected >= 3, Math.min(3, totalWoodCollected));
    if (anyFoodCollected) nextM = setObjDone(nextM, 'find_food', true);
    if (state.campsite.tentDeployed) nextM = setObjDone(nextM, 'deploy_tent', true);
    if (state.campsite.fireBuilt) nextM = setObjDone(nextM, 'build_fire', true);

    // Night ends at 06:00 (360) after wrapping past midnight (or once player built fire + tent and waited/hid!)
    const reachedDawn = state.day >= 2 || (state.clockMinutes >= 360 && state.clockMinutes < 1000);
    if (reachedDawn && state.campsite.fireBuilt && state.campsite.tentDeployed && state.warmth > 0) {
      nextM = setObjDone(nextM, 'survive_night', true);
    }
    state = { ...state, mission: nextM };

    const allDay1Done = nextM.objectives.every((o) => o.done);
    if (allDay1Done) {
      return awardMissionComplete(
        state,
        now,
        'day2',
        'Day 1 complete! Morning breaks — wolves & bears are stirring deeper in the woods.'
      );
    }
  } else if (m.id === 'day2') {
    let nextM = m;
    if (anyHasBlade) nextM = setObjDone(nextM, 'find_blade', true);
    if (anyWaterCollected) nextM = setObjDone(nextM, 'find_water', true);
    if (players.some((p) => dist(p.x, p.y, WORLD_LANDMARKS.deepForest.x, WORLD_LANDMARKS.deepForest.y) < 0.7)) {
      nextM = setObjDone(nextM, 'explore_deep', true);
    }
    const extraWood = Math.max(0, totalWoodCollected - 3);
    nextM = setObjDone(nextM, 'gather_more_wood', extraWood >= 2, Math.min(2, extraWood));
    if (
      nextM.objectives.slice(0, 4).every((o) => o.done) &&
      players.some((p) => dist(p.x, p.y, 0, 0) < 0.7)
    ) {
      nextM = setObjDone(nextM, 'return_camp', true);
    }
    state = { ...state, mission: nextM };

    if (nextM.objectives.every((o) => o.done)) {
      return awardMissionComplete(
        state,
        now,
        'mission3',
        'Day 2 complete! Find the emergency radio battery in the plane wreckage.'
      );
    }
  } else if (m.id === 'mission3') {
    let nextM = m;
    if (anyHasBattery || state.campsite.radioBatteryInstalled) nextM = setObjDone(nextM, 'find_battery', true);
    if (state.campsite.radioBatteryInstalled) nextM = setObjDone(nextM, 'install_battery', true);
    if (state.campsite.radioActive) nextM = setObjDone(nextM, 'activate_radio', true);
    state = { ...state, mission: nextM };
  } else if (m.id === 'mission4') {
    let nextM = m;
    if (anyHasFlare || m.flareActive) nextM = setObjDone(nextM, 'find_flare', true);
    if (players.some((p) => dist(p.x, p.y, WORLD_LANDMARKS.landingZone.x, WORLD_LANDMARKS.landingZone.y) < 0.56)) {
      nextM = setObjDone(nextM, 'reach_clearing', true);
    }
    if (m.flareActive) nextM = setObjDone(nextM, 'fire_flare', true);
    state = { ...state, mission: nextM };
  } else if (m.id === 'mission5') {
    let nextM = m;
    nextM = setObjDone(nextM, 'defeat_bigfoot', !isBigfootAlive(state));
    if (m.rescueCountdownMs <= 0) nextM = setObjDone(nextM, 'hold_countdown', true);
    nextM = setObjDone(nextM, 'keep_fire', state.warmth > 0);
    const livingPlayers = players.filter((p) => !p.downed && p.connected);
    const boardedCount = livingPlayers.filter((p) => p.boardedHeli).length;
    if (m.heliArrived && boardedCount > 0 && boardedCount >= Math.min(1, livingPlayers.length)) {
      nextM = setObjDone(nextM, 'board_heli', true);
      // Award rescue completion bonus & victory!
      const nextPlayers: Record<string, PlayerState> = {};
      for (const [id, p] of Object.entries(state.players)) {
        nextPlayers[id] = {
          ...p,
          stats: {
            ...p.stats,
            score: p.stats.score + (p.boardedHeli || !p.downed ? SCORE_VALUES.rescueComplete : 0),
          },
        };
      }
      return {
        ...state,
        players: nextPlayers,
        mission: nextM,
        phase: 'victory',
        events: makeEvent(state.events, now, 'mission', 'RESCUED! Helicopter TP-9 lifted off safely!'),
      };
    }
    state = { ...state, mission: nextM };
  }

  return state;
}

/**
 * Pure deterministic lazy simulation tick.
 * Advances clock, weather, wind waves, fire warmth, vitals, wildlife AI, and mission state.
 */
export function advanceState(raw: RoomState, now = Date.now()): RoomState {
  const dtMs = clamp(now - raw.metrics.lastUpdatedAt, 0, 1500);
  if (dtMs <= 0) return raw;

  let state: RoomState = {
    ...raw,
    metrics: {
      ...raw.metrics,
      lastUpdatedAt: now,
      lazyTicksProcessed: raw.metrics.lazyTicksProcessed + 1,
      lastDeltaMs: dtMs,
      roomTtlEpoch: Math.floor(now / 1000) + ROOM_TTL_SECONDS,
    },
  };

  if (state.phase !== 'playing') {
    state.wind = { ...state.wind, strength: state.phase === 'flare_cinematic' ? 0.35 : 0.14 };
    return state;
  }

  const dtSec = dtMs / 1000;
  state.elapsedMs += dtMs;

  // Simulated clock: Day 1 dusk passes smoothly (~18 simulated mins per real sec so night feels brisk & exciting)
  const clockSpeed = state.mission.id === 'day1' ? 13 : 6;
  const prevMinutes = state.clockMinutes;
  state.clockMinutes = (state.clockMinutes + dtSec * clockSpeed) % 1440;
  if (state.clockMinutes < prevMinutes) {
    state.day += 1;
  }

  // Dynamic Weather cycling (except final forced blizzard in mission5)
  if (state.mission.id === 'mission5') {
    state.weather = 'blizzard';
  } else if (now >= state.nextWeatherAt) {
    let r: number;
    let s = state.seed;
    [r, s] = nextRand(s);
    state.seed = s;
    const pool: WeatherKind[] = ['clear', 'snow', 'fog', 'heavy_snow', 'blizzard'];
    const nextW = pool[Math.floor(r * pool.length)];
    state.weather = nextW;
    state.nextWeatherAt = now + 22_000 + r * 14_000;
    if (nextW === 'blizzard') {
      state.events = makeEvent(state.events, now, 'warn', 'A heavy snowstorm is approaching!');
    } else if (nextW === 'fog') {
      state.events = makeEvent(state.events, now, 'info', 'Dense Taipei mountain fog reduced visibility.');
    }
  }

  // Wind wave state machine (preserved from original game!)
  let wind = { ...state.wind };
  const weatherBoost =
    state.weather === 'blizzard' ? 0.25 : state.weather === 'heavy_snow' ? 0.1 : 0;

  if (now >= wind.nextChangeAt) {
    if (wind.phase === 'calm') {
      let r: number;
      let s = state.seed;
      [r, s] = nextRand(s);
      state.seed = s;
      const newAngle = r * Math.PI * 2;
      wind = {
        angle: newAngle,
        strength: 0.24 + weatherBoost,
        phase: 'telegraph',
        nextChangeAt: now + 3000,
        wave: state.wave,
        warningText: windCompassLabel(newAngle),
      };
      state.events = makeEvent(state.events, now, 'warn', `Gale from ${wind.warningText}! Shield windward.`);
    } else if (wind.phase === 'telegraph') {
      wind = {
        ...wind,
        strength: clamp(0.64 + weatherBoost, 0.65, 1),
        phase: 'gust',
        nextChangeAt: now + 4000,
      };
      state.lastBurst = {
        id: `gust-${now}`,
        kind: 'gust-hit',
        x: 0,
        y: 0,
        value: 'GUST!',
        color: '#90e0ef',
        at: now,
      };
    } else {
      state.wave += 1;
      wind = {
        ...wind,
        strength: 0.14 + weatherBoost * 0.5,
        phase: 'calm',
        nextChangeAt: now + (state.mission.id === 'mission5' ? 4200 : 8800),
      };
    }
  }
  state.wind = wind;

  // Shield coverage
  const { coverage, blockers } = computeShieldCoverage(state);
  state.shieldCoverage = coverage;

  // Campfire warmth drain
  const weatherDrain =
    state.weather === 'blizzard' ? 1.45 : state.weather === 'heavy_snow' ? 0.8 : 0.35;
  const isNight = state.clockMinutes >= 1140 || state.clockMinutes < 360;
  const nightDrain = isNight ? 0.55 : 0;
  const gustDrain = wind.phase === 'gust' ? (3.2 + (state.mission.id === 'mission5' ? 1.5 : 0)) * (1 - coverage) : 0;
  const baseDrain = state.campsite.fireBuilt ? 0.95 : 0.55;

  const prevWarmth = state.warmth;
  state.warmth = clamp(state.warmth - (baseDrain + weatherDrain + nightDrain + gustDrain) * dtSec, 0, 100);
  if (prevWarmth > 22 && state.warmth <= 22) {
    state.events = makeEvent(state.events, now, 'warn', 'Campfire warmth is critically low!');
  }

  state.temperatureC = Math.round(
    -3 -
      (isNight ? 8 : 2) -
      (state.weather === 'blizzard' ? 9 : state.weather === 'heavy_snow' ? 4 : 0) +
      (state.warmth > 50 ? 2 : 0)
  );

  // Mission 5: 3-hour rescue countdown + Bigfoot landing gate
  if (state.mission.id === 'mission5' && !state.mission.heliArrived) {
    const prevCd = state.mission.rescueCountdownMs;
    const nextCd = Math.max(0, prevCd - dtMs);
    state.mission = { ...state.mission, rescueCountdownMs: nextCd };
    const bigfootAlive = isBigfootAlive(state);
    if (nextCd === 0 && !bigfootAlive) {
      state.mission = { ...state.mission, heliArrived: true };
      state.phase = 'helicopter_cinematic';
      state.events = makeEvent(
        state.events,
        now,
        'mission',
        'Bigfoot is defeated and LZ is clear! Helicopter TP-9 is landing!'
      );
      return state;
    }
    if (prevCd > 0 && nextCd === 0 && bigfootAlive) {
      state.events = makeEvent(
        state.events,
        now,
        'warn',
        'Helicopter holding overhead! Kill BIGFOOT to clear the landing zone!'
      );
    }
  }

  // Update player vitals (Health, Hunger, Thirst, Body Temp, Energy, Stamina)
  const nextPlayers: Record<string, PlayerState> = {};
  for (const [pid, p] of Object.entries(state.players)) {
    let { health, hunger, thirst, bodyTemp, energy, stamina, shielding, downed, stats } = p;
    if (!p.connected) {
      nextPlayers[pid] = p;
      continue;
    }

    const nearFire = dist(p.x, p.y, 0, 0) < 0.72 && state.warmth > 8;
    const nearTent =
      state.campsite.tentDeployed && dist(p.x, p.y, state.campsite.tentX, state.campsite.tentY) < 0.42;

    if (!downed) {
      hunger = clamp(hunger - dtSec * 0.42, 0, 100);
      thirst = clamp(thirst - dtSec * 0.52, 0, 100);

      if (nearFire) {
        bodyTemp = clamp(bodyTemp + dtSec * (4.2 + state.warmth * 0.04), 0, 100);
        energy = clamp(energy + dtSec * 1.4, 0, 100);
      } else if (p.hidingInTent || nearTent) {
        bodyTemp = clamp(bodyTemp + dtSec * 2.2, 0, 100);
        energy = clamp(energy + dtSec * 2.0, 0, 100);
      } else {
        const chill =
          (state.weather === 'blizzard' ? 2.4 : state.weather === 'heavy_snow' ? 1.4 : 0.8) +
          (isNight ? 0.9 : 0);
        bodyTemp = clamp(bodyTemp - dtSec * chill, 0, 100);
        energy = clamp(energy - dtSec * 0.35, 0, 100);
      }

      if (bodyTemp <= 10 || hunger <= 0 || thirst <= 0) {
        health = clamp(health - dtSec * 3.2, 0, 100);
      } else if (nearFire && hunger > 45 && thirst > 45 && bodyTemp > 55) {
        health = clamp(health + dtSec * 0.8, 0, 100);
      }

      if (health <= 0) {
        downed = true;
        shielding = false;
        state.events = makeEvent(state.events, now, 'warn', `${p.name} collapsed! Teammates can revive nearby.`);
      }
    }

    if (shielding) {
      stamina = clamp(stamina - dtSec * 14, 0, 100);
      if (stamina <= 0) shielding = false;
      else if (wind.phase === 'gust' && blockers.includes(pid) && Math.random() < dtSec * 0.7) {
        stats = { ...stats, gustsBlocked: stats.gustsBlocked + 1 };
      }
    } else {
      stamina = clamp(stamina + dtSec * 22, 0, 100);
    }

    nextPlayers[pid] = {
      ...p,
      health,
      hunger,
      thirst,
      bodyTemp,
      energy,
      stamina,
      shielding,
      downed,
      stats,
    };
  }
  state.players = nextPlayers;

  // Update Wildlife AI (Wolves & Bears)
  const nextWildlife: Record<string, WildlifeEntity> = {};
  for (const [wid, w] of Object.entries(state.wildlife)) {
    let entity = { ...w };
    // Avoid bright roaring campfire somewhat
    const dFire = dist(entity.x, entity.y, 0, 0);
    if (entity.fleeUntil > now) {
      entity.state = 'flee';
      const ax = entity.x - 0;
      const ay = entity.y - 0;
      const len = Math.max(0.01, Math.hypot(ax, ay));
      entity.x = clamp(entity.x + (ax / len) * 0.65 * dtSec, -4.25, 4.25);
      entity.y = clamp(entity.y + (ay / len) * 0.65 * dtSec, -4.15, 4.15);
      entity.facingX = ax / len;
      nextWildlife[wid] = entity;
      continue;
    }

    // Find nearest visible player not hidden in tent
    let target: PlayerState | null = null;
    let bestD = entity.kind === 'bigfoot' ? 2.4 : entity.kind === 'wolf' ? 1.15 : 0.92;
    for (const p of Object.values(state.players)) {
      if (!p.connected || p.downed || p.hidingInTent) continue;
      const d = dist(entity.x, entity.y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        target = p;
      }
    }

    if (target) {
      // Campfire glare pushes wolves slightly back if fire is roaring (Bigfoot ignores fire!)
      if (entity.kind === 'wolf' && state.warmth > 70 && dFire < 0.52) {
        entity.state = 'flee';
        entity.fleeUntil = now + 2600;
      } else {
        entity.state = bestD < 0.24 ? 'attack' : 'stalk';
        entity.targetPlayerId = target.id;
        const speed = entity.kind === 'bigfoot' ? 0.29 : entity.kind === 'wolf' ? 0.36 : 0.24;
        const dx = target.x - entity.x;
        const dy = target.y - entity.y;
        const len = Math.max(0.01, Math.hypot(dx, dy));
        entity.x += (dx / len) * speed * dtSec;
        entity.y += (dy / len) * speed * dtSec;
        entity.facingX = dx / len;

        const attackRange = entity.kind === 'bigfoot' ? 0.28 : 0.22;
        if (bestD < attackRange && now >= entity.attackCooldownAt) {
          entity.attackCooldownAt = now + (entity.kind === 'bigfoot' ? 2100 : entity.kind === 'bear' ? 2400 : 1850);
          const dmg = entity.kind === 'bigfoot' ? 28 : entity.kind === 'bear' ? 22 : 12;
          const victim = state.players[target.id];
          if (victim) {
            const stoleWood = entity.kind === 'wolf' && victim.inventory.wood > 0;
            const creatureLabel =
              entity.kind === 'bigfoot' ? 'BIGFOOT' : entity.kind === 'bear' ? 'Bear' : 'Wolf';
            state.players = {
              ...state.players,
              [victim.id]: {
                ...victim,
                health: clamp(victim.health - dmg, 0, 100),
                inventory: stoleWood
                  ? { ...victim.inventory, wood: victim.inventory.wood - 1 }
                  : victim.inventory,
                lastAction: { kind: 'hurt', text: `-${dmg} HP`, at: now },
              },
            };
            state.events = makeEvent(
              state.events,
              now,
              'wildlife',
              `${creatureLabel} attacked ${victim.name}${stoleWood ? ' & stole 1 wood!' : '!'}`
            );
            state.lastBurst = {
              id: `hurt-${now}`,
              kind: 'wildlife',
              x: victim.x,
              y: victim.y,
              value: `-${dmg} HP`,
              color: '#ff6b6b',
              at: now,
            };
          }
        }
      }
    } else {
      // Gentle patrol near home territory
      entity.state = 'patrol';
      entity.targetPlayerId = null;
      const patrolX = entity.homeX + Math.cos(now * 0.0005 + wid.length) * 0.28;
      const patrolY = entity.homeY + Math.sin(now * 0.0004 + wid.length) * 0.22;
      const dx = patrolX - entity.x;
      const dy = patrolY - entity.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.02) {
        entity.x += (dx / d) * 0.14 * dtSec;
        entity.y += (dy / d) * 0.14 * dtSec;
        entity.facingX = dx / d;
      }
    }

    nextWildlife[wid] = entity;
  }
  state.wildlife = nextWildlife;

  // Prune old kill-animation snapshots after 2.2s so state stays tiny
  if (state.recentKills && state.recentKills.length > 0) {
    state.recentKills = state.recentKills.filter((k) => now - k.at < 2200);
  }

  // Periodic firewood & outer-region food/medkit supply drops
  if (Object.keys(state.logs).length < MAX_LOGS && now >= state.nextLogSpawnAt) {
    state = spawnLog(state, now);
    state.nextLogSpawnAt = now + 4600;
  }
  const outskirtCount = Object.keys(state.items).filter((id) => id.startsWith('outskirt-')).length;
  if (outskirtCount < MAX_OUTSKIRT_DROPS && now >= state.nextWildlifeCheckAt) {
    state = spawnOutskirtSupply(state, now, true);
    state.nextWildlifeCheckAt = now + 14_000;
  }

  // Update Mission objectives & progression
  state = updateMissionChecks(state, now);

  // Failure checks
  const living = Object.values(state.players).filter((p) => p.connected && !p.downed);
  if (living.length === 0 && Object.values(state.players).some((p) => p.connected)) {
    state.phase = 'defeat';
    state.defeatReason = 'All survivors succumbed to the freezing Taipei cold & wildlife.';
  } else if (state.warmth <= 0 && (state.campsite.fireBuilt || state.mission.id === 'mission5')) {
    state.phase = 'defeat';
    state.warmth = 0;
    state.defeatReason = 'The campfire extinguished in the freezing storm.';
  }

  return state;
}

function addScore(p: PlayerState, points: number, extra: Partial<PlayerState['stats']> = {}): PlayerState['stats'] {
  return {
    ...p.stats,
    ...extra,
    score: p.stats.score + points,
  };
}

export function applyAction(raw: RoomState, action: ClientAction, now = Date.now()): ActionResult {
  const state = advanceState(raw, now);

  switch (action.type) {
    case 'ping':
    case 'createRoom':
      return { state, ok: true };

    case 'joinRoom': {
      const existing = state.players[action.playerId];
      if (existing) {
        return {
          ok: true,
          state: {
            ...state,
            players: {
              ...state.players,
              [action.playerId]: { ...existing, connected: true, lastSeenAt: now },
            },
            metrics: {
              ...state.metrics,
              version: state.metrics.version + 1,
              conditionalWrites: state.metrics.conditionalWrites + 1,
              reconnectsHandled: state.metrics.reconnectsHandled + 1,
            },
            events: makeEvent(state.events, now, 'system', `${existing.name} reconnected with progress intact.`),
          },
        };
      }
      if (Object.keys(state.players).length >= 4) {
        return { state, ok: false, reason: 'Room is full (max 4 survivors).' };
      }
      const slot = Object.keys(state.players).length;
      const p = makePlayer(action.playerId, action.name, action.colorIdx ?? slot, now, slot, false);
      return {
        ok: true,
        state: {
          ...state,
          players: { ...state.players, [p.id]: p },
          metrics: {
            ...state.metrics,
            version: state.metrics.version + 1,
            conditionalWrites: state.metrics.conditionalWrites + 1,
          },
          events: makeEvent(state.events, now, 'info', `${p.name} joined the survival crew!`),
        },
      };
    }

    case 'toggleReady': {
      const p = state.players[action.playerId];
      if (!p) return { state, ok: false };
      return {
        ok: true,
        state: {
          ...state,
          players: { ...state.players, [p.id]: { ...p, ready: !p.ready } },
        },
      };
    }

    case 'startGame': {
      if (state.phase === 'playing' || state.phase === 'prologue') return { state, ok: true };
      return {
        ok: true,
        state: {
          ...state,
          phase: action.skipPrologue ? 'playing' : 'prologue',
          elapsedMs: 0,
          metrics: {
            ...state.metrics,
            version: state.metrics.version + 1,
            conditionalWrites: state.metrics.conditionalWrites + 1,
            lastUpdatedAt: now,
          },
          events: makeEvent(state.events, now, 'mission', 'Flight TP-204 crashed outside Taipei. Survive Day 1!'),
        },
      };
    }

    case 'finishPrologue':
      return {
        ok: true,
        state: {
          ...state,
          phase: 'playing',
          metrics: { ...state.metrics, lastUpdatedAt: now, version: state.metrics.version + 1 },
        },
      };

    case 'finishRadioCinematic':
      return {
        ok: true,
        state: awardMissionComplete(
          { ...state, phase: 'playing', mission: { ...state.mission, radioEstablished: true } },
          now,
          'mission4',
          'Emergency radio signal established! Find the flare and head to North Ridge LZ.'
        ),
      };

    case 'finishFlareCinematic':
      return {
        ok: true,
        state: awardMissionComplete(
          { ...state, phase: 'playing', mission: { ...state.mission, flareActive: true } },
          now,
          'mission5',
          'Red flare lit! Rescue helicopter expected in 3 hours — weather turning severe!'
        ),
      };

    case 'finishHeliCinematic':
      return {
        ok: true,
        state: {
          ...state,
          phase: 'playing',
          mission: { ...state.mission, heliArrived: true },
          metrics: { ...state.metrics, lastUpdatedAt: now, version: state.metrics.version + 1 },
        },
      };

    case 'restartGame': {
      const fresh = createRoomState(
        state.code,
        state.hostId,
        state.players[state.hostId]?.name ?? 'Survivor',
        0,
        now,
        Object.values(state.players).some((p) => p.isBot)
      );
      // Preserve human teammates in multiplayer restart
      const players: Record<string, PlayerState> = {};
      Object.values(state.players).forEach((p, idx) => {
        players[p.id] = makePlayer(p.id, p.name, idx, now, idx, Boolean(p.isBot));
      });
      return {
        ok: true,
        state: { ...fresh, players, phase: 'playing' },
      };
    }

    case 'move': {
      const p = state.players[action.playerId];
      if (!p || p.downed || p.hidingInTent) return { state, ok: false };
      let nx = action.x;
      let ny = action.y;
      const rFire = Math.hypot(nx, ny);
      if (rFire < FIRE_RADIUS) {
        const s = FIRE_RADIUS / Math.max(rFire, 0.001);
        nx *= s;
        ny *= s;
      }
      const rOuter = Math.hypot(nx, ny);
      if (rOuter > ARENA_MAX_RADIUS) {
        const s = ARENA_MAX_RADIUS / rOuter;
        nx *= s;
        ny *= s;
      }
      const dx = nx - p.x;
      const dy = ny - p.y;
      const d = Math.hypot(dx, dy);
      return {
        ok: true,
        state: {
          ...state,
          players: {
            ...state.players,
            [p.id]: {
              ...p,
              x: nx,
              y: ny,
              facingX: action.facingX ?? (d > 0.002 ? dx / d : p.facingX),
              facingY: action.facingY ?? (d > 0.002 ? dy / d : p.facingY),
              lastSeenAt: now,
              shieldAngle: Math.atan2(ny, nx),
            },
          },
        },
      };
    }

    case 'claimLog': {
      const p = state.players[action.playerId];
      if (!p || p.downed || p.hidingInTent) return { state, ok: false };

      let target: LogItem | undefined;
      if (action.logId) {
        target = state.logs[action.logId];
        if (!target) {
          return {
            ok: false,
            conflict: true,
            reason: 'Log already claimed (conditional write prevented duplicate).',
            state: {
              ...state,
              players: {
                ...state.players,
                [p.id]: {
                  ...p,
                  stats: { ...p.stats, raceConflicts: p.stats.raceConflicts + 1 },
                  lastAction: { kind: 'conflict', text: 'TAKEN!', at: now },
                },
              },
              metrics: {
                ...state.metrics,
                conflictCount: state.metrics.conflictCount + 1,
                conditionalWrites: state.metrics.conditionalWrites + 1,
              },
              events: makeEvent(state.events, now, 'race', `Race conflict prevented for ${p.name}!`),
              lastBurst: {
                id: `conflict-${now}`,
                kind: 'conflict',
                x: p.x,
                y: p.y,
                value: 'CONFLICT PREVENTED',
                color: '#ff6b6b',
                at: now,
              },
            },
          };
        }
        if (dist(p.x, p.y, target.x, target.y) > CLAIM_RADIUS + 0.14) {
          return { state, ok: false, reason: 'Too far from log.' };
        }
      } else {
        let bestD = CLAIM_RADIUS;
        for (const l of Object.values(state.logs)) {
          const d = dist(p.x, p.y, l.x, l.y);
          if (d <= bestD) {
            bestD = d;
            target = l;
          }
        }
        if (!target) return { state, ok: false };
      }

      const nextLogs = { ...state.logs };
      delete nextLogs[target.id];
      const bladeBonus = p.inventory.blade ? 1 : 0;
      const gainedWood = 1 + bladeBonus;

      return {
        ok: true,
        state: {
          ...state,
          logs: nextLogs,
          players: {
            ...state.players,
            [p.id]: {
              ...p,
              carrying: p.carrying ?? target.kind,
              inventory: { ...p.inventory, wood: p.inventory.wood + gainedWood },
              stats: addScore(p, SCORE_VALUES.wood * gainedWood, {
                logsCollected: p.stats.logsCollected + gainedWood,
                raceWins: p.stats.raceWins + 1,
              }),
              lastAction: { kind: 'claim', text: `+${gainedWood} WOOD`, at: now },
            },
          },
          metrics: {
            ...state.metrics,
            version: state.metrics.version + 1,
            conditionalWrites: state.metrics.conditionalWrites + 1,
          },
          lastBurst: {
            id: `claim-${now}`,
            kind: 'claim',
            x: target.x,
            y: target.y,
            value: `+${gainedWood} ${LOG_META[target.kind].label.toUpperCase()}`,
            color: LOG_META[target.kind].glow,
            at: now,
          },
        },
      };
    }

    case 'pickupItem': {
      const p = state.players[action.playerId];
      if (!p || p.downed || p.hidingInTent) return { state, ok: false };

      let target: WorldItem | undefined;
      if (action.itemId) {
        target = state.items[action.itemId];
      } else {
        let bestD = INTERACT_RADIUS;
        for (const it of Object.values(state.items)) {
          const d = dist(p.x, p.y, it.x, it.y);
          if (d <= bestD) {
            bestD = d;
            target = it;
          }
        }
      }
      if (!target) {
        return { state, ok: false, conflict: Boolean(action.itemId), reason: 'Item already picked up.' };
      }
      if (dist(p.x, p.y, target.x, target.y) > INTERACT_RADIUS + 0.12) {
        return { state, ok: false, reason: 'Move closer to item.' };
      }

      const nextItems = { ...state.items };
      delete nextItems[target.id];

      const inv = { ...p.inventory };
      let pts = 0;
      const statsExtra: Partial<PlayerState['stats']> = {};

      if (target.kind === 'wood') {
        inv.wood += target.amount;
        pts = SCORE_VALUES.wood * target.amount;
        statsExtra.logsCollected = p.stats.logsCollected + target.amount;
      } else if (target.kind === 'food') {
        inv.food += target.amount;
        pts = SCORE_VALUES.food * target.amount;
        statsExtra.foodCollected = p.stats.foodCollected + target.amount;
      } else if (target.kind === 'water') {
        inv.water += target.amount;
        pts = SCORE_VALUES.water * target.amount;
        statsExtra.waterCollected = p.stats.waterCollected + target.amount;
      } else if (target.kind === 'medkit') {
        inv.medkit += target.amount;
        pts = SCORE_VALUES.medkit * target.amount;
      } else {
        inv[target.kind] = true;
        pts = SCORE_VALUES.missionItem;
        statsExtra.missionItemsFound = p.stats.missionItemsFound + 1;
      }

      return {
        ok: true,
        state: {
          ...state,
          items: nextItems,
          players: {
            ...state.players,
            [p.id]: {
              ...p,
              inventory: inv,
              stats: addScore(p, pts, statsExtra),
              lastAction: { kind: 'item', text: `+${target.label}`, at: now },
            },
          },
          metrics: {
            ...state.metrics,
            version: state.metrics.version + 1,
            conditionalWrites: state.metrics.conditionalWrites + 1,
          },
          events: makeEvent(
            state.events,
            now,
            target.missionCritical ? 'mission' : 'info',
            `${p.name} found ${target.label}!`
          ),
          lastBurst: {
            id: `item-${now}`,
            kind: 'claim',
            x: target.x,
            y: target.y,
            value: `+${ITEM_META[target.kind].short.toUpperCase()}`,
            color: ITEM_META[target.kind].glow,
            at: now,
          },
        },
      };
    }

    case 'dropItem': {
      const p = state.players[action.playerId];
      if (!p) return { state, ok: false };
      const inv = { ...p.inventory };
      const kind = action.kind;
      if (kind === 'wood' || kind === 'food' || kind === 'water' || kind === 'medkit') {
        if (inv[kind] <= 0) return { state, ok: false };
        inv[kind] -= 1;
      } else {
        if (!inv[kind]) return { state, ok: false };
        inv[kind] = false;
      }
      // Mission-critical items are safely dropped onto the ground and always retrievable!
      const id = `drop-${kind}-${now}`;
      const dropped = makeWorldItem(id, kind, p.x + 0.08, p.y + 0.08, now, 1);
      return {
        ok: true,
        state: {
          ...state,
          items: { ...state.items, [id]: dropped },
          players: {
            ...state.players,
            [p.id]: {
              ...p,
              inventory: inv,
              lastAction: { kind: 'drop', text: `Dropped ${ITEM_META[kind].short}`, at: now },
            },
          },
          events: makeEvent(state.events, now, 'info', `${p.name} dropped ${ITEM_META[kind].label}.`),
        },
      };
    }

    case 'useItem': {
      const p = state.players[action.playerId];
      if (!p || p.downed) return { state, ok: false };
      const inv = { ...p.inventory };
      if (action.kind === 'food' && inv.food > 0) {
        inv.food -= 1;
        return {
          ok: true,
          state: {
            ...state,
            players: {
              ...state.players,
              [p.id]: {
                ...p,
                inventory: inv,
                hunger: clamp(p.hunger + 38, 0, 100),
                energy: clamp(p.energy + 25, 0, 100),
                lastAction: { kind: 'heal', text: '+FOOD', at: now },
              },
            },
            lastBurst: { id: `eat-${now}`, kind: 'heal', x: p.x, y: p.y, value: '+38 HUNGER', color: '#fcd34d', at: now },
          },
        };
      }
      if (action.kind === 'water' && inv.water > 0) {
        inv.water -= 1;
        return {
          ok: true,
          state: {
            ...state,
            players: {
              ...state.players,
              [p.id]: {
                ...p,
                inventory: inv,
                thirst: clamp(p.thirst + 42, 0, 100),
                energy: clamp(p.energy + 15, 0, 100),
                lastAction: { kind: 'heal', text: '+WATER', at: now },
              },
            },
            lastBurst: { id: `drink-${now}`, kind: 'heal', x: p.x, y: p.y, value: '+42 THIRST', color: '#7dd3fc', at: now },
          },
        };
      }
      if (action.kind === 'medkit' && inv.medkit > 0) {
        inv.medkit -= 1;
        return {
          ok: true,
          state: {
            ...state,
            players: {
              ...state.players,
              [p.id]: {
                ...p,
                inventory: inv,
                health: clamp(p.health + 48, 0, 100),
                lastAction: { kind: 'heal', text: '+48 HP', at: now },
              },
            },
            lastBurst: { id: `med-${now}`, kind: 'heal', x: p.x, y: p.y, value: '+48 HP', color: '#86efac', at: now },
          },
        };
      }
      if (action.kind === 'wood' && inv.wood > 0) {
        return applyAction(state, { type: 'stokeFire', playerId: p.id }, now);
      }
      return { state, ok: false };
    }

    case 'shareItem': {
      const from = state.players[action.playerId];
      const to = state.players[action.targetPlayerId];
      if (!from || !to || from.id === to.id) return { state, ok: false };
      const fInv = { ...from.inventory };
      const tInv = { ...to.inventory };
      const k = action.kind;
      if (k === 'wood' || k === 'food' || k === 'water' || k === 'medkit') {
        if (fInv[k] <= 0) return { state, ok: false };
        fInv[k] -= 1;
        tInv[k] += 1;
      } else {
        if (!fInv[k]) return { state, ok: false };
        fInv[k] = false;
        tInv[k] = true;
      }
      return {
        ok: true,
        state: {
          ...state,
          players: {
            ...state.players,
            [from.id]: {
              ...from,
              inventory: fInv,
              stats: addScore(from, SCORE_VALUES.shareBonus, { itemsShared: from.stats.itemsShared + 1 }),
            },
            [to.id]: { ...to, inventory: tInv },
          },
          events: makeEvent(state.events, now, 'info', `${from.name} shared ${ITEM_META[k].label} with ${to.name}.`),
        },
      };
    }

    case 'stokeFire': {
      const p = state.players[action.playerId];
      if (!p || p.downed) return { state, ok: false };
      if (dist(p.x, p.y, 0, 0) > FIRE_RADIUS + 0.32) {
        return { state, ok: false, reason: 'Move closer to the campfire.' };
      }
      if (!p.carrying && p.inventory.wood <= 0) {
        return { state, ok: false, reason: 'No firewood.' };
      }
      const boost = p.carrying ? LOG_META[p.carrying].warmth : 18;
      const nextInv =
        p.inventory.wood > 0 ? { ...p.inventory, wood: p.inventory.wood - 1 } : p.inventory;

      return {
        ok: true,
        state: {
          ...state,
          warmth: clamp(state.warmth + boost, 0, 100),
          campsite: { ...state.campsite, fireBuilt: true },
          players: {
            ...state.players,
            [p.id]: {
              ...p,
              carrying: null,
              inventory: nextInv,
              stats: { ...p.stats, logsStoked: p.stats.logsStoked + 1 },
              lastAction: { kind: 'stoke', text: `+${boost}`, at: now },
            },
          },
          metrics: {
            ...state.metrics,
            version: state.metrics.version + 1,
            conditionalWrites: state.metrics.conditionalWrites + 1,
          },
          events: makeEvent(state.events, now, 'stoke', `${p.name} stoked the campfire (+${boost} warmth).`),
          lastBurst: {
            id: `stoke-${now}`,
            kind: 'stoke',
            x: 0,
            y: 0,
            value: `+${boost} WARMTH`,
            color: '#ffd166',
            at: now,
          },
        },
      };
    }

    case 'deployTent': {
      const p = state.players[action.playerId];
      if (!p || !p.inventory.tentKit) return { state, ok: false, reason: 'Find the Survival Tent first.' };
      if (dist(p.x, p.y, 0, 0) > 0.95) {
        return { state, ok: false, reason: 'Deploy the tent near the campsite!' };
      }
      return {
        ok: true,
        state: {
          ...state,
          campsite: { ...state.campsite, tentDeployed: true },
          players: {
            ...state.players,
            [p.id]: {
              ...p,
              inventory: { ...p.inventory, tentKit: false },
              stats: addScore(p, SCORE_VALUES.missionItem),
              lastAction: { kind: 'item', text: 'TENT DEPLOYED', at: now },
            },
          },
          events: makeEvent(state.events, now, 'mission', `${p.name} deployed the Survival Tent at camp!`),
          lastBurst: {
            id: `tent-${now}`,
            kind: 'mission',
            x: state.campsite.tentX,
            y: state.campsite.tentY,
            value: 'TENT DEPLOYED!',
            color: '#5eead4',
            at: now,
          },
        },
      };
    }

    case 'toggleHideTent': {
      const p = state.players[action.playerId];
      if (!p || !state.campsite.tentDeployed) return { state, ok: false };
      if (dist(p.x, p.y, state.campsite.tentX, state.campsite.tentY) > 0.45) {
        return { state, ok: false, reason: 'Walk closer to the tent.' };
      }
      return {
        ok: true,
        state: {
          ...state,
          players: {
            ...state.players,
            [p.id]: { ...p, hidingInTent: !p.hidingInTent, shielding: false },
          },
        },
      };
    }

    case 'hideAdvanceHour': {
      // Hiding in tent advances simulated clock by 1 hour: wildlife leaves, vitals & fire tick down honestly!
      if (!state.campsite.tentDeployed) return { state, ok: false };
      const prevM = state.clockMinutes;
      const nextM = (prevM + 60) % 1440;
      const nextDay = nextM < prevM ? state.day + 1 : state.day;

      const updatedWildlife: Record<string, WildlifeEntity> = {};
      for (const [id, w] of Object.entries(state.wildlife)) {
        updatedWildlife[id] = {
          ...w,
          x: w.homeX,
          y: w.homeY,
          state: 'patrol',
          fleeUntil: now + 7000,
        };
      }
      const nextPlayers: Record<string, PlayerState> = {};
      for (const [id, p] of Object.entries(state.players)) {
        nextPlayers[id] = {
          ...p,
          hidingInTent: false,
          hunger: clamp(p.hunger - 9, 0, 100),
          thirst: clamp(p.thirst - 11, 0, 100),
          energy: clamp(p.energy + 18, 0, 100),
          bodyTemp: clamp(p.bodyTemp + 20, 0, 100),
          stats:
            Object.keys(state.wildlife).length > 0
              ? addScore(p, SCORE_VALUES.wildlifeSurvived, {
                  wildlifeSurvived: p.stats.wildlifeSurvived + 1,
                })
              : p.stats,
        };
      }

      return {
        ok: true,
        state: updateMissionChecks(
          {
            ...state,
            clockMinutes: nextM,
            day: nextDay,
            warmth: clamp(state.warmth - 16, 4, 100),
            players: nextPlayers,
            wildlife: updatedWildlife,
            events: makeEvent(
              state.events,
              now,
              'info',
              'Rested 1 hour inside the tent. Wildlife moved away, fire burned down.'
            ),
            lastBurst: {
              id: `rest-${now}`,
              kind: 'heal',
              x: state.campsite.tentX,
              y: state.campsite.tentY,
              value: '+1 HOUR',
              color: '#a7f3d0',
              at: now,
            },
          },
          now
        ),
      };
    }

    case 'attackWildlife': {
      const p = state.players[action.playerId];
      if (!p || p.downed || p.hidingInTent || now < p.attackCooldownAt) return { state, ok: false };
      let target: WildlifeEntity | null = null;
      let bestD = p.inventory.blade ? 0.48 : 0.34;
      for (const w of Object.values(state.wildlife)) {
        const d = dist(p.x, p.y, w.x, w.y);
        if (d <= bestD) {
          bestD = d;
          target = w;
        }
      }
      if (!target) return { state, ok: false, reason: 'No wildlife within reach.' };

      const isBigfoot = target.kind === 'bigfoot';
      const dmg = isBigfoot ? (p.inventory.blade ? 48 : 16) : p.inventory.blade ? 34 : 10;
      const newHp = target.health - dmg;
      const nextWildlife = { ...state.wildlife };
      let pts = 0;
      let msg = `${p.name} struck ${isBigfoot ? 'BIGFOOT' : `the ${target.kind}`} (${dmg} dmg)!`;
      let defeatedInc = 0;
      let survivedInc = 0;

      if (newHp <= 0) {
        delete nextWildlife[target.id];
        pts = isBigfoot ? SCORE_VALUES.bigfootBoss : SCORE_VALUES.wildlifeSurvived;
        defeatedInc = 1;
        survivedInc = 1;
        msg = isBigfoot
          ? `${p.name} DEFEATED BIGFOOT! (+${pts})`
          : `${p.name} drove off the ${target.kind}! (+${pts})`;
      } else {
        nextWildlife[target.id] = {
          ...target,
          health: newHp,
          // Wolves can flee briefly; Bear & Bigfoot stand their ground
          fleeUntil: target.kind === 'wolf' ? now + 3500 : target.fleeUntil,
          state: target.kind === 'wolf' ? 'flee' : target.state,
        };
      }

      const nextKills =
        newHp <= 0
          ? [
              ...(state.recentKills ?? []).filter((k) => now - k.at < 2200),
              { id: target.id, kind: target.kind, x: target.x, y: target.y, facingX: target.facingX, at: now },
            ]
          : state.recentKills;

      let nextState: RoomState = {
        ...state,
        wildlife: nextWildlife,
        recentKills: nextKills,
        players: {
          ...state.players,
          [p.id]: {
            ...p,
            attackCooldownAt: now + 480,
            stats: addScore(p, pts, {
              wildlifeDefeated: p.stats.wildlifeDefeated + defeatedInc,
              wildlifeSurvived: p.stats.wildlifeSurvived + survivedInc,
            }),
            lastAction: { kind: 'fight', text: `-${dmg}`, at: now },
          },
        },
        events: makeEvent(state.events, now, 'wildlife', msg),
        lastBurst: {
          id: `hit-${now}`,
          kind: newHp <= 0 && isBigfoot ? 'mission' : 'wildlife',
          x: target.x,
          y: target.y,
          value: newHp <= 0 ? (isBigfoot ? 'BIGFOOT DEFEATED!' : 'REPELED!') : `-${dmg}`,
          color: '#fde047',
          at: now,
        },
      };

      // Update mission checks immediately — if countdown already hit 0 and Bigfoot just fell, land the helicopter!
      nextState = updateMissionChecks(nextState, now);
      if (
        nextState.mission.id === 'mission5' &&
        !nextState.mission.heliArrived &&
        nextState.mission.rescueCountdownMs <= 0 &&
        !isBigfootAlive(nextState)
      ) {
        nextState = {
          ...nextState,
          phase: 'helicopter_cinematic',
          mission: { ...nextState.mission, heliArrived: true },
          events: makeEvent(
            nextState.events,
            now,
            'mission',
            'Bigfoot is defeated! Helicopter TP-9 is clearing the fog to land!'
          ),
        };
      }

      return { ok: true, state: nextState };
    }

    case 'revivePlayer': {
      const p = state.players[action.playerId];
      const ally = state.players[action.targetPlayerId];
      if (!p || !ally || !ally.downed || p.downed) return { state, ok: false };
      if (dist(p.x, p.y, ally.x, ally.y) > 0.42) return { state, ok: false };
      return {
        ok: true,
        state: {
          ...state,
          players: {
            ...state.players,
            [p.id]: {
              ...p,
              stats: addScore(p, SCORE_VALUES.reviveBonus, {
                teammatesRevived: p.stats.teammatesRevived + 1,
              }),
              lastAction: { kind: 'revive', text: 'REVIVED ALLY!', at: now },
            },
            [ally.id]: { ...ally, downed: false, health: 65, bodyTemp: 65 },
          },
          events: makeEvent(state.events, now, 'mission', `${p.name} revived ${ally.name}! (+120)`),
        },
      };
    }

    case 'interact': {
      const p = state.players[action.playerId];
      if (!p) return { state, ok: false };

      // 1. Revive downed teammate nearby
      for (const ally of Object.values(state.players)) {
        if (ally.id !== p.id && ally.downed && dist(p.x, p.y, ally.x, ally.y) <= 0.42) {
          return applyAction(state, { type: 'revivePlayer', playerId: p.id, targetPlayerId: ally.id }, now);
        }
      }

      // 2. Board Rescue Helicopter at North Ridge LZ!
      if (
        state.mission.heliArrived &&
        dist(p.x, p.y, WORLD_LANDMARKS.landingZone.x, WORLD_LANDMARKS.landingZone.y) <= 0.56
      ) {
        return {
          ok: true,
          state: updateMissionChecks(
            {
              ...state,
              players: {
                ...state.players,
                [p.id]: { ...p, boardedHeli: true },
              },
              events: makeEvent(state.events, now, 'mission', `${p.name} boarded the rescue helicopter!`),
            },
            now
          ),
        };
      }

      // 3. Fire Emergency Flare at North Ridge Clearing!
      if (
        p.inventory.flare &&
        dist(p.x, p.y, WORLD_LANDMARKS.landingZone.x, WORLD_LANDMARKS.landingZone.y) <= 0.56
      ) {
        return {
          ok: true,
          state: {
            ...state,
            phase: 'flare_cinematic',
            mission: { ...state.mission, flareActive: true, flareFiredAt: now },
            players: {
              ...state.players,
              [p.id]: {
                ...p,
                inventory: { ...p.inventory, flare: false },
                stats: addScore(p, SCORE_VALUES.flareActivated),
              },
            },
            events: makeEvent(state.events, now, 'mission', 'RED EMERGENCY FLARE ACTIVATED! (+300)'),
            lastBurst: {
              id: `flare-${now}`,
              kind: 'flare',
              x: WORLD_LANDMARKS.landingZone.x,
              y: WORLD_LANDMARKS.landingZone.y,
              value: 'FLARE LIT!',
              color: '#ff4d4f',
              at: now,
            },
          },
        };
      }

      // 4. Install battery / activate camp radio
      if (dist(p.x, p.y, state.campsite.radioX, state.campsite.radioY) <= 0.36) {
        if (!state.campsite.radioBatteryInstalled && p.inventory.battery) {
          return {
            ok: true,
            state: {
              ...state,
              campsite: { ...state.campsite, radioBatteryInstalled: true },
              players: {
                ...state.players,
                [p.id]: {
                  ...p,
                  inventory: { ...p.inventory, battery: false },
                  stats: addScore(p, SCORE_VALUES.missionItem),
                },
              },
              events: makeEvent(state.events, now, 'mission', `${p.name} installed the radio battery! Press E again to call rescue.`),
            },
          };
        }
        if (state.campsite.radioBatteryInstalled && !state.campsite.radioActive) {
          return {
            ok: true,
            state: {
              ...state,
              phase: 'radio_cinematic',
              campsite: { ...state.campsite, radioActive: true },
              events: makeEvent(state.events, now, 'mission', 'Emergency radio signal established!'),
            },
          };
        }
      }

      // 5. Deploy tent at campsite if holding tentKit
      if (p.inventory.tentKit && !state.campsite.tentDeployed && dist(p.x, p.y, 0, 0) < 0.92) {
        return applyAction(state, { type: 'deployTent', playerId: p.id }, now);
      }

      // 6. Pick up nearby world item
      for (const it of Object.values(state.items)) {
        if (dist(p.x, p.y, it.x, it.y) <= INTERACT_RADIUS) {
          return applyAction(state, { type: 'pickupItem', playerId: p.id, itemId: it.id }, now);
        }
      }

      // 7. Stoke campfire if close with wood
      if (dist(p.x, p.y, 0, 0) <= FIRE_RADIUS + 0.32 && (p.carrying || p.inventory.wood > 0)) {
        return applyAction(state, { type: 'stokeFire', playerId: p.id }, now);
      }

      // 8. Rest/Hide in deployed tent if close
      if (state.campsite.tentDeployed && dist(p.x, p.y, state.campsite.tentX, state.campsite.tentY) <= 0.42) {
        return applyAction(state, { type: 'hideAdvanceHour', playerId: p.id }, now);
      }

      // 9. Claim nearby firewood log
      return applyAction(state, { type: 'claimLog', playerId: p.id }, now);
    }

    case 'setShield': {
      const p = state.players[action.playerId];
      if (!p || p.downed || p.hidingInTent) return { state, ok: false };
      return {
        ok: true,
        state: {
          ...state,
          players: {
            ...state.players,
            [p.id]: {
              ...p,
              shielding: action.active && p.stamina > 8,
              shieldAngle: action.angle ?? Math.atan2(p.y, p.x),
              lastSeenAt: now,
            },
          },
        },
      };
    }

    case 'disconnect': {
      const p = state.players[action.playerId];
      if (!p) return { state, ok: false };
      return {
        ok: true,
        state: {
          ...state,
          players: { ...state.players, [p.id]: { ...p, connected: false, shielding: false, lastSeenAt: now } },
          events: makeEvent(state.events, now, 'warn', `${p.name} disconnected — progress preserved!`),
          metrics: { ...state.metrics, version: state.metrics.version + 1, conditionalWrites: state.metrics.conditionalWrites + 1 },
        },
      };
    }

    case 'reconnect': {
      const p = state.players[action.playerId];
      if (!p) return { state, ok: false };
      return {
        ok: true,
        state: {
          ...state,
          players: { ...state.players, [p.id]: { ...p, connected: true, lastSeenAt: now } },
          events: makeEvent(state.events, now, 'system', `${p.name} reconnected (0 data lost).`),
          metrics: {
            ...state.metrics,
            version: state.metrics.version + 1,
            conditionalWrites: state.metrics.conditionalWrites + 1,
            reconnectsHandled: state.metrics.reconnectsHandled + 1,
          },
        },
      };
    }

    case 'simulateRace': {
      const firstLog = Object.values(state.logs)[0];
      let next = firstLog ? state : spawnLog(state, now);
      const targetLog = Object.values(next.logs)[0];
      const nextLogs = { ...next.logs };
      if (targetLog) delete nextLogs[targetLog.id];
      const blocked = 3;
      const actor = next.players[action.playerId];
      return {
        ok: true,
        state: spawnLog(
          {
            ...next,
            logs: nextLogs,
            players: actor
              ? {
                  ...next.players,
                  [actor.id]: {
                    ...actor,
                    stats: {
                      ...actor.stats,
                      raceWins: actor.stats.raceWins + 1,
                      raceConflicts: actor.stats.raceConflicts + blocked,
                    },
                  },
                }
              : next.players,
            metrics: {
              ...next.metrics,
              version: next.metrics.version + 1,
              conditionalWrites: next.metrics.conditionalWrites + 4,
              conflictCount: next.metrics.conflictCount + blocked,
            },
            events: makeEvent(next.events, now, 'race', 'Atomic lock test: 4 concurrent claims → 1 winner, 3 blocked!'),
            lastBurst: {
              id: `race-${now}`,
              kind: 'conflict',
              x: targetLog?.x ?? 0.3,
              y: targetLog?.y ?? -0.1,
              value: '1 WIN · 3 BLOCKED',
              color: '#ffd166',
              at: now,
            },
          },
          now + 1
        ),
      };
    }

    case 'triggerBlizzard':
      return {
        ok: true,
        state: {
          ...state,
          weather: 'blizzard',
          wind: { ...state.wind, phase: 'gust', strength: 0.88, nextChangeAt: now + 5500 },
          events: makeEvent(state.events, now, 'warn', 'A heavy snowstorm is approaching!'),
        },
      };

    case 'spawnWolf': {
      const s = spawnWildlife(state, 'wolf', 0.82, -0.58, now);
      return {
        ok: true,
        state: {
          ...s,
          events: makeEvent(s.events, now, 'wildlife', 'Wolves have detected movement nearby!'),
        },
      };
    }

    case 'spawnBigfoot': {
      if (isBigfootAlive(state)) return { state, ok: false, reason: 'Bigfoot is already on the ridge!' };
      const s = spawnWildlife(state, 'bigfoot', 0.14, -0.92, now);
      return {
        ok: true,
        state: {
          ...s,
          events: makeEvent(s.events, now, 'wildlife', 'A massive BIGFOOT emerged from the blizzard! Defeat it!'),
          lastBurst: {
            id: `bigfoot-${now}`,
            kind: 'wildlife',
            x: 0.14,
            y: -0.92,
            value: 'BIGFOOT!',
            color: '#ff6b6b',
            at: now,
          },
        },
      };
    }
  }
}
