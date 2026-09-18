/**
 * Tests ChordInput — insertion d'annotation au CURSEUR : le parent pose une
 * position dans `caretRequestRef`, le champ se focalise et place le caret à
 * cet endroit (à l'intérieur de la paire de balises insérée).
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import ChordInput from './ChordInput';

describe('ChordInput — caret demandé par le parent (annotations)', () => {
  let root: Root;
  let container: HTMLElement;

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
  });

  function mount(input: string, refs: {
    cursorRef?: { current: { start: number; end: number } };
    caretRequestRef?: { current: number | null };
  } = {}) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <ChordInput
          input={input}
          onChange={() => {}}
          cursorRef={refs.cursorRef as never}
          caretRequestRef={refs.caretRequestRef as never}
        />,
      );
    });
    return container.querySelector('textarea') as HTMLTextAreaElement;
  }

  it('place le caret à la position demandée après l’insertion', () => {
    const caretRequestRef = { current: null as number | null };
    const cursorRef = { current: { start: 0, end: 0 } };
    const text = '<FILL>\n    \n</FILL>';
    const ta = mount(text, { caretRequestRef, cursorRef });

    // Le parent demande le caret DANS la paire (après « <FILL>\n    »)
    act(() => { caretRequestRef.current = 11; });
    act(() => { root.render(
      <ChordInput input={text} onChange={() => {}} cursorRef={cursorRef as never} caretRequestRef={caretRequestRef as never} />,
    ); });

    expect(ta.selectionStart).toBe(11);
    expect(ta.selectionEnd).toBe(11);
    // La demande est consommée (une seule fois) et la ref curseur synchronisée
    expect(caretRequestRef.current).toBeNull();
    expect(cursorRef.current).toEqual({ start: 11, end: 11 });
    expect(ta.value.slice(0, 11)).toBe('<FILL>\n    ');
  });

  it('sans demande : le caret n’est pas déplacé', () => {
    const ta = mount('4:Cm7');
    expect(ta.selectionStart).toBe(0);
  });

  it('onFocus est remonté au parent (ouverture du panneau Annotations)', () => {
    const onFocus = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root.render(<ChordInput input="4:Cm7" onChange={() => {}} onFocus={onFocus} />);
    });
    const ta = container.querySelector('textarea') as HTMLTextAreaElement;
    act(() => { ta.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });
    // React 19 câble onFocus sur l'événement natif « focusin » (bubbling)
    expect(onFocus).toHaveBeenCalled();
  });
});
