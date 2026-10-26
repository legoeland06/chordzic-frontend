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
import { useMemo } from 'react';
import type { ChordData } from '../types/chord';
import { suggestNext, noteNameFor, keyUsesSharps } from '../lib/harmony';
import { modeInfo } from '../lib/modes';

interface HarmonyAssistantProps {
  chords: ChordData[];
  /** Insère l'accord proposé dans la grille (au curseur). */
  onInsert: (label: string) => void;
  /** Nombre de propositions affichées (3 par défaut). */
  max?: number;
  /** Mode global choisi ('auto' = déduit de la tonalité). */
  mode?: string;
}

export function HarmonyAssistant({ chords, onInsert, max = 3, mode = 'auto' }: HarmonyAssistantProps) {
  const advice = useMemo(() => suggestNext(chords, { max }), [chords, max]);

  if (!advice.key) {
    return (
      <div className="mt-2 px-3 py-2 rounded-lg border border-gray-800 bg-[#0f1319]">
        <span className="text-[10.5px] text-gray-500">
          🎼 Assistant d'harmonie — entre (ou joue) des accords pour voir les suites probables.
        </span>
      </div>
    );
  }

  const uncertain = advice.key.confidence < 0.35;

  return (
    <div className="mt-2 px-3 py-2 rounded-lg border border-gray-800 bg-[#0f1319]">
      <div className="flex flex-wrap items-center gap-2 mb-1.5">
        <span className="text-[10.5px] font-semibold text-gray-400">🎼 Harmonie</span>
        <span
          className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
            uncertain
              ? 'border-amber-600/40 text-amber-300 bg-[#1d1a10]'
              : 'border-emerald-600/40 text-emerald-300 bg-[#101a14]'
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
                ? 'border-amber-600/40 bg-[#1d1a10] text-amber-200 hover:border-amber-400'
                : 'border-[#2a3446] bg-[#141a24] text-cyan-200 hover:border-cyan-500/60 hover:text-white'
            }`}
          >
            <span className="text-[9px] font-mono text-gray-500">{s.degree}</span>
            {s.chord}
          </button>
        ))}
      </div>

      {/* CADENCES MODALES — transposées sur la tonalité détectée. */}
      {(() => {
        const eff = mode && mode !== 'auto'
          ? mode
          : (advice.key.mode === 'mineur' ? 'aeolian' : 'ionian');
        const info = modeInfo(eff);
        if (!info) return null;
        const useSharps = keyUsesSharps(advice.key.tonicPc, advice.key.mode);
        return (
          <div className="mt-2 pt-2 border-t border-gray-800">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-semibold text-gray-400">Cadences {info.label}</span>
              <span className="text-[9px] text-gray-600">cliquer un accord pour l’insérer</span>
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
                        className="px-1.5 py-0.5 rounded border border-[#2a3446] bg-[#141a24] text-[11px] text-cyan-200 hover:border-cyan-500/60 hover:text-white"
                        title={`${ch.semitone} demi-tons · insérer ${name}`}
                      >{name}</button>
                    );
                  })}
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
