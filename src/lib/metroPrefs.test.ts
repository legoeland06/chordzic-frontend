/**
 * Tests des préférences/pilotage du métronome externe (metro1.2.py) —
 * environnement jsdom (localStorage).
 *
 * Couvre : lecture des préférences mémorisées, payload `metro_rec` envoyé au
 * serveur pour un enregistrement (décompte à date absolue), et repli propre
 * quand le serveur refuse.
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  METRO_COUNT_IN_BEATS,
  METRO_PREROLL_MS,
  METRO_SINK_KEY,
  METRO_VISUAL_KEY,
  METRO_VOLUME_KEY,
  beatsParMesureDe,
  epochPourDecompte,
  metroPrefs,
  metroRecPayload,
  premierClicLectureMs,
  startMetroLigneLecture,
  startMetroRec,
  stopMetroRec,
} from './metroPrefs';
import { ecrireCompLectureMs } from './recSync';

type Call = { url: string; method: string; body: Record<string, unknown> | null };

function mockFetch(ok = true): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: init?.method || 'GET',
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
    });
    return Promise.resolve({
      ok,
      status: ok ? 200 : 400,
      json: () => Promise.resolve(ok ? { running: true } : { error: 'refusé' }),
    } as unknown as Response);
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('préférences du métronome (partagées bouton + REC)', () => {
  it('valeurs par défaut : fenêtre, sortie système, volume 100', () => {
    const p = metroPrefs();
    expect(p).toEqual({ visual: true, sink: '', volume: 100 });
  });

  it('relit ce qui est mémorisé (et borne le volume)', () => {
    localStorage.setItem(METRO_VISUAL_KEY, 'no');
    localStorage.setItem(METRO_SINK_KEY, 'alsa_output.casque');
    localStorage.setItem(METRO_VOLUME_KEY, '250');
    const p = metroPrefs();
    expect(p.visual).toBe(false);
    expect(p.sink).toBe('alsa_output.casque');
    expect(p.volume).toBe(100);
  });

  it('payload metro_rec : réglages mémorisés + pré-roll du script', () => {
    localStorage.setItem(METRO_SINK_KEY, 'alsa_output.piano');
    localStorage.setItem(METRO_VOLUME_KEY, '40');
    expect(metroRecPayload()).toEqual({
      sink: 'alsa_output.piano', volume: 40, visual: true, preroll_ms: METRO_PREROLL_MS,
    });
    expect(metroRecPayload({ volume: 10 }, 500).volume).toBe(10);
    expect(metroRecPayload({ volume: 10 }, 500).preroll_ms).toBe(500);
  });

  it('décompte = 4 temps (une mesure 4/4)', () => {
    expect(METRO_COUNT_IN_BEATS).toBe(4);
  });

  it('epochPourDecompte : maintenant + pré-roll', () => {
    expect(epochPourDecompte(900, 1_000_000)).toBe(1_000_900);
  });
});

describe('pilotage du métronome pour un enregistrement', () => {
  it('startMetroRec demande une date absolue de premier clic + rec:true, SANS fenêtre', async () => {
    const calls = mockFetch(true);
    const ok = await startMetroRec({ tempo: 92, sig: '7/8', targetEpochMs: 1_790_000_000_500 });
    expect(ok).toBe(true);
    const c = calls[0];
    expect(c.url.endsWith('/metro-start')).toBe(true);
    expect(c.method).toBe('POST');
    expect(c.body).toEqual({
      bpm: 92, signature: '7/8', visual: false, sink: '', volume: 100,
      start_epoch_ms: 1_790_000_000_500, rec: true,
    });
  });

  it('serveur qui refuse → false (le REC garde son clic interne)', async () => {
    mockFetch(false);
    expect(await startMetroRec({ tempo: 100, sig: '4/4', targetEpochMs: 1 })).toBe(false);
  });

  it('arrêt de prise → POST /metro-stop', async () => {
    const calls = mockFetch(true);
    await stopMetroRec();
    expect(calls[0].url.endsWith('/metro-stop')).toBe(true);
    expect(calls[0].method).toBe('POST');
  });

describe('métronome de LECTURE : déclenché PAR L’UTILISATEUR', () => {
  it('le 1er clic (ACCENTUÉ) tombe sur un DÉBUT DE MESURE', () => {
    // 120 BPM (battement 500 ms), 4/4 : position 0 → prochaine mesure = temps 4 → +2000 ms.
    expect(premierClicLectureMs(1_000_000, 120, 0, 0, 4)).toBe(1_002_000);
    // Position 1,5 temps → encore la même mesure (temps 4) : (4 − 1,5) × 500 = 1250 ms.
    expect(premierClicLectureMs(1_000_000, 120, 0, 1.5, 4)).toBe(1_001_250);
    // Position 3,5 temps → mesure suivante (temps 8) : (8 − 3,5) × 500 = 2250 ms.
    expect(premierClicLectureMs(1_000_000, 120, 0, 3.5, 4)).toBe(1_002_250);
    // 3/4 (3 temps par mesure), position 0 : prochaine mesure = temps 3 → +1500 ms.
    expect(premierClicLectureMs(1_000_000, 120, 0, 0, 3)).toBe(1_001_500);
  });

  it('laisse TOUJOURS le temps au script de démarrer (≥ pré-roll) et reste sur la mesure', () => {
    for (const bpm of [60, 80, 120, 133, 200]) {
      for (const bpb of [3, 4]) {
        const beat = 60000 / bpm;
        const d = premierClicLectureMs(5_000_000, bpm, 0, 0, bpb) - 5_000_000;
        expect(d).toBeGreaterThanOrEqual(METRO_PREROLL_MS - 1);
        const mesures = d / (beat * bpb);
        expect(Math.abs(mesures - Math.round(mesures))).toBeLessThan(0.01);  // pile sur une mesure
      }
    }
  });

  it('suit le décalage réglé (positif = clic plus tôt)', () => {
    expect(premierClicLectureMs(1_000_000, 120, 65, 0, 4)).toBe(1_002_000 - 65);
  });

  it('lit le nombre de temps par mesure depuis la signature', () => {
    expect(beatsParMesureDe('4/4')).toBe(4);
    expect(beatsParMesureDe('3/4')).toBe(3);
    expect(beatsParMesureDe('7/8')).toBe(7);
    expect(beatsParMesureDe('n’importe quoi')).toBe(4);
  });

  it('startMetroLigneLecture : 1er clic sur le prochain temps 1, jamais `rec`', async () => {
    const calls = mockFetch();
    // Lancé à la position 1,5 temps (120 BPM, 4/4) → prochain temps 1 = +1250 ms.
    const ok = await startMetroLigneLecture(120, '4/4', 1.5, 1_000_000);
    expect(ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url.endsWith('/metro-start')).toBe(true);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].body?.bpm).toBe(120);
    expect(calls[0].body?.start_epoch_ms).toBe(1_001_250);
    // ⚠️ Jamais marqué « rec » : le métronome de lecture s’arrête à la main.
    expect(calls[0].body?.rec).toBe(false);
  });

  it('startMetroLigneLecture suit le décalage de LECTURE réglé', async () => {
    ecrireCompLectureMs(65);   // clic plus tôt de 65 ms
    const calls = mockFetch();
    await startMetroLigneLecture(120, '4/4', 0, 1_000_000);
    expect(calls[0].body?.start_epoch_ms).toBe(1_002_000 - 65);
  });

  it('startMetroLigneLecture : serveur qui refuse → false (pas de métronome)', async () => {
    mockFetch(false);
    expect(await startMetroLigneLecture(120, '4/4', 0, 1_000_000)).toBe(false);
  });
});
});
