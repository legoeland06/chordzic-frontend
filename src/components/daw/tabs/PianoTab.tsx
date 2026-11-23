/**
 * Onglet 🎹 Piano du panneau supérieur (DawView) — reconnaissance d'accords,
 * illumination multi-pistes. Extrait le 15/11/2026, sans changement.
 */
import React from 'react';
import PianoLivePanel from '../../PianoLivePanel';
import type { RecognizedChord } from '../../../lib/chordRecognition';
import type { LiveInstrumentState } from '../../../lib/liveInstrument';
import type { PianoNote } from '../../../lib/pianoRollTypes';
import type { PitchColorSource } from '../../../lib/pitchesToNotes';
import type { PlayState } from '../dawTypes';

export interface PianoTabProps {
  handlePianoInsert: (chord: RecognizedChord, pitches: number[]) => void;
  onGridInsert?: (chord: { label: string }) => void;
  targetTrackLabel: string | null;
  trackNotes: PianoNote[];
  pianoTrackSources: PitchColorSource[];
  illumOn: boolean;
  toggleIllum: () => void;
  navigPlayNote: (pitch: number, on: boolean) => void;
  onPreviewChord?: (label: string, measures?: number) => void;
  onPreviewStopChord?: () => void;
  live: LiveInstrumentState;
  setShowInstruments: React.Dispatch<React.SetStateAction<boolean>>;
  liveBusy: boolean;
  liveError: string | null;
  playState: PlayState;
}

export default function PianoTab({
  handlePianoInsert, onGridInsert, targetTrackLabel, trackNotes, pianoTrackSources,
  illumOn, toggleIllum, navigPlayNote, onPreviewChord, onPreviewStopChord,
  live, setShowInstruments, liveBusy, liveError, playState,
}: PianoTabProps) {
  return (
          <PianoLivePanel
            onInsert={handlePianoInsert}
            onInsertGrid={onGridInsert}
            targetTrackLabel={targetTrackLabel}
            trackNotes={trackNotes}
            trackSources={pianoTrackSources}
            illuminationEnabled={illumOn}
            onToggleIllumination={toggleIllum}
            onPlayNote={navigPlayNote}
            onPreviewChord={onPreviewChord}
            onPreviewStopChord={onPreviewStopChord}
            live={live}
            onOpenInstruments={() => setShowInstruments(true)}
            liveBusy={liveBusy}
            liveError={liveError}
            playing={playState === 'playing'}
          />
  );
}
