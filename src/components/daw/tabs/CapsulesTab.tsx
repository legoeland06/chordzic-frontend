/**
 * Onglet 🧱 Accords (capsules) du panneau supérieur (DawView).
 * Extrait le 15/11/2026, sans changement de comportement.
 */
import React from 'react';
import CollapsiblePanel from '../../CollapsiblePanel';
import ChordGrid from '../../ChordGrid';
import type { ChordData } from '../../../types/chord';
import type { PlayState } from '../dawTypes';

export interface CapsulesTabProps {
  chords: ChordData[];
  input: string;
  navChordIdx: number;
  playState: PlayState;
  dragIdx: number | null;
  tempo: number;
  onClickChord: (c: ChordData, beats: number) => void;
  onDragStart: (idx: number) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (idx: number) => void;
  onDragEnd: () => void;
  onDeleteRun: (indices: number[]) => void;
  setChordGridOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export default function CapsulesTab({
  chords, input, navChordIdx, playState, dragIdx, tempo,
  onClickChord, onDragStart, onDragOver, onDrop, onDragEnd, onDeleteRun,
  setChordGridOpen,
}: CapsulesTabProps) {
  return (
        <div className="p-1"><>
{/* 🧱 Grille d'accords en capsules — accessible aussi en mode Navig. */}
        <CollapsiblePanel
          title="🧱 Accords (capsules)"
          open={true}
          onToggle={() => setChordGridOpen(v => !v)}
        >
          <ChordGrid
            chords={chords} input={input} highlighted={navChordIdx} playing={playState === 'playing'}
            dragIdx={dragIdx} tempo={tempo}
            onClickChord={onClickChord} onDragStart={onDragStart} onDragOver={onDragOver}
            onDrop={onDrop} onDragEnd={onDragEnd} onDeleteRun={onDeleteRun}
          />
        </CollapsiblePanel>
        </></div>
  );
}
