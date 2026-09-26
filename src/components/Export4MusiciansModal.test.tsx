/**
 * Tests de la modale EXPORT4MUSICIANS (jsdom) : liste des pistes (MIDI +
 * audio), sélection multiple, case maître, bouton d'export et avancement.
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { Export4MusiciansModal } from './Export4MusiciansModal';
import { exportableTracks } from '../lib/export4musicians';

function render(ui: React.ReactElement): Root {
  const root = createRoot(document.body);
  act(() => { root.render(ui); });
  return root;
}

function buttons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll('button'));
}

const items = exportableTracks(
  [
    { channel: 0, label: 'Lead' },
    { channel: 2, label: 'Bass', mute: true },
    { channel: 9, label: 'Drums', drums: true },
  ],
  [{ id: 'a1', name: 'Guitare' }],
);

const base = {
  show: true,
  onClose: () => {},
  items,
  selected: [] as string[],
  onToggle: () => {},
  onToggleAll: () => {},
  onExport: () => {},
  songName: 'Mon Morceau',
  countIn: 'metronome' as const,
  onCountInChange: () => {},
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('<Export4MusiciansModal />', () => {
  it('liste toutes les pistes avec leurs badges', () => {
    const root = render(<Export4MusiciansModal {...base} />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Lead');
    expect(text).toContain('Bass');
    expect(text).toContain('Drums');
    expect(text).toContain('Guitare');
    expect(text).toContain('canal 0');
    expect(text).toContain('🥁 percus');
    expect(text).toContain('🎧 audio');
    expect(text).toContain('🔇 muette');
    root.unmount();
  });

  it('rien quand show est faux', () => {
    const root = render(<Export4MusiciansModal {...base} show={false} />);
    expect(document.body.textContent?.trim()).toBe('');
    root.unmount();
  });

  it('cocher une piste remonte son identifiant', () => {
    const onToggle = vi.fn();
    const root = render(<Export4MusiciansModal {...base} onToggle={onToggle} />);
    const box = document.querySelector<HTMLInputElement>('[data-testid="export4-item-midi:2"] input')!;
    act(() => { box.click(); });
    expect(onToggle).toHaveBeenCalledWith('midi:2');
    root.unmount();
  });

  it('la case maître coche/décoche tout', () => {
    const onToggleAll = vi.fn();
    const root = render(<Export4MusiciansModal {...base} onToggleAll={onToggleAll} />);
    const master = document.querySelector<HTMLInputElement>('[data-testid="export4-master"]')!;
    act(() => { master.click(); });
    expect(onToggleAll).toHaveBeenCalledWith(true);
    root.unmount();
  });

  it('le bouton d’export est désactivé sans piste cochée, actif sinon', () => {
    const root = render(<Export4MusiciansModal {...base} />);
    const exportBtn = buttons().find(b => /Exporter/.test(b.textContent ?? ''))!;
    expect(exportBtn.disabled).toBe(true);
    root.unmount();

    const root2 = render(<Export4MusiciansModal {...base} selected={['midi:0']} />);
    const exportBtn2 = Array.from(document.querySelectorAll('button'))
      .find(b => /Exporter/.test(b.textContent ?? ''))!;
    expect(exportBtn2.disabled).toBe(false);
    root2.unmount();
  });

  it('le clic sur Exporter déclenche onExport', () => {
    const onExport = vi.fn();
    const root = render(<Export4MusiciansModal {...base} selected={['midi:0']} onExport={onExport} />);
    const exportBtn = Array.from(document.querySelectorAll('button'))
      .find(b => /Exporter/.test(b.textContent ?? ''))!;
    act(() => { exportBtn.click(); });
    expect(onExport).toHaveBeenCalledTimes(1);
    root.unmount();
  });

  it('le décompte se choisit (métronome / charley / aucun)', () => {
    const onCountInChange = vi.fn();
    const root = render(<Export4MusiciansModal {...base} onCountInChange={onCountInChange} />);
    const charley = buttons().find(b => /Charley/.test(b.textContent ?? ''))!;
    act(() => { charley.click(); });
    expect(onCountInChange).toHaveBeenCalledWith('charley');
    expect(document.body.textContent).toContain('2 mesures de décompte');
    root.unmount();
  });

  it('affiche l’avancement pendant l’export', () => {
    const root = render(
      <Export4MusiciansModal
        {...base}
        selected={['midi:0', 'midi:9']}
        busy
        progress={{ done: 1, total: 2, label: 'Drums' }}
        status="⏳ 2/2 — « Drums » : encodage 50 %"
      />,
    );
    const text = document.body.textContent ?? '';
    expect(text).toContain('1/2');
    expect(text).toContain('Drums');
    expect(text).toContain('encodage 50 %');
    root.unmount();
  });
});
