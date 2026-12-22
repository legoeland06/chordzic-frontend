/**
 * Tests de la FUSION (14/09) : l'application n'a plus qu'UN mode (Navig/DAW) ;
 * le « Live » est devenu une VUE (onglet 🎼 Live du panneau supérieur).
 *
 * Vérifie que :
 *  - l'onglet 🎼 Live existe et monte le PianoLivePanel en mode `live`
 *    (insertion dans la GRILLE, pas dans la piste) ;
 *  - l'onglet 🎹 Piano monte le PianoLivePanel en mode `navig` ;
 *  - l'insertion depuis la vue Live remonte bien au parent via `onGridInsert`.
 *
 * jsdom : ResizeObserver + canvas 2D mockés (PianoRoll), fetch mocké
 * (polling /live-input → accord Fm tenu).
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import DawView from './DawView';
import { AudioEngine } from '../lib/audioEngine';
import { EMPTY_REGGAE_VARS } from '../lib/reggaeVars';
import type { LiveInstrumentState } from '../lib/liveInstrument';
import type { ProjectFolder } from '../lib/folders';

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
      { channel: 9, label: 'Drums', program: 1, volume: 90, mute: false },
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

/** Déplie TOUTES les colonnes du mixeur (la forme réduite — nom + volume —
 * est le défaut depuis le 19/09/2026 : le bouton « … » élargit la piste). */
function expandAllMixerColumns(container: HTMLElement) {
  for (;;) {
    const btn = [...container.querySelectorAll('button[aria-label^="Élargir la piste"]')][0] as HTMLButtonElement | undefined;
    if (!btn) break;
    act(() => { btn.click(); });
  }
}

describe('DawView — mode UNIQUE (onglet 🎼 Live supprimé le 24/09/2026)', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(makeCtxMock() as never);
    // accord Fm tenu (F Ab C) → reconnu, insérable.
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('/live-input')) {
        return new Response(JSON.stringify({ device: 'Roland RD-88', active: [41, 44, 48] }), {
          status: 200, headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as unknown as typeof fetch;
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

  it('expose les onglets 🎹 Piano / 🎚 Mixer et PLUS d’onglet 🎼 Live', async () => {
    const c = mount();
    await settle();
    // Onglet 🎼 Live SUPPRIMÉ : plus aucun bouton ne porte ce libellé.
    const liveTab = [...c.querySelectorAll('button')]
      .find(x => x.textContent?.trim() === '🎼 Live');
    expect(liveTab).toBeUndefined();
    expect(findTab(c, 'Piano')).toBeTruthy();
    expect(findTab(c, 'Mixer')).toBeTruthy();
  });

  it('un onglet mémorisé « live » (supprimé) retombe sur 🎹 Piano', async () => {
    localStorage.setItem('chordzic_layout_v1', JSON.stringify({ panelTab: 'live' }));
    try {
      const c = mount();
      await settle();
      // Sans la normalisation `normalizePanelTab`, le panneau resterait VIDE
      // (aucun onglet actif) — le test le détecte.
      expect(c.textContent).toContain('aucune piste sélectionnée');
    } finally {
      localStorage.removeItem('chordzic_layout_v1');
    }
  });

  it("la vue 🎹 Piano insère l'accord reconnu dans la GRILLE (bouton « + Grille », onGridInsert)", async () => {
    const onGridInsert = vi.fn();
    const c = mount({ onGridInsert });
    await settle();
    act(() => { findTab(c, 'Piano').click(); });
    await settle();

    // ex-mode Live : « + Grille » écrit l'accord détecté dans la grille,
    // sans exiger de piste sélectionnée.
    const insertBtn = [...c.querySelectorAll('button')]
      .find(b => b.textContent?.includes('+ Grille')) as HTMLButtonElement | undefined;
    expect(insertBtn).toBeTruthy();
    expect(insertBtn!.disabled).toBe(false);

    act(() => { insertBtn!.click(); });
    expect(onGridInsert).toHaveBeenCalledTimes(1);
    expect(onGridInsert.mock.calls[0][0]).toMatchObject({ label: 'Fm' });
  });

  it("la vue 🎹 Piano insère dans la PISTE (bouton « + Piste »)", async () => {
    const c = mount();
    await settle();
    act(() => { findTab(c, 'Piano').click(); });
    await settle();

    const insertBtn = [...c.querySelectorAll('button')]
      .find(b => b.textContent?.includes('+ Piste'));
    expect(insertBtn).toBeTruthy();
    // Pas de piste agrandie → aucune piste cible (l'insertion reste bloquée).
    expect(c.textContent).toContain('aucune piste sélectionnée');
  });
});

describe('DawView — SOLO (MIDI + audio indissociés) et infos figées', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(makeCtxMock() as never);
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      // Panneau 🏷️ Annotations : catalogue servi par le générateur
      if (String(url).includes('/annotations')) {
        return new Response(JSON.stringify([
          { kind: 'FILL', label: 'FILL', category: 'Fills', words: ['FILL', 'ROLL'], effect: 'Fill de batterie.', example: '** FILL' },
          { kind: 'BREAK', label: 'BREAK', category: 'Coupures', words: ['BREAK'], effect: 'Coupure mélodique.', example: '** BREAK' },
        ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ device: null, active: [] }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;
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

  /** Boutons « S » (solo) de la vue courante, par TITRE (les lanes compactes
   *  et le mixeur en exposent chacun un). */
  const soloButtons = (c: HTMLElement) =>
    [...c.querySelectorAll('button')].filter(b => b.textContent?.trim() === 'S') as HTMLButtonElement[];
  const midiSoloButtons = (c: HTMLElement) =>
    soloButtons(c).filter(b => (b.getAttribute('title') ?? '').includes('piste MIDI'));
  const audioSoloButtons = (c: HTMLElement) =>
    soloButtons(c).filter(b => (b.getAttribute('title') ?? '').includes('piste audio'));

  it('le mixeur expose un bouton S pour chaque piste MIDI ET chaque piste audio', async () => {
    const onUpdateTrack = vi.fn();
    const onUpdateAudioTrack = vi.fn();
    const c = mount({
      onUpdateTrack,
      onUpdateAudioTrack,
      audioTracks: [{
        id: 'a1', name: 'Audio 1', volume: 100, mute: false,
        clips: [{ id: 'c1', file: 'f.wav', startBeat: 0, srcStartSec: 0, srcEndSec: 1, buffer: null }],
      }],
    });
    await settle();
    act(() => { findTab(c, 'Mixer').click(); });
    await settle();
    expandAllMixerColumns(c);

    // 2 pistes MIDI (Lead, Drums) + 1 piste audio — chacune a son bouton S
    // (lane compacte + colonne de mixeur, dépliée par le bouton « … »).
    expect(midiSoloButtons(c)).toHaveLength(4);
    expect(audioSoloButtons(c)).toHaveLength(2);

    act(() => { midiSoloButtons(c)[0].click(); });
    expect(onUpdateTrack).toHaveBeenCalledWith(0, { solo: true });

    act(() => { audioSoloButtons(c)[0].click(); });
    expect(onUpdateAudioTrack).toHaveBeenCalledWith('a1', { solo: true });
  });

  it('une piste en solo est mise en valeur, les autres estompées', async () => {
    const c = mount({
      tracks: [
        { channel: 0, label: 'Lead', program: 51, volume: 60, mute: false, solo: true },
        { channel: 9, label: 'Drums', program: 1, volume: 90, mute: false },
      ],
    });
    await settle();
    act(() => { findTab(c, 'Mixer').click(); });
    await settle();
    expandAllMixerColumns(c);

    // Le bouton S de la piste solo est actif (ambre) ; ceux du Drums non.
    const btns = midiSoloButtons(c);
    expect(btns).toHaveLength(4); // Lead + Drums × (mixeur + lane)
    const ambre = btns.filter(b => b.className.includes('bg-amber'));
    const gris = btns.filter(b => !b.className.includes('bg-amber'));
    expect(ambre).toHaveLength(2); // les DEUX boutons S de la piste en solo
    expect(ambre.every(b => (b.getAttribute('title') ?? '').startsWith('Couper le solo'))).toBe(true);
    expect(gris.every(b => (b.getAttribute('title') ?? '').startsWith('Solo :'))).toBe(true);
    // La colonne de la piste NON solo est estompée (coupée par le solo).
    const cols = [...c.querySelectorAll('div.w-40')];
    expect(cols.length).toBeGreaterThanOrEqual(2);
    expect(cols[0].className).not.toContain('opacity-60');
    expect(cols[1].className).toContain('opacity-60');
  });

  it('statut + auto-sauvegarde FIGÉS dans la zone de transport', async () => {
    const ts = new Date('2026-09-18T01:23:00').getTime();
    const c = mount({ status: '✅ Session sauvegardée', statusColor: 'text-green-400', lastAutosaveAt: ts });
    await settle();
    // Le statut et l'horodatage sont rendus dans la ZONE de transport, toujours
    // visible (c'est un panneau de premier niveau depuis le 23/09).
    const zone = c.querySelector('[data-testid="zone-transport"]');
    expect(zone).toBeTruthy();
    expect(zone!.textContent).toContain('Session sauvegardée');
    expect(zone!.textContent).toContain('01:23');
  });

  it('le champ d’édition ouvre le panneau Annotations (catalogue serveur) et insère au clic', async () => {
    const onInsertAnnotation = vi.fn();
    const c = mount({ onInsertAnnotation });
    await settle();

    // Le panneau vit désormais dans l'ONGLET « 📝 Structure » du panneau
    // supérieur (migration 26/10) : on active l'onglet d'abord.
    const tabBtn = [...c.querySelectorAll('button')]
      .find(b => (b.textContent ?? '').includes('Structure')) as HTMLButtonElement;
    expect(tabBtn, 'bouton d’onglet Structure').toBeTruthy();
    act(() => { tabBtn.click(); });
    await settle();

    // Ouvre le panneau « 📝 Accords & structure » (le bouton de bascule ne
    // porte que le chevron : on le retrouve via le titre voisin)
    const titleSpan = [...c.querySelectorAll('span')]
      .find(s => (s.textContent ?? '').includes('Accords & structure'));
    expect(titleSpan).toBeTruthy();
    const panelBtn = titleSpan!.closest('div')!.querySelector('button') as HTMLButtonElement;
    expect(panelBtn).toBeTruthy();
    act(() => { panelBtn.click(); });
    await settle();

    const textarea = c.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea).toBeTruthy();
    act(() => { textarea.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });
    await settle();

    // Le panneau ne s'ouvre PLUS au focus (demande Eric 26/10) : on l'ouvre
    // explicitement via son bouton, puis le catalogue doit être visible.
    const annBtn = [...c.querySelectorAll('button')]
      .find(b => (b.textContent ?? '').includes('Annotations du générateur')) as HTMLButtonElement;
    expect(annBtn).toBeTruthy();
    act(() => { annBtn.click(); });
    await settle();
    expect(c.textContent).toContain('Annotations du générateur');
    const fillBtn = [...c.querySelectorAll('button')].find(b => b.textContent?.includes('<FILL>')) as HTMLButtonElement;
    expect(fillBtn).toBeTruthy();

    act(() => { fillBtn.click(); });
    expect(onInsertAnnotation).toHaveBeenCalledWith('FILL');
  });

  it('le bouton 🎼 demande l’ouverture de la modal « accord en cours »', async () => {
    const onShowNow = vi.fn();
    const c = mount({ onShowNow });
    await settle();
    const btn = [...c.querySelectorAll('button')].find(b => {
      const t = b.getAttribute('title') ?? '';
      return t.includes('Afficher l’accord en cours') || t.includes("Afficher l'accord en cours");
    }) as HTMLButtonElement | undefined;
    expect(btn).toBeTruthy();
    act(() => { btn!.click(); });
    expect(onShowNow).toHaveBeenCalledTimes(1);
  });

  it('timeline : split HORIZONTAL redimensionnable (noms de pistes ⇄ lanes)', async () => {
    const c = mount();
    await settle();

    // Le groupe de la timeline est le SEUL horizontal (le cœur est vertical).
    const groups = [...c.querySelectorAll('[data-panel-group]')];
    const horiz = groups.filter(g => g.getAttribute('data-panel-group-direction') === 'horizontal');
    expect(horiz).toHaveLength(1);

    // Deux panneaux : colonne des NOMS (168 px par défaut) puis les LANES.
    const panels = [...horiz[0].querySelectorAll(':scope > [data-panel]')];
    expect(panels).toHaveLength(2);
    expect(panels[0].getAttribute('data-panel-id')).toBe('timeline-names');
    expect(panels[1].getAttribute('data-panel-id')).toBe('timeline-lanes');

    // La colonne des noms porte les étiquettes de piste (Lead/Drums).
    expect(panels[0].textContent).toContain('Lead');
    expect(panels[0].textContent).toContain('Drums');

    // Poignée glissable verticale (curseur col-resize) entre les deux.
    const handle = horiz[0].querySelector('[data-resize-handle]') as HTMLElement | null;
    expect(handle).toBeTruthy();
    expect(handle!.className).toContain('cursor-col-resize');
  });

  it('timeline : règle des locators dans le conteneur défilant (scroll natif, sans retard)', async () => {
    const c = mount();
    await settle();

    const locators = c.querySelector('[data-testid="timeline-locators"]') as HTMLElement | null;
    const markers = c.querySelector('[data-testid="timeline-markers"]') as HTMLElement | null;
    expect(locators).toBeTruthy();
    expect(markers).toBeTruthy();
    const scroller = locators!.closest('.overflow-x-auto');
    expect(scroller).toBeTruthy();
    expect(scroller!.contains(markers)).toBe(true);
    // Le défilement est NATIF : aucun translateX piloté par l'état React
    // (sinon la règle retarde d'une image sur la grille pendant le suivi).
    expect(locators!.firstElementChild?.getAttribute('style') ?? '').not.toContain('translateX');
    expect(markers!.firstElementChild?.getAttribute('style') ?? '').not.toContain('translateX');

    // Le canvas MIDI n'est plus décalé d'1 px par une bordure de layout.
    const lane = c.querySelector('[data-testid="lane-m-0"]') as HTMLElement | null;
    expect(lane).toBeTruthy();
    const laneInner = lane!.firstElementChild as HTMLElement | null;
    expect(laneInner?.className).toContain('outline');
    expect(laneInner?.className).not.toContain('border border-gray-800');
  });

  it('phase 2 : la poignée ⠿ réordonne les zones (ex. transport en bas)', async () => {
    localStorage.removeItem('chordzic_layout_v1');
    const c = mount();
    await settle();

    // Zones en FLUX (choix Eric 26/10) : plus de PanelGroup vertical.
    const order = () => [...c.querySelectorAll('[data-zone]')]
      .map(z => z.getAttribute('data-zone'));
    expect(order()).toEqual(['transport', 'controle', 'superieur', 'timeline']);

    // Un rail de réordonnancement par zone (bord gauche).
    expect(c.querySelectorAll('[aria-label^="Réordonner la zone"]')).toHaveLength(4);
    const rail = c.querySelector('[aria-label*="Transport"]') as HTMLElement;
    expect(rail).toBeTruthy();

    // Glisser le transport → dépôt sur la zone « Pistes (timeline) ».
    const dt = { effectAllowed: '', dropEffect: '', setData() {}, getData: () => '' };
    const ev = (type: string) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'dataTransfer', { value: dt });
      return e;
    };
    act(() => { rail.dispatchEvent(ev('dragstart')); });
    const target = c.querySelector('[data-zone="timeline"]') as HTMLElement;
    act(() => { target.dispatchEvent(ev('dragover')); target.dispatchEvent(ev('drop')); });
    await settle();

    // Le transport est descendu en dernier (ordre mémorisé en préférence).
    expect(order()).toEqual(['controle', 'superieur', 'timeline', 'transport']);
    expect(JSON.parse(localStorage.getItem('chordzic_layout_v1')!).zoneOrder)
      .toEqual(['controle', 'superieur', 'timeline', 'transport']);
  });

  it('un DÉPÔT DE TEXTE n’est PAS annulé par les zones (glisser du texte dans le champ)', async () => {
    // Bug du 16/10/2026 : le conteneur de zone appelait preventDefault() sur
    // TOUT drop → le navigateur n'insérait JAMAIS le texte déplacé dans le
    // champ des accords (« je relâche et rien ne se passe »). Un drop de texte
    // doit donc rester NON annulé ; un drop non-texte (fichier) reste annulé
    // (sinon Chrome ouvrirait le fichier déposé).
    const c = mount();
    await settle();
    const zone = c.querySelector('[data-zone="controle"]') as HTMLElement;
    expect(zone).toBeTruthy();

    const drop = (types: string[]) => {
      const dt = { effectAllowed: 'move', dropEffect: 'move', types, setData() {}, getData: () => '' };
      const e = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'dataTransfer', { value: dt });
      act(() => { zone.dispatchEvent(e); });
      return e;
    };

    // L'ordre des ZONES ne doit pas bouger sous l'effet d'un drop de texte
    // (comparaison AVANT/APRÈS : l'ordre courant dépend des préférences
    // mémorisées par les autres tests).
    const order = () => [...c.querySelectorAll('[data-zone]')]
      .map(z => z.getAttribute('data-zone')!)
      .filter(id => ['transport', 'controle', 'superieur', 'timeline'].includes(id));
    const avant = order();
    expect(drop(['text/plain']).defaultPrevented).toBe(false);   // texte → le navigateur fait
    expect(drop(['Files']).defaultPrevented).toBe(true);        // fichier → on intercepte
    expect(order()).toEqual(avant);
  });

  it('phase 3 : le rail ⠿ se pilote au CLAVIER (↑ / ↓)', async () => {
    localStorage.removeItem('chordzic_layout_v1');
    const c = mount();
    await settle();
    const order = () => [...c.querySelectorAll('[data-zone]')]
      .map(z => z.getAttribute('data-zone'));

    const rail = c.querySelector('[aria-label*="Transport"]') as HTMLElement;
    expect(rail.getAttribute('tabindex')).toBe('0');

    act(() => { rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
    await settle();
    expect(order()).toEqual(['controle', 'transport', 'superieur', 'timeline']);

    const rail2 = c.querySelector('[aria-label*="Transport"]') as HTMLElement;
    act(() => { rail2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); });
    await settle();
    expect(order()).toEqual(['transport', 'controle', 'superieur', 'timeline']);
  });

  it('phase 3 : hauteur du plan de travail EXTENSIBLE (var CSS qui suit le projet)', async () => {
    mount();
    await settle();
    const small = parseFloat(document.documentElement.style.getPropertyValue('--chordzic-work-min-h'));
    expect(small).toBeGreaterThan(280);   // plancher réel (zones + marges)
    expect(small).toBeLessThan(1000);     // petit projet : sous la hauteur d'écran

    // Beaucoup de pistes → le plancher grandit (≈ 30 px par lane) : la page
    // pourra défiler au lieu d'écraser les zones.
    act(() => { root.unmount(); });
    mount({
      tracks: Array.from({ length: 24 }, (_, i) => ({ channel: i === 9 ? 9 : i, label: `P${i}`, program: 1, volume: 80, mute: false })),
      pianoNotes: {},
    });
    await settle();
    const big = parseFloat(document.documentElement.style.getPropertyValue('--chordzic-work-min-h'));
    expect(big).toBeGreaterThan(small + 20 * 30 - 5);
  });
});


describe('DawView — pistes RÉPERTOIRE (dossiers)', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(makeCtxMock() as never);
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })) as unknown as typeof fetch;
  });
  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.restoreAllMocks();
  });

  function Harness() {
    const [folders, setFolders] = useState<ProjectFolder[]>([{ id: 'f1', name: 'Répertoire_MIDI', collapsed: false }]);
    const [tracks, setTracks] = useState([
      { channel: 0, label: 'Lead', program: 51, volume: 60, mute: false, folderId: 'f1' as string | null },
      { channel: 9, label: 'Drums', program: 1, volume: 90, mute: false, folderId: null as string | null },
    ]);
    return (
      <DawView
        {...baseProps({
          folders,
          onFoldersChange: setFolders,
          tracks,
          onUpdateTrack: (ch, cfg) => setTracks(prev => prev.map(t => t.channel === ch ? { ...t, ...cfg, folderId: cfg.folderId ?? t.folderId } : t)),
        })}
      />
    );
  }

  function mount() {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => { root.render(<Harness />); });
    return container;
  }

  it('replie/déplie les enfants et crée un nouveau répertoire', async () => {
    const c = mount();
    await settle();
    const folderName = () => c.querySelector('[data-testid="lane-name-folder-f1"]') as HTMLElement | null;
    expect(folderName()).toBeTruthy();
    expect(c.textContent).toContain('Répertoire_MIDI');
    expect(c.querySelector('[data-testid="lane-name-m-0"]')).toBeTruthy();
    expect(c.querySelector('[data-testid="lane-folder-f1"]')).toBeTruthy();
    // Replier : la piste enfant disparaît des noms ET des lanes
    const collapse = [...folderName()!.querySelectorAll('button')].find(b => b.title === 'Replier le répertoire') as HTMLButtonElement;
    act(() => { collapse.click(); });
    expect(c.querySelector('[data-testid="lane-name-m-0"]')).toBeNull();
    expect(c.querySelector('[data-testid="lane-m-0"]')).toBeNull();
    // Déplier : elle revient
    const expand = [...folderName()!.querySelectorAll('button')].find(b => b.title === 'Déplier le répertoire') as HTMLButtonElement;
    act(() => { expand.click(); });
    expect(c.querySelector('[data-testid="lane-name-m-0"]')).toBeTruthy();
    // Créer un répertoire
    const addBtn = [...c.querySelectorAll('button')].find(b => b.textContent?.includes('Répertoire')) as HTMLButtonElement;
    expect(addBtn).toBeTruthy();
    act(() => { addBtn.click(); });
    expect(c.querySelectorAll('[data-testid^="lane-name-folder-"]').length).toBe(2);
  });
});
