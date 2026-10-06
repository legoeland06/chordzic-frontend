/**
 * telemetry.ts — TÉLÉMÉTRIE D'USAGE (locale) de l'interface (demande Eric 07/10).
 *
 * BUT : savoir quels **contrôles** (boutons, curseurs, menus) sont réellement
 * utilisés, pour guider l'ergonomie. On compte des **interactions** et on les
 * agrège **localement** côté serveur (`POST /telemetry` → `~/ChordZIC/telemetry/
 * usage.json`). AUCUNE donnée ne quitte la machine : pas de contenu, pas d'URL,
 * pas d'identifiant — uniquement `kind | zone | libellé` du contrôle.
 *
 * PRINCIPE : un écouteur GLOBAL en phase de CAPTURE (pose une fois) — aucune
 * modification des composants n'est nécessaire. L'identifiant d'un contrôle est
 * déduit de `data-tel` (prioritaire) sinon de `aria-label` / `title` / texte.
 *
 * Désactivable : `localStorage['chordzic_telemetry'] = 'off'`.
 */
import { backendUrl } from './chordUtils';

const FLAG_KEY = 'chordzic_telemetry';
const FLUSH_MS = 5000;
const MAX_LABEL = 60;

interface Ev { kind: string; id: string }

let started = false;
let timer: ReturnType<typeof setInterval> | null = null;
/** Compteurs en attente d'envoi : clé `kind|zone|label` → {count}. */
const pending = new Map<string, { kind: string; id: string; count: number }>();

/** La télémétrie est-elle active ? (désactivable : `chordzic_telemetry=off`). */
export function telemetryEnabled(): boolean {
  try {
    return localStorage.getItem(FLAG_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Active/désactive la télémétrie (persisté). */
export function setTelemetryEnabled(on: boolean): void {
  try {
    localStorage.setItem(FLAG_KEY, on ? 'on' : 'off');
  } catch {
    /* localStorage indisponible : on ne fait rien */
  }
}

/** Normalise un libellé (espaces, longueur). */
function norm(s: string): string {
  return (s ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL);
}

/** Libellé du contrôle : `data-tel` prioritaire, sinon aria-label / title / texte. */
export function controlLabel(el: Element): string {
  const tel = el.closest('[data-tel]');
  if (tel) return norm(tel.getAttribute('data-tel') || '');
  const aria = el.getAttribute('aria-label');
  if (aria) return norm(aria);
  const title = el.getAttribute('title');
  if (title) return norm(title);
  const txt = (el.textContent || '');
  if (txt.trim()) return norm(txt);
  return norm(el.getAttribute('name') || el.getAttribute('id') || '');
}

/** Zone (panel) englobante : `data-tel-zone` sinon `data-panel-id`, sinon ''. */
export function controlZone(el: Element): string {
  const z = el.closest('[data-tel-zone]');
  if (z) return norm(z.getAttribute('data-tel-zone') || '');
  const p = el.closest('[data-panel-id]');
  if (p) return `panel:${norm(p.getAttribute('data-panel-id') || '')}`;
  return '';
}

/** Identifiant d'un contrôle : `zone|label` (chaîne vide si non identifiable). */
export function controlId(el: Element): string {
  const label = controlLabel(el);
  if (!label) return '';
  const zone = controlZone(el);
  return zone ? `${zone}|${label}` : label;
}

/** Enregistre une interaction (comptée en mémoire, envoyée par lots). */
export function record(kind: string, id: string): void {
  if (!telemetryEnabled() || !id) return;
  const key = `${kind}|${id}`;
  const cur = pending.get(key);
  if (cur) cur.count += 1;
  else pending.set(key, { kind, id, count: 1 });
  if (pending.size >= 40) void flush();
}

/** Cibles cliquables reconnues (élément le plus proche). */
const CLICKABLE = 'button,[role="button"],a[href],summary,[data-tel],input[type="checkbox"],input[type="radio"]';
/** Cibles « réglage » (curseurs, menus déroulants). */
const CHANGERS = 'input[type="range"],select';

function onClick(ev: Event): void {
  const t = ev.target as Element | null;
  if (!t || !(t instanceof Element)) return;
  const el = t.closest(CLICKABLE);
  if (!el) return;
  const id = controlId(el);
  if (id) record('click', id);
}

function onChange(ev: Event): void {
  const t = ev.target as Element | null;
  if (!t || !(t instanceof Element)) return;
  const el = t.closest(CHANGERS);
  if (!el) return;
  const id = controlId(el);
  if (!id) return;
  const kind = (el as HTMLInputElement).type === 'range' ? 'range' : 'select';
  record(kind, id);
}

/** Envoie les compteurs en attente (best-effort, ne bloque jamais l'UI). */
export async function flush(): Promise<void> {
  if (pending.size === 0) return;
  const events: Ev[] = [];
  for (const [, v] of pending) {
    for (let i = 0; i < Math.min(v.count, 1000); i++) events.push({ kind: v.kind, id: v.id });
  }
  pending.clear();
  try {
    await fetch(`${backendUrl()}/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events }),
      keepalive: true,
    });
  } catch {
    /* réseau/serveur indisponible : on abandonne ce lot (pas de reprise) */
  }
}

/** Installe les écouteurs globaux (une seule fois). */
export function initTelemetry(): void {
  if (started || typeof document === 'undefined') return;
  started = true;
  document.addEventListener('click', onClick, true);
  document.addEventListener('change', onChange, true);
  timer = setInterval(() => void flush(), FLUSH_MS);
  // Dernier envoi à la fermeture de l'onglet.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
  });
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => void flush());
  }
}

/** Arrête les écouteurs (tests). */
export function stopTelemetry(): void {
  if (timer) clearInterval(timer);
  timer = null;
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('change', onChange, true);
  }
  started = false;
}

/** Réinitialise l'état interne (tests) — retire aussi les écouteurs. */
export function __resetTelemetryForTests(): void {
  pending.clear();
  if (timer) clearInterval(timer);
  timer = null;
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('change', onChange, true);
  }
  started = false;
}
