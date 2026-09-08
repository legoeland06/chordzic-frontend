/**
 * Tests de ChordGrid (mode Live, jsdom) — capsules groupées par structure,
 * FUSION des accords identiques consécutifs (largeur ∝ durée totale) :
 * - les en-têtes de sections (<Couplet>, <Refrain>) apparaissent ;
 * - chaque run = une capsule (chiffrage affiché UNE fois, largeur ∝ durée) ;
 * - fonctionnalités conservées au niveau du run : clic → modal (avec la
 *   durée TOTALE de la capsule), ✕ → supprime tout le run, drag & drop du
 *   run entier (désactivé en lecture), accord en cours surligné ;
 * - drop refusé hors du bloc d'origine ; repli sûr input/chords désalignés ;
 * - régression : grille vide → remplie sans crash (ordre des hooks stable).
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import ChordGrid from './ChordGrid';
import { parseGrille } from '../types/chord';
import { contentMinWidthPx } from '../lib/chordCapsule';

interface GridOpts {
  input: string;
  chordsCount?: number;
  highlighted?: number;
  playing?: boolean;
  dragIdx?: number | null;
  onDelete?: (indices: number[]) => void;
  onDrop?: (idx: number) => void;
  onClick?: (c: unknown, beats: number) => void;
}

function renderGrid(opts: GridOpts): Root {
  const { input, chordsCount, highlighted = -1, playing = false, dragIdx = null, onDelete, onDrop, onClick } = opts;
  const grille = parseGrille(input);
  const chords = grille.chords.slice(0, chordsCount ?? grille.chords.length);
  const root = createRoot(document.body);
  act(() => {
    root.render(
      <ChordGrid
        chords={chords}
        input={input}
        highlighted={highlighted}
        playing={playing}
        dragIdx={dragIdx}
        tempo={100}
        onClickChord={(onClick ?? vi.fn()) as never}
        onDragStart={vi.fn()}
        onDragOver={vi.fn()}
        onDrop={onDrop ?? vi.fn()}
        onDragEnd={vi.fn()}
        onDeleteRun={onDelete ?? vi.fn()}
      />,
    );
  });
  return root;
}

/** Les capsules (une par RUN, identifiées par data-testid="cap-<start>"). */
function capsules(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="cap-"]'));
}

/** Textes des en-têtes de groupe (le CSS uppercase n'affecte pas le textContent). */
function groupHeaders(): string[] {
  return Array.from(document.querySelectorAll('span'))
    .map(s => s.textContent ?? '')
    .map(t => t.trim())
    .filter(t => /^(Intro|Couplet|Refrain|Pont)( \d+)?$/.test(t));
}

function chordSpans(): HTMLElement[] {
  // 1er span de chaque bouton = le CHIFFRAGE (le 2e éventuel = notes)
  return Array.from(document.querySelectorAll<HTMLElement>('button[title^="Voir les détails"]'))
    .map(btn => btn.querySelector('span') as HTMLElement);
}

describe('<ChordGrid /> — capsules groupées + fusion des identiques', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('affiche une capsule par accord distinct avec son chiffrage complet', () => {
    renderGrid({ input: '4:Cm7 4:G 2:Am 2:F' });
    expect(capsules()).toHaveLength(4);
    const texts = chordSpans().map(s => s.textContent);
    expect(texts).toEqual(['Cm7', 'G', 'Am', 'F']);
  });

  it('FUSIONNE les accords identiques consécutifs : une capsule, largeur ∝ durée', () => {
    // 1:Cm7x4 = 4 rondes identiques → UNE capsule de 4 × 4 temps = 16 temps.
    renderGrid({ input: '1:Cm7x4' });
    const caps = capsules();
    expect(caps).toHaveLength(1);
    expect(chordSpans().map(s => s.textContent)).toEqual(['Cm7']); // affiché UNE fois
    // Largeur RESPONSIVE : 16 temps × var(--cap-beat) (l'échelle s'adapte
    // à l'écran — jamais moins que le contenu).
    expect(caps[0].style.width).toBe(`max(calc(16 * var(--cap-beat)), ${contentMinWidthPx('Cm7')}px)`);
    // Badge durée totale dans la capsule
    expect(caps[0].textContent).toContain('16 t');
  });

  it('2:Dm = moitié moins large qu’une capsule normale (4 temps) ; 2:Dmx2 = normale', () => {
    renderGrid({ input: '1:C 2:Dm 1:G 2:Dmx2' });
    const caps = capsules();
    expect(caps).toHaveLength(4); // [C] [Dm] [G] [Dm×2]
    // Largeurs ∝ durée via la variable responsive (le ratio exact est testé
    // en pur dans chordCapsule.test — capsuleWidthPx).
    const w = (i: number) => caps[i].style.width;
    expect(w(1)).toContain('calc(2 * var(--cap-beat))'); // 2:Dm = moitié
    expect(w(0)).toContain('calc(4 * var(--cap-beat))'); // 1:C = capsule normale
    expect(w(3)).toContain('calc(4 * var(--cap-beat))'); // 2:Dmx2 = normale
    expect(caps[3].textContent).toContain('4 t');        // badge durée cumulée
  });

  it('fusionne les séquences identiques entre des accords différents (par groupes)', () => {
    renderGrid({ input: '1:C 1:C 1:G 1:C' });
    const caps = capsules();
    expect(caps).toHaveLength(3); // [C×2] [G] [C]
    expect(chordSpans().map(s => s.textContent)).toEqual(['C', 'G', 'C']);
  });

  it('groupe les accords par section avec les en-têtes colorés', () => {
    renderGrid({
      input: '<Intro>\n1:C\n</Intro>\n<Couplet>\n1:F 1:G\n</Couplet>\n<Refrain>\n1:Am 1:Dm\n</Refrain>',
    });
    expect(groupHeaders()).toEqual(['Intro', 'Couplet', 'Refrain']);
    const texts = chordSpans().map(s => s.textContent);
    expect(texts).toEqual(['C', 'F', 'G', 'Am', 'Dm']);
  });

  it('les accords hors balise restent affichés (bloc sans en-tête)', () => {
    renderGrid({ input: '<Couplet>\n1:C\n</Couplet>\n1:G 1:Am' });
    expect(groupHeaders()).toEqual(['Couplet']);
    const texts = chordSpans().map(s => s.textContent);
    expect(texts).toEqual(['C', 'G', 'Am']);
  });

  it('sans balise : aucune en-tête, capsules côte à côte', () => {
    renderGrid({ input: '1:C 1:G' });
    expect(groupHeaders()).toEqual([]);
    expect(capsules()).toHaveLength(2);
  });

  it('COMPACTE les sections identiques consécutives : « Couplet ×2 », contenu UNE fois', () => {
    // Deux blocs Couplet strictement identiques (accords + durées) → un seul
    // affichage avec badge ×2 ; la lecture, elle, garde les 4 accords.
    renderGrid({
      input: '<Couplet>\n1:C 1:G\n</Couplet>\n<Couplet>\n1:C 1:G\n</Couplet>',
    });
    const heads = Array.from(document.querySelectorAll('span'))
      .map(s => s.textContent ?? '')
      .map(t => t.trim())
      .filter(t => /^(Couplet|Refrain)( \d+)?$/.test(t));
    expect(heads).toEqual(['Couplet']);        // UN seul en-tête
    expect(capsules()).toHaveLength(2);        // contenu affiché une fois (C, G)
    expect(document.body.textContent).toContain('×2');
    expect(chordSpans().map(s => s.textContent)).toEqual(['C', 'G']);
  });

  it('ne compacte PAS deux couplets au contenu différent', () => {
    renderGrid({
      input: '<Couplet>\n1:C\n</Couplet>\n<Couplet>\n1:G\n</Couplet>',
    });
    const heads = Array.from(document.querySelectorAll('span'))
      .map(s => s.textContent ?? '')
      .map(t => t.trim())
      .filter(t => /^(Couplet)( \d+)?$/.test(t));
    expect(heads).toEqual(['Couplet', 'Couplet 2']);
    expect(capsules()).toHaveLength(2);
  });

  it('gère les sections répétées (Couplet 1, Couplet 2)', () => {
    renderGrid({
      input: '<Couplet>\n1:C\n</Couplet>\n<Refrain>\n1:F\n</Refrain>\n<Couplet>\n1:G\n</Couplet>',
    });
    const heads = Array.from(document.querySelectorAll('span'))
      .map(s => s.textContent ?? '')
      .map(t => t.trim())
      .filter(t => /^(Couplet|Refrain)( \d+)?$/.test(t));
    expect(heads).toEqual(['Couplet', 'Refrain', 'Couplet 2']);
  });

  it('la police du chiffrage est calculée pour tenir dans la capsule (attribut style)', () => {
    renderGrid({ input: '4:C 4:Cmaj7 4:Cm7add11' });
    const spans = chordSpans();
    expect(spans[0].style.fontSize).toBe('15px');       // C (1 caractère)
    expect(spans[1].style.fontSize).toBe('12.5px');     // Cmaj7 (5 caractères)
    expect(spans[2].style.fontSize).toBe('8.5px');      // Cm7add11 (8 caractères)
  });

  it('clic sur une capsule FUSIONNÉE → onClickChord avec la durée TOTALE', () => {
    const onClick = vi.fn();
    renderGrid({ input: '1:Cm7x4 1:G', onClick });
    const btns = Array.from(document.querySelectorAll<HTMLElement>('button[title^="Voir les détails"]'));
    act(() => { btns[0].dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0][0].chiffrage).toBe('Cm7');
    expect(onClick.mock.calls[0][1]).toBe(16); // 4 rondes = 16 temps
  });

  it('✕ sur une capsule fusionnée → onDeleteRun avec TOUTES les occurrences', () => {
    const onDelete = vi.fn();
    renderGrid({ input: '1:C 1:C 1:C 1:G', onDelete });
    const dels = Array.from(document.querySelectorAll<HTMLElement>('button[title^="Supprimer cet accord"]'));
    expect(dels).toHaveLength(2); // run C×3 + run G
    act(() => { dels[0].dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(onDelete).toHaveBeenCalledWith([0, 1, 2]);
  });

  it('drag désactivé pendant la lecture ; capsule fantôme pendant le drag', () => {
    const root = renderGrid({ input: '1:C 1:C 1:G', playing: true, dragIdx: 1 });
    const caps = capsules();
    expect(caps[0].getAttribute('draggable')).toBe('false'); // run C×2 (contient dragIdx 1)
    expect(caps[0].className).toContain('opacity-40');       // fantôme = run C×2
    expect(caps[1].className).not.toContain('opacity-40');
    act(() => { root.unmount(); });
    renderGrid({ input: '1:C 1:C 1:G', playing: false });
    expect(capsules()[0].getAttribute('draggable')).toBe('true');
  });

  it('l’accord en cours de lecture est surligné (ring ambre) sur SA capsule', () => {
    renderGrid({ input: '1:C 1:C 1:G 1:Am', highlighted: 1 }); // 2e C → capsule du run C×2
    const caps = capsules();
    expect(caps[0].className).toContain('ring-amber-400');
    expect(caps[1].className).not.toContain('ring-amber-400');
  });

  it('contour blanc #ffffff au survol (classe hover dédiée, sauf accord en cours)', () => {
    renderGrid({ input: '1:C 1:G 1:Am', highlighted: 1 });
    const caps = capsules();
    expect(caps[0].className).toContain('hover:border-white!');
    expect(caps[2].className).toContain('hover:border-white!');
    expect(caps[1].className).not.toContain('hover:border-white!');
  });

  it('avec balises : chaque GROUPE a sa couleur — Couplet 1 ≠ Couplet 2', () => {
    renderGrid({
      input: '<Couplet>\n1:C 1:G\n</Couplet>\n<Refrain>\n1:Am 1:F\n</Refrain>\n<Couplet>\n1:Dm\n</Couplet>',
    });
    const spans = chordSpans();
    const colorOf = (i: number) => spans[i].style.color;
    expect(colorOf(0)).toBe(colorOf(1)); // Couplet 1 : C et G
    expect(colorOf(2)).toBe(colorOf(3)); // Refrain : Am et F
    expect(colorOf(0)).not.toBe(colorOf(2));
    expect(colorOf(0)).not.toBe(colorOf(4)); // Couplet 1 ≠ Couplet 2
    expect(colorOf(2)).not.toBe(colorOf(4));
  });

  it('sans balise : palette cyclique (chaque accord sa couleur)', () => {
    renderGrid({ input: '1:C 1:G 1:Am' });
    const colors = chordSpans().map(s => s.style.color);
    expect(new Set(colors).size).toBe(3);
  });

  it('le drop est REFUSÉ hors du bloc d’origine (la structure est préservée)', () => {
    const onDrop = vi.fn();
    const input = '<Couplet>\n1:C 1:G\n</Couplet>\n<Refrain>\n1:Am 1:F\n</Refrain>';
    renderGrid({ input, dragIdx: 0, onDrop }); // dragIdx = C (bloc Couplet)
    const caps = capsules();
    const dropOn = (el: HTMLElement) => {
      act(() => { el.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true })); });
    };
    dropOn(caps[1]); // G — même bloc
    expect(onDrop).toHaveBeenCalledWith(1);
    dropOn(caps[2]); // Am — bloc Refrain
    dropOn(caps[3]); // F — bloc Refrain
    expect(onDrop).toHaveBeenCalledTimes(1);
  });

  it('sans structure (un seul bloc), le drop reste global', () => {
    const onDrop = vi.fn();
    renderGrid({ input: '1:C 1:G 1:Am', dragIdx: 0, onDrop });
    act(() => { capsules()[2].dispatchEvent(new Event('drop', { bubbles: true, cancelable: true })); });
    expect(onDrop).toHaveBeenCalledWith(2);
  });

  it('repli sûr si l’input n’est pas aligné sur chords (debounce) : aucune en-tête', () => {
    renderGrid({ input: '1:C 1:G\n<Refrain>\n1:F 1:Dm\n</Refrain>', chordsCount: 3 });
    expect(groupHeaders()).toEqual([]);
    expect(capsules()).toHaveLength(3);
    const texts = chordSpans().map(s => s.textContent);
    expect(texts).toEqual(['C', 'G', 'F']);
  });

  it('grille vide → grille remplie : pas de crash (ordre des hooks stable)', () => {
    // Régression 08/09 (écran noir) : le composant rend null quand chords est
    // vide ; les hooks appelés ensuite devaient rester stables entre renders.
    const root = createRoot(document.body);
    const base = {
      highlighted: -1, playing: false, dragIdx: null, tempo: 100,
      onClickChord: vi.fn() as never, onDragStart: vi.fn(), onDragOver: vi.fn(),
      onDrop: vi.fn(), onDragEnd: vi.fn(), onDeleteRun: vi.fn(),
    };
    act(() => { root.render(<ChordGrid chords={[]} input="" {...base} />); });
    expect(capsules()).toHaveLength(0);
    act(() => {
      root.render(<ChordGrid chords={parseGrille('1:C 1:G').chords} input="1:C 1:G" {...base} />);
    });
    expect(capsules()).toHaveLength(2);
    act(() => { root.unmount(); });
  });
});
