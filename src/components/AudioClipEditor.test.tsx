/**
 * Tests d'intégration AudioClipEditor (jsdom) — filet EXISTANT + nouveautés :
 * rendu des blocs, sélection au clic, ancre de coupe (Scinder au clic aimanté,
 * sinon playhead), drag déplacement SNAPÉ, trim par poignées, presse-papiers
 * (Copier/Couper/Coller), suppression 🗑.
 *
 * ⚠️ jsdom n'a pas de layout : getBoundingClientRect → 0. Le composant ne
 * dépend que de `clientX` des événements + de l'échelle sx
 * (contentWidthPx/totalBeats) → les coordonnées sont pilotables par les
 * événements (helpers ci-dessous). Les canvas 2D ne sont pas implémentés :
 * getContext → null → branches sans dessin (gardées).
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { useState } from 'react';
import AudioClipEditor from './AudioClipEditor';
import type { AudioClipDoc, AudioTrackState } from '../lib/audioClip';
import { getProjectClipboard, makeAudioClipboard, setProjectClipboard } from '../lib/projectClipboard';
import { copyAudioClips } from '../lib/audioClip';

// Polyfill PointerEvent (absent de jsdom) : sous-classe de MouseEvent.
if (typeof window !== 'undefined' && !window.PointerEvent) {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  (window as unknown as { PointerEvent: typeof PointerEvent }).PointerEvent =
    PointerEventPolyfill as unknown as typeof PointerEvent;
}

const T = 120; // 1 beat = 0,5 s
const TOTAL_BEATS = 64;
const CONTENT_PX = 640; // sx = 10 px/beat
const H = 40;

function clip(partial: Partial<AudioClipDoc> & { id: string }): AudioClipDoc {
  return {
    file: '',
    startBeat: 0,
    srcStartSec: 0,
    srcEndSec: 2, // 4 beats @120
    ...partial,
  };
}

function track(clips: AudioClipDoc[]): AudioTrackState {
  return {
    id: 'aud-1',
    name: 'Audio 1',
    volume: 100,
    mute: false,
    clips: clips.map(c => ({ ...c, buffer: null })),
  };
}

/** Harness contrôlé : onClipsChange met à jour l'état → re-render réel. */
function Harness({ initial, snapUnit = 1, playheadAt = 32, onScrub }: {
  initial: AudioClipDoc[];
  snapUnit?: number;
  playheadAt?: number;
  onScrub?: (b: number) => void;
}) {
  const [clips, setClips] = useState(initial);
  return (
    <AudioClipEditor
      track={track(clips)}
      tempo={T}
      totalBeats={TOTAL_BEATS}
      contentWidthPx={CONTENT_PX}
      height={H}
      onScrub={onScrub ?? (() => {})}
      getPlayheadBeat={() => playheadAt}
      onClipsChange={(c) => setClips(c)}
      snapUnit={snapUnit}
    />
  );
}

function renderEditor(initial: AudioClipDoc[], opts?: { snapUnit?: number; playheadAt?: number; onScrub?: (b: number) => void }): Root {
  const root = createRoot(document.body);
  act(() => {
    root.render(<Harness initial={initial} {...opts} />);
  });
  return root;
}

/** Blocs = divs absolus data-clip-block. */
function blocks(): HTMLElement[] {
  return Array.from(document.querySelectorAll('[data-clip-block]')) as HTMLElement[];
}

function sortedBlocks(): HTMLElement[] {
  return blocks().sort((a, b) => parseFloat(a.style.left) - parseFloat(b.style.left));
}

function btn(titlePart: string): HTMLButtonElement {
  const b = Array.from(document.querySelectorAll('button')).find(x => x.title.includes(titlePart));
  if (!b) throw new Error(`bouton introuvable (title ~ ${titlePart})`);
  return b;
}

function dispatchPointer(target: EventTarget, type: string, clientX: number): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX, pointerId: 1 }));
}

function windowPointer(type: string, clientX: number): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX, pointerId: 1 }));
}

beforeEach(() => setProjectClipboard(null));
afterEach(() => {
  document.body.innerHTML = '';
});

describe('<AudioClipEditor /> — rendu des blocs', () => {
  it('positionne chaque bloc selon startBeat × sx et sa durée (fenêtre)', () => {
    const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 3 }); // 6 beats → w=60
    const c2 = clip({ id: 'c2', startBeat: 20, srcEndSec: 1 }); // 2 beats → w=20
    const root = renderEditor([c1, c2]);
    const els = sortedBlocks();
    expect(els).toHaveLength(2);
    expect(els[0].style.left).toBe('80px');
    expect(els[0].style.width).toBe('60px');
    expect(els[1].style.left).toBe('200px');
    expect(els[1].style.width).toBe('20px');
    act(() => root.unmount());
  });

  it('affiche une waveform par bloc + fond de lane (canvas présents)', () => {
    const c1 = clip({ id: 'c1', startBeat: 0, srcEndSec: 2 });
    const root = renderEditor([c1]);
    expect(document.querySelectorAll('canvas').length).toBeGreaterThanOrEqual(2);
    act(() => root.unmount());
  });
});

describe('<AudioClipEditor /> — sélection + badge d actions', () => {
  it('un clic (pointerdown) sur un bloc le sélectionne : badge visible', () => {
    const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 2 });
    const root = renderEditor([c1]);
    expect(document.body.textContent).not.toContain('🗑');
    act(() => dispatchPointer(blocks()[0], 'pointerdown', 90));
    expect(document.body.textContent).toContain('🗑');
    act(() => root.unmount());
  });

  it('Scinder à l ENDROIT CLIQUÉ, aimanté sur la grille (ancre posée au clic)', () => {
    const c1 = clip({ id: 'c1', file: 'take.wav', startBeat: 8, srcEndSec: 4 }); // bloc [8,16[
    const root = renderEditor([c1], { playheadAt: 32 }); // playhead AILLEURS
    // Clic à clientX 104 → beat brut 10,4 → aimanté 10 → coupe à 10
    act(() => dispatchPointer(blocks()[0], 'pointerdown', 104));
    act(() => btn('Scinder le bloc').click());
    const els = sortedBlocks();
    expect(els).toHaveLength(2);
    // gauche [8,10[ (w=20), droite [10,16[ (left=100, w=60)
    expect(els[0].style.left).toBe('80px');
    expect(els[0].style.width).toBe('20px');
    expect(els[1].style.left).toBe('100px');
    expect(els[1].style.width).toBe('60px');
    act(() => root.unmount());
  });

  it('le marqueur de coupe (ligne pointillée) apparaît au point cliqué aimanté', () => {
    const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 4 });
    const root = renderEditor([c1]);
    act(() => dispatchPointer(blocks()[0], 'pointerdown', 124)); // beat 12,4 → 12
    const marker = Array.from(document.querySelectorAll('div')).find(d =>
      d.className.includes('border-dashed') && d.className.includes('pointer-events-none'));
    expect(marker).toBeDefined();
    expect(marker!.style.left).toBe('40px'); // (12 − 8) × 10
    act(() => root.unmount());
  });

  it('SANS ancre (double-clic) → Scinder au PLAYHEAD quand il est dans le bloc', () => {
    const c1 = clip({ id: 'c1', file: 'take.wav', startBeat: 8, srcEndSec: 4 });
    const root = renderEditor([c1], { playheadAt: 12 });
    act(() => dispatchPointer(blocks()[0], 'dblclick', 90)); // sélection SANS ancre
    act(() => btn('Scinder le bloc').click());
    const els = sortedBlocks();
    expect(els).toHaveLength(2);
    expect(els[0].style.left).toBe('80px');
    expect(els[0].style.width).toBe('40px'); // [8,12[
    expect(els[1].style.left).toBe('120px');
    expect(els[1].style.width).toBe('40px'); // [12,16[
    act(() => root.unmount());
  });

  it('🗑 supprime le clip sélectionné', () => {
    const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 2 });
    const c2 = clip({ id: 'c2', startBeat: 20, srcEndSec: 2 });
    const root = renderEditor([c1, c2]);
    act(() => dispatchPointer(blocks()[0], 'pointerdown', 90));
    act(() => btn('Supprimer ce bloc').click());
    expect(blocks()).toHaveLength(1);
    act(() => root.unmount());
  });
});

describe('<AudioClipEditor /> — presse-papiers audio', () => {
  it('📋 Copier le bloc sélectionné → presse-papiers audio (1 bloc, même fenêtre)', () => {
    const c1 = clip({ id: 'c1', file: 'a.wav', startBeat: 8, srcStartSec: 0.5, srcEndSec: 3 });
    const root = renderEditor([c1]);
    act(() => dispatchPointer(blocks()[0], 'pointerdown', 90));
    act(() => btn('Copier ce bloc').click());
    const cb = getProjectClipboard();
    expect(cb).not.toBeNull();
    expect(cb!.audioClips).toHaveLength(1);
    expect(cb!.audioClips![0]).toMatchObject({ file: 'a.wav', startBeat: 8, srcStartSec: 0.5, srcEndSec: 3 });
    expect(cb!.sourceTrackId).toBe('aud-1');
    act(() => root.unmount());
  });

  it('📥 Coller même piste → relatif À LA TÊTE DE LECTURE (le bloc copié arrive à 32)', () => {
    const c1 = clip({ id: 'c1', file: 'a.wav', startBeat: 8, srcEndSec: 2 });
    const root = renderEditor([c1], { playheadAt: 32 });
    act(() => dispatchPointer(blocks()[0], 'pointerdown', 90));
    act(() => btn('Copier ce bloc').click());
    act(() => btn('Coller dans cette piste').click());
    const els = sortedBlocks();
    expect(els).toHaveLength(2);
    // minStart = 8 → offset 24 → nouveau bloc à 32 (left 320)
    expect(els[1].style.left).toBe('320px');
    expect(els[1].style.width).toBe('40px');
    act(() => root.unmount());
  });

  it('📥 Coller depuis une AUTRE piste → miroir : mêmes emplacements (chevauchement OK)', () => {
    const c1 = clip({ id: 'c1', file: 'a.wav', startBeat: 8, srcEndSec: 2 });
    const root = renderEditor([c1]);
    // Presse-papiers venant d une AUTRE piste (aud-other)
    setProjectClipboard(makeAudioClipboard(copyAudioClips([clip({ id: 'x', file: 'b.wav', startBeat: 24, srcEndSec: 2 })]), 'aud-other', 'Autre', false));
    act(() => dispatchPointer(blocks()[0], 'pointerdown', 90));
    act(() => btn('Coller dans cette piste').click());
    const els = sortedBlocks();
    expect(els).toHaveLength(2);
    expect(els[1].style.left).toBe('240px'); // startBeat 24 × 10
    act(() => root.unmount());
  });

  it('Couper = copier PUIS retirer le bloc (la piste reste, le presse-papiers est rempli)', () => {
    const c1 = clip({ id: 'c1', file: 'a.wav', startBeat: 8, srcEndSec: 2 });
    const root = renderEditor([c1]);
    act(() => dispatchPointer(blocks()[0], 'pointerdown', 90));
    act(() => btn('Couper : copier').click());
    expect(blocks()).toHaveLength(0); // la piste reste vierge
    expect(getProjectClipboard()!.audioClips).toHaveLength(1);
    act(() => root.unmount());
  });

  it('📥 Coller avec un presse-papiers de NOTES → aucune action', () => {
    const c1 = clip({ id: 'c1', file: 'a.wav', startBeat: 8, srcEndSec: 2 });
    const root = renderEditor([c1]);
    setProjectClipboard({ notes: [], minStart: 0, sourceChannel: 0, sourceLabel: 'Lead', wholeTrack: false, copiedAt: 0 });
    act(() => dispatchPointer(blocks()[0], 'pointerdown', 90));
    act(() => btn('Coller dans cette piste').click());
    expect(blocks()).toHaveLength(1);
    act(() => root.unmount());
  });
});

describe('<AudioClipEditor /> — scrub au clic sur le fond', () => {
  it('pointerdown sur le fond (hors bloc) → onScrub(beat sous le curseur)', () => {
    const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 2 });
    const onScrub = vi.fn();
    const root = renderEditor([c1], { onScrub });
    // Fond de lane : le wrapper racine — clic à clientX 200 → beat 20
    const wrap = document.querySelector('[data-clip-block]')!.parentElement!;
    act(() => dispatchPointer(wrap, 'pointerdown', 200));
    expect(onScrub).toHaveBeenCalledWith(20);
    act(() => root.unmount());
  });

  it('le pointerdown sur un bloc NE scrub PAS (stopPropagation)', () => {
    const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 2 });
    const onScrub = vi.fn();
    const root = renderEditor([c1], { onScrub });
    act(() => dispatchPointer(blocks()[0], 'pointerdown', 90));
    expect(onScrub).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
});

describe('<AudioClipEditor /> — drags fenêtrés sur window (1 seul apply par mouvement)', () => {
  it('déplacement SNAPÉ : pointerdown + pointermove → startBeat aimanté (unité 1)', () => {
    const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 2 }); // bloc [8,12[
    const root = renderEditor([c1]);
    act(() => dispatchPointer(blocks()[0], 'pointerdown', 85)); // 8,5 beats
    act(() => windowPointer('pointermove', 98)); // +1,3 beat → 9,3 → snap 9
    act(() => windowPointer('pointerup', 98));
    expect(blocks()).toHaveLength(1);
    expect(blocks()[0].style.left).toBe('90px');
    act(() => root.unmount());
  });

  it('déplacement LIBRE quand snapUnit = 0 (aucun aimant)', () => {
    const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 2 });
    const root = renderEditor([c1], { snapUnit: 0 });
    act(() => dispatchPointer(blocks()[0], 'pointerdown', 85));
    act(() => windowPointer('pointermove', 95.5)); // +1,05 beat
    act(() => windowPointer('pointerup', 95.5));
    const left = parseFloat(blocks()[0].style.left);
    expect(left).toBeCloseTo(90.5, 1);
    act(() => root.unmount());
  });

  it('poignée droite : trim SNAPÉ de la fin (fenêtre réduite, contenu conservé)', () => {
    const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 4, file: 't.wav' }); // bloc [8,16[
    const root = renderEditor([c1]);
    const el = blocks()[0];
    const handles = Array.from(el.querySelectorAll('div[title*="Réduire / élargir"]'));
    const right = handles[handles.length - 1];
    expect(right).toBeDefined();
    act(() => dispatchPointer(right!, 'pointerdown', 165)); // bord ~ beat 16
    act(() => windowPointer('pointermove', 145)); // −2 beats → fin à 14
    act(() => windowPointer('pointerup', 145));
    // Fenêtre : srcEnd − (2 beats × 0,5 s) = 4 − 1 = 3 s → durée 6 beats → w=60
    expect(blocks()[0].style.width).toBe('60px');
    act(() => root.unmount());
  });
});

describe('<AudioClipEditor /> — étirement souris (zone BASSE des bords)', () => {
  it('bord BAS droit : aperçu étiré et SNAPÉ (aucune modification avant relâchement)', () => {
    const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 4, file: 't.wav' }); // 8 beats → 80 px
    const root = renderEditor([c1]); // snapUnit = 1
    const el = blocks()[0];
    const bas = Array.from(el.querySelectorAll('div[title*="BAS du bord"]'));
    const right = bas[bas.length - 1];
    expect(right).toBeDefined();
    act(() => dispatchPointer(right!, 'pointerdown', 165)); // coin droit ~ beat 16
    act(() => windowPointer('pointermove', 187)); // +2,2 beats → fin 18,2 → snap 18 → largeur 10 beats
    expect(parseFloat(blocks()[0].style.left)).toBe(80);
    expect(parseFloat(blocks()[0].style.width)).toBe(100);
    expect(blocks()[0].textContent).toContain('×1.25');
    // Retour à la largeur d'origine avant relâchement (aucun appel serveur).
    act(() => windowPointer('pointermove', 165));
    act(() => windowPointer('pointerup', 165));
    expect(parseFloat(blocks()[0].style.width)).toBe(80);
    act(() => root.unmount());
  });

  it('bord BAS gauche : fin fixe, début déplacé et SNAPÉ', () => {
    const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 4, file: 't.wav' }); // [8,16[ → 80 px
    const root = renderEditor([c1]);
    const el = blocks()[0];
    const bas = Array.from(el.querySelectorAll('div[title*="BAS du bord"]'));
    const left = bas[0];
    expect(left).toBeDefined();
    act(() => dispatchPointer(left!, 'pointerdown', 75)); // coin gauche ~ beat 8
    act(() => windowPointer('pointermove', 57)); // −1,8 beat → début 6,2 → snap 6 → largeur 10 beats
    const b = blocks()[0];
    expect(parseFloat(b.style.left)).toBe(60); // beat 6 × 10 px
    expect(parseFloat(b.style.width)).toBe(100);
    expect(b.textContent).toContain('×1.25');
    act(() => windowPointer('pointermove', 75));
    act(() => windowPointer('pointerup', 75));
    expect(parseFloat(blocks()[0].style.left)).toBe(80);
    expect(parseFloat(blocks()[0].style.width)).toBe(80);
    act(() => root.unmount());
  });

  it('quand snapUnit = 0, le bord BAS étire librement', () => {
    const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 4, file: 't.wav' });
    const root = renderEditor([c1], { snapUnit: 0 });
    const el = blocks()[0];
    const bas = Array.from(el.querySelectorAll('div[title*="BAS du bord"]'));
    const right = bas[bas.length - 1];
    act(() => dispatchPointer(right!, 'pointerdown', 165));
    act(() => windowPointer('pointermove', 174)); // +0,9 beat → largeur 8,9 beats = 89 px
    expect(parseFloat(blocks()[0].style.width)).toBeCloseTo(89, 0);
    act(() => windowPointer('pointermove', 165));
    act(() => windowPointer('pointerup', 165));
    act(() => root.unmount());
  });
});

describe('<AudioClipEditor /> — étirement souris : application finale et snap exact', () => {
  it('envoie le ratio précis et conserve la taille graphique exactement snapée', async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.includes('/audio-stretch')) {
        return {
          ok: true, status: 200,
          // durée volontairement décalée de quelques ms (arrondi sample serveur)
          json: async () => ({ ok: true, file: 'audio_stretch.wav', duration_sec: 5.01234 }),
        };
      }
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const oldAC = (window as unknown as { AudioContext?: unknown }).AudioContext;
    (window as unknown as { AudioContext: unknown }).AudioContext = class {
      decodeAudioData = async () => ({} as AudioBuffer);
      close = async () => {};
    };
    try {
      // Bloc [8, 15[ = 7 beats = 70 px (srcEndSec 3.5 s à 120 BPM).
      const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 3.5, file: 't.wav' });
      const root = renderEditor([c1]);
      const el = blocks()[0];
      const bas = Array.from(el.querySelectorAll('div[title*="BAS du bord"]'));
      const right = bas[bas.length - 1];
      act(() => dispatchPointer(right!, 'pointerdown', 150)); // coin droit beat 15
      act(() => windowPointer('pointermove', 180)); // +3 beats → droit 18 (snap) → largeur 10 beats
      expect(parseFloat(blocks()[0].style.width)).toBe(100);
      await act(async () => {
        windowPointer('pointerup', 180);
        await new Promise(r => setTimeout(r, 10));
      });
      // Le serveur a reçu le ratio exact 10/7 (pas 1.43 arrondi à 2 décimales).
      const call = fetchMock.mock.calls.find(c => String(c[0]).includes('/audio-stretch'));
      expect(call).toBeDefined();
      const body = JSON.parse(String(call![1]?.body));
      expect(body.ratio).toBeCloseTo(10 / 7, 6);
      // Taille FINALE exactement sur le snap : 10 beats = 100 px (pas 5.01234 s).
      expect(parseFloat(blocks()[0].style.left)).toBe(80);
      expect(parseFloat(blocks()[0].style.width)).toBe(100);
      act(() => root.unmount());
    } finally {
      vi.unstubAllGlobals();
      if (oldAC === undefined) delete (window as unknown as { AudioContext?: unknown }).AudioContext;
      else (window as unknown as { AudioContext?: unknown }).AudioContext = oldAC;
    }
  });

  it('bord bas gauche : le début final reste exactement sur le snap', async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.includes('/audio-stretch')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, file: 'audio_stretch.wav', duration_sec: 5.0201 }) };
      }
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const oldAC = (window as unknown as { AudioContext?: unknown }).AudioContext;
    (window as unknown as { AudioContext: unknown }).AudioContext = class {
      decodeAudioData = async () => ({} as AudioBuffer);
      close = async () => {};
    };
    try {
      // Bloc [8, 15[ : fin fixe 15 ; drag gauche vers 5,7 → snap 6 → largeur 9 beats.
      const c1 = clip({ id: 'c1', startBeat: 8, srcEndSec: 3.5, file: 't.wav' });
      const root = renderEditor([c1]);
      const el = blocks()[0];
      const bas = Array.from(el.querySelectorAll('div[title*="BAS du bord"]'));
      const left = bas[0];
      act(() => dispatchPointer(left!, 'pointerdown', 80)); // coin gauche beat 8
      act(() => windowPointer('pointermove', 57)); // −2,3 beats → gauche 5,7 → snap 6
      expect(parseFloat(blocks()[0].style.left)).toBe(60);
      expect(parseFloat(blocks()[0].style.width)).toBe(90);
      await act(async () => {
        windowPointer('pointerup', 57);
        await new Promise(r => setTimeout(r, 10));
      });
      expect(parseFloat(blocks()[0].style.left)).toBe(60);
      expect(parseFloat(blocks()[0].style.width)).toBe(90);
      act(() => root.unmount());
    } finally {
      vi.unstubAllGlobals();
      if (oldAC === undefined) delete (window as unknown as { AudioContext?: unknown }).AudioContext;
      else (window as unknown as { AudioContext?: unknown }).AudioContext = oldAC;
    }
  });
});
