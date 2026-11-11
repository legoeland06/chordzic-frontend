/**
 * stateSync — canal d'observation d'état entre plusieurs clients chordZIC.
 *
 * RÈGLE ABSOLUE : en poste unique, ce module ne doit RIEN changer.
 *   • il n'émet que des messages d'état (tempo, signature, onglet…) ;
 *   • le serveur les rediffuse à tous, y compris à l'émetteur ;
 *   • l'émetteur ignore son propre écho grâce à `origin` ;
 *   • si le WebSocket est absent/indisponible, tout retombe silencieusement
 *     sur le comportement local (aucune erreur bloquante).
 *
 * Aucun état métier n'est détenu ici : les composants restent la source de
 * vérité de leur propre état.
 */

export type SyncMessage = {
  type: string;
  origin?: string;
  [key: string]: unknown;
};

const ORIGIN =
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `c-${Math.random().toString(36).slice(2)}-${Date.now()}`;

/** Vrai pendant l'application d'un message distant (évite le ping-pong). */
let applyingRemote = false;

let socket: WebSocket | null = null;
let started = false;
let retryMs = 1000;
const handlers = new Set<(m: SyncMessage) => void>();

function wsUrl(): string {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/ws`;
}

function connect(): void {
  if (typeof WebSocket === 'undefined' || socket) return;
  let ws: WebSocket;
  try {
    ws = new WebSocket(wsUrl());
  } catch {
    return; // environnement sans WS : comportement local inchangé
  }
  socket = ws;

  ws.onopen = () => {
    retryMs = 1000;
  };
  ws.onmessage = (ev) => {
    let msg: SyncMessage;
    try {
      msg = JSON.parse(String(ev.data)) as SyncMessage;
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.origin === ORIGIN) return; // notre propre écho
    handlers.forEach((h) => {
      try {
        h(msg);
      } catch {
        /* un handler qui échoue ne doit jamais casser les autres */
      }
    });
  };
  ws.onclose = () => {
    socket = null;
    if (!started) return;
    const delay = retryMs;
    retryMs = Math.min(retryMs * 2, 15000);
    // Reconnexion silencieuse : l'app reste utilisable sans sync.
    window.setTimeout(() => {
      if (started) connect();
    }, delay);
  };
  ws.onerror = () => {
    try {
      ws.close();
    } catch {
      /* ignore */
    }
  };
}

/** Démarre la connexion (idempotent). À appeler une fois au montage. */
export function startSync(): void {
  if (started) return;
  started = true;
  connect();
}

/** Arrête la connexion (tests / démontage). */
export function stopSync(): void {
  started = false;
  const ws = socket;
  socket = null;
  try {
    ws?.close();
  } catch {
    /* ignore */
  }
}

/** Abonne un handler aux messages DISTANTS. Renvoie la fonction de désabonnement. */
export function onSync(handler: (m: SyncMessage) => void): () => void {
  handlers.add(handler);
  startSync();
  return () => {
    handlers.delete(handler);
  };
}

/**
 * Envoie un changement local. No-op si un message distant est en cours
 * d'application, ou si le canal n'est pas ouvert.
 */
export function sendSync(type: string, payload: Record<string, unknown> = {}): void {
  if (applyingRemote) return;
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  try {
    socket.send(JSON.stringify({ type, ...payload, origin: ORIGIN }));
  } catch {
    /* jamais bloquant */
  }
}

/**
 * Applique une modification venue d'un autre client en empêchant l'effet
 * local de la renvoyer (pas de ping-pong).
 */
export function applyRemote(apply: () => void): void {
  applyingRemote = true;
  try {
    apply();
  } finally {
    window.setTimeout(() => {
      applyingRemote = false;
    }, 50);
  }
}

/** Identifiant de ce client (diagnostic / tests). */
export function syncOrigin(): string {
  return ORIGIN;
}

/** Réinitialise l'état interne (tests uniquement). */
export function __resetStateSyncForTests(): void {
  stopSync();
  handlers.clear();
  applyingRemote = false;
  retryMs = 1000;
}
