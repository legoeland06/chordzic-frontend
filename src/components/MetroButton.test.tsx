/**
 * Tests du bouton métronome (`metro1.2.py`) — environnement jsdom.
 *
 * Vérifie : l'état est relu du serveur au montage, le lancement transmet le
 * TEMPO, la SIGNATURE, la SORTIE et le VOLUME choisis, la liste des sorties
 * vient de /metro-devices, le second clic ARRÊTE, et une erreur serveur est
 * affichée au lieu d'être avalée.
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import MetroButton from './MetroButton';

type Call = { url: string; method: string; body: Record<string, unknown> | null };

const SINKS = [
  { id: 88, name: 'alsa_output.piano', label: 'Roland Digital Piano' },
  { id: 52, name: 'alsa_output.casque', label: 'Audio Adapter (Unitek Y-247A)' },
];

/** Réponse fetch minimale (json() + ok/status). */
function json(data: unknown, status = 200): Response {
  return {
    ok: status < 400,
    status,
    json: () => Promise.resolve(data),
  } as unknown as Response;
}

/** Installe un fetch simulé : l'état « running » du faux serveur est partagé
 * entre /metro-state et les actions, comme le vrai. */
function mockFetch(state: { running: boolean }, failStart = false): Call[] {
  const calls: Call[] = [];
  const impl = (url: string, init?: RequestInit) => {
    const method = init?.method || 'GET';
    calls.push({
      url,
      method,
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
    });
    if (url.endsWith('/metro-state')) return Promise.resolve(json({ running: state.running }));
    if (url.endsWith('/metro-devices')) return Promise.resolve(json({ sinks: SINKS }));
    if (url.endsWith('/metro-start')) {
      if (failStart) return Promise.resolve(json({ error: 'Tempo hors bornes (30–400 BPM)' }, 400));
      state.running = true;
      return Promise.resolve(json({ running: true, pid: 4242, bpm: 120, sig: '4/4' }));
    }
    if (url.endsWith('/metro-stop')) {
      state.running = false;
      return Promise.resolve(json({ ok: true, stopped: 1 }));
    }
    if (url.endsWith('/metro-calibrate')) {
      return Promise.resolve(
        json({
          ok: true,
          comp_ms: -42,
          arrivee_metro_ms: 2474,
          arrivee_web_ms: 3632,
          confiance: 'haute',
          clics_metro: 6,
          espacement_ms: 500,
          ecart_espacement_ms: 0,
          residu_max_ms: 0.4,
        }),
      );
    }
    return Promise.resolve(json({}));
  };
  vi.stubGlobal('fetch', impl);
  return calls;
}

function renderButton(
  root: { current: Root | null },
  tempo = 120,
  sig = '4/4',
  position?: () => { beats: number; epochMs: number } | null,
): Root {
  const r = createRoot(document.body);
  act(() => {
    r.render(<MetroButton tempo={tempo} sig={sig} position={position} />);
  });
  root.current = r;
  return r;
}

function button(label: string): HTMLButtonElement | null {
  return document.querySelector(`button[aria-label="${label}"]`);
}

function select(): HTMLSelectElement {
  return document.querySelector('select[aria-label="Sortie du métronome"]') as HTMLSelectElement;
}

function volumeInput(): HTMLInputElement {
  return document.querySelector('input[aria-label="Volume du métronome"]') as HTMLInputElement;
}

/** Parcours d'un champ de décalage (REC / LECTURE). */
function compInput(label: string): HTMLInputElement {
  return document.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
}

/** Faux AudioContext : jsdom n'en a pas, la calibration en a besoin pour
 *  planifier son clic 4 kHz (chaque méthode réellement appelée est comptée). */
function stubAudio(): { demarrages: number; stops: number } {
  const compte = { demarrages: 0, stops: 0 };
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: { tag: 'out' },
    resume: () => Promise.resolve(),
    createOscillator: () => ({
      type: '',
      frequency: { value: 0 },
      connect: (n: unknown) => n,
      start: () => {
        compte.demarrages += 1;
      },
      stop: () => {
        compte.stops += 1;
      },
    }),
    createGain: () => ({
      gain: { setValueAtTime: () => {}, linearRampToValueAtTime: () => {} },
      connect: (n: unknown) => n,
    }),
  };
  vi.stubGlobal('AudioContext', function FakeAC() {
    return ctx;
  });
  return compte;
}

/** Laisse résoudre les promesses fetch + re-render React. */
async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('<MetroButton /> — métronome externe metro1.2.py', () => {
  const rootRef: { current: Root | null } = { current: null };

  afterEach(() => {
    act(() => rootRef.current?.unmount());
    rootRef.current = null;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('relit /metro-state au montage et reste au repos sans métronome', async () => {
    const calls = mockFetch({ running: false });
    renderButton(rootRef);
    await flush();
    expect(calls.some((c) => c.url.endsWith('/metro-state'))).toBe(true);
    expect(button('Lancer le métronome')).not.toBeNull();
    expect(button('Arrêter le métronome')).toBeNull();
  });

  it('remplit le sélecteur avec les sorties du serveur (+ « défaut »)', async () => {
    mockFetch({ running: false });
    renderButton(rootRef);
    await flush();
    const options = Array.from(select().options).map((o) => o.textContent);
    expect(options[0]).toContain('défaut');
    expect(options).toContain('Roland Digital Piano');
    expect(options).toContain('Audio Adapter (Unitek Y-247A)');
  });

  it('lance le métronome sur le TEMPO et la SIGNATURE du morceau', async () => {
    const calls = mockFetch({ running: false });
    renderButton(rootRef, 92, '7/8');
    await flush();

    await act(async () => {
      button('Lancer le métronome')!.click();
    });
    await flush();

    const start = calls.find((c) => c.url.endsWith('/metro-start'));
    expect(start?.method).toBe('POST');
    expect(start?.body).toEqual({ bpm: 92, signature: '7/8', visual: true, sink: '', volume: 100 });
    expect(button('Arrêter le métronome')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('transmet la sortie et le volume choisis', async () => {
    const calls = mockFetch({ running: false });
    renderButton(rootRef);
    await flush();

    await act(async () => {
      const s = select();
      s.value = 'alsa_output.casque';
      s.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      const v = volumeInput();
      // React n'écoute que les vrais événements 'input' : on passe par le
      // setter natif (le tracker interne de React ignorerait value = '45').
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )!.set!;
      setter.call(v, '45');
      v.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Lancer le métronome')!.click());
    await flush();

    const start = calls.find((c) => c.url.endsWith('/metro-start'));
    expect(start?.body?.sink).toBe('alsa_output.casque');
    expect(start?.body?.volume).toBe(45);
  });

  it('arrête le métronome au second clic', async () => {
    const calls = mockFetch({ running: false });
    renderButton(rootRef);
    await flush();

    await act(async () => button('Lancer le métronome')!.click());
    await flush();
    await act(async () => button('Arrêter le métronome')!.click());
    await flush();

    expect(calls.some((c) => c.url.endsWith('/metro-stop') && c.method === 'POST')).toBe(true);
    expect(button('Lancer le métronome')).not.toBeNull();
  });

  it('transmet la case « fenêtre » décochée (clic seul)', async () => {
    const calls = mockFetch({ running: false });
    renderButton(rootRef);
    await flush();

    // ⚠️ Sélection par LIBELLÉ (pas par index) : une nouvelle case peut être
    // ajoutée à côté (ex. « Décompte au Play ») sans casser ce test.
    const box = (document.querySelector('input[aria-label="Afficher la fenêtre du métronome"]')
      ?? document.querySelector('input[type="checkbox"]')) as HTMLInputElement;
    await act(async () => {
      box.click();
    });
    await act(async () => button('Lancer le métronome')!.click());
    await flush();

    const start = calls.find((c) => c.url.endsWith('/metro-start'));
    expect(start?.body?.visual).toBe(false);
  });

  it('affiche l\'erreur serveur (garde-fou tempo/signature)', async () => {
    mockFetch({ running: false }, true);
    renderButton(rootRef, 120, '4/5'); // signature refusée par le serveur
    await flush();

    await act(async () => button('Lancer le métronome')!.click());
    await flush();

    const err = document.querySelector('.text-red-400') as HTMLElement;
    expect(err.textContent).toContain('Tempo hors bornes');
    // Le bouton reste sur « Lancer » : rien n'a démarré.
    expect(button('Lancer le métronome')).not.toBeNull();
  });

  it('« Calibrer » émet le clic 4 kHz, mesure et remplit les DEUX champs', async () => {
    const calls = mockFetch({ running: false });
    const audio = stubAudio();
    renderButton(rootRef);
    await flush();

    await act(async () => button('Calibrer le décalage métronome')!.click());
    await flush();
    await flush();

    // Le clic de l'app est bien émis (oscillateur démarré puis arrêté)…
    expect(audio.demarrages).toBe(1);
    expect(audio.stops).toBe(1);
    // … et la mesure serveur est demandée avec les échéances planifiées.
    const calib = calls.find((c) => c.url.endsWith('/metro-calibrate'));
    expect(calib?.method).toBe('POST');
    const m = calib?.body?.metro_epoch_ms as number;
    const w = calib?.body?.web_epoch_ms as number;
    expect(w - m).toBe(1200);
    expect(m - Date.now()).toBeGreaterThan(-5000);
    // Champs remplis : REC = +comp, LECTURE = −comp (conventions opposées).
    expect(compInput('Décalage du morceau au REC').value).toBe('-42');
    expect(compInput('Décalage du clic en lecture').value).toBe('42');
    const msg = document.querySelector('.text-sky-300') as HTMLElement;
    expect(msg.textContent).toContain('écart mesuré');
    expect(msg.textContent).toContain('-42');
    expect(msg.textContent).toContain('6 clics valides');
  });

  it('en LECTURE : le 1er clic (temps FORT) est posé sur le prochain temps 1', async () => {
    localStorage.clear(); // ⚠️ les tests voisins peuvent laisser un décalage LECTURE
    const calls = mockFetch({ running: false });
    // Position 1,5 temps à 120 BPM en 4/4 → prochain temps 1 = +1250 ms.
    renderButton(rootRef, 120, '4/4', () => ({ beats: 1.5, epochMs: 1_000_000 }));
    await flush();

    await act(async () => button('Lancer le métronome')!.click());
    await flush();

    const start = calls.find((c) => c.url.endsWith('/metro-start'));
    expect(start?.method).toBe('POST');
    expect(start?.body?.start_epoch_ms).toBe(1_001_250);
    // ⚠️ Jamais « rec » : le métronome de lecture s’arrête à la main.
    expect(start?.body?.rec).toBe(false);
  });

  it('« Calibrer » est refusé pendant la marche du métronome', async () => {    mockFetch({ running: false });
    renderButton(rootRef);
    await flush();
    await act(async () => button('Lancer le métronome')!.click());
    await flush();
    expect(button('Calibrer le décalage métronome')!.disabled).toBe(true);
  });
});
