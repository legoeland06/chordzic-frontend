/**
 * 🥁 KIT DE BATTERIE CÔTÉ NAVIGATEUR : chargement des samplers, notes à jouer,
 * diagnostic à l'écran et FILE DE SÉCURITÉ serveur/navigateur.
 *
 * - un sampler est décodé PAR kit utilisé par une piste de percussion (multi-kit) ;
 * - le planificateur (`KitTrackPlayer`, créé par `useKitPlayers`) reçoit ses notes ;
 * - `kitBrowserActive` n'est VRAI que si un kit est réellement chargé ET qu'il y a
 *   des notes : sinon le RENDU SERVEUR garde la batterie → **jamais de silence**,
 *   même si le piano roll batterie est vide ou en cours de pré-remplissage ;
 * - `kitBrowserReady` entre dans la signature de rendu (`contentSig`).
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — logique inchangée.
 */
import { useEffect, useMemo, useState } from 'react';

import type { AudioEngine } from '../../lib/audioEngine';
import type { TrackConfig } from '../../lib/audioEngine';
import { KitTrackPlayer, drumChannelsOf, kitNotesFromPianoRolls } from '../../lib/kitPlayback';
import { kitFileUrl, listKits, loadKit } from '../../lib/drumKitApi';
import { DrumSampler } from '../../lib/drumSampler';
import { effectiveMute } from '../../lib/solo';
import type { PianoNote } from '../../lib/pianoRollTypes';
import type { KitPlayers } from './useKitPlayers';

export interface DrumKitDeps {
  pianoNotes: Record<number, PianoNote[]>;
  tracks: TrackConfig[];
  soloOn: boolean;
  kit: KitPlayers;
  drumKit?: string | null;
  drumKitRev: number;
  engine: AudioEngine;
}

export function useDrumKit(deps: DrumKitDeps) {
  const { pianoNotes, tracks, soloOn, kit, drumKit, drumKitRev, engine } = deps;
  const { kitPlayerRef, kitSamplersRef, kitMap, kitMapRef, hitSubsRef, masterVolRef } = kit;
  /** Vrai quand le sampler navigateur a réellement chargé le kit (pads > 0).
   *  Entre dans la signature de rendu (voir contentSig). */
  const [kitBrowserReady, setKitBrowserReady] = useState(false);
  /** 🥁 Noms des kits perso disponibles (sélecteur du Mixer). */
  const [drumKitNames, setDrumKitNames] = useState<string[]>([]);
  useEffect(() => {
    listKits().then(ks => setDrumKitNames(ks.map(k => k.name))).catch(() => {});
  }, [drumKitRev]);

  const kitNotes = useMemo(
    () =>
      kitNotesFromPianoRolls(
        pianoNotes,
        drumChannelsOf(tracks),
        Object.fromEntries(tracks.map(t => [t.channel, { volume: t.volume, mute: effectiveMute(t, soloOn) }])),
      ),
    [pianoNotes, tracks, soloOn],
  );
  // Charge (décode) UN sampler PAR kit utilisé par les pistes de percussion.
  useEffect(() => {
    const names = [...new Set(kitMap.values())];
    // Retire les samplers des kits qui ne sont plus utilisés.
    for (const [name, entry] of kitSamplersRef.current) {
      if (!names.includes(name)) { entry.sampler.stopAll(); kitSamplersRef.current.delete(name); }
    }
    if (names.length === 0) {
      kitPlayerRef.current?.stop();
      setKitBrowserReady(false);
      return;
    }
    let cancelled = false;
    (async () => {
      for (const name of names) {
        if (cancelled) return;
        if (kitSamplersRef.current.has(name)) continue;
        try {
          // ⚠️ MÊME contexte audio que la lecture (même sortie, même horloge).
          const s = new DrumSampler(engine.ensureAudioContext());
          s.onTrigger = (note: number) => { for (const cb of hitSubsRef.current) cb(note); };
          const kit = await loadKit(name);
          if (cancelled) return;
          await s.loadKit(kit, f => kitFileUrl(name, f));
          if (cancelled) return;
          kitSamplersRef.current.set(name, {
            sampler: s,
            pads: new Map(kit.samples.map(x => [x.note, x])),
          });
        } catch {
          /* kit indisponible : rendu serveur conservé (non muté) */
        }
      }
      if (!cancelled) {
        setKitBrowserReady([...kitSamplersRef.current.values()].some(e => e.sampler.loadedPads > 0));
      }
    })();
    return () => { cancelled = true; };
  }, [kitMap, drumKitRev, engine, hitSubsRef, kitPlayerRef, kitSamplersRef]);
  // Crée le planificateur UNE fois : il route chaque coup vers le sampler du
  // kit de SA piste (multi-kit).
  useEffect(() => {
    if (kitPlayerRef.current) return;
    kitPlayerRef.current = new KitTrackPlayer((n, when) => {
      const name = kitMapRef.current.get(n.channel);
      if (!name) return;
      const entry = kitSamplersRef.current.get(name);
      if (!entry) return;
      const pad = entry.pads.get(n.pitch);
      // Volume MASTER appliqué aussi (le sampler reflète toute la chaîne).
      entry.sampler.noteOn(n.pitch, pad, n.velocity / 127, when, masterVolRef.current / 127);
    }, 0.4);
  }, [kitMapRef, kitPlayerRef, kitSamplersRef, masterVolRef]);
  /** Diagnostic à l'écran du kit (notes / prêt / contexte audio) — visible
   *  à côté du bouton 🥁 pendant la lecture. */
  const [kitDiag, setKitDiag] = useState('');
  useEffect(() => {
    if (!drumKit) { setKitDiag(''); return; }
    const upd = () => {
      const s = kitSamplersRef.current.get(drumKit)?.sampler;
      const n = kitNotes.length;
      const warn = n === 0 || s?.state !== 'running';
      setKitDiag(`${n === 0 ? '⚠️ 0' : n} notes batterie · ${kitBrowserReady ? 'prêt' : 'chargement…'} · audio ${s?.state ?? '—'}${warn ? ' ⚠️' : ''}`);
    };
    upd();
    const id = window.setInterval(upd, 1000);
    return () => clearInterval(id);
  }, [drumKit, kitBrowserReady, kitNotes, kitSamplersRef]);
  // Fournit les notes au planificateur (le ticker du playhead les programme).
  useEffect(() => { kitPlayerRef.current?.setNotes(kitNotes); }, [kitNotes, kitPlayerRef]);
  // 🛡️ FILE DE SÉCURITÉ — le navigateur ne prend la batterie QUE s'il a
  // réellement des coups à jouer (kit chargé ET notes présentes). Sinon le
  // RENDU SERVEUR garde la batterie (kit mixé côté serveur) → **jamais de
  // silence**, même si le piano roll batterie est vide ou en cours de
  // pré-remplissage. Source unique de vérité pour `kitBrowserActive`.
  useEffect(() => {
    const active = kitBrowserReady && kitNotes.length > 0;
    engine.setKitBrowserActive(active);
    engine.setKitBrowserChannels(active ? [...kitMap.keys()] : []);
  }, [engine, kitBrowserReady, kitNotes, kitMap]);

  return { kitBrowserReady, drumKitNames, kitNotes, kitDiag };
}
