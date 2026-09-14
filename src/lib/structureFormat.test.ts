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

describe('reorganizeStructure — lignes inline & normalisation', () => {
  it('préserve les balises INLINE (<Titre>Ma chanson</Titre>)', () => {
    expect(reorganizeStructure('<Titre>Ma chanson</Titre>\n1:C'))
      .toBe('<Titre>Ma chanson</Titre>\n1:C');
  });

  it('normalise une indentation absente/incohérente dans les imbrications', () => {
    const src = '<DRUMS ONLY>\n1:C\n  <SHOT>\n1:F\n</SHOT>\n1:G\n</DRUMS ONLY>';
    expect(reorganizeStructure(src))
      .toBe('<DRUMS ONLY>\n    1:C\n    <SHOT>\n        1:F\n    </SHOT>\n    1:G\n</DRUMS ONLY>');
  });
});
