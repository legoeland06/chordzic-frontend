/**
 * ChordGrid — affichage visuel de la grille d'accords (vue Piano).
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
import { ChordData, durationLabel, getChordColor, grilleGroups, mergeRepeatedGroups, DisplaySection } from '../types/chord';
import {
  CAPSULE_H,
  capsuleChordFontPx,
  compactBeats,
  contentMinWidthPx,
  runBeats,
  sameRun,
} from '../lib/chordCapsule';
import { sectionLabel } from '../lib/grilleSections';
import { couleurPiste } from '../lib/palette';
import { useTheme } from '../lib/theme';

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
  // Thème CLAIR : capsules plus foncées (elles se noyaient dans le blanc) —
  // teinte de fond renforcée, filet marqué et TEXTE assombri pour rester lisible.
  const theme = useTheme();
  const clair = theme === 'light';
  const couleurBase = isSilence ? '#4b5563' : groupColor ?? getChordColor(idx);
  const color = couleurPiste(couleurBase, theme);
  const fontPx = capsuleChordFontPx(label);
  // Largeur RESPONSIVE : durée × var(--cap-beat) (26 px/temps sur grand
  // écran, réduit par media query sur mobile — index.css .chordgrid), avec
  // un minimum = largeur du contenu (rien ne déborde) et 100 % max.
  const widthCss = `max(calc(${run.beats} * var(--cap-beat)), ${contentMinWidthPx(chord.chiffrage)}px)`;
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
      className={`chordgrid-capsule relative shrink-0 rounded-xl border flex flex-col items-center justify-center select-none transition-all duration-150 max-w-full ${
        highlighted
          ? 'bg-amber-400/15 ring-2 ring-amber-400/90 border-amber-300/60'
          : dragIdx
            ? 'opacity-40 bg-gray-800 border-gray-700'
            : 'hover:bg-white/[0.04] hover:border-white!'
      } ${!playing ? 'cursor-grab active:cursor-grabbing' : ''}`}
      style={{
        width: widthCss,
        height: `var(--cap-h, ${CAPSULE_H}px)`,
        backgroundColor: highlighted || dragIdx ? undefined : hexToRgba(couleurBase, clair ? 0.20 : groupColor ? 0.08 : 0.12),
        borderColor: highlighted ? undefined : hexToRgba(couleurBase, clair ? 0.75 : groupColor ? 0.5 : 0.3),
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
  // Sections AFFICHÉES : blocs ordonnés (par section du champ d'édition),
  // avec compactage des passages CONSÉCUTIFS identiques (« Couplet ×N » —
  // le contenu n'est dessiné qu'une fois, la lecture reste complète).
  // Garde-fou : si le décompte ne correspond pas à chords (input en cours
  // de resynchronisation, ex. debounce 300 ms), on replie sur un bloc
  // unique non groupé — les index restent alors exacts.
  const sections = useMemo(() => {
    if (chords.length === 0) return [];
    const g = grilleGroups(input);
    const total = g.reduce((a, x) => a + x.indices.length, 0);
    if (total === chords.length) return mergeRepeatedGroups(g, chords);
    return [{ tag: null, start: 0, len: chords.length, count: 1, end: chords.length }];
  }, [input, chords]);

  if (chords.length === 0) return null;

  const tagged = sections.filter(s => s.tag !== null).length;
  // « Structure claire » = au moins une balise : chaque SECTION affichée a
  // sa couleur.
  const structured = tagged > 0;
  // Section affichée contenant l'accord en cours de drag (−1 si aucun).
  const dragGroup = dragIdx === null
    ? -1
    : sections.findIndex(s => dragIdx >= s.start && dragIdx < s.end);
  const tagCount: Record<string, number> = {};

  /** Découpe le PASSAGE AFFICHÉ d'une section en RUNS fusionnés (accords
   *  identiques consécutifs — jamais à travers un en-tête de section). */
  const runsOf = (sec: DisplaySection): Run[] => {
    const runs: Run[] = [];
    const stop = sec.start + sec.len;
    let i = sec.start;
    while (i < stop) {
      let j = i + 1;
      while (j < stop && sameRun(chords[j], chords[i])) j += 1;
      runs.push({ start: i, end: j, beats: runBeats(j - i, chords[i].time) });
      i = j;
    }
    return runs;
  };

  /** Capsule active pendant la lecture : pour une section « ×N », la
   *  position de lecture (dans n'importe lequel des N passages) illumine la
   *  capsule correspondante du passage affiché (même position modulo). */
  const isActive = (sec: DisplaySection, run: Run): boolean => {
    if (highlighted < sec.start || highlighted >= sec.end) return false;
    const local = sec.count > 1
      ? (highlighted - sec.start) % sec.len
      : highlighted - sec.start;
    return local >= run.start - sec.start && local < run.end - sec.start;
  };

  return (
    <div className="chordgrid bg-gray-900 rounded-xl border border-gray-800 overflow-hidden">
      {/* En-tête avec infos session (responsif : les infos passent à la
          ligne sur petit écran, le hint « ↕ glisser » reste discret) */}
      <div className="px-4 py-3 border-b border-gray-800">
        <h2 className="text-sm font-bold text-blue-400 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 leading-snug">
          <span>📊 Session &nbsp;|&nbsp; {tempo} bpm &nbsp;·&nbsp; {chords.length} accords</span>
          <span className="text-[10px] text-gray-500 font-normal hidden sm:inline">
            ↕ glisser pour réordonner
            {tagged > 0 && ` · ${tagged} bloc${tagged > 1 ? 's' : ''} de structure`}
          </span>
        </h2>
      </div>

      {/* Sections affichées : une balise du champ d'édition = un bloc
          (×N quand N passages consécutifs sont identiques) */}
      <div className="px-4 py-3">
        {sections.map((sec, si) => {
          const tag = sec.tag;
          const isTagged = tag !== null;
          const occ = isTagged ? (tagCount[tag!] = (tagCount[tag!] ?? 0) + 1) : 0;
          const label = isTagged ? sectionLabel(tag!, occ) : '';
          const groupColor = structured ? GROUP_COLORS[si % GROUP_COLORS.length] : null;
          // Pendant un drag, seule la section source accepte les dépôts.
          const dragInThisGroup = dragIdx !== null && dragGroup === si;
          const runs = runsOf(sec);
          return (
            <div key={si} className={`${si > 0 ? 'mt-4' : ''}`}>
              {isTagged && (
                <div className="flex items-center gap-1.5 mb-2">
                  <span className="w-2 h-2 rounded-full" style={{ background: groupColor! }} />
                  <span
                    className="text-[10px] font-bold uppercase tracking-wider"
                    style={{ color: groupColor! }}
                  >
                    {label}
                  </span>
                  {sec.count > 1 && (
                    <span
                      className="px-1.5 py-px rounded-md text-[9px] font-bold leading-none"
                      style={{ background: hexToRgba(groupColor ?? '#888', 0.25), color: groupColor! }}
                      title={`${sec.count} passages identiques consécutifs — joués ${sec.count} fois (la durée du morceau ne change pas)`}
                    >
                      ×{sec.count}
                    </span>
                  )}
                  <span className="text-[9px] text-gray-600 font-mono">
                    {sec.len} accord{sec.len > 1 ? 's' : ''}{sec.count > 1 ? ` ×${sec.count}` : ''}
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
                      highlighted={isActive(sec, run)}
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
