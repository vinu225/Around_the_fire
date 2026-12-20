import { useState } from 'react';
import { Sunrise, Snowflake, RotateCcw, Share2, Check, Flame, Shield, Trophy } from 'lucide-react';
import type { RoomState } from '@shared/types';

interface EndScreenProps {
  state: RoomState;
  onRestart: () => void;
  onOpenLeaderboard: () => void;
  onLeave: () => void;
}

export function EndScreen({ state, onRestart, onOpenLeaderboard, onLeave }: EndScreenProps) {
  const [copied, setCopied] = useState(false);
  const victory = state.phase === 'victory';
  const players = Object.values(state.players);
  const totalScore = players.reduce((a, p) => a + p.stats.score, 0);
  const totalResources = players.reduce(
    (a, p) => a + p.stats.logsCollected + p.stats.foodCollected + p.stats.waterCollected,
    0
  );
  const totalWildlife = players.reduce((a, p) => a + p.stats.wildlifeSurvived, 0);
  const missionsDone = state.mission.completedMissions.length + (victory ? 1 : 0);

  const handleShare = () => {
    const msg = `Keep the Fire Alive: Lost in the Himalayas (${state.code})\n${
      victory ? 'RESCUED!' : 'Expedition Lost'
    } · Team Score: ${totalScore} pts · Missions: ${missionsDone}/5 · Resources: ${totalResources} · Wildlife Survived: ${totalWildlife}`;
    void navigator.clipboard?.writeText(msg);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl glass-warm p-6 text-center">
        <div
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
            victory ? 'bg-amber-400/20 text-amber-300' : 'bg-sky-400/20 text-sky-300'
          }`}
        >
          {victory ? <Sunrise className="h-8 w-8" /> : <Snowflake className="h-8 w-8" />}
        </div>

        <h2 className="font-display mt-3 text-3xl font-bold text-amber-50 sm:text-4xl">
          {victory ? 'Rescued!' : 'Expedition Lost'}
        </h2>
        <p className="mt-1.5 text-xs text-slate-200/85">
          {victory
            ? 'Helicopter HP-9 lifted your crew above the Himalayan fog!'
            : state.defeatReason ?? 'The freezing blizzard claimed the campsite.'}
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-slate-950/60 p-2.5 ring-1 ring-white/10">
            <Trophy className="mx-auto h-4 w-4 text-amber-300" />
            <p className="font-mono-num mt-1 text-base font-bold text-amber-100">{totalScore}</p>
            <p className="text-[10px] text-slate-400">Team Score</p>
          </div>
          <div className="rounded-xl bg-slate-950/60 p-2.5 ring-1 ring-white/10">
            <Flame className="mx-auto h-4 w-4 text-orange-300" />
            <p className="font-mono-num mt-1 text-base font-bold text-orange-100">{missionsDone}/5</p>
            <p className="text-[10px] text-slate-400">Missions</p>
          </div>
          <div className="rounded-xl bg-slate-950/60 p-2.5 ring-1 ring-white/10">
            <Shield className="mx-auto h-4 w-4 text-sky-300" />
            <p className="font-mono-num mt-1 text-base font-bold text-sky-100">{totalWildlife}</p>
            <p className="text-[10px] text-slate-400">Wildlife</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="mt-3 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-300/35 bg-amber-500/15 py-2.5 text-xs font-bold text-amber-100 hover:bg-amber-500/25"
        >
          <Trophy className="h-3.5 w-3.5 text-amber-300" />
          <span>View Global Leaderboards</span>
        </button>

        <div className="mt-2.5 flex gap-2">
          <button
            type="button"
            onClick={onRestart}
            className="btn-ember flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold text-amber-50"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Play Again</span>
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-4 py-2.5 text-xs font-semibold text-amber-50 hover:bg-white/14"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Share2 className="h-4 w-4" />}
            <span>{copied ? 'Copied' : 'Share'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onLeave}
          className="mt-3 cursor-pointer text-xs text-slate-300/80 hover:text-amber-100"
        >
          Back to Menu
        </button>
      </div>
    </div>
  );
}
