/**
 * modes.ts — CADENCES MODALES (26/10/2026).
 *
 * Données d'AIDE À LA COMPOSITION : pour chaque mode, quelques cadences
 * caractéristiques exprimées en (demi-tons depuis la tonique, qualité).
 * L'assistant d'harmonie les transpose sur la tonalité détectée ; le clic
 * insère l'accord au curseur. Les gammes/notes caractéristiques sont aussi
 * décrites dans le moteur (source de vérité pour la génération).
 */
export interface ModalChord { semitone: number; quality: string }
export interface ModalCadence { label: string; chords: ModalChord[] }
export interface ModeInfo {
  id: string;
  label: string;
  characteristic: number[];
  avoid: number[];
  cadences: ModalCadence[];
}

const C = (semitone: number, quality = ''): ModalChord => ({ semitone, quality });

export const MODES: ModeInfo[] = [
  { id: 'ionian', label: 'Ionien', characteristic: [4, 11], avoid: [],
    cadences: [
      { label: 'I–IV–V–I', chords: [C(0), C(5), C(7, '7'), C(0)] },
      { label: 'I–vi–IV–V', chords: [C(0), C(9, 'm'), C(5), C(7, '7')] },
      { label: 'ii–V–I', chords: [C(2, 'm'), C(7, '7'), C(0)] },
    ] },
  { id: 'dorian', label: 'Dorien', characteristic: [9], avoid: [11],
    cadences: [
      { label: 'i–IV', chords: [C(0, 'm'), C(5)] },
      { label: 'i–ii', chords: [C(0, 'm'), C(2, 'm')] },
      { label: 'i–bVII–IV', chords: [C(0, 'm'), C(10), C(5)] },
    ] },
  { id: 'phrygian', label: 'Phrygien', characteristic: [1], avoid: [9],
    cadences: [
      { label: 'i–bII', chords: [C(0, 'm'), C(1)] },
      { label: 'i–bVII–bVI–bVII', chords: [C(0, 'm'), C(10), C(8), C(10)] },
      { label: 'i–iv–bII', chords: [C(0, 'm'), C(5, 'm'), C(1)] },
    ] },
  { id: 'lydian', label: 'Lydien', characteristic: [6], avoid: [5],
    cadences: [
      { label: 'I–II', chords: [C(0), C(2)] },
      { label: 'I–#iv°', chords: [C(0), C(6, 'dim')] },
      { label: 'I–II–I', chords: [C(0), C(2), C(0)] },
    ] },
  { id: 'mixolydian', label: 'Mixolydien', characteristic: [10], avoid: [11],
    cadences: [
      { label: 'I–bVII–I', chords: [C(0), C(10), C(0)] },
      { label: 'I–IV–bVII–I', chords: [C(0), C(5), C(10), C(0)] },
      { label: 'I–v–bVII', chords: [C(0), C(7, 'm'), C(10)] },
    ] },
  { id: 'aeolian', label: 'Éolien', characteristic: [8], avoid: [9],
    cadences: [
      { label: 'i–bVI–bVII–i', chords: [C(0, 'm'), C(8), C(10), C(0, 'm')] },
      { label: 'i–iv–v', chords: [C(0, 'm'), C(5, 'm'), C(7, 'm')] },
      { label: 'i–bIII–bVII–iv', chords: [C(0, 'm'), C(3), C(10), C(5, 'm')] },
    ] },
  { id: 'locrian', label: 'Locrien', characteristic: [6], avoid: [7],
    cadences: [
      { label: 'i°–bII', chords: [C(0, 'm7b5'), C(1)] },
      { label: 'i°–bVII', chords: [C(0, 'm7b5'), C(10)] },
      { label: 'i°–bVI–bVII', chords: [C(0, 'm7b5'), C(8), C(10)] },
    ] },
];

export function modeInfo(id: string | null | undefined): ModeInfo | null {
  return MODES.find(m => m.id === id) ?? null;
}
