/**
 * Local WebSocket + Leaderboard HTTP server mirroring AWS API Gateway, Lambda & DynamoDB.
 * Run with: npm run dev:server
 */
import http from 'node:http';
import { createHash } from 'node:crypto';
import type { Socket } from 'node:net';
import { applyAction, advanceState, createRoomState, generateRoomCode } from '../shared/gameEngine.ts';
import type {
  ClientAction,
  LeaderboardEntry,
  RoomState,
  TeamLeaderboardEntry,
} from '../shared/types.ts';

const PORT = Number(process.env.PORT ?? 8787);
const rooms = new Map<string, RoomState>();
const roomSockets = new Map<string, Set<Socket>>();
const socketMeta = new Map<Socket, { roomCode: string; playerId: string }>();

const individualLB: LeaderboardEntry[] = [
  {
    id: 'seed-1',
    name: 'Aarav',
    score: 2680,
    roomCode: 'HIM204',
    missionsCompleted: 5,
    resourcesCollected: 19,
    wildlifeSurvived: 3,
    missionItemsFound: 4,
    teammatesRevived: 1,
    rescued: true,
    rescueTimeSec: 312,
    recordedAt: '2026-12-19T18:10:00.000Z',
  },
  {
    id: 'seed-2',
    name: 'Meera',
    score: 2440,
    roomCode: 'SHM881',
    missionsCompleted: 5,
    resourcesCollected: 16,
    wildlifeSurvived: 2,
    missionItemsFound: 3,
    teammatesRevived: 2,
    rescued: true,
    rescueTimeSec: 348,
    recordedAt: '2026-12-19T19:30:00.000Z',
  },
];

const teamLB: TeamLeaderboardEntry[] = [
  {
    id: 'seed-team-1',
    teamName: 'Straw Hats · Vinu & Bilal',
    roomCode: 'HP204X',
    teamScore: 5120,
    playersRescued: 2,
    totalPlayers: 2,
    missionsCompleted: 5,
    totalResources: 35,
    rescueTimeSec: 312,
    recordedAt: '2026-12-19T18:10:00.000Z',
  },
];

function recordScores(state: RoomState) {
  const players = Object.values(state.players).filter((p) => !p.isBot);
  const missionsCompleted = state.mission.completedMissions.length + (state.phase === 'victory' ? 1 : 0);
  const rescueTimeSec = Math.round(state.elapsedMs / 1000);
  const nowIso = new Date().toISOString();

  for (const p of players) {
    individualLB.push({
      id: `${state.code}-${p.id}-${Date.now()}`,
      name: p.name,
      score: Math.round(p.stats.score),
      roomCode: state.code,
      missionsCompleted,
      resourcesCollected: p.stats.logsCollected + p.stats.foodCollected + p.stats.waterCollected,
      wildlifeSurvived: p.stats.wildlifeSurvived,
      missionItemsFound: p.stats.missionItemsFound,
      teammatesRevived: p.stats.teammatesRevived,
      rescued: state.phase === 'victory',
      rescueTimeSec,
      recordedAt: nowIso,
    });
  }

  teamLB.push({
    id: `team-${state.code}-${Date.now()}`,
    teamName: players.map((p) => p.name).join(' · ') || 'Crew',
    roomCode: state.code,
    teamScore: players.reduce((acc, p) => acc + Math.round(p.stats.score), 0),
    playersRescued: state.phase === 'victory' ? players.filter((p) => !p.downed).length : 0,
    totalPlayers: players.length,
    missionsCompleted,
    totalResources: players.reduce(
      (acc, p) => acc + p.stats.logsCollected + p.stats.foodCollected + p.stats.waterCollected,
      0
    ),
    rescueTimeSec,
    recordedAt: nowIso,
  });
}

function sendFrame(socket: Socket, data: unknown) {
  if (socket.destroyed) return;
  const payload = Buffer.from(JSON.stringify(data));
  const len = payload.length;
  let header: Buffer;
  if (len < 126) header = Buffer.from([0x81, len]);
  else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  socket.write(Buffer.concat([header, payload]));
}

function broadcast(roomCode: string, data: unknown) {
  const set = roomSockets.get(roomCode);
  if (!set) return;
  for (const s of set) sendFrame(s, data);
}

function decodeFrames(buf: Buffer): { messages: string[]; rest: Buffer } {
  const messages: string[] = [];
  let offset = 0;
  while (offset + 2 <= buf.length) {
    const opcode = buf[offset] & 0x0f;
    const masked = (buf[offset + 1] & 0x80) !== 0;
    let len = buf[offset + 1] & 0x7f;
    let headerLen = 2;
    if (len === 126) {
      if (offset + 4 > buf.length) break;
      len = buf.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (len === 127) {
      if (offset + 10 > buf.length) break;
      len = Number(buf.readBigUInt64BE(offset + 2));
      headerLen = 10;
    }
    const maskLen = masked ? 4 : 0;
    if (offset + headerLen + maskLen + len > buf.length) break;
    if (opcode === 0x08) return { messages, rest: Buffer.alloc(0) };
    const start = offset + headerLen + maskLen;
    const payload = Buffer.from(buf.subarray(start, start + len));
    if (masked) {
      const mask = buf.subarray(offset + headerLen, offset + headerLen + 4);
      for (let i = 0; i < len; i++) payload[i] ^= mask[i % 4];
    }
    if (opcode === 0x01) messages.push(payload.toString('utf8'));
    offset = start + len;
  }
  return { messages, rest: buf.subarray(offset) };
}

function handleMessage(socket: Socket, raw: string) {
  let msg: ClientAction & { roomCode?: string };
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  const now = Date.now();
  if (msg.type === 'createRoom') {
    const code = generateRoomCode(now);
    const state = createRoomState(code, msg.playerId, msg.name, msg.colorIdx ?? 0, now, Boolean(msg.soloBots));
    rooms.set(code, state);
    if (!roomSockets.has(code)) roomSockets.set(code, new Set());
    roomSockets.get(code)!.add(socket);
    socketMeta.set(socket, { roomCode: code, playerId: msg.playerId });
    broadcast(code, { type: 'state', state });
    return;
  }
  const code = (msg.type === 'joinRoom' ? msg.code : msg.roomCode)?.toUpperCase();
  if (!code) return;
  const current = rooms.get(code);
  if (!current) {
    sendFrame(socket, { type: 'error', message: `Room ${code} not found.` });
    return;
  }
  if (msg.type === 'joinRoom') {
    if (!roomSockets.has(code)) roomSockets.set(code, new Set());
    roomSockets.get(code)!.add(socket);
    socketMeta.set(socket, { roomCode: code, playerId: msg.playerId });
  }
  const res = applyAction(current, msg, now);
  if (current.phase !== res.state.phase && (res.state.phase === 'victory' || res.state.phase === 'defeat')) {
    recordScores(res.state);
  }
  rooms.set(code, res.state);
  broadcast(code, { type: 'state', state: res.state, conflict: res.conflict, reason: res.reason });
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (room.phase === 'playing') {
      const next = advanceState(room, now);
      if (room.phase !== next.phase && (next.phase === 'victory' || next.phase === 'defeat')) {
        recordScores(next);
      }
      rooms.set(code, next);
      broadcast(code, { type: 'state', state: next });
    }
  }
}, 220);

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url === '/leaderboard') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        individual: [...individualLB].sort((a, b) => b.score - a.score).slice(0, 15),
        teams: [...teamLB].sort((a, b) => b.teamScore - a.teamScore).slice(0, 15),
      })
    );
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true, rooms: rooms.size, mode: 'local-ws' }));
});

server.on('upgrade', (req, socket: Socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0C5B95DC`).digest('base64');
  socket.write(
    ['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, '\r\n'].join('\r\n')
  );
  let buffer: Buffer = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    const decoded = decodeFrames(buffer);
    buffer = decoded.rest;
    for (const m of decoded.messages) handleMessage(socket, m);
  });
  socket.on('close', () => {
    const meta = socketMeta.get(socket);
    if (meta) {
      roomSockets.get(meta.roomCode)?.delete(socket);
      const room = rooms.get(meta.roomCode);
      if (room) {
        const next = applyAction(room, { type: 'disconnect', playerId: meta.playerId }, Date.now()).state;
        rooms.set(meta.roomCode, next);
        broadcast(meta.roomCode, { type: 'state', state: next });
      }
      socketMeta.delete(socket);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Keep the Fire Alive server running on ws://localhost:${PORT} (+ GET /leaderboard)`);
});
