/**
 * Tests de la logique pure de la grille texte (drag & drop, reconstruction).
 * Couvre la feature « Drag & drop de la grille » et la reconstruction de
 * l'input après réordonnancement.
 */
import { reorganizeStructure } from './structureFormat';
import { describe, expect, it } from 'vitest';
import { inputFromChords, inputSegments, moveChord, moveRange, structuredInputFromChords } from './grilleInput';
import type { ChordData } from '../types/chord';
import { parseGrille } from '../types/chord';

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

// ─── Reconstruction structurée (préserve balises & lignes — 08/09) ──────

describe('inputSegments — découpage du champ d’édition', () => {
  it('identifie les lignes d’accords, leurs blocs (occurrence) et capacités', () => {
    const segs = inputSegments('<Couplet>\n4:C 2:Gx2\n</Couplet>\n<Couplet>\n4:F\n</Couplet>\n4:Am');
    const chords = segs.filter(s => s.kind === 'chords');
    // Couplet 1 (capacité 1 + 2), Couplet 2 (1), plage hors balise (1)
    expect(chords.map(s => s.capacity)).toEqual([3, 1, 1]);
    expect(chords[0].block).not.toBe(chords[1].block); // Couplet 1 ≠ Couplet 2
    expect(chords[1].block).not.toBe(chords[2].block); // Couplet ≠ hors balise
  });

  it('les lignes de balises / commentaires / vides sont « raw »', () => {
    const segs = inputSegments('<Refrain>\n** paroles\n\n4:G\n</Refrain>');
    expect(segs.filter(s => s.kind === 'raw')).toHaveLength(4);
    expect(segs.filter(s => s.kind === 'chords')).toHaveLength(1);
  });

  it('balises COMPOSÉES (<NO SKANK>, <NAPPES PAD>) : lignes raw + indices cohérents', () => {
    const input = '<NO SKANK>\n4:C 4:G\n</NO SKANK>\n<NAPPES PAD>\n4:Am\n</NAPPES PAD>';
    const segs = inputSegments(input);
    // Les 4 lignes de balise sont « raw » (JAMAIS comptées comme accords).
    expect(segs.filter(s => s.kind === 'raw')).toHaveLength(4);
    const chords = segs.filter(s => s.kind === 'chords');
    expect(chords.map(s => s.capacity)).toEqual([2, 1]);
    // Blocs distincts : NO SKANK ≠ NAPPES PAD.
    expect(chords[0].block).not.toBe(chords[1].block);
    // Invariant : total des capacités = nombre d'accords de parseGrille.
    expect(chords.reduce((n, s) => n + (s.capacity ?? 0), 0)).toBe(parseGrille(input).chords.length);
  });
});

describe('structuredInputFromChords — préserve la structure', () => {
  // parseGrille réel, fidèle au comportement de l'appli
  const grille = (input: string) => parseGrille(input).chords;

  it('réordonner DANS une section conserve balises et lignes', () => {
    const prev = '4:C 4:G 4:Am 4:F';
    const chords = grille(prev);
    const next = moveChord(chords, 0, 2); // C → après Am
    const out = structuredInputFromChords(prev, chords, next);
    expect(out).toBe('4:G 4:Am 4:C 4:F');
    expect(grille(out).map(c => c.chiffrage)).toEqual(['G', 'Am', 'C', 'F']);
  });

  it('réordonner dans une section balisée conserve les balises', () => {
    const prev = '<Couplet>\n4:C 4:G 4:Am\n</Couplet>';
    const chords = grille(prev);
    const next = moveChord(chords, 0, 2);
    const out = structuredInputFromChords(prev, chords, next);
    expect(out).toBe('<Couplet>\n4:G 4:Am 4:C\n</Couplet>');
  });

  it('supprimer un accord retire le bon token, sans toucher aux autres blocs de même tag', () => {
    const prev = '<Couplet>\n4:C\n</Couplet>\n<Couplet>\n4:F 4:G\n</Couplet>';
    const chords = grille(prev);
    const next = chords.filter((_, i) => i !== 0); // supprime le C du Couplet 1
    const out = structuredInputFromChords(prev, chords, next);
    expect(out).toBe('<Couplet>\n</Couplet>\n<Couplet>\n4:F 4:G\n</Couplet>');
    expect(grille(out).map(c => c.chiffrage)).toEqual(['F', 'G']);
  });

  it('supprimer dans le 2e bloc de même tag ne touche pas au 1er', () => {
    const prev = '<Couplet>\n4:C 4:G\n</Couplet>\n<Couplet>\n4:F 4:Dm\n</Couplet>';
    const chords = grille(prev);
    const next = chords.filter((_, i) => i !== 2); // supprime le F du Couplet 2
    const out = structuredInputFromChords(prev, chords, next);
    expect(out).toBe('<Couplet>\n4:C 4:G\n</Couplet>\n<Couplet>\n4:Dm\n</Couplet>');
  });

  it('plusieurs lignes d’une même section : capacités respectées, lignes vidées omises', () => {
    const prev = '<Couplet>\n4:C 4:G\n4:Am 4:F\n</Couplet>';
    const chords = grille(prev);
    const next = chords.filter((_, i) => i !== 2); // retire Am
    const out = structuredInputFromChords(prev, chords, next);
    expect(out).toBe('<Couplet>\n4:C 4:G\n4:F\n</Couplet>');
  });

  it('commentaires et lignes de structure voisines sont conservés', () => {
    const prev = '<Intro>\n** lead\n4:C\n</Intro>\n<Refrain>\n** refrain\n4:F 4:G\n</Refrain>';
    const chords = grille(prev);
    const next = chords.filter((_, i) => i !== 1); // retire F
    const out = structuredInputFromChords(prev, chords, next);
    expect(out).toBe('<Intro>\n** lead\n4:C\n</Intro>\n<Refrain>\n** refrain\n4:G\n</Refrain>');
  });

  it('modifier un accord (objet neuf) conserve sa position et sa section', () => {
    const prev = '<Refrain>\n4:C 4:G\n</Refrain>\n4:Am';
    const chords = grille(prev);
    const next = [...chords];
    next[0] = { ...next[0], chiffrage: 'Cmaj7' }; // objet neuf (édition)
    const out = structuredInputFromChords(prev, chords, next);
    expect(out).toBe('<Refrain>\n4:Cmaj7 4:G\n</Refrain>\n4:Am');
    expect(grille(out).map(c => c.chiffrage)).toEqual(['Cmaj7', 'G', 'Am']);
  });

  it('sans balise : la mise en page par lignes est préservée', () => {
    const prev = '4:C 4:G\n4:Am 4:F';
    const chords = grille(prev);
    const next = chords.filter((_, i) => i !== 1); // retire G
    const out = structuredInputFromChords(prev, chords, next);
    // Les lignes se remplissent dans l'ordre : la DERNIÈRE ligne du bloc
    // s'allège (l'ordre de lecture reste exact, aucune balise perdue).
    expect(out).toBe('4:C 4:Am\n4:F');
    expect(grille(out).map(c => c.chiffrage)).toEqual(['C', 'Am', 'F']);
  });

  it('la section vidée laisse ses balises et le reste est valide', () => {
    const prev = '<Pont>\n4:G7\n</Pont>\n<Refrain>\n4:C\n</Refrain>';
    const chords = grille(prev);
    const next = chords.filter((_, i) => i !== 0); // vide le Pont
    const out = structuredInputFromChords(prev, chords, next);
    expect(out).toBe('<Pont>\n</Pont>\n<Refrain>\n4:C\n</Refrain>');
    expect(grille(out).map(c => c.chiffrage)).toEqual(['C']);
  });
});

// ─── moveRange : déplacement d'un RUN entier (drag des capsules fusionnées) ─

describe('moveRange — déplace une plage [start, end[ avant la cible', () => {
  const items = ['A', 'B', 'C', 'D', 'E'];

  it('déplace un run vers l’arrière (cible après le run)', () => {
    expect(moveRange(items, 0, 2, 4)).toEqual(['C', 'D', 'A', 'B', 'E']);
  });

  it('déplace un run vers l’avant (cible avant le run)', () => {
    expect(moveRange(items, 3, 5, 1)).toEqual(['A', 'D', 'E', 'B', 'C']);
  });

  it('cible dans la plage ou juste après → rien ne bouge', () => {
    expect(moveRange(items, 1, 3, 2)).toBe(items); // cible dans le run
    expect(moveRange(items, 1, 3, 3)).toBe(items); // cible = fin du run
  });

  it('l’original n’est pas muté ; bornes invalides → inchangé', () => {
    const next = moveRange(items, 0, 2, 4);
    expect(next).not.toBe(items);
    expect(items).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(moveRange(items, -1, 2, 0)).toBe(items);
    expect(moveRange(items, 2, 99, 0)).toBe(items);
  });
});

describe('Citations de sections et ÉDITION (drag/✕ sur les capsules)', () => {
  const grille = (input: string) => parseGrille(input).chords;
  it('une grille NON éditée garde ses citations', () => {
    const prev = '<Couplet>\n4:C 4:G\n</Couplet>\n<Couplet/>';
    const chords = grille(prev);
    expect(chords).toHaveLength(4); // définition + citation développée
    const out = structuredInputFromChords(prev, chords, chords);
    expect(out).toBe(prev);
  });

  it('éditer la DÉFINITION : la citation est écrite en clair (contenus différents)', () => {
    const prev = '<Couplet>\n4:C 4:G\n</Couplet>\n<Couplet/>';
    const chords = grille(prev);
    const next = chords.filter((_, i) => i !== 1); // supprime le G de la définition
    const out = structuredInputFromChords(prev, chords, next);
    expect(out).toBe('<Couplet>\n4:C\n</Couplet>\n<Couplet>\n4:C 4:G\n</Couplet>');
    // Aucun accord n'est perdu ni dupliqué : 3 accords au total.
    expect(grille(out).map(c => c.chiffrage)).toEqual(['C', 'C', 'G']);
  });
});

describe('Grille finissant par une citation — bug « </PartieA/> » (14/09)', () => {
  const grille = (input: string) => parseGrille(input).chords;
  it('éditer un accord n’INSÈRE pas de fermeture parasite', () => {
    const prev = '<PartieA>\n4:C 4:G 4:Am\n</PartieA>\n<PartieA/>';
    const chords = grille(prev);
    // Édition d'un accord (comme l'appli : réécriture puis reformatage).
    // Édition des DEUX passages (définition + citation) → contenus identiques
    // → la forme condensée `<PartieA/>` est rétablie par le collapsage.
    const next = chords.map((c, i) => (i === 1 || i === 4 ? { ...c, chiffrage: 'G7' } : c));
    const out = reorganizeStructure(structuredInputFromChords(prev, chords, next));
    expect(out).not.toContain('</PartieA/>');
    expect(out).toContain('<PartieA/>');
    expect(grille(out).map(c => c.chiffrage)).toEqual(['C', 'G7', 'Am', 'C', 'G7', 'Am']);
  });

  it('éditer UNE des deux occurrences la déplie (contenus différents), sans balise parasite', () => {
    const prev = '<PartieA>\n4:C 4:G 4:Am\n</PartieA>\n<PartieA/>';
    const chords = grille(prev);
    const next = chords.map((c, i) => (i === 1 ? { ...c, chiffrage: 'G7' } : c));
    const out = reorganizeStructure(structuredInputFromChords(prev, chords, next));
    expect(out).not.toContain('</PartieA/>');
    // La 2e occurrence est écrite en clair (elle a gardé son contenu) : rien
    // n'est perdu, aucun accord dupliqué.
    expect(grille(out).map(c => c.chiffrage)).toEqual(['C', 'G7', 'Am', 'C', 'G', 'Am']);
  });

  it('supprimer un accord dans ce cas reste sain', () => {
    const prev = '<PartieA>\n4:C 4:G\n</PartieA>\n<PartieA/>';
    const chords = grille(prev);
    const next = chords.filter((_, i) => i !== 0);
    const out = reorganizeStructure(structuredInputFromChords(prev, chords, next));
    expect(out).not.toContain('</PartieA/>');
    expect(grille(out).map(c => c.chiffrage)).toEqual(['G', 'C', 'G']);
  });
});
