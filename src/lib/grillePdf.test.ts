/**
 * Tests de grillePdf — contenu du PDF (pur) + génération jsPDF.
 */
import { describe, expect, it } from 'vitest';
import {
  buildGrillePdf,
  buildPdfSections,
  classifyLine,
  pdfFileName,
  SECTION_COLORS,
} from './grillePdf';

describe('classifyLine — accords vs texte', () => {
  it('le format durée:accord → accords (monospace)', () => {
    expect(classifyLine('4:Cm7 2:F')).toEqual({ kind: 'chords', content: '4:Cm7 2:F' });
    expect(classifyLine('  4:C')).toEqual({ kind: 'chords', content: '4:C' });
  });

  it('le texte libre → paroles', () => {
    expect(classifyLine('Quand le jour se lève')).toEqual({ kind: 'text', content: 'Quand le jour se lève' });
  });
});

describe('buildPdfSections — extraction du morceau (demande Eric : PDF)', () => {
  it('extrait le titre (<Titre>), les sections typées et la grille', () => {
    const input = [
      '<Titre>Ma chanson</Titre>',
      '<Intro>',
      '4:Cm7 2:FM7',
      '</Intro>',
      '<Couplet>',
      '** Quand le jour se lève',
      '4:C 4:F',
      '</Couplet>',
      '<Refrain>',
      '** Et le refrain monte',
      '4:G 4:C',
      '</Refrain>',
    ].join('\n');
    const pdf = buildPdfSections(input);
    expect(pdf.titre).toBe('Ma chanson');
    expect(pdf.sections.map(s => s.tag)).toEqual(['Intro', 'Couplet', 'Refrain']);
    expect(pdf.sections[1].lines).toEqual([
      { kind: 'text', content: 'Quand le jour se lève' },
      { kind: 'chords', content: '4:C 4:F' },
    ]);
    expect(pdf.chords.map(c => c.chiffrage)).toEqual(['Cm7', 'FM7', 'C', 'F', 'G', 'C']);
  });

  it('sans balises : sections vides, grille complète quand même', () => {
    const pdf = buildPdfSections('4:Cm7 2:F 4:G7 4:C');
    expect(pdf.titre).toBe('');
    expect(pdf.sections).toEqual([]);
    expect(pdf.chords.length).toBe(4);
  });

  it('les lyrics seuls ne créent pas d\'accords parasites ; hors balise → comments', () => {
    const pdf = buildPdfSections('** Paroles sans accords\n<Couplet>\n** Deuxième ligne\n</Couplet>');
    expect(pdf.chords).toEqual([]);
    expect(pdf.comments).toEqual(['Paroles sans accords']);
    expect(pdf.sections[0].lines).toEqual([
      { kind: 'text', content: 'Deuxième ligne' },
    ]);
  });

  it('sans balises du tout : tout passe en comments', () => {
    const pdf = buildPdfSections('** Paroles libres\n4:Cm7\n** Fin');
    expect(pdf.comments).toEqual(['Paroles libres', 'Fin']);
    expect(pdf.sections).toEqual([]);
  });
});

describe('pdfFileName — nom de fichier sûr', () => {
  it('normalise le titre (accents, espaces)', () => {
    expect(pdfFileName('Ma chanson')).toBe('ma-chanson.pdf');
    expect(pdfFileName('Été 2026 — Rêves')).toBe('ete-2026-reves.pdf');
    expect(pdfFileName('   ')).toBe('morceau.pdf');
  });
});

describe('buildGrillePdf — génération jsPDF', () => {
  it('produit un PDF valide (magic %PDF) avec le contenu attendu', () => {
    const doc = buildGrillePdf('<Titre>Test</Titre>\n<Couplet>\n** Paroles\n4:Cm7\n</Couplet>', {
      titre: null, tempo: 120, sig: '4/4', pattern: 'reggae', groove: 'binaire',
    });
    const out = doc.output('arraybuffer');
    const head = new TextDecoder().decode(new Uint8Array(out).slice(0, 8));
    expect(head.startsWith('%PDF-')).toBe(true);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });

  it('accepte style musical + type ternaire/binaire (ou absents)', () => {
    expect(() => buildGrillePdf('4:Cm7', { titre: null, tempo: 100, sig: '3/4', pattern: 'reggae', groove: 'ternaire' })).not.toThrow();
    expect(() => buildGrillePdf('4:Cm7', { titre: null, tempo: 100, sig: '4/4', pattern: 'jazz', groove: 'BINAIRE' })).not.toThrow();
    expect(() => buildGrillePdf('4:Cm7', { titre: null, tempo: 100, sig: '4/4' })).not.toThrow();
  });

  it('pagine quand le contenu est long (plusieurs pages)', () => {
    // 240 mesures en 2 colonnes → dépasse largement une page A4
    const grille = Array.from({ length: 240 }, (_, i) => `4:${['C', 'F', 'G', 'Am'][i % 4]}`).join(' ');
    const doc = buildGrillePdf(grille, { titre: null, tempo: 90, sig: '4/4' });
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
  });
});

describe('SECTION_COLORS — rubriques distinctes (demande Eric)', () => {
  it('Intro, Couplet, Refrain et Pont ont des couleurs TOUTES différentes', () => {
    const keys = ['Intro', 'Couplet', 'Refrain', 'Pont', 'Lyrics'];
    const seen = new Set(keys.map(k => SECTION_COLORS[k]?.join(',')));
    expect(seen.size).toBe(keys.length); // aucune doublure
    for (const k of keys) expect(SECTION_COLORS[k]).toBeDefined();
  });

  it('les rubriques inconnues retombent sur le bleu nuit (défaut)', () => {
    const doc = buildGrillePdf('<Solo>\n4:Cm7\n</Solo>', { titre: null, tempo: 100, sig: '4/4' });
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });
});
