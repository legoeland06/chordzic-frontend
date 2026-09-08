/**
 * Tests de la logique pure de la grille texte (drag & drop, reconstruction).
 * Couvre la feature « Drag & drop de la grille » et la reconstruction de
 * l'input après réordonnancement.
 */
import { describe, expect, it } from 'vitest';
import { inputFromChords, moveChord } from './grilleInput';
import type { ChordData } from '../types/chord';

function chord(time: number, chiffrage: string): ChordData {
  return { time, chiffrage, name: chiffrage } as ChordData;
}

describe('inputFromChords', () => {
  it('reconstruit « temps:chiffrage » séparé par des espaces', () => {
    expect(inputFromChords([chord(1, 'Fm9'), chord(1, 'Cm9'), chord(2, 'Gm7')]))
      .toBe('1:Fm9 1:Cm9 2:Gm7');
  });

  it('liste vide → chaîne vide', () => {
    expect(inputFromChords([])).toBe('');
  });
});

describe('moveChord', () => {
  const chords = [chord(1, 'A'), chord(1, 'B'), chord(1, 'C'), chord(1, 'D')];

  it('déplace un accord vers l’avant', () => {
    const next = moveChord(chords, 3, 0);
    expect(inputFromChords(next)).toBe('1:D 1:A 1:B 1:C');
  });

  it('déplace un accord vers l’arrière', () => {
    const next = moveChord(chords, 0, 2);
    expect(inputFromChords(next)).toBe('1:B 1:C 1:A 1:D');
  });

  it('l’original n’est pas muté', () => {
    moveChord(chords, 0, 3);
    expect(inputFromChords(chords)).toBe('1:A 1:B 1:C 1:D');
  });

  it('index invalides ou identiques → tableau inchangé', () => {
    expect(moveChord(chords, 0, 0)).toBe(chords);
    expect(moveChord(chords, -1, 2)).toBe(chords);
    expect(moveChord(chords, 0, 99)).toBe(chords);
  });
});

describe('moveChord appliqué aux PISTES AUDIO (drag & drop DawView, 08/09)', () => {
  const tracks = [
    { id: 'a1', name: 'Piano REC', clips: [1] },
    { id: 'a2', name: 'Voix', clips: [] },
    { id: 'a3', name: 'Batterie', clips: [2, 3] },
  ];

  it('déplace une piste audio vers le haut (avec ses clips)', () => {
    const next = moveChord(tracks, 2, 0);
    expect(next.map(t => t.id)).toEqual(['a3', 'a1', 'a2']);
    expect(next[0].clips).toEqual([2, 3]); // la piste garde son contenu
  });

  it('déplace une piste audio vers le bas', () => {
    const next = moveChord(tracks, 0, 1);
    expect(next.map(t => t.name)).toEqual(['Voix', 'Piano REC', 'Batterie']);
  });

  it('ne mute ni le tableau ni les pistes d’origine', () => {
    const next = moveChord(tracks, 0, 2);
    expect(next).not.toBe(tracks);
    expect(tracks.map(t => t.id)).toEqual(['a1', 'a2', 'a3']);
  });
});
