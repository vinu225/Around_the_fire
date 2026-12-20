import { useEffect, useState } from 'react';
import { Trophy, Users, User, X, RefreshCw } from 'lucide-react';
import type { LeaderboardEntry, TeamLeaderboardEntry } from '@shared/types';

interface LeaderboardModalProps {
  onClose: () => void;
}

const LB_ENV_URL = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_LEADERBOARD_URL;

const FALLBACK_INDIVIDUAL: LeaderboardEntry[] = [
  {
    id: 'local-1',
    name: 'Aarav',
    score: 2680,
    roomCode: 'TPE204',
    missionsCompleted: 5,
    resourcesCollected: 19,
    wildlifeSurvived: 3,
    missionItemsFound: 4,
    teammatesRevived: 1,
    rescued: true,
    rescueTimeSec: 312,
    recordedAt: '2026-12-19T18:10:00Z',
  },
  {
    id: 'local-2',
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
    recordedAt: '2026-12-19T19:30:00Z',
  },
];

const FALLBACK_TEAMS: TeamLeaderboardEntry[] = [
  {
    id: 'local-team-1',
    teamName: 'Straw Hats · Vinu & Bilal',
    roomCode: 'TP204X',
    teamScore: 5120,
    playersRescued: 2,
    totalPlayers: 2,
    missionsCompleted: 5,
    totalResources: 35,
    rescueTimeSec: 312,
    recordedAt: '2026-12-19T18:10:00Z',
  },
];

export function LeaderboardModal({ onClose }: LeaderboardModalProps) {
  const [tab, setTab] = useState<'individual' | 'teams'>('individual');
  const [individual, setIndividual] = useState<LeaderboardEntry[]>(FALLBACK_INDIVIDUAL);
  const [teams, setTeams] = useState<TeamLeaderboardEntry[]>(FALLBACK_TEAMS);
  const [source, setSource] = useState<'aws' | 'local' | 'snapshot'>('snapshot');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const urls = [LB_ENV_URL, 'http://localhost:8787/leaderboard'].filter(Boolean) as string[];
    for (const u of urls) {
      try {
        const res = await fetch(u, { signal: AbortSignal.timeout(1600) });
        if (!res.ok) continue;
        const data = (await res.json()) as {
          individual?: LeaderboardEntry[];
          teams?: TeamLeaderboardEntry[];
        };
        if (data.individual) setIndividual(data.individual);
        if (data.teams) setTeams(data.teams);
        setSource(u === LB_ENV_URL ? 'aws' : 'local');
        setLoading(false);
        return;
      } catch {
        // try next endpoint
      }
    }
    setSource('snapshot');
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-3xl glass-warm p-5 sm:p-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-amber-300" />
            <div>
              <h2 className="font-display text-xl font-bold text-amber-50">Global Rescue Leaderboards</h2>
              <p className="text-[10.5px] text-slate-400">
                {source === 'aws'
                  ? 'Live DynamoDB + Lambda server-validated scores'
                  : source === 'local'
                    ? 'Connected to local AWS-mirror server'
                    : 'Offline preview snapshot (start WS server for live writes)'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void load()}
              className="cursor-pointer rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
              title="Refresh leaderboard"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-3.5 flex gap-2">
          <button
            type="button"
            onClick={() => setTab('individual')}
            className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              tab === 'individual' ? 'bg-amber-500/25 text-amber-100 ring-1 ring-amber-300/40' : 'bg-white/5 text-slate-300'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            <span>Individual Survivors</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('teams')}
            className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              tab === 'teams' ? 'bg-sky-500/25 text-sky-100 ring-1 ring-sky-300/40' : 'bg-white/5 text-slate-300'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Rescue Teams</span>
          </button>
        </div>

        <div className="thin-scroll mt-3.5 max-h-72 space-y-2 overflow-y-auto pr-1">
          {tab === 'individual'
            ? individual.map((row, idx) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3.5 py-2.5 text-xs ring-1 ring-white/8"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num w-5 text-center text-sm font-bold text-amber-300">
                      #{idx + 1}
                    </span>
                    <div>
                      <p className="font-bold text-amber-50">
                        {row.name}{' '}
                        {row.rescued && (
                          <span className="ml-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-300">
                            RESCUED
                          </span>
                        )}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {row.missionsCompleted}/5 missions · {row.resourcesCollected} res · {row.wildlifeSurvived} wildlife · {row.rescueTimeSec}s
                      </p>
                    </div>
                  </div>
                  <span className="font-mono-num text-sm font-bold text-amber-200">{row.score} pts</span>
                </div>
              ))
            : teams.map((t, idx) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3.5 py-2.5 text-xs ring-1 ring-white/8"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num w-5 text-center text-sm font-bold text-sky-300">
                      #{idx + 1}
                    </span>
                    <div>
                      <p className="font-bold text-amber-50">{t.teamName}</p>
                      <p className="text-[10px] text-slate-400">
                        {t.playersRescued}/{t.totalPlayers} rescued · {t.missionsCompleted}/5 missions · {t.totalResources} res
                      </p>
                    </div>
                  </div>
                  <span className="font-mono-num text-sm font-bold text-sky-200">{t.teamScore} pts</span>
                </div>
              ))}
        </div>
      </div>
    </div>
  );
}
