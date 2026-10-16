/**
 * Tests de `importGrillePdf` — le client du bouton « Grille PDF ».
 *
 * On vérifie le CONTRAT HTTP (URL, méthode, en-têtes, corps = octets du PDF)
 * et le traitement des quatre verdicts du serveur (metadata / texte / scan /
 * contrat cassé), sans jamais toucher au réseau ni au serveur.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { importGrillePdf, PDF_IMPORT_MAX_BYTES } from './importGrillePdf';

/** Réponse serveur simulée. */
function fakeResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

function fakeFile(name = 'After_You.pdf', taille = 1024) {
  const bytes = new Uint8Array(taille);
  bytes[0] = 0x25; // %
  bytes[1] = 0x50; // P
  bytes[2] = 0x44; // D
  bytes[3] = 0x46; // F
  return new File([bytes], name, { type: 'application/pdf' });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('importGrillePdf', () => {
  it('envoie les octets du PDF en body brut + le nom dans x-filename', async () => {
    const fetchMock = vi.fn(async () => fakeResponse({ kind: 'text', source: 'metadata', input: '1:G/A', chords: 1, message: 'ok' }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await importGrillePdf(fakeFile('After_You.pdf'));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/import-grille-pdf');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['x-filename']).toBe('After_You.pdf');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/pdf');
    expect(init.body).toBeInstanceOf(ArrayBuffer);
    expect((init.body as ArrayBuffer).byteLength).toBe(1024);
    // le corps commence bien par %PDF
    const tete = new Uint8Array(init.body as ArrayBuffer).slice(0, 4);
    expect(String.fromCharCode(...tete)).toBe('%PDF');

    expect(res.kind).toBe('text');
    expect(res.source).toBe('metadata');
    expect(res.input).toBe('1:G/A');
  });

  it('rend les réglages du mode « métadonnées »', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        fakeResponse({
          kind: 'text',
          source: 'metadata',
          input: '1:G/A 1:Bm7',
          chords: 2,
          tempo: 132,
          sig: '4/4',
          pattern: 'jazz',
          groove: 'ternaire',
          message: 'retrouvée à l’identique',
        }),
      ),
    );
    const res = await importGrillePdf(fakeFile());
    expect(res.tempo).toBe(132);
    expect(res.sig).toBe('4/4');
    expect(res.pattern).toBe('jazz');
    expect(res.groove).toBe('ternaire');
  });

  it('rend le verdict « scan » sans grille', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => fakeResponse({ kind: 'scan', message: 'aucune couche texte' })),
    );
    const res = await importGrillePdf(fakeFile('Real_Book.pdf'));
    expect(res.kind).toBe('scan');
    expect(res.input).toBeUndefined();
    expect(res.message).toContain('couche texte');
  });

  it('remonte le message du serveur quand il refuse (HTTP 400)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => fakeResponse({ kind: 'error', message: 'n’est pas un PDF' }, 400)),
    );
    await expect(importGrillePdf(fakeFile('photo.png'))).rejects.toThrow(/n’est pas un PDF/);
  });

  it('échoue proprement si la réponse n’est pas du JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 502, json: async () => { throw new Error('pas du json'); } } as unknown as Response)),
    );
    await expect(importGrillePdf(fakeFile())).rejects.toThrow(/502/);
  });

  it('refuse un PDF trop gros SANS appeler le serveur', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const gros = fakeFile('enorme.pdf', PDF_IMPORT_MAX_BYTES + 1);
    await expect(importGrillePdf(gros)).rejects.toThrow(/trop gros/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
