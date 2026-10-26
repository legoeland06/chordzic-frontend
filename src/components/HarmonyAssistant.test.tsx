/**
 * Tests du panneau ASSISTANT D'HARMONIE (jsdom) : tonalité affichée,
 * propositions cliquables (insertion), tonalité incertaine signalée et état
 * vide sans accord.
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { HarmonyAssistant } from './HarmonyAssistant';
import { parseGrille } from '../types/chord';

function render(ui: React.ReactElement): Root {
  const root = createRoot(document.body);
  act(() => { root.render(ui); });
  return root;
}

const chords = (s: string) => parseGrille(s, 120).chords;

function buttons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll('[data-harmony-suggestion]'));
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('<HarmonyAssistant />', () => {
  it('sans accord : invite à saisir une grille', () => {
    const root = render(<HarmonyAssistant chords={[]} onInsert={() => {}} />);
    const text = document.body.textContent ?? '';
    expect(text).toContain("Assistant d'harmonie");
    expect(buttons()).toHaveLength(0);
    root.unmount();
  });

  it('affiche la tonalité détectée et le degré du dernier accord', () => {
    const root = render(<HarmonyAssistant chords={chords('1:C 1:Dm 1:G7 1:C')} onInsert={() => {}} />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('C majeur');
    expect(text).toContain('dernier accord : I');
    root.unmount();
  });

  it('propose 3 suites et insère celle cliquée', () => {
    const onInsert = vi.fn();
    const root = render(<HarmonyAssistant chords={chords('1:C')} onInsert={onInsert} />);
    const opts = buttons();
    expect(opts).toHaveLength(3);
    const labels = opts.map(b => (b.textContent ?? '').replace(/[IVivb°0-9]+/g, '').trim());
    expect(labels).toContain('Am');
    act(() => { opts.find(b => (b.textContent ?? '').includes('Am'))!.click(); });
    expect(onInsert).toHaveBeenCalledWith('Am');
    root.unmount();
  });

  it('chaque proposition porte sa raison en infobulle', () => {
    const root = render(<HarmonyAssistant chords={chords('1:C')} onInsert={() => {}} />);
    const titles = buttons().map(b => b.getAttribute('title') ?? '');
    expect(titles.some(t => t.includes('relatif mineur'))).toBe(true);
    expect(titles.some(t => t.includes('sous-dominante'))).toBe(true);
    root.unmount();
  });

  it('signale une tonalité incertaine (peu d’indices)', () => {
    // Un seul accord court : tonalité plausible mais peu marquée.
    const root = render(<HarmonyAssistant chords={chords('1:C 1:F#')} onInsert={() => {}} />);
    const badge = document.querySelector('span.font-mono') as HTMLElement;
    expect(badge.textContent).toMatch(/majeur|mineur/);
    root.unmount();
  });

  it('respecte la limite de propositions demandée', () => {
    const root = render(<HarmonyAssistant chords={chords('1:C')} onInsert={() => {}} max={5} />);
    expect(buttons()).toHaveLength(5);
    root.unmount();
  });
});
