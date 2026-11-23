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

import { beatAt, bpmAt, secAt } from '../../lib/tempoMap';
import { computeStartBeats, loopWindowSec, wrapLoopPositionSec } from '../../lib/navPosition';
import type { AudioEngine } from '../../lib/audioEngine';
import type { KitPlayers } from './useKitPlayers';
import type { PlayState } from './dawTypes';
import { sendSync } from '../../lib/stateSync';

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
  renderSigRef: React.MutableRefObject<string>;
  renderClickSigRef: React.MutableRefObject<string>;
  getClickSig: () => string;
  kit: KitPlayers;
  /** ⚠️ Closures DIFFÉRÉES : le REC (hook suivant) dépend de `doPlay`/`doStop`
   *  d'ici, donc on ne peut pas lui passer ses refs en dépendance (cycle TDZ).
   *  Elles ne sont appelées qu'à l'exécution de `doStop`, après montage. */
  audioRecIsOn: () => boolean;
  stopAudioRec: () => void;
  /** 🔊 Lecture sur le serveur : force le rendu via onPlay (aucun son local). */
  serverAudio?: boolean;
}

export function useNavigTransport(deps: NavigTransportDeps) {
  const {
    engine, playState, setPlayState, setLevels, refreshLevels, midiPlaying,
    startMidi, stopMidi, onPlay, getPlayheadPosition, setPlayheadPosition,
    tempo, totalBeats, loopOn, locL, locR, contentSig, renderSigRef,
    renderClickSigRef, getClickSig, kit, audioRecIsOn, stopAudioRec,
    serverAudio = false,
  } = deps;
  const {
    kitPlayerRef, kitSamplersRef, kitTickActiveRef, kitMapRef, midiPlayingRef,
    stopAllKits, resumeAllKits,
  } = kit;
  const doStop = useCallback(() => {
    // Coupe la lecture serveur (sans effet si rien ne joue).
    fetch('/server-stop', { method: 'POST' }).catch(() => {});
    serverStartRef.current = null;
    sendSync('transport', { action: 'stop' });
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
  }, [engine, stopMidi, kitPlayerRef, kitTickActiveRef, stopAllKits, setPlayState, setLevels, setPlayheadPosition, audioRecIsOn, stopAudioRec]);
  const doBegin = useCallback(() => {
    stopMidi();
    engine.stop();
    setPlayState('idle');
    setPlayheadPosition(0);
    setLevels({});
  }, [engine, stopMidi, setPlayState, setPlayheadPosition, setLevels]);
  const doPlay = useCallback((delaySec = 0) => {
    // ⚠️ `doPlay` sert AUSSI de handler de clic (`onClick={doPlay}`) : l'argument
    // reçu est alors un événement React → on ne garde qu'un nombre fini positif.
    const retard = typeof delaySec === 'number' && Number.isFinite(delaySec) && delaySec > 0 ? delaySec : 0;
    // Réveil du contexte audio du kit DANS le geste utilisateur (sinon le
    // navigateur peut garder le contexte « suspended » → batterie muette).
    resumeAllKits();
    if (playState === 'paused') {
      if (serverAudio) {
        // Mode serveur : PAS de reprise locale (le son sortirait du navigateur).
        // On coupe la lecture serveur et on repart par le chemin serveur.
        fetch('/server-stop', { method: 'POST' }).catch(() => {});
        setPlayState('idle');
      } else {
        // ⚠️ La reprise ne se PLANIFIE pas (resume d'un contexte/gain) : le délai
        // est ignoré dans ce cas (le REC démarre d'un état arrêté, pas en pause).
        engine.resumePianoRoll();
        setPlayState('playing');
        return;
      }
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

    /** Démarre réellement la musique (cache chaud = instantané, sinon rendu). */
    const lancerLaMusique = (fromBeats: number, delaySec: number) => {
      const rendu = serverAudio || clickSeparated || contentSig !== renderSigRef.current || clickSig !== renderClickSigRef.current;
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
        engine.playNavigFrom(secAt(fromBeats, tempo, engine.getTempoMap?.() ?? []), loopOn, delaySec);
      }
      if (serverAudio) serverStartRef.current = { at: performance.now(), from: fromBeats };
      sendSync('transport', { action: 'play', beat: fromBeats });
      setPlayState('playing');
    };

    // 🥁 MÉTRONOME : plus AUCUN lancement automatique ici. Depuis le 26/09/2026
    // c'est l'UTILISATEUR qui le déclenche (bouton « Métronome » du transport,
    // y compris pendant la lecture) — le morceau peut démarrer sur un cache ou
    // sur un rendu (1-3 s), ce qui rendait tout alignement automatique instable.
    lancerLaMusique(startBeats, retard);
  }, [playState, contentSig, engine, onPlay, tempo, loopOn, locL, locR, setPlayState, setPlayheadPosition, getClickSig, getPlayheadPosition, renderClickSigRef, renderSigRef, resumeAllKits, serverAudio]);
  const doPause = useCallback(() => {
    engine.pausePianoRoll();
    // 🥁 Kit navigateur : couper les voix ; la reprise recale la frontière.
    kitTickActiveRef.current = false;
    kitPlayerRef.current?.stop();
    stopAllKits();
    setPlayState('paused');
  }, [engine, kitPlayerRef, kitTickActiveRef, setPlayState, stopAllKits]);
  /** Scrub : clic sur une lane → déplace la tête. En lecture MIDI, relance
   * la lecture MIDI depuis la position cliquée. */
  const doScrub = useCallback(async (beats: number) => {
    setPlayheadPosition(beats);
    // KIT BATTERIE : on recale SANS rejouer les coups sautés (sinon un saut
    // en avant déclenche toute la plage ignorée = « mur de son »).
    kitPlayerRef.current?.seek(beats);
    const sec = secAt(beats, tempo, engine.getTempoMap?.() ?? []);
    // ⚠️ UN SEUL MOTEUR À LA FOIS (mesuré 14/11 : un scrub pendant la lecture
    // faisait apparaître un 3e flux audio — lecteur serveur lancé par-dessus
    // la lecture navigateur → « mur de son »).
    if (midiPlaying) {
      // Lecture MIDI serveur : on coupe d'abord TOUT lecteur local, sinon les
      // deux moteurs jouent en parallèle et le son s'empile.
      engine.stop();
      setLevels({});
      await stopMidi();
      startMidi(beats);
      return;
    }
    // Lecture navigateur : aucun lecteur serveur ne doit rester actif.
    await stopMidi();
    if (playState === 'playing' || playState === 'paused') {
      engine.seekNavig(sec);
    }
  }, [playState, engine, tempo, midiPlaying, stopMidi, startMidi, setLevels, setPlayheadPosition, kitPlayerRef]);
  // Ticker : position de lecture → ligne verticale (+ détection de fin)
  /** Horloge locale quand le SON est sur le serveur (aucun moteur local). */
  const serverStartRef = useRef<{ at: number; from: number } | null>(null);
  const doStopRef = useRef(doStop);
  doStopRef.current = doStop;
  useEffect(() => {
    if (playState !== 'playing') return;
    const id = setInterval(() => {
      // CARTE DES TEMPI : la tête avance à la vitesse du SEGMENT courant.
      const tmap = engine.getTempoMap?.() ?? [];
      const raw = engine.getPianoRollPositionRaw();
      const dur = engine.getPianoRollDuration();
      // 🔊 SON SUR LE SERVEUR : aucun moteur local → la tête avance sur une
      // horloge locale (même tempo), sinon elle resterait figée.
      if (serverAudio && (raw < 0 || dur <= 0)) {
        const st = serverStartRef.current;
        if (!st) return;
        const beat = st.from + ((performance.now() - st.at) / 1000) * (tempo / 60);
        if (beat >= totalBeats) { doStopRef.current(); return; }
        setPlayheadPosition(beat);
        refreshLevels(beat);
        return;
      }
      if (raw < 0 || dur <= 0) return;
      // Intervalle de boucle EFFECTIF : la fin est BORNÉE à la durée réelle du
      // morceau — un locator droit placé APRÈS la dernière mesure ne doit pas
      // empêcher le wrap (sinon la tête ne boucle plus et tout se décale).
      // Fenêtre de boucle en SECONDES, calculée par la carte (les locators
      // sont en beats) — sans carte, secAt = beats*60/tempo (identique).
      const win = loopOn
        ? (() => {
            const s = secAt(locL, tempo, tmap);
            const e = Math.min(secAt(locR, tempo, tmap), dur);
            return e > s ? { start: s, end: e, looping: true } : { start: 0, end: dur, looping: false };
          })()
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
        const sec = win.looping ? wrapLoopPositionSec(raw, win.start, win.end) : raw;
        const beat = beatAt(sec, 0, tempo, tmap);
        const spb = 60 / bpmAt(beat, tempo, tmap);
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
        const b = beatAt(wrapped, 0, tempo, tmap);
        setPlayheadPosition(b);
        refreshLevels(b);
        return;
      }
      const b = beatAt(raw, 0, tempo, tmap);
      setPlayheadPosition(b);
      refreshLevels(b);
    }, 40);
    return () => clearInterval(id);
  }, [playState, engine, tempo, loopOn, refreshLevels, locL, locR, serverAudio, totalBeats, kitMapRef, kitPlayerRef, kitSamplersRef, kitTickActiveRef, midiPlayingRef, setPlayheadPosition]);

  return { doPlay, doPause, doStop, doBegin, doScrub };
}
