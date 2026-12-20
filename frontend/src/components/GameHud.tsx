import { useEffect, useRef, useState } from 'react';
import {
  Flame,
  Wind,
  Shield,
  Volume2,
  VolumeX,
  Copy,
  Check,
  LogOut,
  Database,
  Play,
  Heart,
  Utensils,
  Droplets,
  ThermometerSnowflake,
  Zap,
  Swords,
  CheckCircle2,
  Circle,
  Trophy,
  Trash2,
  Share2,
  CloudSnow,
  Clock,
  ChevronDown,
  ChevronUp,
  Compass,
} from 'lucide-react';
import { formatSimClock } from '@shared/gameEngine';
import {
  ITEM_META,
  type ItemKind,
  type RoomState,
  type TransportMode,
} from '@shared/types';

interface GameHudProps {
  state: RoomState;
  localPlayerId: string;
  mode: TransportMode;
  muted: boolean;
  inspectorOpen: boolean;
  onToggleMute: () => void;
  onToggleInspector: () => void;
  onOpenLeaderboard: () => void;
  onToggleReady: () => void;
  onStartGame: () => void;
  onLeave: () => void;
  onInteract: () => void;
  onAttack: () => void;
  onUseItem: (kind: 'food' | 'water' | 'medkit' | 'wood') => void;
  onDropItem: (kind: ItemKind) => void;
  onShareItem: (targetPlayerId: string, kind: ItemKind) => void;
  onShieldDown: () => void;
  onShieldUp: () => void;
}

const OBJECTIVE_HINTS: Record<string, string> = {
  // Day 1
  explore_crash: 'Head West to the Flight TP-204 wreckage',
  collect_wood: 'Walk near glowing logs and press E',
  find_food: 'Pick up trail rations near the wreckage or camp',
  deploy_tent: 'Grab the teal Tent kit (West), then press E near camp',
  build_fire: 'Return to the fire pit and press E with wood',
  survive_night: 'Keep fire lit or press E at the tent to rest +1 hr',
  // Day 2
  find_blade: 'Search West around the plane wreckage (E)',
  find_water: 'Head East to the Frozen Stream (E)',
  explore_deep: 'Scout Bear Hollow Woods to the South-East',
  gather_more_wood: 'Use E near logs — Blade grants bonus wood',
  return_camp: 'Follow the warmth back to the central campfire',
  // Mission 3
  find_battery: 'Search the West wreckage for the yellow Battery',
  install_battery: 'Bring battery to the Camp Radio and press E',
  activate_radio: 'Press E at the Camp Radio to call Rescue',
  // Mission 4
  find_flare: 'Search the West wreckage for the red Flare',
  reach_clearing: 'Head North to the open Ridge Clearing (LZ)',
  fire_flare: 'Stand on the North Ridge LZ and press E',
  // Mission 5
  defeat_bigfoot: 'Press F repeatedly to kill Bigfoot — Blade deals heavy damage',
  hold_countdown: 'Keep warmth > 0% until the chopper arrives',
  keep_fire: 'Stoke firewood (E) and shield gusts (Space)',
  board_heli: 'Run North to the LZ and press E to board!',
};

const MODE_BADGE: Record<TransportMode, { label: string; dot: string }> = {
  'aws-ws': { label: 'AWS WebSocket', dot: 'bg-emerald-400' },
  'local-ws': { label: 'Local WS Relay', dot: 'bg-sky-400' },
  'tab-sync': { label: 'Live Tab Sync', dot: 'bg-amber-400' },
  solo: { label: 'Solo · AI Crew', dot: 'bg-amber-300' },
};

function VitalBar({
  icon,
  value,
  color,
  label,
}: {
  icon: React.ReactNode;
  value: number;
  color: string;
  label: string;
}) {
  const v = Math.round(value);
  return (
    <div className="flex items-center gap-1.5" title={`${label}: ${v}%`}>
      <span className="shrink-0 opacity-90">{icon}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-900/90 ring-1 ring-white/10">
        <div
          className="h-full rounded-full transition-all duration-150"
          style={{ width: `${v}%`, backgroundColor: color }}
        />
      </div>
      <span className="font-mono-num w-6 text-right text-[9.5px] font-semibold text-slate-200">{v}</span>
    </div>
  );
}

export function GameHud({
  state,
  localPlayerId,
  mode,
  muted,
  inspectorOpen,
  onToggleMute,
  onToggleInspector,
  onOpenLeaderboard,
  onToggleReady,
  onStartGame,
  onLeave,
  onInteract,
  onAttack,
  onUseItem,
  onDropItem,
  onShareItem,
  onShieldDown,
  onShieldUp,
}: GameHudProps) {
  const [copied, setCopied] = useState(false);
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [isSpotlight, setIsSpotlight] = useState(true);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [boxSize, setBoxSize] = useState({ w: 280, h: 124 });
  const taskBoxRef = useRef<HTMLDivElement | null>(null);

  const me = state.players[localPlayerId];
  const warmth = Math.round(state.warmth);
  const isDanger = warmth <= 26;
  const isGale = state.wind.phase === 'gust';
  const isTelegraph = state.wind.phase === 'telegraph';
  const modeInfo = MODE_BADGE[mode];
  const otherAlly = Object.values(state.players).find((p) => p.id !== localPlayerId && p.connected);
  const rescueHrs = (state.mission.rescueCountdownMs / state.mission.rescueMaxMs) * 3;

  // One-task-at-a-time derivation: show strictly the next incomplete objective
  const totalTasks = state.mission.objectives.length;
  const completedCount = state.mission.objectives.filter((o) => o.done).length;
  const currentTaskIdx = state.mission.objectives.findIndex((o) => !o.done);
  const activeTask =
    currentTaskIdx >= 0 ? state.mission.objectives[currentTaskIdx] : null;
  const stepNumber = currentTaskIdx >= 0 ? currentTaskIdx + 1 : totalTasks;
  const chapterTag = state.mission.title.split('·')[0]?.trim() || state.mission.title;
  const activeTaskKey = state.phase === 'playing' ? `${state.mission.id}:${activeTask?.id ?? 'done'}` : '';
  const missionSpotlightKey = state.phase === 'playing' ? state.mission.id : '';

  // Keep viewport metrics fresh on window resize
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Measure unscaled natural box height when docked/updated so bottom-center math is exact
  useEffect(() => {
    if (!taskBoxRef.current || state.phase !== 'playing') return;
    const el = taskBoxRef.current;
    setBoxSize({ w: el.offsetWidth || 280, h: el.offsetHeight || 124 });
  }, [activeTaskKey, state.phase, showAllTasks]);

  // Spotlight once per day/mission in bottom-center for 2.6s, then smoothly shrink & fly to top-left!
  useEffect(() => {
    if (!missionSpotlightKey) return;
    setShowAllTasks(false);
    setIsSpotlight(true);
    const timer = window.setTimeout(() => {
      setIsSpotlight(false);
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [missionSpotlightKey]);

  // Hardware-accelerated transform from top-right anchor -> large bottom-center spotlight
  const edgePad = viewport.w < 640 ? 12 : 16;
  const topAnchor = viewport.w < 640 ? 52 : 56;
  const bottomClearance = viewport.w < 640 ? 128 : 118;
  const spotScale = viewport.w < 640 ? 1.06 : 1.28;
  const spotDx = Math.round((boxSize.w * spotScale) / 2 + edgePad - viewport.w / 2);
  const spotDy = Math.max(0, Math.round(viewport.h - boxSize.h * spotScale - bottomClearance - topAnchor));
  const taskTransform = isSpotlight
    ? `translate3d(${spotDx}px, ${spotDy}px, 0) scale(${spotScale})`
    : 'translate3d(0px, 0px, 0) scale(1)';

  const handleCopy = () => {
    void navigator.clipboard?.writeText(state.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  const weatherLabel =
    state.weather === 'blizzard'
      ? 'BLIZZARD'
      : state.weather === 'heavy_snow'
        ? 'HEAVY SNOW'
        : state.weather === 'fog'
          ? 'DENSE FOG'
          : state.weather === 'snow'
            ? 'SNOW'
            : 'CLEAR';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4">
      {/* ANIMATED ONE-TASK-AT-A-TIME BOX: starts large in bottom-center, shrinks & flies smoothly to top-right */}
      {state.phase === 'playing' && (
        <div
          ref={taskBoxRef}
          onClick={() => {
            if (isSpotlight) setIsSpotlight(false);
          }}
          style={{
            transformOrigin: 'top right',
            transform: taskTransform,
            transition:
              'transform 820ms cubic-bezier(0.22, 1, 0.36, 1), border-color 650ms ease, box-shadow 650ms ease',
            borderColor: isSpotlight ? 'rgba(252, 211, 77, 0.65)' : undefined,
            boxShadow: isSpotlight
              ? '0 22px 60px rgba(0,0,0,0.62), 0 0 32px rgba(251,191,36,0.28)'
              : undefined,
          }}
          title={isSpotlight ? 'Click to pin task to top-right' : undefined}
          className={`pointer-events-auto glass-warm fixed top-[52px] right-3 sm:top-[56px] sm:right-4 z-20 w-[268px] sm:w-[292px] rounded-2xl p-3.5 will-change-transform ${
            isSpotlight ? 'cursor-pointer' : ''
          }`}
        >
          {/* Chapter label + step counter + score */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300/95">
              {chapterTag} · Task {stepNumber}/{totalTasks}
            </span>
            <span className="font-mono-num rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
              {me?.stats.score ?? 0} pts
            </span>
          </div>

          {/* Segmented progress bar */}
          <div className="mt-2 flex items-center gap-1">
            {state.mission.objectives.map((o) => {
              const isCurrent = activeTask?.id === o.id;
              return (
                <span
                  key={o.id}
                  className={`h-1 flex-1 rounded-full transition-all duration-300 ${
                    o.done
                      ? 'bg-emerald-400'
                      : isCurrent
                        ? 'bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.75)]'
                        : 'bg-white/15'
                  }`}
                />
              );
            })}
          </div>

          {/* SINGLE ACTIVE TASK */}
          {activeTask ? (
            <div className="mt-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[13.5px] font-semibold leading-snug text-amber-50">
                  {activeTask.label}
                </p>
                {activeTask.target && (
                  <span className="font-mono-num shrink-0 rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] font-bold text-amber-200 ring-1 ring-amber-300/35">
                    {activeTask.current ?? 0}/{activeTask.target}
                  </span>
                )}
              </div>
              {OBJECTIVE_HINTS[activeTask.id] && (
                <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug text-sky-100/80">
                  <Compass className="mt-0.5 h-3 w-3 shrink-0 text-amber-300/85" />
                  <span>{OBJECTIVE_HINTS[activeTask.id]}</span>
                </p>
              )}
            </div>
          ) : (
            <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>All tasks complete!</span>
            </div>
          )}

          {/* Footer: count + optional checklist expand */}
          <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2">
            <span className="text-[10px] text-slate-400">
              {completedCount}/{totalTasks} done
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsSpotlight(false);
                setShowAllTasks((v) => !v);
              }}
              className="flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-slate-300 transition hover:text-amber-200"
            >
              <span>{showAllTasks ? 'Focus view' : 'View all'}</span>
              {showAllTasks ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>

          {showAllTasks && (
            <div className="mt-2 space-y-1 border-t border-white/8 pt-2">
              {state.mission.objectives.map((o) => {
                const isCurrent = activeTask?.id === o.id;
                return (
                  <div
                    key={o.id}
                    className={`flex items-start gap-1.5 text-[10.5px] leading-tight ${
                      o.done
                        ? 'text-emerald-300/70 line-through'
                        : isCurrent
                          ? 'font-semibold text-amber-100'
                          : 'text-slate-400'
                    }`}
                  >
                    {o.done ? (
                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                    ) : (
                      <Circle
                        className={`mt-0.5 h-3 w-3 shrink-0 ${
                          isCurrent ? 'text-amber-300' : 'text-slate-500'
                        }`}
                      />
                    )}
                    <span>
                      {o.label}
                      {o.target ? ` (${o.current ?? 0}/${o.target})` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TOP ROW */}
      <div className="flex items-start justify-between gap-2.5">
        {/* Top-left: Campfire Warmth & 5 Survival Vitals */}
        <div className="pointer-events-auto glass-warm w-[235px] sm:w-[258px] rounded-2xl p-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Flame className={`h-4 w-4 ${isDanger ? 'animate-pulse text-sky-300' : 'text-amber-300'}`} />
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-amber-100/90">
                Fire Warmth
              </span>
            </div>
            <span className={`font-mono-num text-xs font-bold ${isDanger ? 'text-sky-200' : 'text-amber-200'}`}>
              {warmth}%
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-900/90 ring-1 ring-white/10">
            <div
              className="h-full rounded-full transition-all duration-150"
              style={{
                width: `${warmth}%`,
                background: isDanger
                  ? 'linear-gradient(90deg,#38bdf8,#fb923c)'
                  : 'linear-gradient(90deg,#ea580c,#f59e0b,#fde68a)',
              }}
            />
          </div>

          {me && (
            <div className="mt-2.5 space-y-1">
              <VitalBar icon={<Heart className="h-3 w-3 text-rose-400" />} value={me.health} color="#f43f5e" label="Health" />
              <VitalBar icon={<Utensils className="h-3 w-3 text-amber-300" />} value={me.hunger} color="#f59e0b" label="Hunger" />
              <VitalBar icon={<Droplets className="h-3 w-3 text-sky-300" />} value={me.thirst} color="#38bdf8" label="Thirst" />
              <VitalBar icon={<ThermometerSnowflake className="h-3 w-3 text-cyan-200" />} value={me.bodyTemp} color="#67e8f9" label="Body Temp" />
              <VitalBar icon={<Zap className="h-3 w-3 text-emerald-300" />} value={me.energy} color="#34d399" label="Energy" />
            </div>
          )}

          <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-1.5 text-[10px] text-slate-300">
            <span className="flex items-center gap-1 font-mono-num">
              <Clock className="h-3 w-3 text-amber-200" />
              Day {state.day} · {formatSimClock(state.clockMinutes)}
            </span>
            <span className="flex items-center gap-1 font-semibold text-sky-200">
              <CloudSnow className="h-3 w-3" />
              {weatherLabel} {state.temperatureC}°C
            </span>
          </div>
        </div>

        {/* Top-center: Wind / Rescue Countdown banner */}
        <div className="hidden md:flex flex-col items-center gap-2">
          {state.mission.id === 'mission5' && state.phase === 'playing' && (() => {
            const bigfootAlive = Object.values(state.wildlife).some((w) => w.kind === 'bigfoot');
            const label = state.mission.heliArrived
              ? 'HELICOPTER AT LZ — RUN NORTH & PRESS E!'
              : bigfootAlive && state.mission.rescueCountdownMs <= 0
                ? 'HELI HOLDING — KILL BIGFOOT TO CLEAR LZ!'
                : bigfootAlive
                  ? `BIGFOOT ACTIVE · HELI ETA: ${rescueHrs.toFixed(1)} HRS`
                  : `RESCUE HELI ETA: ${rescueHrs.toFixed(1)} HRS`;
            return (
              <div className="rounded-full border border-rose-300/60 bg-rose-950/80 px-4 py-1.5 text-xs font-bold text-rose-100 backdrop-blur-md">
                {label}
              </div>
            );
          })()}
          {(isTelegraph || isGale) && state.phase === 'playing' && (
            <div
              className={`animate-pulse-banner flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold backdrop-blur-md ${
                isGale
                  ? 'border-sky-300/60 bg-sky-950/75 text-sky-100'
                  : 'border-amber-300/55 bg-amber-950/75 text-amber-100'
              }`}
            >
              <Wind className="h-3.5 w-3.5" />
              <span>
                {isGale
                  ? `GALE FROM ${state.wind.warningText} · ${Math.round(state.shieldCoverage * 100)}% BLOCKED`
                  : `GUST FROM ${state.wind.warningText} — SHIELD!`}
              </span>
            </div>
          )}
        </div>

        {/* Top-right: Quick Controls (docked Task Box sits cleanly beneath) */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopy}
              title="Copy room code"
              className="glass-pill flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-white/12"
            >
              <span className={`h-2 w-2 rounded-full ${modeInfo.dot}`} />
              <span className="font-mono-num tracking-wider">{state.code}</span>
              {copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3 opacity-70" />}
            </button>
            <button
              type="button"
              onClick={onOpenLeaderboard}
              title="Leaderboards"
              className="glass-pill cursor-pointer rounded-full p-1.5 text-amber-300 hover:bg-white/12"
            >
              <Trophy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Unmute' : 'Mute'}
              className="glass-pill cursor-pointer rounded-full p-1.5 text-amber-100 hover:bg-white/12"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onLeave}
              title="Leave"
              className="glass-pill cursor-pointer rounded-full p-1.5 text-rose-200 hover:bg-rose-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* LOBBY OVERLAY */}
      {state.phase === 'lobby' && (
        <div className="pointer-events-auto mx-auto mt-auto mb-5 w-full max-w-md rounded-2xl glass-warm p-5 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300">
            Taipei Rescue Lobby · Room {state.code}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {Object.values(state.players).map((p) => (
              <div key={p.id} className="flex items-center gap-1.5 rounded-full bg-slate-950/65 px-3 py-1 text-xs ring-1 ring-white/10">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
                <span className="font-semibold text-amber-50">{p.name}{p.isBot ? ' · AI' : ''}</span>
                <span className={`text-[9.5px] font-bold ${p.ready ? 'text-emerald-300' : 'text-slate-400'}`}>
                  {p.ready ? 'READY' : 'WAIT'}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={onToggleReady}
              className="cursor-pointer rounded-xl border border-white/15 bg-white/8 px-4 py-2.5 text-xs font-bold text-amber-50 hover:bg-white/14"
            >
              {me?.ready ? 'Unready' : 'Ready Up'}
            </button>
            <button
              type="button"
              onClick={onStartGame}
              className="btn-ember flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-amber-50"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Begin Story (Prologue)</span>
            </button>
          </div>
        </div>
      )}

      {/* BOTTOM BAR: Inventory + Action Triggers + AWS Engine */}
      <div className="flex items-end justify-between gap-2.5">
        {/* Bottom-left: Compact Crew Roster */}
        <div className="hidden lg:flex flex-col gap-1">
          {Object.values(state.players).map((p) => (
            <div key={p.id} className="glass-pill flex items-center gap-2 rounded-full px-2.5 py-1 text-[10.5px]">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
              <span className="font-semibold text-amber-50">{p.name}{p.isBot ? ' · AI' : ''}</span>
              <span className="font-mono-num text-amber-200/80">{p.stats.score}</span>
              {p.downed && <span className="rounded bg-rose-500/30 px-1 text-[9px] font-bold text-rose-200">DOWN</span>}
            </div>
          ))}
        </div>

        {/* Bottom-center: Inventory + Action Strip */}
        {state.phase === 'playing' && me && (
          <div className="pointer-events-auto mx-auto flex flex-col items-center gap-2">
            {/* Compact Inventory Strip */}
            <div className="glass-pill flex flex-wrap items-center justify-center gap-1.5 rounded-2xl px-2.5 py-1.5">
              {(['wood', 'food', 'water', 'medkit'] as const).map((k) => {
                const qty = me.inventory[k];
                const meta = ITEM_META[k];
                return (
                  <div key={k} className="flex items-center rounded-xl bg-slate-950/65 px-2 py-1 ring-1 ring-white/10">
                    <button
                      type="button"
                      disabled={qty <= 0}
                      onClick={() => onUseItem(k)}
                      title={`Use ${meta.label}`}
                      className="flex cursor-pointer items-center gap-1 text-[10.5px] font-bold text-amber-50 disabled:cursor-default disabled:opacity-40"
                    >
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.glow }} />
                      <span>{meta.short}</span>
                      <span className="font-mono-num text-amber-200">{qty}</span>
                    </button>
                    {qty > 0 && (
                      <button
                        type="button"
                        onClick={() => onDropItem(k)}
                        title={`Drop 1 ${meta.label}`}
                        className="ml-1 cursor-pointer text-slate-400 hover:text-rose-300"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              {/* Mission-Critical Slots (always droppable & shareable, never lost!) */}
              {(['blade', 'tentKit', 'battery', 'flare'] as const).map((k) => {
                const has = me.inventory[k];
                if (!has) return null;
                const meta = ITEM_META[k];
                return (
                  <div
                    key={k}
                    className="flex items-center gap-1 rounded-xl bg-amber-500/18 px-2 py-1 text-[10.5px] font-bold text-amber-100 ring-1 ring-amber-300/40"
                  >
                    <span>{meta.short}</span>
                    {otherAlly && (
                      <button
                        type="button"
                        onClick={() => onShareItem(otherAlly.id, k)}
                        title={`Give ${meta.label} to ${otherAlly.name}`}
                        className="cursor-pointer text-sky-300 hover:text-white"
                      >
                        <Share2 className="h-2.5 w-2.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDropItem(k)}
                      title={`Drop ${meta.label} safely`}
                      className="cursor-pointer text-slate-300 hover:text-rose-300"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Tactile Core Controls */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onInteract}
                className="btn-ember flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-amber-50"
              >
                <span>Interact</span>
                <kbd className="rounded bg-black/25 px-1.5 py-0.5 font-mono text-[10px]">E</kbd>
              </button>
              <button
                type="button"
                onClick={onAttack}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-300/35 bg-slate-950/75 px-3.5 py-2 text-xs font-bold text-rose-100 hover:bg-rose-500/20"
              >
                <Swords className="h-3.5 w-3.5 text-rose-300" />
                <span>{me.inventory.blade ? 'Slash' : 'Shove'}</span>
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">F</kbd>
              </button>
              <button
                type="button"
                onPointerDown={onShieldDown}
                onPointerUp={onShieldUp}
                onPointerLeave={onShieldUp}
                className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  me.shielding
                    ? 'border-sky-300 bg-sky-500/35 text-sky-50'
                    : 'border-sky-200/25 bg-slate-950/75 text-sky-100 hover:bg-sky-500/20'
                }`}
              >
                <Shield className="h-3.5 w-3.5 text-sky-300" />
                <span>Shield</span>
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">Space</kbd>
              </button>
            </div>
          </div>
        )}

        {/* Bottom-right: AWS Engine Inspector Toggle */}
        <button
          type="button"
          onClick={onToggleInspector}
          className={`pointer-events-auto flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold backdrop-blur-md transition ${
            inspectorOpen
              ? 'border-amber-300/55 bg-amber-500/25 text-amber-100'
              : 'border-amber-100/18 bg-slate-950/70 text-amber-100/90 hover:bg-white/10'
          }`}
        >
          <Database className="h-3.5 w-3.5 text-amber-300" />
          <span className="hidden sm:inline">AWS Engine</span>
        </button>
      </div>
    </div>
  );
}
