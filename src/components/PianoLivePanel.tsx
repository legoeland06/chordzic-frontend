/**
 * 🎹 PianoLivePanel — panneau commun des deux modes (Live et Navig).
 *
 * Il embarque le piano Live (LivePiano), la reconnaissance d'accords en
 * temps réel (poll /live-input, le Roland) et l'insertion :
 * - mode `live`  → l'accord reconnu s'insère dans la GRILLE (1 ronde) ;
 * - mode `navig` → l'accord reconnu s'insère en NOTES dans le piano roll
 *   de la piste sélectionnée en amont (celle dont la lane est agrandie),
 *   converti par `chordToPianoNotes`.
 *
 * Illumination du piano :
 * - mode `live`  : les touches tenues sur le Roland s'illument ;
 * - mode `navig` : les touches s'illument au contenu de la piste jouée
 *   (trackPitches, quel que soit le mode de lecture wav/midi) — activable /
 *   désactivable par l'utilisateur (toggle ✨).
 *
 * Insertion : clic sur l'accord (ou « + Grille » / « ➕ Piste ») immédiat,
 * ou ⏱ timer indépendant — un accord identifié tenu ≥ 3 s (réglable) est
 * inséré automatiquement (les deux mains sont occupées à jouer).
 */
import { memo, useEffect, useRef, useState } from 'react';
import { recognizeChord, RecognizedChord } from '../lib/chordRecognition';
import { computeAutoInsert, initialAutoInsertState } from '../lib/autoInsert';
import { NOTE_NAMES, NOTE_TO_MIDI, parseChord } from '../types/chord';
import { activePitchesAt } from '../lib/pitchesToNotes';
import type { PianoNote } from '../lib/pianoRollTypes';
import { getPlayheadPosition } from '../lib/playhead';
import LivePiano from './LivePiano';
import GraphChord from './GraphChord';
import { backendUrl } from '../lib/chordUtils';
import { liveInstrumentLabel } from '../lib/liveInstrument';
import type { LiveInstrumentState } from '../lib/liveInstrument';

const API_BASE = backendUrl();
const POLL_MS = 150;
const AUTO_INSERT_DELAYS = [1, 2, 3, 5];

interface PianoLivePanelProps {
  /** live : insertion grille · navig : insertion notes dans la piste. */
  mode: 'live' | 'navig';
  /** Insère l'accord reconnu + les pitchs joués (ordre d'appui, cf.
   * /live-input) — chaque mode convertit à sa façon. */
  onInsert: (chord: RecognizedChord, pitches: number[]) => void;
  /** Navig : nom de la piste cible (null = aucune sélectionnée). */
  targetTrackLabel?: string | null;
  /** Navig : NOTES de la piste cible — le panneau calcule les pitchs actifs
   * via le store playhead (illumination ~12 fps, sans re-render du DAW). */
  trackNotes?: PianoNote[];
  /** Navig : illumination de la piste activée ? */
  illuminationEnabled?: boolean;
  /** Navig : bascule l'illumination piste. */
  onToggleIllumination?: () => void;
  /** Live : état du moteur live (son actuel du Roland) — affiché en badge
   * cliquable 🎛️ sur le panneau du LivePiano (les deux modes). */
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
  /** Lecture en cours (mode Live) : l'insertion AUTOMATIQUE des accords
   * plaqués est suspendue pendant la lecture (le pianiste accompagne, il ne
   * compose pas) et le timer repart de zéro à l'arrêt — le dernier accord
   * entendu ne s'injecte jamais tout seul dans la grille après un Stop. */
  playing?: boolean;
  /** GraphChord : survol > 4 s sur un accord → pré-écoute EN BOUCLE (ronde,
   * toute l'instrumentation, style contextuel — moteur MIDI côté parent). */
  onPreviewChord?: (label: string) => void;
  /** GraphChord : le survol s'est terminé → coupe la pré-écoute en boucle. */
  onPreviewStopChord?: () => void;
}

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
function usePlayheadPitches(notes: PianoNote[], enabled: boolean, fps = 12): number[] {
  const [pitches, setPitches] = useState<number[]>([]);
  useEffect(() => {
    if (!enabled) { setPitches(prev => (prev.length === 0 ? prev : [])); return; }
    const update = () => setPitches(prev => {
      const next = activePitchesAt(notes, getPlayheadPosition());
      return samePitches(prev, next) ? prev : next;
    });
    update();
    const id = setInterval(update, Math.max(40, Math.round(1000 / fps)));
    return () => clearInterval(id);
  }, [notes, enabled, fps]);
  return pitches;
}

function PianoLivePanel({
  mode,
  onInsert,
  targetTrackLabel = null,
  trackNotes = [],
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

        // ── Timer d'insertion automatique (mode live : grille ; navig :
        //    piste sélectionnée — pas d'insertion sans piste cible) ──
        // Pendant la LECTURE en mode Live, l'insertion automatique est
        // SUSPENDUE : le pianiste accompagne la séquence, il ne compose pas
        // la grille (conflit lecture/insertion).
        const noTrack = mode === 'navig' && !targetTrackLabel;
        const duringPlayback = mode === 'live' && playing;
        const insertable = (r?.insertable ?? false) && !noTrack && !duringPlayback;
        const key = r ? `${r.label}|${r.classes.join(',')}` : null;
        const verdict = computeAutoInsert(
          timerRef.current, Date.now(), delayS * 1000, key, insertable,
        );
        timerRef.current = verdict.next;
        if (verdict.shouldInsert && r) {
          onInsert(r, pitches);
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
  }, [delayS, onInsert, mode, targetTrackLabel, playing]);

  // Arrêt de la lecture : le timer d'insertion repart de ZÉRO — le reliquat
  // armé pendant la lecture (ou les notes encore tenues après le Stop) ne
  // déclenche jamais d'insertion rétroactive.
  useEffect(() => {
    timerRef.current = initialAutoInsertState();
  }, [playing]);

  const canInsert = detected !== null && detected.insertable;
  const noKeyboard = device === null;
  const noTrack = mode === 'navig' && !targetTrackLabel;
  const insertDisabled = !canInsert || noTrack;

  // Illumination : Live = Roland tenu · Navig = Roland tenu (comme Live)
  // + piste jouée (toggle ✨) — les pitchs actifs de la piste viennent du
  // store playhead (~12 fps), pas d'un state du DAW.
  const trackPitches = usePlayheadPitches(trackNotes, illuminationEnabled && mode === 'navig');
  const pianoPitches = mode === 'live'
    ? active
    : [...new Set([...active, ...trackPitches])];

  const cycleDelay = () => {
    setDelayS(prev => {
      const i = AUTO_INSERT_DELAYS.indexOf(prev);
      return AUTO_INSERT_DELAYS[(i + 1) % AUTO_INSERT_DELAYS.length];
    });
  };

  const noteNames = detected && detected.classes.length > 0
    ? detected.classes.map(c => NOTE_NAMES[c]).join(' · ')
    : '';

  const handleInsert = () => {
    if (insertDisabled || !detected) return;
    onInsert(detected, active);
    setJustInserted(true);
    if (flashRef.current) clearTimeout(flashRef.current);
    flashRef.current = setTimeout(() => setJustInserted(false), 1200);
  };

  /** Insertion depuis le GraphChord : le chiffrage cliqué (ex: "Cm7") est
   *  re-parsé en un accord reconnu complet — le parent (mode live) l'insère
   *  dans la grille comme un accord détecté (1 ronde). */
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
    onInsert(chord, []);
    setJustInserted(true);
    if (flashRef.current) clearTimeout(flashRef.current);
    flashRef.current = setTimeout(() => setJustInserted(false), 1200);
  };

  const insertTitle = noKeyboard
    ? 'Aucun clavier MIDI détecté'
    : noTrack
      ? 'Sélectionne d’abord une piste (clic sur son nom pour l’agrandir)'
      : detected === null
        ? 'En attente de notes…'
        : canInsert
          ? mode === 'live'
            ? 'Clique pour insérer l’accord dans la grille (1 ronde)'
            : 'Clique pour insérer l’accord en notes dans la piste sélectionnée'
          : 'Accord non identifié (notes seules)';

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
              {mode === 'navig' && (
                <span className="text-amber-400/80 normal-case font-bold truncate">
                  → {targetTrackLabel ?? 'aucune piste sélectionnée'}
                </span>
              )}
              {justInserted && <span className="text-green-400 normal-case font-bold">✓ inséré</span>}
            </div>
            <button
              onClick={handleInsert}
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
        {/* Mode Navig : bascule de l'illumination de la piste jouée */}
        {mode === 'navig' && onToggleIllumination && (
          <button
            onClick={onToggleIllumination}
            className={`shrink-0 text-[10px] px-1.5 py-1 rounded-md border transition-colors ${
              illuminationEnabled
                ? 'bg-sky-900/40 border-sky-700/50 text-sky-300'
                : 'bg-gray-800 border-gray-700 text-gray-500'
            }`}
            title={illuminationEnabled
              ? 'Illumination de la piste jouée : ACTIVE (désactiver)'
              : 'Illumination de la piste jouée : désactivée (activer)'}
          >
            ✨ Piste {illuminationEnabled ? 'ON' : 'OFF'}
          </button>
        )}

        {/* 🎛️ Son du Roland — badge cliquable (les deux modes) : le pianiste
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
            clic sur un accord = insertion (grille en mode Live, notes de la
            piste sélectionnée en mode Navig). */}
        {(
          <button
            onClick={() => setGraphOpen(true)}
            className="shrink-0 text-[10px] px-2 py-1 rounded-md border transition-colors bg-cyan-900/40 border-cyan-700/50 text-cyan-300 hover:bg-cyan-800/40"
            title="GraphChord — graphe des 24 triades (molette ↑ = variantes) : clic = insérer l'accord"
          >
            🕸️ GraphChord
          </button>
        )}

        {/* Timer d'insertion automatique (délai réglable) */}
        <button
          onClick={cycleDelay}
          className="shrink-0 text-[10px] px-1.5 py-1 rounded-md bg-gray-800 border border-gray-700 text-gray-400 hover:text-gray-200 transition-colors"
          title={`Insertion automatique après ${delayS} s d'appui prolongé (clique pour changer)`}
        >
          ⏱ {delayS}s
        </button>

        {canInsert && (
          <button
            onClick={handleInsert}
            disabled={noTrack}
            className={`shrink-0 text-xs px-2 py-1 rounded-md border transition-colors ${
              noTrack
                ? 'bg-gray-800 border-gray-700 text-gray-600 cursor-not-allowed'
                : 'bg-green-900/40 border-green-700/40 text-green-300 hover:bg-green-800/40'
            }`}
            title={noTrack ? 'Sélectionne d’abord une piste' : mode === 'live' ? "Insérer l'accord dans la grille (1 ronde)" : "Insérer l'accord en notes dans la piste sélectionnée"}
          >
            {mode === 'live' ? '+ Grille' : '➕ Piste'}
          </button>
        )}
        </div>
      </div>

      {/* ── Piano : touches tenues (Live) ou piste jouée (Navig) ── */}
      <div className="overflow-x-auto mt-2 pt-2 border-t border-gray-800">
        <LivePiano activePitches={pianoPitches} onPlayNote={onPlayNote} />
      </div>

      {/* ── GraphChord : graphe interactif — clic = insertion ── */}
      {graphOpen && (
        <GraphChord onPick={handleGraphPick} onClose={() => setGraphOpen(false)} onPreview={onPreviewChord} onPreviewStop={onPreviewStopChord} />
      )}
    </div>
  );
}


export default memo(PianoLivePanel);
