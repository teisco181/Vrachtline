import React, { useEffect, useState } from 'react';
import { Check, Copy, Crown, Globe, LogOut, Plus, Send, Users, X } from 'lucide-react';
import {
  formatEur,
  PartyFullState,
  PartyMode,
  PartySummary,
} from '../shared/maritime';
import {
  enterCloudPartyLocal,
  getLocalJoinedParties,
  getLocalPartyCandidateSummary,
  type JoinedCloudPartyEntry,
  leaveCloudPartyLocal,
  localGameAction,
  switchActiveCloudContextLocal,
} from '../lib/localBackend';
import {
  createCloudParty,
  isSyncing,
  joinCloudParty,
  leaveCloudParty,
  listCloudParties,
  sendCloudPartyChat,
  updateCloudPartySettings,
} from '../lib/cloud';

interface PartyModalProps {
  token: string;
  currentUserId: string;
  currentUsername: string;
  party: PartyFullState | null;
  activePartyCode?: string | null;
  joinedParties?: JoinedCloudPartyEntry[];
  isLocalMode?: boolean;
  onClose: () => void;
  onPartyUpdated: (data: {
    company: any;
    party: PartyFullState | null;
    activePartyCode?: string | null;
    joinedParties?: JoinedCloudPartyEntry[];
  }) => void;
}

export function PartyModal({
  token,
  currentUserId,
  currentUsername,
  party,
  activePartyCode = null,
  joinedParties = [],
  isLocalMode = false,
  onClose,
  onPartyUpdated,
}: PartyModalProps) {
  const useCloud = isSyncing(currentUserId);
  const [openParties, setOpenParties] = useState<PartySummary[]>([]);
  const [partyName, setPartyName] = useState('');
  const [partyMode, setPartyMode] = useState<PartyMode>('fresh_start');
  const [joinCode, setJoinCode] = useState('');
  const [chatText, setChatText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);

  const effectiveActiveCode = activePartyCode ?? party?.code ?? null;
  const visibleJoinedParties = useCloud
    ? joinedParties.length > 0
      ? joinedParties
      : getLocalJoinedParties(currentUserId)
    : [];
  const joinedCodeSet = new Set(visibleJoinedParties.map((p) => p.code));

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const fetchParties = async () => {
    if (useCloud) {
      try {
        const list = await listCloudParties();
        setOpenParties(list);
      } catch (err: any) {
        setError(`Kan party's niet laden (${err?.code || err?.message || 'onbekend'}).`);
      }
      return;
    }
    if (isLocalMode) {
      const res = localGameAction(currentUserId, '/api/party/list');
      if (res.ok) setOpenParties(res.data.parties || []);
      return;
    }
    try {
      const res = await fetch('/api/party/list', { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        setOpenParties(data.parties || []);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!party || showAddForm) {
      fetchParties();
    }
  }, [party, showAddForm, useCloud]);

  const handleSwitchContext = (targetCode: string | null) => {
    if (!useCloud) return;
    setError(null);
    const switched = switchActiveCloudContextLocal(currentUserId, targetCode);
    if (!switched) {
      setError('Kan niet wisselen naar deze party.');
      return;
    }
    setShowAddForm(false);
    onPartyUpdated({
      company: switched.company,
      party: switched.activePartyCode && party?.code === switched.activePartyCode ? party : null,
      activePartyCode: switched.activePartyCode,
      joinedParties: switched.joinedParties,
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (useCloud) {
        try {
          const created = await createCloudParty({
            name: partyName,
            mode: partyMode,
            username: currentUsername,
            buildMember: (color) => {
              const summary = getLocalPartyCandidateSummary(
                currentUserId,
                partyMode,
                color
              );
              if (!summary) throw new Error('Kan spelerprofiel niet opbouwen.');
              return summary;
            },
          });
          const updatedCompany = enterCloudPartyLocal(
            currentUserId,
            created.code,
            partyMode,
            created.createdAtMs || Date.now(),
            created.name
          );
          setPartyName('');
          setShowAddForm(false);
          onPartyUpdated({
            company: updatedCompany,
            party: created,
            activePartyCode: created.code,
            joinedParties: getLocalJoinedParties(currentUserId),
          });
        } catch (err: any) {
          setError(err?.message || 'Party aanmaken mislukt.');
        }
        return;
      }
      if (isLocalMode) {
        const res = localGameAction(currentUserId, '/api/party/create', {
          name: partyName,
          mode: partyMode,
          timeScale: 1,
        });
        if (!res.ok) setError(res.data.error || 'Aanmaken mislukt.');
        else onPartyUpdated(res.data);
        return;
      }
      const res = await fetch('/api/party/create', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ name: partyName, mode: partyMode, timeScale: 1 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Aanmaken mislukt.');
      } else {
        onPartyUpdated(data);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (codeToJoin: string) => {
    setError(null);
    setBusy(true);
    try {
      const code = codeToJoin.trim().toUpperCase();
      if (useCloud) {
        if (joinedCodeSet.has(code)) {
          handleSwitchContext(code);
          return;
        }
        try {
          let resolvedMode: PartyMode = 'fresh_start';
          let resolvedJoinedAtMs = Date.now();
          const joined = await joinCloudParty({
            code,
            username: currentUsername,
            prepareMember: (mode, color, joinedAtMs) => {
              resolvedMode = mode;
              resolvedJoinedAtMs = joinedAtMs;
              const summary = getLocalPartyCandidateSummary(
                currentUserId,
                mode,
                color,
                code
              );
              if (!summary) throw new Error('Kan spelerprofiel niet opbouwen.');
              return summary;
            },
          });
          const joinedCompany = enterCloudPartyLocal(
            currentUserId,
            joined.code,
            resolvedMode,
            resolvedJoinedAtMs,
            joined.name
          );
          setJoinCode('');
          setShowAddForm(false);
          onPartyUpdated({
            company: joinedCompany,
            party: joined,
            activePartyCode: joined.code,
            joinedParties: getLocalJoinedParties(currentUserId),
          });
        } catch (err: any) {
          setError(err?.message || 'Kan party niet joinen.');
        }
        return;
      }
      if (isLocalMode) {
        const res = localGameAction(currentUserId, '/api/party/join', { code });
        if (!res.ok) setError(res.data.error || 'Kan party niet joinen.');
        else onPartyUpdated(res.data);
        return;
      }
      const res = await fetch('/api/party/join', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Kan party niet joinen.');
      } else {
        onPartyUpdated(data);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleChangeHostMode = async (newMode: PartyMode) => {
    setError(null);
    setBusy(true);
    try {
      if (useCloud && party) {
        try {
          await updateCloudPartySettings(party.code, newMode, currentUsername);
        } catch (err: any) {
          setError(err?.message || 'Alleen de host kan instellingen wijzigen.');
        }
        return;
      }
      if (isLocalMode) {
        const res = localGameAction(currentUserId, '/api/party/settings', {
          mode: newMode,
          timeScale: 1,
        });
        if (!res.ok) setError(res.data.error || 'Wijzigen mislukt.');
        else onPartyUpdated(res.data);
        return;
      }
      const res = await fetch('/api/party/settings', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ mode: newMode, timeScale: 1 }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Wijzigen mislukt.');
      else onPartyUpdated(data);
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async (codeOverride?: string) => {
    setError(null);
    setBusy(true);
    try {
      const targetCode = codeOverride || party?.code;
      if (useCloud && targetCode) {
        try {
          await leaveCloudParty(targetCode, currentUsername);
          const updatedCompany = leaveCloudPartyLocal(currentUserId, targetCode);
          const leavingActive = effectiveActiveCode === targetCode;
          onPartyUpdated({
            company: updatedCompany,
            party: leavingActive ? null : party,
            activePartyCode: leavingActive ? null : effectiveActiveCode,
            joinedParties: getLocalJoinedParties(currentUserId),
          });
        } catch (err: any) {
          setError(err?.message || 'Kon party niet verlaten.');
        }
        return;
      }
      if (isLocalMode) {
        const res = localGameAction(currentUserId, '/api/party/leave');
        if (res.ok) onPartyUpdated(res.data);
        return;
      }
      const res = await fetch('/api/party/leave', {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (res.ok) {
        onPartyUpdated(data);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    const msg = chatText.trim();
    setChatText('');
    if (useCloud && party) {
      try {
        await sendCloudPartyChat(party.code, currentUsername, msg);
      } catch (err: any) {
        setError(err?.message || 'Bericht versturen mislukt.');
      }
      return;
    }
    if (isLocalMode) {
      const res = localGameAction(currentUserId, '/api/party/chat', { message: msg });
      if (res.ok) onPartyUpdated(res.data);
      return;
    }
    await fetch('/api/party/chat', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ message: msg }),
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-sky-950/55 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="modal-pop w-full max-w-4xl max-h-[90vh] bg-[#fffef9] dark:bg-[#11243a] border-2 border-pink-300 dark:border-pink-600/50 rounded-[28px] flex flex-col overflow-hidden shadow-[0_20px_50px_rgba(14,74,116,0.28)]">
        <div className="px-6 py-5 bg-gradient-to-r from-pink-500 via-fuchsia-500 to-violet-500 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/95 border-b-4 border-pink-200 flex items-center justify-center shadow-sm shrink-0">
              <Users className="w-5 h-5 text-pink-600" />
            </div>
            <div>
              <h2
                className="text-xl sm:text-2xl font-bold text-white leading-tight drop-shadow"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {party ? `Party · ${party.name}` : 'Samen Spelen · Party'}
              </h2>
              <p className="text-xs font-bold text-pink-50 mt-0.5">
                {party
                  ? `Code: ${party.code} · ${party.memberCount} spelers`
                  : 'Start een groep met vrienden of sluit aan met een code'}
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

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border-2 border-rose-300 dark:border-rose-700 text-xs font-bold text-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}

          {useCloud && visibleJoinedParties.length > 0 && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-50 via-white to-violet-50 dark:from-[#0c1d31] dark:via-[#0b1828] dark:to-[#151833] border-2 border-sky-200 dark:border-sky-800/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Waar speel je nu?
                  </h3>
                  <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                    Singleplayer en alle party&apos;s met &ldquo;Eigen vloot&rdquo; blijven automatisch live gesynchroniseerd.
                  </p>
                </div>
                {party && (
                  <button
                    type="button"
                    onClick={() => setShowAddForm((prev) => !prev)}
                    className="px-3 py-1.5 rounded-xl bg-violet-500 hover:bg-violet-400 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{showAddForm ? 'Terug naar party' : 'Nieuwe party / Joinen'}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {/* Singleplayer card */}
                <div
                  className={`p-3 rounded-xl border-2 flex items-center justify-between gap-2 transition-colors ${
                    !effectiveActiveCode
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-600'
                      : 'bg-white dark:bg-[#09131d] border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                      <Globe className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                      <span className="truncate">Singleplayer</span>
                    </div>
                    <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5">
                      Eigen vloot · Gesynced
                    </div>
                  </div>
                  {!effectiveActiveCode ? (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500 text-white text-[10px] font-extrabold flex items-center gap-1 shrink-0">
                      <Check className="w-3 h-3" />
                      Actief
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSwitchContext(null)}
                      className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-[11px] font-extrabold cursor-pointer shrink-0"
                    >
                      Spelen
                    </button>
                  )}
                </div>

                {/* Joined parties cards */}
                {visibleJoinedParties.map((jp) => {
                  const isActive = effectiveActiveCode === jp.code;
                  const isKeepFleet = jp.mode === 'keep_fleet';
                  return (
                    <div
                      key={jp.code}
                      className={`p-3 rounded-xl border-2 flex items-center justify-between gap-2 transition-colors ${
                        isActive
                          ? 'bg-pink-50 dark:bg-pink-950/35 border-pink-400 dark:border-pink-600'
                          : 'bg-white dark:bg-[#09131d] border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                          <span className="truncate">{jp.name}</span>
                          <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400 shrink-0">
                            {jp.code}
                          </span>
                        </div>
                        <div
                          className={`text-[10px] font-semibold mt-0.5 ${
                            isKeepFleet
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {isKeepFleet ? 'Eigen vloot · Gesynced' : 'Eigen start · Los'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isActive ? (
                          <span className="px-2 py-1 rounded-lg bg-pink-500 text-white text-[10px] font-extrabold flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            Actief
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSwitchContext(jp.code)}
                            className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-[11px] font-extrabold cursor-pointer"
                          >
                            Spelen
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleLeave(jp.code)}
                          title="Party verlaten"
                          aria-label={`${jp.name} verlaten`}
                          className="p-1 rounded-lg bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/60 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!party || showAddForm ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Create Party (Host) */}
              <form
                onSubmit={handleCreate}
                className="p-5 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-4"
              >
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Nieuwe Party Starten (Host)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Bepaal als host of iedereen bij nul begint of zijn eigen vloot en lading meeneemt.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Partynaam
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    placeholder="bijv. Atlantische Race"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Startregels binnen de party
                  </label>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setPartyMode('fresh_start')}
                      className={`w-full text-left p-3 rounded-lg border text-xs transition-colors cursor-pointer ${
                        partyMode === 'fresh_start'
                          ? 'bg-amber-500/15 border-amber-500 text-slate-900 dark:text-white'
                          : 'bg-white dark:bg-[#09131d] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="font-semibold">Iedereen begint bij nul</div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        Elke speler start met €260.000 en 1 Kustvaarder. Uw singleplayer voortgang blijft veilig bewaard.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPartyMode('keep_fleet')}
                      className={`w-full text-left p-3 rounded-lg border text-xs transition-colors cursor-pointer ${
                        partyMode === 'keep_fleet'
                          ? 'bg-amber-500/15 border-amber-500 text-slate-900 dark:text-white'
                          : 'bg-white dark:bg-[#09131d] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="font-semibold">Eigen schip &amp; lading behouden</div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        Iedereen neemt zijn eigen schepen, container-upgrades, saldo en actieve lading mee de party in.
                      </div>
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                >
                  {busy ? 'Bezig...' : 'Party Aanmaken'}
                </button>
              </form>

              {/* Join Party */}
              <div className="p-5 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      Party Joinen
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Voer een partycode in of kies een actieve sessie hieronder.
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={10}
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="Code (bijv. ZEE482)"
                      className="flex-1 px-3 py-2 text-sm font-mono uppercase bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      disabled={!joinCode.trim() || busy}
                      onClick={() => handleJoin(joinCode)}
                      className="px-4 py-2 bg-sky-500 hover:bg-sky-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-xs rounded-lg cursor-pointer"
                    >
                      Joinen
                    </button>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Openbare Party&apos;s
                      </span>
                      <button
                        type="button"
                        onClick={fetchParties}
                        className="text-xs text-amber-600 hover:text-amber-500 dark:text-amber-400 dark:hover:text-amber-300 cursor-pointer"
                      >
                        Vernieuwen
                      </button>
                    </div>

                    {openParties.length === 0 ? (
                      <div className="p-4 rounded-lg bg-white dark:bg-[#09131d] border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 text-center">
                        Er zijn nog geen actieve party&apos;s. Start er links een als host!
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-56 overflow-y-auto">
                        {openParties.map((op) => (
                          <div
                            key={op.code}
                            className="p-3 rounded-lg bg-white dark:bg-[#09131d] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                          >
                            <div>
                              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                {op.name} ·{' '}
                                <span className="font-mono text-amber-600 dark:text-amber-400">
                                  {op.code}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                Host: {op.hostUsername} · {op.memberCount} spelers ·{' '}
                                {op.mode === 'fresh_start' ? 'Start bij nul' : 'Eigen vloot behouden'}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                joinedCodeSet.has(op.code)
                                  ? handleSwitchContext(op.code)
                                  : handleJoin(op.code)
                              }
                              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                                joinedCodeSet.has(op.code)
                                  ? 'bg-emerald-500 hover:bg-emerald-400 text-white'
                                  : 'bg-slate-200 hover:bg-amber-500 hover:text-slate-950 dark:bg-slate-800 text-slate-800 dark:text-white'
                              }`}
                            >
                              {joinedCodeSet.has(op.code) ? 'Openen' : 'Deelnemen'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Active Party View */
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Partycode:</span>
                    <span className="text-lg font-mono font-bold text-amber-600 dark:text-amber-400 tracking-wider">
                      {party.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(party.code);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1800);
                      }}
                      className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded cursor-pointer"
                      title="Kopieer code"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {copied && (
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                        Gekopieerd
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Regel:{' '}
                    <span className="text-slate-800 dark:text-slate-200 font-medium">
                      {party.mode === 'fresh_start'
                        ? 'Iedereen begint bij nul'
                        : 'Eigen schip & lading behouden'}
                    </span>{' '}
                    · Snelheid:{' '}
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      1x
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  {party.hostUserId === currentUserId && (
                    <div className="flex items-center gap-2">
                      <select
                        value={party.mode}
                        disabled={busy}
                        onChange={(e) =>
                          handleChangeHostMode(e.target.value as PartyMode)
                        }
                        className="px-3 py-1.5 text-xs bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      >
                        <option value="fresh_start">Host-regel: Iedereen bij nul</option>
                        <option value="keep_fleet">Host-regel: Eigen vloot behouden</option>
                      </select>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLeave(party.code)}
                    className="px-3.5 py-2 bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 dark:hover:bg-rose-900 border border-rose-300 dark:border-rose-700/60 text-rose-800 dark:text-rose-200 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Party Verlaten</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Leaderboard */}
                <div className="lg:col-span-7 space-y-2.5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Live Party Ranglijst ({party.members.length} reders)
                  </h3>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50 dark:bg-[#0b1622]">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-100 dark:bg-[#09131d] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-2.5 px-3 font-medium">Reder</th>
                          <th className="py-2.5 px-3 font-medium text-right">Schepen</th>
                          <th className="py-2.5 px-3 font-medium text-right">Containers</th>
                          <th className="py-2.5 px-3 font-medium text-right">Bedrijfswaarde</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70 tabular-nums">
                        {party.members.map((m) => (
                          <tr key={m.userId} className="hover:bg-slate-100/70 dark:hover:bg-slate-800/30">
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                                  style={{ backgroundColor: m.color }}
                                />
                                <div>
                                  <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                                    <span>{m.companyName}</span>
                                    {m.userId === party.hostUserId && (
                                      <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {m.username}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-800 dark:text-slate-200">
                              {m.shipCount}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-800 dark:text-slate-200">
                              {m.totalContainersDelivered}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                              {formatEur(m.netWorth)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Party Radio / Chat */}
                <div className="lg:col-span-5 flex flex-col h-72 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-[#0b1622] overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white">
                    Marifoon / Party Chat
                  </div>
                  <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
                    {party.chatLogs.map((c) => (
                      <div key={c.id} className="leading-snug">
                        <span className="font-semibold text-amber-700 dark:text-amber-400">
                          {c.username}:{' '}
                        </span>
                        <span className="text-slate-800 dark:text-slate-200">{c.message}</span>
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={handleChat}
                    className="p-2 border-t border-slate-200 dark:border-slate-800 flex gap-2"
                  >
                    <input
                      type="text"
                      maxLength={180}
                      value={chatText}
                      onChange={(e) => setChatText(e.target.value)}
                      placeholder="Bericht naar party..."
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-md cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
