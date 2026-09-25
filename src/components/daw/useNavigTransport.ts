/**
 * TRANSPORT LOCAL de la vue Navig : Play / Pause / Stop / Begin, scrub au clic
 * sur une lane, et le TICKER de 40 ms qui suit la tête de lecture.
 *
 * Le ticker programme aussi les coups du KIT DE BATTERIE PERSO à la même
 * position (et au même wrap de boucle) que la tête → cohérence de boucle
 * garantie, plus de ticker séparé (bug historique : batterie muette).
 *
 * Dépendances : l'objet `kit` rendu par `daw/useKitPlayers.ts`, la lecture MIDI
 * globale (`daw/useMidiTransport.ts`) et l'état d'enregistrement audio
 * (`daw/useAudioRecording.ts`) — d'où une signature large ASSUMÉE mais nommée.
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — logique inchangée.
 */
import React, { useCallback, useEffect, useRef } from 'react';

import { computeStartBeats, loopWindowSec, wrapLoopPositionSec } from '../../lib/navPosition';
import { lireCompMs } from '../../lib/recSync';
import {
  departMusiqueApresDecompteMs, lireDecomptePlay, metroLectureActif,
  startMetroDecomptePlay, startMetroLecture, stopMetroLecture, METRO_PREROLL_MS,
} from '../../lib/metroPrefs';
import { beatsParMesureDe } from '../../lib/metroPrefs';
import type { AudioEngine } from '../../lib/audioEngine';
import type { KitPlayers } from './useKitPlayers';
import type { PlayState } from './dawTypes';

export interface NavigTransportDeps {
  engine: AudioEngine;
  playState: PlayState;
  setPlayState: (s: PlayState) => void;
  setLevels: (levels: Record<number, number>) => void;
  refreshLevels: (beats: number) => void;
  midiPlaying: boolean;
  startMidi: (fromBeats?: number, excludeChannel?: number, recAfterBeats?: number) => Promise<boolean>;
  stopMidi: () => Promise<void>;
  onPlay: (startAtBeats?: number) => void;
  getPlayheadPosition: () => number;
  setPlayheadPosition: (beats: number) => void;
  tempo: number;
  totalBeats: number;
  loopOn: boolean;
  locL: number;
  locR: number;
  contentSig: string;
  /** Signature rythmique (grille du métronome de lecture). */
  sig: string;
  /** Chauffe le rendu (le morceau démarre alors instantanément) — utilisé par le
   *  décompte d'une mesure au Play. */
  onPrepare?: () => Promise<void>;
  renderSigRef: React.MutableRefObject<string>;
  renderClickSigRef: React.MutableRefObject<string>;
  getClickSig: () => string;
  kit: KitPlayers;
  /** ⚠️ Closures DIFFÉRÉES : le REC (hook suivant) dépend de `doPlay`/`doStop`
   *  d'ici, donc on ne peut pas lui passer ses refs en dépendance (cycle TDZ).
   *  Elles ne sont appelées qu'à l'exécution de `doStop`, après montage. */
  audioRecIsOn: () => boolean;
  stopAudioRec: () => void;
}

export function useNavigTransport(deps: NavigTransportDeps) {
  /** 🥁 Aligne le métronome de LECTURE sur la GRILLE RÉELLE du morceau.
   *
   * ⚠️ Un Play qui déclenche un RENDU démarre 1-3 s après l'ordre : lancer le
   * métronome à l'ordre le ferait cliquer à contretemps. On attend donc que le
   * moteur JOUE (position ≥ 0) avant de placer le 1er clic sur le prochain temps
   * entier (≥ pré-roll), en tenant compte de la position courante.
   */
  function alignerMetroLecture(startBeats: number, positionAvant: number) {
    const t0 = performance.now();
    const tick = () => {
      const posSec = engine.getPianoRollPositionRaw();
      // Démarrage de la NOUVELLE lecture : position présente ET différente de
      // celle d'AVANT l'ordre. ⚠️ Sans ce garde-fou on pouvait lire la position
      // d'une source PRÉCÉDENTE (ou de la boucle sample) → la grille du clic
      // partait décalée d'un nombre ENTIER de temps (bug vécu : accent au 4e).
      const nouvelle = posSec >= 0 && (positionAvant < 0 || Math.abs(posSec - positionAvant) > 1e-4);
      if (nouvelle) {
        // La GRILLE vient du départ CONNU (startBeats), pas de la position lue.
        void startMetroLecture(tempo, sig, startBeats, Date.now());
        return;
      }
      if (performance.now() - t0 < 5000) window.setTimeout(tick, 20);
    };
    window.setTimeout(tick, 0);
  }
  const {
    engine, playState, setPlayState, setLevels, refreshLevels, midiPlaying,
    startMidi, stopMidi, onPlay, getPlayheadPosition, setPlayheadPosition,
    tempo, totalBeats, loopOn, locL, locR, contentSig, sig, renderSigRef,
    renderClickSigRef, getClickSig, kit, audioRecIsOn, stopAudioRec, onPrepare,
  } = deps;
  const {
    kitPlayerRef, kitSamplersRef, kitTickActiveRef, kitMapRef, midiPlayingRef,
    stopAllKits, resumeAllKits,
  } = kit;
  const doStop = useCallback(() => {
    void stopMetroLecture();
    stopMidi();
    engine.stop();
    // 🥁 Kit navigateur : couper les voix et armer un nouveau départ.
    kitTickActiveRef.current = false;
    kitPlayerRef.current?.stop();
    stopAllKits();
    setPlayState('idle');
    setPlayheadPosition(0);
    setLevels({});
    // Si un enregistrement audio tourne (peu importe le bouton ■ utilisé :
    // piste ou transport), on termine la prise proprement (commit du clip).
    if (audioRecIsOn()) {
      window.__audioDbg?.('■ transport pendant un REC audio → arrêt de la prise');
      stopAudioRec();
    }
  }, [engine, stopMidi]);
  const doBegin = useCallback(() => {
    void stopMetroLecture();
    stopMidi();
    engine.stop();
    setPlayState('idle');
    setPlayheadPosition(0);
    setLevels({});
  }, [engine, stopMidi]);
  const doPlay = useCallback((delaySec = 0) => {
    // ⚠️ `doPlay` sert AUSSI de handler de clic (`onClick={doPlay}`) : l'argument
    // reçu est alors un événement React → on ne garde qu'un nombre fini positif.
    const retard = typeof delaySec === 'number' && Number.isFinite(delaySec) && delaySec > 0 ? delaySec : 0;
    // Réveil du contexte audio du kit DANS le geste utilisateur (sinon le
    // navigateur peut garder le contexte « suspended » → batterie muette).
    resumeAllKits();
    if (playState === 'paused') {
      // ⚠️ La reprise ne se PLANIFIE pas (resume d'un contexte/gain) : le délai
      // est ignoré dans ce cas (le REC démarre d'un état arrêté, pas en pause).
      engine.resumePianoRoll();
      setPlayState('playing');
      return;
    }
    // Re-rendre si le CONTENU a changé OU si la config du clic a changé
    // (la case « Dans le rendu », la sortie, le son, le volume…). Sans ça,
    // Play rejouait l'ancien buffer (rendu avant l'activation du clic).
    // En mode SÉPARÉ (sortie dédiée), on re-rend TOUJOURS : la lecture est
    // serveur (double canaux), il n'y a pas de buffer local à rejouer.
    const clickSig = getClickSig();
    let clickSeparated = false;
    try { clickSeparated = !!(JSON.parse(clickSig) as { out_device?: string | null }).out_device; } catch { /* ignore */ }
    // Démarrage : si le repeat boucle [L, R[ et que la tête est AU-DELÀ de
    // l'intervalle, la lecture revient au locator gauche. Une tête avant L
    // (dont 0 par défaut) joue depuis la tête — le premier Play doit
    // entendre le début du morceau, pas sauter à L (bug locator L ≠ 001.1).
    const startBeats = computeStartBeats(loopOn, locL, locR, getPlayheadPosition());
    const positionAvant = engine.getPianoRollPositionRaw();   // AVANT l'ordre

    /** Démarre réellement la musique (cache chaud = instantané, sinon rendu). */
    const lancerLaMusique = (fromBeats: number, delaySec: number) => {
      const rendu = clickSeparated || contentSig !== renderSigRef.current || clickSig !== renderClickSigRef.current;
      window.__audioDbg?.(
        `doPlay : branche=${rendu ? 'RENDU' : 'CACHE'}`
        + `${clickSeparated ? ' (clic séparé)' : ''}`
        + ` · retard=${Math.round(delaySec * 1000)} ms · playState=${playState}`,
      );
      if (rendu) {
        renderSigRef.current = contentSig;
        renderClickSigRef.current = clickSig;
        setPlayheadPosition(fromBeats);
        onPlay(fromBeats);
      } else {
        engine.playNavigFrom((fromBeats * 60) / tempo, loopOn, delaySec);
      }
      setPlayState('playing');
    };

    // 🥁 DÉCOMPTE D'UNE MESURE AU PLAY (option) : le métronome donne SA mesure,
    // le morceau démarre au temps 1 suivant — le clic est donc entendu une mesure
    // AVANT la mesure 1 du morceau, et les deux grilles coïncident ensuite.
    // ⚠️ Jamais pendant un ENREGISTREMENT (le décompte du REC a le sien).
    if (lireDecomptePlay() && !audioRecIsOn()) {
      const bpb = beatsParMesureDe(sig);
      const premierClic = Date.now() + METRO_PREROLL_MS;
      // ⚠️ En mode DÉCOMPTE, l'alignement est référencé sur le CLIC (comme le
      // REC) → c'est le réglage du REC qui s'applique (même décalage physique).
      const cible = departMusiqueApresDecompteMs(premierClic, tempo, bpb, lireCompMs());
      window.__audioDbg?.(`décompte au Play : mesure de clic, morceau dans ${Math.round(cible - Date.now())} ms`);
      void (async () => {
        // Chauffe le rendu AVANT de compter (sinon le morceau démarrerait après
        // le rendu = décalé, exactement comme le bug du REC corrigé avant).
        if (onPrepare && contentSig !== renderSigRef.current) {
          try {
            await onPrepare();
            renderSigRef.current = contentSig;
            renderClickSigRef.current = getClickSig();
          } catch { /* on jouera avec ce qu'on a */ }
        }
        const restant = cible - Date.now();
        await new Promise<void>(resolve => {
          window.setTimeout(() => {
            while (Date.now() < cible) { /* attente active ≤ 20 ms */ }
            resolve();
          }, Math.max(0, restant - 20));
        });
        lancerLaMusique(startBeats, 0);
      })();
      void startMetroDecomptePlay(tempo, sig, premierClic);
      return;
    }

    lancerLaMusique(startBeats, retard);
    // 🥁 Métronome de LECTURE : il clique pendant la lecture, aligné sur la
    // grille. ⚠️ Jamais pendant un ENREGISTREMENT : le décompte a le sien et il
    // n'y a qu'un métronome côté serveur.
    if (!audioRecIsOn()) alignerMetroLecture(startBeats, positionAvant);
  }, [playState, contentSig, engine, onPlay, tempo, sig, loopOn, locL, locR, onPrepare]);
  const doPause = useCallback(() => {
    void stopMetroLecture();
    engine.pausePianoRoll();
    // 🥁 Kit navigateur : couper les voix ; la reprise recale la frontière.
    kitTickActiveRef.current = false;
    kitPlayerRef.current?.stop();
    stopAllKits();
    setPlayState('paused');
  }, [engine]);
  /** Scrub : clic sur une lane → déplace la tête. En lecture MIDI, relance
   * la lecture MIDI depuis la position cliquée. */
  const doScrub = useCallback(async (beats: number) => {
    setPlayheadPosition(beats);
    if (midiPlaying) {
      await stopMidi();
      startMidi(beats);
      return;
    }
    if (playState === 'playing' || playState === 'paused') {
      engine.seekNavig((beats * 60) / tempo);
      // 🥁 Scrub pendant la lecture : le métronome de lecture garde sa période →
      // on le RÉALIGNE sur la nouvelle position (sinon il clique à contretemps).
      if (metroLectureActif()) alignerMetroLecture(beats, engine.getPianoRollPositionRaw());
    }
  }, [playState, engine, tempo, midiPlaying, stopMidi, startMidi]);
  // Ticker : position de lecture → ligne verticale (+ détection de fin)
  const doStopRef = useRef(doStop);
  doStopRef.current = doStop;
  useEffect(() => {
    if (playState !== 'playing') return;
    const id = setInterval(() => {
      const raw = engine.getPianoRollPositionRaw();
      const dur = engine.getPianoRollDuration();
      if (raw < 0 || dur <= 0) return;
      // Intervalle de boucle EFFECTIF : la fin est BORNÉE à la durée réelle du
      // morceau — un locator droit placé APRÈS la dernière mesure ne doit pas
      // empêcher le wrap (sinon la tête ne boucle plus et tout se décale).
      const win = loopOn
        ? loopWindowSec(locL, locR, tempo, dur)
        : { start: 0, end: dur, looping: false };
      const endSec = win.looping ? win.end : dur;
      // ── 🥁 KIT DE BATTERIE PERSO : programmé PAR CE TICKER (même position
      // et MÊME wrap que la tête de lecture → cohérence de boucle garantie).
      // Plus de ticker séparé : il dépendait d'effets React (ordre, fermetures)
      // et pouvait ne jamais démarrer (batterie muette jusqu'à un changement).
      const sampler = kitSamplersRef.current.values().next().value?.sampler;
      const player = kitPlayerRef.current;
      if (kitMapRef.current.size > 0 && sampler && player && !midiPlayingRef.current) {
        void sampler.resume();
        const spb = 60 / Math.max(40, tempo);
        const sec = win.looping ? wrapLoopPositionSec(raw, win.start, win.end) : raw;
        const beat = sec / spb;
        if (!kitTickActiveRef.current) {
          player.start(beat);
          kitTickActiveRef.current = true;
        }
        player.tick(beat, spb, sampler.currentTime, null);
      }
      if (raw >= endSec - 0.05) {
        // Fin de boucle (wrap vers L) ou fin naturelle du buffer (Stop).
        if (!win.looping) { doStopRef.current(); return; }
        const wrapped = wrapLoopPositionSec(raw, win.start, win.end);
        const b = (wrapped * tempo) / 60;
        setPlayheadPosition(b);
        refreshLevels(b);
        return;
      }
      const b = (raw * tempo) / 60;
      setPlayheadPosition(b);
      refreshLevels(b);
    }, 40);
    return () => clearInterval(id);
  }, [playState, engine, tempo, loopOn, refreshLevels, locL, locR]);

  return { doPlay, doPause, doStop, doBegin, doScrub };
}
