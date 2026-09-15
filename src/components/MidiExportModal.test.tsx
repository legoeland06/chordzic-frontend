/**
 * Tests de la modale EXPORT MIDI (jsdom) : liste des pistes, option « pistes
 * muettes », bouton multi-pistes (format 1) et export par piste.
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { MidiExportModal } from './MidiExportModal';
import { createTrack } from '../lib/audioEngine';

function render(ui: React.ReactElement): Root {
  const root = createRoot(document.body);
  act(() => { root.render(ui); });
  return root;
}

function buttons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll('button'));
}

const tracks = [
  createTrack(0, { label: 'Lead', program: 51 }),
  createTrack(9, { label: 'Drums', program: 1, drums: true, mute: true, kit: 'ZicKit' }),
];

const props = {
  show: true,
  onClose: () => {},
  tracks,
  songName: 'Mon Morceau',
  includeMuted: false,
  onToggleIncludeMuted: () => {},
  onExportAll: () => {},
  onExportTrack: () => {},
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('<MidiExportModal />', () => {
  it('liste les pistes avec leurs badges (canal, percus, kit, muette)', () => {
    const root = render(<MidiExportModal {...props} />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Lead');
    expect(text).toContain('Drums');
    expect(text).toContain('canal 0');
    expect(text).toContain('canal 9');
    expect(text).toContain('🥁 percus');
    expect(text).toContain('🥁 ZicKit');
    expect(text).toContain('🔇 muette');
    root.unmount();
  });

  it('rien quand show est faux', () => {
    const root = render(<MidiExportModal {...props} show={false} />);
    expect(document.body.textContent?.trim()).toBe('');
    root.unmount();
  });

  it('le bouton multi-pistes annonce le nom du morceau et appelle onExportAll', () => {
    const onExportAll = vi.fn();
    const root = render(<MidiExportModal {...props} onExportAll={onExportAll} />);
    const all = buttons().find(b => (b.textContent ?? '').includes('Multi-pistes'))!;
    expect(all.textContent).toContain('Mon Morceau.mid');
    expect(all.textContent).toContain('format 1');
    act(() => { all.click(); });
    expect(onExportAll).toHaveBeenCalledTimes(1);
    root.unmount();
  });

  it('chaque piste a son export .mid (canal passé au parent)', () => {
    const onExportTrack = vi.fn();
    const root = render(<MidiExportModal {...props} onExportTrack={onExportTrack} />);
    const perTrack = buttons().filter(b => (b.getAttribute('title') ?? '').startsWith('Exporter la piste'));
    expect(perTrack.length).toBe(2);
    act(() => { perTrack[1].click(); });
    expect(onExportTrack).toHaveBeenCalledWith(9);
    root.unmount();
  });

  it('la case « pistes muettes » remonte l’état au parent', () => {
    const onToggleIncludeMuted = vi.fn();
    const root = render(<MidiExportModal {...props} onToggleIncludeMuted={onToggleIncludeMuted} />);
    const box = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(box.checked).toBe(false);
    act(() => { box.click(); });
    expect(onToggleIncludeMuted).toHaveBeenCalledWith(true);
    root.unmount();
  });

  it('affiche le message d’état du parent', () => {
    const root = render(<MidiExportModal {...props} status="✓ Mon_Morceau.mid téléchargé" />);
    expect(document.body.textContent).toContain('✓ Mon_Morceau.mid téléchargé');
    root.unmount();
  });
});
