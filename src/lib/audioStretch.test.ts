import { afterEach, describe, expect, it, vi } from 'vitest';
import { STRETCH_MAX, stretchAudioWindow } from './audioStretch';

afterEach(() => vi.unstubAllGlobals());

describe('audioStretch — client /audio-stretch', () => {
  it('envoie file, fenêtre et ratio, et lit la réponse', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, file: 'audio_1_stretch_1_50.wav', duration_sec: 1.5, ratio: 1.5 }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await stretchAudioWindow('audio_0_prise.wav', 0.25, 1.25, 1.5, 'http://test');
    expect(res).toEqual({ file: 'audio_1_stretch_1_50.wav', durationSec: 1.5, ratio: 1.5 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://test/audio-stretch');
    expect(JSON.parse(String(init.body))).toEqual({
      file: 'audio_0_prise.wav', src_start_sec: 0.25, src_end_sec: 1.25, ratio: 1.5,
    });
  });

  it('borne le ratio dans 0.25–4.00', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true, status: 200, json: async () => ({ ok: true, file: 'x.wav', duration_sec: 2 }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    await stretchAudioWindow('a.wav', 0, 1, 9, 'http://test');
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body)).ratio).toBe(STRETCH_MAX);
  });

  it('remonte le message d erreur serveur', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false, status: 400, json: async () => ({ ok: false, error: 'fenêtre source vide' }),
    })));
    await expect(stretchAudioWindow('a.wav', 2, 1, 1.2, 'http://test')).rejects.toThrow('fenêtre source vide');
  });
});
