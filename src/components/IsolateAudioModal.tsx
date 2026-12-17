/**
 * IsolateAudioModal — isolement des éléments audio d'une piste chordZIC via
 * Demucs Studio (service web local, port 4050).
 *
 * Modale en 2 temps :
 *  1. choix du type d'isolation (voix / batterie / basse / autres / 4 / 6 pistes) ;
 *  2. progression (upload → séparation Demucs avec % → import des stems dans
 *     ~/ChordZIC/audio/ → création de nouvelles pistes audio alignées).
 *
 * L'audio de la piste (déjà stocké par chordZIC dans ~/ChordZIC/audio/) part
 * vers Demucs, qui renvoie des WAV ; chaque stem est ré-uploadé dans chordZIC
 * puis ajouté comme piste audio (AudioBuffer décodé → waveform et lecture
 * immédiates). L'annulation de geste (Ctrl+Z) restaure l'état d'avant.
 */
import React, { useEffect, useRef, useState } from 'react';
import { API_BASE } from './daw/dawLayout';
import { importedAudioTrack, type AudioTrackState } from '../lib/audioClip';
import {
  ISOLATION_MODES,
  demucsHealth,
  demucsUpload,
  demucsSeparate,
  demucsJob,
  demucsCancel,
  demucsOutputsFor,
  demucsFetchBlob,
  uploadStemToChordZic,
  parseDemucsProgress,
  stemLabel,
  stemKey,
  type IsolationModeId,
} from '../lib/demucsClient';

type Phase = 'form' | 'preparing' | 'uploading' | 'separating' | 'importing';

export interface IsolateApply {
  newTracks: AudioTrackState[];
  sourceTrackId: string;
  muteSource: boolean;
}

export default function IsolateAudioModal({
  open,
  track,
  tempo,
  onClose,
  onApply,
  onTakeStored,
}: {
  open: boolean;
  track: AudioTrackState | null;
  tempo: number;
  onClose: () => void;
  onApply: (r: IsolateApply) => void;
  onTakeStored: (name: string) => void;
}) {
  const [modeId, setModeId] = useState<IsolationModeId>('vocals');
  const [muteSource, setMuteSource] = useState(true);
  const [phase, setPhase] = useState<Phase>('form');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demucsOk, setDemucsOk] = useState<boolean | null>(null);
  const cancelRef = useRef(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  useEffect(() => {
    if (!open) return;
    setPhase('form');
    setProgress(null);
    setError(null);
    cancelRef.current = false;
    let live = true;
    void demucsHealth().then((ok) => { if (live) setDemucsOk(ok); });
    return () => { live = false; };
  }, [open]);

  if (!open || !track) return null;

  const clip = track.clips.find((c) => c.file) ?? null;
  const uniqueFiles = [...new Set(track.clips.map((c) => c.file).filter(Boolean))];
  const running = phase !== 'form';

  const stepLabel = phase === 'preparing'
    ? 'Préparation de la source…'
    : phase === 'uploading'
      ? 'Envoi de l’audio au service Demucs…'
      : phase === 'separating'
        ? (progress != null ? `Séparation Demucs en cours — ${progress}%` : 'Séparation Demucs en cours…')
        : 'Import des pistes isolées dans chordZIC…';
  const barPct = phase === 'separating' && progress != null ? progress : phase === 'importing' ? 92 : 6;

  const run = async () => {
    if (!clip) return;
    const mode = ISOLATION_MODES.find((m) => m.id === modeId) ?? ISOLATION_MODES[0];
    setError(null);
    setProgress(null);
    cancelRef.current = false;
    setPhase('preparing');
    try {
      // 1. Le WAV de la piste part vers Demucs Studio (upload binaire).
      const resp = await fetch(`${API_BASE}/audio-file/${encodeURIComponent(clip.file)}`);
      if (!resp.ok) throw new Error(`Audio de la piste introuvable (HTTP ${resp.status})`);
      const srcBlob = await resp.blob();
      if (!aliveRef.current) return;
      setPhase('uploading');
      const up = await demucsUpload(srcBlob, clip.file);
      if (!aliveRef.current) return;

      // 2. Séparation asynchrone + suivi du pourcentage dans le journal Demucs.
      setPhase('separating');
      const sep = await demucsSeparate(up.file, mode);
      let status: string = 'running';
      let errMsg: string | null = null;
      for (;;) {
        if (cancelRef.current) {
          await demucsCancel(sep.jobId).catch(() => {});
          throw new Error('Isolation annulée');
        }
        const job = await demucsJob(sep.jobId);
        if (!aliveRef.current) return;
        setProgress(parseDemucsProgress(job.logTail));
        status = job.status;
        if (status !== 'running') { errMsg = job.error ?? null; break; }
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (status !== 'done') throw new Error('Demucs a échoué : ' + (errMsg || status));

      // 3. Récupération des stems → upload chordZIC → nouvelles pistes audio.
      setPhase('importing');
      const stems = await demucsOutputsFor(sep.model, sep.track);
      if (stems.length === 0) throw new Error('Aucun stem produit par Demucs');
      const Ctor = window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor();
      const newTracks: AudioTrackState[] = [];
      // Alignement : le fichier isolé correspond au fichier source entier, dont
      // la piste peut ne jouer qu’une fenêtre (srcStartSec) à partir de startBeat.
      const anchor = Math.max(0, clip.startBeat - (clip.srcStartSec * Math.max(1, tempo)) / 60);
      try {
        for (const st of stems) {
          if (cancelRef.current) break;
          const blob = await demucsFetchBlob(st.file);
          const ab = await blob.arrayBuffer();
          const buf = await ctx.decodeAudioData(ab.slice(0));
          const hint = 'demucs_' + stemKey(st.name) + '_' + (track.name || 'piste');
          const stored = await uploadStemToChordZic(blob, hint);
          onTakeStored(stored);
          newTracks.push(importedAudioTrack(
            `${stemLabel(st.name)} — ${track.name}`,
            stored,
            anchor,
            buf.duration,
            buf,
          ));
        }
      } finally {
        try { void ctx.close(); } catch { /* ignore */ }
      }
      if (newTracks.length === 0) throw new Error('Aucune piste importée');
      onApply({ newTracks, sourceTrackId: track.id, muteSource });
      onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (aliveRef.current) {
        setError(msg);
        setPhase('form');
        setProgress(null);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center"
      onClick={() => { if (!running) onClose(); }}
      data-testid="isolate-audio-modal"
    >
      <div
        className="bg-gray-900 rounded-xl border border-gray-700 p-5 w-full max-w-xl mx-4 shadow-2xl max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Isoler les éléments audio"
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">🪄 Isoler les éléments audio — « {track.name} »</h3>
            <p className="text-[10.5px] text-gray-500 mt-0.5 font-mono truncate">
              {clip ? clip.file : 'aucun bloc audio'} · {track.clips.length} bloc(s) · {tempo} BPM
            </p>
          </div>
          {!running && (
            <button onClick={onClose} className="text-gray-500 hover:text-white text-xs shrink-0" title="Fermer">✕</button>
          )}
        </div>

        {!clip ? (
          <p className="text-xs text-amber-300">Cette piste audio n’a aucun bloc enregistré : rien à isoler. Enregistrez ou importez d’abord un audio.</p>
        ) : (
          <>
            <div className="text-[11px] text-gray-400 mb-2">
              {demucsOk === false
                ? <span className="text-red-400">⛔ Service Demucs injoignable (http://127.0.0.1:4050) — vérifiez que demucs-web tourne.</span>
                : <span>Service Demucs : <span className="text-emerald-400">http://127.0.0.1:4050</span>{demucsOk ? ' ✓' : '…'}</span>}
            </div>
            {uniqueFiles.length > 1 && (
              <p className="text-[10.5px] text-amber-300/90 mb-2">
                ℹ️ Cette piste référence {uniqueFiles.length} fichiers différents : le premier ({clip.file}) sera isolé.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
              {ISOLATION_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={running}
                  onClick={() => setModeId(m.id)}
                  className={`text-left rounded-lg border p-2.5 transition-colors ${modeId === m.id ? 'border-cyan-500 bg-cyan-950/40' : 'border-gray-700 bg-gray-800/60 hover:border-gray-500'} disabled:opacity-50 disabled:cursor-not-allowed`}
                  data-testid={`isolate-mode-${m.id}`}
                >
                  <div className="text-xs font-bold text-white">{m.icon} {m.label}</div>
                  <div className="text-[10px] text-gray-400 leading-snug mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-[11px] text-gray-300 mb-3 cursor-pointer">
              <input
                type="checkbox"
                checked={muteSource}
                disabled={running}
                onChange={(e) => setMuteSource(e.target.checked)}
                data-testid="isolate-mute-source"
              />
              Mettre la piste d’origine en sourdine (les pistes isolées la remplacent)
            </label>

            {running && (
              <div className="mb-3" data-testid="isolate-progress">
                <div className="text-[11px] text-cyan-300 mb-1">{stepLabel}</div>
                <div className="h-2 rounded bg-gray-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-fuchsia-500 transition-[width] duration-500"
                    style={{ width: `${barPct}%` }}
                  />
                </div>
              </div>
            )}

            {error && (
              <p className="text-xs text-red-400 mb-2" data-testid="isolate-error">⚠️ {error}</p>
            )}

            <p className="text-[10px] text-gray-500 leading-relaxed mb-3">
              Les pistes produites sont ajoutées à la fin des pistes audio, alignées sur le début du fichier source.
              Pensez à sauvegarder le projet (💾) une fois satisfait.
            </p>

            <div className="flex gap-2 justify-end">
              {running ? (
                <button
                  type="button"
                  onClick={() => { cancelRef.current = true; }}
                  className="px-4 py-2 bg-gray-800 hover:bg-red-900/60 text-gray-300 text-xs font-bold rounded-lg transition-colors"
                  data-testid="isolate-cancel-job"
                >
                  Annuler le job
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs font-bold rounded-lg transition-colors"
                  >
                    Fermer
                  </button>
                  <button
                    type="button"
                    onClick={() => void run()}
                    disabled={demucsOk === false}
                    className="px-4 py-2 bg-fuchsia-700 hover:bg-fuchsia-600 disabled:bg-gray-800 disabled:text-gray-600 text-white text-xs font-bold rounded-lg transition-colors"
                    data-testid="isolate-launch"
                  >
                    🪄 Lancer l’isolation
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
