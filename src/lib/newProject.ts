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
 *
 * ⚠️ La VARIABILITÉ REGGAE n'est pas recopiée ici : c'est le preset « sobre »
 * du CATALOGUE DU MOTEUR (`GET /reggae-vars`) qui s'applique (voir
 * `newProjectReggaeVars`) — même principe de source unique que le panneau 🥁.
 */
import type { GrilleState } from './grilleDoc';
import { beatsPerBarOf } from './grilleDoc';
import { locMesToBeat } from './navPosition';
import type { SampleLoopCfg } from './browserSynth';
import { DEFAULT_SAMPLE_VOLUME } from './sampleLoop';
import type { ReggaeVarsCatalog, ReggaeVarsVals } from './reggaeVars';

/** Signature d'un projet vierge. */
export const NEW_PROJECT_SIG = '4/4';
/** Groove d'un projet vierge : TERNAIRE (le groove du reggae). */
export const NEW_PROJECT_GROOVE = 'ternaire' as const;
/** Locators d'un projet vierge, au format mesure.temps (comme l'UI) : 1.1 → 2.1. */
export const NEW_PROJECT_LOCATORS = { L: '1.1', R: '2.1' } as const;
/** Preset de variabilité reggae d'un projet vierge — clé du catalogue moteur. */
export const NEW_PROJECT_REGGAE_PRESET = 'sobre';

/** Réglages d'un projet VIERGE (valeurs historiques du bouton « Nouveau projet »). */
export interface NewProjectSettings {
  sig: string;
  groove: 'ternaire' | 'binaire';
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
  /** Locators [L, R[ en BEATS (0 = début ; 4 = mesure 2 temps 1 en 4/4). */
  locL: number;
  locR: number;
  /** Variabilité reggae : `{}` à l'amorçage (voir `newProjectReggaeVars`). */
  reggaeVars: ReggaeVarsVals;
  /** Variabilité salsa / jazz : `{}` à l'amorçage (défauts moteur). */
  salsaVars: ReggaeVarsVals;
  jazzVars: ReggaeVarsVals;
}

const BPB_NEUF = beatsPerBarOf(NEW_PROJECT_SIG);

export const NEW_PROJECT_SETTINGS: NewProjectSettings = {
  sig: NEW_PROJECT_SIG,
  groove: NEW_PROJECT_GROOVE,
  tempo: 120,
  volume: 127,
  use432: false,
  pattern: 'rock',
  loopOn: false,
  walkingBass: false,
  diatonicExt: false,
  projectName: null,
  sampleLoop: { enabled: false, sample: '', volume: DEFAULT_SAMPLE_VOLUME, offsetMs: 0 },
  locL: locMesToBeat(NEW_PROJECT_LOCATORS.L, BPB_NEUF) ?? 0,
  locR: locMesToBeat(NEW_PROJECT_LOCATORS.R, BPB_NEUF) ?? 0,
  reggaeVars: {},
  salsaVars: {},
  jazzVars: {},
};

/**
 * Variabilité reggae d'un projet VIERGE : le preset « sobre » du catalogue du
 * moteur (`GET /reggae-vars`), jamais une copie locale. Tant que le catalogue
 * n'est pas chargé, retourne `{}` (le moteur applique alors ses propres
 * défauts, `#[serde(default)]`).
 */
export function newProjectReggaeVars(
  catalog: Pick<ReggaeVarsCatalog, 'presets'> | null | undefined,
): ReggaeVarsVals {
  const preset = catalog?.presets?.find(p => p.key === NEW_PROJECT_REGGAE_PRESET);
  return preset ? { ...preset.vars } : {};
}

/**
 * Statut de CHAQUE champ de l'état du projet vis-à-vis de « Nouveau projet » :
 *
 * - `neuf`     : remis à la valeur de NEW_PROJECT_SETTINGS ;
 * - `conserve` : CONSERVÉ d'un projet à l'autre (réglage moteur/session) ;
 * - `contenu`  : contenu du projet, vidé autrement (grille, pistes, listes).
 *
 * ⚠️ Ajouter un champ à `GrilleState` sans l'ajouter ici **casse `tsc`** : c'est
 * le garde-fou « on ne peut pas oublier de décider ».
 */
export const CLASSIFICATION_ETAT: Record<keyof GrilleState, 'neuf' | 'conserve' | 'contenu'> = {
  input: 'contenu',        // champ d'accords/paroles (vidé)
  tempo: 'neuf',
  sig: 'neuf',
  tracks: 'contenu',       // repart des pistes par défaut (DEFAULT_TRACKS)
  folders: 'contenu',      // répertoires de pistes : contenu du projet, vidés
  pattern: 'neuf',
  groove: 'neuf',
  use432: 'neuf',
  loopOn: 'neuf',
  walkingBass: 'neuf',
  diatonicExt: 'neuf',
  sampleLoop: 'neuf',
  projectName: 'neuf',
  volume: 'neuf',
  locL: 'neuf',
  locR: 'neuf',
  reggaeVars: 'neuf',      // preset « sobre » du catalogue moteur
  salsaVars: 'neuf',
  jazzVars: 'neuf',
  // Le kit de batterie suit les PISTES (chaque piste remplacée par
  // DEFAULT_TRACKS, sans kit → kit standard) : c'est du contenu.
  drumKit: 'contenu',
  pianoNotes: 'contenu',
  midiBlocks: 'contenu',   // blocs MIDI (régions) : contenu du projet, vidés
  audioTracks: 'contenu',
  audioTakes: 'contenu',
  markers: 'contenu',
  automation: 'contenu',    // courbes pitch/volume du projet (vidées)
};
