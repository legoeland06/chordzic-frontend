/**
 * Tests de l'ASSISTANT D'HARMONIE : lecture des classes de hauteur, détection
 * de tonalité (majeur/mineur, armures), degrés, et propositions de suites
 * probables (« tu poses un C → Am / F / G »).
 */
import { describe, expect, it } from 'vitest';
import { parseGrille } from '../types/chord';
import {
  degreeOf,
  detectKey,
  diatonicChords,
  keyUsesSharps,
  noteNameFor,
  pitchClassOf,
  suggestNext,
  tonalityPayload,
} from './harmony';

/** Accords d'une grille (même parseur que l'application). */
const chords = (s: string) => parseGrille(s, 120).chords;

describe('pitchClassOf / noteNameFor', () => {
  it('lit les notes et leurs altérations', () => {
    expect(pitchClassOf('C')).toBe(0);
    expect(pitchClassOf('Bb')).toBe(10);
    expect(pitchClassOf('A#')).toBe(10);
    expect(pitchClassOf('F#')).toBe(6);
    expect(pitchClassOf('Gb')).toBe(6);
    expect(pitchClassOf('db')).toBe(1);
    expect(pitchClassOf('H')).toBeNull();
    expect(pitchClassOf('')).toBeNull();
  });

  it('écrit les noms selon l’armure', () => {
    expect(noteNameFor(10, false)).toBe('Bb');
    expect(noteNameFor(10, true)).toBe('A#');
    expect(noteNameFor(6, false)).toBe('Gb');
    expect(noteNameFor(1, true)).toBe('C#');
    expect(noteNameFor(14, false)).toBe('D'); // rebouclage
  });

  it('armures : dièses pour G/D/A/E/B/F# et leurs relatifs mineurs', () => {
    expect(keyUsesSharps(pitchClassOf('G')!, 'majeur')).toBe(true);
    expect(keyUsesSharps(pitchClassOf('E')!, 'mineur')).toBe(true);
    expect(keyUsesSharps(pitchClassOf('F')!, 'majeur')).toBe(false);
    expect(keyUsesSharps(pitchClassOf('D')!, 'mineur')).toBe(false);
    expect(keyUsesSharps(pitchClassOf('Bb')!, 'majeur')).toBe(false);
  });
});

describe('detectKey', () => {
  it('C → C majeur', () => {
    const k = detectKey(chords('1:C 1:F 1:G 1:C'));
    expect(k?.label).toBe('C majeur');
    expect(k?.confidence).toBeGreaterThan(0.5);
  });

  it('Am → A mineur (relatif déduit des accords, pas de la seule fondamentale)', () => {
    const k = detectKey(chords('1:Am 1:Dm 1:E7 1:Am'));
    expect(k?.mode).toBe('mineur');
    expect(k?.label).toBe('A mineur');
  });

  it('Fm → F mineur, écrit avec des bémols', () => {
    const k = detectKey(chords('1:Fm 1:Bbm 1:C7 1:Fm'));
    expect(k?.label).toBe('F mineur');
    expect(k?.useSharps).toBe(false);
  });

  it('Bb → Bb majeur (armure bémolisée)', () => {
    const k = detectKey(chords('1:Bb 1:Eb 1:F 1:Bb'));
    expect(k?.label).toBe('Bb majeur');
  });

  it('D → D majeur (armure diésée)', () => {
    const k = detectKey(chords('1:D 1:G 1:A 1:D'));
    expect(k?.label).toBe('D majeur');
    expect(k?.useSharps).toBe(true);
  });

  it('la DURÉE des accords compte (l’accord long pèse plus)', () => {
    const k = detectKey(chords('8:C 1:G'));
    expect(k?.label).toBe('C majeur');
  });

  it('aucun accord exploitable → null', () => {
    expect(detectKey([])).toBeNull();
    expect(detectKey(chords('1:_'))).toBeNull();
  });
});

describe('tonalityPayload', () => {
  it('transmet la tonique et le mode au serveur', () => {
    expect(tonalityPayload(chords('1:C 1:Dm 1:G7 1:C'))).toEqual({ tonic: 0, minor: false });
    expect(tonalityPayload(chords('1:Am 1:Dm 1:E7 1:Am'))).toEqual({ tonic: 9, minor: true });
    expect(tonalityPayload(chords('1:Fm 1:Bbm 1:C7 1:Fm'))).toEqual({ tonic: 5, minor: true });
  });

  it('null quand la tonalité n’est pas identifiable', () => {
    expect(tonalityPayload([])).toBeNull();
    expect(tonalityPayload(chords('1:_'))).toBeNull();
  });
});

describe('degreeOf / diatonicChords', () => {
  const C = detectKey(chords('1:C 1:F 1:G 1:C'))!;

  it('situe un accord dans la tonalité', () => {
    expect(degreeOf('Am', C)).toBe('vi');
    expect(degreeOf('G7', C)).toBe('V');
    expect(degreeOf('Dm7', C)).toBe('ii');
    expect(degreeOf('F', C)).toBe('IV');
    expect(degreeOf('C#', C)).toBeNull(); // hors gamme
  });

  it('donne les degrés de la tonalité', () => {
    expect(diatonicChords(C).map(d => d.degree)).toEqual(['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']);
    expect(diatonicChords({ mode: 'mineur' }).map(d => d.degree)).toEqual(['i', 'ii°', 'III', 'iv', 'V', 'VI', 'VII']);
  });
});

describe('suggestNext', () => {
  it('après un C, propose les suites majeures attendues (Am / F / G)', () => {
    const a = suggestNext(chords('1:C'));
    expect(a.key?.label).toBe('C majeur');
    const labels = a.suggestions.map(s => s.chord);
    expect(labels).toHaveLength(3);
    // Exactement IV, V et vi (dans l'ordre des degrés diatoniques).
    expect(new Set(labels)).toEqual(new Set(['F', 'G7', 'Am']));
    expect(a.lastDegree).toBe('I');
  });

  it('après la dominante, la tonique arrive en tête (cadence)', () => {
    const a = suggestNext(chords('1:C 1:G'));
    expect(a.lastDegree).toBe('V');
    expect(a.suggestions[0].chord).toBe('C');
    expect(a.suggestions[0].degree).toBe('I');
    // Le V n'est pas re-proposé juste après lui-même.
    expect(a.suggestions.map(s => s.degree)).not.toContain('V');
  });

  it('mineur : après E7 (V), la tonique Am en tête', () => {
    const a = suggestNext(chords('1:Am 1:Dm 1:E7'));
    expect(a.key?.mode).toBe('mineur');
    expect(a.suggestions[0].chord).toBe('Am');
    expect(a.suggestions[0].degree).toBe('i');
  });

  it('la tonique peut se répéter (I → I proposé)', () => {
    const a = suggestNext(chords('1:C 1:C'), { max: 7 });
    expect(a.suggestions.map(s => s.degree)).toContain('I');
  });

  it('emprunts au mode mineur proposés en majeur (bVII, iv)', () => {
    const a = suggestNext(chords('1:C 1:Dm 1:G7 1:C'), { max: 9, includeBorrowed: true });
    expect(a.key?.label).toBe('C majeur');
    const borrowed = a.suggestions.filter(s => s.borrowed).map(s => s.chord);
    expect(borrowed).toContain('Bb'); // bVII
    expect(borrowed).toContain('Fm'); // sous-dominante mineure
    // …et absents si on les désactive.
    const off = suggestNext(chords('1:C 1:Dm 1:G7 1:C'), { max: 9, includeBorrowed: false });
    expect(off.suggestions.some(s => s.borrowed)).toBe(false);
  });

  it('max limite le nombre de propositions', () => {
    expect(suggestNext(chords('1:C'), { max: 1 }).suggestions).toHaveLength(1);
    expect(suggestNext(chords('1:C'), { max: 5 }).suggestions).toHaveLength(5);
  });

  it('aucun accord → aucune proposition', () => {
    const a = suggestNext([]);
    expect(a.key).toBeNull();
    expect(a.suggestions).toEqual([]);
  });

  it('les propositions sont triées par score décroissant', () => {
    const a = suggestNext(chords('1:C 1:Em'), { max: 5, includeBorrowed: true });
    const scores = a.suggestions.map(s => s.score);
    expect([...scores].sort((x, y) => y - x)).toEqual(scores);
  });

  it('accord chromatique : la tonalité du contexte tient, des propositions sortent', () => {
    const a = suggestNext(chords('1:C 1:Dm 1:G7 1:C 1:C#'), { max: 3 });
    expect(a.key?.label).toBe('C majeur'); // l'accord isolé ne renverse pas la tonalité
    expect(a.suggestions.length).toBe(3);
  });
});
