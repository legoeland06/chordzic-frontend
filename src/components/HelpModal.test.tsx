/**
 * Tests de l'aide intégrée (HelpModal) : rendu des rubriques, recherche
 * (filtre par mots-clés) et état « aucune rubrique ».
 * Couvre la feature « HelpModal : doc + lecture vocale ».
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import HelpModal, { filterSections } from './HelpModal';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver;

function renderHelp(show = true): Root {
  const root = createRoot(document.body);
  act(() => { root.render(<HelpModal show={show} onClose={() => {}} />); });
  return root;
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('<HelpModal />', () => {
  it('affiche la documentation (rubriques principales)', () => {
    const root = renderHelp();
    const text = document.body.textContent ?? '';
    expect(text).toContain('LivePiano');
    expect(text).toContain('Sauvegarde');
    expect(text).toContain('Piano Roll');
    act(() => root.unmount());
  });

  it('la recherche filtre les rubriques par mots-clés (logique pure)', () => {
    const sections = [
      { id: 'a', icon: '', title: 'Walking bass', keys: 'basse walking tonalité approche' },
      { id: 'b', icon: '', title: 'Sauvegarde', keys: 'save load json grilles' },
    ];
    expect(filterSections(sections, 'walking bass')).toHaveLength(1);
    expect(filterSections(sections, 'walking bass')[0].title).toBe('Walking bass');
    expect(filterSections(sections, 'grilles')).toHaveLength(1);
    expect(filterSections(sections, 'zzzz-inexistant')).toHaveLength(0);
    expect(filterSections(sections, '')).toHaveLength(2);
  });

  it('masqué quand show=false', () => {
    const root = renderHelp(false);
    expect(document.body.textContent ?? '').not.toContain('Sauvegarde & fichiers');
    act(() => root.unmount());
  });
});
