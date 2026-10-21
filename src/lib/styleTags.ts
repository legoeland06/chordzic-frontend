/**
 * styleTags — STYLES LOCAUX par balises (18/10/2026).
 *
 * `<REGGAE>`, `<JAZZ>`, `<SALSA>` génèrent TOUS les instruments de la plage
 * dans ce style ; `<REGGAE DRUMS>` / `<REGGAE BASSE>` (idem JAZZ/SALSA) ne
 * visent que la batterie ou la basse. Le moteur applique le style ; le
 * frontend doit CRÉER les pistes manquantes pour que les notes soient
 * visibles et jouées.
 *
 * Le module est PUR (testable) : il ne touche ni au moteur ni à React.
 */
import { createTrack, type TrackConfig } from './audioEngine';

export type LocalStyle = 'reggae' | 'jazz' | 'salsa';
export type StyleScope = 'all' | 'drums' | 'bass';

export interface LocalStyleTag {
  style: LocalStyle;
  scope: StyleScope;
}

/** Normalise un libellé d'annotation en tokens MAJUSCULES (accents pliés). */
function tokens(raw: string): string[] {
  return String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);
}

/** Détecte un style local dans une annotation (null si ce n'en est pas un). */
export function parseStyleTag(raw: string | null | undefined): LocalStyleTag | null {
  if (!raw) return null;
  const t = tokens(raw);
  const style: LocalStyle | null =
    t.includes('REGGAE') ? 'reggae'
      : t.includes('JAZZ') ? 'jazz'
        : t.includes('SALSA') ? 'salsa'
          : null;
  if (!style) return null;
  const scope: StyleScope =
    t.includes('DRUMS') || t.includes('DRUM') || t.includes('BATTERIE') ? 'drums'
      : t.includes('BASSE') || t.includes('BASS') ? 'bass'
        : 'all';
  return { style, scope };
}

/** Toutes les balises de style présentes dans une structure. */
export function styleTagsFromStructure(
  structure: { mark?: string | null }[],
): LocalStyleTag[] {
  const out: LocalStyleTag[] = [];
  for (const e of structure) {
    const tag = parseStyleTag(e.mark);
    if (tag) out.push(tag);
  }
  return out;
}

/** Canaux à créer pour une liste de balises (l'ordre est stable). */
export function requiredChannels(tags: LocalStyleTag[]): number[] {
  const set = new Set<number>();
  for (const t of tags) {
    if (t.scope === 'drums') {
      set.add(9);
    } else if (t.scope === 'bass') {
      set.add(2);
    } else {
      // TOUS les instruments du style : Lead, Bass, Nappes, Drums, Accent, Percus.
      for (const ch of [0, 2, 3, 9, 4, 1]) set.add(ch);
    }
  }
  return [...set].sort((a, b) => a - b);
}

/** Réglages par défaut d'une piste créée pour un style local. */
export function styleTrackDefaults(style: LocalStyle, channel: number): Partial<TrackConfig> {
  switch (channel) {
    case 0: // Lead
      return {
        label: 'Lead',
        program: style === 'reggae' ? 27 : 0,
        volume: style === 'reggae' ? 55 : 70,
      };
    case 2: // Bass
      return {
        label: 'Bass',
        program: style === 'jazz' ? 32 : 33,
        volume: 78,
      };
    case 3: // Nappes
      return { label: 'Nappes', program: 48, volume: 60, mute: true };
    case 9: // Drums
      return { label: 'Drums', program: 1, volume: 90 };
    case 4: // Accent
      return {
        label: 'Accent',
        program: 2,
        volume: 45,
        mute: style !== 'reggae',
      };
    case 1: // Percus
      return {
        label: 'Percus',
        program: 0,
        volume: 80,
        drums: true,
        mute: style === 'jazz',
      };
    default:
      return { label: `Piste ${channel}`, program: 0, volume: 80 };
  }
}

/** Fabrique les pistes manquantes pour les balises de style. */
export function missingStyleTracks(
  tags: LocalStyleTag[],
  existing: Pick<TrackConfig, 'channel'>[],
): TrackConfig[] {
  const have = new Set(existing.map(t => t.channel));
  const out: TrackConfig[] = [];
  const byChannel = new Map<number, LocalStyle>();
  for (const t of tags) {
    const chs = t.scope === 'drums' ? [9] : t.scope === 'bass' ? [2] : [0, 2, 3, 9, 4, 1];
    for (const ch of chs) {
      if (!byChannel.has(ch)) byChannel.set(ch, t.style);
    }
  }
  for (const ch of [...byChannel.keys()].sort((a, b) => a - b)) {
    if (have.has(ch)) continue;
    out.push(createTrack(ch, styleTrackDefaults(byChannel.get(ch)!, ch)));
  }
  return out;
}


// ─── ISOLATIONS (« ONLY ») : création de la piste manquante ─────────────

/** Canal visé par une isolation (`<BASS ONLY>`, `<ONLY NAPPES>`…), ou null. */
export function parseOnlyTag(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const t = tokens(raw);
  const only = t.includes('ONLY') || t.includes('SEUL') || t.includes('SEULE')
    || t.includes('SEULES') || t.includes('SEULEMENT') || t.includes('UNIQUEMENT')
    || t.includes('JUSTE');
  if (!only) return null;
  if (t.includes('DRUMS') || t.includes('DRUM') || t.includes('BATTERIE') || t.includes('BATT')) return 9;
  if (t.includes('PERCUS') || t.includes('PERCUSSION') || t.includes('PERCUSSIONS')) return 1;
  if (t.includes('BASS') || t.includes('BASSE')) return 2;
  if (t.includes('SKANK') || t.includes('POMPE') || t.includes('LEAD')
    || t.includes('MELODIE') || t.includes('MELODY')) return 0;
  if (t.includes('NAPPES')) return 3;
  if (t.includes('ACCENT') || t.includes('APPUI')) return 4;
  return null;
}

/** Canaux à créer pour les isolations présentes dans la structure. */
export function onlyChannelsFromStructure(
  structure: { mark?: string | null }[],
): number[] {
  const set = new Set<number>();
  for (const e of structure) {
    const ch = parseOnlyTag(e.mark);
    if (ch !== null) set.add(ch);
  }
  return [...set].sort((a, b) => a - b);
}

/** Réglages par défaut d'une piste créée pour une isolation (non muette). */
export function onlyTrackDefaults(channel: number): Partial<TrackConfig> {
  switch (channel) {
    case 0: return { label: 'Lead', program: 0, volume: 70, mute: false };
    case 1: return { label: 'Percus', program: 0, volume: 80, mute: false, drums: true };
    case 2: return { label: 'Bass', program: 33, volume: 78, mute: false };
    case 3: return { label: 'Nappes', program: 48, volume: 60, mute: false };
    case 4: return { label: 'Accent', program: 2, volume: 45, mute: false };
    case 9: return { label: 'Drums', program: 1, volume: 90, mute: false };
    default: return { label: `Piste ${channel}`, program: 0, volume: 80, mute: false };
  }
}

/** Pistes manquantes pour les isolations ONLY. */
export function missingOnlyTracks(
  structure: { mark?: string | null }[],
  existing: Pick<TrackConfig, 'channel'>[],
): TrackConfig[] {
  const have = new Set(existing.map(t => t.channel));
  return onlyChannelsFromStructure(structure)
    .filter(ch => !have.has(ch))
    .map(ch => createTrack(ch, onlyTrackDefaults(ch)));
}
