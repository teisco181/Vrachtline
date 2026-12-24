import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Crosshair, ShieldAlert, Waves, X } from 'lucide-react';
import {
  ActiveMaritimeEvent,
  formatEur,
  PlayerShip,
  SHIP_ZONES,
  ShipZoneId,
} from '../shared/maritime';

interface PirateDefenseModalProps {
  event: ActiveMaritimeEvent;
  ship?: PlayerShip;
  onResolveChoice: (eventId: string, optionId: string) => Promise<void>;
  onResolvePirate: (
    eventId: string,
    success: boolean,
    defendedZones: ShipZoneId[]
  ) => Promise<void>;
  onClose: () => void;
}

interface Skiff {
  id: string;
  zone: ShipZoneId;
  distance: number; // 100 -> 0 (hull breach at 0)
  hp: number;
  maxHp: number;
  speed: number;
}

function playBeep(freq: number, durationMs: number, type: OscillatorType = 'triangle') {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {
    // Ignore audio context blocks
  }
}

export function PirateDefenseModal({
  event,
  ship,
  onResolveChoice,
  onResolvePirate,
  onClose,
}: PirateDefenseModalProps) {
  const [busy, setBusy] = useState(false);

  // Pirate tactical mini-game state
  const [phase, setPhase] = useState<'ready' | 'active' | 'won' | 'lost'>('ready');
  const [timeLeft, setTimeLeft] = useState(16);
  const [hullHp, setHullHp] = useState(100);
  const [skiffs, setSkiffs] = useState<Skiff[]>([]);
  const [selectedTool, setSelectedTool] = useState<'cannon' | 'lrad'>('cannon');
  const [lradCooldown, setLradCooldown] = useState(0);
  const [activeFlashZone, setActiveFlashZone] = useState<ShipZoneId | null>(null);
  const defendedSetRef = useRef<Set<ShipZoneId>>(new Set());

  // Initialize skiffs when starting defense
  const startDefense = () => {
    const waves = event.pirateWaves || [
      { zone: 'port', skiffCount: 2, threatLevel: 1 },
      { zone: 'starboard', skiffCount: 2, threatLevel: 1 },
    ];
    const spawned: Skiff[] = [];
    let idx = 0;
    for (const w of waves) {
      for (let i = 0; i < w.skiffCount; i++) {
        const guardBonus = ship?.securityZones[w.zone] ?? 0;
        const hp = Math.max(1, w.threatLevel + 1 - Math.floor(guardBonus / 2));
        spawned.push({
          id: `sk-${idx++}`,
          zone: w.zone,
          distance: 78 + i * 24 + Math.random() * 14,
          hp,
          maxHp: hp,
          speed: 4.5 + w.threatLevel * 1.1,
        });
      }
    }
    setSkiffs(spawned);
    setTimeLeft(16);
    setHullHp(100);
    setLradCooldown(0);
    defendedSetRef.current = new Set();
    setPhase('active');
    playBeep(520, 140);
  };

  // Simulation tick for pirate defense
  useEffect(() => {
    if (phase !== 'active') return;
    const timer = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 0.25) {
          return 0;
        }
        return Number((t - 0.25).toFixed(2));
      });
      setLradCooldown((cd) => Math.max(0, Number((cd - 0.25).toFixed(2))));

      setSkiffs((prev) => {
        let dmg = 0;
        const next: Skiff[] = [];
        for (const s of prev) {
          if (s.hp <= 0) continue;
          // Guards stationed in that zone slow down & chip skiffs automatically
          const guardsHere = ship?.securityZones[s.zone] ?? 0;
          const speedPenalty = Math.max(0.45, 1 - guardsHere * 0.14);
          const nextDist = s.distance - (s.speed * speedPenalty) * 0.25;
          if (nextDist <= 0) {
            dmg += 18;
            playBeep(160, 160, 'sawtooth');
          } else {
            next.push({ ...s, distance: nextDist });
          }
        }
        if (dmg > 0) {
          setHullHp((hp) => Math.max(0, hp - dmg));
        }
        return next;
      });
    }, 250);

    return () => clearInterval(timer);
  }, [phase, ship]);

  // Check win/loss conditions
  useEffect(() => {
    if (phase !== 'active') return;
    if (hullHp <= 0) {
      setPhase('lost');
      return;
    }
    if (skiffs.length === 0 || timeLeft <= 0) {
      if (hullHp > 0) {
        setPhase('won');
        playBeep(740, 220);
      }
    }
  }, [phase, hullHp, skiffs.length, timeLeft]);

  const fireZone = (zone: ShipZoneId) => {
    if (phase !== 'active') return;
    if (selectedTool === 'lrad' && lradCooldown > 0) return;

    setActiveFlashZone(zone);
    setTimeout(() => setActiveFlashZone(null), 220);

    if (selectedTool === 'lrad') {
      // LRAD hits all skiffs in zone + adjacent distance pushback
      setLradCooldown(4);
      playBeep(880, 180, 'sine');
      setSkiffs((prev) =>
        prev
          .map((s) =>
            s.zone === zone
              ? { ...s, hp: s.hp - 2, distance: Math.min(100, s.distance + 22) }
              : s
          )
          .filter((s) => s.hp > 0)
      );
      defendedSetRef.current.add(zone);
    } else {
      // Water cannon knocks back & damages closest skiff in zone
      playBeep(420, 90);
      let hit = false;
      setSkiffs((prev) =>
        prev
          .map((s) => {
            if (!hit && s.zone === zone) {
              hit = true;
              defendedSetRef.current.add(zone);
              return { ...s, hp: s.hp - 1, distance: Math.min(100, s.distance + 12) };
            }
            return s;
          })
          .filter((s) => s.hp > 0)
      );
    }
  };

  const finishPirate = async (success: boolean) => {
    setBusy(true);
    try {
      await onResolvePirate(event.id, success, Array.from(defendedSetRef.current));
    } finally {
      setBusy(false);
    }
  };

  // Non-pirate choice event
  if (event.type !== 'pirate_attack') {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/60 dark:bg-black/75 flex items-center justify-center p-4">
        <div className="w-full max-w-xl bg-white dark:bg-[#0f1c29] border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden shadow-2xl">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{event.title}</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-6 space-y-4">
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {event.description}
            </p>
            <div className="space-y-2.5">
              {event.options?.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onResolveChoice(event.id, opt.id);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full text-left p-4 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-[#0b1622] dark:hover:bg-[#132537] border border-slate-200 dark:border-slate-700 hover:border-amber-500/70 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {opt.label}
                    </span>
                    {opt.costEur !== 0 && (
                      <span
                        className={`text-xs font-mono font-semibold tabular-nums ${
                          opt.costEur < 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {opt.costEur < 0
                          ? `+${formatEur(Math.abs(opt.costEur))}`
                          : `-${formatEur(opt.costEur)}`}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {opt.description}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Interactive 2D Ship Security Defense against Pirates
  const zonePositionStyle: Record<ShipZoneId, string> = {
    bow: 'top-3 left-1/2 -translate-x-1/2',
    port: 'top-1/2 left-3 -translate-y-1/2',
    starboard: 'top-1/2 right-3 -translate-y-1/2',
    bridge: 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2',
    stern: 'bottom-3 left-1/2 -translate-x-1/2',
  };

  return (
    <div className="fixed inset-0 z-50 bg-sky-950/60 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="modal-pop w-full max-w-4xl bg-[#fffef9] dark:bg-[#11243a] border-2 border-rose-400 dark:border-rose-500/70 rounded-[28px] overflow-hidden flex flex-col max-h-[92vh] shadow-[0_20px_50px_rgba(14,74,116,0.32)]">
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-orange-500 via-rose-500 to-red-500 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/95 border-b-4 border-rose-200 flex items-center justify-center shadow-sm shrink-0">
              <ShieldAlert className="w-5 h-5 text-rose-600" />
            </div>
            <div>
              <h2
                className="text-xl font-bold text-white leading-tight drop-shadow"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Piratenalarm! · {event.shipName}
              </h2>
              <p className="text-xs font-bold text-rose-50 mt-0.5">{event.description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="playful-btn p-2.5 rounded-2xl bg-white/90 hover:bg-white border-b-4 border-slate-300 text-slate-800 cursor-pointer shrink-0 shadow-sm"
            aria-label="Sluiten"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 flex-1 overflow-y-auto space-y-5">
          {/* HUD Bar */}
          <div className="grid grid-cols-3 gap-4 p-3.5 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 text-xs tabular-nums">
            <div>
              <div className="text-slate-500 dark:text-slate-400">Rompintegriteit</div>
              <div className="text-base font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                {hullHp}%
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Resterende boten</div>
              <div className="text-base font-bold font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                {phase === 'ready'
                  ? (event.pirateWaves || []).reduce((acc, w) => acc + w.skiffCount, 0)
                  : skiffs.length}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Tijd tot veilige zone</div>
              <div className="text-base font-bold font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                {Math.ceil(timeLeft)}s
              </div>
            </div>
          </div>

          {/* Tool Selector */}
          {phase === 'active' && (
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTool('cannon')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                    selectedTool === 'cannon'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <Waves className="w-4 h-4" />
                  <span>Hogedruk Waterkanon (Direct)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedTool('lrad')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                    selectedTool === 'lrad'
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <Crosshair className="w-4 h-4" />
                  <span>
                    LRAD Geluidsgolf {lradCooldown > 0 ? `(${Math.ceil(lradCooldown)}s)` : '(Klaar)'}
                  </span>
                </button>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Klik op een scheepsgebied om naderende piratenboten terug te dringen!
              </span>
            </div>
          )}

          {/* 2D Top-Down Tactical Ship Arena */}
          <div className="relative h-[360px] rounded-xl bg-[#cfe3f4] dark:bg-[#071421] border border-slate-300 dark:border-slate-700 overflow-hidden select-none">
            {/* Subtle ocean ripples */}
            <div
              className="absolute inset-0 opacity-25 pointer-events-none"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 50% 50%, rgba(56,189,248,0.22) 0%, transparent 68%)',
              }}
            />

            {/* Top-down SVG Ship Silhouette */}
            <svg
              viewBox="0 0 400 320"
              className="absolute inset-0 w-full h-full pointer-events-none"
              preserveAspectRatio="xMidYMid meet"
            >
              {/* Hull */}
              <path
                d="M 200 28 C 232 55, 242 95, 242 130 L 242 268 C 242 284, 228 292, 200 292 C 172 292, 158 284, 158 268 L 158 130 C 158 95, 168 55, 200 28 Z"
                fill="#1e293b"
                stroke="#475569"
                strokeWidth="3"
              />
              {/* Container bays */}
              <rect x="170" y="96" width="26" height="44" rx="2" fill="#b45309" stroke="#f59e0b" />
              <rect x="204" y="96" width="26" height="44" rx="2" fill="#0369a1" stroke="#38bdf8" />
              <rect x="170" y="148" width="26" height="44" rx="2" fill="#047857" stroke="#10b981" />
              <rect x="204" y="148" width="26" height="44" rx="2" fill="#b91c1c" stroke="#f87171" />
              {/* Bridge */}
              <rect x="168" y="218" width="64" height="28" rx="3" fill="#e2e8f0" />
              <rect x="174" y="224" width="52" height="10" rx="1" fill="#0f172a" />
            </svg>

            {/* 5 Clickable Ship Security Zones */}
            {SHIP_ZONES.map((z) => {
              const zoneSkiffs = skiffs.filter((s) => s.zone === z.id);
              const guards = ship?.securityZones[z.id] ?? 0;
              const isFlashing = activeFlashZone === z.id;
              const closestDist =
                zoneSkiffs.length > 0 ? Math.min(...zoneSkiffs.map((s) => s.distance)) : null;

              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => fireZone(z.id)}
                  disabled={phase !== 'active'}
                  className={`absolute ${zonePositionStyle[z.id]} z-10 w-36 p-2.5 rounded-lg border text-left transition-transform active:scale-95 cursor-pointer ${
                    isFlashing
                      ? 'bg-sky-500/40 border-sky-400'
                      : zoneSkiffs.length > 0
                        ? 'bg-rose-50/95 dark:bg-rose-950/85 border-rose-500 hover:bg-rose-100 dark:hover:bg-rose-900/90'
                        : 'bg-white/95 dark:bg-[#0f1c29]/90 border-slate-300 dark:border-slate-700 hover:border-amber-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {z.shortLabel}
                    </span>
                    <span className="text-[11px] font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                      {guards} bew.
                    </span>
                  </div>
                  {phase === 'active' && (
                    <div className="mt-1 text-[11px] tabular-nums">
                      {zoneSkiffs.length > 0 ? (
                        <span className="text-rose-700 dark:text-rose-200 font-semibold">
                          {zoneSkiffs.length} boot · {Math.round(closestDist!)}m
                        </span>
                      ) : (
                        <span className="text-emerald-700 dark:text-emerald-300">Sector vrij</span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Action / Result Footer */}
          {phase === 'ready' && (
            <div className="flex items-center justify-between gap-4">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Uw vooraf geplaatste bewakers vertragen piraten automatisch. Bestuur zelf de
                waterkanonnen &amp; LRAD voor een volle overwinning!
              </p>
              <button
                type="button"
                onClick={startDefense}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 dark:bg-rose-500 dark:hover:bg-rose-400 text-white font-semibold text-xs rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Verdediging Starten
              </button>
            </div>
          )}

          {phase === 'won' && (
            <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700/60 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                  Piratenaanval succesvol afgeslagen!
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Alle containers behouden. U ontvangt een veiligheidsbonus van €12.000 en +10 reputatie.
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => finishPirate(true)}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs rounded-lg whitespace-nowrap cursor-pointer"
              >
                {busy ? 'Opslaan...' : 'Premie Incasseren'}
              </button>
            </div>
          )}

          {phase === 'lost' && (
            <div className="p-4 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700/60 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-bold text-rose-700 dark:text-rose-300">
                  Romp doorbroken door piraten
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Een deel van de lading is geroofd. Stationeer meer bewakers via de Scheepswerf.
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => finishPirate(false)}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 dark:bg-rose-500 dark:hover:bg-rose-400 text-white font-semibold text-xs rounded-lg whitespace-nowrap cursor-pointer"
              >
                {busy ? 'Opslaan...' : 'Schaderapport Bevestigen'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
