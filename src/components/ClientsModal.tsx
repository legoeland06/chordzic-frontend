import { useEffect, useState } from 'react';

type Client = {
  id: string;
  name: string;
  platform: string;
  browser: string;
  version: string;
  ip: string;
  connected_at: number;
  last_seen: number;
  audio_mode: string;
  session: string;
  revision: number;
  transport: string;
  tempo: number;
  tab: string;
  track: number | null;
  rtt_ms: number | null;
  audio_tracks?: number;
  volume?: number;
  reconnects?: number;
};

function hhmm(ts: number): string {
  try { return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  catch { return '—'; }
}

function ago(ts: number): string {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 2) return "à l'instant";
  if (s < 60) return `il y a ${s} s`;
  return `il y a ${Math.round(s / 60)} min`;
}

function transportLabel(t: string): string {
  if (t === 'playing') return '▶ en lecture';
  if (t === 'paused') return '⏸ pause';
  return '■ arrêté';
}

/**
 * Modale « Postes connectés » — ouverte depuis le badge 🟢 du transport.
 * Détails + actions ciblées (le serveur relaie, le poste concerné applique).
 */
export default function ClientsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [clients, setClients] = useState<Client[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch('/clients');
        if (r.ok) {
          const d = await r.json();
          if (alive) { setClients(Array.isArray(d) ? d : []); setError(null); }
        } else if (alive) {
          setError(`Serveur : HTTP ${r.status}`);
        }
      } catch {
        if (alive) setError('Serveur injoignable');
      }
    };
    void load();
    const id = window.setInterval(load, 2000);
    return () => { alive = false; window.clearInterval(id); };
  }, [open]);

  if (!open) return null;

  const act = async (target: string, action: string, payload?: unknown) => {
    setBusy(`${target}:${action}`);
    try {
      await fetch('/clients/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, action, payload }),
      });
    } catch { /* le prochain rafraîchissement montrera l'état */ }
    window.setTimeout(() => setBusy(null), 600);
  };

  const diagnostic = async (c: Client) => {
    const text = [
      `Poste: ${c.name}`,
      `Plateforme: ${c.platform} · ${c.browser} · v${c.version}`,
      `IP: ${c.ip}`,
      `Connecté: ${hhmm(c.connected_at)} · dernière activité: ${ago(c.last_seen)}`,
      `Audio: ${c.audio_mode === 'server' ? 'serveur' : 'local'}`,
      `Session: ${c.session || '—'} (rév. ${c.revision})`,
      `Transport: ${transportLabel(c.transport)} · ${c.tempo} BPM`,
      `Onglet: ${c.tab || '—'} · piste: ${c.track ?? '—'}`,
      `Latence WS: ${c.rtt_ms != null ? `${c.rtt_ms} ms` : '—'}`,
    ].join('\n');
    try { await navigator.clipboard.writeText(text); } catch { /* ignore */ }
  };

  return (
    <div className="fixed inset-0 z-[200] bg-black/60 flex items-center justify-center p-3" onClick={onClose}>
      <div
        className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-xl border border-[#2a3342] bg-[#0f1218] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a3342] sticky top-0 bg-[#0f1218] z-10">
          <h2 className="text-sm font-bold text-gray-100">🖥 Postes connectés ({clients.length})</h2>
          <button onClick={onClose} className="px-2 py-1 rounded border border-[#2a3342] text-gray-400 hover:text-white hover:border-gray-500">✕</button>
        </div>

        {error && <div className="px-4 py-2 text-[11px] text-red-300 bg-red-950/30">{error}</div>}

        <div className="p-3 space-y-2">
          {clients.map((c) => {
            const master = c.audio_mode !== 'server';
            const maxRev = Math.max(0, ...clients.map(x => x.revision));
            const behind = maxRev > 0 && c.revision < maxRev;
            return (
              <div key={c.id} className="rounded-lg border border-[#2a3342] bg-[#141922] p-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[13px] font-bold text-gray-100 truncate">{c.name || 'Poste sans nom'}</span>
                      <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${master ? 'bg-emerald-900/50 text-emerald-300' : 'bg-gray-800 text-gray-400'}`}>
                        {master ? '🔊 maître du son' : '🔇 télécommande'}
                      </span>
                      {behind && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-red-900/60 text-red-200" title={`Ce poste est en retard (rév. ${c.revision} / ${maxRev})`}>
                          en retard · rév. {c.revision}
                        </span>
                      )}
                      {c.rtt_ms != null && (
                        <span className={`text-[9px] px-1.5 py-0.5 rounded ${c.rtt_ms < 30 ? 'bg-emerald-950 text-emerald-300' : c.rtt_ms < 100 ? 'bg-amber-950 text-amber-300' : 'bg-red-950 text-red-300'}`}>
                          {c.rtt_ms} ms
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-gray-400">
                      {c.platform} · {c.browser} · <span title="Version du bundle">v{c.version}</span> · {c.ip}
                    </div>
                    <div className="mt-0.5 text-[11px] text-gray-500">
                      connecté à {hhmm(c.connected_at)} · {ago(c.last_seen)}
                    </div>
                  </div>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                  <div className="text-gray-500">Session</div>
                  <div className="text-gray-300">{c.session || '—'} <span className="text-gray-500">(rév. {c.revision})</span></div>
                  <div className="text-gray-500">Transport</div>
                  <div className="text-gray-300">{transportLabel(c.transport)} · {c.tempo} BPM</div>
                  <div className="text-gray-500">Interface</div>
                  <div className="text-gray-300">{c.tab || '—'}{c.track != null ? ` · piste ${c.track}` : ''}</div>
                  <div className="text-gray-500">Pistes audio</div>
                  <div className="text-gray-300">{c.audio_tracks ?? 0}</div>
                  <div className="text-gray-500">Volume</div>
                  <div className="text-gray-300">{c.volume ?? '—'} / 127</div>
                  <div className="text-gray-500">Reconnexions</div>
                  <div className="text-gray-300">{c.reconnects ?? 0}</div>
                </div>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    onClick={() => act(c.id, 'become-master')}
                    disabled={busy === `${c.id}:become-master`}
                    className="px-2 py-1 rounded text-[10px] bg-emerald-900/50 text-emerald-200 border border-emerald-800 hover:bg-emerald-800/60 disabled:opacity-40"
                  >🔊 Rendre maître du son</button>
                  <button
                    onClick={() => act(c.id, 'mute')}
                    disabled={busy === `${c.id}:mute`}
                    className="px-2 py-1 rounded text-[10px] bg-gray-800 text-gray-300 border border-gray-700 hover:bg-gray-700 disabled:opacity-40"
                  >🔇 Rendre muet</button>
                  <button
                    onClick={() => act(c.id, 'reload-session')}
                    className="px-2 py-1 rounded text-[10px] bg-sky-900/40 text-sky-200 border border-sky-800 hover:bg-sky-800/50"
                  >🔄 Recharger la session</button>
                  <button
                    onClick={() => act(c.id, 'recenter')}
                    className="px-2 py-1 rounded text-[10px] bg-gray-800 text-gray-300 border border-gray-700 hover:bg-gray-700"
                  >🎯 Recentrer</button>
                  <button
                    onClick={() => {
                      const message = window.prompt('Message à afficher sur ce poste :');
                      if (message) void act(c.id, 'toast', { message });
                    }}
                    className="px-2 py-1 rounded text-[10px] bg-gray-800 text-gray-300 border border-gray-700 hover:bg-gray-700"
                  >💬 Message</button>
                  <button
                    onClick={() => void diagnostic(c)}
                    className="px-2 py-1 rounded text-[10px] bg-gray-800 text-gray-300 border border-gray-700 hover:bg-gray-700"
                  >📋 Diagnostic</button>
                  <button
                    onClick={() => {
                      if (window.confirm(`Déconnecter « ${c.name || c.id} » ?`)) void act(c.id, 'disconnect');
                    }}
                    className="px-2 py-1 rounded text-[10px] bg-red-950/50 text-red-300 border border-red-900 hover:bg-red-900/50"
                  >⏏ Déconnecter</button>
                </div>
              </div>
            );
          })}
          {clients.length === 0 && !error && (
            <div className="py-8 text-center text-[12px] text-gray-500">Aucun poste enregistré pour l'instant.</div>
          )}
        </div>
      </div>
    </div>
  );
}
