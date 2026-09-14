/**
 * ReggaeVarsPanel — UX de réglage de la VARIABILITÉ du style reggae
 * (demande Eric 14/09/2026).
 *
 * Regroupe les 15 paramètres exposés par le serveur (`reggae::ReggaeVars`)
 * en sections lisibles, avec des PRESETS (Sobre / Historique / Varié / Max)
 * et un indicateur « modifié ». Les valeurs par défaut = comportement
 * historique (alignées sur le serveur via GET /reggae-vars).
 */
import { useMemo } from 'react';
import {
  REGGAE_FIELDS, REGGAE_GROUPS, REGGAE_PRESETS, REGGAE_DEFAULTS,
  isReggaeDefault, type ReggaeVarsVals,
} from '../lib/reggaeVars';

interface ReggaeVarsPanelProps {
  vars: ReggaeVarsVals;
  onChange: (v: ReggaeVarsVals) => void;
}

/** Signature de comparaison d'un jeu de variables. */
const sig = (v: ReggaeVarsVals) => REGGAE_FIELDS.map(f => v[f.key]).join(',');

function ReggaeVarsPanel({ vars, onChange }: ReggaeVarsPanelProps) {
  const current = useMemo(() => sig(vars), [vars]);
  const modified = !isReggaeDefault(vars);

  return (
    <div className="bg-gray-900/60 rounded-lg border border-gray-800/80 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="text-[10px] uppercase tracking-wider text-gray-500">🥁 Variabilité reggae</span>
        {REGGAE_PRESETS.map(p => {
          const active = sig(p.vars) === current;
          return (
            <button
              key={p.key}
              onClick={() => onChange({ ...p.vars })}
              className={`px-2 py-0.5 rounded text-xs border transition-colors ${
                active
                  ? 'bg-emerald-900/50 border-emerald-500/60 text-emerald-200'
                  : 'bg-gray-800/60 border-gray-700 text-gray-300 hover:border-gray-500 hover:text-white'
              }`}
              title={`Preset ${p.label}`}
            >
              {p.label}
            </button>
          );
        })}
        {modified && (
          <button
            onClick={() => onChange({ ...REGGAE_DEFAULTS })}
            className="px-2 py-0.5 rounded text-xs border border-amber-700/60 bg-amber-900/30 text-amber-200 hover:border-amber-500"
            title="Revenir aux valeurs historiques"
          >
            ↺ Réinitialiser
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
        {REGGAE_GROUPS.map(group => (
          <div key={group} className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-gray-500 mb-1">{group}</div>
            <div className="space-y-1.5">
              {REGGAE_FIELDS.filter(f => f.group === group).map(f => {
                const val = vars[f.key];
                const mod = val !== REGGAE_DEFAULTS[f.key];
                return (
                  <label key={f.key} className="block" title={f.hint || f.label}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[11px] truncate ${mod ? 'text-amber-300' : 'text-gray-400'}`}>
                        {f.label}
                      </span>
                      <span className="text-[11px] tabular-nums text-gray-300 shrink-0">
                        {val}<span className="text-gray-500">{f.unit === '%' ? ' %' : f.unit === 'var.' ? '' : f.unit ? ` ${f.unit}` : ''}</span>
                      </span>
                    </div>
                    <input
                      type="range"
                      min={f.min}
                      max={f.max}
                      step={1}
                      value={val}
                      onChange={(e) => onChange({ ...vars, [f.key]: Number(e.target.value) })}
                      className="w-full h-1 accent-emerald-500 cursor-pointer"
                      aria-label={f.label}
                    />
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <p className="text-[10px] text-gray-500 mt-2">
        Le socle one-drop et les repères de phrase restent invariants : ces réglages ne
        changent que la DENSITÉ et la COULEUR du jeu. Modifier relance la génération.
      </p>
    </div>
  );
}

export default ReggaeVarsPanel;
