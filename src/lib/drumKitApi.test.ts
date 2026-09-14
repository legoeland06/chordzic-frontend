/**
 * Tests de l'accès serveur aux kits de batterie (drumKitApi.ts) — fetch mocké.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deleteKit,
  deleteKitSample,
  kitFileUrl,
  listKits,
  loadKit,
  saveKit,
  uploadKitSample,
} from './drumKitApi';

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) =>
    handler(String(url), init),
  ) as unknown as typeof fetch;
}

const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => vi.restoreAllMocks());

describe('drumKitApi', () => {
  it('listKits renvoie le tableau du serveur', async () => {
    mockFetch(() => json([{ name: 'Rock', samples: 3 }]));
    expect(await listKits()).toEqual([{ name: 'Rock', samples: 3 }]);
  });

  it('listKits tolère une réponse inattendue', async () => {
    mockFetch(() => json({ oops: true }));
    expect(await listKits()).toEqual([]);
  });

  it('loadKit : 404 → kit vide, sinon mapping normalisé', async () => {
    mockFetch(() => new Response('introuvable', { status: 404 }));
    expect(await loadKit('Vide')).toEqual({ name: 'Vide', samples: [] });

    mockFetch(() => json({ name: 'Rock', samples: [{ note: 36, file: 'k.wav' }] }));
    const kit = await loadKit('Rock');
    expect(kit.samples).toHaveLength(1);
    expect(kit.samples[0]).toMatchObject({ note: 36, file: 'k.wav', gain: 1 });
  });

  it('saveKit POSTe le mapping en JSON', async () => {
    let seen: { url: string; init?: RequestInit } | null = null;
    mockFetch((url, init) => {
      seen = { url, init };
      return json({ ok: true });
    });
    await saveKit({ name: 'Mon Kit', samples: [{ note: 38, file: 's.wav', gain: 1, pan: 0, tune: 0, velSens: 1, startMs: 0 }] });
    expect(seen!.url).toContain('/kit/Mon%20Kit');
    expect(seen!.init!.method).toBe('POST');
    expect(JSON.parse(String(seen!.init!.body))).toMatchObject({ name: 'Mon Kit' });
  });

  it('uploadKitSample envoie le binaire + x-filename et renvoie le nom stocké', async () => {
    let init: RequestInit | undefined;
    mockFetch((_u, i) => {
      init = i;
      return json({ ok: true, file: 'smp_1_2.flac' });
    });
    const f = new File([new Uint8Array([1, 2, 3])], 'cloche.flac');
    expect(await uploadKitSample('Mon Kit', f)).toBe('smp_1_2.flac');
    expect((init!.headers as Record<string, string>)['x-filename']).toBe('cloche.flac');
  });

  it('uploadKitSample remonte l’erreur serveur (ex. extension refusée)', async () => {
    mockFetch(() => new Response('extension « exe » non supportée', { status: 400 }));
    const f = new File([new Uint8Array([1])], 'malware.exe');
    await expect(uploadKitSample('K', f)).rejects.toThrow(/non supportée/);
  });

  it('deleteKit / deleteKitSample utilisent DELETE', async () => {
    const calls: string[] = [];
    mockFetch((url, init) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      return json({ ok: true });
    });
    await deleteKit('Mon Kit');
    await deleteKitSample('Mon Kit', 'smp_1_2.wav');
    expect(calls[0]).toContain('DELETE');
    expect(calls[0]).toContain('/kit/Mon%20Kit');
    expect(calls[1]).toContain('/kit/Mon%20Kit/sample/smp_1_2.wav');
  });

  it('kitFileUrl encode le kit et le fichier', () => {
    expect(kitFileUrl('Mon Kit', 'smp 1.flac')).toMatch(/\/kit-file\/Mon%20Kit\/smp%201\.flac$/);
  });
});
