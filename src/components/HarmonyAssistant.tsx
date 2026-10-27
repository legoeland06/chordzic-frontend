/**
 * HarmonyAssistant — ASSISTANT D'HARMONIE (demande Eric 15/09/2026).
 *
 * « propose les accords suivants probables (analyse de tonalité) — tu poses un
 * C, il suggère Am/F/G ».
 *
 * Affiche la tonalité détectée et 3 propositions cliquables : le clic insère
 * l'accord AU CURSEUR dans le champ d'édition (même mécanique que GraphChord et
 * le LivePiano : `onInsert` → `1:<accord>`). Tout est calculé en local
 * (`lib/harmony.ts`), aucune requête.
 */
import { useEffect, useMemo, useState } from 'react';
import type { ChordData } from '../types/chord';
import { suggestNext, noteNameFor, keyUsesSharps } from '../lib/harmony';
import { MODES, modeInfo } from '../lib/modes';

interface HarmonyAssistantProps {
  chords: ChordData[];
  /** Insère l'accord proposé dans la grille (au curseur). */
  onInsert: (label: string) => void;
  /** Insère une cadence ENTIÈRE (plusieurs accords) au curseur. */
  onInsertCadence?: (text: string) => void;
  /** Nombre de propositions affichées (3 par défaut). */
  max?: number;
  /** Mode global choisi ('auto' = déduit de la tonalité). */
  mode?: string;
}

export function HarmonyAssistant({ chords, onInsert, onInsertCadence, max = 3, mode = 'auto' }: HarmonyAssistantProps) {
  const advice = useMemo(() => suggestNext(chords, { max }), [chords, max]);

  // ⚠️ HOOKS AVANT TOUT RETURN CONDITIONNEL (ordre des hooks stable) :
  // l'assistant passe de « pas de tonalité » à « tonalité détectée ».
  const eff = mode && mode !== 'auto'
    ? mode
    : (advice.key?.mode === 'mineur' ? 'aeolian' : 'ionian');
  const [cadenceMode, setCadenceMode] = useState(eff);
  useEffect(() => { setCadenceMode(eff); }, [eff]);

  if (!advice.key) {
    return (
      <div className="mt-2 px-3 py-2 rounded-lg border border-gray-800 bg-[var(--c-panel-2)]">
        <span className="text-[10.5px] text-gray-500">
          🎼 Assistant d'harmonie — entre (ou joue) des accords pour voir les suites probables.
        </span>
      </div>
    );
  }

  const uncertain = advice.key.confidence < 0.35;

  return (
    <div className="mt-2 px-3 py-2 rounded-lg border border-gray-800 bg-[var(--c-panel-2)]">
      <div className="flex flex-wrap items-center gap-2 mb-1.5">
        <span className="text-[10.5px] font-semibold text-gray-400">🎼 Harmonie</span>
        <span
          className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
            uncertain
              ? 'border-amber-600/40 text-amber-300 bg-[var(--c-amber-bg)]'
              : 'border-emerald-600/40 text-emerald-300 bg-[var(--c-emerald-bg)]'
          }`}
          title={
            uncertain
              ? 'Tonalité peu marquée : les propositions restent indicatives'
              : 'Tonalité détectée à partir des accords et de leurs durées'
          }
        >
          {advice.key.label}
          {uncertain ? ' ?' : ''}
        </span>
        {advice.lastDegree && (
          <span className="text-[10px] text-gray-600">
            dernier accord : {advice.lastDegree}
          </span>
        )}
        <span className="text-[10px] text-gray-600 ml-auto">cliquer pour insérer au curseur</span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {advice.suggestions.map(s => (
          <button
            key={s.chord}
            data-harmony-suggestion
            onClick={() => onInsert(s.chord)}
            title={`${s.why} (${s.degree})`}
            className={`flex items-baseline gap-1.5 px-2.5 py-1 rounded-md border text-[12px] font-semibold transition-colors ${
              s.borrowed
                ? 'border-amber-600/40 bg-[var(--c-amber-bg)] text-amber-200 hover:border-amber-400'
                : 'border-[var(--c-line-5)] bg-[var(--c-panel-2)] text-cyan-200 hover:border-cyan-500/60 hover:text-white'
            }`}
          >
            <span className="text-[9px] font-mono text-gray-500">{s.degree}</span>
            {s.chord}
          </button>
        ))}
      </div>

      {/* CADENCES MODALES — transposées sur la tonalité détectée. */}
      {(() => {
        const info = modeInfo(cadenceMode);
        if (!info) return null;
        const useSharps = keyUsesSharps(advice.key.tonicPc, advice.key.mode);
        const notes = (degs: number[]) => degs.map(d =>
          noteNameFor(advice.key!.tonicPc + d, useSharps)).join(' · ');
        return (
          <div className="mt-2 pt-2 border-t border-gray-800">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="text-[10px] font-semibold text-gray-400">Cadences</span>
              <select
                value={cadenceMode}
                onChange={(e) => setCadenceMode(e.target.value)}
                className="bg-[var(--c-panel-2)] text-[10px] px-1.5 py-0.5 rounded border border-[var(--c-line-5)] text-gray-200 outline-none"
                title="Mode affiché dans les cadences — le mode de la section sous le curseur est proposé par défaut"
              >
                {MODES.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <span className="text-[9px] text-gray-600">cliquer un accord pour l’insérer</span>
            </div>
            <div className="text-[9px] text-gray-500 mb-1">
              {info.characteristic.length > 0 && <>caractéristique : <span className="text-emerald-300">{notes(info.characteristic)}</span></>}
              {info.characteristic.length > 0 && info.avoid.length > 0 && ' · '}
              {info.avoid.length > 0 && <>à éviter : <span className="text-amber-300">{notes(info.avoid)}</span></>}
            </div>
            <div className="flex flex-col gap-1">
              {info.cadences.map(c => (
                <div key={c.label} className="flex flex-wrap items-center gap-1">
                  <span className="text-[9px] font-mono text-gray-500 w-28 shrink-0">{c.label}</span>
                  {c.chords.map((ch, i) => {
                    const name = noteNameFor(advice.key!.tonicPc + ch.semitone, useSharps) + ch.quality;
                    return (
                      <button
                        key={`${c.label}-${i}`}
                        onClick={() => onInsert(name)}
                        className="px-1.5 py-0.5 rounded border border-[var(--c-line-5)] bg-[var(--c-panel-2)] text-[11px] text-cyan-200 hover:border-cyan-500/60 hover:text-white"
                        title={`${ch.semitone} demi-tons · insérer ${name}`}
                      >{name}</button>
                    );
                  })}
                  {onInsertCadence && (
                    <button
                      onClick={() => onInsertCadence(
                        c.chords.map(ch =>
                          `1:${noteNameFor(advice.key!.tonicPc + ch.semitone, useSharps)}${ch.quality}`,
                        ).join(' '),
                      )}
                      className="ml-auto px-1.5 py-0.5 rounded border border-emerald-800/60 bg-emerald-950/30 text-[9.5px] text-emerald-300 hover:border-emerald-500 hover:text-white"
                      title="Insérer toute la cadence au curseur (chaque accord = 1 mesure)"
                    >⤵ Insérer</button>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export default HarmonyAssistant;
