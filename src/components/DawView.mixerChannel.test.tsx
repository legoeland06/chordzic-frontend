/**
 * Tests du CHANGEMENT DE CANAL MIDI d'une piste depuis le MIXEUR
 * (demande Eric 19/09/2026 : « dans le mixeur, les pistes sont affichées l'une
 * à côté de l'autre avec leur instrument respectif. Ajoute la fonctionnalité de
 * changer de canal MIDI pour chaque piste (les 16 canaux MIDI) »).
 *
 * jsdom : ResizeObserver + canvas 2D mockés (PianoRoll), fetch mocké.
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import DawView from './DawView';
import { AudioEngine } from '../lib/audioEngine';
import { EMPTY_REGGAE_VARS } from '../lib/reggaeVars';
import { ALL_MIDI_CHANNELS, channelLabel, changeTrackChannel, isChannelTaken } from '../lib/trackChannels';
import type { TrackConfig } from '../lib/audioEngine';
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

function findTab(container: HTMLElement, label: string): HTMLButtonElement {
  const b = [...container.querySelectorAll('button')].find(x => x.textContent?.includes(label));
  if (!b) throw new Error(`onglet « ${label} » introuvable`);
  return b as HTMLButtonElement;
}

/** Sélecteur de canal MIDI d'une piste du mixeur (par index de colonne). */
function channelSelect(container: HTMLElement, index: number): HTMLSelectElement {
  const sels = [...container.querySelectorAll('select')]
    .filter(s => s.getAttribute('title')?.includes('Canal MIDI de la piste'));
  const s = sels[index];
  if (!s) throw new Error('sélecteur de canal MIDI introuvable dans le mixeur');
  return s as HTMLSelectElement;
}

function setSelectValue(sel: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(sel, value);
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('trackChannels — changeTrackChannel (logique pure)', () => {
  const tracks = [
    { channel: 0, label: 'Lead' },
    { channel: 2, label: 'Bass' },
  ] as unknown as TrackConfig[];

  it('déplace la config, les notes et l’instrument de rendu', () => {
    const res = changeTrackChannel(
      tracks,
      { 0: ['n0'], 2: ['n2'] },
      { 0: 'sfz-piano', 2: 'vst3-synth' },
      0,
      5,
    );
    expect(res).not.toBeNull();
    expect(res!.tracks.map(t => t.channel)).toEqual([5, 2]);
    expect(res!.pianoNotes).toEqual({ 5: ['n0'], 2: ['n2'] });
    expect(res!.renderInstruments).toEqual({ 5: 'sfz-piano', 2: 'vst3-synth' });
  });

  it('refuse un canal déjà occupé par une autre piste', () => {
    expect(changeTrackChannel(tracks, {}, {}, 0, 2)).toBeNull();
  });

  it('refuse un canal hors 0-15, un canal identique ou une piste inconnue', () => {
    expect(changeTrackChannel(tracks, {}, {}, 0, 16)).toBeNull();
    expect(changeTrackChannel(tracks, {}, {}, 0, 0)).toBeNull();
    expect(changeTrackChannel(tracks, {}, {}, 7, 8)).toBeNull();
  });

  it('les 16 canaux MIDI sont proposés et le canal 9 est étiqueté percussion', () => {
    expect(ALL_MIDI_CHANNELS).toHaveLength(16);
    expect(ALL_MIDI_CHANNELS[0]).toBe(0);
    expect(ALL_MIDI_CHANNELS[15]).toBe(15);
    expect(channelLabel(9)).toContain('percussion');
    expect(channelLabel(0)).toBe('Canal 1');
  });

  it('isChannelTaken ignore la piste elle-même', () => {
    expect(isChannelTaken(tracks, 2)).toBe(true);
    expect(isChannelTaken(tracks, 2, 2)).toBe(false);
    expect(isChannelTaken(tracks, 7)).toBe(false);
  });
});

describe('DawView — mixeur : changement de canal MIDI', () => {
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

  /** Colonnes du mixeur (cartes de piste). */
  function mixerColumns(c: HTMLElement): HTMLElement[] {
    return [...c.querySelectorAll('div')].filter(d =>
      typeof d.className === 'string' && d.className.includes('shrink-0')
      && d.className.includes('h-[320px]')
      && !d.hasAttribute('data-mixer-master')
      && !d.hasAttribute('data-mixer-purge')); // ni le bouton Purger
  }

  /** Déplie la colonne d'une piste du mixeur (bouton « … ») — la forme
   * RÉDUITE (nom + volume) est le défaut depuis le 19/09/2026. */
  function expandColumn(c: HTMLElement, name: string) {
    const col = [...c.querySelectorAll('div')].find(d =>
      typeof d.className === 'string' && d.className.includes('shrink-0')
      && [...d.querySelectorAll('span')].some(s => s.textContent?.trim() === name));
    const btn = col?.querySelector('button[aria-label^="Élargir la piste"]') as HTMLButtonElement | null;
    if (!btn) throw new Error(`colonne « ${name} » introuvable ou déjà dépliée`);
    act(() => { btn.click(); });
  }

  /** Colonne (carte) du mixeur portant le nom de piste `name`. */
  function mixerColumnNamed(c: HTMLElement, name: string): HTMLElement {
    const col = mixerColumns(c).find(d =>
      [...d.querySelectorAll('span')].some(s => s.textContent?.trim() === name) ||
      [...d.querySelectorAll('input')].some(i => (i as HTMLInputElement).value === name));
    if (!col) throw new Error(`colonne « ${name} » introuvable`);
    return col;
  }

  /** SVG du potentiomètre « Transpo » d'une colonne du mixeur. */
  function transposeKnob(col: HTMLElement): SVGElement {
    const span = [...col.querySelectorAll('span')].find(s => s.textContent?.trim() === 'Transpo');
    const svg = span?.closest('div')?.querySelector('svg');
    if (!svg) throw new Error('potentiomètre « Transpo » introuvable');
    return svg as unknown as SVGElement;
  }

  /** Drag vertical d'un potentiomètre : pointerdown puis pointermove de `dy` px
   *  vers le HAUT (dy > 0 augmente la valeur). */
  function dragKnob(svg: Element, dy: number) {
    svg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientY: 100 }));
    svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientY: 100 - dy }));
    svg.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
  }

  it('forme RÉDUITE par défaut : nom + bouton « … » + volume, sans instrument', async () => {
    const c = mount();
    await settle();
    act(() => { findTab(c, 'Mixer').click(); });

    const cols = mixerColumns(c);
    expect(cols.length).toBe(2);
    // Colonne étroite (72 px), aucun contrôle : juste le nom, le « … » et le volume
    expect(cols[0].className).toContain('w-[72px]');
    expect(cols[0].querySelectorAll('select')).toHaveLength(0);
    expect(cols[0].textContent).toContain('Lead');
    const dots = [...cols[0].querySelectorAll('button')].filter(b => b.textContent?.trim() === '…');
    expect(dots).toHaveLength(1);
    expect(cols[0].textContent).toContain('60');          // volume de la piste Lead
    expect(cols[0].querySelectorAll('input')).toHaveLength(0);
  });

  it('le bouton « … » élargit la colonne et affiche la carte complète', async () => {
    const c = mount();
    await settle();
    act(() => { findTab(c, 'Mixer').click(); });

    expect(mixerColumns(c)[0].querySelectorAll('select')).toHaveLength(0);
    expandColumn(c, 'Lead');

    const col = mixerColumns(c)[0];
    expect(col.className).toContain('w-40');
    expect(col.className).not.toContain('w-[72px]');
    // La carte complète : instrument GM, canal MIDI, FX, mute…
    expect(col.querySelectorAll('select')).toHaveLength(2);
    // Mute (« On » / « MUTE »), FX (Rv/Ch/Dl/Dr) et actions de piste
    expect([...col.querySelectorAll('button')]
      .some(b => ['On', 'MUTE'].includes(b.textContent?.trim() ?? ''))).toBe(true);
    expect(col.textContent).toContain('Rv');
    expect(col.textContent).toContain('⧉');
    // Le bouton « … » RESTE visible pour remettre la piste en forme réduite
    const collapse = [...col.querySelectorAll('button')]
      .find(b => b.getAttribute('aria-label') === 'Réduire la piste') as HTMLButtonElement;
    expect(collapse).toBeTruthy();
    expect(collapse.textContent?.trim()).toBe('…');
    act(() => { collapse.click(); });
    const colAfter = mixerColumns(c)[0];
    expect(colAfter.className).toContain('w-[72px]');
    expect(colAfter.querySelectorAll('select')).toHaveLength(0);
  });

  it('chaque colonne du mixeur propose les 16 canaux (canaux occupés désactivés)', async () => {
    const c = mount();
    await settle();
    act(() => { findTab(c, 'Mixer').click(); });
    expandColumn(c, 'Lead');

    const sel = channelSelect(c, 0);
    expect(sel.options).toHaveLength(16);
    expect(sel.value).toBe('0');
    // canal 9 : occupé par la piste Drums → indisponible pour la piste Lead
    const opt9 = [...sel.options].find(o => o.value === '9') as HTMLOptionElement;
    expect(opt9.disabled).toBe(true);
    expect(opt9.textContent).toContain('occupé');
    // canal 5 : libre
    expect(([...sel.options].find(o => o.value === '5') as HTMLOptionElement).disabled).toBe(false);
  });

  it('changer le canal remonte (from, to) au parent', async () => {
    const onTrackChannelChange = vi.fn();
    const c = mount({ onTrackChannelChange });
    await settle();
    act(() => { findTab(c, 'Mixer').click(); });
    expandColumn(c, 'Lead');

    const sel = channelSelect(c, 0);
    act(() => { setSelectValue(sel, '5'); });
    expect(onTrackChannelChange).toHaveBeenCalledWith(0, 5);
  });

  it('le bouton Piano Roll est une ICÔNE SEULE placée dans l’en-tête (à côté du titre)', async () => {
    const c = mount();
    await settle();
    act(() => { findTab(c, 'Mixer').click(); });
    expandColumn(c, 'Lead');
    expandColumn(c, 'Drums');

    const rolls = [...c.querySelectorAll('button')]
      .filter(b => b.getAttribute('title')?.includes('Piano Roll intégré de cette piste'));
    expect(rolls.length).toBeGreaterThanOrEqual(2);       // une par piste MIDI
    // Icône seule : plus de libellé « Roll »
    expect(rolls[0].textContent?.trim()).toBe('🎹');
    expect(c.textContent).not.toContain('🎹 Roll');
    // Placé dans l’en-tête, AVANT le champ du titre de la piste
    const input = [...c.querySelectorAll('input')]
      .find(i => i.getAttribute('title') === 'Renommer la piste')!;
    expect(input.compareDocumentPosition(rolls[0]) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it('une piste de PERCUSSION affiche son ROUTAGE (canal 10, kit), pas un canal porteur', async () => {
    const c = mount();
    await settle();
    act(() => { findTab(c, 'Mixer').click(); });
    expandColumn(c, 'Lead');
    expandColumn(c, 'Drums');

    // 2 colonnes : Lead (canal 0) + Drums (canal 9) → un seul sélecteur de canal.
    const sels = [...c.querySelectorAll('select')]
      .filter(s => s.getAttribute('title')?.includes('Canal MIDI de la piste'));
    expect(sels).toHaveLength(1);
    const routage = [...c.querySelectorAll('div')]
      .filter(d => d.textContent?.startsWith('🥁 Percussion → canal 10'));
    expect(routage.length).toBeGreaterThan(0);
  });

  it('sélectionner le canal courant ne déclenche rien', async () => {
    const onTrackChannelChange = vi.fn();
    const c = mount({ onTrackChannelChange });
    await settle();
    act(() => { findTab(c, 'Mixer').click(); });
    expandColumn(c, 'Lead');

    const sel = channelSelect(c, 0);
    act(() => { setSelectValue(sel, '0'); });
    expect(onTrackChannelChange).not.toHaveBeenCalled();
  });

  // ── TRANSPOSITION GLOBALE de piste (12/10/2026) ──────────────────

  it('piste MÉLODIQUE : potentiomètre « Transpo » (−36..+36) ; absent en PERCUSSION', async () => {
    const c = mount();
    await settle();
    act(() => { findTab(c, 'Mixer').click(); });
    expandColumn(c, 'Lead');
    expandColumn(c, 'Drums');

    const lead = mixerColumnNamed(c, 'Lead');
    const drums = mixerColumnNamed(c, 'Drums');
    expect(lead.textContent).toContain('Transpo');
    expect(transposeKnob(lead)).toBeTruthy();
    // Valeur affichée : 0 par défaut
    expect(lead.textContent).toContain('0');
    // La percussion n'a PAS de transposition (hauteur d'un kit GM)
    expect(drums.textContent).not.toContain('Transpo');
  });

  it('draguer le potentiomètre remonte { transpose } au parent (cranté au demi-ton)', async () => {
    const onUpdateTrack = vi.fn();
    const c = mount({ onUpdateTrack });
    await settle();
    act(() => { findTab(c, 'Mixer').click(); });
    expandColumn(c, 'Lead');

    const svg = transposeKnob(mixerColumnNamed(c, 'Lead'));
    // Plage 72 demi-tons sur 110 px → +18,34 px ≈ +12 demi-tons.
    act(() => { dragKnob(svg, 18.34); });
    expect(onUpdateTrack).toHaveBeenCalledWith(0, { transpose: 12 });
  });

  it('la transposition est bornée (−36..+36)', async () => {
    const onUpdateTrack = vi.fn();
    const c = mount({ onUpdateTrack });
    await settle();
    act(() => { findTab(c, 'Mixer').click(); });
    expandColumn(c, 'Lead');

    const svg = transposeKnob(mixerColumnNamed(c, 'Lead'));
    act(() => { dragKnob(svg, 300); }); // largement au-delà du maximum
    expect(onUpdateTrack).toHaveBeenCalledWith(0, { transpose: 36 });
  });
});
