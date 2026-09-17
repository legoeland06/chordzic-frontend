/**
 * Tests de la PISTE REPÈRES (MarkerTrack + MarkerEditor) — demande Eric
 * 18/09/2026 : bandes colorées, création au double-clic, édition (nom,
 * bornes, couleur), déplacement avec snap et sans chevauchement.
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import MarkerTrack, { MarkerEditor } from './MarkerTrack';
import { makeMarker, type MarkerDoc } from '../lib/markers';

const RECT = { left: 0, top: 0, width: 800, height: 24, right: 800, bottom: 24, x: 0, y: 0, toJSON: () => ({}) };

function marker(id: string, startBeat: number, endBeat: number, label = id, color = '#2f5bd8'): MarkerDoc {
  return { id, label, startBeat, endBeat, color };
}

describe('MarkerTrack — piste Repères', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(RECT as DOMRect);
    Object.defineProperty(Element.prototype, 'setPointerCapture', {
      value: () => {}, writable: true, configurable: true,
    });
  });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.restoreAllMocks();
  });

  function mount(props: Partial<React.ComponentProps<typeof MarkerTrack>> = {}) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const onChange = props.onChange ?? vi.fn();
    act(() => {
      root.render(
        <MarkerTrack
          markers={props.markers ?? []}
          totalBeats={props.totalBeats ?? 32}
          contentWidthPx={props.contentWidthPx ?? 800}
          beatsPerBar={props.beatsPerBar ?? 4}
          snapUnit={props.snapUnit ?? 1}
          snapEnabled={props.snapEnabled ?? true}
          onChange={onChange}
          selectedId={props.selectedId ?? null}
          onSelect={props.onSelect}
        />,
      );
    });
    return { container, onChange: onChange as ReturnType<typeof vi.fn> };
  }

  it('dessine une bande colorée par repère, à l’échelle de la timeline', () => {
    const { container } = mount({ markers: [marker('a', 0, 8, 'Intro'), marker('b', 8, 16, 'Couplet', '#2f9e5f')] });
    const bands = container.querySelectorAll('[data-marker]');
    expect(bands).toHaveLength(2);
    // 800 px pour 32 beats → 25 px/beat
    const a = bands[0] as HTMLElement;
    expect(a.style.left).toBe('0px');
    expect(a.style.width).toBe('200px');
    expect(a.textContent).toContain('Intro');
    const b = bands[1] as HTMLElement;
    expect(b.style.left).toBe('200px');
    expect(b.style.width).toBe('200px');
    expect(b.textContent).toContain('Couplet');
  });

  it('double-clic sur une zone libre = nouveau repère d’une mesure (snap)', () => {
    const onSelect = vi.fn();
    const { container, onChange } = mount({ markers: [], onSelect });
    act(() => {
      container.firstElementChild!.dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true, clientX: 425 }), // 425/800 × 32 = 17 beats
      );
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as MarkerDoc[];
    expect(next).toHaveLength(1);
    expect(next[0].startBeat).toBe(17);
    expect(next[0].endBeat).toBe(21); // 1 mesure (4 temps)
    expect(onSelect).toHaveBeenCalledWith(next[0].id);
  });

  it('double-clic : aucune création si l’emplacement est déjà occupé', () => {
    const { container, onChange } = mount({ markers: [marker('a', 0, 32)] });
    act(() => {
      container.firstElementChild!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 100 }));
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('glisser le bord GAUCHE met à jour le début (snap + bornage)', () => {
    const { container, onChange } = mount({ markers: [marker('a', 0, 8), marker('b', 12, 20)] });
    const handleStart = container.querySelectorAll('[data-marker-handle="start"]')[1] as HTMLElement;
    act(() => {
      handleStart.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 300 }));
    });
    act(() => {
      handleStart.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 350 })); // 14 beats
    });
    act(() => {
      handleStart.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalled();
    const last = onChange.mock.calls[onChange.mock.calls.length - 1][0] as MarkerDoc[];
    expect(last[1].startBeat).toBe(14);
    expect(last[1].endBeat).toBe(20); // la fin ne bouge pas
  });

  it('glisser le corps déplace la bande entière (largeur conservée)', () => {
    const { container, onChange } = mount({ markers: [marker('a', 4, 12)] });
    const body = container.querySelector('[data-marker-body="a"]') as HTMLElement;
    act(() => {
      body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100 }));
    });
    act(() => {
      body.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 300 })); // +8 beats
    });
    const last = onChange.mock.calls[onChange.mock.calls.length - 1][0] as MarkerDoc[];
    expect(last[0]).toMatchObject({ startBeat: 12, endBeat: 20 });
  });

  it('les repères automatiques sont marqués 🚩, les manuels 📍', () => {
    const { container } = mount({
      markers: [
        { ...marker('auto', 0, 8, 'Intro'), auto: true },
        marker('main', 8, 16, 'Mon repère'),
      ],
    });
    const bands = container.querySelectorAll('[data-marker]');
    expect(bands[0].textContent).toContain('🚩');
    expect(bands[1].textContent).toContain('📍');
  });
});

describe('MarkerEditor — édition d’un repère', () => {
  let root: Root;
  let container: HTMLElement;

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.restoreAllMocks();
  });

  function mount(markers: MarkerDoc[], markerId: string, over: Partial<React.ComponentProps<typeof MarkerEditor>> = {}) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const onChange = over.onChange ?? vi.fn();
    act(() => {
      root.render(
        <MarkerEditor
          marker={markers.find(m => m.id === markerId)!}
          markers={markers}
          totalBeats={over.totalBeats ?? 32}
          beatsPerBar={4}
          snapUnit={1}
          snapEnabled
          onChange={onChange}
          onClose={over.onClose ?? vi.fn()}
        />,
      );
    });
    return { container, onChange: onChange as ReturnType<typeof vi.fn> };
  }

  it('affiche le nom et les bornes en mesure.temps', () => {
    const { container } = mount([marker('a', 0, 8, 'Intro')], 'a');
    expect((container.querySelector('input') as HTMLInputElement).value).toBe('Intro');
    expect(container.textContent).toContain('Début');
    expect(container.textContent).toContain('Fin');
    const inputs = container.querySelectorAll('input');
    expect((inputs[1] as HTMLInputElement).value).toBe('001.1');
    expect((inputs[2] as HTMLInputElement).value).toBe('003.1');
  });

  it('changer le nom met à jour le repère (et le détache de la structure)', () => {
    const { container, onChange } = mount([{ ...marker('a', 0, 8, 'Intro'), auto: true }], 'a');
    const nameInput = container.querySelectorAll('input')[0] as HTMLInputElement;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(nameInput, 'Mon Intro');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const last = onChange.mock.calls[onChange.mock.calls.length - 1][0] as MarkerDoc[];
    expect(last[0]).toMatchObject({ label: 'Mon Intro', auto: false });
  });

  it('boutons ± déplacent un bord d’un temps', () => {
    const { container, onChange } = mount([marker('a', 0, 8)], 'a');
    const plusButtons = [...container.querySelectorAll('button')].filter(b => b.textContent === '+');
    act(() => { plusButtons[0].click(); }); // début + 1
    let last = onChange.mock.calls[onChange.mock.calls.length - 1][0] as MarkerDoc[];
    expect(last[0].startBeat).toBe(1);
    act(() => { plusButtons[1].click(); }); // fin + 1 (sur l'état d'origine)
    last = onChange.mock.calls[onChange.mock.calls.length - 1][0] as MarkerDoc[];
    expect(last[0].endBeat).toBe(9);
  });

  it('palette de couleurs : cliquer une pastille change la couleur', () => {
    const { container, onChange } = mount([marker('a', 0, 8)], 'a');
    const swatches = [...container.querySelectorAll('button')].filter(b => (b.getAttribute('title') ?? '').startsWith('Couleur #'));
    expect(swatches.length).toBeGreaterThan(0);
    act(() => { (swatches[0] as HTMLButtonElement).click(); });
    const last = onChange.mock.calls[onChange.mock.calls.length - 1][0] as MarkerDoc[];
    const expected = (swatches[0].getAttribute('title') ?? '').replace('Couleur ', '');
    expect(last[0].color).toBe(expected);
  });

  it('bouton 🗑 supprime le repère et ferme l’édition', () => {
    const onClose = vi.fn();
    const { container, onChange } = mount([marker('a', 0, 8), marker('b', 8, 16)], 'a', { onClose });
    const del = [...container.querySelectorAll('button')].find(b => b.textContent === '🗑') as HTMLButtonElement;
    act(() => { del.click(); });
    expect((onChange.mock.calls[onChange.mock.calls.length - 1][0] as MarkerDoc[]).map(m => m.id)).toEqual(['b']);
    expect(onClose).toHaveBeenCalled();
  });

  it('saisir une nouvelle fin (mesure.temps) met à jour la borne', () => {
    const { container, onChange } = mount([marker('a', 0, 8)], 'a');
    const endInput = container.querySelectorAll('input')[2] as HTMLInputElement;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(endInput, '005.1');
      endInput.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    const last = onChange.mock.calls[onChange.mock.calls.length - 1][0] as MarkerDoc[];
    expect(last[0].endBeat).toBe(16);
  });
});
