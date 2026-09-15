/**
 * Tests de l'export MIDI : nommage des fichiers (miroir serveur), lecture du
 * Content-Disposition, appel de la route /export-midi (multi-pistes et par
 * piste) et remontée des erreurs serveur.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  exportMidi,
  filenameFromDisposition,
  midiDownloadName,
  midiFileStem,
} from './midiExport';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

afterEach(() => {
  fetchMock.mockReset();
});

function okResponse(disposition: string | null = 'attachment; filename="Mon_Morceau.mid"') {
  return {
    ok: true,
    status: 200,
    headers: new Headers(disposition ? { 'content-disposition': disposition } : {}),
    blob: async () => new Blob([new Uint8Array([0x4d, 0x54, 0x68, 0x64])], { type: 'audio/midi' }),
    text: async () => '',
  };
}

describe('midiFileStem', () => {
  it('équivaut à la logique serveur (safe_file_stem)', () => {
    expect(midiFileStem('Mon Morceau')).toBe('Mon_Morceau');
    expect(midiFileStem('../../etc/passwd')).toBe('etc_passwd');
    expect(midiFileStem('   ')).toBe('morceau');
    expect(midiFileStem('a/b\\c')).toBe('a_b_c');
    expect(midiFileStem('Démo 1')).toBe('Démo_1');
  });
});

describe('midiDownloadName', () => {
  it('Morceau.mid sans piste, Morceau_Lead.mid avec', () => {
    expect(midiDownloadName('Mon Morceau')).toBe('Mon_Morceau.mid');
    expect(midiDownloadName('Mon Morceau', 'Lead')).toBe('Mon_Morceau_Lead.mid');
    expect(midiDownloadName('', 'Bass')).toBe('morceau_Bass.mid');
  });
});

describe('filenameFromDisposition', () => {
  it('lit le nom entre guillemets ou nu', () => {
    expect(filenameFromDisposition('attachment; filename="A.mid"')).toBe('A.mid');
    expect(filenameFromDisposition('attachment; filename=B.mid')).toBe('B.mid');
    expect(filenameFromDisposition(null)).toBeNull();
    expect(filenameFromDisposition('attachment')).toBeNull();
  });
});

describe('exportMidi', () => {
  it('envoie le corps + les options et rend le blob + le nom du serveur', async () => {
    fetchMock.mockResolvedValue(okResponse());
    const res = await exportMidi({ tempo: 120, tracks: [{ channel: 0 }] }, {
      includeMuted: true, filename: 'Mon Morceau',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/export-midi');
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.tempo).toBe(120);
    expect(body.include_muted).toBe(true);
    expect(body.filename).toBe('Mon Morceau');
    expect(body.midi_channel).toBeUndefined();
    expect(res.filename).toBe('Mon_Morceau.mid');
    expect(res.blob.size).toBeGreaterThan(0);
  });

  it('midi_channel pour l’export d’une piste', async () => {
    fetchMock.mockResolvedValue(okResponse('attachment; filename="Projet_Lead.mid"'));
    const res = await exportMidi({}, { channel: 0, filename: 'Projet' });
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.midi_channel).toBe(0);
    expect(res.filename).toBe('Projet_Lead.mid');
  });

  it('sans Content-Disposition, le nom est reconstruit côté client', async () => {
    fetchMock.mockResolvedValue(okResponse(null));
    const res = await exportMidi({}, { filename: 'Mon Morceau' });
    expect(res.filename).toBe('Mon_Morceau.mid');
  });

  it('remonte le message d’erreur du serveur', async () => {
    fetchMock.mockResolvedValue({
      ok: false, status: 404,
      headers: new Headers(),
      text: async () => JSON.stringify({ ok: false, error: "cette piste n'a aucune note à exporter" }),
    });
    await expect(exportMidi({}, { channel: 7 })).rejects.toThrow("cette piste n'a aucune note à exporter");
  });
});
