/**
 * Tests du reformatage « Réorganiser la structure ».
 */
import { describe, expect, it } from 'vitest';
import { reorganizeStructure } from './structureFormat';

describe('reorganizeStructure', () => {
  it('indente les accords dans une plage et garde la fermeture explicite', () => {
    expect(reorganizeStructure('<DRUMS ONLY>\n1:C 1:C\n1:F 1:G\n</DRUMS ONLY>'))
      .toBe('<DRUMS ONLY>\n    1:C 1:C\n    1:F 1:G\n</DRUMS ONLY>');
  });

  it('ferme une annotation encadrante laissée ouverte', () => {
    expect(reorganizeStructure('<NO DRUMS>\n1:C 1:C'))
      .toBe('<NO DRUMS>\n    1:C 1:C\n</NO DRUMS>');
  });

  it('imbrication : indentation par niveau', () => {
    expect(reorganizeStructure('<DRUMS ONLY>\n<SHOT>\n1:F\n</SHOT>\n1:G\n</DRUMS ONLY>'))
      .toBe('<DRUMS ONLY>\n    <SHOT>\n        1:F\n    </SHOT>\n    1:G\n</DRUMS ONLY>');
  });

  it('indente aussi le contenu des balises de SECTION', () => {
    expect(reorganizeStructure('<Couplet>\n1:C 1:C\n</Couplet>'))
      .toBe('<Couplet>\n    1:C 1:C\n</Couplet>');
  });

  it('préserve les annotations ponctuelles et les lignes vides superflues', () => {
    expect(reorganizeStructure('1:C\n\n\n** FILL\n1:G'))
      .toBe('1:C\n** FILL\n1:G');
  });

  it('déjà bien formé → idempotent', () => {
    const src = '<DRUMS ONLY>\n    1:C 1:C\n</DRUMS ONLY>';
    expect(reorganizeStructure(src)).toBe(src);
  });
});

describe('reorganizeStructure — lignes inline & normalisation', () => {  it('préserve les balises INLINE (<Titre>Ma chanson</Titre>)', () => {
    expect(reorganizeStructure('<Titre>Ma chanson</Titre>\n1:C'))
      .toBe('<Titre>Ma chanson</Titre>\n1:C');
  });

  it('normalise une indentation absente/incohérente dans les imbrications', () => {
    const src = '<DRUMS ONLY>\n1:C\n  <SHOT>\n1:F\n</SHOT>\n1:G\n</DRUMS ONLY>';
    expect(reorganizeStructure(src))
      .toBe('<DRUMS ONLY>\n    1:C\n    <SHOT>\n        1:F\n    </SHOT>\n    1:G\n</DRUMS ONLY>');
  });
});

describe('reorganizeStructure — AU PLUS 8 ACCORDS PAR LIGNE (règle 14/09/2026)', () => {
  it('recoupe une ligne de 9 accords en 8 + 1', () => {
    const src = '1:C 2:D 3:E 4:F 5:G 6:A 7:B 8:C 9:D';
    expect(reorganizeStructure(src)).toBe('1:C 2:D 3:E 4:F 5:G 6:A 7:B 8:C\n9:D');
  });

  it('recoupe une ligne longue en plusieurs lignes de 8, ordre préservé', () => {
    const chords = Array.from({ length: 17 }, (_, i) =>
      ['1:C', '1:Am', '1:F', '1:G', '2:Bb', '1:Dm', '4:C', '1:_'][i % 8]);
    const src = chords.join(' ');
    const out = reorganizeStructure(src).split('\n');
    expect(out).toHaveLength(3);
    expect(out[0].split(' ')).toHaveLength(8);
    expect(out[1].split(' ')).toHaveLength(8);
    expect(out[2].split(' ')).toHaveLength(1);
    // Ordre strictement conservé.
    expect(out.join(' ').split(' ')).toEqual(chords);
  });

  it('exactement 8 accords → ligne inchangée (idempotent)', () => {
    const src = '1:C 1:D 1:E 1:F 1:G 1:A 1:B 1:C';
    expect(reorganizeStructure(src)).toBe(src);
  });

  it('conserve l’indentation des lignes recoupées dans une balise', () => {
    const src = '<Couplet>\n1:C 1:D 1:E 1:F 1:G 1:A 1:B 1:C 1:D 1:E\n</Couplet>';
    expect(reorganizeStructure(src))
      .toBe('<Couplet>\n    1:C 1:D 1:E 1:F 1:G 1:A 1:B 1:C\n    1:D 1:E\n</Couplet>');
  });

  it('ne recoupe PAS une ligne de texte (> 8 mots non-accords)', () => {
    const src = 'un deux trois quatre cinq six sept huit neuf dix';
    expect(reorganizeStructure(src)).toBe(src);
  });

  it('ne recoupe PAS un commentaire (paroles **)', () => {
    const src = '** un deux trois quatre cinq six sept huit neuf';
    expect(reorganizeStructure(src)).toBe(src);
  });

  it('recoupe aussi les silences, répétitions et basses (tokens valides)', () => {
    const src = '1:C 1:_ 1:G/B 2:Fm7x4 1:C 1:_ 1:G/B 2:Fm7x4 1:C';
    expect(reorganizeStructure(src))
      .toBe('1:C 1:_ 1:G/B 2:Fm7x4 1:C 1:_ 1:G/B 2:Fm7x4\n1:C');
  });

  it('idempotent : un texte déjà recoupé ne bouge plus', () => {
    const src = '1:C 1:D 1:E 1:F 1:G 1:A 1:B 1:C\n1:D 1:E';
    expect(reorganizeStructure(src)).toBe(src);
  });
});

describe('Balises AUTO-FERMÉES (<PartieA/>) — bug « </PartieA/> » (14/09)', () => {
  it('ne génère JAMAIS de fermeture « </PartieA/> »', () => {
    const grid = '<PartieA>\n1:C 1:F\n</PartieA>\n<PartieA/>';
    const out = reorganizeStructure(grid);
    expect(out).not.toContain('</PartieA/>');
    expect(out).toContain('<PartieA/>'); // la citation est préservée
    expect(out.split('\n').filter(l => l.includes('PartieA'))).toEqual(['<PartieA>', '</PartieA>', '<PartieA/>']);
  });

  it('une grille qui FINIT par <PartieA/> reste stable au reformatage', () => {
    const grid = '<PartieA>\n1:C 1:F\n</PartieA>\n<PartieA/>';
    expect(reorganizeStructure(reorganizeStructure(grid))).toBe(reorganizeStructure(grid));
  });
});

describe('reorganizeStructure — <TEMPO> est AUTONOME (aucune fermeture)', () => {
  it('n’ajoute jamais de balise fermante de tempo', () => {
    const out = reorganizeStructure('<TEMPO 140>\n<REGGAE>\n1:Cm\n1:Fm\n</REGGAE>\n<TEMPO 60>\n1:Gm');
    expect(out).not.toContain('</TEMPO');
    expect(out).toContain('<TEMPO 140>');
    expect(out).toContain('<TEMPO 60>');
  });

  it('la dernière balise fermante reste celle du style', () => {
    const out = reorganizeStructure('<TEMPO 140>\n<REGGAE>\n1:Cm\n</REGGAE>');
    const lines = out.trim().split('\n');
    expect(lines[lines.length - 1]).toBe('</REGGAE>');
  });

  it('un <TEMPO> en fin de grille n’ouvre pas de plage', () => {
    const out = reorganizeStructure('1:Cm\n<TEMPO 60>\n1:Fm');
    expect(out).not.toContain('</');
    expect(out.trim().split('\n').pop()).toBe('1:Fm');
  });
});
