/**
 * Lecture MIDI GLOBALE du transport (bouton ▶ MIDI, raccourci Shift+Espace) :
 * état, démarrage/arrêt, bascule et suivi de la tête de lecture PAR INTERVALLE
 * (50 ms) — la tête wrappe dans l'intervalle de boucle [L, R[ exactement comme
 * le backend (`navig-play-midi` boucle [L, R[), et la fin de morceau borne la
 * fin de boucle (un locator droit au-delà de la dernière mesure n'empêche plus
 * le wrap).
 *
 * ⚠️ En BOUCLE, on ne rappelle PAS `stopMidi()` à la fin du passage (ça tuait
 * la boucle au 1er tour) : la tête repart au locator gauche, la lecture continue.
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — logique inchangée.
 */
import { beatAt } from '../../lib/tempoMap';
import { useCallback, useRef, useState } from 'react';

import { computeStartBeats } from '../../lib/navPosition';
import type { AudioEngine } from '../../lib/audioEngine';
import { API_BASE } from './dawLayout';
import type { PlayState } from './dawTypes';

export interface MidiTransportDeps {
  engine: AudioEngine;
  playState: PlayState;
  setPlayState: (s: PlayState) => void;
  setLevels: (levels: Record<number, number>) => void;
  onPlayMidiAll: (startAtBeats?: number, excludeChannel?: number, recAfterBeats?: number) => Promise<boolean>;
  getPlayheadPosition: () => number;
  setPlayheadPosition: (beats: number) => void;
  tempo: number;
  totalBeats: number;
  loopOn: boolean;
  locL: number;
  locR: number;
}

export function useMidiTransport(deps: MidiTransportDeps) {
  const {
    engine, playState, setPlayState, setLevels, onPlayMidiAll,
    getPlayheadPosition, setPlayheadPosition, tempo, totalBeats, loopOn, locL, locR,
  } = deps;
  const [midiPlaying, setMidiPlaying] = useState(false);
  const midiTimerRef = useRef<number | null>(null);
  const midiStartRef = useRef(0);
  const midiFromRef = useRef(0);
  const stopMidi = useCallback(async () => {
    setMidiPlaying(false);
    if (midiTimerRef.current !== null) {
      clearInterval(midiTimerRef.current);
      midiTimerRef.current = null;
    }
    try { await fetch(`${API_BASE}/navig-stop-midi`, { method: 'POST' }); } catch { /* ignore */ }
    engine.stopAudioClipsNow();
  }, [engine]);
  const startMidi = useCallback((fromBeats = 0, excludeChannel?: number, recAfterBeats?: number): Promise<boolean> => {
    // Toggle exclusif : la lecture MIDI remplace la lecture WAV (sinon le
    // WAV — et son clic mixé — continue de tourner par-dessus le MIDI).
    if (playState === 'playing') {
      engine.stop();
      setPlayState('idle');
      setLevels({});
    }
    const result = onPlayMidiAll(fromBeats, excludeChannel, recAfterBeats);
    setMidiPlaying(true);
    midiStartRef.current = performance.now();
    midiFromRef.current = fromBeats;
    setPlayheadPosition(fromBeats);
    if (midiTimerRef.current !== null) clearInterval(midiTimerRef.current);
    midiTimerRef.current = window.setInterval(() => {
      const elapsedSec = (performance.now() - midiStartRef.current) / 1000;
      // CARTE DES TEMPI : conversion secondes → beats par morceaux (carte
      // vide ⇒ linéaire, comportement identique à avant).
      const map = (engine as unknown as { getTempoMap?: () => { beat: number; bpm: number }[] })
        .getTempoMap?.() ?? [];
      const beats = beatAt(elapsedSec, midiFromRef.current, tempo, map);
      // Intervalle de boucle (locators) : la tête wrappe dans [L, R[ —
      // même référentiel que le backend (navig-play-midi boucle [L, R[).
      const loopEnd = locR > locL ? locR : totalBeats;
      const loopStart = locR > locL ? locL : 0;
      if (beats >= loopEnd) {
        if (loopOn) {
          // BOUCLE (repeat) : la tête repart au début de l'intervalle et la
          // lecture CONTINUE — le backend boucle déjà ; NE PAS appeler
          // stopMidi() ici (ça tuait la boucle à la fin du 1er passage).
          setPlayheadPosition(loopStart + ((beats - loopStart) % (loopEnd - loopStart)));
          return;
        }
        setPlayheadPosition(totalBeats);
        stopMidi();
        return;
      }
      setPlayheadPosition(beats);
    }, 50);
    return result;
  }, [onPlayMidiAll, tempo, totalBeats, stopMidi, engine, playState, loopOn, locL, locR, setLevels, setPlayState, setPlayheadPosition]);
  /** Bascule la lecture MIDI globale (bouton ▶ MIDI et raccourci
   * Shift+Espace du PianoRoll) : démarre à la position courante (respectant
   * la boucle) ou arrête si elle tourne déjà. */
  const toggleMidiPlay = useCallback(() => {
    if (midiPlaying) stopMidi();
    else startMidi(computeStartBeats(loopOn, locL, locR, getPlayheadPosition()));
  }, [midiPlaying, stopMidi, startMidi, loopOn, locL, locR, getPlayheadPosition]);

  return { midiPlaying, setMidiPlaying, startMidi, stopMidi, toggleMidiPlay };
}
