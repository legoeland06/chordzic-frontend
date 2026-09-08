/**
 * ChordGrid — affichage visuel de la grille d'accords (mode Live).
 *
 * Depuis le 08/09 (demande Eric) : la grille est affichée en CAPSULES
 * carrées à bords arrondis, côte à côte (flex-wrap), GROUPÉES par la
 * structure du champ d'édition : chaque balise (<Intro>, <Couplet>,
 * <Refrain>, <Pont>…) forme un bloc avec son en-tête coloré ; les accords
 * hors balise forment un bloc sans en-tête. Le regroupement suit la même
 * grammaire que parseGrille (grilleGroups dans types/chord).
 *
 * Fonctionnalités conservées :
 * - clic sur une capsule = modal de détail de l'accord ;
 * - drag & drop = réordonner (désactivé pendant la lecture) ;
 * - ✕ = supprimer l'accord ;
 * - l'accord en cours de lecture est surligné (ring ambre) ;
 * - la durée est affichée (badge compact, libellé complet en title) et les
 *   notes restent visibles en micro-texte (complètes en title + modal).
 *
 * Règle « rien ne doit déborder » (Eric 08/09) : la taille de police du
 * chiffrage est calculée (capsuleChordFontPx) pour que le chiffrage tienne
 * TOUJOURS dans sa capsule — une ligne jusqu'à 10 caractères, deux lignes
 * au-delà ; les notes sont tronquées (…), contenu complet au survol/clic.
 */
import { memo, useMemo } from 'react';
import { ChordData, durationLabel, getChordColor, grilleGroups } from '../types/chord';
import { capsuleChordFontPx, compactDuration } from '../lib/chordCapsule';
import { sectionLabel } from '../lib/grilleSections';

/** Palette des GROUPES quand la structure est claire (au moins une balise) :
 *  chaque bloc (<Couplet> 1, <Refrain>, <Couplet> 2…) a sa propre couleur,
 *  partagée par tous ses accords — deux groupes sont toujours distincts,
 *  même avec le même tag (demande Eric 08/09). Teintes vives (fond sombre). */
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
  dragIdx: number | null;     // Index de l'élément en cours de drag
  tempo: number;
  onClickChord: (c: ChordData) => void;       // Ouvre le modal de détail
  onDragStart: (idx: number) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (idx: number) => void;
  onDragEnd: () => void;
  onDeleteChord: (idx: number) => void;
}

/** Une capsule d'accord (64×64, bord arrondi) — tout le contenu tient à
 *  l'intérieur, rien ne déborde. */
function ChordCapsule({ chord, idx, highlighted, playing, dragIdx, dragBlocked, onClickChord, onDragStart, onDragOver, onDrop, onDragEnd, onDeleteChord, groupColor }: {
  chord: ChordData;
  idx: number;
  highlighted: boolean;
  playing: boolean;
  dragIdx: boolean;
  /** Vrai quand un drag est en cours mais que CETTE capsule est hors du
   *  groupe source : le drop y est refusé (le réordonnancement reste dans
   *  le bloc — la structure est préservée). */
  dragBlocked: boolean;
  onClickChord: (c: ChordData) => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
  onDragEnd: () => void;
  onDeleteChord: () => void;
  groupColor: string | null;
}) {
  const isSilence = chord.chiffrage === '_';
  // Couleur : en structure claire, TOUS les accords du groupe partagent la
  // couleur du bloc ; sinon (grille libre) palette cyclique par accord.
  const color = isSilence ? '#4b5563' : groupColor ?? getChordColor(idx);
  const label = isSilence ? '—' : chord.chiffrage;
  const fontPx = capsuleChordFontPx(label);
  const full = isSilence
    ? `Silence — ${durationLabel(chord.time)}`
    : `${chord.chiffrage} — ${durationLabel(chord.time)}${chord.notes.length > 0 ? ` · notes : ${chord.notes.join(' ')}` : ''}`;

  return (
    <div
      draggable={!playing}
      onDragStart={onDragStart}
      onDragOver={(e) => { if (!dragBlocked) onDragOver(e); }}
      onDrop={() => { if (!dragBlocked) onDrop(); }}
      onDragEnd={onDragEnd}
      onClick={() => !isSilence && onClickChord(chord)}
      className={`relative w-16 h-16 shrink-0 rounded-xl border flex flex-col items-center justify-center select-none transition-all duration-150 ${
        highlighted
          ? 'bg-amber-400/15 ring-2 ring-amber-400/90 border-amber-300/60'
          : dragIdx
            ? 'opacity-40 bg-gray-800 border-gray-700'
            : 'hover:bg-white/[0.04] hover:border-white!'
      } ${!playing ? 'cursor-grab active:cursor-grabbing' : ''}`}
      style={{
        backgroundColor: highlighted || dragIdx ? undefined : groupColor ? hexToRgba(groupColor, 0.08) : undefined,
        borderColor: highlighted ? undefined : groupColor ? hexToRgba(groupColor, 0.5) : getChordColor(idx) + '4d', // 30 % alpha
      }}
      title={`${full}${!playing ? ' — glisser pour réordonner' : ''}`}
    >
      {/* Durée compacte (badge) — libellé complet dans le title de la capsule */}
      <span className="absolute top-[3px] left-1.5 text-[7px] font-mono leading-none text-gray-500 pointer-events-none">
        {compactDuration(chord.time)}
      </span>
      {/* Suppression (✕, discret — rouge au survol) */}
      <button
        onClick={(e) => { e.stopPropagation(); onDeleteChord(); }}
        className="absolute top-[1px] right-[2px] w-4 h-4 rounded text-[10px] leading-none text-gray-600 hover:text-red-400 hover:bg-red-950/40 flex items-center justify-center"
        title="Supprimer cet accord"
      >
        ✕
      </button>

      {/* Chiffrage : police auto pour tenir dans la capsule (2 lignes max
          pour les très longs chiffrages — jamais de débordement) */}
      <button
        onClick={(e) => { e.stopPropagation(); if (!isSilence) onClickChord(chord); }}
        className={`flex flex-col items-center justify-center min-w-0 max-w-full px-1 bg-transparent border-0 ${isSilence ? 'cursor-default' : 'cursor-pointer'}`}
        title="Voir les détails"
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
  onClickChord, onDragStart, onDragOver, onDrop, onDragEnd, onDeleteChord,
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
  // « Structure claire » = au moins une balise : chaque GROUPE reçoit alors
  // une couleur propre (deux couplets ≠ deux couleurs) — les accords d'un
  // même bloc la partagent. Sans balise : palette cyclique par accord.
  const structured = tagged > 0;
  // Groupe contenant l'accord en cours de drag (−1 si aucun drag) : sert à
  // restreindre le drop au bloc d'origine. Calcul direct (pas de hook — le
  // composant peut rendre null avant, l'ordre des hooks doit rester stable).
  const dragGroup = dragIdx === null ? -1 : groups.findIndex(g => g.indices.includes(dragIdx));
  const tagCount: Record<string, number> = {};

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

      {/* Blocs de capsules : une section du champ d'édition = un groupe.
          Le drag & drop réordonne AU SEIN du bloc d'origine : déposer sur
          un autre groupe est refusé (structure préservée). */}
      <div className="px-4 py-3">
        {groups.map((g, gi) => {
          const tag = g.tag;
          const isTagged = tag !== null;
          const occ = isTagged ? (tagCount[tag!] = (tagCount[tag!] ?? 0) + 1) : 0;
          const label = isTagged ? sectionLabel(tag!, occ) : '';
          const groupColor = structured ? GROUP_COLORS[gi % GROUP_COLORS.length] : null;
          // Groupe de l'accord en cours de drag : les autres groupes refusent
          // le drop (dragBlocked) — réordonner ne traverse jamais un bloc.
          const dragInThisGroup = dragIdx !== null && dragGroup === gi;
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
              <div className="flex flex-wrap gap-2">
                {g.indices.map(idx => {
                  const c = chords[idx];
                  if (!c) return null; // Garde-fou (index toujours alignés)
                  return (
                    <ChordCapsule
                      key={idx}
                      chord={c}
                      idx={idx}
                      highlighted={highlighted === idx}
                      playing={playing}
                      dragIdx={dragIdx === idx}
                      dragBlocked={dragIdx !== null && !dragInThisGroup}
                      groupColor={groupColor}
                      onClickChord={onClickChord}
                      onDragStart={() => onDragStart(idx)}
                      onDragOver={onDragOver}
                      onDrop={() => onDrop(idx)}
                      onDragEnd={onDragEnd}
                      onDeleteChord={() => onDeleteChord(idx)}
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
