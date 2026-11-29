/**
 * ENREGISTREMENT AUDIO D'UNE PISTE (micro → clip) et son état.
 *
 * Regroupe : l'état du REC (transport `audioRecState`, cible, niveau, durée,
 * erreurs), les périphériques d'ENTRÉE et la latence d'entrée, l'ouverture du
 * flux micro (AudioWorklet + accumulateur de chunks), la session
 * d'enregistrement (à la volée OU après décompte 4 clics + play-along), l'arrêt
 * (commit du clip dans la piste) et le bouton ●REC/■STOP des lanes.
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — LOGIQUE INCHANGÉE (code
 * déplacé verbatim) ; les dépendances du composant arrivent par `deps`.
 *
 * ⚠️ Surface LARGE assumée : 12 dépendances et 33 valeurs rendues. Ce sous-système
 * était le plus entrelacé de DawView (état du REC, périphériques, VU en direct,
 * session d'enregistrement, commit des clips) ; le sortir d'un bloc évite de
 * laisser un demi-état dans le composant. Le contrat est EXPLICITE (interface
 * `AudioRecordingDeps`) plutôt qu'implicite par fermeture.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';

import type { AudioTrackState } from '../../lib/audioClip';
import type { AudioEngine } from '../../lib/audioEngine';
import type { PlayState } from './dawTypes';

import { API_BASE } from './dawLayout';
import { ChunkAccumulator, REC_GAIN_DEFAULT_DB, REC_GAIN_MAX_DB, applyRecordGain, encodeWavPcm, rmsOf, samplesToDurationSec } from '../../lib/recordAudio';
import { METRO_COUNT_IN_BEATS, METRO_PREROLL_MS, epochPourDecompte, startMetroRec, stopMetroRec } from '../../lib/metroPrefs';
import { cibleWallMs } from '../../lib/recSync';
import { beatsPerBarOf } from '../../lib/grilleDoc';
import { countdownClicks } from '../../lib/recMidi';
import { getClickSig } from '../../lib/clickPrefs';
import { getPlayheadPosition, setPlayheadPosition } from '../../lib/playhead';
import { takeClip, withClipBuffer } from '../../lib/audioClip';
import { tempoMicrosPerBeat } from '../../lib/sampleLoop';
import { bpmAt } from '../../lib/tempoMap';

export interface AudioRecordingDeps {
  audioTracksRef: React.MutableRefObject<AudioTrackState[]>;
  commitAudioTracks: (next: AudioTrackState[]) => void;
  contentSig: string;
  doPlay: (delaySec?: number) => void;
  doStop: () => void;
  engine: AudioEngine;
  onPrepare?: () => Promise<void>;
  /** Une prise vient d'être uploadée (nom du WAV) — manifeste du projet. */
  onTakeStored?: (name: string) => void;
  playState: PlayState;
  renderClickSigRef: React.MutableRefObject<string>;
  renderSigRef: React.MutableRefObject<string>;
  sig: string;
  tempo: number;
}

export function useAudioRecording(deps: AudioRecordingDeps) {
  const {
    audioTracksRef,
    commitAudioTracks,
    contentSig,
    doPlay,
    doStop,
    engine,
    onPrepare,
    onTakeStored,
    playState,
    renderClickSigRef,
    renderSigRef,
    sig,
    tempo,
  } = deps;
  const [audioRecState, setAudioRecState] = useState<'off' | 'countdown' | 'on'>('off');
  const audioRecStateRef = useRef(audioRecState);
  audioRecStateRef.current = audioRecState;
  /** Génération de session : un STOP incrémente → toute startAudioRecSession
   * en attente (play-along async) ABANDONNE au réveil (course STOP/start qui
   * ré-activait l'enregistrement sur un AudioContext fermé — bug 19:19). */
  const audioRecGenRef = useRef(0);
  /** Mode de la session en cours : 'live' (volée) ou 'countdown' (play-along). */
  const audioRecModeRef = useRef<'live' | 'countdown'>('live');
  /** Vrai si le métronome EXTERNE a été lancé par CETTE prise audio (il faut
   * alors l'arrêter avec elle — un métronome lancé à la main n'est pas touché). */
  const audioMetroRef = useRef(false);
  /** Piste audio CIBLE (celle dont le bouton ● REC a été pressé). */
  const [audioRecTarget, setAudioRecTarget] = useState<string | null>(null);
  const audioRecTargetRef = useRef<string | null>(null);
  audioRecTargetRef.current = audioRecTarget;
  /** Compensation de latence d'entrée (ms) — variable SERVEUR (0-500). */
  const [audioLatencyMs, setAudioLatencyMs] = useState(0);
  const [audioRecLevel, setAudioRecLevel] = useState(0);
  const [audioRecSec, setAudioRecSec] = useState(0);
  const [audioRecError, setAudioRecError] = useState<string | null>(null);
  /** Statut du DERNIER arrêt (diagnostic visible : bloc posé ou erreur). */
  const [audioLastStop, setAudioLastStop] = useState<string | null>(null);
  /** Vrai entre la fin du décompte et le démarrage EFFECTIF du play-along
   * (rendu du morceau) — l'UI affiche « ⏳ play-along… ». */
  const [audioRecStarting, setAudioRecStarting] = useState(false);
  /** Waveform EN DIRECT pendant l'enregistrement : min/max par chunk + cumul
   * d'échantillons (l'éditeur de la piste cible dessine le bloc qui grandit). */
  const livePeaksMinRef = useRef<number[]>([]);
  const livePeaksMaxRef = useRef<number[]>([]);
  const livePeaksCumRef = useRef<number[]>([]);
  const [livePeaksVersion, setLivePeaksVersion] = useState(0);
  /** Vumètres de lecture RÉELS par piste audio (0..1) — poll ~8×/s. */
  const [audioLevels, setAudioLevels] = useState<Record<string, number>>({});
  /** Gain d'enregistrement (dB, 0..24) + normalisation −1 dBFS — appliqués
   * numériquement à l'ARRÊT de la prise (fichier + lecture + waveform). */
  const [recGainDb, setRecGainDb] = useState(() => {
    try { return Math.min(REC_GAIN_MAX_DB, Math.max(0, Number(localStorage.getItem('chordzic_rec_gain_db')) || REC_GAIN_DEFAULT_DB)); } catch { return REC_GAIN_DEFAULT_DB; }
  });
  const [recNormalize, setRecNormalize] = useState(() => {
    try { return localStorage.getItem('chordzic_rec_norm') === '1'; } catch { return false; }
  });
  const changeRecGain = (db: number) => {
    const next = Math.max(0, Math.min(REC_GAIN_MAX_DB, db));
    setRecGainDb(next);
    try { localStorage.setItem('chordzic_rec_gain_db', String(next)); } catch { /* ignore */ }
  };
  const toggleRecNormalize = () => {
    setRecNormalize(v => {
      const nv = !v;
      try { localStorage.setItem('chordzic_rec_norm', nv ? '1' : '0'); } catch { /* ignore */ }
      return nv;
    });
  };
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioInDevice, setAudioInDevice] = useState(() => {
    try { return localStorage.getItem('chordzic_audio_in') ?? 'default'; } catch { return 'default'; }
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioWorkletRef = useRef<AudioWorkletNode | null>(null);
  const audioAccRef = useRef(new ChunkAccumulator());
  /** Fréquence d'échantillonnage de la session en cours (pour l'aperçu live). */
  const audioRecSrRef = useRef(48000);
  const audioAccStartWallRef = useRef(0);
  /** Beat de l'ANCRE : position du morceau quand la capture « compte » —
   * à la volée : beat au 1er chunk ; play-along : 1er temps de la mesure. */
  const audioAnchorBeatRef = useRef(0);
  /** Murale de l'ancre (performance.now) — le pré-roll avant l'ancre est
   * retiré à l'arrêt (silence de décompte/ouverture). */
  const audioAnchorWallRef = useRef(0);
  const audioTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCountdownRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioMeterLastRef = useRef<Float32Array | null>(null);
  /** Charge la compensation de latence serveur (défaut 0). */
  const refreshAudioLatency = useCallback(async () => {
    try {
      const r = await fetch(`${API_BASE}/audio-in-latency`);
      const j = await r.json();
      if (typeof j.ms === 'number') setAudioLatencyMs(j.ms);
    } catch { /* serveur injoignable — on garde la valeur courante */ }
  }, []);
  useEffect(() => { refreshAudioLatency(); }, [refreshAudioLatency]);
  /** Règle la compensation (boutons ±5 ms) — persistée côté serveur. */
  const changeAudioLatency = (delta: number) => {
    setAudioLatencyMs(prev => {
      const next = Math.max(0, Math.min(500, prev + delta));
      fetch(`${API_BASE}/audio-in-latency`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ms: next }),
      }).catch(() => { /* serveur injoignable */ });
      return next;
    });
  };
  const refreshAudioInputs = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(all.filter(d => d.kind === 'audioinput'));
    } catch { setAudioInputs([]); }
  }, []);
  useEffect(() => { refreshAudioInputs(); }, [refreshAudioInputs]);
  const changeAudioInDevice = (deviceId: string) => {
    setAudioInDevice(deviceId);
    try { localStorage.setItem('chordzic_audio_in', deviceId); } catch { /* ignore */ }
  };
  /** Ouvre le flux micro avec repli : deviceId exact → défaut → sans
   * contrainte. AGC/annulation/écho coupés : le niveau capté = niveau réel
   * du piano (calibrage fiable — règle Eric 04/09). */
  const openAudioStream = async (deviceId: string): Promise<MediaStream> => {
    const base = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    const attempts: MediaTrackConstraints[] = [];
    if (deviceId && deviceId !== 'default') attempts.push({ deviceId: { exact: deviceId } });
    if (deviceId !== 'default') attempts.push({ deviceId: 'default' });
    attempts.push({});
    let lastErr: unknown = null;
    for (const a of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: { ...base, ...a } });
      } catch (e) { lastErr = e; }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  };
  /** Met la tête de lecture à `beats` puis démarre le transport (même
   * chemin que le bouton Play — buffer en cache = départ instantané, sinon
   * rendu puis lecture). Résout quand la lecture a EFFECTIVEMENT démarré. */
  const startPlaybackAt = useCallback(async (beats: number, delaySec = 0): Promise<boolean> => {
    try {
      setPlayheadPosition(beats);
      doPlay(delaySec);
    } catch (e) {
      setAudioRecError('Play-along impossible : ' + (e instanceof Error ? e.message : String(e)));
      return false;
    }
    if (engine.pianoRollActive) return true; // départ instantané (cache)
    // Rendu en cours (ou lecture serveur) : attendre que la musique démarre.
    return new Promise<boolean>(resolve => {
      const id = setInterval(() => {
        if (engine.pianoRollActive) {
          clearInterval(id);
          resolve(true);
        }
      }, 25);
      setTimeout(() => { clearInterval(id); resolve(engine.pianoRollActive); }, 15000);
    });
  }, [engine, doPlay]);
  /** Démarre la session d'enregistrement réelle (ancre posée) :
   * - live      : ancre = 1er chunk audio (beat = tête de lecture) ;
   * - countdown : ancre = 1er temps de la mesure en cours (play-along),
   *   l'appel ayant lieu À l'échéance visée (attente murale précise). */
  const startAudioRecSession = async (mode: 'live' | 'countdown') => {
    if (audioRecStateRef.current === 'off') return;
    const gen = audioRecGenRef.current;
    audioRecModeRef.current = mode;
    if (mode === 'countdown') {
      // 1er temps de la mesure EN COURS (prochaine barre si on est en
      // milieu de mesure) — le morceau démarre à cet endroit.
      const bpb = beatsPerBarOf(sig);
      const head = getPlayheadPosition();
      const barStart = head % bpb === 0 ? head : Math.ceil(head / bpb) * bpb;
      audioAnchorBeatRef.current = barStart;
      setAudioRecStarting(true);
      // Départ IMMÉDIAT (appelé à l'échéance) : pas de délai passé au moteur.
      const ok = await startPlaybackAt(barStart, 0);
      setAudioRecStarting(false);
      // STOP pendant le démarrage du play-along (rendu ~1-3 s) ? → abandon :
      // le contexte a été fermé par le stop, ne pas ré-activer la session.
      if (gen !== audioRecGenRef.current || audioRecStateRef.current === ('off' as 'off' | 'countdown' | 'on')) {
        window.__audioDbg?.('start annulé : STOP pendant l attente du play-along');
        return;
      }
      if (!ok) {
        // Play-along indisponible : on enregistre QUAND MÊME (décompte seul)
        // avec un avertissement visible — jamais de prise perdue en silence.
        setAudioRecError('⚠️ Play-along non démarré — enregistrement sur le décompte seul.');
      }
    } else {
      audioAnchorBeatRef.current = getPlayheadPosition();
    }
    // ANCRE = instant où le morceau est ÉMIS (le départ vient d'être lancé, à
    // l'échéance visée, par une attente murale précise).
    audioAnchorWallRef.current = performance.now();
    // L'accumulateur repart de l'ancre → l'origine du pré-roll est l'ancre.
    audioAccStartWallRef.current = performance.now();
    audioAccRef.current.reset();
    window.__audioDbg?.(`ancre posée beat=${audioAnchorBeatRef.current.toFixed(2)} (${mode})`);
    // Waveform live : repart de l'ancre (le pré-roll n'est pas dessiné).
    livePeaksMinRef.current = [];
    livePeaksMaxRef.current = [];
    livePeaksCumRef.current = [];
    setLivePeaksVersion(v => v + 1);
    audioMeterLastRef.current = null;
    setAudioRecLevel(0);
    setAudioRecSec(0);
    setAudioRecState('on');
    audioTimerRef.current = setInterval(() => {
      const last = audioMeterLastRef.current;
      if (last) setAudioRecLevel(Math.min(100, Math.round(rmsOf(last) * 400)));
      setAudioRecSec((performance.now() - audioAnchorWallRef.current) / 1000);
      setLivePeaksVersion(v => v + 1); // waveform live (100 ms)
    }, 100);
  };
  /** Arrête la session : retire le pré-roll (jusqu'à l'ancre), applique la
   * compensation de latence, assemble le WAV 24 bits, upload serveur et
   * écrit la prise dans la piste cible. */
  const stopAudioRecRef = useRef<() => Promise<void>>(async () => {});
  const stopAudioRecSession = async () => {
    window.__audioDbg?.(`stopAudioRecSession : étatRef=${audioRecStateRef.current}, mode=${audioRecModeRef.current}`);
    if (audioRecStateRef.current === 'off') return;
    const mode = audioRecModeRef.current;
    const targetId = audioRecTargetRef.current;
    const wasRecording = audioRecStateRef.current === 'on';
    audioRecGenRef.current++; // invalide toute startAudioRecSession en attente
    audioRecStateRef.current = 'off'; // synchrone (pas d'attente de render)
    setAudioRecState('off');
    setAudioRecTarget(null);
    audioRecTargetRef.current = null;
    // Fin de prise : le métronome EXTERNE lancé pour elle s'arrête aussi
    // (décompte + clic de la prise).
    if (audioMetroRef.current) {
      audioMetroRef.current = false;
      void stopMetroRec();
    }
    try {
      if (audioCountdownRef.current) { clearTimeout(audioCountdownRef.current); audioCountdownRef.current = null; }
      if (audioTimerRef.current) { clearInterval(audioTimerRef.current); audioTimerRef.current = null; }
      const node = audioWorkletRef.current; audioWorkletRef.current = null;
      if (node) { try { node.disconnect(); } catch (e) { window.__audioDbg?.('⚠️ disconnect : ' + String(e)); } }
      if (audioStreamRef.current) {
        try {
          audioStreamRef.current.getTracks().forEach(t => t.stop());
        } catch (e) { window.__audioDbg?.('⚠️ stop tracks : ' + String(e)); }
        audioStreamRef.current = null;
      }
    } catch (e) { window.__audioDbg?.('⚠️ cleanup : ' + String(e)); }
    window.__audioDbg?.('nettoyage ok — assemblage…');
    const ctx = audioCtxRef.current;
    audioCtxRef.current = null;
    if (!wasRecording) {
      window.__audioDbg?.(`arrêt avant capture (wasRecording=${wasRecording})`);
      setAudioLastStop('⏹ Arrêt avant capture (rien à poser)');
      if (ctx) { try { ctx.close(); } catch { /* ignore */ } }
      if (mode === 'countdown') doStop();
      return;
    }
    // ⚠️ Le contexte n'est fermé qu'APRÈS l'assemblage. S'il a déjà été fermé
    // (course STOP/start), un contexte JETABLE sert à créer le buffer : la
    // prise n'est JAMAIS perdue.
    try {
      {
        const { chL, chR } = audioAccRef.current.toChannels();
        window.__audioDbg?.(`éch capturés : ${chL.length}`);
        if (chL.length > 0) {
          const sr = ctx ? ctx.sampleRate : audioRecSrRef.current;
          // Pré-roll : tout ce qui précède l'ANCRE (décompte / ouverture du
          // flux) est du silence — retiré pour que le clip commence pile à
          // l'ancre (sinon le clip démarre avec des secondes de vide).
          // ⚠️ performance.now() est en MILLISECONDES : conversion en secondes
          // avant × sr (bug 19:33 : ms×sr → pré-roll « infini » → clip vidé).
          const leadMs = Math.max(0, audioAnchorWallRef.current - audioAccStartWallRef.current);
          const lead = Math.max(0, Math.min(chL.length, Math.round((leadMs / 1000) * sr)));
          const srcL = lead > 0 ? chL.subarray(lead) : chL;
          const srcR = lead > 0 ? chR.subarray(lead) : chR;
          if (lead > 0) window.__audioDbg?.(`pré-roll retiré : ${(leadMs / 1000).toFixed(2)} s (${lead} éch)`);
          if (srcL.length === 0) {
            window.__audioDbg?.('⚠️ rien après le pré-roll — prise ignorée');
            setAudioLastStop('⚠️ Prise vide après pré-roll (réessaie)');
          }
          if (srcL.length > 0) {
            // Gain d'enregistrement + normalisation (numériques, à l'arrêt) :
            // la capture reste brute, le traitement est appliqué ICI (fichier,
            // lecture et waveform cohérents). Crête cible −1 dBFS.
            applyRecordGain([srcL, srcR], { gainDb: recGainDb, normalize: recNormalize });
            // Compensation de latence matérielle : le clip est posé PLUS TÔT
            // de `audioLatencyMs` (le signal arrive en retard au navigateur).
            const latencyBeats = ((audioLatencyMs || 0) / 1000) * (tempo / 60);
            const startBeat = Math.max(0, audioAnchorBeatRef.current - latencyBeats);
            const bufCtx = ctx ?? (() => {
              const Ctor = window.AudioContext ||
                (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
              const t = new Ctor();
              void t.resume().catch(() => {});
              return t;
            })();
            const buffer = bufCtx.createBuffer(2, srcL.length, sr);
            buffer.copyToChannel(srcL, 0);
            buffer.copyToChannel(srcR, 1);
            if (!ctx) { try { bufCtx.close(); } catch { /* ignore */ } }
            window.__audioDbg?.(`buffer créé (${srcL.length} éch) — encodage…`);
            const blob = encodeWavPcm([srcL, srcR], sr, 24);
            const fname = `prise_${Date.now()}.wav`;
            const existing = audioTracksRef.current.find(t => t.id === targetId);
            if (existing) {
              const durationSec = samplesToDurationSec(srcL.length, sr);
              // ✅ NOUVELLE PRISE = un bloc AJOUTÉ (règle Eric 19:40 : les
              // prises précédentes RESTENT — plus de remplacement).
              const clip = withClipBuffer(takeClip('', startBeat, durationSec), buffer);
              const clipId = clip.id;
              const updated: AudioTrackState = {
                ...existing,
                volume: existing.volume ?? 100,
                clips: [...existing.clips, clip],
              };
              // COMMIT OPTIMISTE : le bloc apparaît IMMÉDIATEMENT — l'upload
              // suit en arrière-plan et renseigne le fichier du clip.
              window.__audioDbg?.(`commit prise : dur=${durationSec.toFixed(2)} s, startBeat=${startBeat.toFixed(2)}, clips=${updated.clips.length}`);
              commitAudioTracks(audioTracksRef.current.map(t => (t.id === targetId ? updated : t)));
              const mes = Math.floor(startBeat / 4) + 1;
              setAudioLastStop(`✅ Prise posée : ${durationSec.toFixed(1)} s @ mesure ${mes} (upload en cours…)`);
              window.__audioDbg?.('✅ prise commitée — statut posé');
              void (async () => {
                try {
                  const resp2 = await fetch(`${API_BASE}/audio-upload`, {
                    method: 'POST',
                    headers: { 'x-filename': fname },
                    body: blob,
                  });
                  if (!resp2.ok) throw new Error(`Upload refusé (${resp2.status})`);
                  const j2 = await resp2.json();
                  const name2 = typeof j2.name === 'string' ? j2.name : fname;
                  onTakeStored?.(name2);
                  commitAudioTracks(audioTracksRef.current.map(t =>
                    t.id === targetId
                      ? { ...t, clips: t.clips.map(c => (c.id === clipId ? { ...c, file: name2 } : c)) }
                      : t,
                  ));
                  setAudioLastStop(prev => prev ? prev.replace('(upload en cours…)', `(fichier ${name2})`) : prev);
                } catch (e2) {
                  const msg = e2 instanceof Error ? e2.message : String(e2);
                  console.error('[🎙️ stop] upload :', e2);
                  setAudioRecError('⚠️ Prise conservée mais NON sauvegardée : ' + msg);
                  setAudioLastStop('⚠️ Bloc posé (non sauvegardé : ' + msg + ')');
                }
              })();
            }
            refreshAudioInputs();
          }
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('[🎙️ stop] erreur assemblage :', e);
      window.__audioDbg?.('❌ assemblage : ' + msg);
      setAudioRecError(msg);
      setAudioLastStop('❌ ' + msg);
    } finally {
      if (ctx) { try { ctx.close(); } catch { /* ignore */ } }
      // Play-along lancé par le Rec (à l'arrêt) → on coupe la lecture ;
      // à la volée, le morceau défilait déjà → on le laisse tourner.
      if (mode === 'countdown') doStop();
    }
    return;
  };
  /** Bascule REC ↔ STOP d'une piste audio :
   *  - transport en lecture → enregistrement À LA VOLÉE (aucun précompte) ;
   *  - à l'arrêt → décompte 4 clics puis play-along au 1er temps de la mesure.
   * Le bouton d'une piste alterne donc ● REC / ■ STOP (ergonomie Eric 04/09). */
  stopAudioRecRef.current = stopAudioRecSession;
  const toggleAudioRecFor = async (trackId: string) => {
    window.__audioDbg?.(`●/■ cliqué piste ${trackId} (état=${audioRecState})`);
    if (audioRecState !== 'off') {
      window.__audioDbg?.('→ STOP : stopAudioRecSession');
      try {
        await stopAudioRecSession();
      } catch (e) {
        window.__audioDbg?.('❌ stop a levé : ' + (e instanceof Error ? e.message : String(e)));
      }
      return;
    }
    setAudioRecError(null);
    audioRecTargetRef.current = trackId;
    setAudioRecTarget(trackId);
    const liveMode = playState === 'playing';
    audioRecModeRef.current = liveMode ? 'live' : 'countdown';
    audioRecGenRef.current++;
    window.__audioDbg?.(`→ REC démarré (mode ${liveMode ? 'volée' : 'play-along'}, gen=${audioRecGenRef.current})`);
    setAudioRecState('countdown'); // transitoire : devient 'on' à l'ancre
    // ── PRÉPARATION (mode play-along) : on CHAUFFE LE RENDU du morceau avant
    // le décompte. Sans ça, le morceau ne démarrait qu'après le rendu (1-3 s
    // APRÈS la fin du décompte) → musique et métronome désalignés.
    if (!liveMode && onPrepare && contentSig !== renderSigRef.current) {
      setAudioRecStarting(true); // indicateur « préparation… » de la piste
      try {
        await onPrepare();
        // Cache chaud : le play-along démarrera instantanément (doPlay ne
        // relancera pas de rendu — même signature de contenu).
        renderSigRef.current = contentSig;
        renderClickSigRef.current = getClickSig();
        window.__audioDbg?.('préparation du play-along terminée (cache chaud)');
      } catch (e) {
        window.__audioDbg?.('⚠️ préparation du play-along : ' + String(e));
      }
      setAudioRecStarting(false);
      // STOP demandé pendant la préparation → abandon propre.
      if (audioRecStateRef.current === ('off' as 'off' | 'countdown' | 'on')) return;
    }
    try {
      const Ctor = window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor();
      audioCtxRef.current = ctx;
      audioRecSrRef.current = ctx.sampleRate || 48000;
      const stream = await openAudioStream(audioInDevice);
      audioStreamRef.current = stream;
      await ctx.audioWorklet.addModule('recorder-worklet.js');
      const src = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, 'chordzic-recorder');
      node.port.onmessage = (ev: MessageEvent<{ ch0: Float32Array; ch1: Float32Array }>) => {
        // À LA VOLÉE : dès le 1er chunk on pose l'ancre et on démarre la
        // session (reset de l'accumulateur) AVANT de pousser ce chunk — le
        // 1er bloc n'est pas perdu et la waveform live part de l'ancre.
        if (liveMode && audioRecStateRef.current === 'countdown') {
          audioAccStartWallRef.current = performance.now();
          audioAnchorBeatRef.current = getPlayheadPosition();
          void startAudioRecSession('live');
        }
        if (audioAccStartWallRef.current === 0) {
          // 1er chunk (mode play-along) : l'accumulation commence ICI
          // (l'ouverture du flux a pris quelques centaines de ms).
          audioAccStartWallRef.current = performance.now();
          audioAccRef.current.reset();
        }
        audioAccRef.current.push(ev.data.ch0, ev.data.ch1);
        // Waveform LIVE (min/max par chunk + cumul d'échantillons) — seuls
        // les chunks APRÈS l'ancre sont gardés (reset dans la session).
        if (audioRecStateRef.current === 'on') {
          const d = ev.data.ch0;
          let mn = 1, mx = -1;
          for (let i = 0; i < d.length; i++) {
            const v = d[i];
            if (v < mn) mn = v;
            if (v > mx) mx = v;
          }
          const prev = livePeaksCumRef.current.length > 0
            ? livePeaksCumRef.current[livePeaksCumRef.current.length - 1]
            : 0;
          livePeaksMinRef.current.push(mn);
          livePeaksMaxRef.current.push(mx);
          livePeaksCumRef.current.push(prev + d.length);
        }
        audioMeterLastRef.current = ev.data.ch0;
      };
      // Sortie sur gain 0 : le worklet est PROCESSÉ sans monitorer le micro
      // sur les enceintes (retour/écho). Le pianiste s'entend via le piano.
      const mute = ctx.createGain();
      mute.gain.value = 0;
      src.connect(node);
      node.connect(mute);
      mute.connect(ctx.destination);
      audioWorkletRef.current = node;
      // ⚠️ resume() AVANT de planifier les clics : sur un contexte suspendu,
      // currentTime est GELÉ → tous les clics partiraient en même temps
      // (bug « le décompte ne fonctionne pas »). On l'attend explicitement.
      await ctx.resume().catch(() => {});
      // TEMPO DU DÉCOMPTE : celui en vigueur À LA TÊTE DE LECTURE (exigence
      // Eric 24/10) — pas celui du début du morceau.
      const recT = bpmAt(getPlayheadPosition(), tempo, engine.getTempoMap?.() ?? []);
      if (liveMode) {
        // À la volée : pas de précompte (déclenché au 1er chunk ci-dessus),
        // mais le MÉTRONOME EXTERNE clique pendant toute la prise.
        const t = epochPourDecompte(300);
        if (await startMetroRec({ tempo: recT, sig, targetEpochMs: t })) audioMetroRef.current = true;
        return;
      }
      // À l'arrêt : DÉCOMPTE par le MÉTRONOME EXTERNE (metro1.2.py), puis
      // play-along au 1er temps de la mesure en cours. Le premier clic est
      // demandé à une date ABSOLUE (pré-roll = temps de démarrage du script) :
      // le script s'aligne dessus au ms près et continue de cliquer pendant
      // toute la prise. Repli : clics Web Audio si le métronome ne démarre pas.
      const beatMs = tempoMicrosPerBeat(Math.max(40, recT)) / 1000;
      const t0 = epochPourDecompte(METRO_PREROLL_MS);
      const metroOk = await startMetroRec({ tempo: recT, sig, targetEpochMs: t0 });
      if (metroOk) {
        audioMetroRef.current = true;
        const echeance = t0 + METRO_COUNT_IN_BEATS * beatMs;
        // ⚠️ PAS de départ « planifié » via un délai passé au moteur : le délai
        // se calcule en horloge MURALE (`performance.now()`), la planification
        // en horloge AUDIO (`ctx.currentTime`) — si l'horloge audio gèle ou
        // dérive (contexte suspendu…), le morceau part en retard (MESURÉ :
        // +125 ms sur la sortie). On attend donc l'échéance en horloge murale,
        // avec une attente ACTIVE des derniers ms (un setTimeout dérive de
        // plusieurs ms), puis on démarre immédiatement.
        const cible = cibleWallMs(echeance, performance.now());
        const attente = Math.max(0, cible - performance.now() - 20);
        window.__audioDbg?.(
          `décompte : temps 1 visé dans ${Math.round(cible - performance.now())} ms`
          + ` · attente active des 20 derniers ms`,
        );
        audioCountdownRef.current = setTimeout(() => {
          while (performance.now() < cible) { /* attente active (≤ 20 ms) */ }
          void startAudioRecSession('countdown');
        }, attente);
      } else {
        const clicks = countdownClicks(recT, 4);
        clicks.forEach((ms, i) => {
          const t = ctx.currentTime + ms / 1000;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.frequency.value = i === 0 ? 1200 : 800;
          g.gain.setValueAtTime(0.5, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.1);
        });
        const afterLast = clicks[clicks.length - 1] + tempoMicrosPerBeat(Math.max(40, recT)) / 1000;
        // Repli (clics Web Audio) : même approche — attente murale précise.
        const cible = performance.now() + afterLast;
        audioCountdownRef.current = setTimeout(() => {
          while (performance.now() < cible) { /* attente active */ }
          void startAudioRecSession('countdown');
        }, Math.max(0, afterLast - 0.02));
      }
    } catch (e) {
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach(t => t.stop());
        audioStreamRef.current = null;
      }
      if (audioCtxRef.current) {
        try { audioCtxRef.current.close(); } catch { /* ignore */ }
        audioCtxRef.current = null;
      }
      audioWorkletRef.current = null;
      audioAccStartWallRef.current = 0;
      setAudioRecState('off');
      setAudioRecTarget(null);
      audioRecTargetRef.current = null;
      setAudioRecError(e instanceof Error ? e.message : String(e));
    }
  };

  return {
    audioAnchorBeatRef,
    audioCountdownRef,
    audioCtxRef,
    audioInDevice,
    audioInputs,
    audioLastStop,
    audioLatencyMs,
    audioLevels,
    audioRecError,
    audioRecLevel,
    audioRecSec,
    audioRecSrRef,
    audioRecStarting,
    audioRecState,
    audioRecStateRef,
    audioRecTarget,
    audioStreamRef,
    audioTimerRef,
    changeAudioInDevice,
    changeAudioLatency,
    changeRecGain,
    livePeaksCumRef,
    livePeaksMaxRef,
    livePeaksMinRef,
    livePeaksVersion,
    recGainDb,
    recNormalize,
    setAudioLastStop,
    setAudioLevels,
    setAudioRecError,
    stopAudioRecRef,
    toggleAudioRecFor,
    toggleRecNormalize,
  };
}
