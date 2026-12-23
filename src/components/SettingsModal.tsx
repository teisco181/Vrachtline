import React from 'react';
import {
  Anchor,
  Eye,
  EyeOff,
  Fuel,
  RotateCcw,
  Settings,
  Ship,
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

interface SettingsModalProps {
  settings: MapLabelSettings;
  party: PartyFullState | null;
  currentUserId: string;
  onChange: (next: MapLabelSettings) => void;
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
      className={`w-full px-3 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-xs font-bold transition-all cursor-pointer ${
        checked
          ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-slate-900 dark:text-white'
          : 'bg-slate-50 dark:bg-[#0b1622] border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
      }`}
    >
      <span className="flex items-center gap-2 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 ${checked ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} />
        <span className="truncate">{label}</span>
      </span>
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 ${
          checked
            ? 'bg-emerald-500 text-white'
            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
        }`}
      >
        {checked ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
        {checked ? 'Aan' : 'Uit'}
      </span>
    </button>
  );
}

export function SettingsModal({
  settings,
  party,
  currentUserId,
  onChange,
  onClose,
}: SettingsModalProps) {
  const otherMembers = (party?.members ?? []).filter((m) => m.userId !== currentUserId);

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

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-3xl bg-white dark:bg-[#0d1a26] border-2 border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 bg-slate-50 dark:bg-[#0b1622]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-800 dark:bg-slate-700 border-b-2 border-slate-950 flex items-center justify-center shadow-sm">
              <Settings className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2
                className="text-lg font-extrabold text-slate-900 dark:text-white leading-none"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Instellingen · Kaartnamen
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Zet namen op de wereldkaart per categorie of per vriend aan of uit.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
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
                      <div className="grid grid-cols-2 gap-2">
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
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1622] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() =>
              onChange({
                ...DEFAULT_MAP_LABEL_SETTINGS,
                friends: {},
              })
            }
            className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Standaard herstellen</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 border-b-2 border-amber-600 text-slate-950 cursor-pointer"
          >
            Sluiten
          </button>
        </div>
      </div>
    </div>
  );
}
