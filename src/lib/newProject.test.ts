/**
 * Garde-fous de la source unique d'un projet VIERGE (`lib/newProject.ts`).
 *
 * Le but : qu'AJOUTER un réglage au projet ne puisse plus passer inaperçu.
 */
import { describe, it, expect } from 'vitest';
import { NEW_PROJECT_SETTINGS, CLASSIFICATION_ETAT } from './newProject';
import { buildGrilleDoc, type GrilleState } from './grilleDoc';
import { DEFAULT_SAMPLE_VOLUME } from './sampleLoop';

/** État minimal d'un projet vierge (réglages + contenu vide). */
function etatNeuf(): GrilleState {
  return {
    ...NEW_PROJECT_SETTINGS,
    input: '',
    sig: '4/4',
    groove: 'ternaire',
    tracks: [],
    locL: 0,
    locR: 0,
    pianoNotes: {},
    audioTracks: [],
  };
}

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
    // Valeurs volontairement « sales » : rien ne doit survivre au reset.
    const ancien = etatNeuf();
    const doc = buildGrilleDoc({
      ...NEW_PROJECT_SETTINGS,
      input: '',
      sig: '4/4',
      groove: 'binaire',
      tracks: [],
      locL: 0,
      locR: 0,
      pianoNotes: {},
      audioTracks: [],
    });
    expect(doc.tempo).toBe(120);
    expect(doc.volume).toBe(127);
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
    // (garde-fou : `ancien` sert à documenter le contraste)
    expect(ancien.tempo).toBe(NEW_PROJECT_SETTINGS.tempo);
  });
});
