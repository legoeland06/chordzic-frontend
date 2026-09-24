/**
 * Tests du CONTRAT DE FRAÎCHEUR (cf. lib/prefill.ts).
 *
 * Enjeu : la régression « il faut actualiser la page » (26/08/2026). Le test
 * qui compte est le dernier : on rejoue le scénario exact (grille modifiée,
 * Play dans la foulée) et on vérifie que la lecture lit les notes NOUVELLES.
 */
import { describe, it, expect, vi } from 'vitest';
import { parseChord } from '../types/chord';
import {
  prefillFreshnessKey,
  ensurePrefillFresh,
  makePrefillRefs,
  type PrefillParams,
} from './prefill';
import { EMPTY_REGGAE_VARS } from './reggaeVars';

function params(surcharge: Partial<PrefillParams> = {}): PrefillParams {
  return {
    chords: [parseChord('1:C'), parseChord('1:F')],
    tempo: 120,
    walkingBass: false,
    drumPattern: 'reggae',
    groove: 'ternaire',
    sig: '4/4',
    channelsKey: '0,1,2,3,4,9',
    structure: [],
    reggae: EMPTY_REGGAE_VARS,
    tonality: null,
    ...surcharge,
  };
}

/** Promesse que le test résout lui-même (pour observer l'ATTENTE). */
function differe() {
  let resoudre!: () => void;
  const promise = new Promise<void>(r => { resoudre = r; });
  return { promise, resoudre };
}

describe('prefillFreshnessKey — la clé doit voir TOUT ce qui change les notes', () => {
  it('clé identique pour des paramètres identiques', () => {
    expect(prefillFreshnessKey(params())).toBe(prefillFreshnessKey(params()));
  });

  it.each([
    ['grille (accords)', { chords: [parseChord('1:C'), parseChord('1:G')] }],
    ['tempo', { tempo: 100 }],
    ['walking bass', { walkingBass: true }],
    ['pattern de drums', { drumPattern: 'jazz' }],
    ['groove', { groove: 'binaire' }],
    ['signature', { sig: '3/4' }],
    ['canaux des pistes', { channelsKey: '0,2,3,9' }],
    ['structure (balises/annotations)', { structure: [{ beat: 0, tag: 'Intro', mark: null, endBeat: null, depth: 0 }] as never }],
    ['variabilité reggae', { reggae: { ...EMPTY_REGGAE_VARS, riff_human: 0 } }],
    ['tonalité détectée', { tonality: { tonic: 0, minor: false } }],
  ])('la clé change quand %s change', (_nom, surcharge) => {
    expect(prefillFreshnessKey(params(surcharge as Partial<PrefillParams>)))
      .not.toBe(prefillFreshnessKey(params()));
  });

  it('tonalité inconnue : le champ est absent (pas de « tonality: null »)', () => {
    expect(prefillFreshnessKey(params())).not.toContain('tonality');
    expect(prefillFreshnessKey(params({ tonality: { tonic: 7, minor: true } })))
      .toContain('"tonality"');
  });
});

describe('ensurePrefillFresh — on ne joue jamais des notes périmées', () => {
  it('clé PÉRIMÉE : relance le pré-remplissage', async () => {
    const refs = makePrefillRefs('ancienne-clé');
    const run = vi.fn(async () => {});
    await ensurePrefillFresh('cle-courante', refs, run);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('clé À JOUR et rien en vol : ne relance rien', async () => {
    const refs = makePrefillRefs('cle-courante');
    const run = vi.fn(async () => {});
    await ensurePrefillFresh('cle-courante', refs, run);
    expect(run).not.toHaveBeenCalled();
  });

  it('clé À JOUR mais pré-remplissage EN VOL : on l’attend quand même', async () => {
    const refs = makePrefillRefs('cle-courante');
    const d = differe();
    refs.promiseRef.current = d.promise;
    const run = vi.fn(async () => {});

    let fini = false;
    const attente = ensurePrefillFresh('cle-courante', refs, run).then(() => { fini = true; });
    await Promise.resolve();
    expect(fini).toBe(false);          // on n'a PAS le droit d'avancer
    expect(run).not.toHaveBeenCalled(); // et rien à relancer : la clé est bonne
    d.resoudre();
    await attente;
    expect(fini).toBe(true);
  });

  it('clé PÉRIMÉE : on attend la FIN du pré-remplissage relancé', async () => {
    const refs = makePrefillRefs('ancienne-clé');
    const d = differe();
    const run = vi.fn(() => d.promise);

    let fini = false;
    const attente = ensurePrefillFresh('nouvelle-cle', refs, run).then(() => { fini = true; });
    await Promise.resolve();
    expect(run).toHaveBeenCalledTimes(1);
    expect(fini).toBe(false);
    d.resoudre();
    await attente;
    expect(fini).toBe(true);
  });

  it('deux appels concurrents sur la MÊME clé périmée : une seule requête', async () => {
    const refs = makePrefillRefs('ancienne-clé');
    const d = differe();
    const run = vi.fn(() => d.promise);
    const a = ensurePrefillFresh('nouvelle-cle', refs, run);
    const b = ensurePrefillFresh('nouvelle-cle', refs, run);
    d.resoudre();
    await Promise.all([a, b]);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('un pré-remplissage qui ÉCHOUE ne bloque pas la lecture', async () => {
    const refs = makePrefillRefs('ancienne-clé');
    const run = vi.fn(async () => { throw new Error('réseau'); });
    await expect(ensurePrefillFresh('nouvelle-cle', refs, run)).resolves.toBeUndefined();
  });

  it('REGRESSION BUG2 (26/08) : grille modifiée puis Play immédiat ⇒ notes FRAÎCHES', async () => {
    // Panneau de contrôle minimal qui reproduit le contrat de ChordApp.
    let notes = ['VIEILLE note'];
    const refs = makePrefillRefs(prefillFreshnessKey(params())); // pré-remplissage initial OK

    const grilleModifiee = params({ chords: [parseChord('1:C'), parseChord('1:G')] });
    const cle = prefillFreshnessKey(grilleModifiee);
    expect(cle).not.toBe(refs.keyRef.current);   // la clé a bien changé

    // Le pré-remplissage du NOUVEAU contenu (asynchrone, comme /render-notes).
    const lireEtJouer = async () => {
      await ensurePrefillFresh(cle, refs, async () => {
        const d = differe();
        setTimeout(() => { notes = ['NOUVELLE note']; d.resoudre(); }, 5);
        await d.promise;
        refs.keyRef.current = cle;   // ChordApp marque la clé APRÈS le fetch réussi
      });
      return notes;                   // le Play lit les notes APRÈS l'attente
    };

    await expect(lireEtJouer()).resolves.toEqual(['NOUVELLE note']);
  });
});
