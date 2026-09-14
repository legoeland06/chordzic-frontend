import { describe, expect, it } from 'vitest';
import { isAnnotationWord } from '../types/chord';
import {
  citationTagOn,
  collapseDuplicateSections,
  expandSectionCitations,
  isChordLine,
  sectionDefinitions,
} from './sectionRefs';

const expand = (t: string) => expandSectionCitations(t, isAnnotationWord);

describe('expandSectionCitations — citations de sections (14/09)', () => {
  it('détecte les lignes d’accord', () => {
    expect(isChordLine('1:Am 1:Em')).toBe(true);
    expect(isChordLine('    4:Cx2 2:G7/B')).toBe(true);
    expect(isChordLine('** RIFF')).toBe(false);
    expect(isChordLine('<Couplet>')).toBe(false);
    expect(isChordLine('Ma chanson préférée')).toBe(false);
  });

  it('reconnaît les formes de citation (et pas les balises normales)', () => {
    expect(citationTagOn('<Couplet/>', isAnnotationWord)).toBe('Couplet');
    expect(citationTagOn('    <Couplet/>', isAnnotationWord)).toBe('Couplet');
    expect(citationTagOn('<Couplet></Couplet>', isAnnotationWord)).toBe('Couplet');
    expect(citationTagOn('<Couplet>', isAnnotationWord)).toBeNull();
    expect(citationTagOn('</Couplet>', isAnnotationWord)).toBeNull();
    // Une annotation encadrante n'est jamais une citation de section.
    expect(citationTagOn('<DRUMS ONLY/>', isAnnotationWord)).toBeNull();
  });

  it('<Couplet/> reprend la définition (balise auto-fermante)', () => {
    const grid = [
      '<Intro>',
      '    1:Am 1:Em',
      '</Intro>',
      '<Couplet>',
      '    1:C 1:F',
      '</Couplet>',
      '<Couplet/>',
      '<Refrain>',
      '    1:G',
      '</Refrain>',
    ].join('\n');
    expect(expand(grid).split('\n')).toEqual([
      '<Intro>',
      '    1:Am 1:Em',
      '</Intro>',
      '<Couplet>',
      '    1:C 1:F',
      '</Couplet>',
      '<Couplet>',
      '    1:C 1:F',
      '</Couplet>',
      '<Refrain>',
      '    1:G',
      '</Refrain>',
    ]);
  });

  it('<Couplet></Couplet> (paire vide sur une ligne) fonctionne aussi', () => {
    const grid = '<Couplet>\n    1:C 1:F\n</Couplet>\n<Couplet></Couplet>';
    expect(expand(grid).split('\n')).toEqual([
      '<Couplet>', '    1:C 1:F', '</Couplet>',
      '<Couplet>', '    1:C 1:F', '</Couplet>',
    ]);
  });

  it('une suite de citations (intro, couplet, couplet, refrain…)', () => {
    const grid = [
      '<Couplet>', '    1:C 1:F', '</Couplet>',
      '<Refrain>', '    1:G 1:C', '</Refrain>',
      '<Couplet/>', '<Refrain/>', '<Couplet/>',
    ].join('\n');
    expect(expand(grid).split('\n')).toEqual([
      '<Couplet>', '    1:C 1:F', '</Couplet>',
      '<Refrain>', '    1:G 1:C', '</Refrain>',
      '<Couplet>', '    1:C 1:F', '</Couplet>',
      '<Refrain>', '    1:G 1:C', '</Refrain>',
      '<Couplet>', '    1:C 1:F', '</Couplet>',
    ]);
  });

  it('⚠️ un bloc VIDE multi-lignes n’est PAS une citation (non-régression)', () => {
    // Cas critique : vider une section en supprimant ses accords (drag/✕ dans
    // les capsules) ne doit JAMAIS la transformer en copie d'une autre section.
    const grid = '<Couplet>\n4:C\n</Couplet>\n<Couplet>\n4:F 4:G\n</Couplet>';
    const emptied = '<Couplet>\n</Couplet>\n<Couplet>\n4:F 4:G\n</Couplet>';
    expect(expand(emptied)).toBe(emptied);
    expect(expand(grid)).toBe(grid);
  });

  it('citation AVANT sa définition (2 passes)', () => {
    const grid = '<Couplet/>\n<Refrain>\n    1:G 1:C\n</Refrain>\n<Couplet>\n    1:C 1:F\n</Couplet>';
    expect(expand(grid).split('\n').slice(0, 3)).toEqual(['<Couplet>', '    1:C 1:F', '</Couplet>']);
  });

  it('les annotations de la définition sont reprises', () => {
    const grid = '<Couplet>\n** RIFF\n    1:C 1:F\n</Couplet>\n<Couplet/>';
    expect(expand(grid).split('\n').slice(5, 8)).toEqual(['** RIFF', '    1:C 1:F', '</Couplet>']);
    expect(expand(grid).split('\n')[4]).toBe('<Couplet>');
  });

  it('citation sans définition : texte inchangé (non-régression)', () => {
    expect(expand('<Couplet/>\n<Refrain>\n    1:G\n</Refrain>'))
      .toBe('<Couplet/>\n<Refrain>\n    1:G\n</Refrain>');
  });

  it('balises INLINE (<Titre>…) et annotations non touchées', () => {
    const grid = '<Titre>Ma chanson</Titre>\n<DRUMS ONLY>\n    1:C 1:F\n</DRUMS ONLY>';
    expect(expand(grid)).toBe(grid);
  });

  it('est IDEMPOTENTE', () => {
    const grid = '<Couplet>\n    1:C 1:F\n</Couplet>\n<Couplet/>';
    const once = expand(grid);
    expect(expand(once)).toBe(once);
  });

  it('expose les définitions (aide/UI)', () => {
    const defs = sectionDefinitions('<Couplet>\n    1:C 1:F\n</Couplet>', isAnnotationWord);
    expect(defs.get('couplet')).toEqual(['    1:C 1:F']);
  });
});

describe('collapseDuplicateSections — retour à la forme citée (après édition)', () => {
  it('une section identique à une précédente du même tag redevient <Tag/>', () => {
    const grid = [
      '<Couplet>', '    1:C 1:F', '</Couplet>',
      '<Couplet>', '    1:C 1:F', '</Couplet>',
      '<Refrain>', '    1:G', '</Refrain>',
    ].join('\n');
    expect(collapseDuplicateSections(grid, isAnnotationWord).split('\n')).toEqual([
      '<Couplet>', '    1:C 1:F', '</Couplet>', '<Couplet/>',
      '<Refrain>', '    1:G', '</Refrain>',
    ]);
  });

  it('ne touche pas à des sections de contenus DIFFÉRENTS', () => {
    const grid = '<Couplet>\n    1:C 1:F\n</Couplet>\n<Couplet>\n    1:C 1:G\n</Couplet>';
    expect(collapseDuplicateSections(grid, isAnnotationWord)).toBe(grid);
  });

  it('est l’inverse de l’expansion (aller-retour stable)', () => {
    const grid = '<Couplet>\n    1:C 1:F\n</Couplet>\n<Couplet/>\n<Couplet/>';
    const expanded = expandSectionCitations(grid, isAnnotationWord);
    expect(collapseDuplicateSections(expanded, isAnnotationWord)).toBe(grid);
  });
});
