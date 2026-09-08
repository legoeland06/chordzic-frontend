/**
 * ChordGrid — affichage visuel de la grille d'accords (mode Live).
 *
 * Depuis le 08/09 (demande Eric) :
 * - la grille s'affiche en CAPSULES dont la LARGEUR est proportionnelle à la
 *   durée : la capsule de base vaut 4 temps (une mesure), 2 temps = moitié
 *   moins large, 1:Cm7x4 = 4 fois plus large… (PX_PER_BEAT) ;
 * - les accords IDENTIQUES consécutifs (même accord ET même durée) sont
 *   FUSIONNÉS en une seule capsule : l'information (chiffrage, notes, durée)
 *   n'est affichée qu'une seule fois, la largeur totalise les durées ;
 * - les capsules sont GROUPÉES par la structure du champ d'édition : chaque
 *   balise (<Intro>, <Couplet>, <Refrain>, <Pont>…) forme un bloc avec son
 *   en-tête coloré ; une couleur PAR groupe (deux couplets ≠ deux couleurs) ;
 * - contour blanc au survol, accord en cours de lecture surligné (anneau
 *   ambre) ;
 * - Rien ne déborde : police du chiffrage calculée (capsuleChordFontPx) +
 *   largeur minimale garantissant le contenu sur une ligne.
 *
 * Actions au niveau du RUN (l'entité visible) : clic = modal détail qui
 * joue la capsule ENTIÈRE (durée totale cumulée) ; ✕ = supprime tout le
 * run ; drag & drop = déplace le run entier (dans son groupe seulement).
 */
import { memo, useMemo } from 'react';
import { ChordData, durationLabel, getChordColor, grilleGroups } from '../types/chord';
import {
  CAPSULE_H,
  capsuleChordFontPx,
  capsuleWidthPx,
  compactBeats,
  runBeats,
  sameRun,
} from '../lib/chordCapsule';
import { sectionLabel } from '../lib/grilleSections';

/** Palette des GROUPES quand la structure est claire (au moins une balise) :
 *  chaque bloc a sa propre couleur, partagée par tous ses accords. */
const GROUP_COLORS = [
  '#5eead4', // teal clair
  '#fbbf24', // ambre
  '#a78bfa', // violet clair
  '#f87171', // rouge clair
  '#34d399', // émeraude
  '#60a5fa', // bleu
  '#f472b6', // rose
  '#fb923c', // orange
  '#4ade80', // vert
  '#e879f9', // fuchsia
];

/** Convertit une couleur hex #rrggbb en rgba() (fond de capsule, bordure). */
function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

interface ChordGridProps {
  chords: ChordData[];
  /** Texte brut du champ d'édition — source de la structure (balises). */
  input: string;
  highlighted: number;        // Index de l'accord en cours (-1 = aucun)
  playing: boolean;
  /** Index (accord) de la capsule en cours de drag. */
  dragIdx: number | null;
  tempo: number;
  /** Clic sur une capsule : ouvre le modal détail — `beats` = durée TOTALE
   *  de la capsule (run fusionné), pour jouer la capsule entière. */
  onClickChord: (c: ChordData, beats: number) => void;
  onDragStart: (idx: number) => void;
  onDragOver: (e: React.DragEvent) => void;
  /** Drop sur la capsule dont le premier accord est `idx` (le parent déplace
   *  le run entier). */
  onDrop: (idx: number) => void;
  onDragEnd: () => void;
  /** Supprime TOUT le run (toutes ses occurrences identiques). */
  onDeleteRun: (indices: number[]) => void;
}

/** Un run : plage [start, end[ d'accords identiques consécutifs. */
interface Run {
  start: number;
  end: number;
  beats: number;
}

/** Une capsule d'accord fusionnée — largeur ∝ durée totale, tout le contenu
 *  tient à l'intérieur, rien ne déborde. */
function ChordCapsule({ chord, run, idx, highlighted, playing, dragIdx, dragBlocked, groupColor, onClick, onDelete, onDragStart, onDragOver, onDrop, onDragEnd }: {
  chord: ChordData;
  run: Run;
  /** Index global du PREMIER accord du run (identité de la capsule). */
  idx: number;
  highlighted: boolean;
  playing: boolean;
  dragIdx: boolean;
  dragBlocked: boolean;
  groupColor: string | null;
  onClick: () => void;
  onDelete: () => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
  onDragEnd: () => void;
}) {
  const isSilence = chord.chiffrage === '_';
  const label = isSilence ? '—' : chord.chiffrage;
  const color = isSilence ? '#4b5563' : groupColor ?? getChordColor(idx);
  const fontPx = capsuleChordFontPx(label);
  const width = capsuleWidthPx(run.beats, chord.chiffrage);
  const count = run.end - run.start;
  // Libellé complet : figure rythmique × répétitions (le cas échéant).
  const figure = durationLabel(chord.time);
  const durationFull = count > 1 ? `${count} × ${figure} (${compactBeats(run.beats)})` : `${figure} (${compactBeats(run.beats)})`;
  const full = isSilence
    ? `Silence — ${durationFull}`
    : `${chord.chiffrage} — ${durationFull}${chord.notes.length > 0 ? ` · notes : ${chord.notes.join(' ')}` : ''}`;

  return (
    <div
      draggable={!playing}
      onDragStart={() => onDragStart()}
      onDragOver={(e) => { if (!dragBlocked) onDragOver(e); }}
      onDrop={() => { if (!dragBlocked) onDrop(); }}
      onDragEnd={() => onDragEnd()}
      onClick={() => !isSilence && onClick()}
      data-testid={`cap-${idx}`}
      className={`relative shrink-0 rounded-xl border flex flex-col items-center justify-center select-none transition-all duration-150 ${
        highlighted
          ? 'bg-amber-400/15 ring-2 ring-amber-400/90 border-amber-300/60'
          : dragIdx
            ? 'opacity-40 bg-gray-800 border-gray-700'
            : 'hover:bg-white/[0.04] hover:border-white!'
      } ${!playing ? 'cursor-grab active:cursor-grabbing' : ''}`}
      style={{
        width,
        height: CAPSULE_H,
        backgroundColor: highlighted || dragIdx ? undefined : groupColor ? hexToRgba(groupColor, 0.08) : undefined,
        borderColor: highlighted ? undefined : groupColor ? hexToRgba(groupColor, 0.5) : getChordColor(idx) + '4d',
      }}
      title={`${full}${!playing ? ' — glisser pour réordonner (le run entier)' : ''}`}
    >
      {/* Durée totale du run (badge) — libellé complet dans le title */}
      <span className="absolute top-[3px] left-1.5 text-[7px] font-mono leading-none text-gray-500 pointer-events-none">
        {compactBeats(run.beats)}
      </span>
      {/* Suppression du run entier (✕) */}
      <button
        onClick={(e) => { e.stopPropagation(); onDelete(); }}
        className="absolute top-[1px] right-[2px] w-4 h-4 rounded text-[10px] leading-none text-gray-600 hover:text-red-400 hover:bg-red-950/40 flex items-center justify-center"
        title="Supprimer cet accord (toutes ses occurrences fusionnées)"
      >
        ✕
      </button>

      {/* Chiffrage (affiché UNE fois pour tout le run) */}
      <button
        onClick={(e) => { e.stopPropagation(); if (!isSilence) onClick(); }}
        className={`flex flex-col items-center justify-center min-w-0 max-w-full px-1 bg-transparent border-0 ${isSilence ? 'cursor-default' : 'cursor-pointer'}`}
        title="Voir les détails — joue la capsule entière"
      >
        <span
          className="font-mono font-bold leading-[1.05] text-center break-words max-w-full"
          style={{ fontSize: fontPx, color }}
        >
          {label}
        </span>
        {chord.notes.length > 0 && (
          <span className="max-w-full px-0.5 mt-[2px] text-[6.5px] font-mono leading-none text-gray-500 truncate">
            {chord.notes.join(' ')}
          </span>
        )}
      </button>
    </div>
  );
}

function ChordGrid({
  chords, input, highlighted, playing, dragIdx, tempo,
  onClickChord, onDragStart, onDragOver, onDrop, onDragEnd, onDeleteRun,
}: ChordGridProps) {
  // Blocs ordonnés (par section du champ d'édition). Garde-fou : si le
  // décompte des indices ne correspond pas à chords (input en cours de
  // resynchronisation, ex. debounce 300 ms), on replie sur un bloc unique
  // non groupé — les index restent alors exacts.
  const groups = useMemo(() => {
    if (chords.length === 0) return [];
    const g = grilleGroups(input);
    const total = g.reduce((a, x) => a + x.indices.length, 0);
    if (total === chords.length) return g;
    return [{ tag: null, indices: chords.map((_, i) => i) }];
  }, [input, chords]);

  if (chords.length === 0) return null;

  const tagged = groups.filter(g => g.tag !== null).length;
  // « Structure claire » = au moins une balise : chaque GROUPE a sa couleur.
  const structured = tagged > 0;
  // Groupe contenant l'accord en cours de drag (−1 si aucun drag).
  const dragGroup = dragIdx === null ? -1 : groups.findIndex(g => g.indices.includes(dragIdx));
  const tagCount: Record<string, number> = {};

  /** Découpe les accords d'un groupe en RUNS fusionnés (identiques
   *  consécutifs — la fusion ne traverse jamais un en-tête de groupe). */
  const runsOf = (indices: number[]): Run[] => {
    const runs: Run[] = [];
    let i = 0;
    while (i < indices.length) {
      const s = indices[i];
      let j = i + 1;
      while (j < indices.length && sameRun(chords[indices[j]], chords[s])) j += 1;
      const end = indices[j - 1] + 1; // end EXCLU dans le flux global
      runs.push({ start: s, end, beats: runBeats(j - i, chords[s].time) });
      i = j;
    }
    return runs;
  };

  return (
    <div className="bg-gray-900 rounded-xl border border-gray-800 overflow-hidden">
      {/* En-tête avec infos session */}
      <div className="px-4 py-3 border-b border-gray-800">
        <h2 className="text-sm font-bold text-blue-400">
          📊 Session &nbsp;|&nbsp; {tempo} bpm &nbsp;·&nbsp; {chords.length} accords
          <span className="text-[10px] text-gray-500 ml-3 font-normal">
            ↕ glisser pour réordonner
            {tagged > 0 && ` · ${tagged} bloc${tagged > 1 ? 's' : ''} de structure`}
          </span>
        </h2>
      </div>

      {/* Blocs de capsules : une section du champ d'édition = un groupe */}
      <div className="px-4 py-3">
        {groups.map((g, gi) => {
          const tag = g.tag;
          const isTagged = tag !== null;
          const occ = isTagged ? (tagCount[tag!] = (tagCount[tag!] ?? 0) + 1) : 0;
          const label = isTagged ? sectionLabel(tag!, occ) : '';
          const groupColor = structured ? GROUP_COLORS[gi % GROUP_COLORS.length] : null;
          // Pendant un drag, seul le groupe source accepte les dépôts.
          const dragInThisGroup = dragIdx !== null && dragGroup === gi;
          const runs = runsOf(g.indices);
          return (
            <div key={gi} className={`${gi > 0 ? 'mt-4' : ''}`}>
              {isTagged && (
                <div className="flex items-center gap-1.5 mb-2">
                  <span className="w-2 h-2 rounded-full" style={{ background: groupColor! }} />
                  <span
                    className="text-[10px] font-bold uppercase tracking-wider"
                    style={{ color: groupColor! }}
                  >
                    {label}
                  </span>
                  <span className="text-[9px] text-gray-600 font-mono">
                    {g.indices.length} accord{g.indices.length > 1 ? 's' : ''}
                  </span>
                </div>
              )}
              <div className="flex flex-wrap items-stretch gap-2">
                {runs.map(run => {
                  const c = chords[run.start];
                  if (!c) return null; // Garde-fou (index toujours alignés)
                  return (
                    <ChordCapsule
                      key={run.start}
                      chord={c}
                      run={run}
                      idx={run.start}
                      highlighted={highlighted >= run.start && highlighted < run.end}
                      playing={playing}
                      dragIdx={dragIdx !== null && dragIdx >= run.start && dragIdx < run.end}
                      dragBlocked={dragIdx !== null && !dragInThisGroup}
                      groupColor={groupColor}
                      onClick={() => onClickChord(c, run.beats)}
                      onDragStart={() => onDragStart(run.start)}
                      onDragOver={onDragOver}
                      onDrop={() => onDrop(run.start)}
                      onDragEnd={onDragEnd}
                      onDelete={() => {
                        const indices: number[] = [];
                        for (let k = run.start; k < run.end; k++) indices.push(k);
                        onDeleteRun(indices);
                      }}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default memo(ChordGrid);
