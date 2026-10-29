/**
 * 🎹 PianoLivePanel — reconnaissance d'accords au clavier + piano illuminé.
 *
 * MODE UNIQUE (navig) depuis le 24/09/2026 : le mode « Live » — qui insérait
 * l'accord reconnu dans la GRILLE — a été supprimé. Ce panneau fait désormais
 * les deux, l'utilisateur choisit la cible au moment d'insérer :
 * - « + Piste » → l'accord s'insère en NOTES dans le piano roll de la piste
 *   sélectionnée en amont (celle dont la lane est agrandie), converti par
 *   `chordToPianoNotes` ;
 * - « + Grille » → l'accord s'insère dans la GRILLE (1 ronde), exactement
 *   comme le faisait l'ancien mode Live.
 *
 * Illumination du piano : les touches tenues sur le Roland s'illument, PLUS
 * le contenu de la piste jouée (trackPitches, quel que soit le moteur de
 * lecture wav/midi) — activable / désactivable par l'utilisateur (toggle ✨).
 *
 * Insertion : clic sur l'accord (ou « + Grille » / « + Piste ») immédiat,
 * ou ⏱ timer indépendant — un accord identifié tenu ≥ 3 s (réglable) est
 * écrit AUTOMATIQUEMENT dans la GRILLE (les deux mains sont occupées à
 * jouer). L'insertion automatique est SUSPENDUE pendant la lecture : le
 * pianiste accompagne, il ne compose pas.
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { recognizeChord, RecognizedChord } from '../lib/chordRecognition';
import { computeAutoInsert, initialAutoInsertState } from '../lib/autoInsert';
import { NOTE_NAMES, NOTE_TO_MIDI, parseChord } from '../types/chord';
import { activePitchColorsAt, activePitchesAt, samePitchColors } from '../lib/pitchesToNotes';
import type { PitchColorSource } from '../lib/pitchesToNotes';
import type { PianoNote } from '../lib/pianoRollTypes';
import { getPlayheadPosition, subscribePlayhead } from '../lib/playhead';
import LivePiano from './LivePiano';
import GraphChord from './GraphChord';
import TonnetzTree from './TonnetzTree';
import { backendUrl } from '../lib/chordUtils';
import { liveInstrumentLabel } from '../lib/liveInstrument';
import type { LiveInstrumentState } from '../lib/liveInstrument';

const API_BASE = backendUrl();
const POLL_MS = 150;
const AUTO_INSERT_DELAYS = [1, 2, 3, 5];

interface PianoLivePanelProps {
  /** Insère l'accord reconnu + les pitchs joués (ordre d'appui, cf.
   * /live-input) en NOTES dans la piste sélectionnée. */
  onInsert: (chord: RecognizedChord, pitches: number[]) => void;
  /** Insère l'accord reconnu dans la GRILLE (1 ronde) — ex-comportement du
   * mode Live, bouton « + Grille ». Absent : le bouton n'est pas affiché. */
  onInsertGrid?: (chord: RecognizedChord, pitches: number[]) => void;
  /** Nom de la piste cible (null = aucune sélectionnée : l'insertion en
   * NOTES dans la piste est impossible, « + Grille » reste disponible). */
  targetTrackLabel?: string | null;
  /** NOTES de la piste cible — le panneau calcule les pitchs actifs
   * via le store playhead (illumination ~12 fps, sans re-render du DAW).
   * Utilisé seulement si `trackSources` est absent ou vide (repli). */
  trackNotes?: PianoNote[];
  /** TOUTES les pistes MIDI jouées (notes + couleur de piste) —
   * illumination MULTI-PISTES du 29/10/2026 : chaque touche prend la couleur
   * de la piste qui la joue, et les notes communes MÉLANGENT les couleurs.
   * Prioritaire sur `trackNotes`. */
  trackSources?: PitchColorSource[];
  /** Illumination de la piste activée ? */
  illuminationEnabled?: boolean;
  /** Bascule l'illumination piste. */
  onToggleIllumination?: () => void;
  /** Live : état du moteur live (son actuel du Roland) — affiché en badge
   * cliquable 🎛️ sur le panneau du LivePiano. */
  live?: LiveInstrumentState | null;
  /** Ouvre le sélecteur d'instruments (moteur live). */
  onOpenInstruments?: () => void;
  /** Changement du moteur live en cours → badge « ⏳ » (délai de chargement
   * du preset, ex: Surge .fxp). */
  liveBusy?: boolean;
  /** Dernière erreur du moteur live → badge « ⚠️ » (FluidSynth indisponible,
   * preset introuvable…). */
  liveError?: string | null;
  /** Touche cliquée : `(pitch, true)` appui / `(pitch, false)` relâchement
   * — le parent envoie la note au Roland (POST /piano-note). */
  onPlayNote?: (pitch: number, on: boolean) => void;
  /** Lecture en cours : l'insertion AUTOMATIQUE des accords plaqués est
   * suspendue (le pianiste accompagne, il ne compose pas) et le timer repart
   * de zéro à l'arrêt — le dernier accord entendu ne s'injecte jamais tout
   * seul après un Stop. */
  playing?: boolean;
  /** GraphChord / Tonnetz : survol > 4 s sur un accord → pré-écoute EN
   * BOUCLE (toute l'instrumentation, style contextuel — moteur MIDI côté
   * parent). `measures` = mesures bouclées (défaut 4 ; Tonnetz = 2). */
  onPreviewChord?: (label: string, measures?: number) => void;
  /** GraphChord : le survol s'est terminé → coupe la pré-écoute en boucle. */
  onPreviewStopChord?: () => void;
}

/** Tableau VIDE stable (référence constante) — un `[]` littéral relancerait
 * l'effet d'illumination à chaque render (« Maximum update depth exceeded »). */
const EMPTY_SOURCES: PitchColorSource[] = [];

/** Vrai si deux listes de pitchs sont identiques (évite les re-renders). */
function samePitches(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Vrai si deux accords reconnus sont identiques (label + classes). */
function sameChord(a: RecognizedChord | null, b: RecognizedChord | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.label === b.label &&
    a.classes.length === b.classes.length &&
    a.classes.every((v, i) => v === b.classes[i])
  );
}

/** Illumination de la piste jouée : lit la position du store playhead à
 * ~12 fps (imperceptible) et calcule les pitchs actifs — le DAW ne re-rend
 * plus à chaque tick de lecture (optimisation performance B).
 * Garde `samePitches` : même si l'effet se relance (deps instables), un
 * setState avec la même valeur bail out — jamais de boucle de re-rendu. */
function usePlayheadPitches(notes: PianoNote[], enabled: boolean, _fps = 12): number[] {
  const [pitches, setPitches] = useState<number[]>([]);
  useEffect(() => {
    if (!enabled) { setPitches(prev => (prev.length === 0 ? prev : [])); return; }
    const update = (beats: number) => setPitches(prev => {
      const next = activePitchesAt(notes, beats);
      return samePitches(prev, next) ? prev : next;
    });
    update(getPlayheadPosition());
    return subscribePlayhead(update);
  }, [notes, enabled]);
  return pitches;
}

/** Illumination MULTI-PISTES : à chaque tick de la tête de lecture, calcule
 * la carte pitch -> couleurs de piste(s) qui le jouent. Même garde d'égalité
 * que `usePlayheadPitches` : un tick sans changement ne re-rend pas le
 * panneau, et rien n'est recalculé quand l'illumination est coupée. */
function usePlayheadPitchColors(
  sources: PitchColorSource[],
  enabled: boolean,
): ReadonlyMap<number, string[]> {
  const [colors, setColors] = useState<ReadonlyMap<number, string[]>>(() => new Map());
  useEffect(() => {
    if (!enabled || sources.length === 0) {
      setColors(prev => (prev.size === 0 ? prev : new Map()));
      return;
    }
    const update = (beats: number) => setColors(prev => {
      const next = activePitchColorsAt(sources, beats);
      return samePitchColors(prev, next) ? prev : next;
    });
    update(getPlayheadPosition());
    return subscribePlayhead(update);
  }, [sources, enabled]);
  return colors;
}

function PianoLivePanel({
  onInsert,
  onInsertGrid,
  targetTrackLabel = null,
  trackNotes = [],
  trackSources,
  illuminationEnabled = true,
  onToggleIllumination,
  onPlayNote,
  live = null,
  onOpenInstruments,
  liveBusy = false,
  liveError = null,
  playing = false,
  onPreviewChord,
  onPreviewStopChord,
}: PianoLivePanelProps) {
  const [device, setDevice] = useState<string | null>(null);
  const [detected, setDetected] = useState<RecognizedChord | null>(null);
  const [active, setActive] = useState<number[]>([]);
  const [delayS, setDelayS] = useState(3);
  const [justInserted, setJustInserted] = useState(false);
  /** Graphe d'accords (GraphChord) ouvert ? */
  const [graphOpen, setGraphOpen] = useState(false);
  /** Rosace harmonique (TonnetzTree) ouverte ? */
  const [tonnetzOpen, setTonnetzOpen] = useState(false);

  // État du timer d'insertion automatique (persisté entre les ticks).
  const timerRef = useRef(initialAutoInsertState());
  const flashRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;

    const tick = async () => {
      try {
        const res = await fetch(`${API_BASE}/live-input`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const j = await res.json();
        if (cancelled) return;
        setDevice(j.device ?? null);
        const pitches = Array.isArray(j.active) ? (j.active as number[]) : [];
        setActive(prev => (samePitches(prev, pitches) ? prev : pitches));
        const r = recognizeChord(pitches);
        // Garde sameChord : un nouvel objet à chaque poll ne re-rend pas le
        // panneau (le polling tourne en continu — économie + pas de boucle
        // si une dép de l'effet est instable).
        setDetected(prev => (sameChord(prev, r) ? prev : r));

        // ── Timer d'insertion automatique : écrit dans la GRILLE (geste
        //    principal, comme le clic sur l'accord et comme l'ancien mode
        //    Live) — AUCUNE piste sélectionnée n'est requise. ──
        // Pendant la LECTURE, l'insertion automatique est SUSPENDUE : le
        // pianiste accompagne la séquence, il ne compose pas (conflit
        // lecture/insertion).
        const duringPlayback = playing;
        const insertable = (r?.insertable ?? false) && !duringPlayback;
        const key = r ? `${r.label}|${r.classes.join(',')}` : null;
        const verdict = computeAutoInsert(
          timerRef.current, Date.now(), delayS * 1000, key, insertable,
        );
        timerRef.current = verdict.next;
        if (verdict.shouldInsert && r) {
          (onInsertGrid ?? onInsert)(r, pitches);
          setJustInserted(true);
          if (flashRef.current) clearTimeout(flashRef.current);
          flashRef.current = setTimeout(() => setJustInserted(false), 1200);
        }
      } catch {
        if (!cancelled) {
          setDevice(null);
          setDetected(null);
        }
      }
    };

    tick();
    const id = setInterval(tick, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
      if (flashRef.current) clearTimeout(flashRef.current);
    };
  }, [delayS, onInsert, onInsertGrid, playing]);

  // Arrêt de la lecture : le timer d'insertion repart de ZÉRO — le reliquat
  // armé pendant la lecture (ou les notes encore tenues après le Stop) ne
  // déclenche jamais d'insertion rétroactive.
  useEffect(() => {
    timerRef.current = initialAutoInsertState();
  }, [playing]);

  const canInsert = detected !== null && detected.insertable;
  const noKeyboard = device === null;
  const noTrack = !targetTrackLabel;
  /** Le geste PRINCIPAL (clic sur l'accord détecté, bouton « + Grille »)
   *  écrit dans la GRILLE : aucune piste sélectionnée n'est requise — c'est
   *  l'ex-comportement du mode Live, supprimé le 24/09/2026. L'insertion en
   *  NOTES dans la piste est l'action SECONDAIRE (bouton « + Piste »). */
  const insertDisabled = !canInsert;

  // Illumination : les touches tenues du Roland (les deux sources sont
  // fusionnées) — les pitchs de la piste jouée viennent du store playhead
  // (~12 fps), pas d'un state du DAW.
  const multiTrack = (trackSources?.length ?? 0) > 0;
  // Multi-pistes : la couleur de chaque touche vient du contenu de TOUTES les
  // pistes ; le repli mono-piste (trackNotes) garde le bleu historique.
  const trackColors = usePlayheadPitchColors(trackSources ?? EMPTY_SOURCES, illuminationEnabled && multiTrack);
  const trackPitches = usePlayheadPitches(trackNotes, illuminationEnabled && !multiTrack);
  const colorPitches = useMemo(() => [...trackColors.keys()], [trackColors]);
  const pianoPitches = [...new Set([...active, ...trackPitches, ...colorPitches])];

  const cycleDelay = () => {
    setDelayS(prev => {
      const i = AUTO_INSERT_DELAYS.indexOf(prev);
      return AUTO_INSERT_DELAYS[(i + 1) % AUTO_INSERT_DELAYS.length];
    });
  };

  const noteNames = detected && detected.classes.length > 0
    ? detected.classes.map(c => NOTE_NAMES[c]).join(' · ')
    : '';

  /** Effet visuel commun aux deux insertions (« ✓ inséré »). */
  const flashInserted = () => {
    setJustInserted(true);
    if (flashRef.current) clearTimeout(flashRef.current);
    flashRef.current = setTimeout(() => setJustInserted(false), 1200);
  };

  /** Geste principal : accord → GRILLE (1 ronde). Pas de piste requise. */
  const insertIntoGrid = (chord: RecognizedChord | null = detected, pitches: number[] = active) => {
    if (!canInsert || !chord) return;
    (onInsertGrid ?? onInsert)(chord, pitches);
    flashInserted();
  };

  /** Action secondaire : accord → NOTES dans la piste cible (« + Piste »). */
  const insertIntoTrack = () => {
    if (!canInsert || noTrack || !detected) return;
    onInsert(detected, active);
    flashInserted();
  };

  const handleInsertGrid = () => insertIntoGrid();

  /** Insertion depuis le GraphChord : le chiffrage cliqué (ex: "Cm7") est
   *  re-parsé en un accord reconnu complet — même geste que le clic sur
   *  l'accord détecté : il écrit dans la GRILLE (1 ronde). */
  const handleGraphPick = (label: string) => {
    const c = parseChord(label);
    const chord: RecognizedChord = {
      root: NOTE_TO_MIDI[c.name] ?? 0,
      quality: c.quality,
      label: c.chiffrage,
      classes: c.midiValues.map(v => v % 12),
      exact: true,
      noteOnly: false,
      insertable: true,
      bass: c.bass !== c.name ? c.bass : null,
    };
    (onInsertGrid ?? onInsert)(chord, []);
    flashInserted();
  };

  const insertTitle = noKeyboard
    ? 'Aucun clavier MIDI détecté'
    : detected === null
      ? 'En attente de notes…'
      : canInsert
        ? 'Clique pour insérer l’accord dans la grille (1 ronde)'
        : 'Accord non identifié (notes seules)';

  /** Titre du bouton « + Piste » — une piste cible est requise. */
  const insertTrackTitle = noKeyboard
    ? 'Aucun clavier MIDI détecté'
    : noTrack
      ? 'Sélectionne d’abord une piste (clic sur son nom pour l’agrandir)'
      : detected === null
        ? 'En attente de notes…'
        : canInsert
          ? 'Clique pour insérer l’accord en notes dans la piste sélectionnée'
          : 'Accord non identifié (notes seules)';

  /** Titre du bouton « + Grille » — aucune piste requise (écrit dans la grille). */
  const insertGridTitle = insertTitle;

  return (
    <div className="bg-gray-900 rounded-xl border border-gray-800 p-2 sm:p-3">
      {/* ── Bandeau : badge + gros accord détecté + actions ──
          Responsive : sur petit écran, le groupe détection et le groupe
          d'actions s'empilent (flex-col) ; à partir de sm ils sont sur la
          même ligne, l'accord (flex-1) pousse les actions à droite. */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        {/* Groupe détection : 🎹 + accord reconnu + notes plaquées */}
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <span className="text-lg select-none" title="Reconnaissance d'accords (clavier MIDI)">
            🎹
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-gray-500 truncate flex items-center gap-2">
              Accord détecté
              {noKeyboard
                ? ' · clavier non détecté'
                : ` · ${device}`}
              <span className="text-amber-400/80 normal-case font-bold truncate">
                → {targetTrackLabel ?? 'aucune piste sélectionnée'}
              </span>
              {justInserted && <span className="text-green-400 normal-case font-bold">✓ inséré</span>}
            </div>
            <button
              onClick={() => insertIntoGrid()}
              disabled={insertDisabled}
              title={insertTitle}
              className={`text-4xl sm:text-6xl font-bold font-mono leading-none transition-colors ${
                !insertDisabled
                  ? 'text-green-300 hover:text-green-200 cursor-pointer'
                  : 'text-gray-600 cursor-default'
              }`}
            >
              {detected ? detected.label : '—'}
            </button>
            {/* Notes plaquées en clair, bien visibles */}
            <div className={`text-2xl sm:text-3xl font-mono leading-tight mt-1 ${noteNames ? 'text-cyan-300' : 'text-gray-700'}`}>
              {noteNames || '· · ·'}
            </div>
          </div>
        </div>

        {/* Groupe actions : ✨ / 🎛️ / 🕸️ / ⏱ / + (wrap si trop étroit) */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
        {/* Bascule de l'illumination de la piste jouée */}
        {onToggleIllumination && (
          <button
            onClick={onToggleIllumination}
            className={`shrink-0 text-[10px] px-1.5 py-1 rounded-md border transition-colors ${
              illuminationEnabled
                ? 'bg-sky-900/40 border-sky-700/50 text-sky-300'
                : 'bg-gray-800 border-gray-700 text-gray-500'
            }`}
            title={illuminationEnabled
              ? (multiTrack
                ? 'Illumination ACTIVE : toutes les pistes MIDI allument le piano, chacune de sa couleur (notes communes = couleurs mélangées) — cliquer pour désactiver'
                : 'Illumination de la piste jouée : ACTIVE (désactiver)')
              : 'Illumination du piano par les pistes : désactivée (activer)'}
          >
            ✨ {multiTrack ? 'Pistes' : 'Piste'} {illuminationEnabled ? 'ON' : 'OFF'}
          </button>
        )}

        {/* 🎛️ Son du Roland — badge cliquable : le pianiste
            change de son directement, il l'entend en jouant. Pendant le
            chargement du moteur (busy) : ⏳ ; en cas d'erreur : ⚠️ message.
            max-w réduit sur mobile (le libellé se tronque), plein sur sm+. */}
        {live && onOpenInstruments && (
          <button
            onClick={onOpenInstruments}
            className={`shrink-0 max-w-[140px] sm:max-w-[220px] px-2 py-1 text-[10px] font-bold rounded-md border transition-colors flex items-center gap-1 ${
              liveBusy
                ? 'bg-amber-900/40 border-amber-700/50 text-amber-300 animate-pulse'
                : liveError
                  ? 'bg-red-900/40 border-red-700/50 text-red-300'
                  : 'bg-cyan-900/40 border-cyan-700/50 text-cyan-300 hover:bg-cyan-800/40'
            }`}
            title={
              liveBusy
                ? 'Changement de son en cours… (chargement du moteur)'
                : liveError
                  ? `⚠️ ${liveError} — cliquer pour réessayer`
                  : 'Son actuel du Roland (moteur live) — cliquer pour changer'
            }
          >
            🎛️
            <span className="truncate">
              {liveBusy ? '⏳ chargement…' : liveError ? `⚠️ ${liveError}` : liveInstrumentLabel(live)}
            </span>
          </button>
        )}

        {/* 🕸️ GraphChord : graphe interactif des 24 triades + variantes —
            clic sur un accord = insertion en NOTES dans la piste ; survol
            prolongé = pré-écoute en boucle. */}
        {(
          <button
            onClick={() => setGraphOpen(true)}
            className="shrink-0 text-[10px] px-2 py-1 rounded-md border transition-colors bg-cyan-900/40 border-cyan-700/50 text-cyan-300 hover:bg-cyan-800/40"
            title="GraphChord — graphe des 24 triades (molette ↑ = variantes) : clic = insérer l'accord"
          >
            🕸️ GraphChord
          </button>
        )}

        {/* 🌀 Tonnetz : rosace harmonique (arbre des accords, centré sur C) —
            même geste que le GraphChord, mais pré-écoute sur 2 MESURES. */}
        <button
          onClick={() => setTonnetzOpen(true)}
          className="shrink-0 text-[10px] px-2 py-1 rounded-md border transition-colors bg-fuchsia-900/40 border-fuchsia-700/50 text-fuchsia-300 hover:bg-fuchsia-800/40"
          title="Tonnetz — rosace des accords centrée sur C : survol = écoute (2 mesures), clic = insérer l'accord"
        >
          🌀 Tonnetz
        </button>

        {/* Timer d'insertion automatique (délai réglable) */}
        <button
          onClick={cycleDelay}
          className="shrink-0 text-[10px] px-1.5 py-1 rounded-md bg-gray-800 border border-gray-700 text-gray-400 hover:text-gray-200 transition-colors"
          title={`Insertion automatique après ${delayS} s d'appui prolongé (clique pour changer)`}
        >
          ⏱ {delayS}s
        </button>

        {/* Les DEUX cibles d'insertion sont TOUJOURS visibles (grisées tant
            qu'aucun accord n'est identifié) : un bouton qui apparaît puis
            disparaît selon l'état du clavier déroute (signalé par Eric).
            + Grille = geste principal (aucune piste requise) ·
            + Piste  = notes dans la piste cible (piste requise). */}
        {onInsertGrid && (
          <button
            onClick={() => insertIntoGrid()}
            disabled={!canInsert}
            className={`shrink-0 text-xs px-2 py-1 rounded-md border transition-colors ${
              canInsert
                ? 'bg-violet-900/40 border-violet-700/40 text-violet-300 hover:bg-violet-800/40'
                : 'bg-gray-800 border-gray-700 text-gray-600 cursor-not-allowed'
            }`}
            title={insertGridTitle}
          >
            + Grille
          </button>
        )}
        <button
          onClick={insertIntoTrack}
          disabled={!canInsert || noTrack}
          className={`shrink-0 text-xs px-2 py-1 rounded-md border transition-colors ${
            canInsert && !noTrack
              ? 'bg-green-900/40 border-green-700/40 text-green-300 hover:bg-green-800/40'
              : 'bg-gray-800 border-gray-700 text-gray-600 cursor-not-allowed'
          }`}
          title={insertTrackTitle}
        >
          + Piste
        </button>
        </div>
      </div>

      {/* ── Piano : touches tenues + contenu de la piste jouée ── */}
      <div className="overflow-x-auto mt-2 pt-2 border-t border-gray-800">
        <LivePiano activePitches={pianoPitches} activeColors={trackColors} onPlayNote={onPlayNote} />
      </div>

      {/* ── GraphChord : graphe interactif — clic = insertion ── */}
      {graphOpen && (
        <GraphChord onPick={handleGraphPick} onClose={() => setGraphOpen(false)} onPreview={onPreviewChord} onPreviewStop={onPreviewStopChord} />
      )}

      {/* ── Tonnetz : rosace harmonique — survol = écoute 2 mesures, clic = insertion ── */}
      {tonnetzOpen && (
        <TonnetzTree onPick={handleGraphPick} onClose={() => setTonnetzOpen(false)}
                     onPreview={(l, m) => onPreviewChord?.(l, m)} onPreviewStop={onPreviewStopChord} />
      )}
    </div>
  );
}


export default memo(PianoLivePanel);
