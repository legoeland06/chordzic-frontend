/**
 * ChordInput — zone de texte pour la saisie des accords avec autocomplétion.
 *
 * Fonctionnalités :
 * - Saisie libre au format "4:Cm7 2:FM7 4:G7 4:C"
 * - Autocomplétion intelligente avec Tab/Enter/↑/↓
 * - Suggestions basées sur la bibliothèque QUALITY_INTERVALS (70+ qualités)
 * - Détection du token courant à la position du curseur
 * - Propose le dernier accord tapé quand on tape juste "4:"
 *
 * La logique d'autocomplétion est importée depuis lib/autocomplete.ts
 * pour éviter la duplication avec ChordApp.tsx et ChordDetailModal.tsx.
 */
import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  expandTagSuggestion, getCurrentToken, getPointAnnotationSuggestions,
  getSuggestions, getTagSuggestions, isAutoClosedTag, replaceToken, validateTags,
} from '../lib/autocomplete';
import { fetchAnnotations } from '../lib/annotations';
import { highlightGrille } from '../lib/grilleHighlight';
import type { HighlightSegment } from '../lib/grilleHighlight';

interface ChordInputProps {
  input: string;
  onChange: (val: string) => void;
  /** Ref partagée vers la position du curseur ({start, end}) — mise à jour à
   * chaque déplacement/clic/saisie. Permet au parent (insertion LivePiano /
   * GraphChord) d'insérer AU CURSEUR au lieu de la fin du champ. */
  cursorRef?: React.MutableRefObject<{ start: number; end: number }>;
  /** Appelé quand le champ prend le focus (le panneau Annotations s'ouvre). */
  onFocus?: () => void;
  /** Position de curseur DEMANDÉE par le parent (insertion d'une annotation) :
   *  le champ se focalise, place le caret à cette position, puis la ref est
   *  remise à null. */
  caretRequestRef?: React.MutableRefObject<number | null>;
  /** Position du curseur (pour les suggestions contextuelles). */
  onCursorChange?: (pos: number) => void;
}

/** Classe CSS d'un segment coloré (demande Eric 30/10/2026). */
function segmentClass(s: HighlightSegment): string {
  switch (s.kind) {
    case 'tag-struct': return `font-bold text-amber-300${s.closing ? ' opacity-70' : ''}`;
    case 'tag-style': return `font-bold text-violet-300${s.closing ? ' opacity-70' : ''}`;
    case 'tag-self': return 'font-bold text-cyan-300';
    case 'comment': return 'italic text-emerald-400/80';
    default: return 'text-gray-100';
  }
}

export default function ChordInput({ input, onChange, cursorRef, onFocus, caretRequestRef, onCursorChange }: ChordInputProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** Synchronise la ref partagée avec la sélection courante du textarea. */
  const syncCursor = useCallback(() => {
    if (!inputRef.current) return;
    const sel = {
      start: inputRef.current.selectionStart,
      end: inputRef.current.selectionEnd,
    };
    if (cursorRef) cursorRef.current = sel;
    onCursorChange?.(sel.start);
  }, [cursorRef, onCursorChange]);
  const [lastChiffrage] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestIdx, setSuggestIdx] = useState(0);
  const [suggestToken, setSuggestToken] = useState<{start:number;end:number} | null>(null);
  /** Suggestions d'ANNOTATIONS (catalogue moteur) et validation des balises. */
  const [annotationTags, setAnnotationTags] = useState<string[]>([]);
  const [validation, setValidation] = useState<string | null>(null);
  /** Texte découpé pour le CALQUE coloré (une entrée par ligne). */
  const segments = highlightGrille(input);

  /** Charge le catalogue d'annotations À LA DEMANDE (première balise tapée)
   *  — ne perturbe pas le cache/partage du panneau Annotations au montage. */
  const loadAnnotationTags = useCallback(() => {
    if (annotationTags.length > 0) return;
    fetchAnnotations()
      .then(list => {
        const tags = list.flatMap(a => [`<${a.label}>`, `</${a.label}>`, `** ${a.label}`]);
        if (list.some(a => a.kind === 'TRANSPO')) {
          tags.push('<TRANSPO +4>', '</TRANSPO +4>', '<TRANSPO -3>', '</TRANSPO -3>');
        }
        setAnnotationTags([...new Set(tags)]);
      })
      .catch(() => { /* serveur indisponible : complétion des accords seuls */ });
  }, [annotationTags.length]);

  // Curseur DEMANDÉ par le parent (insertion d'annotation) : on focalise le
  // champ et on place le caret à la position demandée. Vérifié à CHAQUE rendu
  // (sans tableau de dépendances) : l'insertion peut réécrire un texte
  // identique tout en demandant un caret précis.
  useEffect(() => {
    const pos = caretRequestRef?.current;
    if (pos === null || pos === undefined || !inputRef.current) return;
    if (caretRequestRef) caretRequestRef.current = null;
    const p = Math.max(0, Math.min(pos, input.length));
    inputRef.current.focus();
    inputRef.current.setSelectionRange(p, p);
    if (cursorRef) cursorRef.current = { start: p, end: p };
  });

  // AUTO-EXTENSION : la hauteur du textarea suit son contenu (pas de slider
  // interne, pas de poignée de resize). La page/le panneau grandit.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(150, el.scrollHeight)}px`;
  }, [input]);

  /** Applique la suggestion sélectionnée : remplace le token + repositionne
   *  le curseur. Les balises ouvrantes (sauf <Titre>) insèrent aussi leur
   *  fermeture avec une ligne intérieure indentée de 4 espaces. */
  const applySuggestion = useCallback((suggestion: string) => {
    if (!suggestToken) return;
    const { text, cursorOffset } = expandTagSuggestion(suggestion);
    const newInput = replaceToken(input, suggestToken.start, suggestToken.end, text);
    onChange(newInput);
    setSuggestions([]);
    setSuggestToken(null);
    const newCursor = suggestToken.start + cursorOffset;
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(newCursor, newCursor);
        if (cursorRef) cursorRef.current = { start: newCursor, end: newCursor };
      }
    });
  }, [input, suggestToken, onChange, cursorRef]);

  /** Gère la saisie : met à jour le texte + recalcule les suggestions. */
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const cursor = e.target.selectionStart ?? val.length;
    const before = val.slice(0, cursor);

    // FERMETURE AUTOMATIQUE (demande Eric 23/10) : taper « <Tag> » insère
    // aussitôt la paire `<Tag>\n    \n</Tag>` — pour TOUTES les balises,
    // comme <Intro>/<Couplet>. Jamais pour <Titre> ni <TEMPO n> (autonome),
    // et jamais si la fermeture existe déjà après le curseur (édition d'un
    // bloc existant).
    const justTyped = /(^|[\s])(<([A-Za-z][A-Za-z0-9 +-]*)>)$/.exec(before);
    if (justTyped && isAutoClosedTag(justTyped[2])) {
      const name = justTyped[3].trim();
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const after = val.slice(cursor);
      if (!new RegExp(`</\\s*${escaped}\\s*>`, 'i').test(after)) {
        const closing = `\n    \n</${name}>`;
        const newVal = val.slice(0, cursor) + closing + after;
        onChange(newVal);
        const pos = cursor + 5; // après « \n    »
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.setSelectionRange(pos, pos);
            if (cursorRef) cursorRef.current = { start: pos, end: pos };
          }
        });
        setValidation(validateTags(newVal));
        return;
      }
    }

    onChange(val);
    syncCursor();
    setValidation(validateTags(val));

    // 1) BROUILLON DE BALISE (`<…`, multi-mots compris) → catalogue.
    const tag = /<([^<>\n]*)$/.exec(before);
    if (tag) {
      loadAnnotationTags();
      const start = before.lastIndexOf('<');
      const results = getTagSuggestions(tag[1], annotationTags);
      setSuggestions(results);
      setSuggestIdx(0);
      setSuggestToken(results.length > 0 ? { start, end: cursor } : null);
      return;
    }

    // 2) ANNOTATION PONCTUELLE (`** …`) → catalogue.
    const point = /\*\*\s*([A-Za-zÀ-ÿ0-9' -]*)$/.exec(before);
    if (point && !point[1].includes('\n')) {
      loadAnnotationTags();
      const start = before.lastIndexOf('**');
      const results = getPointAnnotationSuggestions(point[1], annotationTags);
      setSuggestions(results);
      setSuggestIdx(0);
      setSuggestToken(results.length > 0 ? { start, end: cursor } : null);
      return;
    }

    // 3) ACCORD (comportement historique).
    const { start, end, token } = getCurrentToken(val, cursor);
    const results = getSuggestions(token, lastChiffrage);
    setSuggestions(results);
    setSuggestIdx(0);
    setSuggestToken(results.length > 0 ? { start, end } : null);
  };

  /** Gère les touches : Tab/Enter valider, ↑↓ navigation, Esc fermer. */
  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Composition IME en cours : Entrée/Tab servent à confirmer la composition.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (suggestions.length === 0) return;

    if (e.key === 'Tab' || e.key === 'Enter') {
      e.preventDefault();
      applySuggestion(suggestions[suggestIdx]);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSuggestIdx(prev => Math.min(prev + 1, suggestions.length - 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSuggestIdx(prev => Math.max(prev - 1, 0));
      return;
    }
    if (e.key === 'Escape') {
      setSuggestions([]);
      setSuggestToken(null);
      return;
    }
  };

  return (
    <div className="bg-gray-900 rounded-xl border border-gray-800 p-4 mb-4 relative">
      {/* Label descriptif */}
      <label className="text-xs text-gray-500 mb-2 block font-mono">
        Accords (ex: 4:Cm7 2:FM7 4:G7 4:C) —{' '}
        <span className="text-blue-400">Tab</span> pour compléter ·{' '}
        <span className="text-emerald-400">**</span> = commentaire ·{' '}
        <span className="text-amber-400">&lt;Intro&gt; &lt;Couplet&gt;…</span> = structure
      </label>

      {/* Zone de texte + CALQUE de coloration : le textarea garde la saisie
          et le curseur (texte transparent, caret visible) ; le calque affiche
          les mêmes caractères, typés. Métriques IDENTIQUES (font-mono, même
          taille, même padding, white-space pre-wrap) — sinon le texte
          coloré se décale de la saisie. */}
      <div className="relative">
        <pre
          aria-hidden="true"
          data-testid="grille-highlight"
          className="absolute inset-0 m-0 bg-gray-800 text-sm font-mono px-4 py-3 rounded-lg border border-transparent whitespace-pre-wrap break-words pointer-events-none overflow-hidden"
        >
          {segments.map((line, i) => (
            <span key={i}>
              {line.map((s, j) => (
                <span key={j} className={segmentClass(s)}>{s.text}</span>
              ))}
              {i < segments.length - 1 ? '\n' : null}
            </span>
          ))}
        </pre>
        <textarea
          ref={inputRef}
          value={input}
          onChange={handleInputChange}
          onSelect={syncCursor}
          onClick={syncCursor}
          onFocus={onFocus}
          onKeyUp={syncCursor}
          onKeyDown={handleInputKeyDown}
          onBlur={() => {
            setTimeout(() => { setSuggestions([]); setSuggestToken(null); }, 200);
          }}
          rows={9}
          className="relative w-full bg-transparent text-sm font-mono px-4 py-3 rounded-lg border border-gray-700 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none resize-none overflow-hidden min-h-[150px] caret-white placeholder:text-gray-500 whitespace-pre-wrap break-words"
          style={{ color: 'transparent', caretColor: '#ffffff' }}
          placeholder={'<Titre>Ma chanson</Titre>\n<Intro>\n4:Cm7 2:FM7 4:G7 4:C\n</Intro>\n** Paroles du couplet'}
        />
      </div>

      {/* Validation des balises au fil de la frappe */}
      {validation && (
        <div className="text-[11px] text-amber-300 mt-1 px-1">⚠ {validation}</div>
      )}

      {/* Dropdown de suggestions */}
      {suggestions.length > 0 && suggestToken && (
        <div
          className="absolute left-4 z-50 mt-1 bg-gray-800 border border-gray-700 rounded-lg shadow-xl overflow-hidden"
          style={{ top: '100%', minWidth: 160, maxHeight: 280 }}
        >
          {suggestions.map((s, i) => (
            <button
              key={s}
              onMouseDown={(e) => { e.preventDefault(); applySuggestion(s); }}
              className={`w-full text-left px-4 py-2 text-xs font-mono transition-colors ${
                i === suggestIdx ? 'bg-blue-700 text-white' : 'text-gray-300 hover:bg-gray-700'
              }`}
            >
              {s}
            </button>
          ))}
          <div className="px-4 py-1.5 text-[10px] text-gray-500 border-t border-gray-700">
            ↑↓ naviguer · Tab/Enter valider · Esc fermer
          </div>
        </div>
      )}
    </div>
  );
}
