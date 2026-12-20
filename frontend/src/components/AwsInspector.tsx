import { X, Zap, WifiOff, RefreshCw, ShieldCheck, CloudSnow, Dog, Skull } from 'lucide-react';
import type { RoomState, TransportMode } from '@shared/types';

interface AwsInspectorProps {
  state: RoomState;
  mode: TransportMode;
  isLocalDisconnected: boolean;
  onClose: () => void;
  onSimulateRace: () => void;
  onTriggerBlizzard: () => void;
  onSpawnWolf: () => void;
  onSpawnBigfoot: () => void;
  onToggleDisconnect: () => void;
}

export function AwsInspector({
  state,
  mode,
  isLocalDisconnected,
  onClose,
  onSimulateRace,
  onTriggerBlizzard,
  onSpawnWolf,
  onSpawnBigfoot,
  onToggleDisconnect,
}: AwsInspectorProps) {
  const { metrics } = state;

  return (
    <aside className="pointer-events-auto fixed bottom-16 right-4 z-30 w-[320px] max-w-[calc(100vw-2rem)] rounded-2xl glass-warm p-4 text-xs text-slate-100">
      <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-300" />
          <div>
            <p className="font-bold text-amber-50">AWS Serverless Inspector</p>
            <p className="text-[10px] text-slate-400">
              {mode === 'aws-ws'
                ? 'Live API Gateway WS + DynamoDB'
                : 'Mirroring Lambda + DynamoDB contract'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-slate-950/60 p-2 ring-1 ring-white/8">
          <p className="text-[9.5px] uppercase tracking-wider text-slate-400">Lock Version</p>
          <p className="font-mono-num text-base font-bold text-amber-200">v{metrics.version}</p>
        </div>
        <div className="rounded-xl bg-slate-950/60 p-2 ring-1 ring-white/8">
          <p className="text-[9.5px] uppercase tracking-wider text-slate-400">Conflicts Blocked</p>
          <p className="font-mono-num text-base font-bold text-emerald-300">{metrics.conflictCount}</p>
        </div>
        <div className="rounded-xl bg-slate-950/60 p-2 ring-1 ring-white/8">
          <p className="text-[9.5px] uppercase tracking-wider text-slate-400">Cond. Writes</p>
          <p className="font-mono-num text-xs font-semibold text-sky-200">{metrics.conditionalWrites}</p>
        </div>
        <div className="rounded-xl bg-slate-950/60 p-2 ring-1 ring-white/8">
          <p className="text-[9.5px] uppercase tracking-wider text-slate-400">Lazy Tick Δ</p>
          <p className="font-mono-num text-xs font-semibold text-slate-200">{metrics.lastDeltaMs} ms</p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onSimulateRace}
          className="col-span-2 flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-300/35 bg-amber-500/18 px-3 py-2 text-[11px] font-bold text-amber-100 hover:bg-amber-500/28"
        >
          <Zap className="h-3.5 w-3.5 text-amber-300" />
          <span>Simulate 4-Way Log Race</span>
        </button>

        <button
          type="button"
          onClick={onTriggerBlizzard}
          className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-sky-300/30 bg-sky-500/14 px-2 py-2 text-[10.5px] font-bold text-sky-100 hover:bg-sky-500/25"
        >
          <CloudSnow className="h-3 w-3" />
          <span>Blizzard</span>
        </button>

        <button
          type="button"
          onClick={onSpawnWolf}
          className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-rose-300/30 bg-rose-500/14 px-2 py-2 text-[10.5px] font-bold text-rose-100 hover:bg-rose-500/25"
        >
          <Dog className="h-3 w-3" />
          <span>Spawn Wolf</span>
        </button>

        <button
          type="button"
          onClick={onSpawnBigfoot}
          className="col-span-2 flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-red-400/45 bg-red-600/20 px-3 py-2 text-[11px] font-bold text-red-100 hover:bg-red-600/30"
        >
          <Skull className="h-3.5 w-3.5 text-red-300" />
          <span>Spawn Bigfoot Boss</span>
        </button>

        <button
          type="button"
          onClick={onToggleDisconnect}
          className="col-span-2 flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/6 px-3 py-2 text-[11px] font-bold text-slate-100 hover:bg-white/12"
        >
          {isLocalDisconnected ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 text-emerald-300" />
              <span>Reconnect (0 Data Lost)</span>
            </>
          ) : (
            <>
              <WifiOff className="h-3.5 w-3.5 text-sky-300" />
              <span>Test Disconnect / Reconnect</span>
            </>
          )}
        </button>
      </div>

      <div className="thin-scroll mt-3 max-h-28 space-y-1 overflow-y-auto pr-1">
        {state.events.slice(0, 8).map((ev) => (
          <div key={ev.id} className="rounded-lg bg-slate-950/55 px-2.5 py-1 text-[10px] leading-snug text-slate-200">
            {ev.message}
          </div>
        ))}
      </div>
    </aside>
  );
}
