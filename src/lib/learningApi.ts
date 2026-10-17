/**
 * learningApi — client du MOTEUR d'APPRENTISSAGE (chordZIC).
 *
 * Le corpus d'exemples vit côté serveur dans `~/ChordZIC/corpus/` ; toutes
 * les opérations passent par les routes du serveur (aucune logique métier
 * ici) :
 *   - GET    /corpus            → liste des exemples
 *   - POST   /corpus            → ajoute un exemple (doc complet + `name`) puis ré-apprend
 *   - DELETE /corpus/<nom>      → retire un exemple puis ré-apprend
 *   - POST   /learn             → ré-apprend depuis tout le corpus
 *   - GET    /rules             → profil courant + état d'activation
 *   - POST   /rules-enabled     → active/désactive (+ pondération manuelle)
 *   - DELETE /rules             → efface le profil appris
 *   - GET    /rules-report      → rapport différentiel (JSON + texte lisible)
 */

export interface CorpusFile {
  file: string;
  /** Chemin relatif au corpus (`reggae/x.json`) — depuis le 18/10/2026 le
   *  corpus est organisé en sous-dossiers PAR STYLE. */
  path?: string;
  /** Style du sous-dossier (ou pattern déclaré pour un fichier racine). */
  style?: string;
  size: number;
  date: number;
  valid: boolean;
  pattern: string;
  groove: string;
  tempo: number;
  sig: string;
  measures: number;
  percussiveChannels: number[];
}

export interface SkippedFile {
  file: string;
  reason: string;
}

/** Rapport différentiel renvoyé par GET /rules-report. */
export interface RulesReport {
  ok: boolean;
  version: number;
  corpusHash: string;
  generatedAt: string;
  filesAnalyzed: number;
  filesSkipped: SkippedFile[];
  styles: unknown[];
  /** Rapport déjà mis en forme par le moteur (affichage direct). */
  text: string;
}

function base(url?: string): string {
  if (url) return url;
  if (typeof window !== 'undefined') return `${location.protocol}//${location.hostname}:4000`;
  return 'http://127.0.0.1:4000';
}

async function asJson(res: Response): Promise<Record<string, unknown>> {
  const j = (await res.json()) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(j.error ?? `HTTP ${res.status}`));
  return j;
}

export async function listCorpus(url?: string): Promise<CorpusFile[]> {
  const res = await fetch(`${base(url)}/corpus`);
  const j = await asJson(res);
  return (j.files as CorpusFile[]) ?? [];
}

/** Ajoute un document d'exemple (objet JSON complet, champ `name` requis). */
export async function addCorpus(doc: unknown, url?: string): Promise<void> {
  const res = await fetch(`${base(url)}/corpus`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(doc),
  });
  await asJson(res);
}

export async function deleteCorpus(name: string, url?: string): Promise<void> {
  const res = await fetch(`${base(url)}/corpus/${encodeURIComponent(name)}`, { method: 'DELETE' });
  await asJson(res);
}

export async function runLearn(url?: string): Promise<void> {
  const res = await fetch(`${base(url)}/learn`, { method: 'POST' });
  await asJson(res);
}

export interface RulesState {
  enabled: boolean;
  manualWeight: number;
  filesAnalyzed: number;
  styles: string[];
  /** Influence manuelle du profil (0..100 %) — `null` = automatique. */
  influence: number | null;
  /** Seuil de saturation (mesures) du mode automatique. */
  fullMeasures: number;
}

export async function getRulesState(url?: string): Promise<RulesState> {
  const res = await fetch(`${base(url)}/rules`);
  const j = await asJson(res);
  const r = (j.rules ?? {}) as Record<string, unknown>;
  const profile = (r.profile ?? {}) as Record<string, unknown>;
  const styles = Object.keys((profile.styles ?? {}) as Record<string, unknown>);
  return {
    enabled: Boolean(r.enabled),
    manualWeight: Number(r.manual_weight ?? 100),
    filesAnalyzed: Number(profile.files_analyzed ?? 0),
    styles,
    influence:
      r.influence === null || r.influence === undefined ? null : Number(r.influence),
    fullMeasures: Number(r.influence_full_measures ?? 6000),
  };
}

/** Règle l'INFLUENCE du profil sur le moteur (POST /rules-influence).
 *  `influence: null` = mode automatique (gradué par les données). */
export async function setRulesInfluence(
  influence: number | null,
  fullMeasures?: number,
  url?: string,
): Promise<void> {
  const body: Record<string, unknown> = {};
  if (influence === null) body.auto = true;
  else body.influence = influence;
  if (fullMeasures !== undefined) body.full_measures = fullMeasures;
  const res = await fetch(`${base(url)}/rules-influence`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  await asJson(res);
}

export async function setRulesEnabled(
  enabled: boolean,
  manualWeight?: number,
  url?: string,
): Promise<void> {
  const body: Record<string, unknown> = { enabled };
  if (manualWeight !== undefined) body.manual_weight = manualWeight;
  const res = await fetch(`${base(url)}/rules-enabled`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  await asJson(res);
}

export async function clearRules(url?: string): Promise<void> {
  const res = await fetch(`${base(url)}/rules`, { method: 'DELETE' });
  await asJson(res);
}

export async function getRulesReport(url?: string): Promise<RulesReport> {
  const res = await fetch(`${base(url)}/rules-report`);
  const j = await asJson(res);
  return {
    ok: Boolean(j.ok),
    version: Number(j.version ?? 0),
    corpusHash: String(j.corpusHash ?? ''),
    generatedAt: String(j.generatedAt ?? ''),
    filesAnalyzed: Number(j.filesAnalyzed ?? 0),
    filesSkipped: (j.filesSkipped as SkippedFile[]) ?? [],
    styles: (j.styles as unknown[]) ?? [],
    text: String(j.text ?? ''),
  };
}
