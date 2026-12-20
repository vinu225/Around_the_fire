/**
 * Smart cooperative AI teammates (Aya & Kabir) for Solo survival sessions.
 * Handles firewood gathering, camp stoking, windward gale shielding, wolf defense & eating/drinking.
 */
import { CLAIM_RADIUS, FIRE_RADIUS } from '@shared/gameEngine';
import type { ClientAction, LogItem, RoomState } from '@shared/types';

export function computeBotActions(state: RoomState, dtSec: number): ClientAction[] {
  if (state.phase !== 'playing') return [];
  const actions: ClientAction[] = [];
  const windwardAngle = state.wind.angle + Math.PI;
  const needShield = state.wind.phase === 'telegraph' || state.wind.phase === 'gust';

  const bots = Object.values(state.players).filter((p) => p.isBot && p.connected && !p.downed);
  const logs = Object.values(state.logs);
  const wolves = Object.values(state.wildlife);

  bots.forEach((bot, idx) => {
    const speed = 0.56;
    const isShielder = idx === 0;

    // Self-care if hungry/thirsty
    if (bot.hunger < 38 && bot.inventory.food > 0) {
      actions.push({ type: 'useItem', playerId: bot.id, kind: 'food' });
    }
    if (bot.thirst < 38 && bot.inventory.water > 0) {
      actions.push({ type: 'useItem', playerId: bot.id, kind: 'water' });
    }

    // Repel close wolf or actively rally to fight Bigfoot during rescue!
    const closeEnemy = wolves.find((w) => Math.hypot(w.x - bot.x, w.y - bot.y) < (w.kind === 'bigfoot' ? 0.42 : 0.34));
    if (closeEnemy) {
      actions.push({ type: 'attackWildlife', playerId: bot.id });
    }
    const bigfoot = wolves.find((w) => w.kind === 'bigfoot');
    if (bigfoot && !bot.carrying && bot.inventory.wood === 0) {
      const d = Math.hypot(bigfoot.x - bot.x, bigfoot.y - bot.y);
      if (d > 0.3) {
        const step = Math.min(d, speed * 1.1 * dtSec);
        actions.push({
          type: 'move',
          playerId: bot.id,
          x: bot.x + ((bigfoot.x - bot.x) / d) * step,
          y: bot.y + ((bigfoot.y - bot.y) / d) * step,
        });
      }
      return;
    }

    // Stoke campfire when carrying wood
    if (bot.carrying || bot.inventory.wood > 0) {
      const a = Math.atan2(bot.y, bot.x);
      const tx = Math.cos(a) * (FIRE_RADIUS + 0.14);
      const ty = Math.sin(a) * (FIRE_RADIUS + 0.14);
      const d = Math.hypot(tx - bot.x, ty - bot.y);
      if (Math.hypot(bot.x, bot.y) <= FIRE_RADIUS + 0.28) {
        actions.push({ type: 'stokeFire', playerId: bot.id });
      } else {
        const step = Math.min(d, speed * dtSec);
        actions.push({
          type: 'move',
          playerId: bot.id,
          x: bot.x + ((tx - bot.x) / Math.max(d, 0.001)) * step,
          y: bot.y + ((ty - bot.y) / Math.max(d, 0.001)) * step,
        });
      }
      return;
    }

    // Stand windward during gusts
    if (needShield && isShielder && bot.stamina > 20) {
      const tx = Math.cos(windwardAngle) * 0.38;
      const ty = Math.sin(windwardAngle) * 0.38;
      const d = Math.hypot(tx - bot.x, ty - bot.y);
      if (d > 0.07) {
        if (bot.shielding) actions.push({ type: 'setShield', playerId: bot.id, active: false });
        const step = Math.min(d, speed * 1.15 * dtSec);
        actions.push({
          type: 'move',
          playerId: bot.id,
          x: bot.x + ((tx - bot.x) / d) * step,
          y: bot.y + ((ty - bot.y) / d) * step,
        });
      } else if (!bot.shielding) {
        actions.push({ type: 'setShield', playerId: bot.id, active: true, angle: windwardAngle });
      }
      return;
    }

    if (bot.shielding) actions.push({ type: 'setShield', playerId: bot.id, active: false });

    // Gather best nearby firewood log
    if (logs.length > 0 && state.warmth < 88) {
      let best: LogItem | null = null;
      let bestScore = -Infinity;
      for (const l of logs) {
        const d = Math.hypot(l.x - bot.x, l.y - bot.y);
        const s = l.warmthValue * 0.025 - d;
        if (s > bestScore) {
          bestScore = s;
          best = l;
        }
      }
      if (best) {
        const d = Math.hypot(best.x - bot.x, best.y - bot.y);
        if (d <= CLAIM_RADIUS * 0.88) {
          actions.push({ type: 'claimLog', playerId: bot.id, logId: best.id });
        } else {
          const step = Math.min(d, speed * dtSec);
          actions.push({
            type: 'move',
            playerId: bot.id,
            x: bot.x + ((best.x - bot.x) / d) * step,
            y: bot.y + ((best.y - bot.y) / d) * step,
          });
        }
      }
    }
  });

  return actions;
}
