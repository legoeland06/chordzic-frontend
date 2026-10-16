/**
 * importGrillePdf — client du bouton « Grille PDF » de chordZIC.
 *
 * Le PDF part en **body brut** (comme /audio-upload), son nom dans le header
 * `x-filename` ; c'est le SERVEUR qui décide du mode (voir
 * `server-rs/src/routes/pdf_import.rs`) :
 *
 *  - `kind: 'text'` + `source: 'metadata'` : le PDF a été écrit par chordZIC →
 *    la grille source ET les réglages sont dans ses métadonnées → restitution
 *    **exacte** (durées, structure, citations `<A/>`, tempo, signature…) ;
 *  - `kind: 'text'` + `source: 'texte'` : chart avec couche texte → accords
 *    reconnus dans l'ordre de lecture, **une mesure par accord** → les durées
 *    sont à ajuster (le message le dit) ;
 *  - `kind: 'scan'` : aucune couche texte (Real Book…) → les accords n'existent
 *    qu'en pixels, la lecture demande la VISION : rien n'est extrait ;
 *  - `kind: 'aucun'` : du texte, mais aucun symbole d'accord reconnu.
 */
import { backendUrl } from './chordUtils';

/** Plafond côté client (le serveur accepte 64 Mio de corps). */
export const PDF_IMPORT_MAX_BYTES = 32 * 1024 * 1024;

export interface PdfImportResult {
  kind: 'text' | 'scan' | 'aucun';
  /** Provenance des accords : métadonnées chordZIC (exact) ou texte du PDF. */
  source?: 'metadata' | 'texte';
  /** Grille prête à mettre dans le champ d'édition (quand kind = 'text'). */
  input?: string;
  chords?: number;
  /** Réglages retrouvés (« metadata » uniquement) — absents sinon. */
  tempo?: number | null;
  sig?: string | null;
  pattern?: string | null;
  groove?: string | null;
  /** Message lisible pour l'utilisateur, quel que soit le cas. */
  message: string;
}

/**
 * Envoie un PDF au serveur et rend son verdict.
 * Lève une Error (message affichable) si le fichier est refusé.
 */
export async function importGrillePdf(file: File): Promise<PdfImportResult> {
  if (file.size > PDF_IMPORT_MAX_BYTES) {
    throw new Error(
      `PDF trop gros (${Math.round(file.size / 1024 / 1024)} Mio) — maximum ` +
        `${PDF_IMPORT_MAX_BYTES / 1024 / 1024} Mio.`,
    );
  }
  const body = await file.arrayBuffer();
  const res = await fetch(`${backendUrl()}/import-grille-pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/pdf', 'x-filename': file.name },
    body,
  });
  const data = (await res.json().catch(() => null)) as PdfImportResult | null;
  if (!res.ok || !data) {
    throw new Error(data?.message ?? `Import PDF refusé (HTTP ${res.status}).`);
  }
  return data;
}
