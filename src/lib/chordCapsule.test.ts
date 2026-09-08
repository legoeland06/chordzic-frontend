/**
 * Tests de chordCapsule — helpers d'affichage des capsules d'accords.
 * La règle Eric (08/09) : « bien faire rentrer tout l'accord dans sa
 * capsule, rien ne doit déborder » — vérifiée par calcul de largeur mono.
 */
import { describe, expect, it } from 'vitest';
import {
  CAPSULE_INNER_W,
  capsuleChordFontPx,
  capsuleFitsOneLine,
  compactDuration,
  monoTextWidth,
} from './chordCapsule';

describe('capsuleChordFontPx — police du chiffrage selon sa longueur', () => {
  it('réduit la police quand le chiffrage s’allonge', () => {
    const sizes = ['C', 'Fm', 'Cmaj7', 'Cm7add11', 'C#m7b5/Eb'].map(capsuleChordFontPx);
    for (let i = 1; i < sizes.length; i++) {
      expect(sizes[i]).toBeLessThanOrEqual(sizes[i - 1]);
    }
  });

  it('les chiffrages usuels tiennent sur UNE ligne dans la capsule', () => {
    // Largeur estimée (mono ~0.6 em/caractère) ≤ largeur intérieure.
    const samples = ['C', 'G7', 'Am', 'F#', 'Cmaj7', 'Fmaj7', 'Dm7b5', 'Cm7add11', 'Bbmaj13', 'C#m7b5/Bb'];
    for (const s of samples) {
      expect(monoTextWidth(s, capsuleChordFontPx(s)), `${s} ne doit pas déborder`).toBeLessThanOrEqual(CAPSULE_INNER_W);
      expect(capsuleFitsOneLine(s), `${s} tient sur une ligne`).toBe(true);
    }
  });

  it('les très longs chiffrages (> 10 caractères) passent en police minimale (2 lignes gérées par le composant)', () => {
    const long = 'C#m7b5/Gbadd9'; // 14 caractères — au-delà de la borne 1 ligne
    expect(capsuleChordFontPx(long)).toBe(7.5);
    // 2 lignes suffisent : largeur d'une demi-ligne ≤ largeur intérieure
    expect(monoTextWidth(long.slice(0, 7), 7.5)).toBeLessThanOrEqual(CAPSULE_INNER_W);
  });

  it('les silences (—) sont courts : grande police', () => {
    expect(capsuleChordFontPx('—')).toBeGreaterThanOrEqual(15);
  });
});

describe('compactDuration — durée en temps réels (4/noire = 1 temps)', () => {
  it('les figures standard : ronde 4 t, blanche 2 t, noire 1 t', () => {
    expect(compactDuration(1)).toBe('4 t');   // ronde
    expect(compactDuration(2)).toBe('2 t');   // blanche
    expect(compactDuration(4)).toBe('1 t');   // noire
  });

  it('les divisions : croche ½ t, double croche ¼ t, triolet ⅓ t', () => {
    expect(compactDuration(8)).toBe('½ t');
    expect(compactDuration(16)).toBe('¼ t');
    expect(compactDuration(12)).toBe('⅓ t');
    expect(compactDuration(6)).toBe('⅔ t');
    expect(compactDuration(24)).toBe('⅙ t');
  });

  it('les diviseurs sans figure (3 par mesure) : fraction mixte lisible', () => {
    expect(compactDuration(3)).toBe('1 ⅓ t');
  });
});
