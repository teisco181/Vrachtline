import React, { useState } from 'react';
import { Anchor, ArrowRight, Compass, Lock, Moon, Ship, Sun, User, Users } from 'lucide-react';
import { localAuthRequest } from '../lib/localBackend';
import authHarborImg from '../assets/images/auth_harbor_scene_1798100431893.jpg';

interface AuthScreenProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  initialMode?: 'login' | 'register';
  notice?: string | null;
  onDismissNotice?: () => void;
  onAuthenticated: (payload: {
    token: string;
    user: { id: string; username: string };
    company: any;
    party: any;
    weatherCells: any;
    portMarkets: any;
    isLocalMode?: boolean;
  }) => void;
}

export function AuthScreen({
  theme,
  onToggleTheme,
  initialMode = 'login',
  notice,
  onDismissNotice,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const body =
      mode === 'login'
        ? { username: username.trim(), password }
        : {
            username: username.trim(),
            password,
            companyName: companyName.trim() || undefined,
          };

    const isStaticGithubPages =
      typeof window !== 'undefined' && /\.github\.io$/i.test(window.location.hostname);

    if (isStaticGithubPages) {
      const localRes = localAuthRequest(mode, body);
      if (!localRes.ok) {
        setError(localRes.data.error || 'Er is iets misgegaan.');
        setLoading(false);
        return;
      }
      onAuthenticated(localRes.data);
      return;
    }

    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(body),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('NO_BACKEND');
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Er is iets misgegaan.');
        setLoading(false);
        return;
      }
      onAuthenticated({ ...data, isLocalMode: false });
    } catch {
      const localRes = localAuthRequest(mode, body);
      if (!localRes.ok) {
        setError(localRes.data.error || 'Er is iets misgegaan.');
        setLoading(false);
        return;
      }
      onAuthenticated(localRes.data);
    }
  }

  return (
    <div className="min-h-[100dvh] w-full text-slate-900 dark:text-sky-50 flex flex-col">
      {/* Playful harbor top bar */}
      <header className="w-full px-4 sm:px-10 py-3 sm:py-4 flex items-center justify-between gap-3 border-b-2 border-sky-200/80 dark:border-sky-900/70 bg-white/85 dark:bg-[#11243a]/90 backdrop-blur-sm">
        <div className="flex items-center gap-2.5 sm:gap-3 whitespace-nowrap shrink-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-amber-400 border-b-4 border-amber-600 flex items-center justify-center shadow-sm gentle-bob">
            <Anchor className="w-5 h-5 text-slate-950" />
          </div>
          <span
            className="text-xl sm:text-3xl font-bold tracking-tight text-sky-950 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Vrachtline
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="playful-btn px-3 sm:px-4 py-2 rounded-2xl border-2 border-sky-200 dark:border-sky-700 border-b-4 border-b-sky-300 dark:border-b-sky-900 bg-white dark:bg-[#17304c] text-xs font-extrabold text-sky-900 dark:text-sky-100 flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-4 h-4 text-amber-400" />
              <span className="sm:hidden">Zonnig</span>
              <span className="hidden sm:inline">Zonnig thema</span>
            </>
          ) : (
            <>
              <Moon className="w-4 h-4 text-indigo-500" />
              <span className="sm:hidden">Avond</span>
              <span className="hidden sm:inline">Avondthema</span>
            </>
          )}
        </button>
      </header>

      <main className="flex-1 flex items-start sm:items-center justify-center p-3 sm:p-8">
        <div className="modal-pop w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-[24px] sm:rounded-[28px] overflow-hidden border-2 border-sky-200 dark:border-sky-800 bg-[#fffef9] dark:bg-[#11243a] shadow-[0_18px_45px_rgba(14,74,116,0.16)] dark:shadow-[0_18px_45px_rgba(0,0,0,0.45)]">
          {/* Illustrated harbor adventure panel (below form on phone, left on desktop) */}
          <div className="order-2 lg:order-1 lg:col-span-7 flex flex-col justify-between p-5 sm:p-8 bg-gradient-to-br from-sky-50 via-cyan-50/60 to-amber-50/70 dark:from-[#0e2035] dark:via-[#122a44] dark:to-[#182942] border-t-2 lg:border-t-0 lg:border-r-2 border-sky-200/80 dark:border-sky-800/80">
            <div>
              <h1
                className="text-2xl sm:text-4xl font-bold text-sky-950 dark:text-white leading-tight max-w-lg"
                style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
              >
                Vaar de wereld rond met je eigen containervloot!
              </h1>
              <p className="mt-2 text-xs sm:text-[15px] font-semibold text-slate-600 dark:text-sky-200/85 leading-relaxed max-w-lg">
                Koop vrolijke vrachtschepen, scoor de beste deals op de dagmarkt, bouw je eigen
                havens en speel samen met vrienden in een party.
              </p>
            </div>

            <div className="my-6 rounded-3xl overflow-hidden border-2 border-sky-200 dark:border-sky-700/80 shadow-md relative bg-sky-200 aspect-video">
              <img
                src={authHarborImg}
                alt="Zonnige haven met rood vrachtschip en vuurtoren"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="game-banner-scrim absolute inset-x-0 bottom-0 p-4 flex items-end">
                <div className="text-xs font-bold text-white flex flex-wrap items-center gap-2">
                  <span>Wereldhavens &amp; Kusthavens</span>
                  <span aria-hidden="true">·</span>
                  <span>Dagmarkt met 18 goederen</span>
                  <span aria-hidden="true">·</span>
                  <span>Vaart ook offline door</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 text-xs">
              <div className="p-3 rounded-2xl bg-white/90 dark:bg-[#17304c] border-2 border-sky-200/80 dark:border-sky-800 flex sm:block items-center gap-3">
                <Ship className="w-5 h-5 sm:w-4 sm:h-4 text-sky-500 sm:mb-1 shrink-0" />
                <div>
                  <div
                    className="font-bold text-sky-950 dark:text-white text-sm"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    4 Scheepstypes
                  </div>
                  <div className="text-slate-500 dark:text-sky-300/80 font-semibold">
                    Van coaster tot mega
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-white/90 dark:bg-[#17304c] border-2 border-amber-200/90 dark:border-amber-800/60 flex sm:block items-center gap-3">
                <Compass className="w-5 h-5 sm:w-4 sm:h-4 text-amber-500 sm:mb-1 shrink-0" />
                <div>
                  <div
                    className="font-bold text-sky-950 dark:text-white text-sm"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Slimme Routes
                  </div>
                  <div className="text-slate-500 dark:text-sky-300/80 font-semibold">
                    Weer, olie &amp; piraten
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-white/90 dark:bg-[#17304c] border-2 border-emerald-200/90 dark:border-emerald-800/60 flex sm:block items-center gap-3">
                <Users className="w-5 h-5 sm:w-4 sm:h-4 text-emerald-500 sm:mb-1 shrink-0" />
                <div>
                  <div
                    className="font-bold text-sky-950 dark:text-white text-sm"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Samen Spelen
                  </div>
                  <div className="text-slate-500 dark:text-sky-300/80 font-semibold">
                    Solo of in een party
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Playful login/register form (first on phone so players can log in immediately!) */}
          <div className="order-1 lg:order-2 lg:col-span-5 p-5 sm:p-8 flex flex-col justify-center">
            <div className="flex items-center gap-1.5 p-1.5 bg-sky-100/80 dark:bg-[#0b1929] rounded-2xl mb-6 border-2 border-sky-200/80 dark:border-sky-800">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`playful-btn flex-1 py-2.5 px-3 text-xs font-extrabold rounded-xl whitespace-nowrap cursor-pointer ${
                  mode === 'login'
                    ? 'bg-amber-400 text-slate-950 border-b-4 border-amber-600 shadow-sm'
                    : 'text-sky-800 dark:text-sky-200 hover:bg-white/60 dark:hover:bg-sky-900/40'
                }`}
              >
                Inloggen
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`playful-btn flex-1 py-2.5 px-3 text-xs font-extrabold rounded-xl whitespace-nowrap cursor-pointer ${
                  mode === 'register'
                    ? 'bg-emerald-400 text-slate-950 border-b-4 border-emerald-600 shadow-sm'
                    : 'text-sky-800 dark:text-sky-200 hover:bg-white/60 dark:hover:bg-sky-900/40'
                }`}
              >
                Nieuw account
              </button>
            </div>

            <h2
              className="text-2xl font-bold text-sky-950 dark:text-white mb-1"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {mode === 'login' ? 'Hoi kapitein! Klaar voor vertrek?' : 'Tijd om uit te varen!'}
            </h2>
            <p className="text-xs font-semibold text-slate-500 dark:text-sky-300/80 mb-5">
              {mode === 'login'
                ? 'Vul je gebruikersnaam en wachtwoord in om verder te spelen.'
                : 'Kies een naam en wachtwoord — geen e-mailadres nodig.'}
            </p>

            {notice && (
              <div className="mb-4 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border-2 border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-900 dark:text-emerald-100 flex items-start justify-between gap-2">
                <span>{notice}</span>
                {onDismissNotice && (
                  <button
                    type="button"
                    onClick={onDismissNotice}
                    className="text-emerald-700 dark:text-emerald-300 hover:opacity-75 font-extrabold cursor-pointer shrink-0"
                    aria-label="Melding sluiten"
                  >
                    ×
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-extrabold text-sky-900 dark:text-sky-200 mb-1.5">
                  Gebruikersnaam
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-sky-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={24}
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="bijv. kapitein_sem"
                    className="w-full pl-10 pr-3.5 py-3 sm:py-2.5 text-base sm:text-sm font-semibold bg-sky-50/70 dark:bg-[#0b1929] border-2 border-sky-200 dark:border-sky-700 rounded-2xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-sky-900 dark:text-sky-200 mb-1.5">
                  Wachtwoord
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-sky-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimaal 6 tekens"
                    className="w-full pl-10 pr-3.5 py-3 sm:py-2.5 text-base sm:text-sm font-semibold bg-sky-50/70 dark:bg-[#0b1929] border-2 border-sky-200 dark:border-sky-700 rounded-2xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-extrabold text-sky-900 dark:text-sky-200 mb-1.5">
                    Naam van je rederij (optioneel)
                  </label>
                  <input
                    type="text"
                    maxLength={36}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="bijv. De Blije Zeevaarders"
                    className="w-full px-3.5 py-3 sm:py-2.5 text-base sm:text-sm font-semibold bg-sky-50/70 dark:bg-[#0b1929] border-2 border-sky-200 dark:border-sky-700 rounded-2xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-400"
                  />
                </div>
              )}

              {error && (
                <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border-2 border-rose-300 dark:border-rose-700 text-xs font-bold text-rose-800 dark:text-rose-100">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className={`playful-btn w-full py-3 px-5 font-bold text-sm rounded-2xl border-b-4 text-slate-950 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 ${
                  mode === 'login'
                    ? 'bg-amber-400 hover:bg-amber-300 border-amber-600'
                    : 'bg-emerald-400 hover:bg-emerald-300 border-emerald-600'
                }`}
                style={{ fontFamily: 'var(--font-display)' }}
              >
                <span>
                  {loading
                    ? 'Even laden...'
                    : mode === 'login'
                      ? 'Spelen!'
                      : 'Rederij starten!'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
