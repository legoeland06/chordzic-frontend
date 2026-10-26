import { describe, expect, it } from 'vitest';
import {
  expandTagSuggestion, getCurrentToken, getPointAnnotationSuggestions,
  getSuggestions, getTagSuggestions, insertTokenAt, isAutoClosedTag,
  replaceToken, validateTags,
} from './autocomplete';

describe('autocomplete — token courant', () => {
  it('extrait le token à la position du curseur (début/milieu/fin)', () => {
    expect(getCurrentToken('Cmaj7 Gm7', 2)).toEqual({ start: 0, end: 5, token: 'Cmaj7' });
    expect(getCurrentToken('Cmaj7 Gm7', 8)).toEqual({ start: 6, end: 9, token: 'Gm7' });
    expect(getCurrentToken('Cmaj7 Gm7', 9)).toEqual({ start: 6, end: 9, token: 'Gm7' });
    expect(getCurrentToken('Cmaj7 Gm7', 0)).toEqual({ start: 0, end: 5, token: 'Cmaj7' });
  });

  it('gère les espaces multiples et le curseur sur un espace', () => {
    // Curseur sur l’espace → token vide (rien à compléter)
    expect(getCurrentToken('C  G', 2)).toEqual({ start: 2, end: 2, token: '' });
    // Curseur juste après le C → token 'C'
    expect(getCurrentToken('C  G', 1)).toEqual({ start: 0, end: 1, token: 'C' });
    // Curseur au début du token suivant
    expect(getCurrentToken('C  G', 3)).toEqual({ start: 3, end: 4, token: 'G' });
  });

  it('les RETOURS À LA LIGNE séparent les tokens (bug complétion balises)', () => {
    // « <Intro>\n< » avec le curseur après le dernier < : le token doit être
    // « < » seul (pas « <Intro>\n< ») → la complétion des balises marche en
    // début de ligne, le cas d'usage naturel des balises.
    expect(getCurrentToken('<Intro>\n<', 9)).toEqual({ start: 8, end: 9, token: '<' });
    expect(getSuggestions(getCurrentToken('<Intro>\n<', 9).token, '')).toContain('<Couplet>');
    expect(getCurrentToken('<Intro>\n<Couplet', 17)).toEqual({ start: 8, end: 17, token: '<Couplet' });
    // Les accords restent découpés par les espaces comme avant
    expect(getCurrentToken('4:Cm7 2:F', 5)).toEqual({ start: 0, end: 5, token: '4:Cm7' });
  });

  it('replaceToken remplace exactement [start, end[', () => {
    expect(replaceToken('Cmaj7 Gm7', 6, 10, 'Dm7')).toBe('Cmaj7 Dm7');
    expect(replaceToken('Cmaj7', 0, 5, 'Dm7')).toBe('Dm7');
    expect(replaceToken('A B C', 2, 3, 'X')).toBe('A X C');
  });
});

describe('autocomplete — suggestions', () => {
  it('token vide ou espace → aucune suggestion', () => {
    expect(getSuggestions('', 'Cm7')).toEqual([]);
    expect(getSuggestions(' ', 'Cm7')).toEqual([]);
  });

  it('"4:C" complète la qualité avec le préfixe de temps conservé', () => {
    const s = getSuggestions('4:C', 'Cm7');
    expect(s.length).toBeGreaterThan(0);
    expect(s.every(x => x.startsWith('4:C'))).toBe(true);
  });

  it('"Cm" propose les qualités mineures (m, m7, m9…)', () => {
    const s = getSuggestions('Cm', '');
    expect(s.length).toBeGreaterThan(0);
    // Insensible à la casse (les qualités M7/M9 s’écrivent en majuscule)
    expect(s.every(x => x.toLowerCase().startsWith('cm'))).toBe(true);
    expect(s).toContain('Cm'); // la qualité exacte est proposée aussi
    expect(s.some(x => x.length > 2)).toBe(true); // et les extensions (m7, m9…)
  });

  it('"4:" propose le dernier accord tapé', () => {
    expect(getSuggestions('4:', 'Cm7')).toEqual(['4:Cm7']);
    expect(getSuggestions('4:', '')).toEqual([]);
  });

  it('token inconnu → aucune suggestion', () => {
    expect(getSuggestions('zzz', 'Cm7')).toEqual([]);
  });
});

describe('autocomplete — balises de structure (<Intro>…, demande Eric)', () => {
  it('taper « < » propose les 6 ouvrantes + 6 fermantes', () => {
    const s = getSuggestions('<', '');
    expect(s).toContain('<Titre>');
    expect(s).toContain('</Titre>');
    expect(s).toContain('<Intro>');
    expect(s).toContain('</Intro>');
    expect(s).toContain('<Couplet>');
    expect(s).toContain('</Couplet>');
    expect(s).toContain('<Refrain>');
    expect(s).toContain('</Refrain>');
    expect(s).toContain('<Pont>');
    expect(s).toContain('</Pont>');
    expect(s).toContain('<Lyrics>');
    expect(s).toContain('</Lyrics>');
  });

  it('taper « <Int » propose <Intro> et </Intro>', () => {
    const s = getSuggestions('<Int', '');
    expect(s).toEqual(['<Intro>', '</Intro>']);
  });

  it('taper « </Re » propose la fermeture </Refrain>', () => {
    const s = getSuggestions('</Re', '');
    expect(s).toEqual(['</Refrain>']);
  });

  it('taper « <Couplet » insensible à la casse → <Couplet> et </Couplet>', () => {
    const s = getSuggestions('<couplet', '');
    expect(s).toEqual(['<Couplet>', '</Couplet>']);
  });
});

describe('autocomplete — insertion auto des balises fermantes (demande Eric)', () => {
  it('isAutoClosedTag : toutes les ouvrantes sauf <Titre>', () => {
    expect(isAutoClosedTag('<Couplet>')).toBe(true);
    expect(isAutoClosedTag('<Intro>')).toBe(true);
    expect(isAutoClosedTag('<Refrain>')).toBe(true);
    expect(isAutoClosedTag('<Titre>')).toBe(false);
    expect(isAutoClosedTag('</Couplet>')).toBe(false);
    expect(isAutoClosedTag('Cm7')).toBe(false);
  });

  it('<Couplet> insère la fermeture + ligne intérieure indentée, curseur après 4 espaces', () => {
    const { text, cursorOffset } = expandTagSuggestion('<Couplet>');
    expect(text).toBe('<Couplet>\n    \n</Couplet>');
    expect(cursorOffset).toBe(14); // « <Couplet>\n    » = 9 + 1 + 4
  });

  it('<Titre> reste une insertion simple (contenu sur la même ligne)', () => {
    expect(expandTagSuggestion('<Titre>')).toEqual({ text: '<Titre>', cursorOffset: 7 });
  });

  it('les fermantes et les accords sont insérés tels quels', () => {
    expect(expandTagSuggestion('</Couplet>')).toEqual({ text: '</Couplet>', cursorOffset: 10 });
    expect(expandTagSuggestion('Cm7')).toEqual({ text: 'Cm7', cursorOffset: 3 });
  });
});

describe('autocomplete — insertion AU CURSEUR (LivePiano / GraphChord, demande Eric)', () => {
  it('curseur dans l\'indentation d\'une balise → le token suit l\'indentation', () => {
    const text = '<Couplet>\n    \n</Couplet>';
    // Curseur après les 4 espaces de la ligne intérieure
    const pos = '<Couplet>\n    '.length;
    expect(insertTokenAt(text, pos, '1:Cm7')).toBe('<Couplet>\n    1:Cm7\n</Couplet>');
  });

  it('curseur en fin de chaîne sans espace → séparateur ajouté', () => {
    expect(insertTokenAt('4:Cm7', 5, '1:F')).toBe('4:Cm7 1:F');
  });

  it('curseur après un espace → pas de double espace', () => {
    expect(insertTokenAt('4:Cm7 ', 6, '1:F')).toBe('4:Cm7 1:F');
  });

  it('curseur au milieu de tokens → espaces des deux côtés', () => {
    expect(insertTokenAt('4:Cm72:F', 5, '1:F')).toBe('4:Cm7 1:F 2:F');
  });

  it('curseur en début de chaîne vide ou bornes hors limites → clampé', () => {
    expect(insertTokenAt('', 0, '1:F')).toBe('1:F');
    expect(insertTokenAt('4:Cm7', 99, '1:F')).toBe('4:Cm7 1:F');
    expect(insertTokenAt('4:Cm7', -3, '1:F')).toBe('1:F 4:Cm7');
  });

  it('curseur après une balise fermante (fin de ligne) → token séparé par espace', () => {
    expect(insertTokenAt('</Couplet>', 10, '1:C')).toBe('</Couplet> 1:C');
  });
});

describe('annotations — suggestions et validation', () => {
  const extra = ['<CUT LEAD>', '</CUT LEAD>', '<TRANSPO +4>', '</TRANSPO +4>', '** CUT LEAD', '** TRANSPO'];

  it('suggère les annotations (balises, multi-mots, fermantes)', () => {
    expect(getTagSuggestions('CUT', extra)).toContain('<CUT LEAD>');
    expect(getTagSuggestions('/CUT', extra)).toContain('</CUT LEAD>');
    expect(getTagSuggestions('TRANS', extra)).toContain('<TRANSPO +4>');
    expect(getPointAnnotationSuggestions('CUT', extra)).toContain('** CUT LEAD');
  });

  it('ignore les directives autonomes (TEMPO / TRANSPO)', () => {
    expect(validateTags('<TEMPO 150>\n4:C 4:F')).toBeNull();
    expect(validateTags('<TRANSPO +4>\n4:C 4:F')).toBeNull();
  });

  it('valide l’équilibre des balises', () => {
    expect(validateTags('<Intro>\n4:C\n</Intro>')).toBeNull();
    expect(validateTags('<Intro>\n4:C')).toContain('non fermée');
    expect(validateTags('</Intro>')).toContain('inattendue');
    expect(validateTags('<CUT LEAD>\n4:C\n<LEAD ON>\n4:F\n</LEAD ON>\n</CUT LEAD>')).toBeNull();
  });
});

describe('fermeture automatique — TOUTES les balises (demande Eric 23/10)', () => {
  it('<TEMPO n> n’est JAMAIS fermé (balise autonome)', () => {
    expect(isAutoClosedTag('<TEMPO 141>')).toBe(false);
    expect(expandTagSuggestion('<TEMPO 141>')).toEqual({ text: '<TEMPO 141>', cursorOffset: 11 });
  });

  it('<Titre> reste une insertion simple (contenu sur la même ligne)', () => {
    expect(isAutoClosedTag('<Titre>')).toBe(false);
  });

  it('les annotations multi-mots sont fermées automatiquement', () => {
    expect(isAutoClosedTag('<NAPPES PAD>')).toBe(true);
    expect(expandTagSuggestion('<NAPPES PAD>'))
      .toEqual({ text: '<NAPPES PAD>\n    \n</NAPPES PAD>', cursorOffset: 17 });
  });

  it('les styles et les sections sont fermés automatiquement', () => {
    for (const t of ['<REGGAE>', '<SALSA>', '<JAZZ>', '<Intro>', '<Couplet>', '<Refrain>']) {
      expect(isAutoClosedTag(t)).toBe(true);
    }
  });
});
