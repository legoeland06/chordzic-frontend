/**
 * Tests du catalogue d'annotations (panneau 🏷️ du champ d'édition).
 *
 * Le vocabulaire est servi par le serveur (GET /annotations, source unique
 * de vérité côté générateur) : on vérifie ici la transformation des fiches,
 * la paire de balises insérée au curseur et le regroupement par catégorie.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  annotationTag,
  annotationTagPair,
  clearAnnotationsCache,
  fetchAnnotations,
  groupByCategory,
  normalizeAnnotInfo,
  type AnnotInfo,
} from './annotations';

const A = (label: string, category: string, extra: Partial<AnnotInfo> = {}): AnnotInfo => ({
  kind: label, label, category, words: [label], effect: 'effet', example: 'ex', ...extra,
});

afterEach(() => {
  clearAnnotationsCache();
  vi.unstubAllGlobals();
});

describe('annotationTagPair — insertion au curseur', () => {
  it('produit une paire de balises (fermeture en dessous, contenu indenté)', () => {
    const { text, cursorOffset } = annotationTagPair('FILL');
    expect(text).toBe('<FILL>\n    \n</FILL>');
    // Curseur placé DANS la paire (après l'indentation de 4 espaces)
    expect(text.slice(0, cursorOffset)).toBe('<FILL>\n    ');
  });

  it('accepte les annotations multi-mots (tag avec espace)', () => {
    const { text, cursorOffset } = annotationTagPair('DRUMS ONLY');
    expect(text).toBe('<DRUMS ONLY>\n    \n</DRUMS ONLY>');
    expect(text.slice(0, cursorOffset)).toBe('<DRUMS ONLY>\n    ');
  });

  it('tolère les espaces autour du nom et annotationTag donne la balise brute', () => {
    expect(annotationTagPair('  WB  ').text).toBe('<WB>\n    \n</WB>');
    expect(annotationTag('BREAK CYMBAL')).toBe('<BREAK CYMBAL>');
  });
});

describe('normalizeAnnotInfo', () => {
  it('valide une fiche complète', () => {
    const info = normalizeAnnotInfo({
      kind: 'FILL', label: 'FILL', category: 'Fills', words: ['FILL', 'ROLL'],
      effect: 'fill de batterie', example: '** FILL',
    });
    expect(info).toMatchObject({ kind: 'FILL', label: 'FILL', words: ['FILL', 'ROLL'] });
  });

  it('rejette une fiche sans libellé et complète les champs manquants', () => {
    expect(normalizeAnnotInfo(null)).toBeNull();
    expect(normalizeAnnotInfo({ label: '  ' })).toBeNull();
    const partiel = normalizeAnnotInfo({ label: 'BREAK' });
    expect(partiel).toMatchObject({ kind: 'BREAK', category: 'Annotations', words: [], effect: '' });
  });

  it('ignorent les mots non textuels', () => {
    const info = normalizeAnnotInfo({ label: 'X', words: ['A', 42, null, 'B'] });
    expect(info?.words).toEqual(['A', 'B']);
  });
});

describe('fetchAnnotations — catalogue servi par le serveur', () => {
  it('récupère /annotations et met en cache (un seul appel réseau)', async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL) => new Response(JSON.stringify([
      { kind: 'FILL', label: 'FILL', category: 'Fills', words: ['FILL'], effect: 'e', example: 'x' },
      { kind: 'SOLO', label: 'SOLO', category: 'Jeu', words: ['SOLO'], effect: 'e2', example: 'y' },
    ]), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchAnnotations();
    expect(first.map(a => a.label)).toEqual(['FILL', 'SOLO']);
    const second = await fetchAnnotations();
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/annotations');
  });

  it('force=true re-tire le catalogue', async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL) => new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await fetchAnnotations();
    await fetchAnnotations(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('erreur serveur → rejet (le panneau affiche un « Réessayer »)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })));
    await expect(fetchAnnotations()).rejects.toThrow('/annotations');
  });
});

describe('groupByCategory', () => {
  it('regroupe en conservant l’ordre du serveur', () => {
    const groups = groupByCategory([
      A('FILL', 'Fills & montées'),
      A('BUILD', 'Fills & montées'),
      A('BREAK', 'Coupures'),
      A('SOLO', 'Jeu & rôles'),
      A('DROP', 'Coupures'),
    ]);
    expect(groups.map(g => g.category)).toEqual(['Fills & montées', 'Coupures', 'Jeu & rôles']);
    expect(groups[0].items.map(i => i.label)).toEqual(['FILL', 'BUILD']);
    expect(groups[1].items.map(i => i.label)).toEqual(['BREAK', 'DROP']);
  });

  it('liste vide → aucun groupe', () => {
    expect(groupByCategory([])).toEqual([]);
  });
});
