import React, { useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Fuel,
  RotateCcw,
  Settings,
  ShieldAlert,
  Ship,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { PartyFullState } from '../shared/maritime';
import {
  DEFAULT_MAP_LABEL_SETTINGS,
  type FriendLabelSettings,
  getFriendLabelSettings,
  type MapLabelSettings,
} from '../shared/mapLabels';

const DELETE_CONFIRM_PHRASE = 'Ik verwijder mijn account';

interface SettingsModalProps {
  settings: MapLabelSettings;
  party: PartyFullState | null;
  currentUserId: string;
  username: string;
  onChange: (next: MapLabelSettings) => void;
  onDeleteAccount: (confirmPhrase: string) => Promise<void>;
  onClose: () => void;
}

function ToggleRow({
  label,
  checked,
  icon: Icon,
  onToggle,
}: {
  label: string;
  checked: boolean;
  icon: React.ComponentType<{ className?: string }>;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`playful-btn w-full px-3.5 py-2.5 rounded-2xl border-2 flex items-center justify-between gap-3 text-xs font-extrabold cursor-pointer ${
        checked
          ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-700 text-sky-950 dark:text-white'
          : 'bg-sky-50/60 dark:bg-[#0e2035] border-sky-200 dark:border-sky-800 text-slate-500 dark:text-sky-300/70'
      }`}
    >
      <span className="flex items-center gap-2 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 ${checked ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} />
        <span className="truncate">{label}</span>
      </span>
      <span className="flex items-center gap-1.5 shrink-0">
        <span className={`text-[10px] font-extrabold ${checked ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'}`}>
          {checked ? 'Aan' : 'Uit'}
        </span>
        <span
          className={`w-10 h-5 rounded-full p-0.5 flex items-center transition-colors ${
            checked ? 'bg-emerald-400 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
          }`}
        >
          <span className="w-4 h-4 rounded-full bg-white shadow-sm flex items-center justify-center">
            {checked ? <Eye className="w-2.5 h-2.5 text-emerald-600" /> : <EyeOff className="w-2.5 h-2.5 text-slate-500" />}
          </span>
        </span>
      </span>
    </button>
  );
}

export function SettingsModal({
  settings,
  party,
  currentUserId,
  username,
  onChange,
  onDeleteAccount,
  onClose,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<'labels' | 'account'>('labels');
  const [resetStep, setResetStep] = useState<0 | 1 | 2 | 3>(0);
  const [step1Ack, setStep1Ack] = useState(false);
  const [typedPhrase, setTypedPhrase] = useState('');
  const [blockedWarning, setBlockedWarning] = useState<string | null>(null);
  const [step3Ack, setStep3Ack] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const otherMembers = (party?.members ?? []).filter((m) => m.userId !== currentUserId);
  const phraseMatches = typedPhrase.trim() === DELETE_CONFIRM_PHRASE;

  const resetFlow = () => {
    setResetStep(0);
    setStep1Ack(false);
    setTypedPhrase('');
    setBlockedWarning(null);
    setStep3Ack(false);
    setDeleteError(null);
  };

  const toggleTopLevel = (
    key: Exclude<keyof MapLabelSettings, 'friends'>
  ) => {
    onChange({
      ...settings,
      [key]: !settings[key],
    });
  };

  const setGroup = (keys: Exclude<keyof MapLabelSettings, 'friends'>[], value: boolean) => {
    const next: MapLabelSettings = { ...settings };
    for (const k of keys) next[k] = value;
    onChange(next);
  };

  const toggleFriendKey = (userId: string, key: keyof FriendLabelSettings) => {
    const current = getFriendLabelSettings(settings, userId);
    onChange({
      ...settings,
      friends: {
        ...settings.friends,
        [userId]: {
          ...current,
          [key]: !current[key],
        },
      },
    });
  };

  const setFriendAll = (userId: string, value: boolean) => {
    onChange({
      ...settings,
      friends: {
        ...settings.friends,
        [userId]: {
          ships: value,
          ports: value,
          rigs: value,
          fuelStations: value,
        },
      },
    });
  };

  const triggerBlockedWarning = (msg: string) => {
    setBlockedWarning(msg);
  };

  const handleConfirmDelete = async () => {
    if (!step3Ack || !phraseMatches || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await onDeleteAccount(typedPhrase.trim());
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Verwijderen is mislukt. Probeer het opnieuw.'
      );
      setDeleteBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-sky-950/55 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="modal-pop w-full max-w-2xl max-h-[90vh] flex flex-col rounded-[28px] bg-[#fffef9] dark:bg-[#11243a] border-2 border-indigo-300 dark:border-indigo-600/50 shadow-[0_20px_50px_rgba(14,74,116,0.28)] overflow-hidden">
        {/* Header */}
        <div
          className={`px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-3 transition-colors ${
            activeTab === 'account'
              ? 'bg-gradient-to-r from-rose-600 via-red-500 to-orange-500'
              : 'bg-gradient-to-r from-indigo-500 via-sky-500 to-cyan-500'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/95 border-b-4 border-indigo-200 flex items-center justify-center shadow-sm shrink-0">
              {activeTab === 'account' ? (
                <ShieldAlert className="w-5 h-5 text-rose-600" />
              ) : (
                <Settings className="w-5 h-5 text-indigo-600" />
              )}
            </div>
            <div>
              <h2
                className="text-xl font-bold text-white leading-tight drop-shadow"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Instellingen
              </h2>
              <p className="text-xs font-bold text-white/90 mt-0.5">
                {activeTab === 'account'
                  ? 'Account verwijderen of helemaal opnieuw beginnen.'
                  : 'Pas je kaartnamen aan of reset je spel via Account & Reset.'}
              </p>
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

        {/* Tab bar */}
        <div className="px-4 sm:px-6 pt-3 sm:pt-4 pb-2 flex items-center gap-2 border-b-2 border-sky-100 dark:border-sky-800/80 bg-sky-50/60 dark:bg-[#0e2035]">
          <button
            type="button"
            onClick={() => setActiveTab('labels')}
            className={`playful-btn flex-1 px-4 py-2 rounded-2xl text-xs font-extrabold flex items-center justify-center gap-2 border-b-4 cursor-pointer ${
              activeTab === 'labels'
                ? 'bg-sky-500 text-white border-sky-700 shadow-sm'
                : 'bg-white dark:bg-[#17304c] text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-[#1e3e61]'
            }`}
          >
            <Eye className="w-4 h-4" />
            <span>Kaartnamen</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('account')}
            className={`playful-btn flex-1 px-4 py-2 rounded-2xl text-xs font-extrabold flex items-center justify-center gap-2 border-b-4 cursor-pointer ${
              activeTab === 'account'
                ? 'bg-rose-500 text-white border-rose-700 shadow-sm'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200 border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50'
            }`}
          >
            <Trash2 className="w-4 h-4" />
            <span>Account &amp; Reset</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {activeTab === 'labels' ? (
            <>
              {/* Publieke kaartnamen */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Publiek (wereldkaart)
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setGroup(['publicPorts', 'publicRigs', 'publicFuelStations'], true)}
                      className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      Alles aan
                    </button>
                    <button
                      type="button"
                      onClick={() => setGroup(['publicPorts', 'publicRigs', 'publicFuelStations'], false)}
                      className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      Alles uit
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <ToggleRow
                    label="Havens"
                    icon={Anchor}
                    checked={settings.publicPorts}
                    onToggle={() => toggleTopLevel('publicPorts')}
                  />
                  <ToggleRow
                    label="Boorplatformen"
                    icon={Settings}
                    checked={settings.publicRigs}
                    onToggle={() => toggleTopLevel('publicRigs')}
                  />
                  <ToggleRow
                    label="Fuel stations"
                    icon={Fuel}
                    checked={settings.publicFuelStations}
                    onToggle={() => toggleTopLevel('publicFuelStations')}
                  />
                </div>
              </section>

              {/* Eigen kaartnamen */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Eigen vloot &amp; gebouwen
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setGroup(['ownPorts', 'ownRigs', 'ownFuelStations', 'ownShips'], true)
                      }
                      className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      Alles aan
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setGroup(['ownPorts', 'ownRigs', 'ownFuelStations', 'ownShips'], false)
                      }
                      className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      Alles uit
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <ToggleRow
                    label="Eigen havens"
                    icon={Anchor}
                    checked={settings.ownPorts}
                    onToggle={() => toggleTopLevel('ownPorts')}
                  />
                  <ToggleRow
                    label="Eigen booreilanden"
                    icon={Settings}
                    checked={settings.ownRigs}
                    onToggle={() => toggleTopLevel('ownRigs')}
                  />
                  <ToggleRow
                    label="Eigen fuel stations"
                    icon={Fuel}
                    checked={settings.ownFuelStations}
                    onToggle={() => toggleTopLevel('ownFuelStations')}
                  />
                  <ToggleRow
                    label="Eigen vrachtschepen"
                    icon={Ship}
                    checked={settings.ownShips}
                    onToggle={() => toggleTopLevel('ownShips')}
                  />
                </div>
              </section>

              {/* Vrienden in party */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>Vrienden / andere spelers in party</span>
                </h3>

                {otherMembers.length === 0 ? (
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    Geen andere spelers in je party op dit moment. Zodra je met vrienden in een party zit,
                    kun je hier per speler apart de namen van hun vrachtschepen, havens, booreilanden en
                    fuel stations aan- of uitzetten.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {otherMembers.map((member) => {
                      const fs = getFriendLabelSettings(settings, member.userId);
                      return (
                        <div
                          key={member.userId}
                          className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-3 h-3 rounded-full shrink-0 border border-white/70"
                                style={{ backgroundColor: member.color }}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                  {member.username}
                                </div>
                                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                  {member.companyName}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setFriendAll(member.userId, true)}
                                className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                              >
                                Alles aan
                              </button>
                              <button
                                type="button"
                                onClick={() => setFriendAll(member.userId, false)}
                                className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                              >
                                Alles uit
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <ToggleRow
                              label="Vrachtschepen"
                              icon={Ship}
                              checked={fs.ships}
                              onToggle={() => toggleFriendKey(member.userId, 'ships')}
                            />
                            <ToggleRow
                              label="Havens"
                              icon={Anchor}
                              checked={fs.ports}
                              onToggle={() => toggleFriendKey(member.userId, 'ports')}
                            />
                            <ToggleRow
                              label="Booreilanden"
                              icon={Settings}
                              checked={fs.rigs}
                              onToggle={() => toggleFriendKey(member.userId, 'rigs')}
                            />
                            <ToggleRow
                              label="Fuel stations"
                              icon={Fuel}
                              checked={fs.fuelStations}
                              onToggle={() => toggleFriendKey(member.userId, 'fuelStations')}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          ) : (
            <div className="space-y-4">
              {/* Account info banner */}
              <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-[#0e2035] border-2 border-sky-200 dark:border-sky-800 flex items-center justify-between gap-3">
                <div className="text-xs font-bold text-sky-900 dark:text-sky-100">
                  Ingelogd als: <span className="font-extrabold text-indigo-700 dark:text-sky-300">{username}</span>
                </div>
                <span className="text-[11px] font-extrabold text-rose-600 dark:text-rose-300">
                  Gevarenzone
                </span>
              </div>

              {/* Step progress bar (visible during steps 1-3) */}
              {resetStep > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { num: 1, label: '1. Waarschuwing' },
                    { num: 2, label: '2. Zin overtypen' },
                    { num: 3, label: '3. Laatste check' },
                  ].map((s) => (
                    <div
                      key={s.num}
                      className={`px-3 py-2 rounded-xl text-center text-[11px] font-extrabold border-2 transition-colors ${
                        resetStep === s.num
                          ? 'bg-rose-500 text-white border-rose-700 shadow-sm'
                          : resetStep > s.num
                            ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-400 dark:border-emerald-700'
                            : 'bg-slate-100 dark:bg-slate-800/60 text-slate-400 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {s.label}
                    </div>
                  ))}
                </div>
              )}

              {/* STEP 0: Overview & Entry */}
              {resetStep === 0 && (
                <div className="space-y-4">
                  <div className="p-5 rounded-3xl bg-rose-50 dark:bg-rose-950/35 border-2 border-rose-300 dark:border-rose-700 space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-rose-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <div>
                        <h3
                          className="text-lg font-bold text-rose-900 dark:text-rose-100"
                          style={{ fontFamily: 'var(--font-display)' }}
                        >
                          Spel resetten / account verwijderen
                        </h3>
                        <p className="text-xs font-semibold text-rose-800/90 dark:text-rose-200/90 mt-1 leading-relaxed">
                          Heb je geen geld meer of wil je gewoon helemaal opnieuw beginnen? Hier kun je
                          met een <strong>3-staps verificatie</strong> je account en al je spelgegevens
                          definitief verwijderen.
                        </p>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-700 text-xs font-bold text-amber-900 dark:text-amber-100 leading-relaxed">
                      Tip: Na het verwijderen kun je meteen een nieuw account aanmaken — zelfs met precies
                      dezelfde gebruikersnaam (<strong>{username}</strong>) en hetzelfde wachtwoord! Je start
                      dan weer helemaal opnieuw.
                    </div>

                    <div className="p-3.5 rounded-2xl bg-white/80 dark:bg-[#0b1929] border border-rose-200 dark:border-rose-800 text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
                      <div className="font-extrabold text-rose-700 dark:text-rose-300">
                        Hoe werkt de 3-staps beveiliging?
                      </div>
                      <div>• Stap 1: Je leest alle waarschuwingen en geeft akkoord.</div>
                      <div>• Stap 2: Je typt een kort zinnetje zelf over (kopiëren &amp; plakken geblokkeerd).</div>
                      <div>• Stap 3: Laatste waarschuwing en definitieve bevestiging.</div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setResetStep(1);
                        setDeleteError(null);
                      }}
                      className="playful-btn w-full py-3 px-4 rounded-2xl bg-rose-500 hover:bg-rose-600 border-b-4 border-rose-800 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Start 3-staps verificatie om opnieuw te beginnen</span>
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 1: Warnings & First Confirmation */}
              {resetStep === 1 && (
                <div className="space-y-4">
                  <div className="p-5 rounded-3xl bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-400 dark:border-rose-700 space-y-3.5">
                    <div className="flex items-center gap-2.5 text-rose-800 dark:text-rose-200">
                      <AlertTriangle className="w-5 h-5 shrink-0" />
                      <h3
                        className="text-base font-bold"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        Stap 1 van 3 — Lees deze waarschuwingen goed!
                      </h3>
                    </div>

                    <p className="text-xs font-bold text-rose-900 dark:text-rose-100">
                      Als je doorgaat, wordt ALLES hieronder onherroepelijk en blijvend gewist:
                    </p>

                    <ul className="space-y-1.5 text-xs font-semibold text-rose-900/95 dark:text-rose-100/95 bg-white/80 dark:bg-[#0b1929] p-3.5 rounded-2xl border border-rose-200 dark:border-rose-800">
                      <li>• Al je geld, inkomsten en reputatie</li>
                      <li>• Alle vrachtschepen, upgrades, bewakers, brandstof en lading aan boord</li>
                      <li>• Alle eigen havens, ligplaatsen, laadstations, kranen en personeel</li>
                      <li>• Alle eigen boorplatformen en fuel stations</li>
                      <li>• Je lidmaatschap in een eventuele party (als host wordt iemand anders host)</li>
                      <li>• Je huidige account (<strong>{username}</strong>) en inlogsessie</li>
                    </ul>

                    <div className="p-3 rounded-2xl bg-amber-100 dark:bg-amber-950/50 border-2 border-amber-400 dark:border-amber-700 text-xs font-bold text-amber-950 dark:text-amber-100">
                      Let op: je kunt dit niet terugdraaien. Je oude rederij is voorgoed weg. Wel kun je
                      daarna direct opnieuw een account aanmaken (ook met dezelfde gebruikersnaam en wachtwoord).
                    </div>

                    <label className="flex items-start gap-3 p-3 rounded-2xl bg-white dark:bg-[#17304c] border-2 border-rose-200 dark:border-rose-800 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={step1Ack}
                        onChange={(e) => setStep1Ack(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-rose-600 cursor-pointer shrink-0"
                      />
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                        Ik begrijp dat al mijn voortgang, schepen, havens en mijn account definitief
                        verwijderd worden en dat ik dit niet kan terugdraaien.
                      </span>
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={resetFlow}
                      className="playful-btn px-4 py-2.5 rounded-2xl bg-white dark:bg-[#17304c] border-2 border-slate-300 dark:border-slate-700 border-b-4 text-xs font-extrabold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Annuleren
                    </button>
                    <button
                      type="button"
                      disabled={!step1Ack}
                      onClick={() => setResetStep(2)}
                      className="playful-btn px-5 py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-600 border-b-4 border-rose-800 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <span>Doorgaan naar stap 2</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2: Type Phrase (No Copy/Paste) */}
              {resetStep === 2 && (
                <div className="space-y-4">
                  <div className="p-5 rounded-3xl bg-amber-50 dark:bg-amber-950/35 border-2 border-amber-400 dark:border-amber-700 space-y-3.5">
                    <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
                      <ShieldAlert className="w-5 h-5 shrink-0" />
                      <h3
                        className="text-base font-bold"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        Stap 2 van 3 — Typ het zinnetje zelf over
                      </h3>
                    </div>

                    <p className="text-xs font-bold text-amber-950 dark:text-amber-100 leading-relaxed">
                      Om ongelukken te voorkomen moet je de zin hieronder <strong>handmatig overtypen</strong>.
                      Selecteren, kopiëren en plakken zijn bewust uitgeschakeld!
                    </p>

                    <div
                      onCopy={(e) => {
                        e.preventDefault();
                        triggerBlockedWarning('Kopiëren is uitgeschakeld! Typ het zinnetje zelf over.');
                      }}
                      onCut={(e) => {
                        e.preventDefault();
                        triggerBlockedWarning('Knippen is uitgeschakeld! Typ het zinnetje zelf over.');
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        triggerBlockedWarning('Het rechtermuisknop-menu is hier uitgeschakeld. Typ het zinnetje zelf over.');
                      }}
                      onDragStart={(e) => e.preventDefault()}
                      className="select-none px-4 py-3.5 rounded-2xl bg-white dark:bg-[#0b1929] border-2 border-dashed border-rose-400 dark:border-rose-600 text-center"
                    >
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-500 mb-1">
                        Typ precies dit zinnetje over:
                      </div>
                      <div
                        className="text-lg font-extrabold tracking-wide text-slate-900 dark:text-white pointer-events-none select-none"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {DELETE_CONFIRM_PHRASE}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label
                        htmlFor="delete-confirm-phrase"
                        className="block text-xs font-extrabold text-slate-800 dark:text-slate-100"
                      >
                        Jouw overgetypte zinnetje (hoofdlettergevoelig):
                      </label>
                      <input
                        id="delete-confirm-phrase"
                        type="text"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        value={typedPhrase}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          if (nextVal.length - typedPhrase.length >= 6) {
                            triggerBlockedWarning('Plakken is uitgeschakeld! Typ het zinnetje letter voor letter zelf over.');
                            return;
                          }
                          setTypedPhrase(nextVal);
                          if (blockedWarning) setBlockedWarning(null);
                        }}
                        onPaste={(e) => {
                          e.preventDefault();
                          triggerBlockedWarning('Plakken is uitgeschakeld! Typ het zinnetje zelf over.');
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          triggerBlockedWarning('Slepen en plakken is uitgeschakeld! Typ het zinnetje zelf over.');
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          triggerBlockedWarning('Plakken via rechtermuisknop is uitgeschakeld! Typ het zinnetje zelf over.');
                        }}
                        onKeyDown={(e) => {
                          if (
                            ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') ||
                            (e.shiftKey && e.key === 'Insert')
                          ) {
                            e.preventDefault();
                            triggerBlockedWarning('Plakken met sneltoets is uitgeschakeld! Typ het zinnetje zelf over.');
                          }
                        }}
                        placeholder="Typ hier het zinnetje over..."
                        className={`w-full px-4 py-3 rounded-2xl text-sm font-bold bg-white dark:bg-[#0b1929] border-2 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none ${
                          phraseMatches
                            ? 'border-emerald-500 ring-2 ring-emerald-200 dark:ring-emerald-900'
                            : 'border-amber-300 dark:border-amber-700 focus:border-rose-400'
                        }`}
                      />

                      {blockedWarning && (
                        <div className="p-2.5 rounded-xl bg-rose-100 dark:bg-rose-950/70 border-2 border-rose-400 dark:border-rose-700 text-xs font-extrabold text-rose-800 dark:text-rose-100 flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>{blockedWarning}</span>
                        </div>
                      )}

                      {phraseMatches ? (
                        <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Goed overgetypt! Je kunt nu door naar de laatste waarschuwing.</span>
                        </div>
                      ) : typedPhrase.length > 0 ? (
                        <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                          Nog niet helemaal gelijk — let goed op hoofdletters en spaties.
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setBlockedWarning(null);
                        setResetStep(1);
                      }}
                      className="playful-btn px-4 py-2.5 rounded-2xl bg-white dark:bg-[#17304c] border-2 border-slate-300 dark:border-slate-700 border-b-4 text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Terug</span>
                    </button>
                    <button
                      type="button"
                      disabled={!phraseMatches}
                      onClick={() => setResetStep(3)}
                      className="playful-btn px-5 py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-600 border-b-4 border-rose-800 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <span>Doorgaan naar stap 3</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3: Final Warning & Execute */}
              {resetStep === 3 && (
                <div className="space-y-4">
                  <div className="p-5 rounded-3xl bg-rose-100 dark:bg-rose-950/55 border-2 border-rose-500 dark:border-rose-600 space-y-3.5">
                    <div className="flex items-center gap-2.5 text-rose-900 dark:text-rose-100">
                      <AlertTriangle className="w-6 h-6 shrink-0 text-rose-600 dark:text-rose-400" />
                      <h3
                        className="text-lg font-bold"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        Laatste waarschuwing! (Stap 3 van 3)
                      </h3>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-white/90 dark:bg-[#0b1929] border-2 border-rose-300 dark:border-rose-700 text-xs font-bold text-rose-900 dark:text-rose-100 leading-relaxed">
                      Je staat op het punt om account <strong>{username}</strong> definitief te verwijderen.
                      Zodra je hieronder klikt, is er GEEN weg meer terug: al je schepen, geld, havens,
                      ligplaatsen, boorplatformen, fuel stations en lading worden direct gewist!
                    </div>

                    <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-900 dark:text-emerald-100 leading-relaxed">
                      Opnieuw beginnen is daarna zo geregeld: je keert meteen terug naar het inlogscherm
                      en kunt een nieuw account aanmaken — ook met precies dezelfde gebruikersnaam
                      (<strong>{username}</strong>) en hetzelfde wachtwoord.
                    </div>

                    <label className="flex items-start gap-3 p-3 rounded-2xl bg-white dark:bg-[#17304c] border-2 border-rose-400 dark:border-rose-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={step3Ack}
                        onChange={(e) => setStep3Ack(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-rose-600 cursor-pointer shrink-0"
                      />
                      <span className="text-xs font-extrabold text-rose-900 dark:text-rose-100 leading-snug">
                        Ja, ik weet het 100% zeker: verwijder mijn account ({username}) definitief zodat
                        ik helemaal opnieuw kan beginnen.
                      </span>
                    </label>

                    {deleteError && (
                      <div className="p-3 rounded-2xl bg-white dark:bg-rose-950 border-2 border-rose-500 text-xs font-extrabold text-rose-700 dark:text-rose-200">
                        {deleteError}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={deleteBusy}
                        onClick={() => setResetStep(2)}
                        className="playful-btn px-4 py-2.5 rounded-2xl bg-white dark:bg-[#17304c] border-2 border-slate-300 dark:border-slate-700 border-b-4 text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Terug</span>
                      </button>
                      <button
                        type="button"
                        disabled={deleteBusy}
                        onClick={resetFlow}
                        className="playful-btn px-3.5 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border-2 border-slate-300 dark:border-slate-700 border-b-4 text-xs font-extrabold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
                      >
                        Toch annuleren
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={!step3Ack || deleteBusy}
                      onClick={handleConfirmDelete}
                      className="playful-btn px-5 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 border-b-4 border-rose-900 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shadow-md"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>
                        {deleteBusy ? 'Account verwijderen...' : 'Account definitief verwijderen'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 sm:py-3.5 border-t-2 border-sky-100 dark:border-sky-800/80 bg-sky-50/70 dark:bg-[#0e2035] flex items-center justify-between gap-3 flex-wrap">
          {activeTab === 'labels' ? (
            <>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...DEFAULT_MAP_LABEL_SETTINGS,
                    friends: {},
                  })
                }
                className="playful-btn px-3.5 py-2 rounded-2xl text-xs font-extrabold text-sky-900 dark:text-sky-100 bg-white dark:bg-[#17304c] border-2 border-sky-200 dark:border-sky-700 border-b-4 flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Standaard</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="playful-btn px-5 py-2 rounded-2xl text-xs font-extrabold bg-amber-400 hover:bg-amber-300 border-b-4 border-amber-600 text-slate-950 cursor-pointer"
              >
                Klaar!
              </button>
            </>
          ) : (
            <>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Je kunt op elk moment veilig annuleren.
              </span>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={onClose}
                className="playful-btn px-5 py-2 rounded-2xl text-xs font-extrabold bg-white dark:bg-[#17304c] border-2 border-sky-200 dark:border-sky-700 border-b-4 text-sky-900 dark:text-sky-100 cursor-pointer disabled:opacity-50"
              >
                Sluiten
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
