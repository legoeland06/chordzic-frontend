/**
 * Garde-fous de la source unique d'un projet VIERGE (`lib/newProject.ts`).
 *
 * Le but : qu'AJOUTER un réglage au projet ne puisse plus passer inaperçu.
 */
import { describe, it, expect } from 'vitest';
import {
  NEW_PROJECT_SETTINGS,
  CLASSIFICATION_ETAT,
  NEW_PROJECT_REGGAE_PRESET,
  newProjectReggaeVars,
} from './newProject';
import { buildGrilleDoc, type GrilleState } from './grilleDoc';
import { DEFAULT_SAMPLE_VOLUME } from './sampleLoop';
import type { ReggaeVarsCatalog } from './reggaeVars';

/** État minimal d'un projet vierge (réglages + contenu vide). */
function etatNeuf(): GrilleState {
  return {
    ...NEW_PROJECT_SETTINGS,
    input: '',
    tracks: [],
    pianoNotes: {},
    audioTracks: [],
  };
}

/** Catalogue factice (le vrai vient du moteur : GET /reggae-vars). */
const CATALOGUE: Pick<ReggaeVarsCatalog, 'presets'> = {
  presets: [
    { key: 'historique', label: 'Historique', vars: { fill_rate: 25 } },
    { key: NEW_PROJECT_REGGAE_PRESET, label: 'Sobre', vars: { fill_rate: 10, riff_human: 25 } },
  ],
};

describe('newProject — source unique du projet vierge', () => {
  it('classe CHAQUE champ de l’état (neuf / conservé / contenu) — aucun oubli', () => {
    const cles = Object.keys(etatNeuf()) as Array<keyof GrilleState>;
    const nonClassees = cles.filter(k => !(k in CLASSIFICATION_ETAT));
    expect(nonClassees).toEqual([]);
  });

  it('les champs « neufs » correspondent EXACTEMENT à NEW_PROJECT_SETTINGS', () => {
    const neufs = Object.entries(CLASSIFICATION_ETAT)
      .filter(([, statut]) => statut === 'neuf')
      .map(([cle]) => cle)
      .sort();
    expect(neufs).toEqual(Object.keys(NEW_PROJECT_SETTINGS).sort());
  });

  it('un projet neuf ne conserve AUCUN réglage de l’ancien projet', () => {
    const doc = buildGrilleDoc(etatNeuf());
    expect(doc.tempo).toBe(120);
    expect(doc.volume).toBe(127);
    expect(doc.sig).toBe('4/4');
    expect(doc.groove).toBe('ternaire');
    expect(doc.locL).toBe(0);          // locator L = 1.1
    expect(doc.locR).toBe(4);          // locator R = 2.1 (en 4/4)
    expect(doc.use432Hz).toBe(false);
    expect(doc.pattern).toBe('rock');
    expect(doc.loopOn).toBe(false);
    expect(doc.walkingBass).toBe(false);
    expect(doc.diatonicExt).toBeUndefined();
    expect(doc.projectName).toBeNull();
    expect(doc.sampleLoop).toEqual({
      enabled: false,
      sample: '',
      volume: DEFAULT_SAMPLE_VOLUME,
      offsetMs: 0,
    });
    // Le document d'un projet vierge ne porte AUCUN piano roll ni piste audio.
    expect(doc.pianoNotes).toBeUndefined();
    expect(doc.audioTracks).toBeUndefined();
    expect(doc.markers).toBeUndefined();
  });

  it('la variabilité reggae vient du PRESET « sobre » du catalogue moteur', () => {
    // Catalogue chargé : les valeurs du preset, pas une copie locale.
    expect(newProjectReggaeVars(CATALOGUE)).toEqual({ fill_rate: 10, riff_human: 25 });
    // Catalogue absent (chargement en cours) : objet VIDE → le moteur applique
    // ses propres défauts (`serde(default)`), aucune valeur recopiée.
    expect(newProjectReggaeVars(null)).toEqual({});
  });
});
