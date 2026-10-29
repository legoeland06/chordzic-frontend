/**
 * Tests de la conversion des notes jouées → notes de piano roll.
 */
import { describe, expect, it } from 'vitest';
import { activePitchColorsAt, activePitchesAt, pitchesToPianoNotes, samePitchColors } from './pitchesToNotes';
import type { PianoNote } from './pianoRollTypes';

describe('pitchesToPianoNotes', () => {
  it('conserve l ordre d appui du pianiste (pas de tri, pas de dictionnaire)', () => {
    // G4, C4, E4 joués dans cet ordre → le tableau de sortie garde cet ordre
    const notes = pitchesToPianoNotes([67, 60, 64], 4, 4);
    expect(notes.map(n => n.pitch)).toEqual([67, 60, 64]);
  });

  it('garde les hauteurs réelles jouées (inversions comprises)', () => {
    // Inversion : E4 G4 C5 → conservée telle quelle
    const notes = pitchesToPianoNotes([64, 67, 72], 0, 4);
    expect(notes.map(n => n.pitch)).toEqual([64, 67, 72]);
  });

  it('pose toutes les notes à la position et durée demandées', () => {
    const notes = pitchesToPianoNotes([60, 64, 67], 8, 2);
    expect(notes.every(n => n.startTime === 8 && n.duration === 2)).toBe(true);
    expect(notes.every(n => n.velocity === 80)).toBe(true);
    expect(new Set(notes.map(n => n.id)).size).toBe(3); // ids uniques
  });

  it('vélocité personnalisable', () => {
    const notes = pitchesToPianoNotes([60], 0, 4, 100);
    expect(notes[0].velocity).toBe(100);
  });

  it('gère un accord avec basse grave (l ordre est celui du jeu)', () => {
    // Basse G2 puis C4 E4 G4
    const notes = pitchesToPianoNotes([43, 60, 64, 67], 0, 4);
    expect(notes.map(n => n.pitch)).toEqual([43, 60, 64, 67]);
  });

  it('gère un tableau vide', () => {
    expect(pitchesToPianoNotes([], 0, 4)).toEqual([]);
  });
});

describe('activePitchesAt (illumination de la piste jouée)', () => {
  const notes: PianoNote[] = [
    { id: 'a', startTime: 0, pitch: 60, duration: 4, velocity: 80 },
    { id: 'b', startTime: 2, pitch: 64, duration: 2, velocity: 80 },
    { id: 'c', startTime: 4, pitch: 67, duration: 4, velocity: 80 },
  ];

  it('note active dans [start, start+duration[', () => {
    expect(activePitchesAt(notes, 0)).toEqual([60]);
    expect(activePitchesAt(notes, 1.5)).toEqual([60]);
    expect(activePitchesAt(notes, 3)).toEqual([60, 64]); // chevauchement
    expect(activePitchesAt(notes, 4)).toEqual([67]); // b finie, c commence
  });

  it('aucune note active hors des plages', () => {
    expect(activePitchesAt(notes, -1)).toEqual([]);
    expect(activePitchesAt(notes, 8.5)).toEqual([]);
  });

  it('piste vide → rien', () => {
    expect(activePitchesAt([], 2)).toEqual([]);
  });
});

describe('activePitchColorsAt (illumination MULTI-PISTES du LivePiano, 29/10/2026)', () => {
  // Piste 0 (bleu) : C4 sur [0,4[ · Piste 2 (or) : E4 sur [2,6[ · Piste 3 (violet) : C4 sur [2,4[
  const src = [
    { channel: 3, color: '#c084fc', notes: [{ id: 'p3', startTime: 2, pitch: 60, duration: 2, velocity: 80 }] },
    { channel: 0, color: '#60a5fa', notes: [{ id: 'p0', startTime: 0, pitch: 60, duration: 4, velocity: 80 }] },
    { channel: 2, color: '#fbbf24', notes: [{ id: 'p2', startTime: 2, pitch: 64, duration: 4, velocity: 80 }] },
  ];

  it('une seule piste jouée -> une seule couleur', () => {
    const m = activePitchColorsAt(src, 0.5);
    expect([...m.entries()]).toEqual([[60, ['#60a5fa']]]);
  });

  it('chaque touche porte la couleur de SA piste', () => {
    const m = activePitchColorsAt(src, 2.5);
    expect(m.get(64)).toEqual(['#fbbf24']);   // piste 2 seule sur E4
    expect(m.get(60)!.length).toBe(2);        // C4 joué par pistes 0 ET 3
  });

  it('note COMMUNE -> les deux couleurs, dans l ordre des canaux (0 puis 3)', () => {
    // le tableau d'entrée est donné dans le désordre : le tri interne règle
    expect(activePitchColorsAt(src, 2.5).get(60)).toEqual(['#60a5fa', '#c084fc']);
  });

  it('couleurs identiques -> pas de doublon (deux pistes de même couleur)', () => {
    const same = [
      { channel: 0, color: '#60a5fa', notes: [{ id: 'x', startTime: 0, pitch: 67, duration: 4, velocity: 80 }] },
      { channel: 4, color: '#60a5fa', notes: [{ id: 'y', startTime: 0, pitch: 67, duration: 4, velocity: 80 }] },
    ];
    expect(activePitchColorsAt(same, 1).get(67)).toEqual(['#60a5fa']);
  });

  it('hors lecture (aucune note active) -> carte vide', () => {
    expect(activePitchColorsAt(src, 99).size).toBe(0);
    expect(activePitchColorsAt([], 1).size).toBe(0);
  });
});

describe('samePitchColors (garde anti-rendu du tick playhead)', () => {
  const a = new Map<number, string[]>([[60, ['#60a5fa', '#c084fc']], [64, ['#fbbf24']]]);
  const b = new Map<number, string[]>([[64, ['#fbbf24']], [60, ['#60a5fa', '#c084fc']]]);
  const c = new Map<number, string[]>([[60, ['#60a5fa']], [64, ['#fbbf24']]]);

  it('mêmes contenus (ordre d insertion différent) -> vrai', () => {
    expect(samePitchColors(a, b)).toBe(true);
  });

  it('une couleur en moins sur une note commune -> faux', () => {
    expect(samePitchColors(a, c)).toBe(false);
  });

  it('la même référence -> vrai, deux cartes vides -> vrai', () => {
    expect(samePitchColors(a, a)).toBe(true);
    expect(samePitchColors(new Map(), new Map())).toBe(true);
  });
});
