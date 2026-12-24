import React, { useState } from 'react';
import {
  Anchor,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Box,
  Compass,
  Fuel,
  MapPin,
  Shield,
  Ship,
  Sparkles,
  TrendingUp,
  Users,
  Warehouse,
  Waves,
  Wrench,
  X,
} from 'lucide-react';
import bannerPortImg from '../assets/images/banner_port_island_1798100431723.jpg';

interface TutorialModalProps {
  onClose: () => void;
  onOpenSection?: (
    action: 'ports' | 'ligplaatsen' | 'market' | 'shipyard' | 'party' | 'settings'
  ) => void;
}

interface TourStep {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  accent: string;
  icon: React.ComponentType<{ className?: string }>;
  highlights: {
    icon: React.ComponentType<{ className?: string }>;
    title: string;
    body: string;
    color: string;
  }[];
  tip: string;
  quickAction?: {
    label: string;
    action: 'ports' | 'ligplaatsen' | 'market' | 'shipyard' | 'party' | 'settings';
  };
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welkom',
    badge: 'Stap 1 van 7',
    title: 'Welkom bij Vrachtline!',
    subtitle: 'Jouw eigen vrolijke rederij over de hele wereld',
    accent: 'from-sky-500 to-cyan-500',
    icon: Compass,
    highlights: [
      {
        icon: Ship,
        title: 'Begin met de MS Zuiderzee',
        body: 'Je start in Rotterdam met een klein vrachtschip en €260.000 startkapitaal. Plan een route, laad containers en vaar uit!',
        color: 'bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300',
      },
      {
        icon: MapPin,
        title: 'Varen over écht water (1x snelheid)',
        body: 'Schepen varen automatisch over zee en om land heen op 1x snelheid. Je schepen varen ook gewoon door als je offline bent!',
        color: 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
      },
      {
        icon: Fuel,
        title: 'Let op je brandstof',
        body: 'Voor je vertrekt zie je direct de vaartijd en het brandstofverbruik. Zonder genoeg brandstof kun je niet uitvaren.',
        color: 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300',
      },
    ],
    tip: 'Je kunt deze rondleiding altijd opnieuw openen via de knop "Tutorial" rechts naast "Instellingen" in de bovenbalk.',
  },
  {
    id: 'markt',
    badge: 'Stap 2 van 7',
    title: 'Dagmarkt & Slim Handelen',
    subtitle: '18 goederen met prijzen die elke speldag veranderen',
    accent: 'from-orange-500 to-amber-500',
    icon: TrendingUp,
    highlights: [
      {
        icon: Box,
        title: 'Goedkoop inkopen, duur verkopen',
        body: 'Elke haven heeft per dag 3 goederen in overschot (Goedkoop, 0,65x) en 3 met veel vraag (1,40x). Koop voor 1,05x en verkoop voor 0,95x van de marktprijs.',
        color: 'bg-orange-100 dark:bg-orange-500/20 text-orange-700 dark:text-orange-300',
      },
      {
        icon: Anchor,
        title: 'Lading blijft aan boord',
        body: 'Gekochte containers gaan in je eigen ruim. Je kunt met die lading naar een andere haven varen en verkopen wanneer de prijs jou bevalt.',
        color: 'bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300',
      },
      {
        icon: Sparkles,
        title: 'Prijzen bekijken van elke haven',
        body: 'Je kunt in het Dagmarkt-scherm de prijzen van alle havens bekijken, maar kopen en verkopen kan alleen in de haven waar je schip ligt.',
        color: 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
      },
    ],
    tip: 'Kies bij het vertrekken gerust tussen 1, 10 of alle containers inkopen/verkopen op de dagmarkt.',
    quickAction: { label: 'Open Dagmarkt', action: 'market' },
  },
  {
    id: 'ligplaatsen',
    badge: 'Stap 3 van 7',
    title: 'Ligplaatsen & Laadstations',
    subtitle: 'Per haven gekoppeld: bepaal waar je schip blijft liggen!',
    accent: 'from-amber-500 to-yellow-500',
    icon: Warehouse,
    highlights: [
      {
        icon: Warehouse,
        title: 'Ligplaatsen per haven',
        body: 'Elke eigen haven heeft zijn eigen kleine, gemiddelde en grote ligplaatsen. Koop eerst een ligplaats in die haven voordat je er een extra schip levert.',
        color: 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300',
      },
      {
        icon: Anchor,
        title: 'Vol? Dan blijft je schip in het laadstation',
        body: 'Zijn alle ligplaatsen in een haven bezet, dan blijft je aangekomen schip in het laadstation liggen. Andere boten moeten dan wachten tot het station vrijkomt.',
        color: 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300',
      },
      {
        icon: Ship,
        title: 'Per vaarrit instelbaar',
        body: 'Bij het plannen van elke vaarrit kies je zelf: na aankomst naar een vrije ligplaats varen, of direct in het laadstation blijven liggen. Vanuit een haven kun je een geparkeerd schip altijd alsnog naar een ligplaats sturen!',
        color: 'bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300',
      },
    ],
    tip: 'Zie je "In laadstation!" op een schip? Klik dan op "Naar ligplaats" zodat wachtende schepen direct kunnen laden of lossen.',
    quickAction: { label: 'Beheer Ligplaatsen', action: 'ligplaatsen' },
  },
  {
    id: 'schepen_upgrades',
    badge: 'Stap 4 van 7',
    title: 'Scheepswerf & Scheepsupgrades',
    subtitle: 'Koop grotere schepen, hernoem ze en upgrade elke eigenschap',
    accent: 'from-sky-500 to-blue-600',
    icon: Wrench,
    highlights: [
      {
        icon: Box,
        title: 'Extra Containersloten',
        body: 'Vergroot de laadcapaciteit van je schip per container (tot het maximum van de scheepsklasse) zodat je veel meer per rit verdient.',
        color: 'bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300',
      },
      {
        icon: Fuel,
        title: 'Motorefficiëntie & Romp/Schroef',
        body: 'Upgrade je motor (-8% brandstof per km) voor goedkopere ritten en je romp/schroef (+1,5 knopen) voor kortere vaartijden.',
        color: 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
      },
      {
        icon: Shield,
        title: 'Beveiliging & Bewakers',
        body: 'Verdeel bewakers over boeg, bakboord, stuurboord, brug en hek. Handig om piraten op lange routes af te slaan!',
        color: 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300',
      },
    ],
    tip: 'In de Scheepswerf (en in de vlootlijst) kun je ook de naam van elk eigen schip aanpassen met het potloodje.',
    quickAction: { label: 'Open Scheepswerf', action: 'shipyard' },
  },
  {
    id: 'haven_upgrades',
    badge: 'Stap 5 van 7',
    title: 'Havenbeheer & Havenupgrades',
    subtitle: 'Bouw eigen kusthavens en breid ze volledig uit',
    accent: 'from-emerald-500 to-teal-500',
    icon: Anchor,
    highlights: [
      {
        icon: Anchor,
        title: 'Havenklasse (Klein → Normaal → Groot)',
        body: 'Een grotere havenklasse geeft ruimte voor meer laad- & losstations en grotere schepen.',
        color: 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
      },
      {
        icon: Waves,
        title: 'Havendiepte uitbaggeren (8m → 12m → 16m)',
        body: 'Diepere havens laten grotere en zwaardere containerschepen aanmeren bij jouw stations.',
        color: 'bg-cyan-100 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300',
      },
      {
        icon: Wrench,
        title: 'Stations, Kranen & Personeel',
        body: 'Bouw extra laadstations, upgrade ze naar groot en voeg kranen toe (1 min per container per kraan). Vergeet niet genoeg personeel aan te nemen!',
        color: 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300',
      },
    ],
    tip: 'In eigen havens betaal je lagere laad- en ontlaadkosten dan in openbare stadshavens.',
    quickAction: { label: 'Open Havenbeheer', action: 'ports' },
  },
  {
    id: 'olie_brandstof',
    badge: 'Stap 6 van 7',
    title: 'Boorplatformen & Tankstations',
    subtitle: 'Zet je eigen infrastructuur op open zee en langs de kust',
    accent: 'from-slate-600 to-slate-800',
    icon: Fuel,
    highlights: [
      {
        icon: Fuel,
        title: 'Eigen Fuel Station (~€195.000)',
        body: 'Bouw een eigen tankstation op de kaart en tank je schepen vol met grote korting (€0,13/L in plaats van de kaartprijs).',
        color: 'bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300',
      },
      {
        icon: Box,
        title: 'Eigen Boorplatform (~€950.000)',
        body: 'Plaats een eigen boorplatform op zee om goedkoop ruwe olie in te kopen en met hoge winst in havens te verkopen.',
        color: 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300',
      },
      {
        icon: Ship,
        title: 'Publieke boorplatformen',
        body: 'Breng voedselmiddelen naar publieke boorplatformen (tot 120 TEU per 3 uur) voor snelle opdrachten en mooie marges.',
        color: 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
      },
    ],
    tip: 'Je vindt de knoppen om een eigen haven, boorplatform of fuel station te bouwen onderaan het zijpaneel of via Havenbeheer.',
  },
  {
    id: 'party_kaart',
    badge: 'Stap 7 van 7',
    title: 'Party, Vrienden & Instellingen',
    subtitle: 'Speel samen met anderen, pas kaartnamen aan of reset je account',
    accent: 'from-pink-500 to-violet-500',
    icon: Users,
    highlights: [
      {
        icon: Users,
        title: 'Speel in een Party',
        body: 'Maak een party aan of join met een code. Kies of iedereen bij nul start of de eigen vloot behoudt, en volg elkaars schepen live op de kaart!',
        color: 'bg-pink-100 dark:bg-pink-500/20 text-pink-700 dark:text-pink-300',
      },
      {
        icon: Compass,
        title: 'Instellingen & opnieuw beginnen',
        body: 'Via "Instellingen" zet je kaartnamen per categorie of vriend aan of uit. Zit je vast? Daar kun je ook met een veilige 3-staps verificatie je account verwijderen en opnieuw beginnen.',
        color: 'bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300',
      },
      {
        icon: Sparkles,
        title: 'Goede vaart, kapitein!',
        body: 'Je kent nu alle kneepjes van Vrachtline. Veel plezier met handelen, bouwen en uitbreiden over de wereldzeeën!',
        color: 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300',
      },
    ],
    tip: 'Klaar om te starten? Klik op "Starten" om te varen, of gebruik een snelknop hieronder om direct een menu te openen.',
    quickAction: { label: 'Open Instellingen', action: 'settings' },
  },
];

export function TutorialModal({ onClose, onOpenSection }: TutorialModalProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const step = TOUR_STEPS[stepIdx];
  const StepIcon = step.icon;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-50 bg-sky-950/60 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="modal-pop w-full max-w-3xl max-h-[92vh] bg-[#fffef9] dark:bg-[#11243a] border-2 border-teal-300 dark:border-teal-600/60 rounded-[28px] flex flex-col overflow-hidden shadow-[0_24px_60px_rgba(14,74,116,0.34)]">
        {/* Illustrated Top Banner */}
        <div className={`relative shrink-0 overflow-hidden bg-gradient-to-r ${step.accent}`}>
          <img
            src={bannerPortImg}
            alt="Rondleiding door Vrachtline"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-25 mix-blend-luminosity"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/75 via-slate-900/50 to-slate-950/35" />
          <div className="relative px-6 py-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-amber-400 border-b-4 border-amber-600 flex items-center justify-center shrink-0 shadow-md">
                <StepIcon className="w-6 h-6 text-slate-950" />
              </div>
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-extrabold uppercase tracking-wider">
                  <BookOpen className="w-3 h-3" />
                  <span>{step.badge}</span>
                </div>
                <h2
                  className="text-xl sm:text-2xl font-bold text-white mt-0.5 truncate"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {step.title}
                </h2>
                <p className="text-xs sm:text-sm text-sky-100/95 font-medium truncate">
                  {step.subtitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="playful-btn w-10 h-10 rounded-2xl bg-white/90 hover:bg-white border-b-4 border-slate-300 text-slate-900 flex items-center justify-center shrink-0 cursor-pointer"
              title="Rondleiding sluiten"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Step Pill Navigation */}
        <div className="px-5 py-3 border-b-2 border-sky-100 dark:border-sky-800/80 bg-sky-50/70 dark:bg-[#0e2035] flex items-center gap-1.5 overflow-x-auto shrink-0">
          {TOUR_STEPS.map((st, idx) => {
            const Icon = st.icon;
            const active = idx === stepIdx;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setStepIdx(idx)}
                className={`playful-btn px-3 py-1.5 rounded-2xl text-[11px] font-extrabold flex items-center gap-1.5 whitespace-nowrap cursor-pointer border-b-2 shrink-0 ${
                  active
                    ? 'bg-amber-400 text-slate-950 border-amber-600 shadow-sm'
                    : idx < stepIdx
                      ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                      : 'bg-white dark:bg-[#17304c] text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{idx + 1}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {step.highlights.map((item) => {
              const ItemIcon = item.icon;
              return (
                <div
                  key={item.title}
                  className="p-4 rounded-2xl bg-white dark:bg-[#0b1929] border-2 border-sky-100 dark:border-sky-800/80 shadow-xs space-y-2.5 flex flex-col"
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.color}`}
                  >
                    <ItemIcon className="w-5 h-5" />
                  </div>
                  <h3
                    className="text-sm font-bold text-slate-900 dark:text-white leading-snug"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex-1">
                    {item.body}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border-2 border-amber-200 dark:border-amber-700/60 flex items-center justify-between gap-3 flex-wrap">
            <div className="text-xs text-amber-950 dark:text-amber-100 font-semibold leading-relaxed flex-1 min-w-[200px]">
              <span className="font-extrabold text-amber-700 dark:text-amber-300 mr-1.5">
                Tip:
              </span>
              {step.tip}
            </div>
            {step.quickAction && onOpenSection && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSection(step.quickAction!.action);
                }}
                className="playful-btn px-3.5 py-2 rounded-2xl bg-amber-400 hover:bg-amber-300 border-b-4 border-amber-600 text-slate-950 text-xs font-extrabold whitespace-nowrap cursor-pointer"
              >
                {step.quickAction.label}
              </button>
            )}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="px-5 sm:px-6 py-4 border-t-2 border-sky-100 dark:border-sky-800/80 bg-sky-50/50 dark:bg-[#0e2035] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            className="playful-btn px-4 py-2.5 rounded-2xl bg-white dark:bg-[#17304c] border-2 border-sky-200 dark:border-sky-700 border-b-4 border-b-sky-300 dark:border-b-sky-900 text-sky-900 dark:text-sky-100 text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Vorige</span>
          </button>

          <div className="text-[11px] font-bold text-slate-500 dark:text-sky-300 tabular-nums">
            {stepIdx + 1} / {TOUR_STEPS.length}
          </div>

          {isLast ? (
            <button
              type="button"
              onClick={onClose}
              className="playful-btn px-5 py-2.5 rounded-2xl bg-emerald-400 hover:bg-emerald-300 border-b-4 border-emerald-600 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Start met spelen!</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
              className="playful-btn px-5 py-2.5 rounded-2xl bg-sky-400 hover:bg-sky-300 border-b-4 border-sky-600 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <span>Volgende</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
