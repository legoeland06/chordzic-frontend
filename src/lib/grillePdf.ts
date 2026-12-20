/**
 * grillePdf — génération du PDF de présentation du morceau.
 *
 * Le champ d'édition est riche (demande Eric) : commentaires `**` (lyrics),
 * balises de structure (<Titre>, <Intro>, <Couplet>, <Refrain>, <Pont>…).
 * Le PDF les met en page : TITRE en gros (traits fins), métadonnées
 * (tempo/signature/style), STRUCTURE section par section — accords en
 * monospace (encre), paroles en couleur (vert sapin), titres de rubrique
 * en bleu nuit. Sans balises, la grille d'accords s'affiche en 2 colonnes.
 *
 * Design : A4, marges généreuses, grosses polices légères (Helvetica
 * normale, jamais de gras lourd), hairlines pour les séparateurs,
 * couleurs douces et lisibles sur fond blanc.
 */
import { jsPDF } from 'jspdf';
import { parseGrille, sectionContent } from '../types/chord';
// Couleurs de rubriques partagées avec ChordGrid (module léger, sans jsPDF).
import { SECTION_COLORS } from './grilleSections';
import { formatTempo } from './tempo';
export { SECTION_COLORS };

export interface GrillePdfMeta {
  /** Nom du projet (repli si pas de balise <Titre>). */
  titre?: string | null;
  tempo: number;
  sig: string;
  /** Style musical (pattern drums) : "reggae", "jazz", "pop", "rock"… */
  pattern?: string;
  /** Type rythmique : "ternaire" (triolets) ou "binaire" (croches). */
  groove?: string;
}

/** Préfixe des métadonnées chordZIC : la grille source + les réglages
 *  voyagent DANS le PDF (champ `Keywords`) → le bouton « Grille PDF » de
 *  l'app retrouve le morceau à l'identique (serveur :
 *  `server-rs/src/routes/pdf_import.rs`, client : `lib/importGrillePdf.ts`). */
export const CHORDZIC_INPUT_PREFIX = 'chordzic-input:';

/** base64 UTF-8 (`btoa` ne prend que du latin-1 : on passe par les octets). */
export function b64encodeUtf8(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Ligne typée du PDF : accords (monospace) ou texte libre (lyrics). */
export interface PdfLine {
  kind: 'chords' | 'text';
  content: string;
}

/** Section prête pour la mise en page. */
export interface PdfSection {
  tag: string;
  lines: PdfLine[];
}

/** Classe une ligne : le format « durée:accord » (4:Cm7) = accords, sinon
 *  du texte libre (paroles). Pur, testable. */
export function classifyLine(line: string): PdfLine {
  const trimmed = line.trim();
  return /^(\d+):/.test(trimmed)
    ? { kind: 'chords', content: trimmed }
    : { kind: 'text', content: trimmed };
}

/** Extrait le contenu du PDF depuis le champ d'édition : titre (<Titre>),
 *  sections structurées (accords/paroles typés), commentaires hors balises
 *  et grille complète. */
export function buildPdfSections(input: string): {
  titre: string;
  sections: PdfSection[];
  comments: string[];
  chords: { time: number; chiffrage: string }[];
} {
  const grille = parseGrille(input, 120);
  const titre = sectionContent(grille.sections, 'Titre');
  const sections: PdfSection[] = (grille.sections ?? [])
    .filter(s => s.tag !== 'Titre')
    .map(s => ({ tag: s.tag, lines: s.lines.map(classifyLine) }));
  const comments = grille.comments ?? [];
  const chords = grille.chords.map(c => ({ time: c.time, chiffrage: c.chiffrage }));
  return { titre, sections, comments, chords };
}

/** Nom de fichier sûr (accents retirés, espaces → tirets). */
export function pdfFileName(titre: string): string {
  const base = titre
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'morceau';
  return `${base}.pdf`;
}

/** Constantes de mise en page (A4). */
const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 20;

/** Version éclaircie d'une couleur RGB (pour la fine ligne sous les titres). */
function lighten(c: [number, number, number], t: number): [number, number, number] {
  return [
    Math.round(c[0] + (255 - c[0]) * t),
    Math.round(c[1] + (255 - c[1]) * t),
    Math.round(c[2] + (255 - c[2]) * t),
  ];
}

/** Compactage des répétitions pour le PDF (demande Eric 08/09) : N sections
 *  CONSÉCUTIVES identiques (même tag, mêmes lignes) ne sont imprimées qu'une
 *  fois — le titre porte « ×N ». Les sections vides ne sont jamais fusionnées.
 *  Pur, testable. */
export function mergePdfSections(sections: PdfSection[]): { sec: PdfSection; count: number }[] {
  const hasContent = (s: PdfSection) => s.lines.some(l => (l.content ?? '').trim() !== '');
  const out: { sec: PdfSection; count: number }[] = [];
  for (const sec of sections) {
    const last = out[out.length - 1];
    if (
      last && hasContent(sec) &&
      last.sec.tag === sec.tag &&
      JSON.stringify(last.sec.lines) === JSON.stringify(sec.lines)
    ) {
      last.count += 1;
    } else {
      out.push({ sec, count: 1 });
    }
  }
  return out;
}

/** Génère le PDF (jsPDF) du morceau construit dans le champ d'édition. */
export function buildGrillePdf(input: string, meta: GrillePdfMeta): jsPDF {
  const { titre, sections, comments, chords } = buildPdfSections(input);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  // Métadonnées chordZIC (round-trip) : la grille EXACTE + les réglages, en
  // base64 (latin-1 sûr) dans `Keywords`. Elles ne s'impriment pas.
  doc.setProperties({
    title: (titre || meta.titre || 'Sans titre').trim(),
    subject: 'chordZIC — grille',
    keywords:
      CHORDZIC_INPUT_PREFIX +
      b64encodeUtf8(
        JSON.stringify({
          v: 1,
          input,
          tempo: meta.tempo,
          sig: meta.sig,
          pattern: meta.pattern,
          groove: meta.groove,
        }),
      ),
  });
  const W = PAGE_W;
  const H = PAGE_H;
  const M = MARGIN;
  const maxY = H - M;
  let y = M;

  // Palette : encre principale, gris doux, bleu nuit (rubriques), vert
  // sapin (paroles/commentaires) — des couleurs distinctes, lisibles sur
  // fond blanc, sans agressivité.
  const INK: [number, number, number] = [15, 23, 42];
  const GRAY: [number, number, number] = [100, 116, 139];
  const BLUE: [number, number, number] = [37, 63, 140];
  const LYRICS: [number, number, number] = [22, 101, 52];

  // ── Titre (gros, léger — traits fins) ──
  const title = (titre || meta.titre || 'Sans titre').trim();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(30);
  doc.setTextColor(...INK);
  doc.text(title, W / 2, y, { align: 'center' });
  y += 4;
  doc.setDrawColor(...GRAY);
  doc.setLineWidth(0.25);
  doc.line(M, y, W - M, y);
  y += 9;

  // ── Métadonnées ──
  const typeLabel = (meta.groove || 'ternaire').toLowerCase() === 'binaire' ? 'binaire' : 'ternaire';
  const stylePart = meta.pattern ? `Style ${meta.pattern}  ·  ` : '';
  doc.setFontSize(10.5);
  doc.setTextColor(...GRAY);
  doc.text(`Tempo ${formatTempo(meta.tempo)} BPM  ·  Signature ${meta.sig}  ·  ${stylePart}Type ${typeLabel}  ·  ${chords.length} accord${chords.length > 1 ? 's' : ''}`, W / 2, y, { align: 'center' });
  y += 12;

  const newPageIfNeeded = (needed: number) => {
    if (y + needed > maxY) { doc.addPage(); y = M; }
  };

  // ── Structure : sections (lyrics + accords) ──
  const displaySections = sections.filter(s => s.lines.length > 0 || true);
  // Compactage des répétitions (demande Eric 08/09) : N sections
  // CONSÉCUTIVES identiques (même tag, mêmes lignes) ne sont imprimées
  // qu'UNE fois — le titre porte « ×N » (ergonomie de lecture ; la durée du
  // morceau n'est pas affectée). Les sections vides ne sont pas fusionnées.
  const mergedSections = mergePdfSections(displaySections);
  if (mergedSections.length > 0) {
    doc.setFontSize(11);
    doc.setTextColor(...GRAY);
    doc.text('STRUCTURE', M, y);
    y += 2;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(M, y, W - M, y);
    y += 6;

    for (const { sec, count } of mergedSections) {
      newPageIfNeeded(18);
      // Titre de section : capitales, léger, couleur propre au TYPE de
      // section (Intro bleu nuit, Couplet vert forêt, Refrain violet,
      // Pont orange…) + trait fin assorti éclairci. « ×N » = la section est
      // jouée N fois (contenu identique répété, imprimé une seule fois).
      const color = SECTION_COLORS[sec.tag] ?? BLUE;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(14);
      doc.setTextColor(...color);
      doc.text(`${sec.tag.toUpperCase()}${count > 1 ? ` ×${count}` : ''}`, M, y);
      y += 2.5;
      doc.setDrawColor(...lighten(color, 0.6));
      doc.setLineWidth(0.2);
      doc.line(M, y, M + 55, y);
      y += 6;

      for (const line of sec.lines) {
        if (!line.content) continue;
        newPageIfNeeded(7);
        if (line.kind === 'chords') {
          // Les ACCORDS adoptent la couleur de leur rubrique (demande Eric)
          doc.setFont('courier', 'normal');
          doc.setFontSize(12.5);
          doc.setTextColor(...color);
        } else {
          // Paroles / commentaires : couleur dédiée (vert sapin)
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(12);
          doc.setTextColor(...LYRICS);
        }
        doc.text(line.content, M, y);
        y += 6.5;
      }
      y += 4;
    }
  } else if (chords.length > 0) {
    // Pas de balises : la grille d'accords EST le contenu — rubrique
    // « GRILLE » + accords en 2 colonnes (monospace fin).
    newPageIfNeeded(18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(14);
    doc.setTextColor(...BLUE);
    doc.text('GRILLE', M, y);
    y += 2.5;
    doc.setDrawColor(191, 205, 240);
    doc.setLineWidth(0.2);
    doc.line(M, y, M + 55, y);
    y += 6;

    const colW = (W - 2 * M - 12) / 2;
    const labels = chords.map(c => `${c.time}:${c.chiffrage}`);
    doc.setFont('courier', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(...INK);
    let col = 0;
    let rowY = y;
    for (const label of labels) {
      const x = M + col * (colW + 12);
      if (rowY > maxY - 5) {
        doc.addPage();
        rowY = M;
      }
      doc.text(label, x, rowY);
      col++;
      if (col >= 2) { col = 0; rowY += 6; }
    }
  }

  // ── Commentaires HORS balises (lyrics libres, notes…) — rubrique
  // « NOTES » : les commentaires doivent apparaître dans le PDF aussi,
  // où qu'ils soient placés dans le champ d'édition. ──
  if (comments.length > 0) {
    newPageIfNeeded(18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(14);
    doc.setTextColor(...BLUE);
    doc.text('NOTES', M, y);
    y += 2.5;
    doc.setDrawColor(191, 205, 240);
    doc.setLineWidth(0.2);
    doc.line(M, y, M + 55, y);
    y += 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.setTextColor(...LYRICS);
    for (const comment of comments) {
      if (!comment) continue;
      newPageIfNeeded(7);
      doc.text(comment, M, y);
      y += 6.5;
    }
  }

  // ── Pied de page : page X/Y + génération ──
  const pages = doc.getNumberOfPages();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...GRAY);
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.text(`chordZIC  ·  ${p} / ${pages}`, W / 2, H - 8, { align: 'center' });
  }

  return doc;
}

/** Génère et TÉLÉCHARGE le PDF du morceau. */
export function downloadGrillePdf(input: string, meta: GrillePdfMeta): void {
  const doc = buildGrillePdf(input, meta);
  const { titre } = buildPdfSections(input);
  doc.save(pdfFileName(titre || meta.titre || 'morceau'));
}
