/**
 * ReggaeVarsPanel — UX de réglage de la VARIABILITÉ du style reggae
 * (demande Eric 14/09/2026 ; refonte visuelle + ONGLETS 15/09/2026).
 *
 * Les paramètres du serveur (`reggae::ReggaeVars`) sont répartis en ONGLETS
 * par thème (Structure / Charley / Ornements / Motifs / Basse) pour gagner de
 * la place — un thème visible à la fois. PRESETS (Sobre / Historique / Varié /
 * Max), repère de valeur par défaut sur chaque jauge, et remise à zéro par
 * réglage. Les défauts = comportement historique (GET /reggae-vars).
 */
import { useMemo, useState } from 'react';
import {
  isReggaeDefault, type ReggaeField, type ReggaeVarsCatalog, type ReggaeVarsVals,
} from '../lib/reggaeVars';

interface ReggaeVarsPanelProps {
  vars: ReggaeVarsVals;
  onChange: (v: ReggaeVarsVals) => void;
  /** Catalogue du MOTEUR (GET /reggae-vars) : champs, groupes, défauts,
   *  presets — le front n'en recopie AUCUN (source unique). */
  catalog: ReggaeVarsCatalog;
  /** Titre affiché (défaut : « Variabilité reggae ») — le composant sert
   *  aussi aux panneaux SALSA et JAZZ (18/10/2026). */
  title?: string;
  icon?: string;
  /** Texte de pied (défaut : rappel one-drop). */
  footer?: React.ReactNode;
  /** Attribut data-tel-zone (défaut : reggae). */
  zone?: string;
}

/** Signature de comparaison d'un jeu de variables.
 *  `?? défaut` : un objet partiel (avant chargement) n'affiche jamais NaN. */
const sig = (v: ReggaeVarsVals, fields: ReggaeField[], def: ReggaeVarsVals) =>
  fields.map(f => v[f.key] ?? def[f.key] ?? '').join(',');

/** Habillage par thème : icône, couleur d'accent (jauge + titre + pouce). */
const GROUP_STYLE: Record<string, {
  icon: string; track: string; text: string; dot: string; ring: string; thumb: string;
  tabActive: string;
}> = {
  Structure: {
    icon: '🏗️', track: '#38bdf8', text: 'text-sky-300', dot: 'bg-sky-400',
    ring: 'border-sky-500/30 bg-sky-500/5',
    tabActive: 'text-sky-200 border-sky-400 bg-sky-500/10',
    thumb: '[&::-webkit-slider-thumb]:bg-sky-400 [&::-moz-range-thumb]:bg-sky-400',
  },
  Charley: {
    icon: '🎩', track: '#34d399', text: 'text-emerald-300', dot: 'bg-emerald-400',
    ring: 'border-emerald-500/30 bg-emerald-500/5',
    tabActive: 'text-emerald-200 border-emerald-400 bg-emerald-500/10',
    thumb: '[&::-webkit-slider-thumb]:bg-emerald-400 [&::-moz-range-thumb]:bg-emerald-400',
  },
  Ornements: {
    icon: '✨', track: '#fbbf24', text: 'text-amber-300', dot: 'bg-amber-400',
    ring: 'border-amber-500/30 bg-amber-500/5',
    tabActive: 'text-amber-200 border-amber-400 bg-amber-500/10',
    thumb: '[&::-webkit-slider-thumb]:bg-amber-400 [&::-moz-range-thumb]:bg-amber-400',
  },
  Motifs: {
    icon: '🎼', track: '#a78bfa', text: 'text-violet-300', dot: 'bg-violet-400',
    ring: 'border-violet-500/30 bg-violet-500/5',
    tabActive: 'text-violet-200 border-violet-400 bg-violet-500/10',
    thumb: '[&::-webkit-slider-thumb]:bg-violet-400 [&::-moz-range-thumb]:bg-violet-400',
  },
  Basse: {
    icon: '🎸', track: '#fb7185', text: 'text-rose-300', dot: 'bg-rose-400',
    ring: 'border-rose-500/30 bg-rose-500/5',
    tabActive: 'text-rose-200 border-rose-400 bg-rose-500/10',
    thumb: '[&::-webkit-slider-thumb]:bg-rose-400 [&::-moz-range-thumb]:bg-rose-400',
  },
  Clave: {
    icon: '🥢', track: '#fbbf24', text: 'text-amber-300', dot: 'bg-amber-400',
    ring: 'border-amber-500/30 bg-amber-500/5',
    tabActive: 'text-amber-200 border-amber-400 bg-amber-500/10',
    thumb: '[&::-webkit-slider-thumb]:bg-amber-400 [&::-moz-range-thumb]:bg-amber-400',
  },
  Batterie: {
    icon: '🥁', track: '#fb923c', text: 'text-orange-300', dot: 'bg-orange-400',
    ring: 'border-orange-500/30 bg-orange-500/5',
    tabActive: 'text-orange-200 border-orange-400 bg-orange-500/10',
    thumb: '[&::-webkit-slider-thumb]:bg-orange-400 [&::-moz-range-thumb]:bg-orange-400',
  },
  Percussions: {
    icon: '🪘', track: '#c084fc', text: 'text-purple-300', dot: 'bg-purple-400',
    ring: 'border-purple-500/30 bg-purple-500/5',
    tabActive: 'text-purple-200 border-purple-400 bg-purple-500/10',
    thumb: '[&::-webkit-slider-thumb]:bg-purple-400 [&::-moz-range-thumb]:bg-purple-400',
  },
  Montuno: {
    icon: '🎹', track: '#22d3ee', text: 'text-cyan-300', dot: 'bg-cyan-400',
    ring: 'border-cyan-500/30 bg-cyan-500/5',
    tabActive: 'text-cyan-200 border-cyan-400 bg-cyan-500/10',
    thumb: '[&::-webkit-slider-thumb]:bg-cyan-400 [&::-moz-range-thumb]:bg-cyan-400',
  },
  Ride: {
    icon: '🎩', track: '#34d399', text: 'text-emerald-300', dot: 'bg-emerald-400',
    ring: 'border-emerald-500/30 bg-emerald-500/5',
    tabActive: 'text-emerald-200 border-emerald-400 bg-emerald-500/10',
    thumb: '[&::-webkit-slider-thumb]:bg-emerald-400 [&::-moz-range-thumb]:bg-emerald-400',
  },
  Comping: {
    icon: '🎼', track: '#a78bfa', text: 'text-violet-300', dot: 'bg-violet-400',
    ring: 'border-violet-500/30 bg-violet-500/5',
    tabActive: 'text-violet-200 border-violet-400 bg-violet-500/10',
    thumb: '[&::-webkit-slider-thumb]:bg-violet-400 [&::-moz-range-thumb]:bg-violet-400',
  },
  Fûts: {
    icon: '🪘', track: '#f472b6', text: 'text-pink-300', dot: 'bg-pink-400',
    ring: 'border-pink-500/30 bg-pink-500/5',
    tabActive: 'text-pink-200 border-pink-400 bg-pink-500/10',
    thumb: '[&::-webkit-slider-thumb]:bg-pink-400 [&::-moz-range-thumb]:bg-pink-400',
  },
};

const DEFAULT_STYLE = GROUP_STYLE.Charley;

/** Affichage de la valeur (unité). */
function unitSuffix(unit?: string): string {
  if (unit === '%') return ' %';
  if (!unit) return '';
  return ` ${unit}`;
}

function ReggaeVarsPanel({
  vars, onChange, catalog, title = 'Variabilité reggae', icon = '🥁',
  footer, zone = 'reggae',
}: ReggaeVarsPanelProps) {
  const { fields: allFields, groups, presets, defaults } = catalog;
  const current = useMemo(() => sig(vars, allFields, defaults), [vars, allFields, defaults]);
  const modified = !isReggaeDefault(vars, allFields, defaults);
  const nbModified = allFields.filter(f => (vars[f.key] ?? defaults[f.key]) !== defaults[f.key]).length;
  const [tab, setTab] = useState<string>(groups[0]);

  const gs = GROUP_STYLE[tab] ?? DEFAULT_STYLE;
  const fields = allFields.filter(f => f.group === tab);

  return (
    <div data-tel-zone={zone} className="rounded-xl border border-gray-800 bg-gradient-to-b from-gray-900/80 to-gray-950/60 shadow-inner">
      {/* ── En-tête : titre + état + presets ── */}
      <div className="flex flex-wrap items-center gap-2 px-3 pt-2.5 pb-2 border-b border-gray-800/80">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-300">
          <span className="text-sm">{icon}</span> {title}
        </span>
        {modified ? (
          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
            {nbModified} modifié{nbModified > 1 ? 's' : ''}
          </span>
        ) : (
          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-gray-800 text-gray-500 border border-gray-700">
            historique
          </span>
        )}

        <div className="ml-auto flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-gray-700/80 bg-black/30 p-0.5">
            {presets.map(p => {
              const active = sig(p.vars, allFields, defaults) === current;
              return (
                <button
                  key={p.key}
                  onClick={() => onChange({ ...p.vars })}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-emerald-500 text-gray-900 shadow-sm'
                      : 'text-gray-300 hover:text-white hover:bg-gray-700/50'
                  }`}
                  title={`Preset ${p.label}`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          {modified && (
            <button
              onClick={() => onChange({ ...defaults })}
              className="px-2 py-1 rounded-md text-[11px] border border-amber-700/50 bg-amber-900/20 text-amber-200 hover:border-amber-500 hover:bg-amber-900/40 transition-colors"
              title="Tout revenir aux valeurs historiques"
            >
              ↺ Réinitialiser
            </button>
          )}
        </div>
      </div>

      {/* ── Onglets par thème ── */}
      <div className="flex flex-wrap items-end gap-1 px-2.5 pt-2 border-b border-gray-800/80">
        {groups.map(group => {
          const g2 = GROUP_STYLE[group] ?? DEFAULT_STYLE;
          const active = tab === group;
          const gmod = allFields.filter(f => f.group === group && (vars[f.key] ?? defaults[f.key]) !== defaults[f.key]).length;
          return (
            <button
              key={group}
              onClick={() => setTab(group)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 -mb-px rounded-t-lg text-[11px] font-medium border-b-2 transition-colors ${
                active ? g2.tabActive : 'text-gray-400 border-transparent hover:text-gray-200 hover:bg-gray-800/30'
              }`}
              title={`${group}${gmod > 0 ? ` — ${gmod} réglage(s) modifié(s)` : ''}`}
            >
              <span>{g2.icon}</span>
              {group}
              {gmod > 0 && <span className={`w-1.5 h-1.5 rounded-full ${g2.dot}`} />}
            </button>
          );
        })}
      </div>

      {/* ── Contenu de l'onglet actif ── */}
      <div className={`border-x border-b ${gs.ring} rounded-b-lg rounded-tr-lg px-3 py-2.5`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-2.5">
          {fields.map(f => {
            const val = vars[f.key] ?? defaults[f.key];
            const def = defaults[f.key];
            const mod = val !== def;
            const pct = ((val - f.min) / (f.max - f.min)) * 100;
            const pctDef = ((def - f.min) / (f.max - f.min)) * 100;
            return (
              <label key={f.key} className="block min-w-0" title={f.hint || f.label}>
                <div className="flex items-center justify-between gap-1.5 mb-0.5">
                  <span className={`text-[11px] truncate ${mod ? 'text-amber-300' : 'text-gray-400'}`}>
                    {f.label}
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    {mod && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          onChange({ ...vars, [f.key]: def });
                        }}
                        className="text-[10px] text-amber-400/70 hover:text-amber-200 leading-none"
                        title={`Valeur par défaut : ${def}${unitSuffix(f.unit)}`}
                      >
                        ↺
                      </button>
                    )}
                    <span className="text-[11px] tabular-nums font-semibold text-gray-200 min-w-[2.4rem] text-right">
                      {val}
                      <span className="text-gray-500 font-normal">{unitSuffix(f.unit)}</span>
                    </span>
                  </span>
                </div>
                <div className="relative h-3.5 flex items-center">
                  <input
                    type="range"
                    min={f.min}
                    max={f.max}
                    step={f.step ?? 1}
                    value={val}
                    onChange={(e) => onChange({ ...vars, [f.key]: Number(e.target.value) })}
                    aria-label={f.label}
                    className={`w-full h-1.5 appearance-none rounded-full cursor-pointer
                      [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                      [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-gray-950
                      [&::-webkit-slider-thumb]:shadow-[0_0_0_2px_rgba(255,255,255,0.12)]
                      [&::-webkit-slider-thumb]:transition-transform hover:[&::-webkit-slider-thumb]:scale-110
                      [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:rounded-full
                      [&::-moz-range-thumb]:border [&::-moz-range-thumb]:border-gray-950 ${gs.thumb}`}
                    style={{
                      background: `linear-gradient(to right, ${gs.track} 0%, ${gs.track} ${pct}%, var(--c-raise) ${pct}%, var(--c-raise) 100%)`,
                    }}
                  />
                  {/* Repère de la valeur PAR DÉFAUT (historique). */}
                  <span
                    className="absolute top-1/2 -translate-y-1/2 w-px h-2.5 bg-gray-500/70 pointer-events-none"
                    style={{ left: `calc(${pctDef}% - 0.5px)` }}
                    title={`Défaut : ${def}`}
                  />
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* ── Pied : rappel ── */}
      <p className="text-[10px] text-gray-500 px-3 py-2 leading-snug">
        {footer ?? (
          <>
            Le socle one-drop et les repères de phrase restent invariants : ces réglages ne changent que la
            <b className="text-gray-400"> densité </b>et la<b className="text-gray-400"> couleur </b>du jeu.
            Le repère gris sur chaque jauge indique la valeur historique · <b className="text-gray-400">↺</b> remet un réglage seul.
            Modifier relance la génération.
          </>
        )}
      </p>
    </div>
  );
}

export default ReggaeVarsPanel;
