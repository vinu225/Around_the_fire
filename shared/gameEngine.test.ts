import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, createRoomState, advanceState } from './gameEngine.ts';

test('atomic log claim prevents duplicate wood pickup and awards server score', () => {
  const now = 1_700_000_000_000;
  let state = createRoomState('SNOW42', 'p1', 'Vinu', 0, now, false);
  state = applyAction(state, { type: 'joinRoom', code: 'SNOW42', playerId: 'p2', name: 'Bilal' }, now).state;
  state = applyAction(state, { type: 'startGame', playerId: 'p1', skipPrologue: true }, now).state;

  const targetLog = Object.values(state.logs)[0];
  assert.ok(targetLog);

  state = applyAction(state, { type: 'move', playerId: 'p1', x: targetLog.x, y: targetLog.y }, now).state;
  state = applyAction(state, { type: 'move', playerId: 'p2', x: targetLog.x, y: targetLog.y }, now).state;

  const res1 = applyAction(state, { type: 'claimLog', playerId: 'p1', logId: targetLog.id }, now + 1);
  assert.equal(res1.ok, true);
  assert.equal(res1.state.players.p1.inventory.wood, 1);
  assert.equal(res1.state.players.p1.stats.score, 20);
  assert.equal(res1.state.logs[targetLog.id], undefined);

  const res2 = applyAction(res1.state, { type: 'claimLog', playerId: 'p2', logId: targetLog.id }, now + 2);
  assert.equal(res2.ok, false);
  assert.equal(res2.conflict, true);
  assert.equal(res2.state.metrics.conflictCount, 1);
});

test('mission-critical items can be safely dropped and retrieved', () => {
  const now = 1_700_000_000_000;
  let state = createRoomState('HIM101', 'p1', 'Vinu', 0, now, false);
  state = applyAction(state, { type: 'startGame', playerId: 'p1', skipPrologue: true }, now).state;

  const tentItem = Object.values(state.items).find((i) => i.kind === 'tentKit');
  assert.ok(tentItem);

  state = applyAction(state, { type: 'move', playerId: 'p1', x: tentItem.x, y: tentItem.y }, now).state;
  state = applyAction(state, { type: 'pickupItem', playerId: 'p1', itemId: tentItem.id }, now + 5).state;
  assert.equal(state.players.p1.inventory.tentKit, true);
  assert.equal(state.players.p1.stats.score, 100);

  state = applyAction(state, { type: 'dropItem', playerId: 'p1', kind: 'tentKit' }, now + 10).state;
  assert.equal(state.players.p1.inventory.tentKit, false);

  const dropped = Object.values(state.items).find((i) => i.kind === 'tentKit');
  assert.ok(dropped, 'dropped mission item must persist on ground');
});

test('tent hide advances simulated clock by 1 hour and pushes wildlife away', () => {
  const now = 1_700_000_000_000;
  let state = createRoomState('TENT99', 'p1', 'Vinu', 0, now, false);
  state = applyAction(state, { type: 'startGame', playerId: 'p1', skipPrologue: true }, now).state;
  state = { ...state, campsite: { ...state.campsite, tentDeployed: true } };
  state = applyAction(state, { type: 'spawnWolf', playerId: 'p1' }, now + 1).state;

  const beforeClock = state.clockMinutes;
  const beforeWarmth = state.warmth;
  const rested = applyAction(state, { type: 'hideAdvanceHour', playerId: 'p1' }, now + 10).state;

  assert.ok(rested.clockMinutes >= (beforeClock + 60) % 1440 && rested.clockMinutes < beforeClock + 61);
  assert.ok(rested.warmth < beforeWarmth, 'fire should burn down while hiding');
  assert.ok(rested.players.p1.stats.wildlifeSurvived >= 1);
});

test('lazy tick drains warmth and survival vitals', () => {
  const now = 1_700_000_000_000;
  let state = createRoomState('ICE999', 'p1', 'Vinu', 0, now, false);
  state = applyAction(state, { type: 'startGame', playerId: 'p1', skipPrologue: true }, now).state;
  const later = advanceState(state, now + 1000);
  assert.ok(later.warmth < state.warmth);
  assert.ok(later.players.p1.hunger < state.players.p1.hunger);
  assert.ok(later.players.p1.thirst < state.players.p1.thirst);
});
