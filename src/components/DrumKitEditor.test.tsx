/**
 * Tests de l'éditeur de kit de batterie perso (DrumKitEditor).
 *
 * jsdom : pas d'AudioContext (la lecture est neutralisée), fetch mocké
 * (liste des kits + mapping + upload).
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import DrumKitEditor from './DrumKitEditor';

interface Call { method: string; url: string; body?: unknown; headers?: Record<string, string> }

function setupFetch(kitJson: unknown, calls: Call[], upload = true) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url);
    const method = init?.method ?? 'GET';
    calls.push({
      method,
      url: u,
      body: init?.body,
      headers: (init?.headers as Record<string, string>) ?? undefined,
    });
    if (u.endsWith('/kits')) {
      return new Response(JSON.stringify([{ name: 'Rock', samples: 2 }]), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/kit/Rock/sample')) {
      return upload
        ? new Response(JSON.stringify({ ok: true, file: 'smp_9_snare.wav' }), { status: 200 })
        : new Response('extension « exe » non supportée', { status: 400 });
    }
    if (u.includes('/kit/Rock')) {
      return new Response(JSON.stringify(kitJson), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof fetch;
}

async function settle() {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

const KIT = {
  name: 'Rock',
  samples: [
    { note: 36, file: 'smp_1_kick.wav', name: 'kick.wav', gain: 1, pan: 0, tune: 0 },
    { note: 42, file: 'smp_2_hh.wav', name: 'hh.wav', gain: 0.8, pan: 0.2, tune: 0 },
  ],
};

describe('DrumKitEditor', () => {
  let root: Root;
  let container: HTMLElement;
  let calls: Call[];

  beforeEach(() => {
    calls = [];
    setupFetch(KIT, calls);
  });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.restoreAllMocks();
  });

  function mount(over: Partial<React.ComponentProps<typeof DrumKitEditor>> = {}) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => { root.render(<DrumKitEditor onClose={() => {}} {...over} />); });
    return container;
  }

  it('liste les pads par famille et affiche le kit chargé', async () => {
    const c = mount({ currentKit: 'Rock' });
    await settle();
    const txt = c.textContent ?? '';
    expect(txt).toContain('Grosse caisse');
    expect(txt).toContain('Caisse claire');
    expect(txt).toContain('Charley');
    expect(txt).toContain('Kit de batterie perso');
    // Pads mappés visibles (nom d'origine) et pads vides signalés
    expect(txt).toContain('kick.wav');
    expect(txt).toContain('vide');
    // Nom du kit chargé
    const input = c.querySelector('input[placeholder^="Nom du kit"]') as HTMLInputElement;
    expect(input.value).toBe('Rock');
  });

  it('le clic sur un pad ouvre ses réglages (gain / pan / tune / choke)', async () => {
    const c = mount({ currentKit: 'Rock' });
    await settle();
    // Pad 36 (grosse caisse) : premier pad de la 1re famille
    const pad = [...c.querySelectorAll('div')].find(d => (d.getAttribute('title') ?? '').includes('kick.wav'))!;
    act(() => { (pad as HTMLElement).click(); });
    await settle();
    const txt = c.textContent ?? '';
    expect(txt).toContain('Gain');
    expect(txt).toContain('Pan');
    expect(txt).toContain('Tune');
    expect(txt).toContain('Choke');
  });

  it('importe un fichier par drag & drop sur un pad vide (POST + nom affiché)', async () => {
    const c = mount({ currentKit: 'Rock' });
    await settle();
    // Pad 38 (caisse claire) vide
    const pad = [...c.querySelectorAll('div')].find(d =>
      (d.getAttribute('title') ?? '').includes('Glisse un fichier audio'))!;
    const file = new File([new Uint8Array([1, 2])], 'snare.wav', { type: 'audio/wav' });
    await act(async () => {
      pad.dispatchEvent(Object.assign(new Event('drop', { bubbles: true }), { dataTransfer: { files: [file] } }));
    });
    await settle();
    const up = calls.find(x => x.url.includes('/kit/Rock/sample'));
    expect(up).toBeTruthy();
    expect(up!.method).toBe('POST');
    expect(up!.headers!['x-filename']).toBe('snare.wav');
    // Le pad cible affiche désormais le nom du fichier importé (plus « vide » sur ce pad)
    const dropPad = [...c.querySelectorAll('div')].find(d =>
      (d.getAttribute('title') ?? '').includes('snare.wav'))!;
    expect(dropPad).toBeTruthy();
  });

  it('refuse un format non audio (statut d’erreur, aucun upload)', async () => {
    const c = mount({ currentKit: 'Rock' });
    await settle();
    const pad = [...c.querySelectorAll('div')].find(d =>
      (d.getAttribute('title') ?? '').includes('Glisse un fichier audio'))!;
    const file = new File([new Uint8Array([1])], 'malware.exe');
    await act(async () => {
      pad.dispatchEvent(Object.assign(new Event('drop', { bubbles: true }), { dataTransfer: { files: [file] } }));
    });
    await settle();
    expect(calls.some(x => x.url.includes('/sample'))).toBe(false);
    expect(c.textContent).toContain('Format non supporté');
  });

  it('« Sauvegarder » POSTe le mapping et prévient le parent', async () => {    const onKitChange = vi.fn();
    const c = mount({ currentKit: 'Rock', onKitChange });
    await settle();
    const btn = [...c.querySelectorAll('button')].find(b => (b.title ?? '').includes('Sauvegarder le kit'))!;
    await act(async () => { (btn as HTMLButtonElement).click(); });
    await settle();
    const save = calls.find(x => x.method === 'POST' && /\/kit\/Rock$/.test(x.url));
    expect(save).toBeTruthy();
    expect(onKitChange).toHaveBeenCalledWith('Rock');
  });

  it('« ➕ Nouveau » crée un kit VIERGE (tous les pads redeviennent vides)', async () => {
    const c = mount({ currentKit: 'Rock' });
    await settle();
    expect(c.textContent).toContain('kick.wav');
    const btn = [...c.querySelectorAll('button')].find(b => (b.title ?? '').includes('VIERGE'))!;
    await act(async () => { (btn as HTMLButtonElement).click(); });
    await settle();
    const input = c.querySelector('input[placeholder^="Nom du kit"]') as HTMLInputElement;
    expect(input.value).toBe('');
    expect(c.textContent).not.toContain('kick.wav');
    // Le kit n'est PAS écrasé côté serveur (aucun POST /kit/<nom> déclenché).
    expect(calls.some(x => x.method === 'POST' && /\/kit\/[^/]+$/.test(x.url))).toBe(false);
  });

  it('« 📑 Dupliquer » copie le kit côté SERVEUR sous un nouveau nom', async () => {
    const onKitChange = vi.fn();
    vi.spyOn(window, 'prompt').mockReturnValue('Rock copie');
    const c = mount({ currentKit: 'Rock', onKitChange });
    await settle();
    const btn = [...c.querySelectorAll('button')].find(b => (b.title ?? '').includes('Dupliquer ce kit'))!;
    await act(async () => { (btn as HTMLButtonElement).click(); });
    await settle();
    const dup = calls.find(x => x.method === 'POST' && x.url.endsWith('/kit/Rock/duplicate'));
    expect(dup).toBeTruthy();
    expect(JSON.parse(String(dup!.body))).toEqual({ name: 'Rock copie' });
    expect(onKitChange).toHaveBeenCalledWith('Rock copie');
  });

  it('les pads s’illuminent sur les coups JOUÉS par la séquence (subscribeHits)', async () => {
    let emit: ((n: number) => void) | null = null;
    const c = mount({
      currentKit: 'Rock',
      subscribeHits: (cb) => { emit = cb; return () => { emit = null; }; },
    });
    await settle();
    const pad = () => [...c.querySelectorAll('div')].find(d =>
      (d.getAttribute('title') ?? '').includes('kick.wav'));
    expect(pad()?.getAttribute('data-playing') ?? undefined).toBeUndefined();
    act(() => { (emit as unknown as (n: number) => void)(36); });
    expect(pad()?.getAttribute('data-playing')).toBe('true');
  });

  it('les NIVEAUX de pad édités sont bien ENREGISTRÉS dans le kit', async () => {
    const c = mount({ currentKit: 'Rock' });
    await settle();
    // Sélectionne un pad mappé (kik) puis règle son gain.
    const pad = [...c.querySelectorAll('div')].find(d => (d.getAttribute('title') ?? '').includes('kick.wav'))!;
    act(() => { (pad as HTMLElement).click(); });
    await settle();
    const gain = [...c.querySelectorAll('input[type="range"]')][0] as HTMLInputElement;
    expect(gain).toBeTruthy();
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(gain, '0.33');
      gain.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
    const btn = [...c.querySelectorAll('button')].find(b => (b.title ?? '').includes('Sauvegarder le kit'))!;
    await act(async () => { (btn as HTMLButtonElement).click(); });
    await settle();
    const save = calls.find(x => x.method === 'POST' && /\/kit\/Rock$/.test(x.url))!;
    const body = JSON.parse(String(save.body)) as { samples: Array<{ note: number; gain: number }> };
    expect(body.samples.find(s => s.note === 36)!.gain).toBeCloseTo(0.33, 6);
  });
});
