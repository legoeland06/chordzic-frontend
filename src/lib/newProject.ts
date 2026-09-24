/**
 * newProject — SOURCE UNIQUE de l'état d'un projet VIERGE (« Nouveau projet »).
 *
 * Avant : `ChordApp.confirmNewProject()` remettait chaque réglage à la main
 * (~25 appels `set…`). Ajouter un réglage au projet obligeait donc à penser à
 * le remettre à zéro ici — oublié, il « fuyait » dans le projet neuf, et comme
 * l'auto-sauvegarde locale est purgée exprès (un F5 après « Nouveau projet » ne
 * doit PAS restaurer l'ancien projet), l'erreur était silencieuse.
 *
 * Désormais : les valeurs sont ici, et `CLASSIFICATION_ETAT` oblige à classer
 * CHAQUE champ de l'état du projet (neuf / conservé / contenu). Le typage
 * `Record<keyof GrilleState, …>` fait échouer `tsc` dès qu'un champ est ajouté
 * sans décision, et le test associé vérifie que « neuf » == NEW_PROJECT_SETTINGS.
 */
import type { GrilleState } from './grilleDoc';
import type { SampleLoopCfg } from './browserSynth';
import { DEFAULT_SAMPLE_VOLUME } from './sampleLoop';

/** Réglages d'un projet VIERGE (valeurs historiques du bouton « Nouveau projet »). */
export interface NewProjectSettings {
  tempo: number;
  volume: number;
  /** 432 Hz (préférence de session appliquée au moteur). */
  use432: boolean;
  /** Style de batterie (`pattern` du moteur). */
  pattern: string;
  loopOn: boolean;
  walkingBass: boolean;
  /** 🎶 Extensions diatoniques 9e/6e (option commutable, Eric 18/09/2026). */
  diatonicExt: boolean;
  projectName: null;
  sampleLoop: SampleLoopCfg;
}

export const NEW_PROJECT_SETTINGS: NewProjectSettings = {
  tempo: 120,
  volume: 127,
  use432: false,
  pattern: 'rock',
  loopOn: false,
  walkingBass: false,
  diatonicExt: false,
  projectName: null,
  sampleLoop: { enabled: false, sample: '', volume: DEFAULT_SAMPLE_VOLUME, offsetMs: 0 },
};

/**
 * Statut de CHAQUE champ de l'état du projet vis-à-vis de « Nouveau projet » :
 *
 * - `neuf`     : remis à la valeur de NEW_PROJECT_SETTINGS ;
 * - `conserve` : CONSERVÉ d'un projet à l'autre (Réglages moteur/session) ;
 * - `contenu`  : contenu du projet, vidé autrement (grille, pistes, listes).
 *
 * ⚠️ Ajouter un champ à `GrilleState` sans l'ajouter ici **casse `tsc`** : c'est
 * le garde-fou « on ne peut pas oublier de décider ».
 */
export const CLASSIFICATION_ETAT: Record<keyof GrilleState, 'neuf' | 'conserve' | 'contenu'> = {
  input: 'contenu',        // champ d'accords/paroles (vidé)
  tempo: 'neuf',
  // ⚠️ COMPORTEMENT HISTORIQUE : la signature n'était PAS remise à 4/4 par
  // « Nouveau projet » (le tempo l'est) — incohérence possible, à trancher.
  sig: 'conserve',
  tracks: 'contenu',       // repart des pistes par défaut (DEFAULT_TRACKS)
  pattern: 'neuf',
  // ⚠️ COMPORTEMENT HISTORIQUE : le groove (ternaire/binaire) n'était pas remis.
  groove: 'conserve',
  use432: 'neuf',
  loopOn: 'neuf',
  walkingBass: 'neuf',
  diatonicExt: 'neuf',
  sampleLoop: 'neuf',
  projectName: 'neuf',
  volume: 'neuf',
  // ⚠️ COMPORTEMENT HISTORIQUE : les locators L/R n'étaient pas remis à zéro.
  locL: 'conserve',
  locR: 'conserve',
  // ⚠️ COMPORTEMENT HISTORIQUE : la variabilité reggae était conservée.
  reggaeVars: 'conserve',
  // ⚠️ COMPORTEMENT HISTORIQUE : le kit de batterie perso était conservé.
  drumKit: 'conserve',
  pianoNotes: 'contenu',
  audioTracks: 'contenu',
  markers: 'contenu',
};
