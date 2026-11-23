/**
 * Onglet 📝 Accords & structure du panneau supérieur (DawView).
 * Extrait le 15/11/2026, sans changement de comportement.
 */
import React from 'react';
import CollapsiblePanel from '../../CollapsiblePanel';
import AnnotationsPanel from '../../AnnotationsPanel';
import ChordInput from '../../ChordInput';
import HarmonyAssistant from '../../HarmonyAssistant';
import { reorganizeStructure } from '../../../lib/structureFormat';
import { modeAtCursor } from '../../../lib/modes';
import type { ChordData } from '../../../types/chord';

export interface StructureTabProps {
  input: string;
  onInputChange: (v: string) => void;
  chords: ChordData[];
  cursorPos: number;
  setCursorPos: (n: number) => void;
  inputCaretRef?: React.MutableRefObject<number | null>;
  inputCursorRef?: React.MutableRefObject<{ start: number; end: number }>;
  mode?: string;
  annotationsOpen: boolean;
  setAnnotationsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setChordInputOpen: React.Dispatch<React.SetStateAction<boolean>>;
  lastReorg: string | null;
  setLastReorg: React.Dispatch<React.SetStateAction<string | null>>;
  reorgMsg: string;
  setReorgMsg: (v: string) => void;
  onGridInsert?: (chord: { label: string }) => void;
  onInsertAnnotation?: (label: string) => void;
  onInsertCadence?: (text: string) => void;
}

export default function StructureTab({
  input, onInputChange, chords, cursorPos, setCursorPos,
  inputCaretRef, inputCursorRef, mode,
  annotationsOpen, setAnnotationsOpen, setChordInputOpen,
  lastReorg, setLastReorg, reorgMsg, setReorgMsg,
  onGridInsert, onInsertAnnotation, onInsertCadence,
}: StructureTabProps) {
  return (
        <div className="p-1"><>
{/* 📝 Éditeur d'accords & structure (champ texte) — aussi en Navig. */}
        <CollapsiblePanel
          title="📝 Accords & structure"
          open={true}
          onToggle={() => setChordInputOpen(v => !v)}
        >
          {/* UN SEUL PANNEAU, DEUX COLONNES (Eric 15/10/2026) : annotations à
              GAUCHE, édition à DROITE, hauteurs ÉGALES (la liste des annotations
              défile dans sa colonne) ; la TONALITÉ du morceau est le PIED du
              panneau, sur TOUTE sa largeur. Sous ~lg les colonnes s'empilent. */}
          <div className="rounded-lg border border-[var(--c-line)] bg-[var(--c-panel)]/40">
            <div className="flex flex-col lg:flex-row items-stretch">
              {/* Colonne GAUCHE — annotations du générateur (catalogue serveur,
                  insertion au curseur sous forme de paire de balises). */}
              <div className="lg:w-[36%] lg:min-w-[220px] shrink-0 min-w-0 flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r border-[var(--c-line)]">
                <AnnotationsPanel
                  open={annotationsOpen}
                  onToggle={() => setAnnotationsOpen(v => !v)}
                  onInsert={(label) => onInsertAnnotation?.(label)}
                />
              </div>
              {/* Colonne DROITE — la fenêtre d'édition des accords. */}
              <div className="flex-1 min-w-0 flex flex-col min-h-0">
                <div className="flex items-center justify-end gap-2 px-2 pt-1.5">
                  {reorgMsg && <span className="text-[10px] text-blue-300">{reorgMsg}</span>}
                  {lastReorg !== null && (
                    <button
                      onClick={() => {
                        onInputChange(lastReorg);
                        setLastReorg(null);
                        setReorgMsg('↶ Annulé');
                        window.setTimeout(() => setReorgMsg(''), 2000);
                      }}
                      data-tel="structure:undo"
                      className="px-2 py-0.5 rounded text-[11px] border border-amber-700/60 bg-amber-900/20 text-amber-200 hover:border-amber-500"
                      title="Annuler la dernière réorganisation de structure"
                    >
                      ↶ Annuler
                    </button>
                  )}
                  <button
                    onClick={() => {
                      const out = reorganizeStructure(input);
                      if (out === input) setReorgMsg('Déjà bien formée');
                      else {
                        setLastReorg(input);
                        onInputChange(out);
                        setReorgMsg('✓ Réorganisée');
                      }
                      window.setTimeout(() => setReorgMsg(''), 2500);
                    }}
                    data-tel="structure:reorg"
                    className="px-2 py-0.5 rounded text-[11px] border border-gray-700 bg-gray-800/60 text-gray-300 hover:border-gray-500 hover:text-white transition-colors"
                    title="Reformater pour la lisibilité : indentation des imbrications, fermeture explicite des annotations encadrantes et au plus 8 accords par ligne"
                  >
                    🪄 Réorganiser la structure
                  </button>
                </div>
                <div className="px-2 pb-1">
                  <ChordInput
                    input={input}
                    onChange={(v) => { setLastReorg(null); onInputChange(v); }}
                    cursorRef={inputCursorRef}
                    caretRequestRef={inputCaretRef}
                    onCursorChange={setCursorPos}
                  />
                </div>
              </div>
            </div>
            {/* PIED du panneau — tonalité du morceau + suites probables
                (Eric 15/09), sur TOUTE la largeur. */}
            <div className="border-t border-[var(--c-line)] px-2 py-1">
              <HarmonyAssistant chords={chords} onInsert={(label) => onGridInsert?.({ label })} onInsertCadence={onInsertCadence} mode={modeAtCursor(input, cursorPos, mode)} />
            </div>
          </div>
        </CollapsiblePanel>
        </></div>
  );
}
