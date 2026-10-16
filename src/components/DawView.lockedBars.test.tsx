/**
 * Tests de l'AFFICHAGE des MESURES VERROUILLÉES dans la lane (demande
 * règle du 10/09/2026) : l'en-tête de la piste dont le Piano Roll intégré est
 * OUVERT affiche « 🔒 N mesure(s) verrouillée(s) » + un bouton
 * « ♻ Régénérer » qui remonte `onRegenerateBars(channel)` SANS replier la lane.
 *
 * Conventions reprises de ./DawView.mixerChannel.test.tsx et
 * ./DawView.fusion.test.tsx : jsdom, ResizeObserver + canvas 2D mockés,
 * fetch mocké, montage via createRoot + act.
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import DawView from './DawView';
import { AudioEngine } from '../lib/audioEngine';
import { EMPTY_REGGAE_VARS } from '../lib/reggaeVars';
import type { LiveInstrumentState } from '../lib/liveInstrument';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = MockResizeObserver;

function makeCtxMock(): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => {} };
  return new Proxy({} as Record<string, unknown>, {
    get(_t, prop) {
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => gradient;
      if (prop === 'measureText') return () => ({ width: 0 });
      if (typeof prop === 'string') return () => {};
      return undefined;
    },
  }) as unknown as CanvasRenderingContext2D;
}

const THRU: LiveInstrumentState = {
  source: 'thru',
  vst3: { enabled: false, preset: null, error: null },
  fluid: { program: null, soundfont: null },
};

/** Props minimales de DawView (les optionnelles restent par défaut). */
function baseProps(overrides: Partial<React.ComponentProps<typeof DawView>> = {}) {
  const noop = () => {};
  return {
    tracks: [
      { channel: 0, label: 'Lead', program: 51, volume: 60, mute: false },
      { channel: 9, label: 'Drums', program: 1, volume: 90, mute: false, drums: true },
    ],
    pianoNotes: { 0: [], 9: [] },
    audioTracks: [],
    onAudioTracksChange: noop,
    onAudioUndoPush: noop,
    onAudioUndo: noop,
    onAudioRedo: noop,
    audioCanUndo: false,
    audioCanRedo: false,
    onUpdateAudioTrack: noop,
    onRemoveAudioTrack: noop,
    onAddAudioTrack: noop,
    onAttachAudioBuffers: noop,
    playing: false,
    hasWav: false,
    tempo: 120,
    loopOn: false,
    locL: 0,
    locR: 16,
    onLocatorsChange: noop,
    sig: '4/4',
    input: '1:Fm9',
    volume: 100,
    onSetVolume: noop,
    use432: false,
    onSet432: noop,
    walkingBass: false,
    onSetWalkingBass: noop,
    drumPattern: 'reggae',
    onSetDrumPattern: noop,
    groove: 'ternaire' as const,
    onSetGroove: noop,
    reggaeVars: { ...EMPTY_REGGAE_VARS },
    onReggaeVarsChange: noop,
    chords: [],
    highlighted: -1,
    dragIdx: null,
    onClickChord: noop,
    onDragStart: noop,
    onDragOver: noop,
    onDrop: noop,
    onDragEnd: noop,
    onDeleteRun: noop,
    onInputChange: noop,
    onSetSig: noop,
    engine: new AudioEngine(),
    onPlay: noop,
    onExtractWav: noop,
    onTempoChange: noop,
    onSetLoop: noop,
    onSave: noop,
    onLoad: noop,
    onExport: noop,
    onImport: noop,
    onImportPdf: noop,
    sampleLoop: { enabled: false, sample: null, volume: 100, offsetMs: 0 } as never,
    onSampleLoopChange: noop,
    onAddTrack: noop,
    onRemoveTrack: noop,
    onDuplicateTrack: noop,
    onUpdateTrack: noop,
    onReorderTracks: noop,
    onNotesChange: noop,
    onPlayMidiAll: async () => true,
    onHelp: noop,
    onSelectMpe: noop,
    mpeActive: false,
    onExportSection: noop,
    onExportPdf: noop,
    onPresets: noop,
    onMidiExport: noop,
    onPostProd: noop,
    renderInstruments: {},
    onRenderInstrumentsChange: noop,
    live: THRU,
    onLiveChange: noop,
    bouncing: false,
    ...overrides,
  };
}

async function settle() {
  await act(async () => { await Promise.resolve(); });
}

describe('DawView — lane : mesures VERROUILLÉES (🔒 + ♻ Régénérer)', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(makeCtxMock() as never);
    globalThis.fetch = vi.fn(async () =>
      new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    ) as unknown as typeof fetch;
  });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.restoreAllMocks();
  });

  function mount(props: Partial<React.ComponentProps<typeof DawView>> = {}) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => { root.render(<DawView {...baseProps(props)} />); });
    return container;
  }

  /** Ouvre le Piano Roll intégré de la piste `label` (clic sur le NOM dans les
   *  en-têtes de lane — même action que le chevron ▶ et l'icône 🎹 du mixeur). */
  function openLane(c: HTMLElement, label: string) {
    const el = [...c.querySelectorAll('[title]')].find(e =>
      (e.getAttribute('title') ?? '').includes(`Piano Roll intégré de ${label}`)) as HTMLElement | undefined;
    if (!el) throw new Error(`en-tête de lane « ${label} » introuvable`);
    act(() => { el.click(); });
  }

  const regenButton = (c: HTMLElement) =>
    [...c.querySelectorAll('button')].find(b => b.textContent?.trim() === '♻ Régénérer') as
      HTMLButtonElement | undefined;

  it('AUCUN badge quand lockedBars est ABSENT (lane ouverte)', async () => {
    const c = mount();
    await settle();
    openLane(c, 'Lead');
    await settle();
    expect(c.textContent).not.toContain('verrouillée');
    expect(regenButton(c)).toBeUndefined();
  });

  it('AUCUN badge quand lockedBars est VIDE (objet vide ou tableau vide)', async () => {
    const c = mount({ lockedBars: {} });
    await settle();
    openLane(c, 'Lead');
    await settle();
    expect(c.textContent).not.toContain('verrouillée');

    act(() => { root.unmount(); });
    const c2 = mount({ lockedBars: { 0: [] } });
    await settle();
    openLane(c2, 'Lead');
    await settle();
    expect(c2.textContent).not.toContain('verrouillée');
    expect(regenButton(c2)).toBeUndefined();
  });

  it('badge + bouton présents quand lockedBars={0:[1,2]} et la LANE OUVERTE', async () => {
    const onRegenerateBars = vi.fn();
    const c = mount({ lockedBars: { 0: [1, 2] }, onRegenerateBars });
    await settle();

    // Lane FERMÉE : rien n'est affiché (le badge vit dans l'en-tête détaillé).
    expect(c.textContent).not.toContain('verrouillée');
    expect(regenButton(c)).toBeUndefined();

    openLane(c, 'Lead');
    await settle();

    // Badge pluriel (2 mesures) + bouton
    expect(c.textContent).toContain('🔒');
    expect(c.textContent).toContain('2 mesures verrouillées');
    expect(regenButton(c)).toBeTruthy();
  });

  it('badge au SINGULIER pour une seule mesure', async () => {
    const c = mount({ lockedBars: { 0: [3] }, onRegenerateBars: vi.fn() });
    await settle();
    openLane(c, 'Lead');
    await settle();
    expect(c.textContent).toContain('1 mesure verrouillée');
    expect(c.textContent).not.toContain('1 mesures verrouillées');
  });

  it('le badge ne s’affiche QUE pour le canal verrouillé (pas de contamination)', async () => {
    const c = mount({ lockedBars: { 0: [1, 2] } });
    await settle();
    // Le canal verrouillé est 0 (Lead) ; le canal 9 (Drums) n'a aucun verrou.
    openLane(c, 'Drums');
    await settle();
    expect(c.textContent).not.toContain('verrouillée');
  });

  it('clic sur « ♻ Régénérer » appelle onRegenerateBars avec le BON canal', async () => {
    const onRegenerateBars = vi.fn();
    const c = mount({ lockedBars: { 9: [4] }, onRegenerateBars });
    await settle();
    openLane(c, 'Drums');
    await settle();

    const btn = regenButton(c);
    expect(btn).toBeTruthy();
    act(() => { btn!.click(); });
    expect(onRegenerateBars).toHaveBeenCalledTimes(1);
    expect(onRegenerateBars).toHaveBeenCalledWith(9);
  });

  it('le clic ne replie PAS la lane (badge toujours affiché après le clic)', async () => {
    const onRegenerateBars = vi.fn();
    const c = mount({ lockedBars: { 0: [1, 2] }, onRegenerateBars });
    await settle();
    openLane(c, 'Lead');
    await settle();

    act(() => { regenButton(c)!.click(); });
    await settle();
    // stopPropagation : la lane reste ouverte, le badge reste visible.
    expect(c.textContent).toContain('2 mesures verrouillées');
    expect(regenButton(c)).toBeTruthy();
  });
});
