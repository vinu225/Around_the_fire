import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoomState } from '@shared/gameEngine';
import type { RoomState, TransportMode } from '@shared/types';
import { WinterRenderer } from './game/renderer';
import { soundEngine } from './audio/soundEngine';
import { GameClient } from './net/gameClient';
import { TitleOverlay } from './components/TitleOverlay';
import { GameHud } from './components/GameHud';
import { AwsInspector } from './components/AwsInspector';
import { EndScreen } from './components/EndScreen';
import { LeaderboardModal } from './components/LeaderboardModal';
import {
  FlareCinematic,
  HelicopterCinematic,
  PrologueCinematic,
  RadioCinematic,
} from './components/Cinematics';

function getOrCreatePlayerId(): string {
  const key = 'ktfa-player-id';
  const existing = sessionStorage.getItem(key);
  if (existing) return existing;
  const id = `survivor-${Math.random().toString(36).slice(2, 8)}`;
  sessionStorage.setItem(key, id);
  return id;
}

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WinterRenderer | null>(null);
  const clientRef = useRef<GameClient | null>(null);
  const keysRef = useRef(new Set<string>());
  const clickTargetRef = useRef<{ x: number; y: number } | null>(null);
  const localPosRef = useRef<{ x: number; y: number }>({ x: 0.3, y: 0.3 });
  const prevWindPhaseRef = useRef<string>('calm');
  const prevBurstIdRef = useRef<string>('');
  const prevPhaseRef = useRef<string>('lobby');

  const [playerId] = useState(getOrCreatePlayerId);
  const [playerName, setPlayerName] = useState('Vinu');
  const [colorIdx, setColorIdx] = useState(0);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [mode, setMode] = useState<TransportMode>('solo');
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [lbOpen, setLbOpen] = useState(false);

  const ambientStateRef = useRef<RoomState>(createRoomState('TP204X', 'preview', 'Host', 0, Date.now(), true));
  const roomStateRef = useRef<RoomState | null>(null);

  useEffect(() => {
    roomStateRef.current = roomState;
  }, [roomState]);

  useEffect(() => {
    const client = new GameClient(
      (nextState, nextMode) => {
        setRoomState(nextState);
        setMode(nextMode);
        setError(null);

        if (nextState.wind.phase === 'telegraph' && prevWindPhaseRef.current !== 'telegraph') {
          soundEngine.playGustAlert();
        }
        prevWindPhaseRef.current = nextState.wind.phase;

        if (nextState.lastBurst && nextState.lastBurst.id !== prevBurstIdRef.current) {
          prevBurstIdRef.current = nextState.lastBurst.id;
          if (nextState.lastBurst.kind === 'stoke' || nextState.lastBurst.kind === 'mission') {
            soundEngine.playStoke();
          } else if (nextState.lastBurst.kind === 'claim' || nextState.lastBurst.kind === 'heal') {
            soundEngine.playClaim();
          } else if (nextState.lastBurst.kind === 'conflict' || nextState.lastBurst.kind === 'wildlife') {
            soundEngine.playConflict();
          }
        }

        if (nextState.phase === 'victory' && prevPhaseRef.current === 'playing') {
          soundEngine.playVictory();
        }
        prevPhaseRef.current = nextState.phase;

        const me = nextState.players[playerId];
        if (me) localPosRef.current = { x: me.x, y: me.y };
      },
      (msg) => setError(msg)
    );
    clientRef.current = client;
    return () => client.leave();
  }, [playerId]);

  const handleInteract = useCallback(() => {
    const s = roomStateRef.current;
    if (!s || s.phase !== 'playing') return;
    soundEngine.unlock();
    clientRef.current?.send({ type: 'interact', playerId });
  }, [playerId]);

  const handleAttack = useCallback(() => {
    const s = roomStateRef.current;
    if (!s || s.phase !== 'playing') return;
    soundEngine.unlock();
    clientRef.current?.send({ type: 'attackWildlife', playerId });
  }, [playerId]);

  const handleShield = useCallback(
    (active: boolean) => {
      const s = roomStateRef.current;
      if (!s || s.phase !== 'playing') return;
      if (active) {
        clickTargetRef.current = null;
        soundEngine.playShieldUp();
      }
      clientRef.current?.send({ type: 'setShield', playerId, active });
    },
    [playerId]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (['w', 'a', 's', 'd'].includes(k) || k.startsWith('arrow')) clickTargetRef.current = null;

      if (!keysRef.current.has(k)) {
        if (k === 'e' || k === 'enter') handleInteract();
        if (k === 'f') handleAttack();
        if (k === ' ') handleShield(true);
        if (k === '1') clientRef.current?.send({ type: 'useItem', playerId, kind: 'food' });
        if (k === '2') clientRef.current?.send({ type: 'useItem', playerId, kind: 'water' });
        if (k === '3') clientRef.current?.send({ type: 'useItem', playerId, kind: 'medkit' });
      }
      keysRef.current.add(k);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keysRef.current.delete(k);
      if (k === ' ') handleShield(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleAttack, handleInteract, handleShield, playerId]);

  // 60 FPS world loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderer = new WinterRenderer();
    rendererRef.current = renderer;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let last = performance.now();
    let moveAccum = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const state = roomStateRef.current ?? ambientStateRef.current;
      const client = clientRef.current;
      soundEngine.updateAmbience(state.wind.strength, state.warmth);

      if (roomStateRef.current && roomStateRef.current.phase === 'playing' && client) {
        const me = roomStateRef.current.players[playerId];
        if (me && me.connected && !me.downed && !me.hidingInTent) {
          let mx = 0;
          let my = 0;
          const keys = keysRef.current;
          if (keys.has('w') || keys.has('arrowup')) my -= 1;
          if (keys.has('s') || keys.has('arrowdown')) my += 1;
          if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
          if (keys.has('d') || keys.has('arrowright')) mx += 1;

          const target = clickTargetRef.current;
          if (mx === 0 && my === 0 && target) {
            const dx = target.x - me.x;
            const dy = target.y - me.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0.05) {
              mx = dx / dist;
              my = dy / dist;
            } else {
              clickTargetRef.current = null;
            }
          }

          if (mx !== 0 || my !== 0) {
            const len = Math.hypot(mx, my);
            const speed = me.shielding ? 0.3 : me.energy < 15 ? 0.48 : 0.78;
            localPosRef.current = {
              x: localPosRef.current.x + (mx / len) * speed * dt,
              y: localPosRef.current.y + (my / len) * speed * dt,
            };
            moveAccum += dt;
            if (moveAccum >= 0.032) {
              moveAccum = 0;
              client.send({
                type: 'move',
                playerId,
                x: localPosRef.current.x,
                y: localPosRef.current.y,
                facingX: mx / len,
                facingY: my / len,
              });
            }
          }
        }
      }

      renderer.render(ctx, window.innerWidth, window.innerHeight, dt, state, playerId, !roomStateRef.current);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [playerId]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    soundEngine.unlock();
    const state = roomStateRef.current;
    const renderer = rendererRef.current;
    if (!state || !renderer || state.phase !== 'playing') return;
    const rect = e.currentTarget.getBoundingClientRect();
    clickTargetRef.current = renderer.screenToWorld(e.clientX, e.clientY, rect);
  };

  const toggleMute = () => {
    soundEngine.unlock();
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
  };

  const isLocalDisconnected = roomState ? !roomState.players[playerId]?.connected : false;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#07101c]">
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        className="block h-full w-full cursor-crosshair touch-none"
      />

      {!roomState && (
        <TitleOverlay
          playerName={playerName}
          colorIdx={colorIdx}
          error={error}
          onNameChange={setPlayerName}
          onColorChange={setColorIdx}
          onOpenLeaderboard={() => setLbOpen(true)}
          onClearError={() => setError(null)}
          onPlaySolo={() => {
            soundEngine.unlock();
            void clientRef.current?.createRoom(playerId, playerName || 'Vinu', colorIdx, true);
          }}
          onHostCoop={() => {
            soundEngine.unlock();
            void clientRef.current?.createRoom(playerId, playerName || 'Vinu', colorIdx, false);
          }}
          onJoinCoop={(code) => {
            soundEngine.unlock();
            void clientRef.current?.joinRoom(code, playerId, playerName || 'Survivor', colorIdx);
          }}
        />
      )}

      {roomState?.phase === 'prologue' && (
        <PrologueCinematic onComplete={() => clientRef.current?.send({ type: 'finishPrologue', playerId })} />
      )}

      {roomState?.phase === 'radio_cinematic' && (
        <RadioCinematic onComplete={() => clientRef.current?.send({ type: 'finishRadioCinematic', playerId })} />
      )}

      {roomState?.phase === 'flare_cinematic' && (
        <FlareCinematic onComplete={() => clientRef.current?.send({ type: 'finishFlareCinematic', playerId })} />
      )}

      {roomState?.phase === 'helicopter_cinematic' && (
        <HelicopterCinematic onComplete={() => clientRef.current?.send({ type: 'finishHeliCinematic', playerId })} />
      )}

      {roomState &&
        (roomState.phase === 'lobby' || roomState.phase === 'playing') && (
          <GameHud
            state={roomState}
            localPlayerId={playerId}
            mode={mode}
            muted={muted}
            inspectorOpen={inspectorOpen}
            onToggleMute={toggleMute}
            onToggleInspector={() => setInspectorOpen((v) => !v)}
            onOpenLeaderboard={() => setLbOpen(true)}
            onToggleReady={() => clientRef.current?.send({ type: 'toggleReady', playerId })}
            onStartGame={() => {
              soundEngine.unlock();
              clientRef.current?.send({ type: 'startGame', playerId });
            }}
            onLeave={() => {
              clientRef.current?.leave();
              setRoomState(null);
              setInspectorOpen(false);
            }}
            onInteract={handleInteract}
            onAttack={handleAttack}
            onUseItem={(kind) => clientRef.current?.send({ type: 'useItem', playerId, kind })}
            onDropItem={(kind) => clientRef.current?.send({ type: 'dropItem', playerId, kind })}
            onShareItem={(targetPlayerId, kind) =>
              clientRef.current?.send({ type: 'shareItem', playerId, targetPlayerId, kind })
            }
            onShieldDown={() => handleShield(true)}
            onShieldUp={() => handleShield(false)}
          />
        )}

      {roomState && inspectorOpen && (
        <AwsInspector
          state={roomState}
          mode={mode}
          isLocalDisconnected={isLocalDisconnected}
          onClose={() => setInspectorOpen(false)}
          onSimulateRace={() => clientRef.current?.send({ type: 'simulateRace', playerId })}
          onTriggerBlizzard={() => clientRef.current?.send({ type: 'triggerBlizzard', playerId })}
          onSpawnWolf={() => clientRef.current?.send({ type: 'spawnWolf', playerId })}
          onSpawnBigfoot={() => clientRef.current?.send({ type: 'spawnBigfoot', playerId })}
          onToggleDisconnect={() =>
            clientRef.current?.send({ type: isLocalDisconnected ? 'reconnect' : 'disconnect', playerId })
          }
        />
      )}

      {roomState && (roomState.phase === 'victory' || roomState.phase === 'defeat') && (
        <EndScreen
          state={roomState}
          onRestart={() => clientRef.current?.send({ type: 'restartGame', playerId })}
          onOpenLeaderboard={() => setLbOpen(true)}
          onLeave={() => {
            clientRef.current?.leave();
            setRoomState(null);
            setInspectorOpen(false);
          }}
        />
      )}

      {lbOpen && <LeaderboardModal onClose={() => setLbOpen(false)} />}
    </div>
  );
}

export default App;
