import React, { useState } from 'react';
import { Anchor, ArrowRight, Lock, Moon, Sun, User } from 'lucide-react';
import { ShipImage } from './ShipImage';
import { localAuthRequest } from '../lib/localBackend';

interface AuthScreenProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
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

export function AuthScreen({ theme, onToggleTheme, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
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
      // Statische hosting (zoals GitHub Pages) heeft geen Express API: schakel lokaal spel in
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
    <div className="min-h-screen w-full bg-[#f4f7fa] dark:bg-[#09131d] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full border-b border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0d1a26] px-6 lg:px-10 py-4 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <Anchor className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          <span
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            VRACHTLINE
          </span>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block whitespace-nowrap">
          Wereldwijde Vrachtvaart · Singleplayer &amp; Multiplayer Party
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span>Licht thema</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-slate-600" />
              <span>Donker thema</span>
            </>
          )}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6 lg:p-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-[#0f1c29] shadow-sm dark:shadow-none">
          {/* Visual showcase side */}
          <div className="lg:col-span-7 relative flex flex-col justify-between p-8 bg-slate-50 dark:bg-[#0b1622] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
            <div>
              <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 tracking-wide mb-2">
                2D Maritieme Vrachtschip-Strategie
              </p>
              <h1
                className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white leading-tight max-w-md"
                style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
              >
                Bouw uw wereldwijde containervloot vanaf de Rotterdamse kade
              </h1>
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-lg">
                Koop en upgrade vrachtschepen voor meer containers, vaar tussen wereldhavens en
                eigen kusthavens met live weer en brandstofprijzen, weer piraten af en speel samen
                in een multiplayer party.
              </p>
            </div>

            <div className="my-6 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 aspect-video relative">
              <ShipImage classId="ulcv" className="w-full h-full" alt="Vrachtline Vrachtschip" />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-transparent flex items-end p-4">
                <div className="text-xs text-slate-100 flex flex-wrap items-center gap-2">
                  <span>Wereldstadshavens &amp; Kusthavens</span>
                  <span aria-hidden="true">·</span>
                  <span>Tochten tot 36 uur</span>
                  <span aria-hidden="true">·</span>
                  <span>Live Dekbeveiliging</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800/80 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Scheepsklassen</div>
                <div className="text-slate-900 dark:text-white font-semibold mt-0.5 tabular-nums">
                  4 Vrachtschepen
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Weer &amp; Bunker</div>
                <div className="text-slate-900 dark:text-white font-semibold mt-0.5">
                  Real-time dynamiek
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Party Modus</div>
                <div className="text-slate-900 dark:text-white font-semibold mt-0.5">
                  Vanaf nul of eigen vloot
                </div>
              </div>
            </div>
          </div>

          {/* Auth form side (Username + Password only, NO email) */}
          <div className="lg:col-span-5 p-8 flex flex-col justify-center">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#09131d] rounded-lg mb-6 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'login'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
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
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'register'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Registreren
              </button>
            </div>

            <h2 className="text-xl font-semibold text-slate-900 dark:text-white mb-1">
              {mode === 'login' ? 'Welkom terug, kapitein' : 'Nieuwe rederij starten'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
              {mode === 'login'
                ? 'Log in met alleen uw gebruikersnaam en wachtwoord.'
                : 'Maak een account aan met gebruikersnaam en wachtwoord (geen e-mail nodig).'}
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Gebruikersnaam
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={24}
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="bijv. kapitein_devries"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Wachtwoord
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimaal 6 tekens"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Bedrijfsnaam (optioneel)
                  </label>
                  <input
                    type="text"
                    maxLength={36}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="bijv. Holland Cargo BV"
                    className="w-full px-3 py-2.5 text-sm bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-red-950/60 border border-rose-300 dark:border-red-700/60 text-xs text-rose-800 dark:text-red-200">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {loading
                    ? 'Bezig...'
                    : mode === 'login'
                      ? 'Inloggen & Commandobrug Openen'
                      : 'Account Aanmaken & Starten'}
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
