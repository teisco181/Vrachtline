import React from 'react';
import { Award, Crown, Megaphone, Sparkles, X } from 'lucide-react';
import type { UltraAnnouncement } from '../lib/cloud';

type UltraAnnouncementModalProps =
  | {
      mode: 'choice';
      username: string;
      companyName: string;
      rankLevel: number;
      busy: boolean;
      error: string | null;
      onBroadcast: () => void;
      onKeepPrivate: () => void;
    }
  | {
      mode: 'broadcast';
      announcement: UltraAnnouncement;
      onDismiss: () => void;
    };

export function UltraAnnouncementModal(props: UltraAnnouncementModalProps) {
  if (props.mode === 'choice') {
    return (
      <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
        <div className="modal-pop w-full max-w-md rounded-3xl bg-[#fffef9] dark:bg-[#11243a] border-2 border-amber-400 dark:border-amber-500 shadow-[0_24px_60px_rgba(245,158,11,0.35)] overflow-hidden">
          <div className="p-5 bg-gradient-to-br from-amber-400 via-yellow-300 to-fuchsia-400 text-slate-950 text-center space-y-2">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-white/95 border-b-4 border-amber-500 flex items-center justify-center shadow-md">
              <Crown className="w-8 h-8 text-amber-500" />
            </div>
            <h2
              className="text-xl font-extrabold leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Gefeliciteerd! Spel uitgespeeld!
            </h2>
            <p className="text-xs font-extrabold text-slate-900/85">
              Je hebt de Ultra-Prestatie <strong>Oppermeester der Wereldzeeën</strong> behaald
              (Rang {props.rankLevel} + alle prestaties).
            </p>
          </div>

          <div className="p-5 space-y-4 text-center">
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-200 dark:border-amber-700/70 text-xs font-bold text-slate-800 dark:text-amber-100 leading-relaxed">
              Wil je jouw prestatie <span className="font-extrabold">eenmalig</span> laten
              vertonen als pop-up op <span className="font-extrabold">alle accounts</span> in het
              spel?
            </div>

            {props.error && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 text-xs font-bold text-rose-800 dark:text-rose-200">
                {props.error}
              </div>
            )}

            <div className="space-y-2">
              <button
                type="button"
                disabled={props.busy}
                onClick={props.onBroadcast}
                className="playful-btn w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-amber-400 to-fuchsia-400 hover:from-amber-300 hover:to-fuchsia-300 border-b-4 border-amber-600 text-slate-950 text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Megaphone className="w-4 h-4" />
                <span>{props.busy ? 'Versturen...' : 'Ja, toon eenmalig aan iedereen!'}</span>
              </button>
              <button
                type="button"
                disabled={props.busy}
                onClick={props.onKeepPrivate}
                className="playful-btn w-full py-2.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-[#17304c] dark:hover:bg-[#1e3e61] border-b-4 border-slate-300 dark:border-sky-800 text-slate-800 dark:text-sky-100 text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                Nee, houd het voor mezelf
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const { announcement } = props;
  const formattedDate = new Date(announcement.completedAtMs).toLocaleDateString('nl-NL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="modal-pop w-full max-w-md rounded-3xl bg-[#fffef9] dark:bg-[#11243a] border-2 border-amber-400 dark:border-amber-500 shadow-[0_24px_60px_rgba(245,158,11,0.4)] overflow-hidden relative">
        <button
          type="button"
          onClick={props.onDismiss}
          aria-label="Sluiten"
          className="absolute top-3 right-3 p-2 rounded-xl bg-white/85 hover:bg-white text-slate-800 cursor-pointer shadow-sm"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="p-6 bg-gradient-to-br from-amber-400 via-yellow-300 to-fuchsia-400 text-slate-950 text-center space-y-2">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-white/95 border-b-4 border-amber-600 flex items-center justify-center shadow-md">
            <Crown className="w-9 h-9 text-amber-500" />
          </div>
          <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/85 text-[10px] font-extrabold tracking-wide uppercase">
            <Sparkles className="w-3 h-3 text-fuchsia-600" />
            Ultra-Prestatie Behaald
          </div>
          <h2
            className="text-2xl font-extrabold leading-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {announcement.username}
          </h2>
          <p className="text-xs font-extrabold text-slate-900/80">
            {announcement.companyName}
          </p>
        </div>

        <div className="p-5 space-y-4 text-center">
          <p className="text-sm font-bold text-sky-950 dark:text-white leading-relaxed">
            <strong>{announcement.username}</strong> heeft <strong>Vrachtline</strong> volledig
            uitgespeeld en de eretitel{' '}
            <span className="text-amber-600 dark:text-amber-400 font-extrabold">
              Oppermeester der Wereldzeeën
            </span>{' '}
            behaald!
          </p>

          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100/90 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-xs font-extrabold text-amber-950 dark:text-amber-200 tabular-nums">
            <Award className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>
              Rang {announcement.rankLevel} · Alle prestaties · {formattedDate}
            </span>
          </div>

          <button
            type="button"
            onClick={props.onDismiss}
            className="playful-btn w-full py-2.5 px-4 rounded-2xl bg-emerald-400 hover:bg-emerald-300 border-b-4 border-emerald-600 text-slate-950 text-sm font-extrabold cursor-pointer"
          >
            Gefeliciteerd!
          </button>
        </div>
      </div>
    </div>
  );
}
