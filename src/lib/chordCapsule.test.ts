/**
 * Tests de chordCapsule — helpers d'affichage des capsules d'accords.
 * La règle Eric (08/09) : « bien faire rentrer tout l'accord dans sa
 * capsule, rien ne doit déborder » — vérifiée par calcul de largeur mono.
 */
import { describe, expect, it } from 'vitest';
import {
  CAPSULE_INNER_W,
  PX_PER_BEAT,
  SILENCE_MIN_W,
  capsuleChordFontPx,
  capsuleFitsOneLine,
  capsuleWidthPx,
  compactBeats,
  compactDuration,
  monoTextWidth,
  runBeats,
  runBounds,
  sameRun,
} from './chordCapsule';
import type { ChordData } from '../types/chord';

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

// ─── Largeurs proportionnelles à la durée + fusion des runs (08/09) ─────

describe('capsuleWidthPx — largeur ∝ durée (capsule de base = 4 temps)', () => {
  it('la capsule de base (4 temps) = 4 × PX_PER_BEAT', () => {
    expect(capsuleWidthPx(4, 'C')).toBe(4 * PX_PER_BEAT);
  });

  it('2 temps = MOITIÉ de la capsule normale ; 1 temps = quart ; 16 temps = 4×', () => {
    const base = capsuleWidthPx(4, 'C');
    expect(capsuleWidthPx(2, 'Dm')).toBe(Math.round(base / 2));   // 2:Dm
    expect(capsuleWidthPx(1, 'G')).toBe(Math.round(base / 4));    // 4:G (noire)
    expect(capsuleWidthPx(16, 'Cm7')).toBe(4 * base);             // 1:Cm7x4
  });

  it('2:Dmx2 (2×2 temps) = aussi large que la capsule normale', () => {
    expect(capsuleWidthPx(4, 'Dm')).toBe(capsuleWidthPx(4, 'C'));
  });

  it('ne descend JAMAIS sous la largeur du contenu (rien ne déborde)', () => {
    for (const [ch, beats] of [['Cm7add11', 1], ['F#m7b5/Eb', 0.5], ['C', 0.25]] as const) {
      expect(capsuleWidthPx(beats, ch)).toBeGreaterThanOrEqual(monoTextWidth(ch, capsuleChordFontPx(ch)));
    }
    // silence : proportionnel mais jamais sous le minimum de visibilité
    expect(capsuleWidthPx(2, '_')).toBe(2 * PX_PER_BEAT);
    expect(capsuleWidthPx(0.5, '_')).toBe(SILENCE_MIN_W);
  });
});

describe('runBounds / runBeats / sameRun — fusion des accords identiques', () => {
  const ch = (time: number, chiffrage: string) => ({ time, chiffrage } as ChordData);
  const seq = [ch(1, 'C'), ch(1, 'C'), ch(2, 'Dm'), ch(1, 'G'), ch(1, 'G'), ch(1, 'G')];

  it('sameRun : même chiffrage ET même durée', () => {
    expect(sameRun(ch(1, 'C'), ch(1, 'C'))).toBe(true);
    expect(sameRun(ch(1, 'C'), ch(2, 'C'))).toBe(false); // durée différente
    expect(sameRun(ch(1, 'C'), ch(1, 'Cm'))).toBe(false);
  });

  it('runBounds étend la plage des identiques consécutifs (end exclu)', () => {
    expect(runBounds(seq, 0)).toEqual({ start: 0, end: 2 }); // C×2
    expect(runBounds(seq, 1)).toEqual({ start: 0, end: 2 });
    expect(runBounds(seq, 2)).toEqual({ start: 2, end: 3 }); // Dm seul
    expect(runBounds(seq, 4)).toEqual({ start: 3, end: 6 }); // G×3
  });

  it('runBeats : durée totale = nombre × (4/time)', () => {
    expect(runBeats(1, 1)).toBe(4);   // une ronde = 4 temps
    expect(runBeats(4, 1)).toBe(16);  // 1:Cm7x4
    expect(runBeats(1, 2)).toBe(2);   // une blanche
    expect(runBeats(2, 2)).toBe(4);   // 2:Dmx2
    expect(runBeats(1, 4)).toBe(1);   // une noire
  });
});
