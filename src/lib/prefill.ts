/**
 * prefill.ts — CONTRAT DE FRAÎCHEUR du pré-remplissage des pistes seed.
 *
 * CONTEXTE (BUG2 du 26/08/2026 : « il faut actualiser la page ») : les pistes
 * seed sont pré-remplies par `POST /render-notes` (mode classique). Si la
 * grille ou un paramètre de GÉNÉRATION change et que Play part AVANT la fin du
 * pré-remplissage, la lecture joue les notes d'AVANT. Invisible, silencieux,
 * et l'utilisateur n'a comme recours que d'actualiser la page.
 *
 * DEUX RÈGLES, testées ici (et utilisées par ChordApp) :
 *   1. la clé de fraîcheur change dès qu'un paramètre de génération change
 *      (`prefillFreshnessKey`) — grille, tempo, walking, pattern, groove,
 *      signature, canaux, structure (balises/annotations), variabilité du
 *      reggae, tonalité détectée ;
 *   2. à l'instant de jouer, un pré-remplissage PÉRIMÉ est relancé, et celui
 *      EN VOL est TOUJOURS attendu (`ensurePrefillFresh`) — le lecteur lit
 *      ensuite les notes FRAÎCHES.
 *
 * Extraire ce contrat du composant, c'est se donner le droit de le tester :
 * ChordApp fait 2 600 lignes, on ne veut pas d'une régression silencieuse ici.
 */
import type { ChordData, GrilleEvent } from '../types/chord';
import type { ReggaeVarsVals } from './reggaeVars';

/** Tout ce qui influe sur les notes GÉNÉRÉES par le moteur. */
export interface PrefillParams {
  chords: ChordData[];
  tempo: number;
  walkingBass: boolean;
  drumPattern: string;
  groove: string;
  sig: string;
  /** Canaux des pistes, dans l'ordre (`tracks.map(t => t.channel).join(',')`). */
  channelsKey: string;
  /** Structure de la grille (balises + annotations `**`), positionnée en beats. */
  structure: GrilleEvent[];
  /** CARTE DES TEMPI (`<TEMPO>` multiples) — influe sur le rendu (durée + audio). */
  tempoMap?: { beat: number; bpm: number }[];
  /** Variabilité du style reggae (curseurs). */
  reggae: ReggaeVarsVals;
  /** Variabilité du style SALSA (18/10/2026). */
  salsa?: ReggaeVarsVals;
  /** Variabilité du style JAZZ (18/10/2026). */
  jazz?: ReggaeVarsVals;
  /** Tonalité détectée (assistant d'harmonie) — `null` = inconnue. */
  tonality: { tonic: number; minor: boolean } | null;
  /** COURBES DE CONTRÔLE sérialisées (pitch/volume) — changent le rendu. */
  automation?: string;
}

/**
 * Clé de fraîcheur : deux états qui produisent la MÊME clé produisent les
 * mêmes notes. Sérialisation volontairement explicite (pas de spread de
 * l'objet de paramètres) : ajouter un réglage de génération sans l'ajouter ici
 * est le seul moyen de casser le contrat — un test le vérifie.
 */
export function prefillFreshnessKey(p: PrefillParams): string {
  return JSON.stringify({
    chords: p.chords,
    tempo: p.tempo,
    walkingBass: p.walkingBass,
    drumPattern: p.drumPattern,
    groove: p.groove,
    sig: p.sig,
    channelsKey: p.channelsKey,
    structure: p.structure,
    tempoMap: p.tempoMap ?? [],
    reggae: p.reggae,
    ...(p.salsa ? { salsa: p.salsa } : {}),
    ...(p.jazz ? { jazz: p.jazz } : {}),
    ...(p.tonality ? { tonality: p.tonality } : {}),
    ...(p.automation ? { automation: p.automation } : {}),
  });
}

/** Références vivantes du pré-remplissage (celles de ChordApp). */
export interface PrefillRefs {
  /** Clé du dernier pré-remplissage RÉUSSI ('' = jamais pré-rempli). */
  keyRef: { current: string };
  /** Pré-remplissage en vol — tout ce qui lit les notes doit l'attendre. */
  promiseRef: { current: Promise<void> | null };
  /** Clé du pré-remplissage EN VOL (évite de le lancer deux fois). */
  pendingKeyRef: { current: string | null };
}

/**
 * Garantit que les notes seed sont fraîches pour `key` :
 * relance le pré-remplissage s'il est périmé, et rend une promesse qui se
 * résout quand plus AUCUN pré-remplissage n'est en vol. Ne rejette jamais
 * (un échec de pré-remplissage laisse la lecture se faire avec l'existant,
 * comme avant — on ne bloque pas la musique sur une requête ratée).
 */
export function ensurePrefillFresh(
  key: string,
  refs: PrefillRefs,
  run: () => Promise<void>,
): Promise<void> {
  // Déjà en vol pour CETTE clé : on ne double pas la requête.
  if (refs.pendingKeyRef.current === key && refs.promiseRef.current) {
    return refs.promiseRef.current;
  }
  if (key !== refs.keyRef.current) {
    refs.pendingKeyRef.current = key;
    refs.promiseRef.current = run()
      .catch(() => {})
      .finally(() => {
        if (refs.pendingKeyRef.current === key) refs.pendingKeyRef.current = null;
      });
  }
  return refs.promiseRef.current ?? Promise.resolve();
}

/** Fabrique l'état mutable attendu par `ensurePrefillFresh`. */
export function makePrefillRefs(key = ''): PrefillRefs {
  return {
    keyRef: { current: key },
    promiseRef: { current: null },
    pendingKeyRef: { current: null },
  };
}
