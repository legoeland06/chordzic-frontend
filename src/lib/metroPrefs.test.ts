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
  epochPourDecompte,
  metroLectureActif,
  metroPrefs,
  metroRecPayload,
  premierClicLectureMs,
  startMetroRec,
  stopMetroRec,
} from './metroPrefs';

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
  it('startMetroRec demande une date absolue de premier clic + rec:true', async () => {
    const calls = mockFetch(true);
    const ok = await startMetroRec({ tempo: 92, sig: '7/8', targetEpochMs: 1_790_000_000_500 });
    expect(ok).toBe(true);
    const c = calls[0];
    expect(c.url.endsWith('/metro-start')).toBe(true);
    expect(c.method).toBe('POST');
    expect(c.body).toEqual({
      bpm: 92, signature: '7/8', visual: true, sink: '', volume: 100,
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

describe('métronome de LECTURE (▶ Play)', () => {
  it('le 1er clic tombe sur la GRILLE, au premier temps atteignable', () => {
    // 120 BPM : battement 500 ms, pré-roll 900 ms → 2 temps = 1000 ms.
    expect(premierClicLectureMs(1_000_000, 120, 0, 0)).toBe(1_001_000);
    // 60 BPM : battement 1000 ms → 1 temps.
    expect(premierClicLectureMs(1_000_000, 60, 0, 0)).toBe(1_001_000);
    // 200 BPM : battement 300 ms → 3 temps = 900 ms.
    expect(premierClicLectureMs(1_000_000, 200, 0, 0)).toBe(1_000_900);
    // ⚠️ Position NON entière (reprise/scrub) : le clic tombe sur le temps entier suivant.
    // À 120 BPM depuis le temps 0,4 : cible = temps 3 → (3 − 0,4) × 500 = 1300 ms.
    expect(premierClicLectureMs(1_000_000, 120, 0, 0.4)).toBe(1_001_300);
  });

  it('reste PILE sur la grille (multiple du battement après le départ)', () => {
    for (const bpm of [80, 100, 120, 133, 160, 200]) {
      const beat = 60000 / bpm;
      const d = premierClicLectureMs(5_000_000, bpm, 0, 0) - 5_000_000;
      // Le serveur reçoit une échéance en ms ENTIÈRES : on est donc sur la grille
      // à l'arrondi près (≤ 0,5 ms), et la PÉRIODE reste exacte (pas de dérive).
      const n = Math.round(d / beat);
      expect(Math.abs(d - n * beat)).toBeLessThanOrEqual(1);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(d).toBeGreaterThanOrEqual(700);               // laisse démarrer le script
    }
  });

  it('suit le décalage réglé (positif = clic plus tôt)', () => {
    expect(premierClicLectureMs(1_000_000, 120, 25, 0)).toBe(1_001_000 - 25);
  });

  it('aucun métronome de lecture n’est déclaré au chargement', () => {
    expect(metroLectureActif()).toBe(false);
  });
});
});
