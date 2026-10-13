import { describe, expect, it } from 'vitest';
import { applyTransposeToNotes, clampPitch, shiftNotes } from './transpose';
import type { PianoNote } from './pianoRollTypes';

function note(pitch: number, id = `n${pitch}`): PianoNote {
  return { id, startTime: 0, pitch, duration: 1, velocity: 100 };
}

describe('transpose — shiftNotes / clampPitch', () => {
  it('clampPitch borne 0..127 et arrondit', () => {
    expect(clampPitch(-5)).toBe(0);
    expect(clampPitch(200)).toBe(127);
    expect(clampPitch(60.4)).toBe(60);
    expect(clampPitch(60.6)).toBe(61);
  });

  it('décale toutes les notes du delta (le Piano Roll « bouge »)', () => {
    const out = shiftNotes([note(60), note(64), note(67)], 12);
    expect(out.map(n => n.pitch)).toEqual([72, 76, 79]);
  });

  it('décale vers le bas (delta négatif)', () => {
    expect(shiftNotes([note(60), note(48)], -12).map(n => n.pitch)).toEqual([48, 36]);
  });

  it('borne les hauteurs à 0 et 127', () => {
    expect(shiftNotes([note(10), note(120)], -36).map(n => n.pitch)).toEqual([0, 84]);
    expect(shiftNotes([note(120), note(60)], 36).map(n => n.pitch)).toEqual([127, 96]);
  });

  it('conserve les autres champs et retourne de NOUVELLES références', () => {
    const src = [{ ...note(60), id: 'x', startTime: 2, duration: 3, velocity: 111 }];
    const out = shiftNotes(src, 5);
    expect(out[0]).toEqual({ ...src[0], pitch: 65 });
    expect(out[0]).not.toBe(src[0]);
  });

  it('delta = 0 ou liste vide → MÊME référence (pas de re-render inutile)', () => {
    const src = [note(60)];
    expect(shiftNotes(src, 0)).toBe(src);
    expect(shiftNotes([], 12)).toEqual([]);
  });
});

describe('transpose — applyTransposeToNotes (canal → notes)', () => {
  it('décale UNIQUEMENT le canal visé', () => {
    const notes = { 0: [note(60)], 2: [note(40)] };
    const out = applyTransposeToNotes(notes, 0, 12);
    expect(out[0][0].pitch).toBe(72);
    expect(out[2][0].pitch).toBe(40); // autre canal intact
    expect(out[2]).toBe(notes[2]);    // même référence
  });

  it('delta nul / canal absent / canal vide → MÊME dict (pas de re-render)', () => {
    const notes = { 0: [note(60)], 9: [] as PianoNote[] };
    expect(applyTransposeToNotes(notes, 0, 0)).toBe(notes);
    expect(applyTransposeToNotes(notes, 3, 12)).toBe(notes);
    expect(applyTransposeToNotes(notes, 9, 12)).toBe(notes);
  });
});
