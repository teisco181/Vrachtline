import React, { useEffect, useState } from 'react';
import { Copy, Crown, LogOut, Send, Users, X } from 'lucide-react';
import {
  formatEur,
  PartyFullState,
  PartyMode,
  PartySummary,
} from '../shared/maritime';
import { localGameAction } from '../lib/localBackend';

interface PartyModalProps {
  token: string;
  currentUserId: string;
  party: PartyFullState | null;
  isLocalMode?: boolean;
  onClose: () => void;
  onPartyUpdated: (data: { company: any; party: PartyFullState | null }) => void;
}

export function PartyModal({
  token,
  currentUserId,
  party,
  isLocalMode = false,
  onClose,
  onPartyUpdated,
}: PartyModalProps) {
  const [openParties, setOpenParties] = useState<PartySummary[]>([]);
  const [partyName, setPartyName] = useState('');
  const [partyMode, setPartyMode] = useState<PartyMode>('fresh_start');
  const [timeScale, setTimeScale] = useState<number>(60);
  const [joinCode, setJoinCode] = useState('');
  const [chatText, setChatText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const fetchParties = async () => {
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
    if (!party) {
      fetchParties();
    }
  }, [party]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (isLocalMode) {
        const res = localGameAction(currentUserId, '/api/party/create', {
          name: partyName,
          mode: partyMode,
          timeScale,
        });
        if (!res.ok) setError(res.data.error || 'Aanmaken mislukt.');
        else onPartyUpdated(res.data);
        return;
      }
      const res = await fetch('/api/party/create', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ name: partyName, mode: partyMode, timeScale }),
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

  const handleChangeHostMode = async (newMode: PartyMode, newScale: number) => {
    setError(null);
    setBusy(true);
    try {
      if (isLocalMode) {
        const res = localGameAction(currentUserId, '/api/party/settings', {
          mode: newMode,
          timeScale: newScale,
        });
        if (!res.ok) setError(res.data.error || 'Wijzigen mislukt.');
        else onPartyUpdated(res.data);
        return;
      }
      const res = await fetch('/api/party/settings', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ mode: newMode, timeScale: newScale }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Wijzigen mislukt.');
      else onPartyUpdated(data);
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    setBusy(true);
    try {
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
    <div className="fixed inset-0 z-50 bg-slate-950/60 dark:bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-[#0f1c29] border border-slate-200 dark:border-slate-700 rounded-xl flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <h2
              className="text-xl font-bold text-slate-900 dark:text-white tracking-wide"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {party ? `MULTIPLAYER PARTY · ${party.name}` : 'MULTIPLAYER PARTY LOBBY'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-red-950/60 border border-rose-300 dark:border-red-700 text-xs text-rose-800 dark:text-red-200">
              {error}
            </div>
          )}

          {!party ? (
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
                        Elke speler start met €225.000 en 1 Kustvaarder. Uw singleplayer voortgang blijft veilig bewaard.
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

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Partysnelheid
                  </label>
                  <select
                    value={timeScale}
                    onChange={(e) => setTimeScale(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value={1}>1x Real-Time (Echte uren, max 36u)</option>
                    <option value={60}>60x (1 minuut = 1 vaaruur)</option>
                    <option value={600}>600x (6 seconden = 1 vaaruur)</option>
                    <option value={1800}>1800x (2 seconden = 1 vaaruur)</option>
                  </select>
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
                              onClick={() => handleJoin(op.code)}
                              className="px-3 py-1.5 bg-slate-200 hover:bg-amber-500 hover:text-slate-950 dark:bg-slate-800 text-slate-800 dark:text-white text-xs font-semibold rounded-md transition-colors cursor-pointer"
                            >
                              Deelnemen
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
                      {party.timeScale}x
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
                          handleChangeHostMode(e.target.value as PartyMode, party.timeScale)
                        }
                        className="px-3 py-1.5 text-xs bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      >
                        <option value="fresh_start">Host-regel: Iedereen bij nul</option>
                        <option value="keep_fleet">Host-regel: Eigen vloot behouden</option>
                      </select>
                      <select
                        value={party.timeScale}
                        disabled={busy}
                        onChange={(e) =>
                          handleChangeHostMode(party.mode, Number(e.target.value))
                        }
                        className="px-3 py-1.5 text-xs bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      >
                        <option value={1}>1x Real-Time</option>
                        <option value={60}>60x</option>
                        <option value={600}>600x</option>
                        <option value={1800}>1800x</option>
                      </select>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleLeave}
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
