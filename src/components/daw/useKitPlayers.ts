/**
 * ── 🥁 Kit de batterie perso : lecture par le NAVIGATEUR ───────────────
 * Quand un kit est assigné, la piste batterie/percus est MUTÉE dans le
 * rendu (engine) et jouée ici, en Web Audio, calée sur la tête de lecture.
 *
 * Expose les REFS et les commandes que le transport (ticker) et le déclencheur
 * de pads utilisent : un lecteur (`KitTrackPlayer`) et des samplers par kit,
 * l'état de programmation du tick, la carte canal → kit, l'abonnement aux coups
 * joués (l'éditeur fait clignoter les pads) et le volume master courant.
 *
 * ⚠️ `kitMapRef` / `midiPlayingRef` / `masterVolRef` sont TENUS À JOUR à chaque
 * rendu (affectation directe) : les tickers et le Web Audio lisent la valeur
 * courante sans dépendre d'un effet React (cause d'un bug historique de batterie
 * muette jusqu'au premier changement d'état).
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — logique inchangée.
 */
import { useCallback, useMemo, useRef } from 'react';

import type { DrumSample } from '../../lib/drumKit';
import { DrumSampler } from '../../lib/drumSampler';
import { KitTrackPlayer } from '../../lib/kitPlayback';
import type { TrackConfig } from '../../lib/audioEngine';

export function useKitPlayers(tracks: TrackConfig[], midiPlaying: boolean, volume: number) {
  const kitPlayerRef = useRef<KitTrackPlayer | null>(null);
  /** 🥁 MULTI-KIT : un sampler PAR kit utilisé par les pistes de percussion. */
  const kitSamplersRef = useRef(new Map<string, { sampler: DrumSampler; pads: Map<number, DrumSample> }>());
  /** Vrai quand les coups du kit sont programmés pour la lecture en cours. */
  const kitTickActiveRef = useRef(false);
  /** Canal → kit de la piste de percussion (lu en LIVE par le déclencheur). */
  const kitMap = useMemo(() => {
    const m = new Map<number, string>();
    for (const t of tracks) if ((t.channel === 9 || t.drums) && t.kit && t.kit.trim()) m.set(t.channel, t.kit.trim());
    return m;
  }, [tracks]);
  const kitMapRef = useRef(kitMap);
  kitMapRef.current = kitMap;
  /** Coupe / réveille TOUS les samplers de kit. */
  const stopAllKits = useCallback(() => {
    for (const e of kitSamplersRef.current.values()) e.sampler.stopAll();
  }, []);
  const resumeAllKits = useCallback(() => {
    for (const e of kitSamplersRef.current.values()) void e.sampler.resume();
  }, []);
  const midiPlayingRef = useRef(midiPlaying);
  midiPlayingRef.current = midiPlaying;
  /** Abonnés aux coups joués (l'éditeur fait clignoter les pads). */
  const hitSubsRef = useRef(new Set<(note: number) => void>());
  const subscribeHits = useCallback((cb: (note: number) => void) => {
    hitSubsRef.current.add(cb);
    return () => { hitSubsRef.current.delete(cb); };
  }, []);
  /** Volume master courant (lu par le déclencheur du kit — chaîne complète). */
  const masterVolRef = useRef(volume);
  masterVolRef.current = volume;

  return {
    kitPlayerRef,
    kitSamplersRef,
    kitTickActiveRef,
    kitMap,
    kitMapRef,
    stopAllKits,
    resumeAllKits,
    midiPlayingRef,
    hitSubsRef,
    subscribeHits,
    masterVolRef,
  };
}

/** Type de l'objet rendu — les hooks qui consomment le kit (transport) le prennent en dépendance. */
export type KitPlayers = ReturnType<typeof useKitPlayers>;
