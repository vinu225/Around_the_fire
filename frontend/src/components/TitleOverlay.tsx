import { useState } from 'react';
import { Flame, Users, Play, ArrowRight, Sparkles, Trophy } from 'lucide-react';
import { PLAYER_PALETTES } from '@shared/types';

interface TitleOverlayProps {
  playerName: string;
  colorIdx: number;
  error: string | null;
  onNameChange: (name: string) => void;
  onColorChange: (idx: number) => void;
  onPlaySolo: () => void;
  onHostCoop: () => void;
  onJoinCoop: (code: string) => void;
  onOpenLeaderboard: () => void;
  onClearError: () => void;
}

export function TitleOverlay({
  playerName,
  colorIdx,
  error,
  onNameChange,
  onColorChange,
  onPlaySolo,
  onHostCoop,
  onJoinCoop,
  onOpenLeaderboard,
  onClearError,
}: TitleOverlayProps) {
  const [joinOpen, setJoinOpen] = useState(false);
  const [roomCode, setRoomCode] = useState('');

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-between px-5 py-6 md:py-8">
      {/* Top Hero Title floated cleanly in the starry night sky so campfire center stays 100% clear */}
      <div className="flex flex-col items-center text-center">
        <div className="pointer-events-auto mb-2.5 flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-full glass-pill px-3.5 py-1 text-[11px] font-medium tracking-wide text-amber-100/90">
            <Sparkles className="h-3 w-3 text-amber-300" />
            <span>Lost in Taipei · Co-op Survival on AWS</span>
          </div>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="flex cursor-pointer items-center gap-1 rounded-full glass-pill px-3 py-1 text-[11px] font-semibold text-amber-300 hover:bg-white/12"
          >
            <Trophy className="h-3 w-3" />
            <span>Leaderboard</span>
          </button>
        </div>
        <h1 className="font-display flex items-center gap-3 text-4xl font-bold tracking-tight text-[#fff6e5] drop-shadow-[0_8px_28px_rgba(0,0,0,0.75)] sm:text-5xl md:text-6xl">
          <Flame className="h-8 w-8 text-amber-400 drop-shadow-[0_0_16px_rgba(251,191,36,0.9)] animate-float-slow sm:h-10 sm:w-10" />
          <span>Keep the Fire Alive</span>
        </h1>
        <p className="mt-1.5 max-w-lg text-xs font-medium text-sky-100/85 drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)] sm:text-sm">
          Flight TP-204 went down in the mountains outside Taipei. Build shelter, fend off wolves, restore the radio, light the flare, and board rescue.
        </p>
      </div>

      {/* Compact bottom glass card so campfire center stays gloriously unobstructed */}
      <div className="pointer-events-auto w-full max-w-[440px] rounded-2xl glass-warm p-5">
        <div className="flex items-center gap-3">
          <div className="flex-1">
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-amber-100/70">
              Your Camper Name
            </label>
            <input
              type="text"
              maxLength={16}
              value={playerName}
              onChange={(e) => {
                onClearError();
                onNameChange(e.target.value);
              }}
              placeholder="e.g. Vinu"
              className="w-full rounded-xl border border-amber-100/15 bg-slate-950/55 px-3.5 py-2.5 text-sm font-medium text-amber-50 placeholder-slate-400 outline-none transition focus:border-amber-400/60 focus:ring-2 focus:ring-amber-400/20"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-amber-100/70">
              Parka
            </span>
            <div className="flex items-center gap-1.5 py-1">
              {PLAYER_PALETTES.map((pal, idx) => (
                <button
                  key={pal.name}
                  type="button"
                  onClick={() => onColorChange(idx)}
                  title={pal.name}
                  className={`h-8 w-8 rounded-full transition ${
                    colorIdx === idx
                      ? 'scale-110 ring-2 ring-amber-200 ring-offset-2 ring-offset-slate-900'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: pal.coat }}
                />
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-200">
            {error}
          </div>
        )}

        {/* Primary Solo+AI button */}
        <button
          type="button"
          onClick={onPlaySolo}
          className="btn-ember mt-4 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-amber-50"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>Play Now (with 2 AI Helpers)</span>
        </button>

        {/* Secondary Co-op row */}
        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onHostCoop}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-100/18 bg-white/6 px-3 py-2.5 text-xs font-semibold text-amber-50 transition hover:bg-white/12"
          >
            <Users className="h-3.5 w-3.5 text-amber-300" />
            <span>Host Co-op Room</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClearError();
              setJoinOpen((v) => !v);
            }}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-100/18 bg-white/6 px-3 py-2.5 text-xs font-semibold text-amber-50 transition hover:bg-white/12"
          >
            <span>Join with Code</span>
            <ArrowRight className="h-3.5 w-3.5 text-sky-300" />
          </button>
        </div>

        {joinOpen && (
          <form
            className="mt-2.5 flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              onJoinCoop(roomCode);
            }}
          >
            <input
              type="text"
              maxLength={6}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              placeholder="6-CHAR CODE"
              className="font-mono-num flex-1 rounded-xl border border-sky-300/25 bg-slate-950/65 px-3 py-2 text-center text-sm font-semibold tracking-widest text-sky-100 placeholder-slate-400 outline-none focus:border-sky-300/60"
            />
            <button
              type="submit"
              className="cursor-pointer rounded-xl bg-sky-500/85 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-400"
            >
              Join
            </button>
          </form>
        )}

        <div className="mt-3.5 flex items-center justify-center gap-4 text-[11px] text-slate-300/75">
          <span>
            <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-100">WASD</kbd> Move
          </span>
          <span>
            <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-100">E</kbd> Grab / Stoke
          </span>
          <span>
            <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-100">Space</kbd> Shield
          </span>
        </div>
      </div>
    </div>
  );
}
