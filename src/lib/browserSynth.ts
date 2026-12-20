/**
 * BrowserSynth — rendu audio via le backend + lecture dans le navigateur.
 *
 * Mode alternatif au MIDI live : le backend génère un fichier WAV complet
 * (via `/render-wav`), joué ensuite via l'API Web Audio.
 *
 * Les conversions de notes et l'URL backend sont importés depuis
 * lib/chordUtils.ts (partagé avec audioEngine.ts).
 */
import { ChordData, GrilleData } from '../types/chord';
import type { ReggaeVarsVals } from './reggaeVars';
import { backendUrl, chordToNoteNames } from './chordUtils';
import { computeSamplePhase, fitSampleToGrid, measureDurationSec, tempoMicrosPerBeat } from './sampleLoop';
import { estimatePositionSec, navStartAtBeats, wrapLoopPositionSec } from './navPosition';
import { clickModeForRenderer, renderEndpoint, type Renderer } from './renderMode';
import { planClips, planWindowClips, type EngineAudioClip } from './audioClip';
import { countInDurationSec, countInHits, type CountInKind } from './countIn';
import { interpolate, interpProgress, volumeGainEvents } from './automation';

export interface TrackCfg {
  channel: number;
  program?: number;
  volume?: number;
  mute?: boolean;
}

/** Instrument affecté à un canal pour le rendu WAV (SFZ/VST3/SF2). */
export interface RenderInstrument {
  engine: 'sfz' | 'vst3' | 'fluidsynth' | 'sf2';
  path: string;
}

/** Contexte des courbes de VOLUME pour un mixage HORS-LIGNE (exports WAV/MP3) :
 * document d'automation (clés canal MIDI, `a:<id>` piste audio, `master`),
 * tempo et carte de tempo pour convertir les beats en secondes. */
export interface AudioAutoContext {
  automation?: Record<string, any>;
  tempo?: number;
  map?: { beat: number; bpm: number }[];
}

/** Moteur global dérivé de la sélection : "sfz", "vst3" ou "sf2" si au
 * moins un instrument non-FluidSynth est choisi (SFZ prioritaire si
 * mélangé), sinon undefined → chemin FluidSynth (GM) historique. Chaque
 * canal garde son propre moteur dans `instruments` (le backend accepte
 * {engine, path}). */
export function deriveRenderEngine(
  instruments: Record<number, RenderInstrument>,
): 'sfz' | 'vst3' | 'sf2' | undefined {
  const entries = Object.values(instruments);
  if (entries.some(e => e.engine === 'sfz')) return 'sfz';
  if (entries.some(e => e.engine === 'vst3')) return 'vst3';
  if (entries.some(e => e.engine === 'sf2')) return 'sf2';
  return undefined;
}

export interface RenderOptions {
  tempo: number;
  /** CARTE DES TEMPI (`<TEMPO n>` multiples) : la dernière entrée de beat ≤
   *  position donne le tempo en vigueur. Vide = tempo unique. */
  tempo_map?: { beat: number; bpm: number }[];
  /** BUS MASTER : compresseur + limiteur appliqués au WAV final. */
  master?: { comp: boolean; limiter: boolean };
  /** Banque de son du rendu (chemin .sf2/.sf3) — celle du moteur live. */
  soundfont?: string;
  pattern?: string;
  groove?: 'ternaire' | 'binaire';
  walking?: boolean;
  /** 🎶 Extensions diatoniques 9e/6e des accords (voicings enrichis) — option
   *  COMMUTABLE : quand la tonalité est connue, les instruments d'accord
   *  ajoutent la 9e puis la 6e de la gamme. */
  diatonic_ext?: boolean;
  /** ⚖️ Accordage A=432 Hz (RPN Channel Fine Tuning appliqué au rendu). */
  use432?: boolean;
  sig?: string;
  tracks?: TrackCfg[];
  master_vol?: number;
  customNotes?: Array<{
    channel: number;
    start_time: number;
    pitch: number;
    duration: number;
    velocity: number;
  }>;
  /** Canaux en mode PianoRoll (même vides) — les autres jouent le mode classique. */
  customChannels?: number[];
  /** COURBES DE CONTRÔLE (pitch/volume) par canal — optionnel. */
  automation?: Record<string, unknown>;
  /** Intégrer le clic (métronome) au WAV rendu — synchro parfaite. */
  click_in_render?: boolean;
  /** RENDU SANS LECTURE : chauffe le cache (le Play/REC suivant démarre
   *  instantanément — supprime le « lapse » de rendu avant l'enregistrement). */
  prepareOnly?: boolean;
  /** Locator gauche (beats) — intervalle de boucle [L, R[ (repeat). */
  loopStart?: number;
  /** Locator droit (beats) — intervalle de boucle [L, R[ (repeat). */
  loopEnd?: number;
  /** Position de départ (beats) — la lecture démarre à cet endroit (ex.
   * locator gauche quand le repeat boucle un intervalle). */
  startAtBeats?: number;
  /** Moteur de rendu WAV : Interne (FluidSynth) ou Externe (périphérique
   * MIDI branché, enregistré via sa sortie audio — temps réel). */
  renderer?: Renderer;
  /** Moteur de rendu instruments libres : "fluidsynth" (défaut) | "sfz" |
   * "vst3" | "sf2". Actif seulement si un canal a un instrument non-GM. */
  engine?: 'fluidsynth' | 'sfz' | 'vst3' | 'sf2';
  /** Instruments par canal : { canal: { engine, path } } — le chemin est un
   * .sfz, un preset Surge .fxp, une SoundFont .sf2/.sf3 ou un .vst3.
   * Canal absent → FluidSynth (GM). */
  instruments?: Record<number, { engine: 'sfz' | 'vst3' | 'sf2' | 'fluidsynth'; path: string }>;
  /** STRUCTURE du morceau (balises de section + annotations `**`) avec leur
   * position en temps — le GÉNÉRATEUR y place ses transitions (fill de fin
   * de section, crash d'attaque, break…). Règle Eric 10/09/2026. */
  structure?: Array<{ beat: number; tag?: string; mark?: string }>;
  /** VARIABILITÉ du style reggae (densité d'ornements, fills, basse…) —
   * miroir de `reggae::ReggaeVars` côté serveur. Absent = défauts. */
  reggae?: ReggaeVarsVals;
  /** VARIABILITÉ du style SALSA — miroir de `salsa::SalsaVars`. */
  salsa?: ReggaeVarsVals;
  /** VARIABILITÉ du style JAZZ — miroir de `jazz::JazzVars`. */
  jazz?: ReggaeVarsVals;
  /** KIT DE BATTERIE PERSO (🥁) : nom du kit — la piste batterie (canal 9)
   * est alors rendue avec les échantillons du kit au lieu de FluidSynth. */
  kit?: string;
  /** KITS par canal (multi-kit par piste de percussion) — prioritaire sur `kit`. */
  kits?: Record<number, string>;
}

/** Configuration de la boucle sample (mode Navig) : un sample audio de
 * quelques mesures, joué en boucle par le NAVIGATEUR en parallèle du WAV
 * principal (même horloge Web Audio → synchro parfaite par construction).
 * `offsetMs` décale la phase en DIRECT pendant la lecture (vérification
 * à l'oreille, comme le décalage de la piste clic). */
export interface SampleLoopCfg {
  enabled: boolean;
  /** Nom du fichier sample (ex. « snap5_160.wav » dans ~/samples/drums/). */
  sample: string;
  /** Volume 0-100. */
  volume: number;
  /** Décalage de phase 0-200 ms. */
  offsetMs: number;
  /** Contexte de la grille (rempli par ChordApp à l'appel) : sert à calculer
   * la durée d'une mesure pour recadrer le sample sur la grille. */
  tempo?: number;
  beatsPerBar?: number;
}

/**
 * Synthétiseur audio navigateur — utilise le backend pour le rendu WAV
 * et l'API Web Audio pour la lecture.
 */
export class BrowserSynth {
  private audioCtx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private _playing = false;
  /** Courbes de VOLUME des pistes audio (volume de piste), + tempo/carte. */
  private _audioAuto: Record<string, any> = {};
  private _audioAutoTempo = 120;
  private _audioAutoMap: { beat: number; bpm: number }[] = [];
  /** Annulation des RENDUS en attente (STOP = arrêt complet, Eric 23/11).
   *  SÉPARÉS : `stop()` ne doit PAS annuler le pré-remplissage des notes,
   *  sinon le play-along (et l'enregistrement) ne démarre plus (régression
   *  constatée 03/12 : « chordzic n'enregistre plus les pistes audio »). */
  private _playCtrl: AbortController | null = null;
  private _notesCtrl: AbortController | null = null;
  /** Résout la promesse de fin de lecture du mode séparé (au Stop). */
  private _navPlayResolver: (() => void) | null = null;
  private _buffer: AudioBuffer | null = null;
  /** Buffer de LECTURE tronqué à loopEnd quand le repeat [L, R[ est actif :
   * le premier passage du loop Web Audio doit s'arrêter à R (pas à la fin du
   * morceau) — sinon la partie [R, fin] se joue une fois et le son ne
   * correspond pas à la tête de lecture (bug « repeat » mode Navig).
   * null = pas d'intervalle ou R = fin du buffer. */
  private _loopBuffer: AudioBuffer | null = null;
  /** Dernier WAV brut reçu du backend (extraction par l'utilisateur). */
  private _lastWavBlob: Blob | null = null;
  private ctxTimeAtStart = 0;
  private _loopTimer: ReturnType<typeof setTimeout> | null = null;
  private sources: AudioBufferSourceNode[] = [];
  /** Intervalle de boucle (locators) en SECONDES — appliqué aux sources Web
   * Audio locales quand loop=true (mode « Dans le rendu ») et au wrap de
   * position. 0 = pas d'intervalle (boucle complète). */
  private _loopStartSec = 0;
  private _loopEndSec = 0;
  /** Boucle sample (mode Navig) : config + objets Web Audio dédiés. */
  private _sampleLoop: SampleLoopCfg | null = null;
  private _sampleBuffer: AudioBuffer | null = null;
  /** Nom du sample actuellement en cache (pour recharger quand on change). */
  private _lastSampleName: string | null = null;
  private _sampleSource: AudioBufferSourceNode | null = null;
  private _sampleGain: GainNode | null = null;
  /** Sample RECADRÉ sur la grille (coupé ou complété par du silence) — c'est
   * CE buffer qui est bouclé, pour que chaque période soit un multiple exact
   * de la mesure et que le sample ne dérive jamais du métronome.
   * Cache clé par (nom du sample, période cible, sampleRate). */
  private _alignedSample: { name: string; periodSec: number; sampleRate: number; buffer: AudioBuffer } | null = null;
  /** Génération de la config boucle : incrémentée à CHAQUE setSampleLoop.
   * Un _syncSampleLoop lancé avec une ancienne génération abandonne après
   * son await (fetch) — un changement de config plus récent a gagné. */
  private _sampleLoopGen = 0;
  /** Clips des pistes AUDIO (enregistrements d'instrument) — joués par le
   * navigateur en parallèle du rendu, sur la MÊME horloge Web Audio que la
   * boucle sample (synchro échantillon-précise par construction). Chaque
   * clip est positionné en SECONDES sur la timeline du morceau.
   * Voir setAudioClips / _syncAudioClips / _watchClips. */
  /** Timer de relance des clips à chaque cycle de boucle (lecture MIDI). */
  private _clipLoopTimer: number | null = null;
  private _audioClips: {
    id: string;
    trackId: string;
    compressor?: import('./audioClip').AudioCompressorCfg;
    /** Panoramique de la piste (−1..+1). */
    pan: number;
    buffer: AudioBuffer;
    startSec: number;
    /** Début de la fenêtre dans le buffer (secondes) — clip édité (trim). */
    srcStartSec: number;
    /** Durée audible du bloc (secondes). */
    durationSec: number;
    volume: number;
  }[] = [];
  /** Groupes audio actifs par PISTE (reconstruits à chaque synchronisation) :
   * un gain (volume piste) + un analyseur (vumètre de lecture réel). */
  private _clipTracks: {
    trackId: string;
    gain: GainNode;
    analyser: AnalyserNode;
    srcs: AudioBufferSourceNode[];
  }[] = [];
  /** Watchdog de resynchronisation des clips au WRAP de la boucle (la tête
   * repart en arrière → nouvelle passe → les clips sont re-planifiés). */
  private _clipWatch: ReturnType<typeof setInterval> | null = null;
  private _clipLastPos = 0;
  /** Mode SÉPARÉ (lecture serveur, double canaux) : pas de buffer local —
   * la position de la tête de lecture est ESTIMÉE (horloge locale) car le
   * navigateur ne joue aucun son. start = performance.now() au lancement,
   * durée = duration_sec restant renvoyé par /navig-play. */
  private _sepActive = false;
  private _sepStartMs = 0;
  /** Durée TOTALE du morceau (référentiel absolu pour la tête de lecture :
   * la position absolue doit être comparée/modulée contre la durée totale,
   * PAS la durée restante après un scrub — sinon raw % restant ≈ 0 → la
   * tête « retourne au début » alors que l'audio joue au bon endroit). */
  private _sepTotalSec = 0;
  /** Dernier body envoyé à /navig-play (pour relancer depuis une position). */
  private _lastNavBody: Record<string, unknown> | null = null;
  private _lastNavTempo = 120;
  /** Un rendu séparé (serveur) a déjà réussi : l'extraction WAV peut
   * récupérer le fichier du serveur (GET /navig-last-wav) même après
   * l'arrêt de la lecture — le navigateur n'a pas de buffer local. */
  private _sepRendered = false;
  /** Génération des scrubs séparés : seul le DERNIER clic gagne (un scrub
   * plus lent qui répond après un plus récent n'écrase pas sa position). */
  private _seekGen = 0;

  get isPlaying() { return this._playing; }

  /** Configure la boucle sample. Pendant la lecture, un changement (offset,
   * volume, sample, toggle) est appliqué IMMÉDIATEMENT : la boucle est
   * recalculée à la bonne phase — vérification en direct à l'oreille.
   * À l'arrêt, le sample est PRÉ-CHARGÉ en arrière-plan (cache chaud) : le
   * premier Play part sans latence de fetch → le sample démarre calé. */
  setSampleLoop(cfg: SampleLoopCfg | null) {
    this._sampleLoop = cfg;
    this._sampleLoopGen++; // invalide tout _syncSampleLoop en cours
    if (cfg && cfg.enabled && cfg.sample) {
      if (this._playing) {
        this._syncSampleLoop();
        this._syncAudioClips();
      } else {
        this._preloadSample(cfg.sample);
      }
    } else {
      this._stopSampleLoop();
    }
  }

  /** Configure les clips des pistes audio (mode Navig). En lecture, le
   * changement est appliqué IMMÉDIATEMENT (resynchronisation sur la position
   * courante) ; à l'arrêt, les clips sont simplement mémorisés pour le
   * prochain Play. Passer [] retire toutes les pistes audio. */
  /** Charge les clips SANS resynchroniser : aucun effet de bord sur la
   *  lecture en cours (utilisé par la lecture MIDI). */
  setAudioClipsQuiet(clips: EngineAudioClip[]): void {
    this._audioClips = clips.map(c => ({ ...c }));
  }

  setAudioClips(clips: EngineAudioClip[]) {
    this._audioClips = clips.map(c => ({
      id: c.id,
      trackId: c.trackId,
      compressor: c.compressor,
      pan: c.pan,
      buffer: c.buffer,
      startSec: c.startSec,
      srcStartSec: c.srcStartSec,
      durationSec: c.durationSec,
      volume: c.volume,
    }));
    if (this._playing) {
      this._syncAudioClips();
    } else {
      this._stopAudioClips();
    }
  }

  /** Fin de la passe de lecture courante (secondes) : locator R si le repeat
   * [L, R[ est actif, sinon la durée du buffer de lecture (tronqué à R) ou
   * la durée totale du mode séparé. 0 = pas de passe connue. */
  private _passEndSec(): number {
    if (this._loopEndSec > this._loopStartSec) return this._loopEndSec;
    const dur = this.getDuration();
    return dur > 0 ? dur : 0;
  }

  /** La lecture boucle-t-elle (wrap possible) ? Boucle complète du buffer ou
   * repeat [L, R[ en mode local ; le mode séparé boucle toujours (position
   * modulo durée totale). */
  private _isLooping(): boolean {
    return !!this.source?.loop || this._sepActive;
  }

  /** Arrête les sources des clips audio (sans toucher au WAV ni au sample). */
  private _stopAudioClips() {
    if (this._clipWatch) {
      clearInterval(this._clipWatch);
      this._clipWatch = null;
    }
    for (const g of this._clipTracks) {
      for (const src of g.srcs) {
        try { src.stop(); } catch { /* déjà terminée */ }
        try { src.disconnect(); } catch { /* ignore */ }
      }
      try { g.analyser.disconnect(); } catch { /* ignore */ }
      try { g.gain.disconnect(); } catch { /* ignore */ }
    }
    this._clipTracks = [];
  }

  /** Niveaux de lecture RÉELS par piste audio (0..1, RMS de l'analyseur) —
   * lu par l'UI ~10×/s pour les vumètres du mixeur/lanes. Vide si aucune
   * piste audio ne joue. */
  getClipLevels(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const g of this._clipTracks) {
      try {
        const buf = new Uint8Array(g.analyser.fftSize);
        g.analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / Math.max(1, buf.length));
        out[g.trackId] = Math.min(1, rms * 4);
      } catch { /* analyseur indisponible */ }
    }
    return out;
  }

  /** (Re)synchronise les clips audio sur la position courante — appelé à
   * chaque (re)création de la source WAV (play, reprise, scrub) et à chaque
   * changement de pistes en lecture. Planifie chaque clip audible dans la
   * passe [position, fin de passe[ sur l'horloge Web Audio : un clip déjà
   * commencé est rejoint (offset), un clip qui chevauche la fin de passe est
   * tronqué (règle locators stricte). Quand la lecture boucle, un watchdog
   * re-planifie les clips à chaque wrap (nouvelle passe). */
  /** Démarre les clips audio à une POSITION donnée (secondes), sans altérer
   *  l'état de lecture. `loop` (optionnel) relance les clips à chaque cycle. */
  startAudioClipsAt(offsetSec: number, loop?: { atSec: number; everySec: number }): void {
    this._startClipsAt(offsetSec);
    if (this._clipLoopTimer !== null) { clearInterval(this._clipLoopTimer); this._clipLoopTimer = null; }
    if (loop && loop.everySec > 0.05) {
      this._clipLoopTimer = window.setInterval(() => { this._startClipsAt(loop.atSec); }, loop.everySec * 1000);
    }
  }

  /** Arrête les clips (et le cas échéant la relance de boucle). */
  stopAudioClipsNow(): void {
    if (this._clipLoopTimer !== null) { clearInterval(this._clipLoopTimer); this._clipLoopTimer = null; }
    this._stopAudioClips();
  }

  /** Cœur : démarre les clips à `offsetSec` avec sauvegarde/restauration de
   *  l'état de lecture (aucune régression sur le mode WAV). */
  private _startClipsAt(offsetSec: number): void {
    if (!this.audioCtx || this._audioClips.length === 0) return;
    const saved = {
      playing: this._playing, sepActive: this._sepActive, sepRendered: this._sepRendered,
      sepStartMs: this._sepStartMs, sepTotalSec: this._sepTotalSec,
    };
    this._playing = true; this._sepActive = true; this._sepRendered = true;
    this._sepTotalSec = this._passEndSec() || saved.sepTotalSec;
    this._sepStartMs = performance.now() - Math.max(0, offsetSec) * 1000;
    this._syncAudioClips();
    this._playing = saved.playing; this._sepActive = saved.sepActive;
    this._sepRendered = saved.sepRendered; this._sepStartMs = saved.sepStartMs;
    this._sepTotalSec = saved.sepTotalSec;
  }

  private _syncAudioClips() {
    const ctx = this.audioCtx;
    if (!this._playing || !ctx) {
      this._stopAudioClips();
      return;
    }
    const passEnd = this._passEndSec();
    if (!(passEnd > 0) || this._audioClips.length === 0) {
      this._stopAudioClips();
      return;
    }
    this._stopAudioClips();
    const pos = this.getPosition(); // position WRAPPÉE (comme la boucle sample)
    const plays = planClips(
      this._audioClips.map(c => ({
        id: c.id,
        startSec: c.startSec,
        durationSec: c.durationSec,
      })),
      pos,
      passEnd,
    );
    // Groupes par piste : gain (volume piste) + analyseur (vumètre réel).
    const groups = new Map<string, { gain: GainNode; analyser: AnalyserNode }>();
    const getGroup = (trackId: string) => {
      let g = groups.get(trackId);
      if (!g) {
        const gain = ctx.createGain();
        gain.gain.value = 1;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.4;
        // Pan potentiomètre de la piste (le 1er clip porte la config) : le
        // signal passe gain → comp → PAN → analyseur → sortie.
        const panner = ctx.createStereoPanner();
        const first = this._audioClips.find(c => c.trackId === trackId);
        panner.pan.value = first?.pan ?? 0;
        // Compresseur/limiteur de piste (insert du mixeur) : gain → comp →
        // pan → analyseur → sortie. Le premier clip de la piste porte la config.
        const comp = first?.compressor;
        if (comp && comp.enabled) {
          const dc = ctx.createDynamicsCompressor();
          dc.threshold.value = comp.threshold;
          dc.knee.value = 0;
          dc.ratio.value = comp.ratio;
          dc.attack.value = 0.003;
          dc.release.value = 0.25;
          gain.connect(dc);
          dc.connect(panner);
        } else {
          gain.connect(panner);
        }
        panner.connect(analyser);
        analyser.connect(ctx.destination);
        // AUTOMATION de VOLUME de la piste (courbe « volume de piste ») :
        // rampes programmées depuis le début du morceau, décalées au départ.
        const curve = this._audioAuto[`a:${trackId}`]?.volume;
        if (curve?.enabled && Array.isArray(curve.points) && curve.points.length) {
          const t0 = ctx.currentTime;
          const startBeat = this._secToBeat(pos || 0);
          gain.gain.cancelScheduledValues(t0);
          gain.gain.setValueAtTime(Math.max(0, Math.min(1, this._curveVal(curve.points, startBeat) / 127)), t0);
          // Formes d'interpolation : on ajoute des points intermédiaires pour
          // les segments non linéaires (S, concave, convexe, palier).
          const pts = [...curve.points].sort((a, b) => a.beat - b.beat);
          const sched: Array<{ beat: number; value: number }> = [];
          for (let i = 0; i < pts.length; i++) {
            const a = pts[i];
            sched.push(a);
            const b = pts[i + 1];
            const shape = (a as { interp?: string }).interp;
            if (!b || !shape || shape === 'linear' || !(b.beat > a.beat)) continue;
            for (let k = 1; k < 24; k++) {
              const u = k / 24;
              sched.push({
                beat: a.beat + (b.beat - a.beat) * u,
                value: a.value + (b.value - a.value) * interpProgress(u, shape as never),
              });
            }
          }
          for (const pt of sched) {
            const t = t0 + (this._beatToSec(pt.beat) - (pos || 0));
            if (t > t0 + 0.005) {
              gain.gain.linearRampToValueAtTime(Math.max(0, Math.min(1, pt.value / 127)), t);
            }
          }
        }
        g = { gain, analyser };
        groups.set(trackId, g);
      }
      return g;
    };
    for (const p of plays) {
      const clip = this._audioClips.find(c => c.id === p.id);
      if (!clip) continue;
      try {
        const group = getGroup(clip.trackId);
        const autoVol = this._audioAuto[`a:${clip.trackId}`]?.volume;
        const hasAuto = !!(autoVol?.enabled && autoVol.points?.length);
        if (!hasAuto) group.gain.gain.value = Math.max(0, Math.min(100, clip.volume)) / 100;
        const src = ctx.createBufferSource();
        src.buffer = clip.buffer;
        src.connect(group.gain);
        const startAt = ctx.currentTime + p.delaySec;
        // Fenêtre du clip (trim) + offset de reprise dans la passe.
        src.start(startAt, clip.srcStartSec + p.offsetSec);
        // Durée audible bornée (fenêtre + troncature locators) : coupe.
        const stopAt = startAt + p.durationSec;
        if (stopAt > ctx.currentTime + 0.005) src.stop(stopAt);
        const track = this._clipTracks.find(t => t.trackId === clip.trackId);
        if (track) {
          track.srcs.push(src);
        } else {
          this._clipTracks.push({ trackId: clip.trackId, gain: group.gain, analyser: group.analyser, srcs: [src] });
        }
      } catch { /* clip illisible → ignoré */ }
    }
    // Watchdog de wrap uniquement si la lecture boucle (sinon passe unique).
    if (this._isLooping()) this._watchClips();
  }

  /** Watchdog (150 ms) : quand la position WRAPPÉE repart en arrière (wrap
   * de boucle complète ou de repeat [L, R[), les clips sont re-planifiés
   * pour la nouvelle passe — les pistes audio « bouclent avec l'arrangement ».
   * Une passe linéaire (sans boucle) n'a pas besoin de watchdog. */
  private _watchClips() {
    if (this._clipWatch) return; // déjà actif
    this._clipLastPos = this.getPosition();
    this._clipWatch = setInterval(() => {
      if (!this._playing || !this.audioCtx) {
        this._stopAudioClips();
        return;
      }
      if (!this._isLooping()) {
        this._stopAudioClips();
        return;
      }
      const pos = this.getPosition();
      if (pos < this._clipLastPos - 0.5) {
        // Wrap détecté → nouvelle passe : re-planifier les clips.
        this._syncAudioClips();
        return;
      }
      this._clipLastPos = pos;
    }, 150);
  }

  /** Charge le sample en cache sans le jouer (premier Play sans latence). */
  private _preloadSample(name: string) {
    if (this._sampleBuffer && this._lastSampleName === name) return; // déjà chaud
    void (async () => {
      const buf = await this._loadSample(name);
      if (buf) {
        this._sampleBuffer = buf;
        this._lastSampleName = name;
      }
    })();
  }

  /** Charge (et met en cache) le fichier sample depuis le backend. */
  private async _loadSample(name: string): Promise<AudioBuffer | null> {
    try {
      const resp = await fetch(`${backendUrl()}/sample-file/${encodeURIComponent(name)}`);
      if (!resp.ok) return null;
      const data = await resp.arrayBuffer();
      const ctx = await this.getContext();
      return await ctx.decodeAudioData(data);
    } catch {
      return null;
    }
  }

  /** Arrête la source de la boucle sample (sans toucher au WAV principal). */
  private _stopSampleLoop() {
    if (this._sampleSource) {
      try { this._sampleSource.stop(); } catch {}
      this._sampleSource.disconnect();
      this._sampleSource = null;
    }
    if (this._sampleGain) {
      this._sampleGain.disconnect();
      this._sampleGain = null;
    }
  }

  /** (Re)synchronise la boucle sample sur la position courante du morceau.
   * Appelé après chaque (re)création de la source WAV (play, reprise, scrub)
   * et à chaque changement de config pendant la lecture. La phase jouée est
   * `position_du_morceau + offset` (modulo la période de boucle, brute ou
   * recadrée) → l'offset décale la boucle en direct, exactement comme le
   * décalage du clic. */
  private _syncSampleLoop() {
    const cfg = this._sampleLoop;
    const ctx = this.audioCtx;
    // En mode SÉPARÉ, la lecture principale est SERVEUR (double canaux) mais
    // le sample, lui, reste joué par le NAVIGATEUR (Web Audio) : il sort sur
    // le même device via PipeWire (même horloge matérielle) et sa phase est
    // alignée sur la position ESTIMÉE (performance.now). C'est le
    // comportement historique de la boucle sample — ne pas le couper.
    if (!cfg || !cfg.enabled || !cfg.sample || !ctx || !this._playing) {
      this._stopSampleLoop();
      return;
    }
    const gen = this._sampleLoopGen; // config capturée pour ce cycle
    // Contrainte de boucle : nombre de mesures de la boucle de LECTURE (N).
    // La période recadrée du sample doit DIVISER N × mesure → au wrap global
    // (fin → début, mode loop / repeat [L, R[), le sample revient pile à sa
    // phase initiale, calé au 1 de la 1re mesure, SANS déphasage cumulatif.
    const loopMeasures = this._sampleLoopMeasures(cfg);
    // Garde : pas de source active (mode arrêté) → rien à synchroniser.
    const raw = this.getPositionRaw();
    if (raw < 0) return;
    void (async () => {
      // Cache INVALIDÉ si le sample change (sinon l'ancien buffer resservait)
      if (!this._sampleBuffer || this._lastSampleName !== cfg.sample) {
        try {
          this._sampleBuffer = await this._loadSample(cfg.sample);
        } catch (e) {
        }
        this._lastSampleName = cfg.sample;
      }
      // Abandonner si la config a changé pendant le fetch (un cycle plus
      // récent est en cours — il créera sa propre source) ou si la lecture
      // s'est arrêtée entre-temps.
      if (gen !== this._sampleLoopGen || !this._playing) return;
      const buf = this._sampleBuffer;
      if (!buf) return;
      // Recadrage sur la grille : la période de boucle est un multiple ENTIER
      // de la mesure (coupe si le sample est trop long, silence si trop court)
      // et DIVISE la durée de la boucle de lecture (loopMeasures) → le sample
      // ne dérive JAMAIS du métronome, même sur 100 mesures, et reste calé
      // au 1 de la 1re mesure à CHAQUE répétition du morceau.
      const aligned = this._getAlignedSample(cfg, buf, ctx, loopMeasures);
      // ⚠️ Position RE-CAPTURÉE après le chargement du sample : le fetch +
      // décodage peuvent prendre 100-300 ms — utiliser la position d'avant
      // démarrait le sample en RETARD (décalage faux au premier Play, qui
      // disparaissait après un Stop/Play une fois le cache chaud).
      // getPosition() (WRAPPÉE) et non getPositionRaw() : quand le morceau
      // boucle (loopOn / repeat [L, R[), la tête saute — la phase du sample
      // doit suivre la position RÉELLE, pas la position linéaire.
      const rawNow = this.getPositionRaw();
      if (rawNow < 0) return; // source partie pendant le fetch → abandon
      const posNow = this.getPosition();
      // Phase cible : position du morceau + offset (modulo la période recadrée)
      const startPos = computeSamplePhase(posNow, cfg.offsetMs, aligned.duration);
      this._stopSampleLoop();
      const gain = ctx.createGain();
      gain.gain.value = cfg.volume / 100;
      gain.connect(ctx.destination);
      const src = ctx.createBufferSource();
      src.buffer = aligned;
      src.loop = true;
      src.connect(gain);
      src.start(0, startPos);
      this._sampleSource = src;
      this._sampleGain = gain;
    })();
  }

  /** Nombre de mesures (N) de la boucle de LECTURE courante — la contrainte
   * que la période du sample doit DIVISER pour rester calé au 1 de la 1re
   * mesure à chaque wrap. `undefined` = lecture linéaire sans boucle (le
   * sample s'arrête avec le morceau — aucune contrainte).
   *  - repeat [L, R[ actif → (R − L) / mesure ;
   *  - boucle complète (mode mixé, source.loop) → durée du buffer PRINCIPAL
   *    (complet, pas le buffer de lecture tronqué) / mesure ;
   *  - mode SÉPARÉ (lecture serveur, la tête wrappe modulo la durée totale)
   *    → durée totale renvoyée par /navig-play / mesure. */
  private _sampleLoopMeasures(cfg: SampleLoopCfg): number | undefined {
    if (!cfg.tempo || !cfg.beatsPerBar) return undefined;
    const measureSec = measureDurationSec(cfg.tempo, cfg.beatsPerBar);
    if (!(measureSec > 0)) return undefined;
    if (this._loopEndSec > this._loopStartSec) {
      const n = (this._loopEndSec - this._loopStartSec) / measureSec;
      return n >= 1 ? n : undefined;
    }
    if (this.source && this.source.loop) {
      const dur = this._buffer?.duration;
      return dur && dur > 0 ? dur / measureSec : undefined;
    }
    if (this._sepActive) {
      return this._sepTotalSec > 0 ? this._sepTotalSec / measureSec : undefined;
    }
    return undefined;
  }

  /** Buffer sample RECADRÉ sur la grille (cache par nom + période).
   * La période cible dépend du tempo et de la signature courants : si le
   * contexte (tempo/sig) manque, le sample brut est utilisé tel quel.
   * `loopMeasures` : contrainte de la boucle de lecture (voir
   * `_sampleLoopMeasures`) — quand fournie, la période DIVISE la durée de la
   * boucle (le wrap global retrouve le sample à sa phase initiale). */
  private _getAlignedSample(
    cfg: SampleLoopCfg,
    buf: AudioBuffer,
    ctx: BaseAudioContext,
    loopMeasures?: number,
  ): AudioBuffer {
    if (!cfg.tempo || !cfg.beatsPerBar) return buf; // contexte inconnu → brut
    const measureSec = measureDurationSec(cfg.tempo, cfg.beatsPerBar);
    const fit = fitSampleToGrid(buf.duration, measureSec, loopMeasures);
    if (fit.mode === 'exact') return buf; // déjà parfait → pas de recopie
    if (
      this._alignedSample &&
      this._alignedSample.name === cfg.sample &&
      this._alignedSample.sampleRate === ctx.sampleRate &&
      Math.abs(this._alignedSample.periodSec - fit.periodSec) < 1e-9
    ) {
      return this._alignedSample.buffer; // cache valide
    }
    this._alignedSample = {
      name: cfg.sample,
      periodSec: fit.periodSec,
      sampleRate: ctx.sampleRate,
      buffer: buildAlignedBuffer(ctx, buf, fit.periodSec),
    };
    return this._alignedSample.buffer;
  }

  setVolume(_v: number) {
    // Le volume est géré par le rendu backend (master_vol)
  }

  /** Configure l'intervalle de boucle (locators, en secondes) : appliqué
   * aux sources Web Audio locales (loopStart/loopEnd) et au wrap de position.
   * 0/0 = pas d'intervalle (boucle complète du buffer). */
  setLoopInterval(startSec: number, endSec: number): void {
    this._loopStartSec = Math.max(0, startSec);
    this._loopEndSec = endSec > this._loopStartSec ? endSec : 0;
    // Buffer de lecture tronqué à R (si besoin) — voir _rebuildLoopBuffer.
    this._rebuildLoopBuffer();
    // Applique immédiatement si une source en boucle tourne déjà
    if (this.source && this.source.loop && this._buffer) {
      this.source.loopStart = this._loopStartSec;
      this.source.loopEnd = this._loopEndSec > 0
        ? Math.min(this._loopEndSec, this.source.buffer?.duration ?? this._buffer.duration)
        : this._buffer.duration;
    }
    // La boucle de lecture a changé (N mesures) → la contrainte de période
    // du sample change aussi : resynchroniser la boucle sample pour que sa
    // période DIVISE toujours la durée de la boucle (wrap sans déphasage).
    if (this._sampleLoop && this._sampleLoop.enabled && this._sampleLoop.sample && this._playing) {
      this._syncSampleLoop();
      this._syncAudioClips();
    }
  }

  /** Reconstruit le buffer de LECTURE tronqué à loopEnd : le premier passage
   * d'une source en boucle [L, R[ doit s'arrêter à R — sinon Web Audio joue
   * jusqu'à la fin du buffer complet et le repeat semble « ne pas boucler »
   * (la partie après R se joue une fois, incohérente avec la tête de lecture
   * qui wrappe déjà à R). Appelé quand l'intervalle change et après chaque
   * rendu (le buffer n'existe qu'après le décodage). */
  private _rebuildLoopBuffer(): void {
    this._loopBuffer = null;
    if (!this._buffer || !(this._loopEndSec > this._loopStartSec)) return;
    const end = Math.min(this._loopEndSec, this._buffer.duration);
    if (end >= this._buffer.duration - 0.02) return; // R = fin du buffer : rien à couper
    try {
      const src = this._buffer;
      const ctx = this.audioCtx;
      if (!ctx) return;
      const cut = ctx.createBuffer(
        src.numberOfChannels,
        Math.max(1, Math.floor(end * ctx.sampleRate)),
        ctx.sampleRate,
      );
      for (let ch = 0; ch < src.numberOfChannels; ch++) {
        cut.copyToChannel(src.getChannelData(ch).subarray(0, cut.length), ch);
      }
      this._loopBuffer = cut;
    } catch { /* silencieux : on jouera le buffer complet */ }
  }

  /** Buffer effectif pour la lecture : tronqué à R si le repeat est actif. */
  private _playBuffer(): AudioBuffer | null {
    return this._loopBuffer ?? this._buffer;
  }

  /** Retourne ou crée le AudioContext (et le resume si suspendu). */
  /** Contexte audio de LECTURE (créé au besoin) — PARTAGÉ avec les autres
   *  moteurs (ex. le sampler de batterie) pour garantir la MÊME sortie audio et
   *  la MÊME horloge que le morceau joué (sinon un 2ᵉ contexte peut sortir sur
   *  une autre sortie : « les notes partent mais on ne les entend pas »). */
  ensureAudioContext(): AudioContext {
    if (!this.audioCtx) this.audioCtx = new AudioContext();
    const ctx = this.audioCtx as AudioContext & { resume?: () => Promise<void> };
    if (ctx.state === 'suspended') void ctx.resume?.();
    return this.audioCtx;
  }

  private async getContext(): Promise<AudioContext> {
    if (!this.audioCtx) {
      this.audioCtx = new AudioContext();
    }
    if (this.audioCtx.state === 'suspended') {
      try { await this.audioCtx.resume(); } catch (e) { console.warn('🔊 resume failed:', e); }
    }
    return this.audioCtx;
  }

  /** Joue un aperçu d'un seul accord (boucle). */
  async playChordPreview(chord: ChordData, tempo: number, opts?: RenderOptions, measures = 4): Promise<void> {
    const notes = chordToNoteNames(chord);
    const bars = Math.max(1, Math.round(measures));
    await this._playSequence(
      Array.from({ length: bars }, () => ({ notes, beats: 4.0 })),
      tempo, true, opts,
    );
  }

  /** Joue une grille complète, avec ou sans boucle. */
  async playGrille(grille: GrilleData, tempo: number, loop?: boolean, opts?: RenderOptions): Promise<void> {
    const sequence = grille.chords.map(c => ({
      notes: chordToNoteNames(c), beats: 4.0 / c.time,
    }));
    await this._playSequence(sequence, tempo, loop || false, opts);
  }

  /** CHAUFFE LE CACHE sans jouer : rendu + décodage du WAV gardés en mémoire.
   *  Le démarrage suivant (Play, play-along d'un REC) est alors instantané —
   *  c'est ce qui supprime le « lapse » de rendu avant un enregistrement. */
  async prepareGrille(grille: GrilleData, tempo: number, loop?: boolean, opts?: RenderOptions): Promise<void> {
    const sequence = grille.chords.map(c => ({
      notes: chordToNoteNames(c), beats: 4.0 / c.time,
    }));
    await this._playSequence(sequence, tempo, loop || false, { ...(opts ?? { tempo }), prepareOnly: true });
  }

  /** 1. Appelle /render-wav → 2. décode → 3. joue. */
  private async _playSequence(
    sequence: { notes: string[]; beats: number }[],
    tempo: number, doLoop: boolean, opts?: RenderOptions,
  ): Promise<void> {
    const body: Record<string, unknown> = { sequence, tempo, loop_enabled: doLoop };
    if (opts?.prepareOnly) body.prepare_only = true;
    if (opts) {
      if (opts.tempo_map && opts.tempo_map.length > 0) body.tempo_map = opts.tempo_map;
      if (opts.pattern) body.pattern = opts.pattern;
      if (opts.groove) body.groove = opts.groove;
      if (opts.reggae) body.reggae = opts.reggae;
      if (opts.salsa) body.salsa = opts.salsa;
      if (opts.jazz) body.jazz = opts.jazz;
      if (opts.kit) body.kit = opts.kit;
      if (opts.kits) body.kits = opts.kits;
      if (opts.walking !== undefined) body.walking = opts.walking;
      if (opts.diatonic_ext !== undefined) body.diatonic_ext = opts.diatonic_ext;
      if (opts.use432 !== undefined) body.use432 = opts.use432;
      if (opts.sig) body.sig = opts.sig;
      if (opts.tracks) body.tracks = opts.tracks;
      if (opts.structure && opts.structure.length > 0) body.structure = opts.structure;
      if (opts.master_vol !== undefined) body.master_vol = opts.master_vol;
      if (opts.automation && Object.keys(opts.automation).length > 0) body.automation = opts.automation;
      if (opts.customNotes && opts.customNotes.length > 0) {
        body.custom_notes = opts.customNotes;
      }
      if (opts.customChannels && opts.customChannels.length > 0) {
        body.custom_channels = opts.customChannels;
      }
      // Intervalle de boucle (locators) : le serveur boucle [L, R[ au lieu
      // du morceau complet quand loop_enabled.
      if (opts.loopEnd !== undefined && opts.loopStart !== undefined && opts.loopEnd > opts.loopStart) {
        body.loop_start = opts.loopStart;
        body.loop_end = opts.loopEnd;
      }
      // Départ décalé (locator gauche) : navig-play démarre à cet offset.
      if (opts.startAtBeats !== undefined && opts.startAtBeats > 0) {
        body.start_at = opts.startAtBeats;
      }
      // Moteur de rendu (Interne FluidSynth / Externe périphérique MIDI)
      if (opts.renderer) body.renderer = opts.renderer;
      // Moteur instruments libres (SFZ/VST3) : engine global + instruments
      // par canal ({canal: {engine, path}}).
      if (opts.engine) body.engine = opts.engine;
      if (opts.instruments && Object.keys(opts.instruments).length > 0) {
        body.instruments = opts.instruments;
      }
    }
    // Config du clic (source de vérité : le serveur) — mode Navig
    await this._applyClickConfig(body);
    await this._renderAndPlay(body, doLoop);
  }

  /** Joue un rendu WAV personnalisé : uniquement les notes PianoRoll d'un canal
   * (tous les canaux passés en mode custom, les autres vides → seuls les notes
   * fournies sont rendues). */
  async playPianoRollChannel(
    customNotes: NonNullable<RenderOptions['customNotes']>,
    customChannels: number[],
    tempo: number,
    opts?: RenderOptions,
  ): Promise<void> {
    const body: Record<string, unknown> = {
      sequence: [], tempo,
      custom_notes: customNotes,
      custom_channels: customChannels,
    };
    if (opts) {
      if (opts.pattern) body.pattern = opts.pattern;
      if (opts.groove) body.groove = opts.groove;
      if (opts.reggae) body.reggae = opts.reggae;
      if (opts.salsa) body.salsa = opts.salsa;
      if (opts.jazz) body.jazz = opts.jazz;
      if (opts.kit) body.kit = opts.kit;
      if (opts.kits) body.kits = opts.kits;
      if (opts.walking !== undefined) body.walking = opts.walking;
      if (opts.diatonic_ext !== undefined) body.diatonic_ext = opts.diatonic_ext;
      if (opts.use432 !== undefined) body.use432 = opts.use432;
      if (opts.sig) body.sig = opts.sig;
      if (opts.tracks) body.tracks = opts.tracks;
      if (opts.structure && opts.structure.length > 0) body.structure = opts.structure;
      if (opts.master_vol !== undefined) body.master_vol = opts.master_vol;
      if (opts.automation && Object.keys(opts.automation).length > 0) body.automation = opts.automation;
    }
    // Config du clic (source de vérité : le serveur) — mode Navig
    await this._applyClickConfig(body);
    await this._renderAndPlay(body, false);
  }

  /** Applique la config du clic côté serveur à la requête de rendu :
   * - sortie dédiée choisie (et pas de mix) → clic SÉPARÉ (2 WAV, réponse JSON)
   * - sinon « Dans le rendu » → clic MIXÉ (synchro parfaite) */
  private async _applyClickConfig(body: Record<string, unknown>): Promise<void> {
    try {
      const cfg = await (await fetch(`${backendUrl()}/click`)).json();
      const renderer = body.renderer === 'external' ? 'external' : 'internal';
      const mode = clickModeForRenderer(renderer, {
        out_device: cfg.out_device,
        in_render: cfg.in_render,
      });
      if (mode.click_separate !== undefined) body.click_separate = mode.click_separate;
      if (mode.click_in_render !== undefined) body.click_in_render = mode.click_in_render;
    } catch { /* pas de clic */ }
  }

  /** Appelle /render-wav puis décode et joue le buffer. Si le clic est en
   * mode SÉPARÉ (sortie dédiée) : délègue au serveur (/navig-play) qui joue
   * main (canaux 1-2) + clic (canaux 3-4) sur l'appareil multicanal → une
   * seule horloge, synchro échantillon-parfaite entre les deux sorties. */
  private async _renderAndPlay(body: Record<string, unknown>, doLoop: boolean): Promise<void> {
    // Préparation (prepare_only) : on ne joue JAMAIS ici (ni local ni serveur).
    const prepare = body.prepare_only === true;
    // Mode séparé : le SERVEUR joue tout (double canaux).
    if (body.click_separate) {
      if (prepare) { this._playing = false; return; }
      const resp = await fetch(`${backendUrl()}/navig-play`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!resp.ok) {
        const msg = await resp.text();
        throw new Error(msg.length > 200 ? msg.slice(0, 200) : msg);
      }
      const data = await resp.json();
      console.log('[Navig séparé]', data);
      // Informer l'UI du mode réel (channels / mixed_fallback)
      window.dispatchEvent(new CustomEvent('chordzic:click-mode', { detail: data }));
      // Pas de lecture locale : le serveur joue main + clic. La position de
      // la tête de lecture est ESTIMÉE (horloge locale + durée restante) —
      // le navigateur n'a pas de buffer, donc pas d'horloge audio.
      this._lastNavBody = body;
      this._lastNavTempo = Number(body.tempo) || 120;
      this._sepActive = true;
      this._sepRendered = true;
      // Départ décalé (start_at) : l'estimateur part de cette position —
      // grille EFFECTIVE (tempo MIDI µs arrondi), la même que le serveur.
      const startSec = (Number(body.start_at) || 0) * tempoMicrosPerBeat(this._lastNavTempo) / 1e6;
      this._sepStartMs = performance.now() - Math.max(0, startSec) * 1000;
      this._sepTotalSec = typeof data.total_duration_sec === 'number'
        ? data.total_duration_sec
        : (typeof data.duration_sec === 'number' ? data.duration_sec : 0);
      this._lastWavBlob = null;
      this._playing = true;
      // Démarrer la boucle sample (navigateur) alignée sur la position
      // estimée — comme en mode mixé, le sample accompagne la lecture.
      this._syncSampleLoop();
      this._syncAudioClips();
      await new Promise<void>((resolve) => {
        this._navPlayResolver = resolve;
      });
      return;
    }

    const endpoint = renderEndpoint(body.renderer === 'external' ? 'external' : 'internal');
    // Nouveau rendu = on annule le précédent s'il était encore en vol.
    this._playCtrl?.abort();
    this._playCtrl = new AbortController();
    const resp = await fetch(`${backendUrl()}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: this._playCtrl.signal,
    });
    if (!resp.ok) {
      const msg = await resp.text();
      throw new Error(msg.length > 200 ? msg.slice(0, 200) : msg || `render failed: ${resp.status}`);
    }

    const wavData = await resp.arrayBuffer();
    // Garder le WAV brut : permet l'extraction (téléchargement) par l'utilisateur
    this._lastWavBlob = new Blob([wavData], { type: 'audio/wav' });
    const ctx = await this.getContext();
    const buffer = await ctx.decodeAudioData(wavData);
    this._buffer = buffer;
    // Un buffer local prime sur le mode séparé (l'extraction utilise le WAV
    // frais ; l'ancien rendu serveur ne doit plus resservir).
    this._sepRendered = false;
    // Intervalle de boucle actif → buffer de lecture tronqué à R (le WAV est
    // rendu complet ; la boucle [L, R[ doit s'arrêter à R dès le 1er passage).
    this._rebuildLoopBuffer();
    // Départ décalé (locator gauche) : jouer depuis cet offset (le buffer
    // reste complet — la boucle [L, R[ est appliquée par loopStart/End).
    // Grille EFFECTIVE (tempo MIDI µs arrondi) — la même que le serveur.
    // Préparation : le buffer est en cache (et recadré pour la boucle), on
    // s'arrête là — aucun son, aucune tête de lecture.
    if (prepare) {
      this._playing = false;
      return;
    }
    const startSec = (Number(body.start_at) || 0) * tempoMicrosPerBeat(Number(body.tempo) || 120) / 1e6;
    if (startSec > 0) {
      this.playBufferFrom(startSec, doLoop);
    } else {
      this._playBufferSource(this._playBuffer() ?? buffer, doLoop);
    }
  }

  /** Récupère les notes générées par le mode classique (base PianoRoll).
   * Appelle /render-notes avec la séquence et la configuration courantes.
   */
  async getPianoNotes(
    sequence: { notes: string[]; beats: number }[],
    tempo: number,
    opts?: RenderOptions,
  ): Promise<RenderOptions['customNotes']> {
    const body: Record<string, unknown> = { sequence, tempo };
    if (opts) {
      if (opts.tempo_map && opts.tempo_map.length > 0) body.tempo_map = opts.tempo_map;
      if (opts.pattern) body.pattern = opts.pattern;
      if (opts.groove) body.groove = opts.groove;
      if (opts.reggae) body.reggae = opts.reggae;
      if (opts.salsa) body.salsa = opts.salsa;
      if (opts.jazz) body.jazz = opts.jazz;
      if (opts.kit) body.kit = opts.kit;
      if (opts.kits) body.kits = opts.kits;
      if (opts.walking !== undefined) body.walking = opts.walking;
      if (opts.diatonic_ext !== undefined) body.diatonic_ext = opts.diatonic_ext;
      if (opts.use432 !== undefined) body.use432 = opts.use432;
      if (opts.sig) body.sig = opts.sig;
      if (opts.tracks) body.tracks = opts.tracks;
      if (opts.structure && opts.structure.length > 0) body.structure = opts.structure;
    }
    this._notesCtrl?.abort();
    this._notesCtrl = new AbortController();
    let resp: Response;
    try {
      resp = await fetch(`${backendUrl()}/render-notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: this._notesCtrl.signal,
      });
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return []; // remplacé par un prefill plus récent
      throw e;
    }
    if (!resp.ok) throw new Error(`render-notes failed: ${resp.status}`);
    const data = await resp.json();
    return data.notes ?? [];
  }

  /** Position de lecture courante dans le buffer (0..duration), boucle comprise.
   * En mode séparé (pas de buffer) : position estimée modulo la durée restante. */
  getPosition(): number {
    if (!this.audioCtx) return 0;
    if (!this.source || !this._buffer) {
      if (this._sepActive) {
        const dur = this._sepTotalSec;
        const raw = estimatePositionSec(this._sepStartMs, performance.now());
        if (this._loopEndSec > this._loopStartSec) {
          return wrapLoopPositionSec(raw, this._loopStartSec, this._loopEndSec);
        }
        if (dur > 0) return ((raw % dur) + dur) % dur;
        return raw;
      }
      return 0;
    }
    const elapsed = this.audioCtx.currentTime - this.ctxTimeAtStart;
    if (this._loopEndSec > this._loopStartSec) {
      return wrapLoopPositionSec(elapsed, this._loopStartSec, this._loopEndSec);
    }
    return ((elapsed % this._buffer.duration) + this._buffer.duration) % this._buffer.duration;
  }

  /** Position brute (secondes depuis le début, sans modulo). -1 si aucune source active.
   * En mode séparé : position ESTIMÉE (le serveur joue, le navigateur n'a pas
   * d'horloge audio) — la tête de lecture bouge quand même. */
  getPositionRaw(): number {
    if (!this.source || !this.audioCtx || !this._buffer) {
      if (this._sepActive) {
        return estimatePositionSec(this._sepStartMs, performance.now());
      }
      return -1;
    }
    return this.audioCtx.currentTime - this.ctxTimeAtStart;
  }

  /** Durée du buffer audio courant (secondes), ou durée TOTALE en mode séparé
   * (référentiel absolu — cf. getPositionRaw). En repeat [L, R[, la durée du
   * buffer de LECTURE (tronqué à R) fait foi pour le ticker et le highlight. */
  getDuration(): number {
    const buf = this._playBuffer();
    if (buf) return buf.duration;
    if (this._sepActive) return this._sepTotalSec;
    return 0;
  }

  /** Dernier WAV rendu (blob brut), ou null si aucun rendu. */
  getLastWavBlob(): Blob | null {
    return this._lastWavBlob;
  }

  /** WAV à extraire : si la boucle sample est ACTIVE et/ou des pistes
   * AUDIO existent, elles sont MIXÉES au morceau (OfflineAudioContext —
   * rendu hors-ligne, mêmes volume/offset/compresseurs que la lecture)
   * puis encodées en WAV. Sinon, le WAV brut du rendu.
   * En mode SÉPARÉ (le serveur joue main + clic, le navigateur n'a pas de
   * buffer) : le dernier WAV du serveur est récupéré (GET /navig-last-wav)
   * — l'extraction marche aussi après la lecture (bug « Aucun WAV à
   * extraire » corrigé). */
  async getExtractWavBlob(auto?: AudioAutoContext): Promise<Blob | null> {
    const cfg = this._sampleLoop;
    const sampleActive = !!(cfg && cfg.enabled && cfg.sample);
    const clipsActive = this._audioClips.length > 0;
    if (!sampleActive && !clipsActive) {
      return this._lastWavBlob;
    }

    // Mode séparé : pas de buffer local — récupérer le WAV du serveur.
    if (!this._buffer && this._sepRendered) {
      try {
        const resp = await fetch(`${backendUrl()}/navig-last-wav`);
        if (resp.ok) {
          const buf = await resp.arrayBuffer();
          const wav = new Blob([buf], { type: 'audio/wav' });
          const main = await this._decodeWav(wav);
          if (main) {
            const mixed = await this._extractMixed(main, this._audioClips, auto);
            if (mixed) { this._lastWavBlob = mixed; return mixed; }
          }
          this._lastWavBlob = wav;
          return this._lastWavBlob;
        }
      } catch { /* serveur injoignable → repli sur l'ancien blob */ }
      return this._lastWavBlob;
    }

    if (!this._buffer) return this._lastWavBlob;
    const mixed = await this._extractMixed(this._buffer, this._audioClips, auto);
    if (mixed) { this._lastWavBlob = mixed; return mixed; }
    return this._lastWavBlob; // sample/clips illisibles → brut
  }

  /** Mixe sample bouclé (si actif) PUIS clips audio (si présents) dans le
   * morceau `main`, et encode le résultat. null si aucun mix possible.
   * `clips` : source des clips audio — par défaut les clips courants ; les
   * exports passent une liste filtrée (piste audio muette exclue). */
  private async _extractMixed(main: AudioBuffer, clips = this._audioClips, auto?: AudioAutoContext): Promise<Blob | null> {
    const cfg = this._sampleLoop;
    const sampleActive = !!(cfg && cfg.enabled && cfg.sample);
    let out: AudioBuffer = main;
    let mixed = false;
    if (sampleActive) {
      const m = await this._renderSampleMixed(out);
      if (m) { out = m; mixed = true; }
    }
    if (clips.length > 0) {
      // Fenêtre = morceau entier : les clips au-delà de la fin sont ignorés
      // (comme à la lecture — la passe s arrête à la fin du morceau).
      out = await this._mixAudioClipsOn(out, 0, out.duration, clips, auto);
      mixed = true;
    }
    return mixed ? encodeWav(out) : null;
  }

  /** EXPORT « à la demande » : mixe la boucle sample (si active) + les clips
   * audio FOURNIS dans un WAV rendu, et renvoie le WAV encodé (ou le WAV
   * d'origine tel quel s'il n'y a rien à mixer). Utilisé par
   * « Export4Musicians » : le parent fournit les clips en EXCLUANT la piste
   * audio cochée (l'export est le mix sans cette piste). */
  async mixForExport(wavBlob: Blob, clips: EngineAudioClip[], auto?: AudioAutoContext): Promise<Blob> {
    const cfg = this._sampleLoop;
    const sampleActive = !!(cfg && cfg.enabled && cfg.sample);
    if (!sampleActive && clips.length === 0) return wavBlob;
    const main = await this._decodeWav(wavBlob);
    if (!main) return wavBlob;
    const out = await this._extractMixed(main, clips, auto);
    return out ?? wavBlob;
  }

  /** EXPORT4MUSICIANS : ajoute `bars` mesures de DÉCOMPTE devant un WAV rendu
   *  (métronome ou charley), pour que le morceau ne démarre pas pile sur le
   *  premier temps à l'écoute. Rend hors-ligne : [décompte][morceau] → WAV.
   *  `kind = 'none'` (ou 0 mesure) renvoie le WAV tel quel. */
  async prependCountIn(
    wavBlob: Blob,
    opts: { bars: number; tempo: number; sig: string; kind: CountInKind },
  ): Promise<Blob> {
    if (opts.kind === 'none' || opts.bars <= 0) return wavBlob;
    const main = await this._decodeWav(wavBlob);
    if (!main) return wavBlob;
    const sr = main.sampleRate;
    const channels = main.numberOfChannels;
    const countDur = countInDurationSec(opts.bars, opts.tempo, opts.sig);
    if (countDur <= 0) return wavBlob;
    const hits = countInHits(opts.bars, opts.tempo, opts.sig, opts.kind);
    const ctx = new OfflineAudioContext(
      channels,
      Math.ceil((countDur + main.duration) * sr),
      sr,
    );
    // Le morceau démarre APRÈS le décompte.
    const srcMain = ctx.createBufferSource();
    srcMain.buffer = main;
    srcMain.connect(ctx.destination);
    srcMain.start(countDur);
    // Les coups du décompte (métronome = bip ; charley = bruit filtré).
    for (const h of hits) {
      this._scheduleCountHit(ctx, h.timeSec, h.accent, opts.kind);
    }
    const out = await ctx.startRendering();
    return encodeWav(out);
  }

  /** Programme UN coup du décompte dans un contexte hors-ligne. */
  private _scheduleCountHit(
    ctx: BaseAudioContext, at: number, accent: boolean, kind: CountInKind,
  ): void {
    const g = ctx.createGain();
    const peak = accent ? 0.9 : 0.5;
    const decay = kind === 'charley' ? 0.07 : 0.045;
    g.gain.setValueAtTime(peak, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    g.connect(ctx.destination);
    if (kind === 'charley') {
      const len = Math.max(1, Math.ceil(ctx.sampleRate * decay));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7000;
      src.connect(hp);
      hp.connect(g);
      src.start(at);
    } else {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = accent ? 2000 : 1000;
      osc.connect(g);
      osc.start(at);
      osc.stop(at + decay + 0.01);
    }
  }

  /** Mixe la boucle sample dans `main` (OfflineAudioContext, mêmes
   * volume/offset/recadrage que la lecture) → buffer rendu. null si la
   * boucle sample est inactive ou illisible. */
  private async _renderSampleMixed(main: AudioBuffer): Promise<AudioBuffer | null> {
    const cfg = this._sampleLoop;
    if (!cfg || !cfg.enabled || !cfg.sample) return null;
    // Charger le sample s'il n'est pas déjà en cache
    if (!this._sampleBuffer || this._lastSampleName !== cfg.sample) {
      this._sampleBuffer = await this._loadSample(cfg.sample);
      this._lastSampleName = cfg.sample;
    }
    const sample = this._sampleBuffer;
    if (!sample) return null;

    const ctx = new OfflineAudioContext(
      main.numberOfChannels,
      Math.ceil(main.duration * main.sampleRate),
      main.sampleRate,
    );

    // Morceau principal (tel que rendu)
    const srcMain = ctx.createBufferSource();
    srcMain.buffer = main;
    srcMain.connect(ctx.destination);
    srcMain.start(0);

    // Sample RECADRÉ sur la grille (même buffer que la lecture → l'extraction
    // est rigoureusement identique à ce qui s'entend pendant la lecture) :
    // période = multiple entier de la mesure, coupée ou complétée par du
    // silence pour que la boucle ne dérive jamais du métronome. Contrainte de
    // boucle : le WAV extrait est destiné à être BOUCLÉ (lecture/import) → la
    // période du sample doit diviser la durée totale du morceau, pour que le
    // mix reste calé au 1 de la 1re mesure à chaque répétition.
    let loopMeasures: number | undefined;
    if (cfg.tempo && cfg.beatsPerBar) {
      const measureSec = measureDurationSec(cfg.tempo, cfg.beatsPerBar);
      if (measureSec > 0) loopMeasures = main.duration / measureSec;
    }
    const aligned = this._getAlignedSample(cfg, sample, ctx, loopMeasures);

    // Sample bouclé sur toute la durée, avec son volume et sa phase (offset)
    const gain = ctx.createGain();
    gain.gain.value = cfg.volume / 100;
    const srcSample = ctx.createBufferSource();
    srcSample.buffer = aligned;
    srcSample.loop = true;
    srcSample.connect(gain);
    gain.connect(ctx.destination);
    // Début du morceau (position 0) + décalage de phase mémorisé
    const startPos = computeSamplePhase(0, cfg.offsetMs, aligned.duration);
    srcSample.start(0, startPos);

    return ctx.startRendering();
  }

  /** Mixe les clips des pistes AUDIO dans `main` sur la fenêtre [w0, w1[ —
   * même graphe que la lecture (gain volume/100 + compresseur de piste) →
   * buffer rendu. `main` est joué tel quel à 0 (WAV du morceau entier ou de
   * la section, déjà fenêtré par le serveur). */
  private async _mixAudioClipsOn(
    main: AudioBuffer, w0: number, w1: number, clips = this._audioClips,
    auto?: AudioAutoContext,
  ): Promise<AudioBuffer> {
    const plays = planWindowClips(
      clips.map(c => ({
        id: c.id, trackId: c.trackId, volume: c.volume, compressor: c.compressor,
        buffer: c.buffer, startSec: c.startSec, srcStartSec: c.srcStartSec, durationSec: c.durationSec,
      })),
      w0,
      w1,
    );
    const ctx = new OfflineAudioContext(
      main.numberOfChannels,
      Math.ceil(main.duration * main.sampleRate),
      main.sampleRate,
    );
    const srcMain = ctx.createBufferSource();
    srcMain.buffer = main;
    srcMain.connect(ctx.destination);
    srcMain.start(0);
    // Groupes par PISTE : gain (volume) → compresseur (insert du mixeur) →
    // PAN → destination — le premier clip de la piste porte la config.
    // COURBES DE VOLUME des pistes audio (a:<id>) : même convention que la
    // lecture live (gain = valeur/127, la courbe prime sur le volume statique).
    const autoMap = auto?.automation ?? this._audioAuto;
    const autoTempo = auto?.tempo ?? this._audioAutoTempo;
    const autoTmap = auto?.map ?? this._audioAutoMap;
    const beatToSec = (b: number): number => {
      let t = 0, b0 = 0, bpm = autoTempo || 120;
      for (const e of [...autoTmap].sort((x, y) => x.beat - y.beat)) {
        if (e.beat <= 0) { bpm = e.bpm || bpm; continue; }
        if (e.beat >= b) break;
        t += ((e.beat - b0) * 60) / bpm; b0 = e.beat; bpm = e.bpm || bpm;
      }
      return t + ((b - b0) * 60) / bpm;
    };
    const secToBeat = (sec: number): number => {
      let b = 0, bpm = autoTempo || 120, t = 0;
      for (const e of [...autoTmap].sort((x, y) => x.beat - y.beat)) {
        if (e.beat <= 0) { bpm = e.bpm || bpm; continue; }
        const span = ((e.beat - b) * 60) / bpm;
        if (t + span > sec) break;
        t += span; b = e.beat; bpm = e.bpm || bpm;
      }
      return b + ((sec - t) * bpm) / 60;
    };
    const groups = new Map<string, GainNode>();
    for (const p of plays) {
      let gain = groups.get(p.trackId);
      if (!gain) {
        gain = ctx.createGain();
        const cv = autoMap?.[`a:${p.trackId}`]?.volume;
        let autoApplied = false;
        if (cv && cv.enabled && Array.isArray(cv.points) && cv.points.length > 0) {
          const evs = volumeGainEvents(cv.points, beatToSec, secToBeat, w0, main.duration);
          if (evs.length > 0) {
            gain.gain.setValueAtTime(evs[0].gain, 0);
            for (let i = 1; i < evs.length; i++) gain.gain.linearRampToValueAtTime(evs[i].gain, evs[i].sec);
            autoApplied = true;
          }
        }
        if (!autoApplied) gain.gain.value = Math.max(0, Math.min(100, p.volume)) / 100;
        const panNode = ctx.createStereoPanner();
        panNode.pan.value = p.pan ?? 0;
        const comp = p.compressor;
        if (comp && comp.enabled) {
          const dc = ctx.createDynamicsCompressor();
          dc.threshold.value = comp.threshold;
          dc.knee.value = 0;
          dc.ratio.value = comp.ratio;
          dc.attack.value = 0.003;
          dc.release.value = 0.25;
          gain.connect(dc);
          dc.connect(panNode);
        } else {
          gain.connect(panNode);
        }
        panNode.connect(ctx.destination);
        groups.set(p.trackId, gain);
      }
      const src = ctx.createBufferSource();
      src.buffer = p.buffer;
      src.connect(gain);
      src.start(p.startInWindowSec, p.srcOffsetSec, p.durationSec);
    }
    return ctx.startRendering();
  }

  /** Mixe les clips AUDIO sur une fenêtre [w0, w1[ d'un WAV (export de
   * section [L, R[) : le WAV (rendu serveur de la section) est rejoué tel
   * quel, les clips sont calés dans la fenêtre. null si aucun clip ne tombe
   * dans la fenêtre (ou WAV illisible). */
  /** Applique une COURBE DE VOLUME (points {beat,value 0..127}) au buffer
   *  final (après mixage des clips audio) — offset = début de fenêtre. */
  async applyMasterCurve(
    wavBlob: Blob,
    points: { beat: number; value: number }[],
    tempo: number,
    map: { beat: number; bpm: number }[],
    offsetSec: number,
  ): Promise<Blob> {
    if (!points || points.length === 0) return wavBlob;
    const buf = await this._decodeWav(wavBlob);
    if (!buf) return wavBlob;
    this._applyVolumeCurveBuffer(buf, points, tempo, map, offsetSec);
    return encodeWav(buf);
  }

  /** Applique une courbe de volume 0..127 à un AudioBuffer EN PLACE
   * (interpolation linéaire ; offsetSec = temps du morceau au début du buffer). */
  private _applyVolumeCurveBuffer(
    buf: AudioBuffer,
    points: { beat: number; value: number }[],
    tempo: number,
    map: { beat: number; bpm: number }[],
    offsetSec: number,
  ): AudioBuffer {
    const secToBeat = (sec: number) => {
      let b = 0, bpm = tempo || 120, t = 0;
      for (const e of [...(map || [])].sort((x, y) => x.beat - y.beat)) {
        if (e.beat <= 0) { bpm = e.bpm || bpm; continue; }
        const span = ((e.beat - b) * 60) / bpm;
        if (t + span > sec) break;
        t += span; b = e.beat; bpm = e.bpm || bpm;
      }
      return b + ((sec - t) * bpm) / 60;
    };
    const xs = points.map(p => p.beat);
    const ys = points.map(p => Math.max(0, Math.min(1, p.value / 127)));
    const interp = (beat: number) => {
      if (beat <= xs[0]) return ys[0];
      if (beat >= xs[xs.length - 1]) return ys[ys.length - 1];
      for (let i = 0; i < xs.length - 1; i++) {
        if (beat <= xs[i + 1]) {
          const k = (beat - xs[i]) / Math.max(1e-9, xs[i + 1] - xs[i]);
          return ys[i] + (ys[i + 1] - ys[i]) * k;
        }
      }
      return ys[ys.length - 1];
    };
    const sr = buf.sampleRate;
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < d.length; i++) {
        d[i] *= interp(secToBeat(offsetSec + i / sr));
      }
    }
    return buf;
  }

  /** Bounce HORS-LIGNE d'UNE piste audio sur [w0, w1[ (secondes dans le
   * morceau) → AudioBuffer, ou null si aucun clip audible dans la fenêtre.
   * Applique les courbes a:<id> (volume de piste, via _mixAudioClipsOn) puis
   * la courbe master si elle est active. Sert au bounce PostProd. */
  async bounceAudioTrackWindow(clips: EngineAudioClip[], w0: number, w1: number, auto?: AudioAutoContext): Promise<AudioBuffer | null> {
    const dur = w1 - w0;
    if (!(dur > 0.01) || clips.length === 0) return null;
    const plays = planWindowClips(
      clips.map(c => ({
        id: c.id, trackId: c.trackId, volume: c.volume, compressor: c.compressor,
        buffer: c.buffer, startSec: c.startSec, srcStartSec: c.srcStartSec, durationSec: c.durationSec,
      })),
      w0, w1,
    );
    if (plays.length === 0) return null;
    const sr = clips.find(c => c.buffer)?.buffer.sampleRate ?? 44100;
    const scratch = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
    const silent = scratch.createBuffer(2, scratch.length, sr);
    const mixed = await this._mixAudioClipsOn(silent, w0, w1, clips, auto);
    const autoMap = auto?.automation ?? this._audioAuto;
    const master = autoMap?.master?.volume;
    if (master?.enabled && Array.isArray(master.points) && master.points.length > 0) {
      this._applyVolumeCurveBuffer(
        mixed, master.points,
        auto?.tempo ?? this._audioAutoTempo,
        auto?.map ?? this._audioAutoMap,
        w0,
      );
    }
    return mixed;
  }

  async mixAudioClipsOnWindow(wavBlob: Blob, w0: number, w1: number, auto?: AudioAutoContext): Promise<Blob | null> {
    if (this._audioClips.length === 0) return null;
    const main = await this._decodeWav(wavBlob);
    if (!main) return null;
    // Fenêtre réelle = durée du WAV de section (le serveur coupe pile à R)
    const w1b = w0 + main.duration;
    const rendered = await this._mixAudioClipsOn(main, w0, w1b, this._audioClips, auto);
    return encodeWav(rendered);
  }

  /** Décode un Blob WAV → AudioBuffer (contexte courant, sinon un contexte
   * offline jetable — pas de problème d autoplay pour le décodage). */
  private async _decodeWav(wavBlob: Blob): Promise<AudioBuffer | null> {
    try {
      const ab = await wavBlob.arrayBuffer();
      if (ab.byteLength === 0) return null;
      const ctx = this.audioCtx ?? new OfflineAudioContext(1, 1, 44100);
      return await ctx.decodeAudioData(ab);
    } catch {
      return null;
    }
  }

  /** Pause : gèle le contexte audio → le son et le curseur se figent,
   * la reprise est exacte (le currentTime ne bouge pas). */
  async pause(): Promise<void> {
    if (this.audioCtx && this.audioCtx.state === 'running') {
      try { await this.audioCtx.suspend(); } catch { /* silencieux */ }
    }
  }

  /** Reprend après une pause. */
  async resume(): Promise<void> {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      try { await this.audioCtx.resume(); } catch { /* silencieux */ }
    }
  }

  /** Joue le buffer courant depuis une position (secondes).
   * `whenSec` : démarrage différé (secondes dans le futur) — utilisé pour
   * synchroniser avec le clic séparé joué par le serveur.
   * Reprend le contexte s'il était suspendu (pause précédente) : un source
   * créé sur un contexte suspendu ne produit aucun son. */
  /** Joue le buffer à partir de `seconds` (offset dans le morceau).
   *  `delaySec` = DÉLAI avant le départ AUDIBLE (pas un temps absolu) : le REC
   *  audio s'en sert pour planifier le temps 1 sur l'horloge audio et tomber
   *  PILE sur le clic du métronome. ⚠️ Avant, la valeur était passée telle
   *  quelle à `start()` → interprétée comme un temps depuis la création du
   *  contexte, donc « immédiat » en pratique : le paramètre ne servait à rien. */
  playBufferFrom(seconds: number, loop: boolean, delaySec = 0) {
    if (!this._buffer || !this.audioCtx) return;
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    this.stop();
    const ctx = this.audioCtx;
    const gainNode = ctx.createGain();
    gainNode.gain.value = 1.0;
    gainNode.connect(ctx.destination);
    const source = ctx.createBufferSource();
    // Buffer de lecture : tronqué à R si le repeat [L, R[ est actif (le
    // premier passage doit s'arrêter à R, pas à la fin du morceau).
    source.buffer = this._playBuffer() ?? this._buffer;
    source.loop = loop;
    if (loop && this._loopEndSec > this._loopStartSec) {
      // Locators : la boucle Web Audio couvre [L, R[ au lieu du buffer entier
      source.loopStart = this._loopStartSec;
      source.loopEnd = Math.min(this._loopEndSec, source.buffer.duration);
    }
    source.connect(gainNode);
    // ⚠️ Départ PLANIFIÉ sur l'horloge audio (échantillon-précis) : un
    // `setTimeout` côté appelant dérive de plusieurs ms, davantage sous charge.
    // Sans délai : comportement HISTORIQUE inchangé (`start(0)` = tout de suite,
    // 0 étant le cas particulier « dès que possible » de la spec).
    const when = delaySec > 0 ? ctx.currentTime + delaySec : 0;
    this.ctxTimeAtStart = ctx.currentTime + Math.max(0, delaySec) - Math.max(0, seconds);
    source.start(when, Math.max(0, seconds));
    this.source = source;
    this._playing = true;
    this._syncSampleLoop();
    this._syncAudioClips();
    source.onended = () => {
      if (this.source === source) {
        this._playing = false;
        this.source = null;
        // Le morceau est terminé : la boucle sample s'arrête AVEC lui (avant,
        // elle continuait de boucler seule, décalée du métronome — le bug
        // « à la fin du morceau »).
        this._stopSampleLoop();
        this._stopAudioClips();
      }
    };
  }

  /** Scrub : déplace la tête de lecture.
   *  - Mode SÉPARÉ (lecture serveur) : relance /navig-play depuis la position
   *    (main + clic alignés, accents de mesure conservés) et déplace
   *    l'estimateur local. Ne touche JAMAIS au clic serveur.
   *  - Buffer local (mode mixé) : recrée la source à la position SANS couper
   *    le clic séparé serveur (le clic mixé est dans le buffer, il continue).
   *  - Sinon (lecture arrêtée, pas de buffer) : ne fait rien. */
  seekTo(seconds: number) {
    // Mode séparé : pas de buffer local — relance le serveur depuis la
    // position (un éventuel buffer obsolète d'une lecture précédente ne doit
    // PAS être rejoué ni arrêter le clic serveur).
    if (this._sepActive) {
      this._seekSeparate(seconds);
      return;
    }
    if (!this._buffer || !this.audioCtx) return;
    const loop = this.source?.loop ?? false;
    const wasPlaying = this._playing;
    if (!wasPlaying) return; // arrêté : la position manuelle est gérée par l'UI
    // Arrêt LOCAL uniquement (sources Web Audio) — l'ancien stop() coupait
    // le clic séparé serveur au moindre scrub (bug « le clic disparaît »).
    this._stopLocalSources();
    this._stopSampleLoop();
    const ctx = this.audioCtx;
    const gainNode = ctx.createGain();
    gainNode.gain.value = 1.0;
    gainNode.connect(ctx.destination);
    const source = ctx.createBufferSource();
    // Buffer de lecture (tronqué à R si repeat actif) — même référentiel.
    source.buffer = this._playBuffer() ?? this._buffer;
    source.loop = loop;
    if (loop && this._loopEndSec > this._loopStartSec) {
      // Locators : la boucle Web Audio couvre [L, R[ au lieu du buffer entier
      source.loopStart = this._loopStartSec;
      source.loopEnd = Math.min(this._loopEndSec, source.buffer.duration);
    }
    source.connect(gainNode);
    this.ctxTimeAtStart = ctx.currentTime - Math.max(0, seconds);
    source.start(0, Math.max(0, seconds));
    this.source = source;
    this._playing = true;
    this._syncSampleLoop();
    this._syncAudioClips();
    source.onended = () => {
      if (this.source === source) {
        this._playing = false;
        this.source = null;
        // Le morceau est terminé : la boucle sample s'arrête AVEC lui (avant,
        // elle continuait de boucler seule, décalée du métronome — le bug
        // « à la fin du morceau »).
        this._stopSampleLoop();
        this._stopAudioClips();
      }
    };
  }

  /** Relance la lecture SÉPARÉE (serveur, double canaux) depuis `seconds`. */
  private _seekSeparate(seconds: number) {
    const body = this._lastNavBody;
    const gen = ++this._seekGen;
    if (!body) {
      this._moveSeparateHead(seconds);
      return;
    }
    const next = { ...body, start_at: navStartAtBeats(seconds, this._lastNavTempo) };
    void (async () => {
      try {
        const resp = await fetch(`${backendUrl()}/navig-play`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(next),
        });
        if (!resp.ok) {
          if (gen === this._seekGen) this._moveSeparateHead(seconds);
          return;
        }
        const data = await resp.json();
        if (gen !== this._seekGen) return; // un scrub plus récent a gagné
        // Le serveur repart de `seconds` (durée restante renvoyée) →
        // l'estimateur repart de cette position, le clic continue.
        this._sepActive = true;
        this._sepRendered = true;
        this._sepStartMs = performance.now() - Math.max(0, seconds) * 1000;
        if (typeof data.total_duration_sec === 'number') this._sepTotalSec = data.total_duration_sec;
        else if (typeof data.duration_sec === 'number') {
          // Repli (ancien serveur) : durée restante + position = totale
          this._sepTotalSec = data.duration_sec + Math.max(0, seconds);
        }
        // Re-synchroniser la boucle sample sur la nouvelle position.
        this._syncSampleLoop();
        this._syncAudioClips();
      } catch {
        if (gen === this._seekGen) this._moveSeparateHead(seconds);
      }
    })();
  }

  /** Déplace uniquement l'estimateur de position (repli si le serveur ne
   * répond pas) : la tête bouge, la lecture serveur continue telle quelle. */
  private _moveSeparateHead(seconds: number) {
    this._sepStartMs = performance.now() - Math.max(0, seconds) * 1000;
    this._syncSampleLoop();
    this._syncAudioClips();
  }

  /** Arrêt LOCAL des sources Web Audio (sans toucher au clic séparé serveur).
   * Utilisé par le scrub : la lecture continue, seul le buffer est recréé. */
  private _stopLocalSources() {
    if (this._loopTimer) { clearTimeout(this._loopTimer); this._loopTimer = null; }
    // Arrêter TOUTES les sources actives (boucle crossfade inclus)
    for (const s of this.sources) {
      try { s.stop(); } catch {}
      s.disconnect();
    }
    this.sources = [];
    if (this.source) {
      try { this.source.stop(); } catch {}
      this.source.disconnect();
      this.source = null;
    }
  }

  setAudioAutomation(m: Record<string, any> | undefined, tempo: number, map?: { beat: number; bpm: number }[]) {
    this._audioAuto = m || {};
    this._audioAutoTempo = tempo || 120;
    this._audioAutoMap = map || [];
  }
  private _beatToSec(b: number): number {
    let t = 0, b0 = 0, bpm = this._audioAutoTempo || 120;
    for (const e of [...this._audioAutoMap].sort((x, y) => x.beat - y.beat)) {
      if (e.beat <= 0) { bpm = e.bpm || bpm; continue; }
      if (e.beat >= b) break;
      t += ((e.beat - b0) * 60) / bpm; b0 = e.beat; bpm = e.bpm || bpm;
    }
    return t + ((b - b0) * 60) / bpm;
  }
  private _secToBeat(sec: number): number {
    let b = 0, bpm = this._audioAutoTempo || 120, t = 0;
    for (const e of [...this._audioAutoMap].sort((x, y) => x.beat - y.beat)) {
      if (e.beat <= 0) { bpm = e.bpm || bpm; continue; }
      const span = ((e.beat - b) * 60) / bpm;
      if (t + span > sec) break;
      t += span; b = e.beat; bpm = e.bpm || bpm;
    }
    return b + ((sec - t) * bpm) / 60;
  }
  private _curveVal(points: { beat: number; value: number; interp?: string }[], beat: number): number {
    if (!points.length) return 127;
    const v = interpolate(points as never, beat);
    return v === null ? 127 : v;
  }
  stop() {
    // STOP : coupe la LECTURE et annule le rendu WAV en attente. Le
    // pré-remplissage des NOTES n'est PAS annulé (sinon le play-along et
    // l'enregistrement ne démarrent plus).
    this._playCtrl?.abort();
    this._playCtrl = null;
    this._playing = false;
    this._stopSampleLoop();
    this._stopAudioClips();
    // Terminer la promesse du mode séparé (le serveur coupe le son)
    if (this._navPlayResolver) {
      const r = this._navPlayResolver;
      this._navPlayResolver = null;
      r();
    }
    // Fin du mode séparé : plus d'estimateur, plus de body de relance
    this._sepActive = false;
    this._lastNavBody = null;
    this._seekGen++; // invalide tout scrub séparé en vol
    this._stopLocalSources();
    // Arrêter aussi le clic séparé joué par le serveur
    fetch(`${backendUrl()}/navig-click-stop`, { method: 'POST' }).catch(() => {});
  }

  /** Lance la lecture d'un AudioBuffer. En boucle : `source.loop` simple
   * (durée exacte du buffer → timing métronomique strict). Le fade-out
   * backend (30 ms réels) évite le clic à la frontière. Les erreurs sont
   * propagées (pas de lecture fantôme silencieuse).
   * NB : le buffer passé est déjà le buffer de LECTURE (éventuellement
   * tronqué à R par le repeat). */
  private _playBufferSource(buffer: AudioBuffer, loop: boolean) {
    this.stop();
    const ctx = this.audioCtx!;
    // Débloquer le contexte audio (autoplay policy) : au premier Play depuis
    // le DÉBUT (001.1), le rendu est async → ce buffer est joué HORS du
    // handler du clic → sans resume(), Chrome reste suspendu → SILENCE et
    // tête de lecture figée à 001.1 (bug « rien ne joue au début »).
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const gainNode = ctx.createGain();
    gainNode.gain.value = 1.0;
    gainNode.connect(ctx.destination);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.connect(gainNode);
    this.ctxTimeAtStart = ctx.currentTime;
    source.start();
    this.source = source;
    this._playing = true;
    this._syncSampleLoop();
    this._syncAudioClips();
    source.onended = () => {
      if (this.source === source) {
        this._playing = false;
        this.source = null;
        // Le morceau est terminé : la boucle sample s'arrête AVEC lui (avant,
        // elle continuait de boucler seule, décalée du métronome — le bug
        // « à la fin du morceau »).
        this._stopSampleLoop();
        this._stopAudioClips();
      }
    };
  }
}

/** Construit un buffer RECADRÉ sur la grille : copie du sample sur
 * `periodSec` (période = multiple entier de la mesure) — coupé si le sample
 * est trop long, complété par du silence (zéros) s'il est trop court.
 * Un micro fade-out (~2 ms) est appliqué à la fin de la partie audible pour
 * éviter tout clic à la jonction de boucle (la coupure peut tomber en plein
 * hit de batterie ; le silence ajouté peut suivre une fin non nulle). */
function buildAlignedBuffer(
  ctx: BaseAudioContext,
  src: AudioBuffer,
  periodSec: number,
): AudioBuffer {
  const srcLen = src.length;
  const periodLen = Math.max(1, Math.round(periodSec * src.sampleRate));
  const copyLen = Math.min(srcLen, periodLen);
  // ~2 ms à 44,1 kHz ≈ 88 échantillons (ajusté si la partie copiée est courte)
  const fadeSamples = Math.min(88, copyLen);
  const out = ctx.createBuffer(src.numberOfChannels, periodLen, src.sampleRate);
  for (let ch = 0; ch < src.numberOfChannels; ch++) {
    const s = src.getChannelData(ch);
    const d = out.getChannelData(ch);
    d.set(s.subarray(0, copyLen));
    // Micro fade-out sur la fin de la partie copiée (ramène à zéro)
    for (let i = 0; i < fadeSamples; i++) {
      const idx = copyLen - 1 - i;
      if (idx >= 0) d[idx] *= (i + 1) / (fadeSamples + 1);
    }
  }
  return out;
}

/** Encode un AudioBuffer en WAV PCM 16-bit (interleaved) — utilisé pour
 * l'extraction du rendu avec le sample mixé. */
function encodeWav(buffer: AudioBuffer): Blob {
  const numCh = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const blockAlign = numCh * 2;
  const dataSize = numFrames * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);            // PCM
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);           // 16 bits
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numCh; c++) channels.push(buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}
