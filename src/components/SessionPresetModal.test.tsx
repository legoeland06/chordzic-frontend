/**
 * Tests de la modale PRESETS DE SESSION (jsdom) : affichage des presets
 * d'usine et des presets serveur, bouton Appliquer, enregistrement de la
 * session courante, suppression TOUJOURS confirmée.
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { SessionPresetModal } from './SessionPresetModal';
import type { PresetEntry } from '../lib/sessionPreset';

function render(ui: React.ReactElement): Root {
  const root = createRoot(document.body);
  act(() => { root.render(ui); });
  return root;
}

function buttons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll('button'));
}

function buttonWithText(t: string): HTMLButtonElement | undefined {
  return buttons().find(b => (b.textContent ?? '').includes(t));
}

function setInputValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

const entry = (over: Partial<PresetEntry> = {}): PresetEntry => ({
  file: 'Mon_Preset.json',
  name: 'Mon Preset',
  date: 1_760_000_000,
  pattern: 'reggae',
  groove: 'binaire',
  tracks: 6,
  kits: ['ZicKit'],
  ...over,
});

const props = {
  show: true,
  onClose: () => {},
  presets: [] as PresetEntry[],
  onApplyFactory: () => {},
  onApplyEntry: () => {},
  onSave: () => {},
  onDelete: () => {},
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('<SessionPresetModal />', () => {
  it('affiche les presets d’usine avec leurs badges', () => {
    const root = render(<SessionPresetModal {...props} />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Reggae Cool');
    expect(text).toContain('Jazz Trio');
    expect(text).toContain('Rock');
    expect(text).toContain('🥁 reggae');
    root.unmount();
  });

  it('rien n’est rendu quand show est faux', () => {
    const root = render(<SessionPresetModal {...props} show={false} />);
    expect(document.body.textContent?.trim()).toBe('');
    root.unmount();
  });

  it('Appliquer transmet le preset d’usine COMPLET', () => {
    const onApplyFactory = vi.fn();
    const root = render(<SessionPresetModal {...props} onApplyFactory={onApplyFactory} />);
    // 1er bouton « Appliquer » = premier preset d'usine
    const apply = buttons().filter(b => (b.textContent ?? '').includes('Appliquer'));
    expect(apply.length).toBeGreaterThanOrEqual(3);
    act(() => { apply[0].click(); });
    expect(onApplyFactory).toHaveBeenCalledTimes(1);
    expect(onApplyFactory.mock.calls[0][0].name).toBe('Reggae Cool');
    expect(onApplyFactory.mock.calls[0][0].tracks.length).toBeGreaterThan(0);
    root.unmount();
  });

  it('Appliquer sur un preset serveur passe l’entrée (le parent charge)', () => {
    const onApplyEntry = vi.fn();
    const root = render(<SessionPresetModal {...props} presets={[entry()]} onApplyEntry={onApplyEntry} />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Mon Preset');
    expect(text).toContain('🥁 ZicKit');
    const apply = buttons().filter(b => (b.textContent ?? '').includes('Appliquer'));
    act(() => { apply[apply.length - 1].click(); });
    expect(onApplyEntry).toHaveBeenCalledTimes(1);
    expect(onApplyEntry.mock.calls[0][0].file).toBe('Mon_Preset.json');
    root.unmount();
  });

  it('Enregistrer la session courante demande un nom', () => {
    const onSave = vi.fn();
    const root = render(<SessionPresetModal {...props} onSave={onSave} />);
    const input = document.querySelector('input') as HTMLInputElement;
    const save = buttonWithText('Enregistrer')!;
    // Nom vide → bouton désactivé
    expect(save.disabled).toBe(true);
    act(() => setInputValue(input, 'Reggae Cool'));
    act(() => { buttonWithText('Enregistrer')!.click(); });
    expect(onSave).toHaveBeenCalledWith('Reggae Cool');
    root.unmount();
  });

  it('la suppression est TOUJOURS confirmée', () => {
    const onDelete = vi.fn();
    const root = render(<SessionPresetModal {...props} presets={[entry()]} onDelete={onDelete} />);
    // ✕ = bouton dont le title demande la suppression du preset
    const del = buttons().find(b => (b.getAttribute('title') ?? '').includes('Supprimer ce preset'))!;
    act(() => { del.click(); });
    expect(onDelete).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Supprimer définitivement');
    act(() => { buttonWithText('🗑 Supprimer')!.click(); });
    expect(onDelete).toHaveBeenCalledWith('Mon_Preset.json');
    root.unmount();
  });

  it('affiche le message d’état et « aucun preset » sans preset serveur', () => {
    const root = render(<SessionPresetModal {...props} status="✓ Preset « Rock » appliqué" />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Aucun preset enregistré');
    expect(text).toContain('✓ Preset « Rock » appliqué');
    root.unmount();
  });
});
