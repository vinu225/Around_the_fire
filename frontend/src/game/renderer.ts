/**
 * Keep the Fire Alive: Lost in Taipei — 60 FPS HTML5 Canvas World Renderer.
 * Preserves the original campfire, parallax mountains, swaying pines, scarf physics,
 * windward shield arc, footprints, embers & frost vignette — and adds:
 *  - Smooth camera follow across the explorable Taipei mountain forest
 *  - Dynamic day/night sky cycle driven by simulated clockMinutes
 *  - Flight TP-204 aircraft wreckage, scattered luggage, Frozen Stream, North Ridge LZ
 *  - Deployable Survival Tent, Camp Radio mast, world items, Wolves & Bears
 *  - Active Red Emergency Flare beacon & Rescue Helicopter landing with searchlight
 *  - Mission landmark edge compass arrow so players never get lost in fog
 */
import { ARENA_MAX_RADIUS, CLAIM_RADIUS, FIRE_RADIUS, INTERACT_RADIUS } from '@shared/gameEngine';
import {
  ITEM_META,
  LOG_META,
  WORLD_LANDMARKS,
  type LogItem,
  type PlayerState,
  type RoomState,
  type WildlifeEntity,
  type WorldItem,
} from '@shared/types';

interface Snowflake {
  x: number;
  y: number;
  r: number;
  depth: number;
  drift: number;
  alpha: number;
}

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Footprint {
  wx: number;
  wy: number;
  angle: number;
  life: number;
}

interface FloatingText {
  wx: number;
  wy: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface TreeProp {
  wx: number;
  wy: number;
  scale: number;
  hueShift: number;
  swayOffset: number;
}

interface StoneProp {
  wx: number;
  wy: number;
  scale: number;
  hasPebble: boolean;
}

interface BorderProp {
  kind: 'mountain' | 'giantBoulder' | 'denseTree' | 'fallenTree';
  wx: number;
  wy: number;
  scale: number;
  angle: number; // Tangent orientation for fallen trunks or seed tilt
  variant: number;
}

interface DyingWildlifeAnim {
  id: string;
  kind: 'wolf' | 'bear' | 'bigfoot';
  wx: number;
  wy: number;
  facingX: number;
  startedAt: number;
}

interface InterpolatedPlayer {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  bob: number;
  lastFp: number;
  scarf: { x: number; y: number }[];
}

export class WinterRenderer {
  private snowflakes: Snowflake[] = [];
  private embers: Ember[] = [];
  private footprints: Footprint[] = [];
  private floats: FloatingText[] = [];
  private trees: TreeProp[] = [];
  private stones: StoneProp[] = [];
  private borderProps: BorderProp[] = [];
  private dyingAnims = new Map<string, DyingWildlifeAnim>();
  private playerVisuals = new Map<string, InterpolatedPlayer>();
  private windStreaks: { x: number; y: number; len: number; speed: number; alpha: number }[] = [];
  private lastBurstId = '';
  private shake = 0;
  private time = 0;
  private camX = 0;
  private camY = 0;
  private smoothedWindAngle = 0.35;
  private smoothedWindStrength = 0.14;
  private smoothedWarmth = 70;
  private scale = 280;
  private centerX = 0;
  private centerY = 0;

  constructor() {
    for (let i = 0; i < 160; i++) {
      this.snowflakes.push({
        x: Math.random(),
        y: Math.random(),
        r: 1.1 + Math.random() * 2.8,
        depth: 0.35 + Math.random() * 0.85,
        drift: Math.random() * Math.PI * 2,
        alpha: 0.22 + Math.random() * 0.68,
      });
    }
    for (let i = 0; i < 24; i++) {
      this.windStreaks.push({
        x: Math.random(),
        y: Math.random(),
        len: 42 + Math.random() * 96,
        speed: 0.65 + Math.random() * 0.8,
        alpha: 0.08 + Math.random() * 0.22,
      });
    }

    // Forest ring & scattered pines across the Taipei mountain valley (keep landmarks open!)
    const landmarks = Object.values(WORLD_LANDMARKS);
    let seed = 4219;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    // Interior forest pines (stay inside the natural outer border)
    for (let i = 0; i < 165; i++) {
      const a = rand() * Math.PI * 2;
      const r = 0.72 + Math.pow(rand(), 0.8) * (ARENA_MAX_RADIUS - 1.05);
      const wx = Math.cos(a) * r;
      const wy = Math.sin(a) * r;
      const tooClose = landmarks.some((lm) => Math.hypot(wx - lm.x, wy - lm.y) < lm.radius * 0.92);
      if (tooClose) continue;
      this.trees.push({
        wx,
        wy,
        scale: 0.76 + rand() * 0.52,
        hueShift: (rand() - 0.5) * 16,
        swayOffset: rand() * Math.PI * 2,
      });
    }
    this.trees.sort((a, b) => a.wy - b.wy);

    // CONTINUOUS 360° NATURAL VALLEY BOUNDARY (replaces dotted circle!)
    // 4 seamlessly overlapping sections:
    //   North (1.15π–1.82π): Mountain Ridge & Giant Boulders
    //   East  (1.82π–0.34π): Dense Pine Forest Wall
    //   South (0.34π–0.80π): Fallen Trees & Deadfall Timber Barrier
    //   West  (0.80π–1.15π): Giant Boulders & Pine Transition
    const seamOverlap = 0.12;
    const isInAngle = (a: number, start: number, end: number) => {
      const n = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      if (start <= end) return n >= start && n <= end;
      return n >= start || n <= end;
    };

    // Pass 1: Continuous inner/mid rim packing with zero gaps (every ~0.045 rad)
    const rimSteps = 144;
    for (let i = 0; i < rimSteps; i++) {
      const a = (i / rimSteps) * Math.PI * 2;
      const jitterR = (rand() - 0.5) * 0.14;
      const rimR = ARENA_MAX_RADIUS + 0.14 + jitterR;
      const wx = Math.cos(a) * rimR;
      const wy = Math.sin(a) * rimR;

      const inMountain = isInAngle(a, Math.PI * 1.15 - seamOverlap, Math.PI * 1.82 + seamOverlap);
      const inEastForest = isInAngle(a, Math.PI * 1.82 - seamOverlap, Math.PI * 0.34 + seamOverlap);
      const inFallen = isInAngle(a, Math.PI * 0.34 - seamOverlap, Math.PI * 0.8 + seamOverlap);
      const inWestBoulders = isInAngle(a, Math.PI * 0.8 - seamOverlap, Math.PI * 1.15 + seamOverlap);

      if (inMountain) {
        // Jagged mountains backed by giant boulders
        if (i % 3 === 0) {
          this.borderProps.push({
            kind: 'mountain',
            wx: Math.cos(a) * (ARENA_MAX_RADIUS + 0.44 + rand() * 0.2),
            wy: Math.sin(a) * (ARENA_MAX_RADIUS + 0.44 + rand() * 0.2),
            scale: 1.05 + rand() * 0.55,
            angle: (rand() - 0.5) * 0.15,
            variant: i % 3,
          });
        }
        this.borderProps.push({
          kind: 'giantBoulder',
          wx: Math.cos(a) * (ARENA_MAX_RADIUS + 0.14 + rand() * 0.12),
          wy: Math.sin(a) * (ARENA_MAX_RADIUS + 0.14 + rand() * 0.12),
          scale: 0.92 + rand() * 0.48,
          angle: (rand() - 0.5) * 0.4,
          variant: i % 2,
        });
      }

      if (inEastForest) {
        // Tight double-layered impassable dense pine forest wall
        this.borderProps.push({
          kind: 'denseTree',
          wx,
          wy,
          scale: 1.05 + rand() * 0.46,
          angle: (rand() - 0.5) * 14,
          variant: i % 3,
        });
        if (i % 2 === 0) {
          const backR = ARENA_MAX_RADIUS + 0.48 + rand() * 0.22;
          this.borderProps.push({
            kind: 'denseTree',
            wx: Math.cos(a + 0.02) * backR,
            wy: Math.sin(a + 0.02) * backR,
            scale: 1.2 + rand() * 0.48,
            angle: (rand() - 0.5) * 14,
            variant: (i + 1) % 3,
          });
        }
      }

      if (inFallen) {
        // Continuous deadfall barrier of fallen snow-covered trunks tangent to the circle
        if (i % 2 === 0) {
          const tangent = a + Math.PI / 2 + (rand() - 0.5) * 0.22;
          this.borderProps.push({
            kind: 'fallenTree',
            wx: Math.cos(a) * (ARENA_MAX_RADIUS + 0.12 + rand() * 0.1),
            wy: Math.sin(a) * (ARENA_MAX_RADIUS + 0.12 + rand() * 0.1),
            scale: 0.98 + rand() * 0.36,
            angle: tangent,
            variant: i % 2,
          });
        }
        // Secondary outer deadfall / boulder backing so zero horizon gaps appear
        if (i % 3 === 1) {
          this.borderProps.push({
            kind: 'giantBoulder',
            wx: Math.cos(a) * (ARENA_MAX_RADIUS + 0.34 + rand() * 0.14),
            wy: Math.sin(a) * (ARENA_MAX_RADIUS + 0.34 + rand() * 0.14),
            scale: 0.8 + rand() * 0.35,
            angle: (rand() - 0.5) * 0.3,
            variant: i % 2,
          });
        }
      }

      if (inWestBoulders) {
        this.borderProps.push({
          kind: 'giantBoulder',
          wx: Math.cos(a) * (ARENA_MAX_RADIUS + 0.12 + rand() * 0.14),
          wy: Math.sin(a) * (ARENA_MAX_RADIUS + 0.12 + rand() * 0.14),
          scale: 1.0 + rand() * 0.48,
          angle: (rand() - 0.5) * 0.35,
          variant: i % 2,
        });
        if (i % 2 === 0) {
          this.borderProps.push({
            kind: 'denseTree',
            wx: Math.cos(a) * (ARENA_MAX_RADIUS + 0.46 + rand() * 0.18),
            wy: Math.sin(a) * (ARENA_MAX_RADIUS + 0.46 + rand() * 0.18),
            scale: 1.12 + rand() * 0.42,
            angle: (rand() - 0.5) * 14,
            variant: i % 3,
          });
        }
      }
    }
    this.borderProps.sort((a, b) => a.wy - b.wy);

    // Seed crisp rounded white snow stones matching the reference art
    const presetStones: [number, number, number, boolean][] = [
      [-0.72, -0.14, 1.0, true],
      [0.82, -0.35, 0.9, true],
      [-0.45, 0.62, 1.05, false],
      [0.58, 0.72, 0.85, true],
      [-1.58, 0.25, 1.1, true],
      [1.62, -0.38, 0.95, false],
      [0.42, -0.92, 0.9, true],
      [-0.86, -0.82, 0.82, false],
      [1.48, 0.65, 1.0, true],
    ];
    for (const [wx, wy, scale, hasPebble] of presetStones) {
      this.stones.push({ wx, wy, scale, hasPebble });
    }
    for (let i = 0; i < 38; i++) {
      const a = rand() * Math.PI * 2;
      const r = 0.78 + rand() * 3.35;
      const wx = Math.cos(a) * r;
      const wy = Math.sin(a) * r;
      if (landmarks.some((lm) => Math.hypot(wx - lm.x, wy - lm.y) < lm.radius * 0.68)) continue;
      this.stones.push({ wx, wy, scale: 0.68 + rand() * 0.42, hasPebble: rand() > 0.45 });
    }
  }

  public screenToWorld(clientX: number, clientY: number, rect: DOMRect): { x: number; y: number } {
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    return {
      x: this.camX + (px - this.centerX) / this.scale,
      y: this.camY + (py - this.centerY) / (this.scale * 0.78),
    };
  }

  private toScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: this.centerX + (wx - this.camX) * this.scale,
      y: this.centerY + (wy - this.camY) * (this.scale * 0.78),
    };
  }

  private spawnFloat(wx: number, wy: number, text: string, color: string, scale = 1) {
    this.floats.push({ wx, wy: wy - 0.08, vy: -0.22, text, color, life: 0, maxLife: 1.25, scale });
  }

  private spawnBurst(wx: number, wy: number, color: string, count = 20, speed = 135) {
    const p = this.toScreen(wx, wy);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.35 + Math.random() * 0.85) * speed;
      this.embers.push({
        x: p.x,
        y: p.y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 42,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.55,
        size: 2 + Math.random() * 3.4,
        color,
      });
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dt: number,
    state: RoomState,
    localPlayerId: string,
    isTitlePreview = false
  ) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 26);

    const minDim = Math.min(width, height);
    this.centerX = width * 0.5;
    this.centerY = height * 0.53;
    this.scale = Math.max(210, Math.min(340, minDim * 0.44));

    // Smooth camera follow toward local player (or campfire on title preview)
    const me = state.players[localPlayerId];
    const targetCamX = !isTitlePreview && me && state.phase === 'playing' ? me.x * 0.96 : 0;
    const targetCamY = !isTitlePreview && me && state.phase === 'playing' ? me.y * 0.96 : 0;
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 5.2);
    this.camY += (targetCamY - this.camY) * Math.min(1, dt * 5.2);

    // Smooth atmosphere
    let aDiff = state.wind.angle - this.smoothedWindAngle;
    while (aDiff > Math.PI) aDiff -= Math.PI * 2;
    while (aDiff < -Math.PI) aDiff += Math.PI * 2;
    this.smoothedWindAngle += aDiff * Math.min(1, dt * 4);
    this.smoothedWindStrength += (state.wind.strength - this.smoothedWindStrength) * Math.min(1, dt * 3.5);
    this.smoothedWarmth += (state.warmth - this.smoothedWarmth) * Math.min(1, dt * 5);

    // Authoritative burst FX
    if (state.lastBurst && state.lastBurst.id !== this.lastBurstId) {
      this.lastBurstId = state.lastBurst.id;
      const b = state.lastBurst;
      this.spawnBurst(b.x, b.y, b.color ?? '#ffd166', b.kind === 'flare' ? 42 : 20, b.kind === 'flare' ? 220 : 140);
      this.spawnFloat(b.x, b.y, b.value ?? '', b.color ?? '#fff5d6', b.kind === 'mission' || b.kind === 'flare' ? 1.3 : 1);
      if (b.kind === 'stoke' || b.kind === 'gust-hit' || b.kind === 'wildlife' || b.kind === 'flare') {
        this.shake = Math.min(10, b.kind === 'gust-hit' ? 7 : 5);
      }
    }

    // Daylight factor (0 = deep night, 1 = crisp midday)
    const hr = (state.clockMinutes % 1440) / 60;
    let daylight = 0;
    if (hr >= 6 && hr <= 18) {
      daylight = Math.sin(((hr - 6) / 12) * Math.PI);
    } else if (hr > 5 && hr < 6) {
      daylight = (hr - 5) * 0.4;
    } else if (hr > 18 && hr < 19.5) {
      daylight = Math.max(0, 1 - (hr - 18) / 1.5) * 0.45;
    }

    ctx.save();
    if (this.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.shake * 2, (Math.random() - 0.5) * this.shake * 2);
    }

    // 1. Snow terrain base with day/night tint
    const bgR = Math.round(14 + daylight * 105);
    const bgG = Math.round(24 + daylight * 118);
    const bgB = Math.round(44 + daylight * 124);
    ctx.fillStyle = `rgb(${bgR},${bgG},${bgB})`;
    ctx.fillRect(0, 0, width, height);

    // Subtle snow contour drifts across world
    this.drawSnowContours(ctx, daylight);

    // 2. Frozen Stream (East)
    this.drawFrozenStream(ctx, daylight);

    // 3. North Ridge Open Clearing (LZ Helipad)
    this.drawLandingZone(ctx, state);

    // 4. Campfire warm snow pool
    this.drawFirelightPool(ctx, state);

    // 5. Footprints
    this.drawFootprints(ctx, dt);

    // 6. Diegetic camp rings & windward shield arc
    this.drawArenaGuides(ctx, state, localPlayerId);

    // 7. Depth-sorted world entities
    const drawables: { sortY: number; draw: () => void }[] = [];

    // Pines
    for (const tree of this.trees) {
      const p = this.toScreen(tree.wx, tree.wy);
      if (p.x < -120 || p.x > width + 120 || p.y < -140 || p.y > height + 160) continue;
      drawables.push({ sortY: p.y, draw: () => this.drawTree(ctx, tree, p.x, p.y, daylight) });
    }

    // Continuous natural valley boundary (mountains, giant boulders, dense forest, fallen trees)
    for (const bp of this.borderProps) {
      const p = this.toScreen(bp.wx, bp.wy);
      if (p.x < -210 || p.x > width + 210 || p.y < -230 || p.y > height + 210) continue;
      drawables.push({
        sortY: p.y + (bp.kind === 'mountain' ? -24 : bp.kind === 'fallenTree' ? 2 : 0),
        draw: () => this.drawBorderProp(ctx, bp, p.x, p.y, daylight),
      });
    }

    // Rounded snow-covered stones & pebbles (from reference art)
    for (const stone of this.stones) {
      const p = this.toScreen(stone.wx, stone.wy);
      if (p.x < -80 || p.x > width + 80 || p.y < -80 || p.y > height + 80) continue;
      drawables.push({ sortY: p.y - 2, draw: () => this.drawStone(ctx, stone, p.x, p.y) });
    }

    // Aircraft wreckage (West)
    const crashP = this.toScreen(WORLD_LANDMARKS.crashSite.x, WORLD_LANDMARKS.crashSite.y);
    drawables.push({ sortY: crashP.y + 12, draw: () => this.drawWreckage(ctx, crashP.x, crashP.y) });

    // Camp radio station
    const radioP = this.toScreen(state.campsite.radioX, state.campsite.radioY);
    drawables.push({ sortY: radioP.y + 6, draw: () => this.drawRadioStation(ctx, state, radioP.x, radioP.y) });

    // Survival tent (if deployed)
    if (state.campsite.tentDeployed) {
      const tentP = this.toScreen(state.campsite.tentX, state.campsite.tentY);
      drawables.push({ sortY: tentP.y + 10, draw: () => this.drawTent(ctx, tentP.x, tentP.y, state) });
    }

    // Campfire centerpiece
    const fireP = this.toScreen(0, 0);
    drawables.push({ sortY: fireP.y + 6, draw: () => this.drawCampfire(ctx, fireP.x, fireP.y, state) });

    // Firewood logs
    for (const log of Object.values(state.logs)) {
      const p = this.toScreen(log.x, log.y);
      const isNear = me ? Math.hypot(me.x - log.x, me.y - log.y) <= CLAIM_RADIUS : false;
      drawables.push({ sortY: p.y, draw: () => this.drawLog(ctx, log, p.x, p.y, isNear) });
    }

    // Collectible World Items (Tent kit, Food, Water, Blade, Battery, Flare, Medkit)
    for (const item of Object.values(state.items)) {
      const p = this.toScreen(item.x, item.y);
      const isNear = me ? Math.hypot(me.x - item.x, me.y - item.y) <= INTERACT_RADIUS : false;
      drawables.push({ sortY: p.y + 1, draw: () => this.drawWorldItem(ctx, item, p.x, p.y, isNear) });
    }

    // Sync authoritative kill events into local smooth 1.4s kill animations
    const nowMs = Date.now();
    for (const kill of state.recentKills ?? []) {
      if (!this.dyingAnims.has(kill.id) && nowMs - kill.at < 1800) {
        this.dyingAnims.set(kill.id, {
          id: kill.id,
          kind: kill.kind,
          wx: kill.x,
          wy: kill.y,
          facingX: kill.facingX,
          startedAt: this.time,
        });
        this.spawnBurst(kill.x, kill.y, kill.kind === 'bigfoot' ? '#fde68a' : '#e2e8f0', 24, 150);
        this.shake = Math.min(10, kill.kind === 'bigfoot' ? 9 : 4.5);
      }
    }
    for (const [id, anim] of this.dyingAnims.entries()) {
      const elapsed = this.time - anim.startedAt;
      if (elapsed > 1.45) {
        this.dyingAnims.delete(id);
        continue;
      }
      const p = this.toScreen(anim.wx, anim.wy);
      drawables.push({ sortY: p.y + 3, draw: () => this.drawDyingWildlife(ctx, anim, p.x, p.y, elapsed) });
    }

    // Wildlife (Wolves, Bears & Bigfoot)
    for (const w of Object.values(state.wildlife)) {
      const p = this.toScreen(w.x, w.y);
      drawables.push({ sortY: p.y + 4, draw: () => this.drawWildlife(ctx, w, p.x, p.y) });
    }

    // Players
    for (const player of Object.values(state.players)) {
      if (player.hidingInTent || player.boardedHeli) continue;
      const v = this.updatePlayerVisual(player, dt);
      const p = this.toScreen(v.x, v.y);
      drawables.push({
        sortY: p.y + 5,
        draw: () => this.drawPlayer(ctx, player, v, p.x, p.y, player.id === localPlayerId, state),
      });
    }

    // Rescue Helicopter hovering/landed at LZ
    if (state.mission.heliArrived) {
      const lzP = this.toScreen(WORLD_LANDMARKS.landingZone.x, WORLD_LANDMARKS.landingZone.y);
      drawables.push({ sortY: lzP.y + 18, draw: () => this.drawHelicopter(ctx, lzP.x, lzP.y) });
    }

    drawables.sort((a, b) => a.sortY - b.sortY);
    for (const d of drawables) d.draw();

    // 8. Red Emergency Flare sky beam (when lit!)
    if (state.mission.flareActive) {
      const lz = this.toScreen(WORLD_LANDMARKS.landingZone.x, WORLD_LANDMARKS.landingZone.y);
      const fg = ctx.createRadialGradient(lz.x, lz.y - 25, 10, lz.x, lz.y - 25, 290);
      fg.addColorStop(0, 'rgba(255, 70, 70, 0.55)');
      fg.addColorStop(0.4, 'rgba(255, 45, 45, 0.16)');
      fg.addColorStop(1, 'rgba(255, 40, 40, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(lz.x, lz.y - 25, 290, 0, Math.PI * 2);
      ctx.fill();
    }

    // 9. Rising embers & burst sparks
    this.updateAndDrawEmbers(ctx, dt, state);

    // 10. Weather snow, wind streaks & fog overlay
    this.updateAndDrawSnowAndFog(ctx, width, height, dt, state, daylight);

    // 11. Floating world labels
    this.drawFloats(ctx, dt);

    // 12. Frost vignette + objective compass arrow
    this.drawAtmosphereAndCompass(ctx, width, height, state, localPlayerId, isTitlePreview);

    ctx.restore();
  }

  private drawSnowContours(ctx: CanvasRenderingContext2D, daylight: number) {
    ctx.save();
    ctx.fillStyle = `rgba(220, 236, 252, ${0.04 + daylight * 0.14})`;
    const drifts = [
      [-0.8, -0.9, 0.55, 0.3],
      [0.9, -0.6, 0.65, 0.35],
      [-1.1, 0.7, 0.7, 0.38],
      [0.6, 0.9, 0.85, 0.42],
      [-2.1, -1.6, 0.95, 0.48],
      [2.2, -1.4, 0.9, 0.45],
      [-2.2, 1.8, 1.0, 0.5],
      [2.0, 1.9, 0.95, 0.46],
      [-3.4, -0.4, 1.15, 0.58],
      [3.4, 0.5, 1.1, 0.55],
      [-1.2, -3.2, 1.15, 0.55],
      [1.4, 3.2, 1.12, 0.54],
    ];
    for (const [wx, wy, rx, ry] of drifts) {
      const p = this.toScreen(wx, wy);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx * this.scale, ry * this.scale * 0.78, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawBorderProp(
    ctx: CanvasRenderingContext2D,
    bp: BorderProp,
    x: number,
    y: number,
    daylight: number
  ) {
    if (bp.kind === 'mountain') {
      this.drawBorderMountain(ctx, bp, x, y, daylight);
    } else if (bp.kind === 'giantBoulder') {
      this.drawBorderBoulder(ctx, bp, x, y, daylight);
    } else if (bp.kind === 'fallenTree') {
      this.drawFallenTree(ctx, bp, x, y);
    } else {
      this.drawTree(
        ctx,
        { wx: bp.wx, wy: bp.wy, scale: bp.scale, hueShift: bp.angle, swayOffset: bp.variant * 2.1 },
        x,
        y,
        daylight
      );
    }
  }

  private drawBorderMountain(
    ctx: CanvasRenderingContext2D,
    bp: BorderProp,
    x: number,
    y: number,
    daylight: number
  ) {
    const s = bp.scale;
    const h = (118 + bp.variant * 18) * s;
    const w = (74 + bp.variant * 10) * s;
    ctx.save();
    ctx.translate(x, y);

    // Base shadow skirt
    ctx.fillStyle = 'rgba(8, 14, 26, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 12, w * 0.92, 22 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark slate mountain crag body
    const shadeR = Math.round(46 + daylight * 28);
    const shadeG = Math.round(60 + daylight * 32);
    const shadeB = Math.round(82 + daylight * 36);
    ctx.fillStyle = `rgb(${shadeR},${shadeG},${shadeB})`;
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-w, 12);
    ctx.lineTo(-w * 0.52, -h * 0.52);
    ctx.lineTo(0, -h);
    ctx.lineTo(w * 0.48, -h * 0.46);
    ctx.lineTo(w, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sunlit snowy left facet
    ctx.fillStyle = `rgba(232, 242, 252, ${0.84 + daylight * 0.12})`;
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(-w * 0.52, -h * 0.52);
    ctx.lineTo(-w * 0.16, -h * 0.36);
    ctx.lineTo(-w * 0.04, -h * 0.5);
    ctx.lineTo(w * 0.12, -h * 0.38);
    ctx.lineTo(w * 0.24, -h * 0.54);
    ctx.closePath();
    ctx.fill();

    // Deep cool right shadow plane
    ctx.fillStyle = 'rgba(22, 34, 54, 0.34)';
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(w * 0.48, -h * 0.46);
    ctx.lineTo(w, 12);
    ctx.lineTo(w * 0.08, 12);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawBorderBoulder(
    ctx: CanvasRenderingContext2D,
    bp: BorderProp,
    x: number,
    y: number,
    daylight: number
  ) {
    const s = bp.scale;
    ctx.save();
    ctx.translate(x, y);

    // Contact shadow
    ctx.fillStyle = 'rgba(6, 12, 24, 0.46)';
    ctx.beginPath();
    ctx.ellipse(2 * s, 10 * s, 40 * s, 13 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Giant faceted granite boulder
    const rBase = Math.round(88 + daylight * 24);
    const gBase = Math.round(102 + daylight * 24);
    const bBase = Math.round(122 + daylight * 24);
    ctx.fillStyle = `rgb(${rBase},${gBase},${bBase})`;
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-36 * s, 10 * s);
    ctx.lineTo(-32 * s, -16 * s);
    ctx.lineTo(-10 * s, -34 * s);
    ctx.lineTo(20 * s, -30 * s);
    ctx.lineTo(36 * s, -6 * s);
    ctx.lineTo(34 * s, 10 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Snow cap draped over top of boulder
    ctx.fillStyle = '#ebf4fc';
    ctx.beginPath();
    ctx.moveTo(-29 * s, -14 * s);
    ctx.lineTo(-10 * s, -33 * s);
    ctx.lineTo(19 * s, -29 * s);
    ctx.lineTo(27 * s, -14 * s);
    ctx.quadraticCurveTo(6 * s, -7 * s, -6 * s, -15 * s);
    ctx.quadraticCurveTo(-18 * s, -8 * s, -29 * s, -14 * s);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawFallenTree(ctx: CanvasRenderingContext2D, bp: BorderProp, x: number, y: number) {
    const s = bp.scale;
    ctx.save();
    ctx.translate(x, y);

    // Shadow under fallen trunk
    ctx.fillStyle = 'rgba(6, 12, 24, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 10 * s, 54 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    // Flatten visual rotation slightly so trunks hug isometric valley floor naturally
    ctx.rotate(Math.sin(bp.angle) * 0.28);

    // Broken twigs poking off trunk
    ctx.strokeStyle = '#3b2419';
    ctx.lineWidth = 4 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-18 * s, -4 * s);
    ctx.lineTo(-28 * s, -19 * s);
    ctx.moveTo(12 * s, -4 * s);
    ctx.lineTo(24 * s, -17 * s);
    ctx.stroke();

    // Thick fallen pine trunk
    ctx.fillStyle = '#6c4328';
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-52 * s, -11 * s, 104 * s, 21 * s, 8 * s);
    ctx.fill();
    ctx.stroke();

    // Bark grain ridge
    ctx.strokeStyle = 'rgba(42, 24, 14, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-36 * s, 1 * s);
    ctx.lineTo(34 * s, 1 * s);
    ctx.moveTo(-24 * s, 6 * s);
    ctx.lineTo(20 * s, 6 * s);
    ctx.stroke();

    // Cut / splintered end wood rings
    ctx.fillStyle = '#e2bf96';
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(50 * s, -0.5 * s, 6.5 * s, 9.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Upturned root stub on opposite end
    if (bp.variant === 0) {
      ctx.strokeStyle = '#4e2f1c';
      ctx.lineWidth = 5 * s;
      ctx.beginPath();
      ctx.moveTo(-48 * s, -4 * s);
      ctx.lineTo(-60 * s, -16 * s);
      ctx.moveTo(-48 * s, 2 * s);
      ctx.lineTo(-62 * s, 9 * s);
      ctx.stroke();
    }

    // Snow blanket draped along top of fallen trunk
    ctx.fillStyle = '#ebf4fc';
    ctx.beginPath();
    ctx.ellipse(-18 * s, -9.5 * s, 22 * s, 4.8 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(18 * s, -9.5 * s, 20 * s, 4.4 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }

  private drawStone(ctx: CanvasRenderingContext2D, stone: StoneProp, x: number, y: number) {
    const s = stone.scale;
    ctx.save();
    ctx.translate(x, y);

    // Soft dark ground contact shadow
    ctx.fillStyle = 'rgba(10, 18, 32, 0.34)';
    ctx.beginPath();
    ctx.ellipse(2 * s, 5 * s, 19 * s, 6.5 * s, 0, 0, Math.PI * 2);
    if (stone.hasPebble) {
      ctx.ellipse(21 * s, 5.5 * s, 8 * s, 3.2 * s, 0, 0, Math.PI * 2);
    }
    ctx.fill();

    // Main smooth rounded white snow boulder with subtle warm-cream top & cool-blue bevel
    ctx.fillStyle = '#d7e3f0';
    ctx.beginPath();
    ctx.moveTo(-16 * s, 4 * s);
    ctx.quadraticCurveTo(-18 * s, -12 * s, -2 * s, -13 * s);
    ctx.quadraticCurveTo(14 * s, -12 * s, 16 * s, 4 * s);
    ctx.closePath();
    ctx.fill();

    // Soft sunlit cream snow crown
    ctx.fillStyle = '#f5f4ee';
    ctx.beginPath();
    ctx.moveTo(-12 * s, -2 * s);
    ctx.quadraticCurveTo(-11 * s, -12 * s, -1 * s, -12.5 * s);
    ctx.quadraticCurveTo(10 * s, -11.5 * s, 11 * s, -2 * s);
    ctx.quadraticCurveTo(0, 2 * s, -12 * s, -2 * s);
    ctx.closePath();
    ctx.fill();

    // Faceted cool right shading plane
    ctx.fillStyle = 'rgba(155, 178, 204, 0.45)';
    ctx.beginPath();
    ctx.moveTo(0, 4 * s);
    ctx.lineTo(1 * s, -2.5 * s);
    ctx.lineTo(15.5 * s, 3.5 * s);
    ctx.closePath();
    ctx.fill();

    // Companion small rounded pebble
    if (stone.hasPebble) {
      ctx.fillStyle = '#e6eff8';
      ctx.beginPath();
      ctx.moveTo(14 * s, 5 * s);
      ctx.quadraticCurveTo(14.5 * s, -3 * s, 21 * s, -3.2 * s);
      ctx.quadraticCurveTo(27.5 * s, -3 * s, 28 * s, 5 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(20.5 * s, -0.5 * s, 5 * s, 2.2 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawFrozenStream(ctx: CanvasRenderingContext2D, daylight: number) {
    const p = this.toScreen(WORLD_LANDMARKS.stream.x, WORLD_LANDMARKS.stream.y);
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 3.8);
    ctx.save();
    ctx.translate(p.x, p.y);

    // Outer subtle shoreline snow rim
    ctx.fillStyle = 'rgba(215, 236, 252, 0.25)';
    ctx.beginPath();
    ctx.moveTo(-104, 8);
    ctx.bezierCurveTo(-110, -24, -46, -54, 18, -46);
    ctx.bezierCurveTo(88, -38, 122, -6, 98, 22);
    ctx.bezierCurveTo(78, 46, -24, 52, -74, 38);
    ctx.bezierCurveTo(-96, 32, -102, 20, -104, 8);
    ctx.closePath();
    ctx.fill();

    // Main organic kidney-shaped frozen pond
    const iceGrad = ctx.createLinearGradient(-85, -38, 95, 42);
    iceGrad.addColorStop(0, `rgba(128, 194, 238, ${0.86 + daylight * 0.1})`);
    iceGrad.addColorStop(0.55, `rgba(104, 174, 224, ${0.9})`);
    iceGrad.addColorStop(1, `rgba(146, 204, 240, ${0.86})`);
    ctx.fillStyle = iceGrad;
    ctx.beginPath();
    ctx.moveTo(-98, 6);
    ctx.bezierCurveTo(-102, -20, -48, -48, 16, -42);
    ctx.bezierCurveTo(82, -34, 114, -4, 92, 20);
    ctx.bezierCurveTo(72, 42, -22, 48, -70, 34);
    ctx.bezierCurveTo(-88, 28, -96, 18, -98, 6);
    ctx.closePath();
    ctx.fill();

    // Soft glossy diagonal ice glare sheen
    ctx.fillStyle = 'rgba(232, 248, 255, 0.38)';
    ctx.beginPath();
    ctx.ellipse(-26, -16, 48, 11, -0.22, 0, Math.PI * 2);
    ctx.fill();

    // Crisp branched ice cracks (matching reference art)
    ctx.strokeStyle = 'rgba(56, 118, 168, 0.42)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(42, -14);
    ctx.lineTo(54, -2);
    ctx.lineTo(72, -6);
    ctx.moveTo(54, -2);
    ctx.lineTo(60, 12);
    ctx.moveTo(54, -2);
    ctx.lineTo(44, 6);
    ctx.moveTo(-58, 16);
    ctx.lineTo(-42, 8);
    ctx.lineTo(-28, 14);
    ctx.stroke();

    // Highlight crack edge
    ctx.strokeStyle = 'rgba(240, 250, 255, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-18, -4);
    ctx.quadraticCurveTo(8, -10, 26, 2);
    ctx.stroke();

    // Subtle shimmering ripple ring at the WESTERN EDGE indicating water pickup spot!
    ctx.strokeStyle = `rgba(186, 242, 255, ${0.42 + pulse * 0.45})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(-92, 12, 16 + pulse * 5, 9 + pulse * 2.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    this.drawLandmarkLabel(ctx, 'FROZEN POND', -6, 56, '#bae6fd');
    ctx.restore();
  }

  private drawLandingZone(ctx: CanvasRenderingContext2D, state: RoomState) {
    const p = this.toScreen(WORLD_LANDMARKS.landingZone.x, WORLD_LANDMARKS.landingZone.y);
    ctx.save();
    ctx.translate(p.x, p.y);
    const active = state.mission.id === 'mission4' || state.mission.id === 'mission5';
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.5);

    // Wide open ridge plateau
    ctx.fillStyle = 'rgba(218, 232, 248, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 125, 68, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = active
      ? state.mission.flareActive
        ? `rgba(255, 95, 95, ${0.55 + pulse * 0.4})`
        : `rgba(253, 224, 71, ${0.45 + pulse * 0.4})`
      : 'rgba(200, 225, 255, 0.25)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 86, 46, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Painted H helipad marker
    ctx.fillStyle = active ? 'rgba(255, 250, 220, 0.72)' : 'rgba(220, 235, 255, 0.32)';
    ctx.fillRect(-16, -18, 6, 36);
    ctx.fillRect(10, -18, 6, 36);
    ctx.fillRect(-16, -3, 32, 6);

    if (state.mission.flareActive) {
      // Burning red flare stick
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-3, -12, 6, 16);
      ctx.fillStyle = '#fff5f5';
      ctx.beginPath();
      ctx.arc(0, -14, 7 + pulse * 5, 0, Math.PI * 2);
      ctx.fill();
    }

    this.drawLandmarkLabel(
      ctx,
      state.mission.heliArrived ? 'BOARD HELICOPTER [E]' : 'NORTH RIDGE LZ',
      0,
      58,
      state.mission.heliArrived ? '#86efac' : active ? '#fde047' : '#cbd5e1'
    );
    ctx.restore();
  }

  private drawWreckage(ctx: CanvasRenderingContext2D, x: number, y: number) {
    ctx.save();
    ctx.translate(x, y);

    // Ground shadow + scattered snow mounds around fuselage
    ctx.fillStyle = 'rgba(6, 12, 24, 0.46)';
    ctx.beginPath();
    ctx.ellipse(0, 22, 92, 26, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Soft snow puffs at crash base (matching reference art)
    const mounds: [number, number, number][] = [[-72, 26, 14], [-34, 28, 12], [68, 22, 13]];
    for (const [mx, my, mr] of mounds) {
      ctx.fillStyle = '#e6f1fa';
      ctx.beginPath();
      ctx.ellipse(mx, my, mr, mr * 0.52, 0, Math.PI, Math.PI * 2);
      ctx.ellipse(mx - mr * 0.4, my, mr * 0.5, mr * 0.32, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }

    // Tilted broken cream-white passenger fuselage (Flight TP-204)
    ctx.save();
    ctx.rotate(-0.16);

    // Tailfin (cream with red 3-peak mountain logo!)
    ctx.fillStyle = '#f8f2e6';
    ctx.strokeStyle = '#182030';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-48, -16);
    ctx.lineTo(-76, -56);
    ctx.quadraticCurveTo(-60, -58, -50, -50);
    ctx.lineTo(-22, -20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crimson 3-peak mountain tail logo
    ctx.strokeStyle = '#e11d48';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-62, -28);
    ctx.lineTo(-55, -39);
    ctx.lineTo(-50, -33);
    ctx.lineTo(-45, -41);
    ctx.lineTo(-39, -28);
    ctx.closePath();
    ctx.stroke();

    // Main rounded cabin body
    ctx.fillStyle = '#f8f2e6';
    ctx.strokeStyle = '#182030';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-62, -24, 132, 42, [18, 28, 24, 18]);
    ctx.fill();
    ctx.stroke();

    // Lower belly grey stripe + bold crimson airline stripe
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.roundRect(-58, 7, 124, 10, [0, 0, 14, 12]);
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-59, -1, 126, 9);

    // 4 rounded dark cabin windows
    ctx.fillStyle = '#1e293b';
    for (let i = -30; i <= 24; i += 18) {
      ctx.beginPath();
      ctx.roundRect(i, -15, 11, 9.5, 3);
      ctx.fill();
    }

    // Jagged dark hull crack near nose
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(46, -10);
    ctx.lineTo(50, -2);
    ctx.lineTo(44, 4);
    ctx.lineTo(51, 12);
    ctx.lineTo(45, 17);
    ctx.lineTo(54, 15);
    ctx.lineTo(57, 7);
    ctx.lineTo(51, 1);
    ctx.lineTo(55, -7);
    ctx.closePath();
    ctx.fill();

    // Broken wing jutting forward-left with snow blanket
    ctx.fillStyle = '#d7e6f2';
    ctx.strokeStyle = '#182030';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(-52, 8, 24, 8, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cozy snowbank piles draped along roof & tailfin edge
    ctx.fillStyle = '#e7f2fc';
    ctx.beginPath();
    ctx.ellipse(-60, -49, 14, 6, 0.55, 0, Math.PI * 2);
    ctx.ellipse(-18, -24, 22, 7.5, -0.05, 0, Math.PI * 2);
    ctx.ellipse(26, -24, 20, 7, 0.08, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Soft smoke puff drifting from damaged engine
    const cyc = (this.time * 0.65) % 1;
    ctx.fillStyle = `rgba(180, 198, 218, ${(1 - cyc) * 0.3})`;
    ctx.beginPath();
    ctx.arc(-42 + Math.sin(this.time * 2) * 8, -28 - cyc * 38, 10 + cyc * 8, 0, Math.PI * 2);
    ctx.fill();

    this.drawLandmarkLabel(ctx, 'FLIGHT TP-204 WRECKAGE', 0, 52, '#fca5a5');
    ctx.restore();
  }

  private drawRadioStation(ctx: CanvasRenderingContext2D, state: RoomState, x: number, y: number) {
    ctx.save();
    ctx.translate(x, y);
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 5);
    const col = state.campsite.radioActive
      ? '#4ade80'
      : state.campsite.radioBatteryInstalled
        ? '#fde047'
        : '#ef4444';

    // Ground shadow
    ctx.fillStyle = 'rgba(6, 12, 24, 0.4)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Angled antenna mast with dark ink outline
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(8, -10);
    ctx.lineTo(15, -42);
    ctx.stroke();
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Glowing antenna bulb
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(15, -43, 4.2 + (state.campsite.radioActive ? pulse * 2.5 : 0), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Rounded metallic field radio casing (matching reference art)
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-20, -14, 40, 26, 7);
    ctx.fill();
    ctx.stroke();

    // Recessed dark screen & speaker lines
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-15, -9, 30, 16, 4);
    ctx.fill();

    // Amber tuning dial + glowing status LED
    ctx.fillStyle = state.campsite.radioActive ? '#4ade80' : '#f59e0b';
    ctx.beginPath();
    ctx.arc(-9, 1.5, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-2, -3);
    ctx.lineTo(10, -3);
    ctx.moveTo(-2, 2);
    ctx.lineTo(8, 2);
    ctx.stroke();

    this.drawLandmarkLabel(
      ctx,
      state.campsite.radioActive
        ? 'RADIO ONLINE'
        : state.campsite.radioBatteryInstalled
          ? 'CALL RESCUE [E]'
          : 'RADIO (NO BATTERY)',
      0,
      26,
      col
    );
    ctx.restore();
  }

  private drawTent(ctx: CanvasRenderingContext2D, x: number, y: number, state: RoomState) {
    ctx.save();
    ctx.translate(x, y);

    const occupied = Object.values(state.players).some((p) => p.hidingInTent);
    // Shadow
    ctx.fillStyle = 'rgba(4, 10, 20, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 42, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // A-frame winter survival tent
    ctx.fillStyle = '#0f766e';
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(-38, 10);
    ctx.lineTo(38, 10);
    ctx.closePath();
    ctx.fill();

    // Warm interior door glow
    ctx.fillStyle = occupied ? '#fcd34d' : '#1e293b';
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(-14, 10);
    ctx.lineTo(14, 10);
    ctx.closePath();
    ctx.fill();

    // Snow highlight strip
    ctx.strokeStyle = 'rgba(224, 244, 255, 0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(-38, 10);
    ctx.stroke();

    this.drawLandmarkLabel(ctx, 'TENT · REST +1 HR [E]', 0, 26, '#5eead4');
    ctx.restore();
  }

  private drawHelicopter(ctx: CanvasRenderingContext2D, x: number, y: number) {
    const hover = Math.sin(this.time * 4) * 5;
    ctx.save();
    ctx.translate(x, y - 22 + hover);

    // Sweeping searchlight beam onto snow
    const beam = ctx.createRadialGradient(0, 32, 6, 0, 32, 95);
    beam.addColorStop(0, 'rgba(255, 252, 220, 0.58)');
    beam.addColorStop(1, 'rgba(255, 252, 220, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.ellipse(0, 32, 95, 48, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.roundRect(-42, -16, 76, 30, 14);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(10, -10, 20, 14, 6);
    ctx.fill();
    // Tail boom
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(-84, -7, 46, 9);
    // Landing skids
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-26, 22);
    ctx.lineTo(26, 22);
    ctx.stroke();
    // Spinning main rotor
    const rw = 52 + Math.sin(this.time * 48) * 36;
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-rw, -24);
    ctx.lineTo(rw, -24);
    ctx.stroke();
    ctx.restore();
  }

  private drawFirelightPool(ctx: CanvasRenderingContext2D, state: RoomState) {
    const p = this.toScreen(0, 0);
    const w = this.smoothedWarmth / 100;
    const flicker = 0.94 + Math.sin(this.time * 13) * 0.03 + Math.cos(this.time * 7.7) * 0.03;
    const r = this.scale * (0.45 + w * 0.85) * flicker;
    const glow = ctx.createRadialGradient(p.x, p.y, 8, p.x, p.y, r);
    glow.addColorStop(0, `rgba(255, 194, 92, ${0.42 + w * 0.28})`);
    glow.addColorStop(0.45, `rgba(244, 124, 44, ${0.18 + w * 0.14})`);
    glow.addColorStop(1, 'rgba(244, 124, 44, 0)');
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1, 0.78);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawArenaGuides(ctx: CanvasRenderingContext2D, state: RoomState, localPlayerId: string) {
    const p = this.toScreen(0, 0);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1, 0.78);

    const local = state.players[localPlayerId];
    if (local && (local.carrying || local.inventory.wood > 0) && state.phase === 'playing') {
      const pulse = 0.55 + 0.45 * Math.sin(this.time * 6.5);
      ctx.strokeStyle = `rgba(255, 209, 102, ${0.28 + pulse * 0.35})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, this.scale * (FIRE_RADIUS + 0.14), 0, Math.PI * 2);
      ctx.stroke();
    }

    if (state.phase === 'playing' && (state.wind.phase === 'telegraph' || state.wind.phase === 'gust')) {
      const windward = this.smoothedWindAngle + Math.PI;
      const isGust = state.wind.phase === 'gust';
      const arcColor =
        state.shieldCoverage > 0.35 ? '#72efdd' : isGust ? '#60d3ff' : '#ffd166';
      ctx.strokeStyle = arcColor;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = isGust ? 8 : 5;
      ctx.beginPath();
      ctx.arc(0, 0, this.scale * 0.4, windward - 0.85, windward + 0.85);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  private drawTree(ctx: CanvasRenderingContext2D, tree: TreeProp, x: number, y: number, daylight: number) {
    const sway =
      Math.cos(this.smoothedWindAngle) * this.smoothedWindStrength * 18 +
      Math.sin(this.time * (1.7 + this.smoothedWindStrength * 3.8) + tree.swayOffset) * (2 + this.smoothedWindStrength * 7);
    const s = tree.scale * 0.88;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(4, 10, 20, 0.38)';
    ctx.beginPath();
    ctx.ellipse(sway * 0.2, 4, 22 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2d1e18';
    ctx.fillRect(-4 * s, -18 * s, 8 * s, 22 * s);
    const tiers = [
      { y: -20, w: 32, h: 36, k: 0.35 },
      { y: -40, w: 24, h: 32, k: 0.65 },
      { y: -58, w: 16, h: 26, k: 1 },
    ];
    for (const t of tiers) {
      const tx = sway * t.k;
      ctx.fillStyle = `rgb(${18 + tree.hueShift + daylight * 16}, ${46 + daylight * 24}, ${52 + daylight * 18})`;
      ctx.beginPath();
      ctx.moveTo(tx, (t.y - t.h) * s);
      ctx.lineTo(-t.w * s + tx * 0.25, t.y * s);
      ctx.lineTo(t.w * s + tx * 0.25, t.y * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = `rgba(225, 240, 255, ${0.5 + daylight * 0.25})`;
      ctx.beginPath();
      ctx.moveTo(tx, (t.y - t.h) * s);
      ctx.lineTo(-t.w * 0.52 * s + tx * 0.5, (t.y - t.h * 0.42) * s);
      ctx.lineTo(t.w * 0.52 * s + tx * 0.5, (t.y - t.h * 0.42) * s);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawLog(ctx: CanvasRenderingContext2D, log: LogItem, x: number, y: number, isNear: boolean) {
    const meta = LOG_META[log.kind];
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.5 + log.spawnedAt);
    ctx.save();
    ctx.translate(x, y);
    const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, isNear ? 34 : 22);
    aura.addColorStop(0, `${meta.glow}${isNear ? '99' : '55'}`);
    aura.addColorStop(1, `${meta.glow}00`);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, isNear ? 34 : 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = meta.color;
    ctx.beginPath();
    ctx.roundRect(-14, -5.5, 28, 11, 5);
    ctx.fill();
    ctx.fillStyle = '#e5c39c';
    ctx.beginPath();
    ctx.ellipse(12, 0, 3.6, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    if (isNear) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 1, 22 + pulse * 3, 14 + pulse * 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      this.drawLandmarkLabel(ctx, `E · ${meta.label.toUpperCase()}`, 0, -24, '#fef08a');
    }
    ctx.restore();
  }

  private drawWorldItem(ctx: CanvasRenderingContext2D, item: WorldItem, x: number, y: number, isNear: boolean) {
    const meta = ITEM_META[item.kind];
    const bob = Math.sin(this.time * 4 + item.spawnedAt) * 3;
    ctx.save();
    ctx.translate(x, y + bob);

    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, item.missionCritical ? 34 : 24);
    glow.addColorStop(0, `${meta.glow}${isNear ? 'cc' : '77'}`);
    glow.addColorStop(1, `${meta.glow}00`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, item.missionCritical ? 34 : 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = meta.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = item.missionCritical ? 2 : 1.2;
    ctx.beginPath();
    ctx.roundRect(-11, -11, 22, 22, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 9.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const glyph =
      item.kind === 'blade' ? '⚔' :
      item.kind === 'battery' ? '⚡' :
      item.kind === 'flare' ? '!' :
      item.kind === 'tentKit' ? '▲' :
      item.kind === 'water' ? '💧' :
      item.kind === 'medkit' ? '+' : '●';
    ctx.fillText(glyph, 0, 0.5);

    this.drawLandmarkLabel(
      ctx,
      isNear ? `E · ${meta.label}` : meta.short.toUpperCase(),
      0,
      -23,
      meta.glow
    );
    ctx.restore();
  }

  private drawWildlife(ctx: CanvasRenderingContext2D, w: WildlifeEntity, x: number, y: number) {
    if (w.kind === 'bigfoot') {
      this.drawBigfoot(ctx, w, x, y);
      return;
    }
    if (w.kind === 'bear') {
      this.drawBear(ctx, w, x, y);
      return;
    }
    this.drawWolf(ctx, w, x, y);
  }

  private drawAlertBadge(ctx: CanvasRenderingContext2D, x: number, y: number) {
    const pop = 1 + Math.sin(this.time * 12) * 0.1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(pop, pop);
    ctx.fillStyle = '#e11d48';
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff5f5';
    ctx.font = '800 12px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, 0.5);
    ctx.restore();
  }

  private drawWolf(ctx: CanvasRenderingContext2D, w: WildlifeEntity, x: number, y: number) {
    const active = w.state === 'stalk' || w.state === 'attack' || w.state === 'flee';
    const gaitSpeed = w.state === 'flee' ? 17 : w.state === 'stalk' ? 13 : 5.5;
    const phase = this.time * gaitSpeed + w.id.length;
    const bodyBob = Math.abs(Math.sin(phase)) * (active ? 3.5 : 1.4);
    const legA = Math.sin(phase) * (active ? 0.55 : 0.24);
    const legB = Math.sin(phase + Math.PI) * (active ? 0.55 : 0.24);
    const tailWag = Math.sin(this.time * 9 + w.id.length) * 0.28;
    const lunge = w.state === 'attack' ? Math.max(0, Math.sin(this.time * 14)) * 7 : 0;

    ctx.save();
    ctx.translate(x, y);

    // Contact shadow
    ctx.fillStyle = 'rgba(8, 14, 24, 0.44)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 23, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    // Reference wolf faces LEFT by default; flip if moving right
    ctx.scale(w.facingX > 0 ? -1 : 1, 1);
    ctx.translate(-lunge, -bodyBob);

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const drawLeg = (lx: number, ly: number, ang: number, light: boolean) => {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang);
      ctx.fillStyle = light ? '#cbd5e1' : '#64748b';
      ctx.strokeStyle = '#141923';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-3.6, 0, 7.2, 14, 3.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    // Back-side legs (diagonal trot gait)
    drawLeg(-9, -2, legB, false);
    drawLeg(11, -2, legA, false);

    // Bushy sweeping tail with cream underside
    ctx.save();
    ctx.translate(15, -11);
    ctx.rotate(tailWag - 0.18);
    ctx.fillStyle = '#6b7280';
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.quadraticCurveTo(16, -6, 22, 4);
    ctx.quadraticCurveTo(12, 8, 0, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.moveTo(2, 2);
    ctx.quadraticCurveTo(12, 6, 19, 3.5);
    ctx.quadraticCurveTo(11, 2, 2, 2);
    ctx.fill();
    ctx.restore();

    // Sleek grey torso
    ctx.fillStyle = '#737d8c';
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(2, -10, 17, 10.5, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cream underbelly fur
    ctx.fillStyle = '#edf2f7';
    ctx.beginPath();
    ctx.ellipse(1, -4, 12, 4.5, 0, 0, Math.PI);
    ctx.fill();

    // Front-side legs (opposite swing!)
    drawLeg(-11, -2, legA, true);
    drawLeg(8, -2, legB, true);

    // Nodding head with pointed ears & snout
    ctx.save();
    ctx.translate(-12, -15);
    ctx.rotate(Math.sin(phase) * (active ? 0.1 : 0.04));

    // Ears
    ctx.fillStyle = '#737d8c';
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-4, -8);
    ctx.lineTo(-1, -19);
    ctx.lineTo(4, -9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(2, -8);
    ctx.lineTo(6, -18);
    ctx.lineTo(10, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Head base
    ctx.beginPath();
    ctx.ellipse(1, -3, 10.5, 9, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Pointed muzzle
    ctx.beginPath();
    ctx.moveTo(-6, -4);
    ctx.lineTo(-17, 0);
    ctx.lineTo(-15, 4);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // White cheek & jaw fur
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.ellipse(-6, 2.5, 8.5, 3.6, 0, 0, Math.PI);
    ctx.fill();

    // Black nose + gleaming eye
    ctx.fillStyle = '#141923';
    ctx.beginPath();
    ctx.arc(-16.5, 0.2, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = w.state === 'flee' ? '#93c5fd' : '#141923';
    ctx.beginPath();
    ctx.arc(-3.5, -4, 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-4.1, -4.6, 0.75, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();

    if (w.state === 'stalk' || w.state === 'attack') {
      this.drawAlertBadge(ctx, 0, -45);
    }

    if (w.health < w.maxHealth) {
      ctx.fillStyle = 'rgba(15,23,42,0.85)';
      ctx.fillRect(-18, -36, 36, 5.5);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-18, -36, 36 * Math.max(0, w.health / w.maxHealth), 5.5);
    }

    this.drawLandmarkLabel(
      ctx,
      w.state === 'flee' ? 'WOLF (FLEEING)' : 'WOLF',
      0,
      w.state === 'stalk' || w.state === 'attack' ? -60 : -44,
      '#e2e8f0'
    );
    ctx.restore();
  }

  private drawBear(ctx: CanvasRenderingContext2D, w: WildlifeEntity, x: number, y: number) {
    const active = w.state === 'stalk' || w.state === 'attack' || w.state === 'flee';
    const phase = this.time * (active ? 9.5 : 4.2) + w.id.length;
    const bob = Math.abs(Math.sin(phase)) * (active ? 3.2 : 1.5);
    const legA = Math.sin(phase) * (active ? 0.42 : 0.2);
    const legB = Math.sin(phase + Math.PI) * (active ? 0.42 : 0.2);
    const lunge = w.state === 'attack' ? Math.max(0, Math.sin(this.time * 11)) * 7 : 0;

    ctx.save();
    ctx.translate(x, y);

    // Ground contact shadow
    ctx.fillStyle = 'rgba(8, 14, 24, 0.48)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 28, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    // Reference bear faces RIGHT by default
    ctx.scale(w.facingX < 0 ? -1 : 1, 1);
    ctx.translate(lunge, -bob);

    const drawLeg = (lx: number, ly: number, ang: number, back: boolean) => {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang);
      ctx.fillStyle = back ? '#7d4926' : '#96582e';
      ctx.strokeStyle = '#141923';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(-6, -1, 12, 16, 5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    // Stubby wagging tail
    ctx.save();
    ctx.translate(-22, -13);
    ctx.rotate(Math.sin(this.time * 6) * 0.2);
    ctx.fillStyle = '#8b4e27';
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(-4, 2, 5.5, 4, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Back legs
    drawLeg(-12, -2, legB, true);
    drawLeg(10, -2, legA, true);

    // Chunky warm chestnut-brown torso
    ctx.fillStyle = '#9c5c30';
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(-2, -13, 23, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Soft dorsal warm fur highlight
    ctx.fillStyle = 'rgba(214, 150, 96, 0.35)';
    ctx.beginPath();
    ctx.ellipse(-4, -22, 13, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Front legs
    drawLeg(-10, -1, legA, false);
    drawLeg(12, -1, legB, false);

    // Round bear head + tan muzzle + ears
    ctx.save();
    ctx.translate(18, -19);
    ctx.rotate(Math.sin(phase) * 0.06);

    // Ears
    ctx.fillStyle = '#9c5c30';
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(-6, -10, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(5, -11, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head dome
    ctx.beginPath();
    ctx.arc(1, 0, 12.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Warm tan snout muzzle (signature detail from reference!)
    ctx.fillStyle = '#e7b57c';
    ctx.beginPath();
    ctx.ellipse(9.5, 3, 7, 5.2, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Black button nose & cute dark eye
    ctx.fillStyle = '#141923';
    ctx.beginPath();
    ctx.arc(14.5, 1.5, 2.5, 0, Math.PI * 2);
    ctx.arc(5, -2.5, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(4.3, -3.2, 0.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();

    if (w.state === 'stalk' || w.state === 'attack') {
      this.drawAlertBadge(ctx, 2, -52);
    }

    if (w.health < w.maxHealth) {
      ctx.fillStyle = 'rgba(15,23,42,0.85)';
      ctx.fillRect(-20, -40, 40, 5.5);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-20, -40, 40 * Math.max(0, w.health / w.maxHealth), 5.5);
    }

    this.drawLandmarkLabel(
      ctx,
      'BEAR',
      0,
      w.state === 'stalk' || w.state === 'attack' ? -67 : -49,
      '#fed7aa'
    );
    ctx.restore();
  }

  /** Smooth 1.45s kill / defeat animation for wolves, bears, and Bigfoot */
  private drawDyingWildlife(
    ctx: CanvasRenderingContext2D,
    anim: DyingWildlifeAnim,
    x: number,
    y: number,
    elapsed: number
  ) {
    const t = Math.min(1, elapsed / 1.45);
    // Ease topple over first 0.45s, hold gently with dizzy stars, then fade out
    const fallT = Math.min(1, elapsed / 0.45);
    const easeFall = 1 - Math.pow(1 - fallT, 3);
    const hop = elapsed < 0.25 ? Math.sin((elapsed / 0.25) * Math.PI) * 18 : 0;
    const fade = t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;

    ctx.save();
    ctx.translate(x, y);

    // Expanding snow impact ring on ground
    const ringR = 16 + easeFall * (anim.kind === 'bigfoot' ? 68 : 42);
    ctx.strokeStyle = `rgba(226, 240, 255, ${(1 - fallT * 0.7) * fade * 0.7})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 8, ringR, ringR * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Topple body sideways & flatten slightly
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(0, -hop + easeFall * 8);
    ctx.rotate((anim.facingX >= 0 ? -1 : 1) * easeFall * 1.48);
    ctx.scale(anim.facingX < 0 ? -1 : 1, 1 - easeFall * 0.16);

    if (anim.kind === 'bigfoot') {
      ctx.fillStyle = '#3b261c';
      ctx.strokeStyle = '#141923';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-24, -52, 48, 52, 16);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -62, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (anim.kind === 'bear') {
      ctx.fillStyle = '#9c5c30';
      ctx.strokeStyle = '#141923';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, -12, 23, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(17, -15, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e7b57c';
      ctx.beginPath();
      ctx.ellipse(24, -12, 5.5, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#737d8c';
      ctx.strokeStyle = '#141923';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, -10, 17, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-13, -12, 9.5, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // Orbiting golden dizzy stars while defeated
    ctx.globalAlpha = fade;
    for (let i = 0; i < 3; i++) {
      const a = this.time * 7 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(a) * 18;
      const sy = -18 + Math.sin(a) * 7 - easeFall * 4;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawBigfoot(ctx: CanvasRenderingContext2D, w: WildlifeEntity, x: number, y: number) {
    const t = this.time;
    const stomp = Math.abs(Math.sin(t * 7.5)) * 5;
    const armSwing = Math.sin(t * 7.5) * 6;
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);

    ctx.save();
    ctx.translate(x, y);

    // Subtle danger aura on the snow beneath Bigfoot
    const aura = ctx.createRadialGradient(0, 6, 8, 0, 6, 56 + pulse * 8);
    aura.addColorStop(0, 'rgba(239, 68, 68, 0.34)');
    aura.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.ellipse(0, 6, 56 + pulse * 8, 28 + pulse * 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Heavy shadow
    ctx.fillStyle = 'rgba(4, 10, 20, 0.62)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 32, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.scale(w.facingX < 0 ? -1 : 1, 1);
    ctx.translate(0, -stomp);

    // Huge shaggy legs / feet
    ctx.fillStyle = '#2d1c15';
    ctx.beginPath();
    ctx.roundRect(-16, -12, 12, 24, 5);
    ctx.roundRect(4, -12, 12, 24, 5);
    ctx.fill();

    // Back arm
    ctx.fillStyle = '#2a1a13';
    ctx.beginPath();
    ctx.roundRect(14, -46 + armSwing, 13, 36, 6);
    ctx.fill();

    // Broad muscular furry torso
    ctx.fillStyle = '#3b261c';
    ctx.beginPath();
    ctx.roundRect(-24, -56, 48, 48, 16);
    ctx.fill();

    // Snow-dusted shaggy shoulder fur tufts
    ctx.fillStyle = 'rgba(226, 238, 250, 0.72)';
    ctx.beginPath();
    ctx.ellipse(-12, -52, 11, 5, -0.2, 0, Math.PI * 2);
    ctx.ellipse(12, -52, 11, 5, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Front swinging arm
    ctx.fillStyle = '#332018';
    ctx.beginPath();
    ctx.roundRect(-28, -46 - armSwing, 13, 38, 6);
    ctx.fill();

    // Head with pronounced brow ridge
    ctx.fillStyle = '#3b261c';
    ctx.beginPath();
    ctx.arc(2, -66, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5c4033';
    ctx.beginPath();
    ctx.ellipse(6, -63, 10, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fierce glowing crimson-amber eyes
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath();
    ctx.arc(5, -67, 2.7, 0, Math.PI * 2);
    ctx.arc(12, -67, 2.7, 0, Math.PI * 2);
    ctx.fill();

    // Open roaring mouth
    ctx.fillStyle = '#140c0a';
    ctx.beginPath();
    ctx.roundRect(5, -60, 9, 4.5, 2);
    ctx.fill();

    ctx.restore();

    // Always-visible Boss HP bar above Bigfoot
    const barW = 68;
    const hpPct = Math.max(0, w.health / w.maxHealth);
    ctx.fillStyle = 'rgba(10, 15, 26, 0.88)';
    ctx.beginPath();
    ctx.roundRect(-barW / 2 - 2, -97, barW + 4, 10, 4);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.roundRect(-barW / 2, -95, barW * hpPct, 6, 3);
    ctx.fill();

    this.drawLandmarkLabel(ctx, `BIGFOOT · ${Math.ceil(w.health)} HP`, 0, -109, '#fecaca');
    ctx.restore();
  }

  private drawCampfire(ctx: CanvasRenderingContext2D, x: number, y: number, state: RoomState) {
    const w = this.smoothedWarmth / 100;
    const scale = 0.55 + w * 0.92;
    const leanX = Math.cos(this.smoothedWindAngle) * this.smoothedWindStrength * (1 - state.shieldCoverage * 0.75) * 26;
    const t = this.time;
    ctx.save();
    ctx.translate(x, y);

    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      ctx.fillStyle = i % 2 === 0 ? '#5c667a' : '#464f61';
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * 38, Math.sin(a) * 23, 9.5, 6.2, a * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    const coalGrad = ctx.createRadialGradient(0, 2, 2, 0, 2, 28);
    coalGrad.addColorStop(0, `rgba(255, 190, 80, ${0.35 + w * 0.65})`);
    coalGrad.addColorStop(1, 'rgba(35, 18, 16, 0.9)');
    ctx.fillStyle = coalGrad;
    ctx.beginPath();
    ctx.ellipse(0, 2, 28, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    if (w > 0.03) {
      const tongues = [
        { ox: -10, h: 46, w: 18, phase: 0.4, color: '#e85d04' },
        { ox: 11, h: 42, w: 17, phase: 2.1, color: '#dc2f02' },
        { ox: 0, h: 66, w: 23, phase: 0, color: '#f48c06' },
        { ox: -4, h: 44, w: 14, phase: 3.4, color: '#ffba08' },
        { ox: 3, h: 30, w: 10, phase: 1.5, color: '#fff3c4' },
      ];
      for (const f of tongues) {
        const fh = f.h * scale * (0.9 + Math.sin(t * 11 + f.phase) * 0.14);
        const fw = f.w * scale;
        const tipX = f.ox + leanX + Math.sin(t * 9 + f.phase) * 5;
        ctx.fillStyle = f.color;
        ctx.beginPath();
        ctx.moveTo(f.ox - fw * 0.55, 2);
        ctx.quadraticCurveTo(f.ox - fw * 0.8 + tipX * 0.3, -fh * 0.45, tipX, -fh);
        ctx.quadraticCurveTo(f.ox + fw * 0.8 + tipX * 0.3, -fh * 0.45, f.ox + fw * 0.55, 2);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private updatePlayerVisual(player: PlayerState, dt: number): InterpolatedPlayer {
    let v = this.playerVisuals.get(player.id);
    if (!v) {
      v = {
        x: player.x,
        y: player.y,
        prevX: player.x,
        prevY: player.y,
        bob: Math.random() * 6,
        lastFp: 0,
        scarf: Array.from({ length: 5 }, () => ({ x: 0, y: 0 })),
      };
      this.playerVisuals.set(player.id, v);
    }
    v.prevX = v.x;
    v.prevY = v.y;
    v.x += (player.x - v.x) * Math.min(1, dt * 13);
    v.y += (player.y - v.y) * Math.min(1, dt * 13);
    const moveDist = Math.hypot(v.x - v.prevX, v.y - v.prevY);
    if (moveDist > 0.002) {
      v.bob += dt * 15;
      v.lastFp += moveDist;
      if (v.lastFp > 0.08) {
        v.lastFp = 0;
        this.footprints.push({ wx: v.x, wy: v.y + 0.02, angle: Math.atan2(v.y - v.prevY, v.x - v.prevX), life: 1 });
      }
    }
    const wx = Math.cos(this.smoothedWindAngle) * (8 + this.smoothedWindStrength * 24);
    const wy = Math.sin(this.smoothedWindAngle) * (4 + this.smoothedWindStrength * 10);
    for (let i = 0; i < v.scarf.length; i++) {
      const tx = wx * ((i + 1) / v.scarf.length) * 0.55 + Math.sin(this.time * 10 + i) * 3;
      const ty = wy * ((i + 1) / v.scarf.length) * 0.4 + Math.cos(this.time * 8 + i) * 1.5;
      v.scarf[i].x += (tx - v.scarf[i].x) * Math.min(1, dt * 12);
      v.scarf[i].y += (ty - v.scarf[i].y) * Math.min(1, dt * 12);
    }
    return v;
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    player: PlayerState,
    visual: InterpolatedPlayer,
    x: number,
    y: number,
    isLocal: boolean,
    state: RoomState
  ) {
    const moving = Math.hypot(visual.x - visual.prevX, visual.y - visual.prevY) > 0.002;
    const bobY = Math.abs(Math.sin(visual.bob)) * (moving ? 3.8 : 0.6);
    const swing = Math.sin(visual.bob) * (moving ? 0.52 : 0);
    const blink = Math.sin(this.time * 0.9 + player.id.length) > 0.97;

    ctx.save();
    ctx.translate(x, y);
    if (!player.connected) ctx.globalAlpha = 0.48;

    if (player.downed) {
      ctx.strokeStyle = `rgba(248, 113, 113, ${0.5 + 0.5 * Math.sin(this.time * 7)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 4, 24, 13, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(Math.PI * 0.45);
    } else if (isLocal) {
      ctx.strokeStyle = 'rgba(255, 224, 150, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 8, 19, 9.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(6, 12, 24, 0.44)';
    ctx.beginPath();
    ctx.ellipse(0, 8, 15, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Articulated walking legs / boots
    const drawBoot = (bx: number, ang: number) => {
      ctx.save();
      ctx.translate(bx, -2 - bobY * 0.25);
      ctx.rotate(ang);
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#141923';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-3.8, 0, 7.6, 10, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#4a3020';
      ctx.beginPath();
      ctx.roundRect(-4.2, 6.5, 8.4, 4.5, 2.2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    drawBoot(-5, swing);
    drawBoot(5, -swing);

    // Hiking backpack behind shoulder (reference signature detail!)
    ctx.save();
    ctx.translate(player.facingX >= 0 ? -9 : 9, -18 - bobY * 0.85);
    ctx.fillStyle = '#6b705c';
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-6, -10, 12, 20, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#a5a58d';
    ctx.fillRect(-4, -6, 8, 5);
    ctx.restore();

    // Fluttering scarf tail
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 8.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -17 - bobY);
    for (const seg of visual.scarf) ctx.lineTo(seg.x, -17 - bobY + seg.y);
    ctx.stroke();
    ctx.strokeStyle = player.scarfColor;
    ctx.lineWidth = 4.6;
    ctx.stroke();

    // Parka jacket body with thick comic ink outline
    ctx.fillStyle = player.color;
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-11.5, -20 - bobY, 23, 21, 9);
    ctx.fill();
    ctx.stroke();

    // Cozy cream center zip & bottom fur hem
    ctx.fillStyle = '#f3ece0';
    ctx.beginPath();
    ctx.roundRect(-10.5, -4 - bobY, 21, 4.5, 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 25, 35, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -18 - bobY);
    ctx.lineTo(0, -3 - bobY);
    ctx.stroke();

    // Swinging parka arms
    const drawArm = (ax: number, ang: number) => {
      ctx.save();
      ctx.translate(ax, -16 - bobY);
      ctx.rotate(ang);
      ctx.fillStyle = player.color;
      ctx.strokeStyle = '#141923';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-3.4, 0, 6.8, 12, 3.2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    drawArm(-12.5, -swing * 0.9);
    drawArm(12.5, swing * 0.9);

    // Head with rosy cheeks & blinking eyes
    ctx.fillStyle = '#f6d2b4';
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -28 - bobY, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const lookX = Math.max(-2.2, Math.min(2.2, player.facingX * 2.2));
    // Rosy cheeks
    ctx.fillStyle = 'rgba(244, 114, 122, 0.42)';
    ctx.beginPath();
    ctx.ellipse(lookX - 5.2, -25.2 - bobY, 2.4, 1.5, 0, 0, Math.PI * 2);
    ctx.ellipse(lookX + 5.2, -25.2 - bobY, 2.4, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#141923';
    if (blink) {
      ctx.fillRect(lookX - 4.8, -28.2 - bobY, 3.2, 1.3);
      ctx.fillRect(lookX + 1.6, -28.2 - bobY, 3.2, 1.3);
    } else {
      ctx.beginPath();
      ctx.arc(lookX - 3.2, -27.8 - bobY, 1.6, 0, Math.PI * 2);
      ctx.arc(lookX + 3.2, -27.8 - bobY, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Knitted beanie hat + thick outline + pom-pom
    ctx.fillStyle = player.hatColor;
    ctx.strokeStyle = '#141923';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -30 - bobY, 10.8, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = player.color;
    ctx.beginPath();
    ctx.roundRect(-11.8, -33 - bobY, 23.6, 5.2, 2.5);
    ctx.fill();
    ctx.stroke();
    // Ski goggles perched cleanly on beanie brim (signature reference detail!)
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.roundRect(-7.5, -36 - bobY, 6.2, 4.2, 1.8);
    ctx.roundRect(1.3, -36 - bobY, 6.2, 4.2, 1.8);
    ctx.fill();
    ctx.stroke();
    // Pom-pom
    ctx.fillStyle = player.scarfColor;
    ctx.beginPath();
    ctx.arc(0, -42.5 - bobY, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Survival Blade glint in hand
    if (player.inventory.blade && !player.downed) {
      ctx.strokeStyle = '#141923';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(12, -11 - bobY);
      ctx.lineTo(24, -22 - bobY);
      ctx.stroke();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    if (player.shielding) {
      const windward = this.smoothedWindAngle + Math.PI;
      ctx.save();
      ctx.translate(0, -15 - bobY);
      ctx.strokeStyle = state.wind.phase === 'gust' ? '#72efdd' : '#90e0ef';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 27, windward - 0.85, windward + 0.85);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
    ctx.save();
    ctx.translate(x, y);
    const label = player.downed
      ? `${player.name} · REVIVE [E]`
      : !player.connected
        ? `${player.name} (offline)`
        : player.isBot
          ? `${player.name} · AI`
          : player.name;
    this.drawLandmarkLabel(ctx, label, 0, -56 - bobY, player.downed ? '#fca5a5' : '#f5f0e6');
    ctx.restore();
  }

  private drawFootprints(ctx: CanvasRenderingContext2D, dt: number) {
    for (let i = this.footprints.length - 1; i >= 0; i--) {
      const fp = this.footprints[i];
      fp.life -= dt * 0.1;
      if (fp.life <= 0) {
        this.footprints.splice(i, 1);
        continue;
      }
      const s = this.toScreen(fp.wx, fp.wy);
      ctx.fillStyle = `rgba(18, 32, 52, ${fp.life * 0.25})`;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(fp.angle);
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private updateAndDrawEmbers(ctx: CanvasRenderingContext2D, dt: number, _state: RoomState) {
    const fire = this.toScreen(0, 0);
    if (Math.random() < 0.35 && this.embers.length < 180) {
      this.embers.push({
        x: fire.x + (Math.random() - 0.5) * 24,
        y: fire.y - 12,
        vx: Math.cos(this.smoothedWindAngle) * (25 + this.smoothedWindStrength * 110) + (Math.random() - 0.5) * 20,
        vy: -55 - Math.random() * 60,
        life: 0,
        maxLife: 0.7 + Math.random(),
        size: 1.8 + Math.random() * 2.4,
        color: Math.random() > 0.35 ? '#ffb703' : '#ff7b00',
      });
    }
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.life += dt;
      if (e.life >= e.maxLife) {
        this.embers.splice(i, 1);
        continue;
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      ctx.globalAlpha = Math.max(0, 1 - e.life / e.maxLife);
      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private updateAndDrawSnowAndFog(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dt: number,
    state: RoomState,
    _daylight: number
  ) {
    const wx = Math.cos(this.smoothedWindAngle);
    const wy = Math.sin(this.smoothedWindAngle);
    const density =
      state.weather === 'blizzard' ? 2.4 : state.weather === 'heavy_snow' ? 1.7 : state.weather === 'clear' ? 0.35 : 1;

    if (this.smoothedWindStrength > 0.2 || state.weather === 'blizzard') {
      ctx.strokeStyle = 'rgba(220, 244, 255, 0.26)';
      ctx.lineWidth = state.weather === 'blizzard' ? 2.4 : 1.4;
      for (const s of this.windStreaks) {
        s.x += wx * s.speed * (0.3 + this.smoothedWindStrength) * dt * 1.6;
        s.y += 0.1 * s.speed * dt;
        if (s.x > 1.2) s.x = -0.2;
        if (s.x < -0.2) s.x = 1.2;
        if (s.y > 1.1) s.y = -0.1;
        ctx.globalAlpha = s.alpha * Math.min(1, density * 0.6);
        ctx.beginPath();
        ctx.moveTo(s.x * w, s.y * h);
        ctx.lineTo(s.x * w + wx * s.len, s.y * h + wy * s.len * 0.45);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    for (const f of this.snowflakes) {
      f.x += (wx * (0.04 + this.smoothedWindStrength * 0.32) * density * f.depth + Math.sin(this.time + f.drift) * 0.01) * dt;
      f.y += (0.05 + f.depth * 0.08 * density) * dt;
      if (f.y > 1.05) { f.y = -0.05; f.x = Math.random(); }
      if (f.x > 1.05) f.x = -0.05;
      if (f.x < -0.05) f.x = 1.05;
      ctx.fillStyle = `rgba(240, 248, 255, ${f.alpha})`;
      ctx.beginPath();
      ctx.arc(f.x * w, f.y * h, f.r * f.depth, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fog wash
    if (state.weather === 'fog' || state.weather === 'blizzard') {
      ctx.fillStyle = state.weather === 'fog' ? 'rgba(180, 200, 220, 0.16)' : 'rgba(160, 195, 225, 0.12)';
      ctx.fillRect(0, 0, w, h);
    }
  }

  private drawFloats(ctx: CanvasRenderingContext2D, dt: number) {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life += dt;
      if (f.life >= f.maxLife) {
        this.floats.splice(i, 1);
        continue;
      }
      f.wy += f.vy * dt;
      const p = this.toScreen(f.wx, f.wy);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - f.life / f.maxLife);
      ctx.font = `700 ${Math.round(13 * f.scale)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(10, 15, 25, 0.72)';
      ctx.lineWidth = 4;
      ctx.strokeText(f.text, p.x, p.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, p.x, p.y);
      ctx.restore();
    }
  }

  private drawAtmosphereAndCompass(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    state: RoomState,
    localPlayerId: string,
    isTitlePreview: boolean
  ) {
    const cold = Math.max(0, (52 - this.smoothedWarmth) / 52);
    if (cold > 0.02 || state.phase === 'defeat') {
      const frost = state.phase === 'defeat' ? 0.8 : cold * 0.55;
      const vg = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.24, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
      vg.addColorStop(0, 'rgba(150,215,255,0)');
      vg.addColorStop(1, `rgba(110,190,245,${frost})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
    }

    if (isTitlePreview || state.phase !== 'playing') return;

    // Smart objective compass arrow pointing off-screen to current mission landmark
    const m = state.mission;
    let target: { x: number; y: number; radius: number; label: string } = WORLD_LANDMARKS.camp;
    if (m.heliArrived || m.id === 'mission4') target = WORLD_LANDMARKS.landingZone;
    else if (m.id === 'mission3' && !state.campsite.radioBatteryInstalled && !Object.values(state.players).some((p) => p.inventory.battery)) {
      target = WORLD_LANDMARKS.crashSite;
    } else if (m.id === 'day2' && !m.objectives.find((o) => o.id === 'find_water')?.done) {
      target = WORLD_LANDMARKS.stream;
    } else if (m.id === 'day2' && !m.objectives.find((o) => o.id === 'find_blade')?.done) {
      target = WORLD_LANDMARKS.crashSite;
    } else if (m.id === 'day2' && !m.objectives.find((o) => o.id === 'explore_deep')?.done) {
      target = WORLD_LANDMARKS.deepForest;
    } else if (m.id === 'day1' && !m.objectives.find((o) => o.id === 'explore_crash')?.done) {
      target = WORLD_LANDMARKS.crashSite;
    }

    const tp = this.toScreen(target.x, target.y);
    const pad = 90;
    if (tp.x < pad || tp.x > w - pad || tp.y < pad || tp.y > h - pad) {
      const me = state.players[localPlayerId];
      if (!me) return;
      const ang = Math.atan2(tp.y - h * 0.5, tp.x - w * 0.5);
      const ax = w * 0.5 + Math.cos(ang) * Math.min(w * 0.36, 300);
      const ay = h * 0.5 + Math.sin(ang) * Math.min(h * 0.3, 210);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-8, -8);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      this.drawLandmarkLabel(ctx, target.label.toUpperCase(), ax, ay + 20, '#fde047');
    }
  }

  private drawLandmarkLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string) {
    ctx.font = '700 9.5px Inter, sans-serif';
    const tw = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(8, 14, 26, 0.72)';
    ctx.beginPath();
    ctx.roundRect(x - tw * 0.5 - 6, y - 8, tw + 12, 16, 8);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }
}
