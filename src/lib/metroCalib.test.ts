/**
 * Tests de l'auto-calibration acoustique (bouton « Calibrer ») — jsdom.
 *
 * Couvre : les échéances planifiées (métronome puis clic de l'app), l'écriture
 * des DEUX champs avec des conventions OPPOSÉES (REC = +comp, LECTURE = −comp),
 * l'ordre « clic planifié AVANT la requête » (la requête est bloquante côté
 * serveur), et les replis d'erreur (serveur en échec, mesure impossible).
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CALIB_ECART_MS,
  CALIB_HORIZON_MS,
  appliquerCalib,
  calibrerMetro,
  epochsCalib,
} from './metroCalib';
import { LECTURE_COMP_KEY, REC_COMP_KEY } from './recSync';

const T0 = 1_790_000_000_000;

function json(data: unknown, status = 200): Response {
  return { ok: status < 400, status, json: () => Promise.resolve(data) } as unknown as Response;
}

describe('calibration acoustique du métronome', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('planifie le clic du métronome puis celui de l’app (écart respecté)', () => {
    const { metroEpochMs, webEpochMs } = epochsCalib(T0);
    expect(metroEpochMs).toBe(T0 + CALIB_HORIZON_MS);
    expect(webEpochMs - metroEpochMs).toBe(CALIB_ECART_MS);
  });

  it('remonte au minimum accepté par le serveur (1200 ms)', () => {
    const { metroEpochMs, webEpochMs } = epochsCalib(T0, 10, 10);
    expect(metroEpochMs).toBe(T0 + 1200);
    expect(webEpochMs - metroEpochMs).toBe(1200);
  });

  it('écrit REC = +comp et LECTURE = −comp (conventions opposées)', () => {
    const rec: number[] = [];
    const lec: number[] = [];
    const r = appliquerCalib(
      65,
      (v) => rec.push(v),
      (v) => lec.push(v),
    );
    expect(r).toEqual({ rec: 65, lecture: -65 });
    expect(rec).toEqual([65]);
    expect(lec).toEqual([-65]);
    // borné à ±200 et arrondi
    const r2 = appliquerCalib(
      999.6,
      () => {},
      () => {},
    );
    expect(r2).toEqual({ rec: 200, lecture: -200 });
  });

  it('planifie le clic AVANT la requête bloquante et applique la mesure', async () => {
    const evenements: string[] = [];
    let corps: Record<string, unknown> | null = null;
    const fetchImpl = ((url: string, init?: RequestInit) => {
      evenements.push('fetch');
      corps = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(url.endsWith('/metro-calibrate')).toBe(true);
      return Promise.resolve(
        json({ ok: true, comp_ms: -42, confiance: 'haute', clics_metro: 6 }),
      );
    }) as unknown as typeof fetch;

    const r = await calibrerMetro({
      tempo: 120,
      sig: '4/4',
      sink: '',
      volume: 80,
      now: () => T0,
      jouer: (ms) => {
        evenements.push(`clic@${ms}`);
        return 100;
      },
      fetchImpl,
      appliquer: (comp) => {
        evenements.push(`appliquer@${comp}`);
        return appliquerCalib(comp, () => {}, () => {});
      },
    });

    expect(evenements).toEqual([`clic@${T0 + CALIB_HORIZON_MS + CALIB_ECART_MS}`, 'fetch', 'appliquer@-42']);
    expect(r.ok).toBe(true);
    expect(r.comp_ms).toBe(-42);
    expect(r.rec).toBe(-42);
    expect(r.lecture).toBe(42);
    expect(corps).toEqual({
      bpm: 120,
      signature: '4/4',
      sink: '',
      volume: 80,
      metro_epoch_ms: T0 + CALIB_HORIZON_MS,
      web_epoch_ms: T0 + CALIB_HORIZON_MS + CALIB_ECART_MS,
    });
  });

  it('mémorise le décalage mesuré dans les deux champs (localStorage)', async () => {
    const fetchImpl = (() =>
      Promise.resolve(json({ ok: true, comp_ms: 65, confiance: 'haute', clics_metro: 5 }))) as unknown as typeof fetch;
    const r = await calibrerMetro({
      tempo: 100,
      sig: '3/4',
      now: () => T0,
      jouer: () => 0,
      fetchImpl,
    });
    expect(r.ok).toBe(true);
    expect(Number(localStorage.getItem(REC_COMP_KEY))).toBe(65);
    expect(Number(localStorage.getItem(LECTURE_COMP_KEY))).toBe(-65);
  });

  it('remonte l’erreur du serveur (champs non modifiés)', async () => {
    const fetchImpl = (() =>
      Promise.resolve(json({ error: 'capture vide (sox n’a rien écrit)' }, 400))) as unknown as typeof fetch;
    const r = await calibrerMetro({ tempo: 120, sig: '4/4', now: () => T0, jouer: () => 0, fetchImpl });
    expect(r.ok).toBe(false);
    expect(r.erreur).toContain('capture vide');
    expect(localStorage.getItem(REC_COMP_KEY)).toBeNull();
  });

  it('une mesure de confiance FAIBLE n’est PAS appliquée (garde-fou)', async () => {
    // Mesure instable (train de clics non validé) : on ne touche pas aux champs.
    const fetchImpl = (() =>
      Promise.resolve(
        json({ ok: true, comp_ms: 122, confiance: 'faible', clics_metro: 1, erreur: 'train trop court' }),
      )) as unknown as typeof fetch;
    localStorage.setItem(REC_COMP_KEY, '65');
    const r = await calibrerMetro({ tempo: 120, sig: '4/4', now: () => T0, jouer: () => 0, fetchImpl });
    expect(r.ok).toBe(false);
    expect(r.erreur).toContain('train trop court');
    // Les champs gardent leur valeur précédente.
    expect(Number(localStorage.getItem(REC_COMP_KEY))).toBe(65);
    expect(localStorage.getItem(LECTURE_COMP_KEY)).toBeNull();
  });

  it('une mesure de confiance MOYENNE est appliquée (train court)', async () => {
    const fetchImpl = (() =>
      Promise.resolve(json({ ok: true, comp_ms: 90, confiance: 'moyenne', clics_metro: 2 }))) as unknown as typeof fetch;
    const r = await calibrerMetro({ tempo: 30, sig: '4/4', now: () => T0, jouer: () => 0, fetchImpl });
    expect(r.ok).toBe(true);
    expect(Number(localStorage.getItem(REC_COMP_KEY))).toBe(90);
    expect(Number(localStorage.getItem(LECTURE_COMP_KEY))).toBe(-90);
  });

  it('remonte l’échec de MESURE renvoyé par le serveur (ok:false)', async () => {
    const fetchImpl = (() =>
      Promise.resolve(json({ ok: false, erreur: 'son navigateur absent de la capture' }))) as unknown as typeof fetch;
    const r = await calibrerMetro({ tempo: 120, sig: '4/4', now: () => T0, jouer: () => 0, fetchImpl });
    expect(r.ok).toBe(false);
    expect(r.erreur).toContain('navigateur absent');
  });

  it('un clic impossible à émettre est signalé sans requête', async () => {
    let appele = false;
    const fetchImpl = (() => {
      appele = true;
      return Promise.resolve(json({ ok: true, comp_ms: 0 }));
    }) as unknown as typeof fetch;
    const r = await calibrerMetro({
      tempo: 120,
      sig: '4/4',
      now: () => T0,
      jouer: () => {
        throw new Error('AudioContext indisponible');
      },
      fetchImpl,
    });
    expect(r.ok).toBe(false);
    expect(r.erreur).toContain('AudioContext');
    expect(appele).toBe(false);
  });
});
