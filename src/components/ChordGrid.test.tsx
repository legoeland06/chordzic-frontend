/**
 * Tests de ChordGrid (mode Live, jsdom) — capsules groupées par structure :
 * - les en-têtes de sections (<Couplet>, <Refrain>) apparaissent ;
 * - chaque accord est dans sa capsule (chiffrage complet, police calculée
 *   pour tenir — le débordement est vérifié par chordCapsule.test) ;
 * - fonctionnalités conservées : clic → modal détail, ✕ → suppression,
 *   drag désactivé pendant la lecture, accord en cours surligné ;
 * - repli sûr quand l'input n'est pas aligné sur chords (debounce).
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import ChordGrid from './ChordGrid';
import { parseGrille } from '../types/chord';

interface GridOpts {
  input: string;
  chordsCount?: number;
  highlighted?: number;
  playing?: boolean;
  dragIdx?: number | null;
  onDelete?: (idx: number) => void;
  onDrop?: (idx: number) => void;
}

function renderGrid(opts: GridOpts): Root {
  const { input, chordsCount, highlighted = -1, playing = false, dragIdx = null, onDelete, onDrop } = opts;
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
        onClickChord={vi.fn()}
        onDragStart={vi.fn()}
        onDragOver={vi.fn()}
        onDrop={onDrop ?? vi.fn()}
        onDragEnd={vi.fn()}
        onDeleteChord={onDelete ?? vi.fn()}
      />,
    );
  });
  return root;
}

/** Les capsules (conteneurs w-16 h-16 rounded-xl). */
function capsules(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('div.w-16.h-16'));
}

/** Textes des en-têtes de groupe présents dans le document (le CSS uppercase
 *  n'affecte PAS le textContent — on compare les libellés capitalisés). */
function groupHeaders(): string[] {
  return Array.from(document.querySelectorAll('span'))
    .map(s => s.textContent ?? '')
    .map(t => t.trim())
    .filter(t => /^(Intro|Couplet|Refrain|Pont)( \d+)?$/.test(t));
}

function chordSpans(): HTMLElement[] {
  // 1er span de chaque bouton = le CHIFFRAGE (le 2e éventuel = notes)
  return Array.from(document.querySelectorAll<HTMLElement>('button[title="Voir les détails"]'))
    .map(btn => btn.querySelector('span') as HTMLElement);
}

describe('<ChordGrid /> — capsules groupées par structure', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('affiche une capsule par accord avec son chiffrage complet', () => {
    renderGrid({ input: '4:Cm7 4:G 2:Am 2:F' });
    expect(capsules()).toHaveLength(4);
    const texts = chordSpans().map(s => s.textContent);
    expect(texts).toEqual(['Cm7', 'G', 'Am', 'F']);
  });

  it('groupe les accords par section avec les en-têtes colorés', () => {
    renderGrid({
      input: '<Intro>\n4:C\n</Intro>\n<Couplet>\n4:F 4:G\n</Couplet>\n<Refrain>\n4:Am 4:Dm\n</Refrain>',
    });
    expect(groupHeaders()).toEqual(['Intro', 'Couplet', 'Refrain']);
    // Ordre des capsules = ordre des accords (les index restent alignés)
    const texts = chordSpans().map(s => s.textContent);
    expect(texts).toEqual(['C', 'F', 'G', 'Am', 'Dm']);
  });

  it('les accords hors balise restent affichés (bloc sans en-tête)', () => {
    renderGrid({ input: '<Couplet>\n4:C\n</Couplet>\n4:G 4:Am' });
    expect(groupHeaders()).toEqual(['Couplet']);
    const texts = chordSpans().map(s => s.textContent);
    expect(texts).toEqual(['C', 'G', 'Am']);
  });

  it('sans balise : aucune en-tête, capsules côte à côte', () => {
    renderGrid({ input: '4:C 4:G' });
    expect(groupHeaders()).toEqual([]);
    expect(capsules()).toHaveLength(2);
  });

  it('gère les sections répétées (Couplet 1, Couplet 2)', () => {
    renderGrid({
      input: '<Couplet>\n4:C\n</Couplet>\n<Refrain>\n4:F\n</Refrain>\n<Couplet>\n4:G\n</Couplet>',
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

  it('clic sur le chiffrage → onClickChord (modal détail) ; silence exclu', () => {
    const onClick = vi.fn();
    const input = '4:Cm7 4:_ 4:G';
    const grille = parseGrille(input);
    const chords = grille.chords.slice(0, 2); // Cm7 + silence
    const root = createRoot(document.body);
    act(() => {
      root.render(
        <ChordGrid
          chords={chords} input={input} highlighted={-1} playing={false} dragIdx={null} tempo={100}
          onClickChord={onClick} onDragStart={vi.fn()} onDragOver={vi.fn()} onDrop={vi.fn()}
          onDragEnd={vi.fn()} onDeleteChord={vi.fn()}
        />,
      );
    });
    const btns = Array.from(document.querySelectorAll<HTMLElement>('button[title="Voir les détails"]'));
    expect(btns).toHaveLength(2);
    act(() => { btns[0].dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0][0].chiffrage).toBe('Cm7');
    act(() => { btns[1].dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(onClick).toHaveBeenCalledTimes(1); // silence : pas de modal
  });

  it('✕ → onDeleteChord avec le bon index', () => {
    const onDelete = vi.fn();
    renderGrid({ input: '4:C 4:G 4:Am', onDelete });
    const dels = Array.from(document.querySelectorAll<HTMLElement>('button[title="Supprimer cet accord"]'));
    expect(dels).toHaveLength(3);
    act(() => { dels[1].dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(onDelete).toHaveBeenCalledWith(1);
  });

  it('drag désactivé pendant la lecture ; capsule fantôme pendant le drag', () => {
    const root = renderGrid({ input: '4:C 4:G', playing: true, dragIdx: 1 });
    const caps = capsules();
    expect(caps[0].getAttribute('draggable')).toBe('false');
    expect(caps[1].getAttribute('draggable')).toBe('false');
    expect(caps[1].className).toContain('opacity-40');
    act(() => { root.unmount(); });
    renderGrid({ input: '4:C 4:G', playing: false });
    expect(capsules()[0].getAttribute('draggable')).toBe('true');
  });

  it("l'accord en cours de lecture est surligné (ring ambre)", () => {
    renderGrid({ input: '4:C 4:G 4:Am', highlighted: 1 });
    const caps = capsules();
    expect(caps[1].className).toContain('ring-amber-400');
    expect(caps[0].className).not.toContain('ring-amber-400');
  });

  it('repli sûr si l’input n’est pas aligné sur chords (debounce) : aucune en-tête', () => {
    // chords = 3 accords mais input ne produit que 2 blocs → total 4 ≠ 3 :
    // on replie sur un bloc unique sans en-tête (indices toujours exacts).
    renderGrid({ input: '4:C 4:G\n<Refrain>\n4:F 4:Dm\n</Refrain>', chordsCount: 3 });
    expect(groupHeaders()).toEqual([]);
    expect(capsules()).toHaveLength(3);
    const texts = chordSpans().map(s => s.textContent);
    expect(texts).toEqual(['C', 'G', 'F']);
  });

  it('avec balises : chaque GROUPE a sa couleur — Couplet 1 ≠ Couplet 2, les accords d’un même bloc la partagent', () => {
    renderGrid({
      input: '<Couplet>\n4:C 4:G\n</Couplet>\n<Refrain>\n4:Am 4:F\n</Refrain>\n<Couplet>\n4:Dm\n</Couplet>',
    });
    const spans = chordSpans();
    const colorOf = (i: number) => spans[i].style.color;
    // Même bloc → même couleur
    expect(colorOf(0)).toBe(colorOf(1)); // Couplet 1 : C et G
    expect(colorOf(2)).toBe(colorOf(3)); // Refrain : Am et F
    // Blocs différents → couleurs différentes (même tag compris)
    expect(colorOf(0)).not.toBe(colorOf(2)); // Couplet ≠ Refrain
    expect(colorOf(0)).not.toBe(colorOf(4)); // Couplet 1 ≠ Couplet 2
    expect(colorOf(2)).not.toBe(colorOf(4)); // Refrain ≠ Couplet 2
    expect(colorOf(0)).toMatch(/^rgb\(/);
  });

  it('sans balise : palette cyclique (chaque accord sa couleur)', () => {
    renderGrid({ input: '4:C 4:G 4:Am' });
    const spans = chordSpans();
    const colors = spans.map(s => s.style.color);
    expect(new Set(colors).size).toBe(3);
  });

  it('contour blanc #ffffff au survol (classe hover dédiée, sauf accord en cours)', () => {
    renderGrid({ input: '4:C 4:G 4:Am', highlighted: 1 });
    const caps = capsules();
    expect(caps[0].className).toContain('hover:border-white!');
    expect(caps[2].className).toContain('hover:border-white!');
    // L'accord en cours de lecture garde son anneau ambre (pas de hover blanc)
    expect(caps[1].className).not.toContain('hover:border-white!');
  });

  it('le drop est REFUSÉ hors du bloc d’origine (la structure est préservée)', () => {
    const onDrop = vi.fn();
    const input = '<Couplet>\n4:C 4:G\n</Couplet>\n<Refrain>\n4:Am 4:F\n</Refrain>';
    // dragIdx = 0 (C, bloc Couplet) : drop autorisé sur G (même bloc), refusé sur Am/F.
    renderGrid({ input, dragIdx: 0, onDrop });
    const caps = capsules();
    const dropOn = (el: HTMLElement) => {
      act(() => { el.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true })); });
    };
    dropOn(caps[1]); // G — même bloc
    expect(onDrop).toHaveBeenCalledWith(1);
    dropOn(caps[2]); // Am — bloc Refrain
    expect(onDrop).toHaveBeenCalledTimes(1); // aucun appel supplémentaire
    dropOn(caps[3]); // F — bloc Refrain
    expect(onDrop).toHaveBeenCalledTimes(1);
  });

  it('grille vide → grille remplie : pas de crash (ordre des hooks stable)', () => {
    // Régression 08/09 (écran noir) : le composant rend null quand chords est
    // vide ; les hooks appelés ensuite devaient rester stables entre renders.
    const root = createRoot(document.body);
    const base = {
      highlighted: -1, playing: false, dragIdx: null, tempo: 100,
      onClickChord: vi.fn(), onDragStart: vi.fn(), onDragOver: vi.fn(),
      onDrop: vi.fn(), onDragEnd: vi.fn(), onDeleteChord: vi.fn(),
    };
    act(() => { root.render(<ChordGrid chords={[]} input="" {...base} />); });
    expect(capsules()).toHaveLength(0);
    act(() => {
      root.render(<ChordGrid chords={parseGrille('4:C 4:G').chords} input="4:C 4:G" {...base} />);
    });
    expect(capsules()).toHaveLength(2);
    act(() => { root.unmount(); });
  });

  it('sans structure (un seul bloc), le drop reste global', () => {
    const onDrop = vi.fn();
    renderGrid({ input: '4:C 4:G 4:Am', dragIdx: 0, onDrop });
    act(() => { capsules()[2].dispatchEvent(new Event('drop', { bubbles: true, cancelable: true })); });
    expect(onDrop).toHaveBeenCalledWith(2);
  });
});
