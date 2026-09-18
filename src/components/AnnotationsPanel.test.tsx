/**
 * Tests du panneau 🏷️ Annotations (champ d'édition des accords) :
 * affichage du catalogue SERVEUR (source unique de vérité), regroupement par
 * catégorie, insertion au curseur au clic, états chargement/erreur.
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import AnnotationsPanel from './AnnotationsPanel';
import { clearAnnotationsCache } from '../lib/annotations';

const CATALOG = [
  { kind: 'FILL', label: 'FILL', category: 'Fills & montées', words: ['FILL', 'ROLL'], effect: 'Fill de batterie.', example: '** FILL' },
  { kind: 'BREAK', label: 'BREAK', category: 'Coupures', words: ['BREAK', 'TACET'], effect: 'Coupure mélodique.', example: '** TACET' },
  { kind: 'SOLO', label: 'SOLO', category: 'Jeu & rôles', words: ['SOLO'], effect: 'Le lead passe devant.', example: '** SOLO' },
];

describe('AnnotationsPanel', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    clearAnnotationsCache();
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('/annotations')) {
        return new Response(JSON.stringify(CATALOG), {
          status: 200, headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.restoreAllMocks();
  });

  async function mount(props: Partial<React.ComponentProps<typeof AnnotationsPanel>> = {}) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const onInsert = props.onInsert ?? vi.fn();
    const onToggle = props.onToggle ?? vi.fn();
    act(() => {
      root.render(<AnnotationsPanel open={props.open ?? true} onToggle={onToggle} onInsert={onInsert} />);
    });
    // laisse le fetch (mock) se résoudre
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    return { onInsert: onInsert as ReturnType<typeof vi.fn>, onToggle: onToggle as ReturnType<typeof vi.fn> };
  }

  it('affiche TOUTES les annotations du serveur, groupées par catégorie', async () => {
    await mount();
    const text = container.textContent ?? '';
    for (const a of CATALOG) expect(text).toContain(a.label);
    expect(text).toContain('Fills & montées');
    expect(text).toContain('Coupures');
    expect(text).toContain('Jeu & rôles');
    expect(text).toContain('3 reconnues');
    // L'effet sur la génération est rappelé
    expect(text).toContain('Fill de batterie.');
  });

  it('clic sur une annotation → insertion (label exact)', async () => {
    const { onInsert } = await mount();
    const btn = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('<BREAK>'));
    expect(btn).toBeTruthy();
    act(() => { (btn as HTMLButtonElement).click(); });
    expect(onInsert).toHaveBeenCalledWith('BREAK');
  });

  it('fermé : pas de chargement ni de liste', async () => {
    await mount({ open: false });
    expect(container.textContent).not.toContain('Coupures');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('serveur injoignable → message + bouton Réessayer qui relance le fetch', async () => {
    globalThis.fetch = vi.fn(async () => new Response('boom', { status: 500 })) as unknown as typeof fetch;
    await mount();
    expect(container.textContent).toContain('Catalogue indisponible');
    const retry = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('Réessayer'));
    expect(retry).toBeTruthy();
    const before = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.length;
    await act(async () => { (retry as HTMLButtonElement).click(); await Promise.resolve(); });
    expect((globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(before);
  });
});
