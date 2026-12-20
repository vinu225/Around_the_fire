import { useEffect, useState } from 'react';
import { Radio, Flame, Navigation, ChevronRight, FastForward } from 'lucide-react';
import { RADIO_DIALOGUE } from '@shared/types';

export function PrologueCinematic({ onComplete }: { onComplete: () => void }) {
  const [step, setStep] = useState(0);
  const scenes = [
    {
      title: 'Taipei · 17:45',
      text: 'Flight TP-204 climbs through dense winter cloud cover above the mountains of Taipei.',
      bg: 'from-slate-900 via-sky-950 to-slate-950',
    },
    {
      title: 'Severe Turbulence',
      text: 'Violent fog and crosswinds slam the fuselage. Both engines flicker out.',
      bg: 'from-slate-950 via-amber-950/70 to-slate-950',
    },
    {
      title: 'Impact · Remote Pine Forest',
      text: 'The aircraft skids through snow-covered pines. Luggage scatters into the dusk.',
      bg: 'from-rose-950/80 via-slate-950 to-slate-950',
    },
    {
      title: 'You Wake Up · -6°C & Falling',
      text: 'Night is closing in fast. Build a campfire, deploy shelter, and stay alive.',
      bg: 'from-indigo-950 via-slate-950 to-slate-950',
    },
  ];

  useEffect(() => {
    const t = window.setInterval(() => {
      setStep((s) => (s < scenes.length - 1 ? s + 1 : s));
    }, 3400);
    return () => window.clearInterval(t);
  }, [scenes.length]);

  const current = scenes[step];

  return (
    <div className={`fixed inset-0 z-40 flex flex-col items-center justify-between bg-gradient-to-b ${current.bg} p-8 text-center transition-colors duration-700`}>
      <div className="flex w-full max-w-2xl items-center justify-between text-xs text-slate-300/80">
        <span className="font-mono-num uppercase tracking-[0.2em]">Prologue · Flight TP-204</span>
        <button
          type="button"
          onClick={onComplete}
          className="flex cursor-pointer items-center gap-1 rounded-full border border-white/15 bg-white/8 px-3 py-1 text-[11px] font-semibold text-amber-100 hover:bg-white/15"
        >
          <FastForward className="h-3.5 w-3.5" />
          <span>Skip</span>
        </button>
      </div>

      {/* Stylized SVG Plane Crash Sequence */}
      <div className="relative flex h-56 w-full max-w-xl items-center justify-center overflow-hidden rounded-3xl border border-white/10 bg-black/35">
        <svg viewBox="0 0 420 180" className="h-full w-full">
          {/* Mountains */}
          <polygon points="0,165 65,70 135,140 215,50 295,135 365,68 420,165" fill="#1e293b" />
          <polygon points="0,180 420,180 420,140 0,140" fill="#0f172a" />
          {/* Plane moves and pitches downward across steps */}
          <g
            transform={
              step === 0
                ? 'translate(130, 58) rotate(-4)'
                : step === 1
                  ? 'translate(210, 82) rotate(14)'
                  : 'translate(205, 132) rotate(-12)'
            }
            className="transition-all duration-1000"
          >
            <rect x="-42" y="-10" width="84" height="20" rx="10" fill="#e2e8f0" />
            <rect x="-38" y="0" width="76" height="4" fill="#dc2626" />
            <polygon points="-32,-8 -48,-28 -34,-28 -20,-8" fill="#cbd5e1" />
            <polygon points="-8,2 -36,16 -22,20 10,6" fill="#94a3b8" />
            {step >= 1 && (
              <circle cx="-18" cy="4" r={step === 2 ? 18 : 10} fill="#f97316" opacity={step === 2 ? 0.65 : 0.4} />
            )}
          </g>
        </svg>
      </div>

      <div className="max-w-lg">
        <h2 className="font-display text-3xl font-bold text-amber-50 sm:text-4xl">{current.title}</h2>
        <p className="mt-2.5 text-sm text-sky-100/85 sm:text-base">{current.text}</p>

        <div className="mt-6 flex items-center justify-center gap-2">
          {scenes.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all ${
                i === step ? 'w-8 bg-amber-400' : 'w-2 bg-white/25'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => (step < scenes.length - 1 ? setStep((s) => s + 1) : onComplete())}
          className="btn-ember mx-auto mt-6 flex cursor-pointer items-center gap-2 rounded-xl px-7 py-3 text-sm font-bold text-amber-50"
        >
          <span>{step < scenes.length - 1 ? 'Next Scene' : 'Wake Up in the Forest'}</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function RadioCinematic({ onComplete }: { onComplete: () => void }) {
  const [idx, setIdx] = useState(0);
  const line = RADIO_DIALOGUE[idx];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/78 p-4 backdrop-blur-md">
      <div className="w-full max-w-lg rounded-3xl glass-warm border-emerald-300/25 p-6">
        <div className="flex items-center gap-2.5 text-emerald-300">
          <Radio className="h-5 w-5 animate-pulse" />
          <span className="font-mono-num text-xs font-bold uppercase tracking-widest">
            Emergency Frequency 121.5 MHz · Connected
          </span>
        </div>

        <div className="mt-5 rounded-2xl border border-white/10 bg-black/45 p-5">
          <span
            className={`text-[11px] font-bold uppercase tracking-wider ${
              line.speaker === 'PROTAGONIST' ? 'text-amber-300' : 'text-emerald-300'
            }`}
          >
            {line.speaker}
          </span>
          <p className="mt-2 font-display text-lg leading-relaxed text-amber-50 sm:text-xl">
            "{line.line}"
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between">
          <span className="font-mono-num text-xs text-slate-400">
            Transmission {idx + 1} / {RADIO_DIALOGUE.length}
          </span>
          <button
            type="button"
            onClick={() => (idx < RADIO_DIALOGUE.length - 1 ? setIdx((v) => v + 1) : onComplete())}
            className="btn-ember flex cursor-pointer items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-bold text-amber-50"
          >
            <span>{idx < RADIO_DIALOGUE.length - 1 ? 'Next Transmission' : 'Find Emergency Flare'}</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function FlareCinematic({ onComplete }: { onComplete: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onComplete, 4200);
    return () => window.clearTimeout(t);
  }, [onComplete]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-gradient-to-b from-rose-900/85 via-red-950/75 to-slate-950/90 p-6 text-center backdrop-blur-sm">
      <Flame className="h-16 w-16 animate-bounce text-rose-300 drop-shadow-[0_0_32px_rgba(255,70,70,0.95)]" />
      <h2 className="font-display mt-4 text-4xl font-bold text-rose-100">Red Signal Flare Active!</h2>
      <p className="mt-2 max-w-md text-sm text-rose-100/90">
        Crimson smoke pierces the mountain fog over Taipei. Rescue Control confirms your beacon — helicopter arrives in 3 simulated hours!
      </p>
      <button
        type="button"
        onClick={onComplete}
        className="btn-ember mt-6 cursor-pointer rounded-xl px-6 py-2.5 text-sm font-bold text-amber-50"
      >
        Hold Out Until Rescue
      </button>
    </div>
  );
}

export function HelicopterCinematic({ onComplete }: { onComplete: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onComplete, 4200);
    return () => window.clearTimeout(t);
  }, [onComplete]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-gradient-to-b from-slate-900/90 via-sky-950/80 to-slate-950/95 p-6 text-center backdrop-blur-sm">
      <Navigation className="h-14 w-14 animate-pulse text-amber-300 drop-shadow-[0_0_24px_rgba(253,224,71,0.85)]" />
      <h2 className="font-display mt-4 text-4xl font-bold text-amber-50">Helicopter TP-9 Inbound!</h2>
      <p className="mt-2 max-w-md text-sm text-sky-100/90">
        Searchlight sweeping through the blizzard — rush to the North Ridge Landing Zone (LZ) and press E to board!
      </p>
      <button
        type="button"
        onClick={onComplete}
        className="btn-ember mt-6 cursor-pointer rounded-xl px-6 py-2.5 text-sm font-bold text-amber-50"
      >
        Run to the LZ!
      </button>
    </div>
  );
}
