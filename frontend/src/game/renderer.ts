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
import { CLAIM_RADIUS, FIRE_RADIUS, INTERACT_RADIUS } from '@shared/gameEngine';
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

    for (let i = 0; i < 78; i++) {
      const a = rand() * Math.PI * 2;
      const r = 0.72 + rand() * 1.48;
      const wx = Math.cos(a) * r * 1.1;
      const wy = Math.sin(a) * r;
      const tooClose = landmarks.some((lm) => Math.hypot(wx - lm.x, wy - lm.y) < lm.radius * 0.92);
      if (tooClose) continue;
      this.trees.push({
        wx,
        wy,
        scale: 0.78 + rand() * 0.56,
        hueShift: (rand() - 0.5) * 16,
        swayOffset: rand() * Math.PI * 2,
      });
    }
    this.trees.sort((a, b) => a.wy - b.wy);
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
    const targetCamX = !isTitlePreview && me && state.phase === 'playing' ? me.x * 0.82 : 0;
    const targetCamY = !isTitlePreview && me && state.phase === 'playing' ? me.y * 0.82 : 0;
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

    // Wildlife (Wolves & Bears)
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
    ];
    for (const [wx, wy, rx, ry] of drifts) {
      const p = this.toScreen(wx, wy);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx * this.scale, ry * this.scale * 0.78, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFrozenStream(ctx: CanvasRenderingContext2D, daylight: number) {
    const p = this.toScreen(WORLD_LANDMARKS.stream.x, WORLD_LANDMARKS.stream.y);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = `rgba(88, 174, 224, ${0.38 + daylight * 0.3})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 95, 42, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(224, 246, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-58, 10);
    ctx.lineTo(-10, -8);
    ctx.lineTo(44, 4);
    ctx.stroke();
    this.drawLandmarkLabel(ctx, 'FROZEN STREAM', 0, 56, '#bae6fd');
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

    // Shadow
    ctx.fillStyle = 'rgba(4, 10, 20, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 92, 34, -0.18, 0, Math.PI * 2);
    ctx.fill();

    // Tilted broken passenger fuselage (Flight TP-204)
    ctx.save();
    ctx.rotate(-0.18);
    // Wing
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.moveTo(-25, -2);
    ctx.lineTo(-92, 26);
    ctx.lineTo(-76, 36);
    ctx.lineTo(-2, 12);
    ctx.closePath();
    ctx.fill();

    // Main cabin body
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.roundRect(-64, -24, 128, 36, 16);
    ctx.fill();

    // Airline crimson stripe
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-58, -4, 114, 6);

    // Tailfin
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(-48, -20);
    ctx.lineTo(-72, -52);
    ctx.lineTo(-52, -52);
    ctx.lineTo(-28, -20);
    ctx.closePath();
    ctx.fill();

    // Broken dark windows
    ctx.fillStyle = '#0f172a';
    for (let i = -36; i <= 36; i += 18) {
      ctx.beginPath();
      ctx.roundRect(i, -16, 10, 8, 3);
      ctx.fill();
    }

    // Scattered luggage suitcases
    ctx.fillStyle = '#b45309';
    ctx.fillRect(58, 12, 16, 11);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(-74, 18, 15, 10);
    ctx.restore();

    // Soft smoke puff drifting from engine
    const smY = -28 - ((this.time * 22) % 34);
    ctx.fillStyle = `rgba(148, 163, 184, ${0.28 * (1 - ((this.time * 22) % 34) / 34)})`;
    ctx.beginPath();
    ctx.arc(-40 + Math.sin(this.time * 2) * 8, smY, 14, 0, Math.PI * 2);
    ctx.fill();

    this.drawLandmarkLabel(ctx, 'FLIGHT TP-204 WRECKAGE', 0, 48, '#fca5a5');
    ctx.restore();
  }

  private drawRadioStation(ctx: CanvasRenderingContext2D, state: RoomState, x: number, y: number) {
    ctx.save();
    ctx.translate(x, y);
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 5);

    // Equipment crate
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(-16, -12, 32, 22, 5);
    ctx.fill();
    ctx.strokeStyle = state.campsite.radioActive
      ? '#4ade80'
      : state.campsite.radioBatteryInstalled
        ? '#facc15'
        : '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Antenna mast
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(8, -12);
    ctx.lineTo(14, -46);
    ctx.stroke();

    // Status beacon
    const col = state.campsite.radioActive ? '#4ade80' : state.campsite.radioBatteryInstalled ? '#fde047' : '#ef4444';
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(14, -46, 3.5 + (state.campsite.radioActive ? pulse * 3 : 0), 0, Math.PI * 2);
    ctx.fill();

    this.drawLandmarkLabel(
      ctx,
      state.campsite.radioActive ? 'RADIO ONLINE' : state.campsite.radioBatteryInstalled ? 'CALL RESCUE [E]' : 'RADIO (NO BATTERY)',
      0,
      24,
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
    const isBear = w.kind === 'bear';
    const bob = Math.abs(Math.sin(this.time * (w.state === 'stalk' ? 11 : 5))) * 3;
    ctx.save();
    ctx.translate(x, y);

    // Shadow
    ctx.fillStyle = 'rgba(4, 10, 20, 0.48)';
    ctx.beginPath();
    ctx.ellipse(0, 8, isBear ? 24 : 18, isBear ? 10 : 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.scale(w.facingX < 0 ? -1 : 1, 1);
    ctx.translate(0, -bob);

    // Body
    ctx.fillStyle = isBear ? '#4a3222' : '#64748b';
    ctx.beginPath();
    ctx.roundRect(isBear ? -22 : -16, isBear ? -20 : -14, isBear ? 44 : 32, isBear ? 24 : 16, 8);
    ctx.fill();

    // Head
    ctx.beginPath();
    ctx.arc(isBear ? 20 : 15, isBear ? -14 : -10, isBear ? 12 : 8.5, 0, Math.PI * 2);
    ctx.fill();

    // Glowing menacing eyes
    ctx.fillStyle = w.state === 'flee' ? '#93c5fd' : '#ff4d4f';
    ctx.beginPath();
    ctx.arc(isBear ? 24 : 18, isBear ? -16 : -12, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Compact health bar if injured
    if (w.health < w.maxHealth) {
      ctx.fillStyle = 'rgba(15,23,42,0.8)';
      ctx.fillRect(-16, -34, 32, 5);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-16, -34, 32 * Math.max(0, w.health / w.maxHealth), 5);
    }

    this.drawLandmarkLabel(
      ctx,
      w.state === 'flee' ? `${w.kind.toUpperCase()} (FLEEING)` : w.kind.toUpperCase(),
      0,
      isBear ? -42 : -30,
      '#fca5a5'
    );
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
    const bobY = Math.abs(Math.sin(visual.bob)) * (Math.hypot(visual.x - visual.prevX, visual.y - visual.prevY) > 0.002 ? 3.5 : 0);
    ctx.save();
    ctx.translate(x, y);
    if (!player.connected) ctx.globalAlpha = 0.48;

    if (player.downed) {
      // Downed SOS ring for cooperative revival!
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
      ctx.ellipse(0, 7, 19, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(5, 11, 22, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 7, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Scarf
    ctx.strokeStyle = player.scarfColor;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -16 - bobY);
    for (const seg of visual.scarf) ctx.lineTo(seg.x, -16 - bobY + seg.y);
    ctx.stroke();

    // Parka & Head
    ctx.fillStyle = player.color;
    ctx.beginPath();
    ctx.roundRect(-11, -18 - bobY, 22, 21, 9);
    ctx.fill();
    ctx.fillStyle = '#f1eadc';
    ctx.fillRect(-10, -2 - bobY, 20, 4);
    ctx.fillStyle = '#f4d1b5';
    ctx.beginPath();
    ctx.arc(0, -25 - bobY, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = player.hatColor;
    ctx.beginPath();
    ctx.arc(0, -28 - bobY, 9.8, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f4efe6';
    ctx.beginPath();
    ctx.roundRect(-10.5, -30 - bobY, 21, 4.5, 2.5);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -39 - bobY, 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Survival Blade glint in hand
    if (player.inventory.blade && !player.downed) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(11, -10 - bobY);
      ctx.lineTo(22, -20 - bobY);
      ctx.stroke();
    }

    if (player.shielding) {
      const windward = this.smoothedWindAngle + Math.PI;
      ctx.save();
      ctx.translate(0, -14 - bobY);
      ctx.strokeStyle = state.wind.phase === 'gust' ? '#72efdd' : '#90e0ef';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 26, windward - 0.85, windward + 0.85);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
    // Name tag kept upright
    ctx.save();
    ctx.translate(x, y);
    const label = player.downed
      ? `${player.name} · REVIVE [E]`
      : !player.connected
        ? `${player.name} (offline)`
        : player.isBot
          ? `${player.name} · AI`
          : player.name;
    this.drawLandmarkLabel(ctx, label, 0, -52 - bobY, player.downed ? '#fca5a5' : '#f5f0e6');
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
