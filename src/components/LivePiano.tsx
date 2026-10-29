/**
 * LivePiano — piano aligné sur le clavier MIDI pour la reconnaissance
 * d'accords en mode Live.
 *
 * Portage du rendu de `rusty-chord/src/outils.rs` (app Yew) en React :
 * mêmes classes de touches (`white e`, `black cs`, …), même ordre
 * graphique, même style CSS. Les touches tenues sur le clavier MIDI
 * (Roland) s'illuminent en bleu (classe `.active`) ; les notes JOUÉES par
 * une piste s'illuminent de la couleur de cette piste (illumination
 * multi-pistes, `activeColors` → variables CSS `--pp-on1/--pp-on2/--pp-glow`).
 *
 * Le piano est **cliquable** (onPlayNote) : un appui (souris ou doigt)
 * envoie note-on, le relâchement note-off — comme un vrai clavier. La
 * touche tenue s'illumine aussi localement. Pointer capture : la note
 * est coupée même si le curseur sort de la touche (multi-touch OK).
 *
 * Seule la partie clavier est reprise (pas le cadre bois d'origine).
 * La plage couvre par défaut l'étendue d'un clavier 88 touches
 * (A0 → C8) — alignée sur le Roland. Le piano s'adapte à la largeur du
 * conteneur (fit scale) : la font-size est recalculée à chaque
 * redimensionnement (ResizeObserver) pour tenir sur une seule ligne.
 * La logique est dans `src/lib/livePiano.ts` (testable sans DOM).
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  LIVE_PIANO_MAX_PITCH,
  LIVE_PIANO_MIN_PITCH,
  activePitchSet,
  buildPianoKeys,
  blendColors,
  computePianoFontSize,
  lightenHex,
  pianoWidthEm,
  withAlpha,
} from '../lib/livePiano';
import './LivePiano.css';

interface LivePianoProps {
  /** Notes MIDI actuellement tenues (état `active` de /live-input). */
  activePitches: number[];
  /** Couleurs d'illumination par pitch — illumination MULTI-PISTES : chaque
   * touche allumée par une piste prend la couleur de cette piste
   * (`trackColor`), et une touche jouée par PLUSIEURS pistes MÉLANGE leurs
   * couleurs (superposition à transparence égale, cf. `blendColors`).
   * Pitch absent de la carte = bleu historique. Les touches tenues au clic
   * (état `held`) gardent le bleu : c'est le jeu du pianiste, pas la lecture. */
  activeColors?: ReadonlyMap<number, readonly string[]>;
  /** Note la plus grave dessinée (défaut A0 = 21). */
  pitchMin?: number;
  /** Note la plus aiguë dessinée (défaut C8 = 108). */
  pitchMax?: number;
  /**
   * Touche cliquée : `onPlayNote(pitch, true)` à l'appui, `(pitch, false)`
   * au relâchement — le parent l'envoie au Roland (POST /piano-note).
   * Stable (useCallback) pour préserver le memo.
   */
  onPlayNote?: (pitch: number, on: boolean) => void;
}

function LivePiano({
  activePitches,
  activeColors,
  pitchMin = LIVE_PIANO_MIN_PITCH,
  pitchMax = LIVE_PIANO_MAX_PITCH,
  onPlayNote,
}: LivePianoProps) {
  const keys = useMemo(() => buildPianoKeys(pitchMin, pitchMax), [pitchMin, pitchMax]);
  const active = useMemo(() => activePitchSet(activePitches, pitchMin, pitchMax), [activePitches, pitchMin, pitchMax]);
  const widthEm = useMemo(() => pianoWidthEm(pitchMin, pitchMax), [pitchMin, pitchMax]);

  /** Touches tenues AU CLIC (note-on envoyée, en attente du relâchement). */
  const [held, setHeld] = useState<ReadonlySet<number>>(new Set());

  // Timers de « clic court » : un clic rapide (< 300 ms) laisse sonner la
  // note ~300 ms (note-off différé) — ainsi on peut plaquer un accord en
  // cliquant vite (les notes se chevauchent), impossible à la souris avec
  // une tenue stricte (un seul pointeur). Un maintien prolongé = tenue.
  const shortClickMs = 300;
  const downAtRef = useRef<Map<number, number>>(new Map());
  const shortTimersRef = useRef<Map<number, number>>(new Map());

  // Échelle du piano : la font-size est recalculée pour que le piano tienne
  // dans la largeur du conteneur (null = échelle CSS par défaut, ex. SSR).
  const wrapRef = useRef<HTMLDivElement>(null);
  const [fontSize, setFontSize] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const compute = () => setFontSize(computePianoFontSize(el.clientWidth, widthEm));
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [widthEm]);

  // Nettoyage de sécurité : si le composant est démonté avec des touches
  // tenues (ex. changement de mode), couper toutes les notes.
  const heldRef = useRef(held);
  heldRef.current = held;
  const onPlayNoteRef = useRef(onPlayNote);
  onPlayNoteRef.current = onPlayNote;
  useEffect(() => {
    const cb = onPlayNoteRef.current;
    if (!cb) return;
    for (const p of heldRef.current) cb(p, false);
    // Annule les note-off différés des clics courts (plus de timer orphelin).
    for (const [, t] of shortTimersRef.current) window.clearTimeout(t);
    shortTimersRef.current.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDown = (e: React.PointerEvent<HTMLLIElement>, pitch: number) => {
    if (!onPlayNote) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* déjà capturé */ }
    // Re-clic pendant le délai d'un clic court : annule le note-off différé
    // (sinon il couperait la nouvelle note).
    const prev = shortTimersRef.current.get(pitch);
    if (prev !== undefined) {
      window.clearTimeout(prev);
      shortTimersRef.current.delete(pitch);
    }
    downAtRef.current.set(pitch, performance.now());
    setHeld(prev => {
      if (prev.has(pitch)) return prev;
      const n = new Set(prev);
      n.add(pitch);
      return n;
    });
    onPlayNote(pitch, true);
  };

  const handleUp = (e: React.PointerEvent<HTMLLIElement>, pitch: number) => {
    if (!onPlayNote) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setHeld(prev => {
      if (!prev.has(pitch)) return prev;
      const n = new Set(prev);
      n.delete(pitch);
      return n;
    });
    // Clic court → note-off DIFFÉRÉ (la note sonne ~300 ms au total) : un
    // accord se plaque en cliquant vite. Maintien long → coupe immédiate.
    const elapsed = performance.now() - (downAtRef.current.get(pitch) ?? performance.now());
    downAtRef.current.delete(pitch);
    if (elapsed < shortClickMs) {
      const prev = shortTimersRef.current.get(pitch);
      if (prev !== undefined) window.clearTimeout(prev);
      shortTimersRef.current.set(pitch, window.setTimeout(() => {
        shortTimersRef.current.delete(pitch);
        onPlayNote(pitch, false);
      }, Math.max(1, shortClickMs - elapsed)));
    } else {
      onPlayNote(pitch, false);
    }
  };

  return (
    <div
      ref={wrapRef}
      className="live-piano"
      style={fontSize !== null ? { fontSize: `${fontSize}px` } : undefined}
    >
      <ul className="set">
        {keys.map(k => {
          const isOn = active.has(k.pitch) || held.has(k.pitch);
          const tints = activeColors?.get(k.pitch);
          // Mélange à transparence égale : n couleurs de piste -> une teinte.
          const ink = tints && tints.length > 0 ? blendColors(tints) : null;
          // Plusieurs pistes : un calque diagonal de la 2e teinte (sans alpha
          // sur la base) rend le MÉLANGE visible, pas une couleur moyenne plate.
          const overlay = tints && tints.length > 1
            ? `linear-gradient(135deg, ${withAlpha(tints[1], 0.45)} 0%, ${withAlpha(tints[1], 0)} 70%), `
            : '';
          return (
            <li
              key={k.pitch}
              className={`${k.cls}${isOn ? ' active' : ''}`}
              title={k.noteName}
              style={ink ? ({
                '--pp-on1': ink,
                '--pp-on2': lightenHex(ink, 0.55),
                '--pp-glow': ink,
                ...(overlay ? { backgroundImage: `${overlay}linear-gradient(to bottom, var(--pp-on1) 0%, var(--pp-on2) 100%)` } : {}),
              } as React.CSSProperties) : undefined}
              onPointerDown={onPlayNote ? (e) => handleDown(e, k.pitch) : undefined}
              onPointerUp={onPlayNote ? (e) => handleUp(e, k.pitch) : undefined}
              onPointerCancel={onPlayNote ? (e) => handleUp(e, k.pitch) : undefined}
            />
          );
        })}
      </ul>
    </div>
  );
}


export default memo(LivePiano);
