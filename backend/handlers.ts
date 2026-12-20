/**
 * AWS Lambda Handlers for Keep the Fire Alive: Lost in the Himalayas.
 * - Real-time WebSocket room sync with DynamoDB optimistic locking
 * - Decoupled server-validated Individual & Team Leaderboards
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  ApiGatewayManagementApiClient,
  PostToConnectionCommand,
} from '@aws-sdk/client-apigatewaymanagementapi';
import { applyAction, createRoomState, generateRoomCode } from '../shared/gameEngine.ts';
import type {
  ClientAction,
  LeaderboardEntry,
  RoomState,
  TeamLeaderboardEntry,
} from '../shared/types.ts';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const ROOMS_TABLE = process.env.ROOMS_TABLE ?? '';
const CONNECTIONS_TABLE = process.env.CONNECTIONS_TABLE ?? '';
const INDIVIDUAL_LB_TABLE = process.env.INDIVIDUAL_LB_TABLE ?? '';
const TEAM_LB_TABLE = process.env.TEAM_LB_TABLE ?? '';

interface WsEvent {
  requestContext: {
    connectionId: string;
    domainName: string;
    stage: string;
  };
  body?: string;
}

function apiClient(event: WsEvent) {
  return new ApiGatewayManagementApiClient({
    endpoint: `https://${event.requestContext.domainName}/${event.requestContext.stage}`,
  });
}

async function broadcastRoom(event: WsEvent, roomCode: string, payload: unknown) {
  const client = apiClient(event);
  const res = await ddb.send(
    new QueryCommand({
      TableName: CONNECTIONS_TABLE,
      IndexName: 'ByRoom',
      KeyConditionExpression: 'roomCode = :rc',
      ExpressionAttributeValues: { ':rc': roomCode },
    })
  );
  const data = Buffer.from(JSON.stringify(payload));
  await Promise.allSettled(
    (res.Items ?? []).map(async (item) => {
      try {
        await client.send(new PostToConnectionCommand({ ConnectionId: item.connectionId, Data: data }));
      } catch (err: unknown) {
        const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
        if (status === 410) {
          await ddb.send(new DeleteCommand({ TableName: CONNECTIONS_TABLE, Key: { connectionId: item.connectionId } }));
        }
      }
    })
  );
}

/**
 * Server-side score validation: computes and persists leaderboard rows directly from
 * authoritative RoomState — clients can NEVER submit arbitrary scores.
 */
async function persistValidatedScores(state: RoomState) {
  if (!INDIVIDUAL_LB_TABLE || !TEAM_LB_TABLE) return;
  const nowIso = new Date().toISOString();
  const rescueTimeSec = Math.round(state.elapsedMs / 1000);
  const players = Object.values(state.players).filter((p) => !p.isBot);
  const missionsCompleted = state.mission.completedMissions.length + (state.phase === 'victory' ? 1 : 0);

  await Promise.allSettled(
    players.map((p) => {
      const entry: LeaderboardEntry = {
        id: `${state.code}-${p.id}-${state.metrics.version}`,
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
      };
      return ddb.send(new PutCommand({ TableName: INDIVIDUAL_LB_TABLE, Item: entry }));
    })
  );

  const teamEntry: TeamLeaderboardEntry = {
    id: `team-${state.code}-${state.metrics.version}`,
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
  };
  await ddb.send(new PutCommand({ TableName: TEAM_LB_TABLE, Item: teamEntry }));
}

async function mutateRoomAtomically(roomCode: string, action: ClientAction, maxRetries = 4) {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const got = await ddb.send(new GetCommand({ TableName: ROOMS_TABLE, Key: { roomCode } }));
    if (!got.Item?.state) return null;

    const current = got.Item.state as RoomState;
    const expectedVersion = current.metrics.version;
    const result = applyAction(current, action, Date.now());

    try {
      await ddb.send(
        new UpdateCommand({
          TableName: ROOMS_TABLE,
          Key: { roomCode },
          UpdateExpression: 'SET #s = :state, #v = :newVersion, #ttl = :ttl',
          ConditionExpression: '#v = :expectedVersion',
          ExpressionAttributeNames: { '#s': 'state', '#v': 'version', '#ttl': 'ttl' },
          ExpressionAttributeValues: {
            ':state': result.state,
            ':newVersion': result.state.metrics.version,
            ':expectedVersion': expectedVersion,
            ':ttl': result.state.metrics.roomTtlEpoch,
          },
        })
      );

      // Persist server-validated scores once when match concludes
      if (
        (current.phase !== 'victory' && result.state.phase === 'victory') ||
        (current.phase !== 'defeat' && result.state.phase === 'defeat')
      ) {
        await persistValidatedScores(result.state);
      }

      return result;
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') continue;
      throw err;
    }
  }
  return null;
}

export async function onConnect() {
  return { statusCode: 200, body: 'connected' };
}

export async function onDisconnect(event: WsEvent) {
  const { connectionId } = event.requestContext;
  const conn = await ddb.send(new GetCommand({ TableName: CONNECTIONS_TABLE, Key: { connectionId } }));
  if (conn.Item) {
    const { roomCode, playerId } = conn.Item as { roomCode: string; playerId: string };
    await ddb.send(new DeleteCommand({ TableName: CONNECTIONS_TABLE, Key: { connectionId } }));
    const updated = await mutateRoomAtomically(roomCode, { type: 'disconnect', playerId });
    if (updated) await broadcastRoom(event, roomCode, { type: 'state', state: updated.state });
  }
  return { statusCode: 200, body: 'disconnected' };
}

export async function onAction(event: WsEvent) {
  if (!event.body) return { statusCode: 400, body: 'missing body' };
  const payload = JSON.parse(event.body) as ClientAction & { roomCode?: string };
  const { connectionId } = event.requestContext;
  const ttl = Math.floor(Date.now() / 1000) + 3600;

  if (payload.type === 'createRoom') {
    const roomCode = generateRoomCode(Date.now());
    const state = createRoomState(
      roomCode,
      payload.playerId,
      payload.name,
      payload.colorIdx ?? 0,
      Date.now(),
      Boolean(payload.soloBots)
    );
    await ddb.send(
      new PutCommand({ TableName: ROOMS_TABLE, Item: { roomCode, state, version: state.metrics.version, ttl } })
    );
    await ddb.send(
      new PutCommand({ TableName: CONNECTIONS_TABLE, Item: { connectionId, roomCode, playerId: payload.playerId, ttl } })
    );
    await broadcastRoom(event, roomCode, { type: 'state', state });
    return { statusCode: 200, body: 'room created' };
  }

  const roomCode = (payload.type === 'joinRoom' ? payload.code : payload.roomCode)?.toUpperCase();
  if (!roomCode) return { statusCode: 400, body: 'missing roomCode' };

  if (payload.type === 'joinRoom') {
    await ddb.send(
      new PutCommand({ TableName: CONNECTIONS_TABLE, Item: { connectionId, roomCode, playerId: payload.playerId, ttl } })
    );
  }

  const updated = await mutateRoomAtomically(roomCode, payload);
  if (!updated) return { statusCode: 404, body: 'room not found' };

  await broadcastRoom(event, roomCode, {
    type: 'state',
    state: updated.state,
    conflict: updated.conflict,
    reason: updated.reason,
  });

  return { statusCode: 200, body: 'ok' };
}

export async function getLeaderboards() {
  const [ind, team] = await Promise.all([
    ddb.send(new ScanCommand({ TableName: INDIVIDUAL_LB_TABLE, Limit: 50 })),
    ddb.send(new ScanCommand({ TableName: TEAM_LB_TABLE, Limit: 50 })),
  ]);

  const individual = ((ind.Items ?? []) as LeaderboardEntry[])
    .sort((a, b) => b.score - a.score)
    .slice(0, 15);
  const teams = ((team.Items ?? []) as TeamLeaderboardEntry[])
    .sort((a, b) => b.teamScore - a.teamScore)
    .slice(0, 15);

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify({ individual, teams }),
  };
}
