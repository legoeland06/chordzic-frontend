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

/** Fiche envoyée au serveur (modale « Postes connectés »). */
export type ClientInfo = {
  name?: string;
  platform?: string;
  browser?: string;
  version?: string;
  audio_mode?: string;
  session?: string;
  revision?: number;
  transport?: string;
  tempo?: number;
  tab?: string;
  track?: number | null;
  rtt_ms?: number | null;
  audio_tracks?: number;
  volume?: number;
  reconnects?: number;
};

let clientInfo: ClientInfo = {};
let rttMs: number | null = null;
let reconnects = 0;
let pingTimer: number | null = null;
let hbTimer: number | null = null;

function bundleVersion(): string {
  if (typeof document === 'undefined') return 'dev';
  const src = document.querySelector('script[src*="/assets/index-"]')?.getAttribute('src') ?? '';
  const m = src.match(/index-([^.]+)\.js/);
  return m ? m[1] : 'dev';
}

function describeBrowser(): string {
  if (typeof navigator === 'undefined') return 'inconnu';
  const ua = navigator.userAgent;
  const edge = ua.match(/Edg\/(\d+)/);
  const chrome = ua.match(/Chrome\/(\d+)/);
  const firefox = ua.match(/Firefox\/(\d+)/);
  const safari = ua.match(/Version\/(\d+).*Safari/);
  if (edge) return `Edge ${edge[1]}`;
  if (firefox) return `Firefox ${firefox[1]}`;
  if (chrome) return `Chrome ${chrome[1]}`;
  if (safari) return `Safari ${safari[1]}`;
  return 'navigateur';
}

function describePlatform(): string {
  if (typeof navigator === 'undefined') return 'inconnu';
  const uaData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  return uaData?.platform || navigator.platform || 'inconnu';
}

// Fiche initiale (le nom peut être personnalisé plus tard).
clientInfo = {
  name: `${describePlatform()} · ${describeBrowser()}`,
  platform: describePlatform(),
  browser: describeBrowser(),
  version: bundleVersion(),
  reconnects: 0,
};

/** Met à jour la fiche locale (envoyée au prochain heartbeat). */
export function setClientInfo(partial: Partial<ClientInfo>): void {
  clientInfo = { ...clientInfo, ...partial };
}

function sendHello(): void {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ type: 'hello', id: ORIGIN, ...clientInfo }));
}

function sendHeartbeat(): void {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ type: 'heartbeat', id: ORIGIN, ...clientInfo, rtt_ms: rttMs, reconnects }));
}

function startTimers(): void {
  stopTimers();
  hbTimer = window.setInterval(sendHeartbeat, 2000);
  pingTimer = window.setInterval(() => {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'ping', t: Date.now() }));
    }
  }, 5000);
  // Premier ping immédiat pour afficher une latence rapidement.
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'ping', t: Date.now() }));
  }
}

function stopTimers(): void {
  if (hbTimer !== null) { window.clearInterval(hbTimer); hbTimer = null; }
  if (pingTimer !== null) { window.clearInterval(pingTimer); pingTimer = null; }
}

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
    sendHello();
    startTimers();
  };
  ws.onmessage = (ev) => {
    let msg: SyncMessage;
    try {
      msg = JSON.parse(String(ev.data)) as SyncMessage;
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'pong' && typeof msg.t === 'number') {
      rttMs = Math.max(0, Date.now() - msg.t);
      return;
    }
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
    stopTimers();
    reconnects += 1;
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
  rttMs = null;
}
