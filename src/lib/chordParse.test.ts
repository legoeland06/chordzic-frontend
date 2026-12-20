import { describe, expect, it } from 'vitest';
import { inputSegments } from './grilleInput';
import {
  CHORD_SECTION_TAGS,
  isAnnotationWord,
  durationLabel,
  grilleGroups,
  isCommentLine,
  mergeRepeatedGroups,
  parseChord,
  parseGrille,
  parseRepeat,
  sectionContent,
  stripSectionTags,
} from '../types/chord';

describe('parseChord — chiffrage d’affichage propre', () => {
  it('plus de « / » quand aucune basse alternative n’est spécifiée', () => {
    expect(parseChord('2:G7').chiffrage).toBe('G7'); // avant : "G7/"
    expect(parseChord('4:Cm7').chiffrage).toBe('Cm7');
    expect(parseChord('2:FM7').chiffrage).toBe('FM7');
  });

  it('le « / » reste pour une basse alternative explicite', () => {
    expect(parseChord('1:Am7/D').chiffrage).toBe('Am7/D');
    expect(parseChord('4:C7/Bb').chiffrage).toBe('C7/Bb');
    expect(parseChord('4:G/B').chiffrage).toBe('G/B');
  });

  it('les triades majeures s’affichent sans suffixe M', () => {
    expect(parseChord('4:C').chiffrage).toBe('C'); // avant : "CM"
    expect(parseChord('4:CM').chiffrage).toBe('C');
    expect(parseChord('4:Cmaj').chiffrage).toBe('C');
    expect(parseChord('4:C#').chiffrage).toBe('C#');
    expect(parseChord('4:Db').chiffrage).toBe('Db');
  });

  it('les extensions majeures gardent leur suffixe (M7, M9…)', () => {
    expect(parseChord('4:CM7').chiffrage).toBe('CM7');
    expect(parseChord('4:CM9').chiffrage).toBe('CM9');
    expect(parseChord('4:Cmaj7').chiffrage).toBe('Cmaj7');
  });

  it('les autres qualités restent intactes', () => {
    expect(parseChord('4:Cm7').chiffrage).toBe('Cm7');
    expect(parseChord('4:Cdim').chiffrage).toBe('Cdim');
    expect(parseChord('4:Csus4').chiffrage).toBe('Csus4');
    expect(parseChord('4:C7#9').chiffrage).toBe('C7#9');
  });

  it('silence : chiffrage "_" inchangé', () => {
    expect(parseChord('2:_').chiffrage).toBe('_');
    expect(parseChord('2:_').notes).toEqual([]);
  });

  it('la durée et les notes MIDI restent corrects (aucune régression)', () => {
    const c = parseChord('2:G7');
    expect(c.time).toBe(2);
    expect(c.midiValues).toEqual([7, 11, 14, 17]); // G B D F
    expect(c.notes).toEqual(['G', 'B', 'D', 'F']);
    const c2 = parseChord('4:Cm');
    expect(c2.time).toBe(4);
    expect(c2.midiValues).toEqual([0, 3, 7]); // C Eb G
    // Sans durée : défaut 4
    expect(parseChord('G7').time).toBe(4);
    // Basse alternative résolue : bassNote = basse, notes MIDI absolues
    const c3 = parseChord('1:Am7/D');
    expect(c3.bass).toBe('D');
    expect(c3.midiValues).toEqual([9, 12, 16, 19]); // A C E G (MIDI absolu)
  });

  it('token invalide → exception', () => {
    expect(() => parseChord('zzz')).toThrow();
    expect(() => parseChord('')).toThrow();
  });
});

describe('parseRepeat — notation de répétition xN', () => {
  it('extrait le facteur et la base', () => {
    expect(parseRepeat('2:Cm7x3')).toEqual({ base: '2:Cm7', repeat: 3 });
    expect(parseRepeat('4:_x2')).toEqual({ base: '4:_', repeat: 2 });
    expect(parseRepeat('1:Am7/Dx4')).toEqual({ base: '1:Am7/D', repeat: 4 });
  });

  it('sans xN : repeat 1, base inchangée', () => {
    expect(parseRepeat('2:Cm7')).toEqual({ base: '2:Cm7', repeat: 1 });
    expect(parseRepeat('4:C')).toEqual({ base: '4:C', repeat: 1 });
  });

  it('x1 = 1 fois, x0 clampé à 1 (jamais d’accord qui disparaît)', () => {
    expect(parseRepeat('2:Cm7x1')).toEqual({ base: '2:Cm7', repeat: 1 });
    expect(parseRepeat('2:Cm7x0')).toEqual({ base: '2:Cm7', repeat: 1 });
  });

  it('gros facteurs acceptés (x16, x32…)', () => {
    expect(parseRepeat('4:Cx16').repeat).toBe(16);
    expect(parseRepeat('1:Amx32').repeat).toBe(32);
  });
});

describe('parseGrille — expansion des répétitions', () => {
  it('2:Cm7x3 → 3 accords Cm7 de 2 temps', () => {
    const g = parseGrille('2:Cm7x3');
    expect(g.chords).toHaveLength(3);
    for (const c of g.chords) {
      expect(c.chiffrage).toBe('Cm7');
      expect(c.time).toBe(2);
    }
  });

  it('mélange notations normales et xN', () => {
    const g = parseGrille('4:C 2:G7x2 1:Am7/D');
    expect(g.chords).toHaveLength(4);
    expect(g.chords.map(c => c.chiffrage)).toEqual(['C', 'G7', 'G7', 'Am7/D']);
    expect(g.chords.map(c => c.time)).toEqual([4, 2, 2, 1]);
  });

  it('répétition de silences : 4:_x2 → 2 silences', () => {
    const g = parseGrille('4:_x2 4:C');
    expect(g.chords).toHaveLength(3);
    expect(g.chords[0].chiffrage).toBe('_');
    expect(g.chords[1].chiffrage).toBe('_');
    expect(g.chords[2].chiffrage).toBe('C');
  });

  it('les occurrences sont indépendantes (copies, pas de références partagées)', () => {
    const g = parseGrille('2:Cm7x3');
    expect(g.chords[0]).not.toBe(g.chords[1]);
    expect(g.chords[0].notes).not.toBe(g.chords[1].notes);
    g.chords[0].midiValues.push(99);
    expect(g.chords[1].midiValues).toEqual([0, 3, 7, 10]);
  });

  it('grille vide → exception (comportement historique, gardé en amont) ; token invalide → exception', () => {
    expect(() => parseGrille('')).toThrow();
    expect(() => parseGrille('zzz')).toThrow();
  });

  it('xN pris en compte dans la durée totale (beats)', () => {
    const beats = (input: string) => {
      let sum = 0;
      for (const tok of input.trim().split(/\s+/)) {
        const { base, repeat } = parseRepeat(tok);
        const m = base.match(/^(\d+):/);
        if (m) sum += (4 / parseInt(m[1], 10)) * repeat;
      }
      return sum;
    };
    // 2:Cm7x3 = 3 × 2 temps = 6 beats (avant : 2 beats — la régression que
    // le totalBeats de DawView aurait eue sans la prise en charge de xN)
    expect(beats('2:Cm7x3')).toBe(6);
    expect(beats('4:C 2:G7x2')).toBe(1 + 2 + 2); // 5
  });
});

describe('durationLabel — figures rythmiques des mentions discrètes', () => {
  it('table complète', () => {
    expect(durationLabel(1)).toBe('ronde');
    expect(durationLabel(2)).toBe('blanche');
    expect(durationLabel(3)).toBe('3 par mesure');
    expect(durationLabel(4)).toBe('noire');
    expect(durationLabel(6)).toBe('triolet de noire');
    expect(durationLabel(8)).toBe('croche');
    expect(durationLabel(12)).toBe('triolet de croche');
    expect(durationLabel(16)).toBe('double croche');
    expect(durationLabel(24)).toBe('sextolet de croche');
    expect(durationLabel(32)).toBe('triple croche');
    expect(durationLabel(64)).toBe('quadruple croche');
  });

  it('valeurs sans figure standard → « N par mesure »', () => {
    expect(durationLabel(5)).toBe('5 par mesure');
    expect(durationLabel(7)).toBe('7 par mesure');
  });
});

describe('commentaires ** — lignes ignorées (demande Eric)', () => {
  it('isCommentLine : commence par ** (avec ou sans espaces avant)', () => {
    expect(isCommentLine('** Couplet 1 : paroles...')).toBe(true);
    expect(isCommentLine('**Paroles sans espace')).toBe(true);
    expect(isCommentLine('   ** indentation')).toBe(true);
    expect(isCommentLine('4:Cm7')).toBe(false);
    expect(isCommentLine('* simple étoile')).toBe(false);
  });

  it('une grille avec des lignes ** ne produit AUCUNE erreur ni accord', () => {
    const g = parseGrille('** Couplet 1\n** Quand le jour se lève\n4:Cm7');
    expect(g.chords.map(c => c.chiffrage)).toEqual(['Cm7']);
  });

  it('les lyrics ** ne perturbent pas les accords autour', () => {
    const g = parseGrille('4:Cm7\n** Paroles du refrain\n2:F 2:G\n** Fin');
    expect(g.chords.map(c => c.chiffrage)).toEqual(['Cm7', 'F', 'G']);
  });

  it('les commentaires HORS balises sont collectés dans grille.comments', () => {
    const g = parseGrille('** Paroles libres\n4:Cm7\n** Autre note\n<Couplet>\n** Dans la section\n4:F\n</Couplet>');
    expect(g.comments).toEqual(['Paroles libres', 'Autre note']);
    // Le commentaire DANS la section reste dans la section
    expect(g.sections?.[0].lines).toEqual(['Dans la section', '4:F']);
  });
});

describe('balises de structure <...> — ignorées + sections (demande Eric)', () => {
  it('les balises seules sur une ligne sont ignorées (aucune erreur)', () => {
    const g = parseGrille('<Intro>\n4:C\n</Intro>\n<Couplet>\n4:F 4:G\n</Couplet>');
    expect(g.chords.map(c => c.chiffrage)).toEqual(['C', 'F', 'G']);
  });

  it('les 6 balises connues sont reconnues (ouvrantes + fermantes)', () => {
    expect(CHORD_SECTION_TAGS).toEqual(['Titre', 'Lyrics', 'Intro', 'Couplet', 'Refrain', 'Pont']);
    const g = parseGrille('<Titre>Ma chanson</Titre>\n<Lyrics>paroles</Lyrics>\n<Intro>4:C</Intro>\n<Couplet>4:F</Couplet>\n<Refrain>4:G</Refrain>\n<Pont>4:Am</Pont>');
    expect(g.sections?.map(s => s.tag)).toEqual(['Titre', 'Lyrics', 'Intro', 'Couplet', 'Refrain', 'Pont']);
    // Le contenu entre balises est du TEXTE (structure), jamais des accords
    expect(g.chords.length).toBe(0);
    expect(sectionContent(g.sections, 'Titre')).toBe('Ma chanson');
  });

  it('une ligne AVEC balise = contenu texte de la section (pas d\'accords)', () => {
    const g = parseGrille('<Intro> 4:Cm7 2:F\n4:G7 4:C </Intro>');
    expect(g.chords.length).toBe(0); // la ligne balisée n\'est pas parsée en accords
    expect(g.sections).toEqual([
      { tag: 'Intro', lines: ['4:Cm7 2:F', '4:G7 4:C'] },
    ]);
  });

  it('les sections sont répétables et sectionContent CONCATÈNE', () => {
    const g = parseGrille(
      '<Couplet>\n** Quand le jour se lève\n4:C 4:F\n</Couplet>\n' +
      '<Couplet>\n** Et la nuit retombe\n4:G 4:C\n</Couplet>',
    );
    expect(g.sections?.filter(s => s.tag === 'Couplet')).toHaveLength(2);
    expect(sectionContent(g.sections, 'Couplet')).toBe(
      'Quand le jour se lève\n4:C 4:F\nEt la nuit retombe\n4:G 4:C',
    );
  });

  it('une balise sans fermeture est close en fin de texte', () => {
    const g = parseGrille('<Intro>\n4:C');
    expect(g.sections).toEqual([{ tag: 'Intro', lines: ['4:C'] }]);
  });

  it('stripSectionTags retire les balises (mélangées aux accords)', () => {
    expect(stripSectionTags('<Intro> 4:Cm7 </Intro>').trim()).toBe('4:Cm7');
  });
});

describe('grilleGroups — blocs d’accords par structure (capsules mode Live)', () => {
  it('sans balise : un seul bloc hors balise, indices alignés sur chords', () => {
    const input = '4:C 4:G 2:Am 2:F';
    expect(grilleGroups(input)).toEqual([{ tag: null, indices: [0, 1, 2, 3] }]);
    expect(parseGrille(input).chords).toHaveLength(4);
  });

  it('découpe les accords par section dans l’ordre (balises sur lignes seules)', () => {
    const input = '<Intro>\n4:C\n</Intro>\n<Couplet>\n4:F 4:G\n</Couplet>\n<Refrain>\n4:Am 4:Dm 4:G 4:C\n</Refrain>\n4:E7';
    expect(grilleGroups(input)).toEqual([
      { tag: 'Intro', indices: [0] },
      { tag: 'Couplet', indices: [1, 2] },
      { tag: 'Refrain', indices: [3, 4, 5, 6] },
      { tag: null, indices: [7] },
    ]);
    expect(parseGrille(input).chords).toHaveLength(8);
  });

  it('les lignes AVEC balise ne produisent jamais d’accords (même grammaire que parseGrille)', () => {
    const input = '<Intro> 4:Cm7 2:F\n4:G7 4:C </Intro>';
    expect(parseGrille(input).chords).toHaveLength(0);
    expect(grilleGroups(input)).toEqual([]);
  });

  it('compte les répétitions xN comme parseGrille les éclate', () => {
    const input = '<Couplet>\n2:Cm7x3 2:F\n</Couplet>';
    expect(parseGrille(input).chords).toHaveLength(4);
    expect(grilleGroups(input)).toEqual([{ tag: 'Couplet', indices: [0, 1, 2, 3] }]);
  });

  it('ignore les commentaires ** (y compris dans une section)', () => {
    const input = '** Paroles libres\n<Couplet>\n** Dans la section\n4:F\n</Couplet>';
    expect(grilleGroups(input)).toEqual([{ tag: 'Couplet', indices: [0] }]);
  });

  it('fusionne les lignes d’accords consécutives d’un même contexte', () => {
    const input = '4:C\n4:G\n<Refrain>\n4:Am\n4:F\n</Refrain>';
    expect(grilleGroups(input)).toEqual([
      { tag: null, indices: [0, 1] },
      { tag: 'Refrain', indices: [2, 3] },
    ]);
  });

  it('omet les blocs vides (balises sans accords) et gère les sections répétées', () => {
    const input = '<Intro>\n</Intro>\n<Couplet>\n4:C\n</Couplet>\n<Lyrics>\n** paroles seulement\n</Lyrics>\n<Couplet>\n4:F\n</Couplet>';
    expect(grilleGroups(input)).toEqual([
      { tag: 'Couplet', indices: [0] },
      { tag: 'Couplet', indices: [1] },
    ]);
    expect(parseGrille(input).chords).toHaveLength(2);
  });

  it('une balise sans fermeture reste ouverte jusqu’au bout', () => {
    expect(grilleGroups('<Pont>\n4:G7 4:C')).toEqual([{ tag: 'Pont', indices: [0, 1] }]);
  });

  it('balises COMPOSÉES (<NO SKANK>, <NAPPES PAD>) : pas d’accords fantômes, groupes intacts', () => {
    const input = '<Intro>\n1:C\n<NO SKANK>\n1:F 1:G\n</NO SKANK>\n<NAPPES PAD>\n1:Am\n</NAPPES PAD>';
    const g = parseGrille(input);
    // Les lignes de balise composée ne produisent AUCUN accord.
    expect(g.chords).toHaveLength(4);
    expect(g.structure).toEqual([
      { beat: 0, tag: 'Intro' },
      { beat: 4, mark: 'NO SKANK', end_beat: 12, depth: 0 },
      { beat: 12, mark: 'NAPPES PAD', end_beat: 16, depth: 0 },
    ]);
    // Le regroupement en capsules suit les balises (indices alignés).
    expect(grilleGroups(input)).toEqual([
      { tag: 'Intro', indices: [0] },
      { tag: 'NO SKANK', indices: [1, 2] },
      { tag: 'NAPPES PAD', indices: [3] },
    ]);
    // Invariant : somme des indices = nombre d’accords.
    const total = grilleGroups(input).reduce((n, b) => n + b.indices.length, 0);
    expect(total).toBe(g.chords.length);
  });

  it('accepte AUSSI l’underscore / le tiret pour les balises composées', () => {
    const input = '<NO_SKANK>\n1:C\n</NO_SKANK>\n<NAPPES-PAD>\n1:F\n</NAPPES-PAD>';
    expect(parseGrille(input).structure).toEqual([
      { beat: 0, mark: 'NO_SKANK', end_beat: 4, depth: 0 },
      { beat: 4, mark: 'NAPPES-PAD', end_beat: 8, depth: 0 },
    ]);
    expect(grilleGroups(input)).toEqual([
      { tag: 'NO_SKANK', indices: [0] },
      { tag: 'NAPPES-PAD', indices: [1] },
    ]);
    // Aucun accord fantôme (mêmes invariants).
    expect(parseGrille(input).chords).toHaveLength(2);
  });
});

describe('mergeRepeatedGroups — sections identiques consécutives en « ×N »', () => {
  const chordsOf = (input: string) => parseGrille(input).chords;
  const mergedOf = (input: string) => mergeRepeatedGroups(grilleGroups(input), parseGrille(input).chords);

  it('fusionne N blocs consécutifs identiques (même tag, mêmes accords/durées)', () => {
    const m = mergedOf('<Couplet>\n1:C 1:G\n</Couplet>\n<Couplet>\n1:C 1:G\n</Couplet>\n<Couplet>\n1:C 1:G\n</Couplet>');
    expect(m).toEqual([{ tag: 'Couplet', start: 0, len: 2, count: 3, end: 6 }]);
    // La lecture reste COMPLÈTE (aucun accord supprimé)
    expect(chordsOf('<Couplet>\n1:C 1:G\n</Couplet>\n<Couplet>\n1:C 1:G\n</Couplet>\n<Couplet>\n1:C 1:G\n</Couplet>')).toHaveLength(6);
  });

  it('pas de fusion si le contenu diffère (même tag : Couplet 1 ≠ Couplet 2)', () => {
    const m = mergedOf('<Couplet>\n1:C 1:G\n</Couplet>\n<Couplet>\n1:F 1:G\n</Couplet>');
    expect(m.map(x => x.count)).toEqual([1, 1]);
  });

  it('pas de fusion si les durées diffèrent (accords identiques)', () => {
    const m = mergedOf('<Couplet>\n1:C 1:G\n</Couplet>\n<Couplet>\n1:C 2:G\n</Couplet>');
    expect(m.map(x => x.count)).toEqual([1, 1]);
  });

  it('pas de fusion entre tags différents, même contenu', () => {
    const m = mergedOf('<Intro>\n1:Fm9\n</Intro>\n<Couplet>\n1:Fm9\n</Couplet>');
    expect(m.map(x => `${x.tag}×${x.count}`)).toEqual(['Intro×1', 'Couplet×1']);
  });

  it('pas de fusion si les blocs identiques ne sont PAS consécutifs', () => {
    const m = mergedOf('<Couplet>\n1:C\n</Couplet>\n<Refrain>\n1:F\n</Refrain>\n<Couplet>\n1:C\n</Couplet>');
    expect(m.map(x => `${x.tag}×${x.count}`)).toEqual(['Couplet×1', 'Refrain×1', 'Couplet×1']);
  });

  it('les accords hors balise restent en sections simples (jamais fusionnées)', () => {
    const m = mergedOf('1:C 1:G');
    expect(m).toEqual([{ tag: null, start: 0, len: 2, count: 1, end: 2 }]);
  });

  it('sections répétées avec contenu multi-lignes identiques', () => {
    const input = '<Couplet>\n1:A 1:A7 1:Bm 1:Em\n1:A 1:A7 1:Bm 1:Em\n</Couplet>\n<Couplet>\n1:A 1:A7 1:Bm 1:Em\n1:A 1:A7 1:Bm 1:Em\n</Couplet>';
    const m = mergedOf(input);
    expect(m).toEqual([{ tag: 'Couplet', start: 0, len: 8, count: 2, end: 16 }]);
  });
});

describe('parseGrille — structure (balises + annotations `**`) envoyée au générateur', () => {
  it('balises ET annotations positionnées en beats (1:C = 1 mesure)', () => {
    const g = parseGrille('<Intro>\n** DRUMS ONLY\n1:C 1:C\n<Couplet>\n** SHOT\n1:F 1:G\n', 120);
    expect(g.structure).toEqual([
      { beat: 0, tag: 'Intro' },
      { beat: 0, mark: 'DRUMS ONLY', depth: 0 },
      { beat: 8, tag: 'Couplet' },
      { beat: 8, mark: 'SHOT', depth: 0 },
    ]);
  });

  it('annotation ponctuelle en fin de section + balise suivante', () => {
    const g = parseGrille('1:C 1:C\n** FILL DRUMS\n1:C 1:C\n<Refrain>\n1:F 1:G\n', 120);
    expect(g.structure).toEqual([
      { beat: 8, mark: 'FILL DRUMS', depth: 0 },
      { beat: 16, tag: 'Refrain' },
    ]);
  });

  it('sans balise ni annotation → structure vide', () => {
    expect(parseGrille('1:C 1:G', 120).structure).toEqual([]);
  });

  // ── Annotations ENCADRANTES (plages) — demande Eric 14/09 ──
  it('balise encadrante → PLAGE (end_beat) sur toute la durée', () => {
    const g = parseGrille('<DRUMS ONLY>\n1:C 1:C\n1:F 1:G\n</DRUMS ONLY>\n1:C 1:G\n', 120);
    expect(g.structure).toEqual([
      { beat: 0, mark: 'DRUMS ONLY', end_beat: 16, depth: 0 },
    ]);
  });

  it('imbrication : la balise INTERNE a une profondeur supérieure', () => {
    const g = parseGrille('<DRUMS ONLY>\n1:C 1:C\n<SHOT>\n1:F\n</SHOT>\n1:G\n</DRUMS ONLY>', 120);
    // Ordre = ordre de FERMETURE (l'imbriquée d'abord).
    expect(g.structure).toEqual([
      { beat: 8, mark: 'SHOT', end_beat: 12, depth: 1 },
      { beat: 0, mark: 'DRUMS ONLY', end_beat: 16, depth: 0 },
    ]);
  });

  it('une annotation ponctuelle DANS une plage prend la profondeur +1', () => {
    const g = parseGrille('<DRUMS ONLY>\n1:C 1:C\n** RIFF\n1:F 1:G\n</DRUMS ONLY>', 120);
    expect(g.structure).toEqual([
      { beat: 8, mark: 'RIFF', depth: 1 },
      { beat: 0, mark: 'DRUMS ONLY', end_beat: 16, depth: 0 },
    ]);
  });

  it('plage non fermée → court jusqu\'à la fin de la grille', () => {
    const g = parseGrille('<NO DRUMS>\n1:C 1:C\n', 120);
    expect(g.structure).toEqual([{ beat: 0, mark: 'NO DRUMS', end_beat: 8, depth: 0 }]);
  });

  it('les balises de STYLE LOCAL sont des annotations de PLAGE', () => {
    const g = parseGrille('<REGGAE DRUMS>\n1:C 1:F\n</REGGAE DRUMS>', 120);
    expect(g.structure).toEqual([{ beat: 0, mark: 'REGGAE DRUMS', end_beat: 8, depth: 0 }]);
    const g2 = parseGrille('<JAZZ BASSE>\n1:Dm7 1:G7\n</JAZZ BASSE>', 120);
    expect(g2.structure).toEqual([{ beat: 0, mark: 'JAZZ BASSE', end_beat: 8, depth: 0 }]);
  });

  it('les balises d’ISOLATION sont des annotations de PLAGE', () => {
    const g = parseGrille('<BASS ONLY>\n1:C 1:F\n</BASS ONLY>', 120);
    expect(g.structure).toEqual([{ beat: 0, mark: 'BASS ONLY', end_beat: 8, depth: 0 }]);
    const g2 = parseGrille('<SKANK ONLY>\n1:Cm 1:Fm\n</SKANK ONLY>', 120);
    expect(g2.structure).toEqual([{ beat: 0, mark: 'SKANK ONLY', end_beat: 8, depth: 0 }]);
    const g3 = parseGrille('<CUT LEAD>\n1:C 1:F\n</CUT LEAD>', 120);
    expect(g3.structure).toEqual([{ beat: 0, mark: 'CUT LEAD', end_beat: 8, depth: 0 }]);
  });

  it('une balise de SECTION reste une balise (pas une plage)', () => {
    const g = parseGrille('<Couplet>\n1:C 1:C\n</Couplet>', 120);
    expect(g.structure).toEqual([{ beat: 0, tag: 'Couplet' }]);
  });

  // ── NO SKANK / NO BASS / NAPPES — demande Eric 06/10 ──
  it('NO SKANK / NO BASS / NAPPES sont des annotations de PLAGE', () => {
    const g = parseGrille(
      '<NO SKANK>\n1:C 1:C\n</NO SKANK>\n<NO BASS>\n1:F 1:G\n</NO BASS>\n<NAPPES>\n1:F\n</NAPPES>',
      120,
    );
    expect(g.structure).toEqual([
      { beat: 0, mark: 'NO SKANK', end_beat: 8, depth: 0 },
      { beat: 8, mark: 'NO BASS', end_beat: 16, depth: 0 },
      { beat: 16, mark: 'NAPPES', end_beat: 20, depth: 0 },
    ]);
  });
});

describe('** GIMIC — annotation de figure de piano (14/09)', () => {
  it('fait partie du vocabulaire des annotations (mot entier, casse ignorée)', () => {
    expect(isAnnotationWord('GIMIC')).toBe(true);
    expect(isAnnotationWord('gimic')).toBe(true);
    expect(isAnnotationWord('GIMMICK')).toBe(true);
    expect(isAnnotationWord('STAB')).toBe(true);
    expect(isAnnotationWord('WB')).toBe(true);
    expect(isAnnotationWord('WALKING')).toBe(true);
    expect(isAnnotationWord('WALKING BASS')).toBe(true);
    // STYLES LOCAUX (18/10/2026).
    expect(isAnnotationWord('REGGAE')).toBe(true);
    expect(isAnnotationWord('REGGAE DRUMS')).toBe(true);
    expect(isAnnotationWord('REGGAE BASSE')).toBe(true);
    expect(isAnnotationWord('JAZZ')).toBe(true);
    expect(isAnnotationWord('JAZZ BASSE')).toBe(true);
    expect(isAnnotationWord('SALSA')).toBe(true);
    expect(isAnnotationWord('SALSA DRUMS')).toBe(true);
    expect(isAnnotationWord('REGGAE T')).toBe(true);
    expect(isAnnotationWord('JAZZ BASSE B')).toBe(true);
    // ISOLATIONS / MUTES résilients.
    expect(isAnnotationWord('BASS ONLY')).toBe(true);
    expect(isAnnotationWord('ONLY BASS')).toBe(true);
    expect(isAnnotationWord('SKANK ONLY')).toBe(true);
    expect(isAnnotationWord('ONLY SKANK')).toBe(true);
    expect(isAnnotationWord('LEAD ONLY')).toBe(true);
    expect(isAnnotationWord('NAPPES ONLY')).toBe(true);
    expect(isAnnotationWord('ACCENT ONLY')).toBe(true);
    expect(isAnnotationWord('SANS BASSE')).toBe(true);
    expect(isAnnotationWord('BASS OFF')).toBe(true);
    expect(isAnnotationWord('MUTE BASS')).toBe(true);
    expect(isAnnotationWord('SANS BATTERIE')).toBe(true);
    expect(isAnnotationWord('BATTERIE SEULE')).toBe(true);
    expect(isAnnotationWord('CUT LEAD')).toBe(true);
    expect(isAnnotationWord('MUTE LEAD')).toBe(true);
    expect(isAnnotationWord('CUT PERCUS')).toBe(true);
    expect(isAnnotationWord('CUT NAPPES')).toBe(true);
    expect(isAnnotationWord('CUT ACCENT')).toBe(true);
    expect(isAnnotationWord('CUT DRUMS')).toBe(true);
    expect(isAnnotationWord('CUT BASS')).toBe(true);
    expect(isAnnotationWord('CUT SKANK')).toBe(true);
    expect(isAnnotationWord('LEAD ON')).toBe(true);
    expect(isAnnotationWord('BASS ON')).toBe(true);
    expect(isAnnotationWord('TRANSPO +4')).toBe(true);
    expect(isAnnotationWord('DOUX')).toBe(true);
    expect(isAnnotationWord('CRESC')).toBe(true);
    expect(isAnnotationWord('FORTE')).toBe(true);
    // NO SKANK / NO BASS / NAPPES (demande Eric 06/10).
    expect(isAnnotationWord('NO SKANK')).toBe(true);
    expect(isAnnotationWord('no skank')).toBe(true);
    expect(isAnnotationWord('NO BASS')).toBe(true);
    expect(isAnnotationWord('NAPPES')).toBe(true);
    expect(isAnnotationWord('NAPPES PAD')).toBe(true);
    // Variantes underscore / tiret : même vocabulaire (séparateurs ignorés).
    expect(isAnnotationWord('NO_SKANK')).toBe(true);
    expect(isAnnotationWord('NO-SKANK')).toBe(true);
    expect(isAnnotationWord('NO_BASS')).toBe(true);
    expect(isAnnotationWord('NAPPES_PAD')).toBe(true);
    expect(isAnnotationWord('NAPPES-PAD')).toBe(true);
    // Les paroles libres restent ignorées (aucune action musicale).
    expect(isAnnotationWord('Bébé je t’aime')).toBe(false);
  });

  it('est transmise au serveur comme événement de structure', () => {
    const g = parseGrille('1:Dm 1:Dm\n** GIMIC\n1:Am 1:Am', 133);
    expect(g.structure).toEqual([{ beat: 8, mark: 'GIMIC', depth: 0 }]);
  });

  it('s’utilise aussi en balise encadrante <GIMIC> … </GIMIC>', () => {
    const g = parseGrille('1:C 1:C\n<GIMIC>\n1:F 1:G\n</GIMIC>', 120);
    expect(g.structure).toEqual([{ beat: 8, mark: 'GIMIC', end_beat: 16, depth: 0 }]);
  });
});

describe('Citations de sections — le parseur développe la DÉFINITION (14/09)', () => {
  it('les accords de la citation apparaissent dans la grille', () => {
    const g = parseGrille('<Couplet>\n1:C 1:F\n</Couplet>\n<Couplet/>', 120);
    expect(g.chords.map(c => c.chiffrage)).toEqual(['C', 'F', 'C', 'F']);
    expect(g.chords[3].time).toBe(1); // « 1:C » = ronde = 1 mesure
  });

  it('la position des balises reste cohérente (lecture/export)', () => {
    const g = parseGrille('<Couplet>\n1:C 1:F\n</Couplet>\n<Couplet/>', 120);
    // 4 accords d'une mesure chacun → 4 rondes cumulées.
    expect(g.chords.reduce((a, c) => a + c.time, 0)).toBe(4);
    // L'expansion se voit dans la STRUCTURE aussi (2 occurrences de Couplet).
    expect(g.sections?.map(x => x.tag)).toEqual(['Couplet', 'Couplet']);
  });
});

describe('Capsules groupées par balise — avec une CITATION (14/09)', () => {
  it('la ligne <Couplet/> ouvre bien un GROUPE (et n’est pas comptée comme accord)', () => {
    const g = grilleGroups('<Couplet>\n1:C 1:F\n</Couplet>\n<Couplet/>');
    expect(g.map(x => x.tag)).toEqual(['Couplet', 'Couplet']);
    expect(g[0].indices).toEqual([0, 1]);
    expect(g[1].indices).toEqual([2, 3]);
  });

  it('les indices des groupes correspondent aux accords de parseGrille', () => {
    const input = '<Couplet>\n1:C 1:F\n</Couplet>\n<Refrain>\n1:G\n</Refrain>\n<Couplet/>';
    const parsed = parseGrille(input, 120);
    const groups = grilleGroups(input);
    const flat = groups.flatMap(x => x.indices);
    expect(flat).toEqual(parsed.chords.map((_, i) => i));
    expect(groups.map(x => x.tag)).toEqual(['Couplet', 'Refrain', 'Couplet']);
  });
});

describe('Citation sans définition — pas de section fantôme « Tag/ »', () => {
  it('normalise le nom de balise auto-fermée', () => {
    const g = parseGrille('<PartieA>\n1:C\n</PartieA>\n<PartieB/>', 120);
    expect(g.sections?.some(x => x.tag === 'PartieA/')).toBe(false);
    expect(g.sections?.some(x => x.tag === 'PartieB/')).toBe(false);
    expect(g.chords.map(c => c.chiffrage)).toEqual(['C']);
  });
});

describe('<TEMPO> — tempo déclaré DANS le texte (source de vérité)', () => {
  it('lit <TEMPO 141> et l’applique', () => {
    const g = parseGrille('<TEMPO 141>\n1:Cm 1:Fm', 120);
    expect(g.tempo).toBe(141);
    expect(g.chords.map(c => c.chiffrage)).toEqual(['Cm', 'Fm']);
  });

  it('accepte <TEMPO=141> et <TEMPO:141>', () => {
    expect(parseGrille('<TEMPO=108>\n1:C', 120).tempo).toBe(108);
    expect(parseGrille('<TEMPO:96>\n1:C', 120).tempo).toBe(96);
  });

  it('accepte un tempo décimal (<TEMPO 172.65> / virgule)', () => {
    const g = parseGrille('<TEMPO 172.65>\n1:C', 120);
    expect(g.tempo).toBe(172.65);
    expect(g.tempoMap).toEqual([{ beat: 0, bpm: 172.65 }]);
    expect(parseGrille('<TEMPO 172,65>\n1:C', 120).tempo).toBe(172.65);
    // Plus de 2 décimales : refusé (tempo fourni conservé)
    expect(parseGrille('<TEMPO 172.655>\n1:C', 120).tempo).toBe(120);
    expect(parseGrille('<TEMPO 172.65>\n1:C', 120).structure?.some(s => (s.tag || '').startsWith('TEMPO'))).toBe(false);
  });

  it('sans annotation, garde le tempo fourni', () => {
    expect(parseGrille('1:C', 77).tempo).toBe(77);
  });

  it('ignore une valeur hors bornes (20..300)', () => {
    expect(parseGrille('<TEMPO 999>\n1:C', 120).tempo).toBe(120);
  });

  it('ne crée ni section ni événement de structure', () => {
    const g = parseGrille('<TEMPO 141>\n<Couplet>\n1:C\n</Couplet>', 120);
    expect(g.tempo).toBe(141);
    expect(g.sections?.map(s => s.tag)).toEqual(['Couplet']);
    expect(g.structure?.some(s => (s.tag || '').startsWith('TEMPO'))).toBe(false);
  });
});

describe('Enveloppe de style <REGGAE>…</REGGAE> + <TEMPO>', () => {
  it('encadre TOUTE la plage et conserve les accords', () => {
    const txt = '<TEMPO 141>\n<REGGAE>\n<Couplet>\n1:Cm 1:Fm\n</Couplet>\n</REGGAE>';
    const g = parseGrille(txt, 120);
    expect(g.tempo).toBe(141);
    expect(g.chords.map(c => c.chiffrage)).toEqual(['Cm', 'Fm']);
    const ev = (g.structure ?? []).filter(e => e.mark === 'REGGAE');
    expect(ev).toHaveLength(1);
    expect(ev[0].beat).toBe(0);
    expect(ev[0].end_beat).toBe(8); // 2 accords × 4 temps, jusqu'à la fermeture
  });

  it('la fermeture manquante court jusqu’à la fin (pas de perte)', () => {
    const g = parseGrille('<TEMPO 100>\n<REGGAE>\n1:C 1:G', 120);
    expect(g.chords).toHaveLength(2);
    expect(g.tempo).toBe(100);
  });
});

describe('<TEMPO> — plusieurs tempi dans le même texte', () => {
  it('chaque balise crée un événement ; le tempo au beat 0 est le premier', () => {
    const g = parseGrille('<TEMPO 140>\n1:C 1:F\n<TEMPO 160>\n1:G 1:C', 120);
    expect(g.tempoMap).toEqual([{ beat: 0, bpm: 140 }, { beat: 8, bpm: 160 }]);
    expect(g.tempo).toBe(140);
    expect(g.chords).toHaveLength(4);
  });

  it('un seul tempo → une carte à un événement', () => {
    const g = parseGrille('<TEMPO 96>\n1:C', 120);
    expect(g.tempoMap).toEqual([{ beat: 0, bpm: 96 }]);
    expect(g.tempo).toBe(96);
  });

  it('carte de tempi décimaux', () => {
    const g = parseGrille('<TEMPO 172.65>\n1:C 1:F\n<TEMPO 160.5>\n1:G 1:C', 120);
    expect(g.tempoMap).toEqual([{ beat: 0, bpm: 172.65 }, { beat: 8, bpm: 160.5 }]);
  });
});

describe('<Lyrics> — TEXTE LIBRE multi-lignes (30/10/2026)', () => {
  const input = [
    '<Intro>', '1:C 1:G', '</Intro>',
    '<Lyrics>',
    '   Voila mon texte',
    '   avec un retour chariot',
    '</Lyrics>',
    '<Couplet>', '1:Am 1:F', '</Couplet>',
  ].join('\n');

  it('les lignes de paroles ne sont PAS parsee comme des accords', () => {
    expect(parseGrille(input).chords).toHaveLength(4); // C G Am F
  });

  it('les paroles sont conservees dans la section, ligne par ligne', () => {
    const sec = (parseGrille(input).sections ?? []).find(s => /lyrics/i.test(s.tag ?? ''));
    expect(sec?.lines).toContain('Voila mon texte');
    expect(sec?.lines).toContain('avec un retour chariot');
  });

  it('grilleGroups ignore les paroles : indices alignes sur les accords', () => {
    const total = grilleGroups(input).reduce((a, x) => a + x.indices.length, 0);
    expect(total).toBe(parseGrille(input).chords.length);
  });

  it('inputSegments conserve chaque ligne de paroles en RAW', () => {
    const segs = inputSegments(input);
    const raws = segs.filter(s => s.kind === 'raw').map(s => s.text ?? '');
    expect(raws.some(x => x.includes('Voila mon texte'))).toBe(true);
    expect(raws.some(x => x.includes('avec un retour chariot'))).toBe(true);
  });

  it('hors <Lyrics>, une ligne de texte reste une erreur d accord (comportement inchange)', () => {
    expect(() => parseGrille('<Couplet>\nBonjour tout le monde\n</Couplet>')).toThrow();
  });
});
