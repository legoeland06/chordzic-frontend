/**
 * export4musicians.ts — « Export4Musicians » (demande Eric 26/09/2026).
 *
 * But : exporter le morceau en MP3 SANS une piste, pour qu'un musicien
 * travaille sa partie sur l'accompagnement (ex. le bassiste monte sa ligne
 * sans la basse). L'utilisateur coche une ou plusieurs pistes dans une
 * modale ; CHAQUE piste cochée produit UN fichier — le mix complet privé de
 * cette seule piste — nommé `<morceau>_<tempo>_<piste>_LESS.mp3`.
 *
 * Ce module est PUR (aucune E/S, aucun DOM) : il construit la liste des
 * pistes exportables, gère la sélection, calcule les mutes à appliquer au
 * rendu et nomme les fichiers. Il est consommé par ChordApp (orchestration)
 * et testé dans `export4musicians.test.ts` — la logique métier ne vit jamais
 * dans le composant.
 */
import { midiFileStem } from './midiExport';
import { formatTempo } from './tempo';

/** Type de piste exportable : piste MIDI générée, ou piste audio enregistrée. */
export type Export4Kind = 'midi' | 'audio';

/** Une entrée de la liste cochable. */
export interface Export4TrackItem {
  /** Identifiant STABLE de sélection : `midi:<canal>` ou `audio:<id>`. */
  id: string;
  kind: Export4Kind;
  label: string;
  /** Canal MIDI (kind = 'midi'). */
  channel?: number;
  /** Id de la piste audio (kind = 'audio'). */
  trackId?: string;
  /** Piste déjà muette dans le projet (badge informatif). */
  muted?: boolean;
  /** Piste de percussion (badge informatif). */
  drums?: boolean;
}

/** Source MIDI minimale (TrackConfig satisfait cette forme). */
export interface Export4MidiSource {
  channel: number;
  label: string;
  mute?: boolean;
  drums?: boolean;
}

/** Source audio minimale (AudioTrackState satisfait cette forme : `name`). */
export interface Export4AudioSource {
  id: string;
  name?: string;
  mute?: boolean;
}

export function midiItemId(channel: number): string {
  return `midi:${channel}`;
}

export function audioItemId(trackId: string): string {
  return `audio:${trackId}`;
}

/**
 * Liste ORDONNÉE des pistes exportables : les pistes MIDI (dans l'ordre du
 * projet) puis les pistes audio. Une piste MIDI porte son canal, une piste
 * audio son id.
 */
export function exportableTracks(
  midi: Export4MidiSource[],
  audio: Export4AudioSource[] = [],
): Export4TrackItem[] {
  const out: Export4TrackItem[] = midi.map(t => ({
    id: midiItemId(t.channel),
    kind: 'midi',
    label: t.label,
    channel: t.channel,
    muted: !!t.mute,
    drums: !!t.drums,
  }));
  for (const a of audio) {
    out.push({
      id: audioItemId(a.id),
      kind: 'audio',
      label: a.name?.trim() || 'Audio',
      trackId: a.id,
      muted: !!a.mute,
    });
  }
  return out;
}

/** Bascule un identifiant dans la sélection (renvoie un NOUVEAU tableau). */
export function toggleItem(selection: string[], id: string): string[] {
  return selection.includes(id) ? selection.filter(x => x !== id) : [...selection, id];
}

/**
 * « Tout cocher / tout décocher » : renvoie la sélection complète (ordre de la
 * liste) ou vide. Un état INDÉTERMINÉ (ni tout ni rien) reste possible côté UI.
 */
export function selectAll(items: Export4TrackItem[], selectAll: boolean): string[] {
  return selectAll ? items.map(i => i.id) : [];
}

/** Vrai si TOUTES les pistes sont cochées (case maître). */
export function allSelected(items: Export4TrackItem[], selection: string[]): boolean {
  return items.length > 0 && items.every(i => selection.includes(i.id));
}

/** Vrai si AU MOINS une piste est cochée (état indéterminé possible). */
export function someSelected(items: Export4TrackItem[], selection: string[]): boolean {
  return items.some(i => selection.includes(i.id));
}

/** Canaux MIDI à forcer MUETS pour cet export (pistes cochées de type MIDI). */
export function mutedMidiChannels(selected: Export4TrackItem[]): number[] {
  return selected
    .filter(i => i.kind === 'midi' && i.channel !== undefined)
    .map(i => i.channel as number);
}

/** Ids de pistes AUDIO à exclure du mix (pistes cochées de type audio). */
export function mutedAudioTrackIds(selected: Export4TrackItem[]): string[] {
  return selected
    .filter(i => i.kind === 'audio' && i.trackId !== undefined)
    .map(i => i.trackId as string);
}

/**
 * Copie des pistes « API » (payload de rendu) avec les canaux visés MUETS —
 * c'est ce mix amputé d'une piste qui sera exporté. Renvoie le tableau
 * d'origine si aucun canal n'est visé (comparaison par référence utile aux
 * mémoïsations).
 */
export function withMutedChannels<T extends { channel: number; mute?: boolean }>(
  apiTracks: T[],
  channels: number[],
): T[] {
  if (channels.length === 0) return apiTracks;
  const set = new Set(channels);
  return apiTracks.map(t => (set.has(t.channel) ? { ...t, mute: true } : t));
}

/** Clips audio à EXCLURE du mixage (ceux des pistes audio cochées). */
export function excludeAudioClips<T extends { trackId: string }>(
  clips: T[],
  trackIds: string[],
): T[] {
  if (trackIds.length === 0) return clips;
  const set = new Set(trackIds);
  return clips.filter(c => !set.has(c.trackId));
}

/**
 * Nom du fichier exporté : `<morceau>_<tempo>_<piste>_LESS.mp3`.
 * Le morceau et le libellé de piste passent par le MÊME assainissement que
 * les exports MIDI (`midiFileStem` : lettres/chiffres/accents, `_`/`-`,
 * suites de `_` réduites) → noms lisibles et sûrs sur tous les systèmes.
 */
export function export4FileName(song: string, tempo: number, trackLabel: string): string {
  const base = midiFileStem(song);
  const track = midiFileStem(trackLabel, 'piste');
  return `${base}_${formatTempo(tempo)}_${track}_LESS.mp3`;
}
