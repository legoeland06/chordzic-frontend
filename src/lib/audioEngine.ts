/**
 * AudioEngine — moteur audio principal.
 *
 * Point de communication avec le backend Rust (MIDI live ou render WAV).
 * Gère :
 * - L'envoi de séquences d'accords au backend MIDI
 * - Le highlight synchrone des accords (compensation de drift)
 * - La configuration des pistes (instruments, volumes, mutes)
 * - Le switch entre mode MIDI (live) et BrowserSynth (WAV)
 *
 * Les conversions de notes et l'URL du backend sont partagés via
 * lib/chordUtils.ts (évite la duplication avec browserSynth.ts).
 */
import { ChordData, GrilleData, parseGrille } from '../types/chord';
import { GM_PROGRAMS } from './gmPrograms';
import { BrowserSynth, RenderOptions, SampleLoopCfg, deriveRenderEngine, type AudioAutoContext } from './browserSynth';
import type { Renderer } from './renderMode';
import { backendUrl, chordToNoteNames } from './chordUtils';
import { loadSavedLiveInstrument } from './liveInstrument';
import { EMPTY_REGGAE_VARS, type ReggaeVarsVals } from './reggaeVars';import { hasPlayableContent } from './playGuard';
import { normalizeBankValue } from './bankValue';
import { PianoNote } from './pianoRollTypes';
import { effectiveMute } from './solo';

/** États possibles du moteur audio. */
export type AudioState = 'idle' | 'playing' | 'stopped';

/** Configuration d'une piste MIDI, partagée avec le backend. */
export interface TrackConfig {
  channel: number;    // Canal MIDI (0=lead, 2=bass, 3=nappes, 4=accent, 9=drums)
  label: string;      // Nom d'affichage
  program: number;    // Instrument GM (0-127)
  volume: number;     // Volume (0-127)
  mute: boolean;      // Mute
  /** SOLO — un seul drapeau par piste, calculé au mixage : si AU MOINS une
   *  piste (MIDI ou AUDIO) est en solo, les pistes non solo sont coupées.
   *  Le solo prime sur le mute propre de la piste (voir lib/solo.ts). */
  solo?: boolean;
  /** Piste percussion (kit drums) sur un canal ≠ 9 : banque percussion GM2
   * (bank 128) + kit Standard. Sélecteur d'instrument désactivé. */
  drums?: boolean;
  /** Bank select drums (CC0 MSB / CC32 LSB) — kits alternatifs (ex. Roland).
   * 0/0 = kit par défaut. */
  bankMsb?: number;
  bankLsb?: number;
  /** Effets de piste (0-100 chacun), appliqués au rendu WAV (mode Navig). */
  fx?: TrackFx;
  /** 🥁 Kit de batterie PERSO de CETTE piste de percussion. `null`/absent =
   *  kit global du projet (historique). Plusieurs pistes de percussion
   *  peuvent jouer des kits différents (Eric 15/09/2026). */
  kit?: string | null;
  /** TRANSPOSITION GLOBALE de la piste (demi-tons, −36..+36) — toutes les
   *  notes de la piste sont décalées au RENDU / à la LECTURE (le PianoRoll
   *  affiche, lui, les notes NON transposées). Sans effet sur les pistes de
   *  percussion (hauteur des kits GM). 0/absent = aucun décalage. */
  transpose?: number;
  /** Répertoire (dossier) parent — purement UI, jamais envoyé au moteur. */
  folderId?: string | null;
}

/** Effets d'une piste : reverb / chorus / delay / overdrive (0-100). */
export interface TrackFx {
  reverb: number;
  chorus: number;
  delay: number;
  drive: number;
}

/** Effets neutres (tout à 0). */
export const FX_ZERO: TrackFx = { reverb: 0, chorus: 0, delay: 0, drive: 0 };

/**
 * Constructeur de piste (factory) — défauts centralisés.
 * Symétrique de `LiveTrack::new` côté backend.
 * Toute création de piste DOIT passer par ici (un seul endroit à modifier
 * si de nouveaux paramètres sont ajoutés à TrackConfig).
 */
export function createTrack(channel: number, overrides: Partial<TrackConfig> = {}): TrackConfig {
  return {
    channel,
    label: `Piste ${channel}`,
    program: 0,
    volume: 80,
    mute: false,
    solo: false,
    fx: { ...FX_ZERO },
    transpose: 0,
    ...overrides,
  };
}

export class AudioEngine {
  private playing = false;
  private playGen = 0;                      // Génération de lecture (évite les conflits)
  private onChordHighlight?: (idx: number) => void;
  private drumPattern = "rock";
  private groove: 'ternaire' | 'binaire' = 'ternaire';
  /** Variabilité du style reggae (panneau UI) — envoyée à chaque requête. */
  private reggaeVars: ReggaeVarsVals = { ...EMPTY_REGGAE_VARS };
  /** Variabilité SALSA / JAZZ — mêmes principes (défauts vides = serveur). */
  private salsaVars: ReggaeVarsVals = {};
  private jazzVars: ReggaeVarsVals = {};
  /** TONALITÉ détectée par l'assistant d'harmonie (`{ tonic, minor }`) —
   *  envoyée aux rendus : le générateur en tire ses figures DIATONIQUES
   *  (motif de RIFF, approche de BREAK). null = tonalité inconnue. */
  private tonality: { tonic: number; minor: boolean } | null = null;
  /** Kit de batterie PERSO (🥁) assigné à la piste Drums — envoyé aux rendus
   *  (le serveur mixe alors ses échantillons à la place de FluidSynth). */
  private drumKit: string | null = null;
  /** Vrai quand le NAVIGATEUR joue réellement le kit (sampler chargé et
   *  lecture audio en cours) : alors SEULEMENT on mute les pistes de
   *  percussion dans le rendu serveur. Sinon (kit non chargé, ▶ MIDI…), le
   *  serveur joue le kit → jamais de silence. */
  private kitBrowserActive = false;
  private walking = false;
  /** 🎶 Option « extensions 9e/6e » (voicings d'accords enrichis). */
  private diatonicExt = false;
  /** ⚖️ Accordage A=432 Hz : propagé à TOUS les rendus (WAV navigateur,
   *  exports) — le serveur applique un RPN Channel Fine Tuning au rendu. */
  private use432 = false;
  private tempo = 120;
  /** CARTE DES TEMPI du texte (`<TEMPO n>` multiples) — envoyée au moteur à
   *  chaque requête. Vide = tempo unique (`tempo`). */
  private tempoMap: { beat: number; bpm: number }[] = [];
  /** Texte de la grille (source de vérité) — permet de DÉRIVER la carte des
   *  tempi au moment précis où un payload est construit, sans dépendre de
   *  l'ordre des setState de React. */
  private gridText = '';
  /** BUS MASTER (piste master du mixeur) : compresseur + limiteur. */
  private masterComp = false;
  private masterLim = false;
  /** BANQUE DE SON du rendu : celle du moteur LIVE choisie par l'utilisateur
   *  (sinon banque du serveur). Récupérée avant chaque lecture. */
  private soundfont: string | null = null;
  private sig = "4/4";
  private browserSynth = new BrowserSynth();
  private _browserAudio = false;
  private masterVol = 127;
  /** SOLO — vrai si AU MOINS une piste (MIDI **ou** AUDIO) est en solo. Le
   *  moteur ne connaît pas les pistes audio : c'est ChordApp qui pousse
   *  l'état global (setSoloActive). Tous les payloads de SON (config, /play,
   *  render-wav, navig-play-midi, preview) utilisent alors le mute EFFECTIF
   *  (voir lib/solo.ts). L'aperçu des notes (getPianoNotes) n'est JAMAIS
   *  filtré : le solo coupe le SON, pas la visibilité. */
  private soloFlag = false;
  setSoloActive(v: boolean) {
    if (this.soloFlag === v) return;
    this.soloFlag = v;
    this.sendConfig(); // le serveur doit recevoir les mutes effectifs
  }
  getSoloActive(): boolean { return this.soloFlag; }
  /** Solo actif ? (état poussé par l'app OU drapeau solo d'une piste MIDI) */
  private soloOn(): boolean {
    return this.soloFlag || this.tracks.some(t => t.solo);
  }
  /** Mute EFFECTIF d'une piste (mute explicite, ou « pas solo » si un solo
   *  est actif) — utilisé par tous les payloads envoyés au serveur. */
  private effMute(t: TrackConfig): boolean {
    return effectiveMute(t, this.soloOn());
  }
  /** B (23/11) : le ▶ rend avec la BANQUE UNIQUE (celle du moteur live), pour
   *  une identité parfaite avec le player :8090. Passer à true rétablira les
   *  instruments par piste (voie A, après export dans le JSON). */
  private static readonly USE_PER_TRACK_BANKS = true;
  /** Config instruments libres pour le rendu WAV : {canal: {engine, path}}.
   * Vide → rendu FluidSynth (GM) classique. */
  private renderInstruments: Record<number, import('./browserSynth').RenderInstrument> = {};

  /** Fixe les instruments par canal pour le rendu WAV (SFZ/VST3/SF2). */
  setRenderInstruments(
    instr: Record<number, import('./browserSynth').RenderInstrument>,
  ) {
    this.renderInstruments = instr;
  }

  /** Moteur global dérivé : "sfz", "vst3" ou "sf2" si un instrument
   * non-FluidSynth est choisi, sinon undefined (chemin FluidSynth). */
  private renderEngine(): import('./browserSynth').RenderInstrument['engine'] | undefined {
    return deriveRenderEngine(this.renderInstruments);
  }

  get browserAudio() { return this._browserAudio; }
  set browserAudio(v: boolean) { this._browserAudio = v; }

  /** Configuration des 5 pistes MIDI. */
  tracks: TrackConfig[] = [
    { channel: 0, label: 'Lead',    program: 51, volume: 15, mute: false },
    { channel: 2, label: 'Bass',    program: 33, volume: 40, mute: false },
    { channel: 3, label: 'Nappes',  program: 48, volume: 30, mute: false },
    { channel: 4, label: 'Accent',  program: 2,  volume: 20, mute: false },
    { channel: 9, label: 'Drums',   program: 1,  volume: 80, mute: false },
  ];

  /** Liste complète des instruments GM — source unique `./gmPrograms`. */
  static readonly INSTRUMENTS = GM_PROGRAMS;

  // ── Méthodes de configuration ──

  /**
   * Modifie la configuration d'une piste et l'envoie au backend.
   * Si le canal est inconnu (piste ajoutée par l'utilisateur), la piste
   * est créée dans le moteur (pistes DYNAMIQUES).
   */
  setTrack(channel: number, config: Partial<TrackConfig>) {
    let t = this.tracks.find(tc => tc.channel === channel);
    if (!t) {
      // Nouvelle piste (canal inconnu) → la construire via la factory
      t = createTrack(channel, config);
      this.tracks.push(t);
    }
    Object.assign(t, config);
    this.sendConfig();
  }

  /** Ajoute une nouvelle piste (canal inconnu) au moteur et l'envoie. */
  addTrack(track: TrackConfig) {
    if (this.tracks.some(t => t.channel === track.channel)) {
      this.setTrack(track.channel, track);
      return;
    }
    this.tracks.push({ ...track });
    this.sendConfig();
  }

  /** Supprime une piste du moteur (le backend mute le canal orphelin). */
  removeTrack(channel: number) {
    this.tracks = this.tracks.filter(t => t.channel !== channel);
    this.sendConfig();
  }

  setDrums(v: boolean)         { this.setTrack(9, { mute: !v }); }
  setBass(v: boolean)          { this.setTrack(2, { mute: !v }); }
  setArpeggios(v: boolean)     { this.setTrack(0, { mute: !v }); }
  setNappes(v: boolean)        { this.setTrack(3, { mute: !v }); }
  setPattern(p: string)        { this.drumPattern = p; this.sendConfig(); }
  /** Carte des tempi déclarée dans le texte de la grille. */
  setTempoMap(m: { beat: number; bpm: number }[]) { this.tempoMap = m || []; }
  setGrid(text: string) { this.gridText = text || ''; }
  /** Récupère la banque du moteur LIVE (GET /live-instrument) — le ▶ doit
   *  sonner avec LA MÊME banque que celle que l'utilisateur a chargée. */
  async refreshSoundfont(): Promise<void> {
    try {
      const r = await fetch(`${backendUrl()}/live-instrument`);
      const st = await r.json();
      const sf = st?.fluid?.soundfont;
      this.soundfont = typeof sf === 'string' && sf.trim() ? sf : null;
    } catch { /* serveur absent : on garde la banque actuelle */ }
  }
  /** Banque à utiliser : état live si connu, sinon la PRÉFÉRENCE enregistrée
   *  (lecture synchrone — évite toute course avec le GET /live-instrument). */
  private currentSoundfont(): string | undefined {
    if (this.soundfont) return this.soundfont;
    try {
      const sf = loadSavedLiveInstrument()?.soundfont;
      if (sf) return sf;
    } catch { /* stockage indisponible */ }
    return undefined;
  }
  setMasterFx(comp: boolean, lim: boolean) { this.masterComp = comp; this.masterLim = lim; }
  private masterFx() { return (this.masterComp || this.masterLim) ? { comp: this.masterComp, limiter: this.masterLim } : undefined; }
  /** Carte des tempi effective (pour la tête de lecture, entre autres). */
  getTempoMap(): { beat: number; bpm: number }[] { return this.effectiveTempoMap(); }
  /** Carte effective : celle du TEXTE si disponible, sinon celle posée. */
  private effectiveTempoMap(): { beat: number; bpm: number }[] {
    if (this.gridText) {
      try {
        const g = parseGrille(this.gridText, this.tempo);
        return g.tempoMap ?? this.tempoMap;
      } catch { /* texte invalide */ }
    }
    return this.tempoMap;
  }
  setGroove(g: 'ternaire' | 'binaire') { this.groove = g; this.sendConfig(); }
  /** Règle les paramètres de variabilité reggae (déclenche une régénération
   *  côté appelant : le pré-remplissage est relancé quand ils changent). */
  setReggaeVars(v: ReggaeVarsVals) { this.reggaeVars = { ...v }; }
  /** Variabilité du style SALSA (panneau « Variabilité salsa »). */
  setSalsaVars(v: ReggaeVarsVals) { this.salsaVars = { ...v }; }
  /** Variabilité du style JAZZ (panneau « Variabilité jazz »). */
  setJazzVars(v: ReggaeVarsVals) { this.jazzVars = { ...v }; }
  /** Kit de batterie perso (🥁) — null = kit GM FluidSynth habituel. */
  setDrumKit(name: string | null) { this.drumKit = name && name.trim() ? name.trim() : null; }
  getDrumKit(): string | null { return this.drumKit; }
  /** Carte canal→kit des PISTES DE PERCUSSION (multi-kit par piste).
   *  Vide = aucune piste n'a de kit propre → kit global / défaut. */
  private kitsMap(): Record<number, string> {
    const out: Record<number, string> = {};
    for (const t of this.tracks) {
      if ((t.channel === 9 || t.drums) && t.kit && t.kit.trim()) out[t.channel] = t.kit.trim();
    }
    return out;
  }
  /** Active/désactive le jouage NAVIGATEUR du kit (voir kitBrowserActive). */
  setKitBrowserActive(v: boolean) { this.kitBrowserActive = v; }
  getKitBrowserActive(): boolean { return this.kitBrowserActive; }
  /** Canaux de percussion réellement joués par le NAVIGATEUR (sampler) → à
   *  MUTER dans le rendu serveur. Multi-kit : un ou plusieurs canaux. */
  private browserKitChannels = new Set<number>();
  setKitBrowserChannels(channels: number[]) { this.browserKitChannels = new Set(channels); }
  /** Valeurs courantes (pour l'UI). */
  getReggaeVars(): ReggaeVarsVals { return { ...this.reggaeVars }; }
  getSalsaVars(): ReggaeVarsVals { return { ...this.salsaVars }; }
  getJazzVars(): ReggaeVarsVals { return { ...this.jazzVars }; }
  setSig(s: string)            { this.sig = s; this.sendConfig(); }
  setTempo(t: number)          { this.tempo = t; this.sendConfig({tempo: t}); }
  setWalking(v: boolean)       { this.walking = v; this.sendConfig(); }
  /** 🎶 EXTENSIONS DIATONIQUES 9e/6e des accords (option commutable) — envoyée
   *  à TOUS les rendus : les instruments d'accord enrichissent leur voicing
   *  de la 9e (puis 6e) de la gamme quand la tonalité est connue. */
  setDiatonicExt(v: boolean)   { this.diatonicExt = v; this.sendConfig(); }
  getDiatonicExt(): boolean    { return this.diatonicExt; }

  /** Envoie la configuration courante au backend (POST /config). */
  private sendConfig(extra: Record<string, unknown> = {}) {
    fetch(`${backendUrl()}/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tracks: this.tracks.map(t => ({
          channel: t.channel, program: t.program, volume: t.volume, mute: this.effMute(t),
            drums: t.drums ?? false,
          effects: t.fx ?? FX_ZERO,
          transpose: t.transpose ?? 0,
        bank_msb: normalizeBankValue(t.bankMsb), bank_lsb: normalizeBankValue(t.bankLsb), kit: t.kit ?? null,
        })),
        pattern: this.drumPattern, groove: this.groove, reggae: this.reggaeVars, salsa: this.salsaVars, jazz: this.jazzVars, ...(this.tonality ? { tonality: this.tonality } : {}), kit: this.drumKit ?? undefined, kits: this.kitsMap(),
        walking: this.walking, diatonic_ext: this.diatonicExt,
        use432: this.use432,
        sig: this.sig,
        ...extra,
      }),
    }).catch(() => {});
  }

  /** Vérifie que le backend est accessible. */
  async init() {
    try {
      const resp = await fetch(backendUrl());
      if (resp.ok) console.log('🔌 Backend MIDI', backendUrl());
    } catch {
      console.warn('⚠️ Backend MIDI indisponible');
    }
    // BANQUE DE SON : connue dès l'init (les rendus de préparation en ont besoin).
    void this.refreshSoundfont();
  }

  setProgram(index: number)     { this.setTrack(0, { program: index }); }
  set432Hz(enabled: boolean)    { this.use432 = enabled; this.sendConfig(); }
  setVolume(vol: number)        { this.masterVol = vol; this.sendConfig({ master_vol: vol }); }
  /** Tonalité du morceau (assistant d'harmonie) — `null` = inconnue. */
  setTonality(t: { tonic: number; minor: boolean } | null) { this.tonality = t; }

  /** Enregistre un callback pour le highlight des accords. */
  onHighlight(cb: (idx: number) => void) { this.onChordHighlight = cb; }

  // ── Conversion notes ──
  // La fonction `chordToNoteNames()` est importée depuis lib/chordUtils.ts.

  // ── Lecture / arrêt ──

  /**
   * Joue un accord EN BOUCLE, comme 4 MESURES du même accord (4 × 4 temps)
   * répétées, avec TOUTE l'instrumentation et dans la configuration de
   * style CONTEXTUELLE (groove, signature, walking, pistes, volume) — par
   * le moteur MIDI du serveur (`seq` → generate_notes, le même moteur que
   * le Navig ; 4 mesures = le générateur-hôte déploie ses variations :
   * fills, breath, appuis). Utilisé par le GraphChord (survol > 4 s sur un
   * accord) ; la boucle s'arrête via `stop()` quand le survol se termine ou
   * au rollDown.
   */
  async playChordLoop(chord: ChordData, measures = 4): Promise<void> {
    const bars = Math.max(1, Math.round(measures));
    if (this._browserAudio) {
      // Mode navigateur : aperçu du synthétiseur local en boucle (jusqu'au stop).
      await this.stop();
      await this.browserSynth.playChordPreview(chord, this.tempo, {
        tempo: this.tempo, tempo_map: this.effectiveTempoMap(), master: this.masterFx(), soundfont: this.currentSoundfont(),
        pattern: this.drumPattern, groove: this.groove, reggae: this.reggaeVars, salsa: this.salsaVars, jazz: this.jazzVars, ...(this.tonality ? { tonality: this.tonality } : {}), kit: this.drumKit ?? undefined, kits: this.kitsMap(), walking: this.walking, diatonic_ext: this.diatonicExt,
        sig: this.sig,
        master_vol: this.masterVol,
        tracks: this.tracks.map(t => ({
          channel: t.channel, program: t.program, volume: t.volume, mute: this.effMute(t),
          drums: t.drums ?? false, effects: t.fx ?? FX_ZERO,
          transpose: t.transpose ?? 0,
        bank_msb: normalizeBankValue(t.bankMsb), bank_lsb: normalizeBankValue(t.bankLsb), kit: t.kit ?? null,
        })),
      }, bars);
      return;
    }
    const noteNames = chordToNoteNames(chord);
    try {
      const resp = await fetch(`${backendUrl()}/play`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // `seq` (ChordEv) → le serveur passe par generate_notes : TOUTE
          // l'instrumentation (lead, basse, nappes, drums, accent, percus)
          // dans le style courant. `bars` mesures du même accord (bars × 4
          // temps), bouclées — le générateur-hôte varie sur la boucle.
          // GraphChord = 4 mesures ; Tonnetz = 2 mesures (demande Eric).
          seq: Array.from({ length: bars }, () => ({ notes: noteNames, beats: 4.0 })),
          tempo: this.tempo, tempo_map: this.effectiveTempoMap(), master: this.masterFx(), soundfont: this.currentSoundfont(), sig: this.sig,
          pattern: this.drumPattern, groove: this.groove, reggae: this.reggaeVars, salsa: this.salsaVars, jazz: this.jazzVars, ...(this.tonality ? { tonality: this.tonality } : {}), kit: this.drumKit ?? undefined, kits: this.kitsMap(), walking: this.walking, diatonic_ext: this.diatonicExt, use432: this.use432,
          loop_enabled: true,
          master_vol: this.masterVol,
          tracks: this.tracks.map(t => ({
            channel: t.channel, program: t.program, volume: t.volume, mute: this.effMute(t),
            drums: t.drums ?? false, effects: t.fx ?? FX_ZERO,
            transpose: t.transpose ?? 0,
        bank_msb: normalizeBankValue(t.bankMsb), bank_lsb: normalizeBankValue(t.bankLsb), kit: t.kit ?? null,
          })),
        }),
      });
      if (!resp.ok) {
        console.warn('Pré-écoute GraphChord échouée', resp.status);
      }
    } catch (e) {
      console.warn('Pré-écoute GraphChord échouée', e);
    }
  }

  /**
   * Joue une grille complète d'accords, avec ou sans boucle.
   */
  /** Options du rendu Navig (partagées par la LECTURE et la PRÉPARATION). */
  private _navRenderOpts(
    grille: GrilleData,
    loop?: boolean,
    customNotes?: RenderOptions['customNotes'],
    customChannels?: number[],
    loopInterval?: { start: number; end: number },
    startAtBeats?: number,
    renderer?: Renderer,
    automation?: Record<string, unknown>,
  ): RenderOptions {
    return {
      ...(automation && Object.keys(automation).length > 0 ? { automation } : {}),
      tempo: this.tempo, tempo_map: this.effectiveTempoMap(), master: this.masterFx(), soundfont: this.currentSoundfont(), pattern: this.drumPattern, groove: this.groove, reggae: this.reggaeVars, salsa: this.salsaVars, jazz: this.jazzVars, ...(this.tonality ? { tonality: this.tonality } : {}), kit: this.drumKit ?? undefined, kits: this.kitsMap(), walking: this.walking, diatonic_ext: this.diatonicExt, use432: this.use432, sig: this.sig,
      master_vol: this.masterVol,
      // 🥁 Kit perso assigné : les pistes de PERCUSSION sont jouées par le
      // sampler NAVIGATEUR (voir kitPlayback.ts) → on les MUTE côté rendu
      // pour éviter le doublon des drums GM. L'export, lui, garde le kit
      // (mixé par le serveur).
      tracks: this.tracks.map(t => ({
        channel: t.channel, program: t.program, volume: t.volume,
        mute: this.effMute(t) || (this.kitBrowserActive && this.browserKitChannels.has(t.channel)),
        drums: t.drums ?? false,
        effects: t.fx ?? FX_ZERO,
        transpose: t.transpose ?? 0,
        bank_msb: normalizeBankValue(t.bankMsb), bank_lsb: normalizeBankValue(t.bankLsb), kit: t.kit ?? null,
      })),
      // Structure (balises + annotations `**`) → transitions du générateur
      // (fill, crash de section, break, shot…) appliquées à la lecture.
      ...(grille.structure && grille.structure.length > 0 ? { structure: grille.structure } : {}),
      customNotes,
      customChannels,
      ...(loopInterval ? { loopStart: loopInterval.start, loopEnd: loopInterval.end } : {}),
      ...(startAtBeats && startAtBeats > 0 ? { startAtBeats } : {}),
      ...(renderer ? { renderer } : {}),
      // Instruments libres (SFZ/VST3) par canal — activés si au moins un
      // instrument non-FluidSynth est choisi.
      ...(AudioEngine.USE_PER_TRACK_BANKS && this.renderEngine()
        ? { engine: this.renderEngine() } : {}),
      ...(AudioEngine.USE_PER_TRACK_BANKS && Object.keys(this.renderInstruments).length > 0
        ? { instruments: this.renderInstruments } : {}),
    };
  }

  /**
   * PRÉPARE le rendu Navig SANS jouer (cache chaud) : le Play suivant, et
   * surtout le play-along d'un ENREGISTREMENT, démarrent instantanément.
   * C'est ce qui supprime le « lapse » entre le clic sur ● REC et la musique
   * (le rendu FluidSynth dure 1-3 s : on le fait AVANT le décompte).
   * Sans interface audio navigateur (rendu serveur), il n'y a rien à chauffer.
   */
  async prepareNavig(
    grille: GrilleData,
    loop?: boolean,
    customNotes?: RenderOptions['customNotes'],
    customChannels?: number[],
    loopInterval?: { start: number; end: number },
    startAtBeats?: number,
    renderer?: Renderer,
    automation?: Record<string, unknown>,
  ): Promise<void> {
    if (!hasPlayableContent(grille.chords.length, customNotes?.length ?? 0)) return;
    if (!this._browserAudio) return;
    // Le rendu de PRÉPARATION doit utiliser la même banque que la lecture.
    await this.refreshSoundfont();
    await this.browserSynth.prepareGrille(
      grille, this.tempo, loop,
      this._navRenderOpts(grille, loop, customNotes, customChannels, loopInterval, startAtBeats, renderer, automation),
    );
  }

  async playGrille(grille: GrilleData, loop?: boolean, customNotes?: RenderOptions['customNotes'], customChannels?: number[], loopInterval?: { start: number; end: number }, startAtBeats?: number, renderer?: Renderer, automation?: Record<string, unknown>): Promise<void> {
    await this.stop();
    await this.refreshSoundfont();
    const gen = this.playGen;
    this.playing = true;
    // Rien à jouer UNIQUEMENT si la grille ET les notes sont vides — un
    // projet Navig (notes seules, grille Live vide) doit pouvoir se lire.
    if (!hasPlayableContent(grille.chords.length, customNotes?.length ?? 0)) { this.playing = false; return; }

    if (this._browserAudio) {
      // AUTOMATION des pistes AUDIO (volume de piste) : la courbe doit être
      // connue du synthé AVANT de démarrer les clips.
      this.browserSynth.setAudioAutomation(automation, this.tempo, this.effectiveTempoMap());
      await this.browserSynth.playGrille(
        grille, this.tempo, loop,
        this._navRenderOpts(grille, loop, customNotes, customChannels, loopInterval, startAtBeats, renderer, automation),
      );
    } else {
      const sequence = grille.chords.map(c => ({
        notes: chordToNoteNames(c), beats: 4.0 / c.time,
      }));
      try {
        const resp = await fetch(`${backendUrl()}/play`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sequence, tempo: this.tempo, tempo_map: this.effectiveTempoMap(), master: this.masterFx(), soundfont: this.currentSoundfont(), sig: this.sig,
            pattern: this.drumPattern, groove: this.groove, reggae: this.reggaeVars, salsa: this.salsaVars, jazz: this.jazzVars, ...(this.tonality ? { tonality: this.tonality } : {}), kit: this.drumKit ?? undefined, kits: this.kitsMap(), walking: this.walking, diatonic_ext: this.diatonicExt, use432: this.use432, loop_enabled: loop || false,
            // RÈGLE GLOBALE (Eric) : le repeat se réfère UNIQUEMENT aux
            // locators [L, R[ — sans eux, le serveur boucle le morceau complet.
            ...(loopInterval ? { loop_start: loopInterval.start, loop_end: loopInterval.end } : {}),
            tracks: this.tracks.map(t => ({
              channel: t.channel, program: t.program, volume: t.volume, mute: this.effMute(t),
            drums: t.drums ?? false,
              effects: t.fx ?? FX_ZERO,
              transpose: t.transpose ?? 0,
        bank_msb: normalizeBankValue(t.bankMsb), bank_lsb: normalizeBankValue(t.bankLsb), kit: t.kit ?? null,
            })),
            custom_notes: customNotes || [],
            ...(automation && Object.keys(automation).length > 0 ? { automation } : {}),
            ...(grille.structure && grille.structure.length > 0 ? { structure: grille.structure } : {}),
          }),
        });
        if (!resp.ok) { this.playing = false; return; }
      } catch {
        this.playing = false; return;
      }
    }

    const startTime = performance.now();
    let cumulativeExpected = 0;
    if (this._browserAudio) {
      // ── Mode Navig : highlight synchronisé sur la position audio ──
      // On lit la position réelle dans le buffer (boucle comprise) au lieu
      // d'un timer JS : plus aucune désynchronisation son/highlight.
      const dur = this.browserSynth.getDuration();
      const totalBeats = grille.chords.reduce((acc, c) => acc + 4.0 / c.time, 0);
      const beatsAcc: number[] = [];
      let acc = 0;
      for (const c of grille.chords) { acc += 4.0 / c.time; beatsAcc.push(acc); }
      let lastIdx = -1;
      while (this.playing) {
        const pos = dur > 0 ? this.browserSynth.getPosition() : 0;
        const beatPos = dur > 0 ? (pos / dur) * totalBeats : 0;
        let idx = 0;
        for (let i = 0; i < beatsAcc.length; i++) {
          if (beatPos < beatsAcc[i]) { idx = i; break; }
          idx = i;
        }
        if (idx !== lastIdx) {
          lastIdx = idx;
          if (this.onChordHighlight) this.onChordHighlight(idx);
        }
        await new Promise(r => setTimeout(r, 30));
      }
    } else {
      while (this.playing) {
        for (let idx = 0; idx < grille.chords.length && this.playing; idx++) {
          if (this.onChordHighlight) this.onChordHighlight(idx);
          const c = grille.chords[idx];
          const beats = 4.0 / c.time;
          cumulativeExpected += (60000.0 / this.tempo) * beats;
          const elapsed = performance.now() - startTime;
          const waitMs = Math.max(0, cumulativeExpected - elapsed);
          if (waitMs > 1) await new Promise(r => setTimeout(r, waitMs));
        }
        if (!loop) break;
      }
    }
    if (this.playGen === gen) {
      if (this.onChordHighlight) this.onChordHighlight(-1);
      this.playing = false;
    }
  }

  /** Récupère les notes du mode classique (pré-remplissage PianoRoll).
   * `opts.ignoreMute` : génère les notes de TOUS les canaux, même mutés —
   * le mute coupe le SON, pas la visibilité : l'aperçu PianoRoll doit
   * toujours montrer le contenu fabriqué par l'algorithme (sinon une piste
   * mutée pendant une génération garde l'ancien contenu à l'écran). */
  async getPianoNotes(grille: GrilleData, opts?: { ignoreMute?: boolean }): Promise<RenderOptions['customNotes']> {
    const sequence = grille.chords.map(c => ({
      notes: chordToNoteNames(c), beats: 4.0 / c.time,
    }));
    return this.browserSynth.getPianoNotes(sequence, this.tempo, {
      tempo: this.tempo, tempo_map: this.effectiveTempoMap(), master: this.masterFx(), soundfont: this.currentSoundfont(), pattern: this.drumPattern, groove: this.groove, reggae: this.reggaeVars, salsa: this.salsaVars, jazz: this.jazzVars, ...(this.tonality ? { tonality: this.tonality } : {}), kit: this.drumKit ?? undefined, kits: this.kitsMap(), walking: this.walking, diatonic_ext: this.diatonicExt, use432: this.use432, sig: this.sig,
      // Structure (balises + annotations) → le générateur place ses
      // transitions aux changements de section et aux annotations.
      structure: grille.structure,
      tracks: this.tracks.map(t => ({
        channel: t.channel, program: t.program, volume: t.volume,
        mute: opts?.ignoreMute ? false : t.mute,
        drums: t.drums ?? false,
        effects: t.fx ?? FX_ZERO,
        transpose: t.transpose ?? 0,
        bank_msb: normalizeBankValue(t.bankMsb), bank_lsb: normalizeBankValue(t.bankLsb), kit: t.kit ?? null,
      })),
    });
  }

  // ── Lecture locale d'un canal PianoRoll (play/pause + curseur) ──

  /** Joue les notes d'un canal PianoRoll (rendu WAV du canal seul, mode Navig).
   * Stoppe d'abord toute lecture en cours (locale ou globale). */
  async playPianoRollChannel(channel: number, notes: PianoNote[], tempo: number): Promise<void> {
    await this.stop();
    this.playing = true;
    const customNotes = notes.map(n => ({
      channel,
      start_time: n.startTime,
      pitch: n.pitch,
      duration: n.duration,
      velocity: n.velocity,
    }));
    // Tous les canaux en mode custom (les autres vides) → seul `channel` est rendu
    const customChannels = [0, 2, 3, 4, 9];
    await this.browserSynth.playPianoRollChannel(customNotes, customChannels, tempo, {
      tempo: this.tempo, tempo_map: this.effectiveTempoMap(), master: this.masterFx(), soundfont: this.currentSoundfont(),
      pattern: this.drumPattern, groove: this.groove, reggae: this.reggaeVars, salsa: this.salsaVars, jazz: this.jazzVars, ...(this.tonality ? { tonality: this.tonality } : {}), kit: this.drumKit ?? undefined, kits: this.kitsMap(), walking: this.walking, diatonic_ext: this.diatonicExt, use432: this.use432, sig: this.sig,
      master_vol: this.masterVol,
      tracks: this.tracks.map(t => ({
        channel: t.channel, program: t.program, volume: t.volume, mute: this.effMute(t),
            drums: t.drums ?? false,
        effects: t.fx ?? FX_ZERO,
        transpose: t.transpose ?? 0,
        bank_msb: normalizeBankValue(t.bankMsb), bank_lsb: normalizeBankValue(t.bankLsb), kit: t.kit ?? null,
      })),
    });
  }

  /** Pause / reprise de la lecture locale (gèle le contexte audio). */
  async pausePianoRoll(): Promise<void> { await this.browserSynth.pause(); }
  async resumePianoRoll(): Promise<void> { await this.browserSynth.resume(); }

  /** Vrai tant que la lecture locale produit du son (faux quand le buffer est fini). */
  get pianoRollActive(): boolean { return this.browserSynth.isPlaying; }

  /** Position (secondes) et durée (secondes) de la lecture locale. */
  getPianoRollPosition(): number { return this.browserSynth.getPosition(); }
  getPianoRollDuration(): number { return this.browserSynth.getDuration(); }
  /** Contexte audio PARTAGÉ de la lecture (créé au besoin) — à utiliser par les
   *  autres moteurs (sampler de batterie) pour la même sortie et la même horloge. */
  ensureAudioContext(): AudioContext { return this.browserSynth.ensureAudioContext(); }
  /** Position brute (sans modulo) : -1 si aucune source active. */
  getPianoRollPositionRaw(): number { return this.browserSynth.getPositionRaw(); }

  /** Joue le buffer Navig courant depuis une position (scrub + lecture).
   *  `delaySec` = délai avant le départ AUDIBLE (planifié sur l'horloge audio)
   *  — utilisé par le REC audio pour tomber pile sur le clic du métronome. */
  playNavigFrom(seconds: number, loop: boolean, delaySec = 0): void {
    this.browserSynth.playBufferFrom(seconds, loop, delaySec);
  }

  /** Intervalle de boucle (locators) en secondes — appliqué aux sources
   * Web Audio locales (loopStart/loopEnd) et au wrap de position. */
  setLoopInterval(startSec: number, endSec: number): void {
    this.browserSynth.setLoopInterval(startSec, endSec);
  }

  /** Déplace la tête de lecture du rendu Navig courant (lecture ou pause). */
  seekNavig(seconds: number): void {
    this.browserSynth.seekTo(seconds);
  }

  /** Configure la boucle sample du mode Navig (jouée par le navigateur en
   * parallèle du WAV principal). Appliquée en direct pendant la lecture. */
  setSampleLoop(cfg: SampleLoopCfg | null): void {
    this.browserSynth.setSampleLoop(cfg);
  }

  /** Configure les clips des pistes AUDIO (enregistrements d'instrument) —
   * joués par le navigateur en parallèle du WAV, synchronisés sur la position
   * (même horloge que la boucle sample). Appliqués en direct en lecture. */
  /** Charge les clips sans effet de bord (lecture MIDI). */
  setAudioClipsQuiet(clips: import('./audioClip').EngineAudioClip[]): void {
    this.browserSynth.setAudioClipsQuiet(clips);
  }

  /** Coupe les clips audio (Stop). */
  stopAudioClipsNow(): void {
    this.browserSynth.stopAudioClipsNow();
  }

  /** Aligne les clips audio sur une position (secondes), sans toucher à l'état. */
  startAudioClipsAt(offsetSec: number, loop?: { atSec: number; everySec: number }): void {
    this.browserSynth.startAudioClipsAt(offsetSec, loop);
  }

  setAudioClips(clips: import('./audioClip').EngineAudioClip[]): void {
    this.browserSynth.setAudioClips(clips);
  }

  /** Niveaux de lecture RÉELS par piste audio (0..1) — vumètres du mixeur. */
  getAudioTrackLevels(): Record<string, number> {
    return this.browserSynth.getClipLevels();
  }

  /** Dernier WAV rendu par le backend (mode Navig), pour extraction. */
  getLastWavBlob(): Blob | null { return this.browserSynth.getLastWavBlob(); }

  /** WAV à extraire — avec le sample bouclé MIXÉ si la boucle est active
   * et/ou les pistes AUDIO présentes. */
  getExtractWavBlob(auto?: AudioAutoContext): Promise<Blob | null> { return this.browserSynth.getExtractWavBlob(auto); }

  /** Mixe les clips des pistes AUDIO dans un WAV de SECTION [w0, w1[ (le
   * WAV serveur de la section est rejoué tel quel, les clips sont calés dans
   * la fenêtre) → Blob mixé, null si aucun clip n'y tombe. */
  /** Courbe master appliquée au buffer FINAL (après mixage des clips). */
  applyMasterCurve(wavBlob: Blob, points: { beat: number; value: number }[], tempo: number,
                   map: { beat: number; bpm: number }[], offsetSec: number): Promise<Blob> {
    return this.browserSynth.applyMasterCurve(wavBlob, points, tempo, map, offsetSec);
  }

  mixAudioClipsOnWindow(wavBlob: Blob, w0: number, w1: number, auto?: AudioAutoContext): Promise<Blob | null> {
    return this.browserSynth.mixAudioClipsOnWindow(wavBlob, w0, w1, auto);
  }

  /** EXPORT4MUSICIANS : mixe la boucle sample (si active) + les clips audio
   * FOURNIS dans un WAV rendu et renvoie le WAV (ou l'entrée telle quelle si
   * rien à mixer). Le parent passe les clips en EXCLUANT la piste audio
   * cochée — l'export est le mix sans cette piste. */
  mixForExport(wavBlob: Blob, clips: import('./audioClip').EngineAudioClip[], auto?: AudioAutoContext): Promise<Blob> {
    return this.browserSynth.mixForExport(wavBlob, clips, auto);
  }

  /** Bounce HORS-LIGNE d'une piste AUDIO sur [w0, w1[ → AudioBuffer (ou null
   * si aucun clip audible dans la fenêtre). Sert au bounce PostProd. */
  bounceAudioTrackWindow(clips: import('./audioClip').EngineAudioClip[], w0: number, w1: number, auto?: AudioAutoContext): Promise<AudioBuffer | null> {
    return this.browserSynth.bounceAudioTrackWindow(clips, w0, w1, auto);
  }

  /** EXPORT4MUSICIANS : ajoute `bars` mesures de DÉCOMPTE (métronome ou
   *  charley) devant un WAV rendu. */
  prependCountIn(
    wavBlob: Blob,
    opts: { bars: number; tempo: number; sig: string; kind: import('./countIn').CountInKind },
  ): Promise<Blob> {
    return this.browserSynth.prependCountIn(wavBlob, opts);
  }

  /** Joue une note en direct (preview PianoRoll) via le backend.
   * Fire-and-forget : ne bloque jamais l'édition. */
  async playPreviewNote(channel: number, pitch: number): Promise<void> {
    try {
      await fetch(`${backendUrl()}/note`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, pitch }),
      });
    } catch { /* silencieux */ }
  }

  async stop() {
    this.playing = false;
    this.playGen++;
    if (this.onChordHighlight) this.onChordHighlight(-1);
    this.browserSynth.stop();
    try { await fetch(`${backendUrl()}/stop`, { method: 'POST' }); } catch {}
  }

  get isPlaying() { return this.playing; }
}
