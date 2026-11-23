/**
 * Onglet 🎚 Mixer du panneau supérieur (DawView) — faders, VU, pan, kits.
 * Extrait le 15/11/2026, sans changement de comportement.
 */
import React from 'react';
import { FaderVU } from '../FaderVU';
import { Knob } from '../Knob';
import { ALL_MIDI_CHANNELS, channelLabel, isChannelTaken, isPercussion } from '../../../lib/trackChannels';
import { AudioEngine, FX_ZERO, type TrackConfig } from '../../../lib/audioEngine';
import type { AudioTrackDoc, AudioTrackState } from '../../../lib/audioClip';
import { JUNO_DRUM_KITS } from '../dawLayout';
import { normalizePan } from '../../../lib/audioClip';

export interface MixerTabProps {
  tracks: TrackConfig[];
  soloOn: boolean;
  effectiveMute: (t: { mute?: boolean; solo?: boolean } | null | undefined, solo: boolean) => boolean;
  mixerWideOf: (id: string) => boolean;
  toggleMixerWide: (id: string) => void;
  levels: Record<number, number>;
  audioLevels: Record<string, number>;
  audioRecState: string;
  audioRecTarget: string | null;
  audioRecLevel: number;
  audioTracks: AudioTrackState[];
  expandedCh: number | null;
  toggleExpanded: (ch: number) => void;
  drumKitNames: string[];
  trackColor: (ch: number) => string;
  setShowDrumKit: React.Dispatch<React.SetStateAction<boolean>>;
  onAddTrack: () => void;
  onDuplicateTrack: (ch: number) => void;
  onRemoveTrack: (ch: number) => void;
  onUpdateTrack: (ch: number, patch: Partial<TrackConfig>) => void;
  onTrackChannelChange?: (from: number, to: number) => void;
  onTrackKitChange?: (ch: number, kit: string | null) => void;
  onKitTargetChange?: (ch: number) => void;
  onAddAudioTrack: () => void;
  onRemoveAudioTrack: (id: string) => void;
  onUpdateAudioTrack: (id: string, patch: Partial<AudioTrackDoc>) => void;
  /** BUS MASTER : compresseur + limiteur sur le WAV/MP3 final. */
  masterVolume: number;
  onMasterVolume: (v: number) => void;
  masterComp: boolean;
  masterLim: boolean;
  onToggleMasterComp: () => void;
  onToggleMasterLim: () => void;
}

export default function MixerTab({
  tracks, soloOn, effectiveMute, mixerWideOf, toggleMixerWide,
  levels, audioLevels, audioRecState, audioRecTarget, audioRecLevel, audioTracks,
  expandedCh, toggleExpanded, drumKitNames, trackColor, setShowDrumKit,
  onAddTrack, onDuplicateTrack, onRemoveTrack, onUpdateTrack,
  onTrackChannelChange, onTrackKitChange, onKitTargetChange,
  onAddAudioTrack, onRemoveAudioTrack, onUpdateAudioTrack,
  masterVolume, onMasterVolume,
  masterComp, masterLim, onToggleMasterComp, onToggleMasterLim,
}: MixerTabProps) {
  return (
        <div className="flex gap-2 overflow-x-auto pb-1 items-stretch">
          {tracks.map(t => (
            <div
              key={t.channel}
              className={`shrink-0 ${mixerWideOf(`midi-${t.channel}`) ? 'w-40' : 'w-[72px]'} h-[320px] rounded-xl border flex flex-col overflow-hidden ${effectiveMute(t, soloOn) ? 'border-gray-800 bg-gray-900/40 opacity-60' : 'border-gray-700/80 bg-gradient-to-b from-gray-800/70 to-gray-900/80'}`}
            >
              {/* En-tête : nom + instrument */}
              {mixerWideOf(`midi-${t.channel}`) && (
              <div className="px-2 pt-2 pb-1.5 border-b border-gray-800/80 flex flex-col gap-1.5 bg-black/20">
                <div className="flex items-center gap-1">
                  {/* 🎹 Piano Roll intégré — ICÔNE SEULE, à gauche du titre
                      (l'espace symétrique à droite est un cale invisible :
                      le titre reste centré). */}
                  <button
                    onClick={() => toggleExpanded(t.channel)}
                    className={`shrink-0 w-[18px] h-[18px] flex items-center justify-center text-[11px] leading-none rounded ${expandedCh === t.channel ? 'bg-yellow-900/40 text-yellow-300' : 'bg-gray-700/70 text-gray-300 hover:bg-gray-600'}`}
                    title={expandedCh === t.channel ? 'Réduire la piste (fermer le Piano Roll intégré)' : 'Ouvrir le Piano Roll intégré de cette piste'}
                    aria-label="Piano Roll intégré"
                  >
                    🎹
                  </button>
                  <input
                    value={t.label}
                    onChange={(e) => onUpdateTrack(t.channel, { label: e.target.value })}
                    className="flex-1 min-w-0 bg-transparent text-center text-xs font-bold outline-none border-b border-transparent focus:border-gray-500 truncate track-color-label"
                    style={{ color: trackColor(t.channel) }}
                    title="Renommer la piste"
                    spellCheck={false}
                  />
                  {/* BOUTON « … » : replie la piste (forme condensée : nom + volume).
                      Même largeur que l'icône 🎹 à gauche → le titre reste centré. */}
                  <button
                    onClick={() => toggleMixerWide(`midi-${t.channel}`)}
                    className="shrink-0 w-[18px] h-[18px] flex items-center justify-center text-[11px] leading-none rounded bg-gray-700/70 text-gray-200 hover:bg-gray-600"
                    title="Replier la piste (forme condensée : nom + volume)"
                    aria-label="Réduire la piste"
                  >
                    …
                  </button>
                </div>
                {/* 🎛️ CANAL MIDI de la piste (16 canaux) — les canaux déjà
                    pris par une autre piste sont désactivés. Une piste de
                    PERCUSSION (drums) n'a pas de canal de son : ses notes
                    partent TOUJOURS sur le canal 10 (9, kit GM) — on affiche
                    donc le ROUTAGE, pas le canal porteur. */}
                {isPercussion(t) ? (
                  <div
                    className="w-full text-[10px] rounded border border-gray-700/60 bg-gray-900/60 px-1 py-0.5 text-amber-300/90 text-center truncate"
                    title={`Piste de percussion : son porteur est le canal ${t.channel + 1}, mais ses notes sortent sur le canal 10 (percussion GM — le kit). Le canal porteur sert uniquement à garder cette piste indépendante (volume, mute, kit).`}
                  >
                    🥁 Percussion → canal 10 (kit)
                  </div>
                ) : (
                  <select
                    value={t.channel}
                    onChange={(e) => {
                      const to = parseInt(e.target.value, 10);
                      if (to !== t.channel) onTrackChannelChange?.(t.channel, to);
                    }}
                    disabled={!onTrackChannelChange}
                    className="w-full bg-gray-900 text-[10px] rounded border border-gray-700 outline-none px-1 py-0.5 text-gray-400 disabled:opacity-50"
                    title="Canal MIDI de la piste (0-15) — les canaux déjà occupés sont indisponibles"
                  >
                    {ALL_MIDI_CHANNELS.map(c => (
                      <option
                        key={c}
                        value={c}
                        disabled={c !== t.channel && isChannelTaken(tracks, c, t.channel)}
                      >
                        {channelLabel(c)}{c !== t.channel && isChannelTaken(tracks, c, t.channel) ? ' — occupé' : ''}
                      </option>
                    ))}
                  </select>
                )}
                {(t.channel === 9 || !!t.drums) && (
                  <>
                    <button
                      onClick={() => { onKitTargetChange?.(t.channel); setShowDrumKit(true); }}
                      className="mx-auto text-[9px] text-amber-300 truncate max-w-full hover:underline"
                      title="Kit de batterie perso de CETTE piste — cliquer pour l'éditer"
                    >
                      🥁 {t.kit ? t.kit : 'Aucun kit perso'}
                    </button>
                    <select
                      value={t.kit ?? ''}
                      onChange={(e) => onTrackKitChange?.(t.channel, e.target.value || null)}
                      className="w-full bg-gray-900 text-[10px] rounded border border-gray-700 outline-none px-1 py-0.5 text-gray-300"
                      title="Kit de batterie perso de cette piste (parmi tes kits sauvegardés)"
                    >
                      <option value="">— Kit GM (FluidSynth) —</option>
                      {drumKitNames.map(n => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                    </select>
                  </>
                )}
                {t.channel === 9 || !!t.drums ? (
                  <select
                    value={(() => {
                      const m = t.bankMsb ?? 0, l = t.bankLsb ?? 0, p = t.program;
                      const k = JUNO_DRUM_KITS.find(x => x.msb === m && x.lsb === l && x.program === p);
                      return k ? k.key : 'default';
                    })()}
                    onChange={(e) => {
                      if (e.target.value === 'default') {
                        onUpdateTrack(t.channel, { bankMsb: 0, bankLsb: 0, program: 1 });
                        return;
                      }
                      const k = JUNO_DRUM_KITS.find(x => x.key === e.target.value);
                      if (k) onUpdateTrack(t.channel, { bankMsb: k.msb, bankLsb: k.lsb, program: k.program });
                    }}
                    className="w-full bg-gray-900 text-[10px] rounded border border-gray-700 outline-none px-1 py-0.5 text-gray-300"
                    title="Kit de percussion — banque (MSB/LSB) + program envoyés au synthé MIDI (ex. JUNO-D)"
                  >
                    <option value="default">🥁 Kit standard</option>
                    {JUNO_DRUM_KITS.map(k => (
                      <option key={k.key} value={k.key}>{k.label}</option>
                    ))}
                  </select>
                ) : (
                <select
                  value={t.program}
                  onChange={(e) => onUpdateTrack(t.channel, { program: parseInt(e.target.value) })}
                  className="w-full bg-gray-900 text-[10px] rounded border border-gray-700 outline-none px-1 py-0.5 text-gray-300"
                  title="Instrument GM"
                >
                  {AudioEngine.INSTRUMENTS.map((name, i) => (
                    <option key={i} value={i}>{name}</option>
                  ))}
                </select>
                )}
              </div>
              )}

              {/* 🎼 TRANSPOSITION GLOBALE de la piste (12/10/2026) — potentiomètre
                  cranté −36..+36 demi-tons, sur les pistes MÉLODIQUES uniquement
                  (jamais la percussion : la hauteur d'un kit GM n'a pas de sens).
                  Visible en forme ÉLARGIE. */}
              {mixerWideOf(`midi-${t.channel}`) && !isPercussion(t) && (
              <div className="flex items-center justify-center px-2 py-1 border-b border-gray-800/60 bg-black/10">
                <Knob
                  label="Transpo"
                  value={t.transpose ?? 0}
                  min={-36}
                  max={36}
                  step={1}
                  onChange={(v) => onUpdateTrack(t.channel, { transpose: v })}
                  fmt={(v) => (v > 0 ? `+${v}` : `${v}`)}
                  title="Transposition globale de la piste (−36..+36 demi-tons) — décale toutes les notes au rendu et à la lecture. Double-clic : remettre à 0."
                />
              </div>
              )}

              {/* Forme RÉDUITE (par défaut) : nom + bouton « … » + volume */}
              {!mixerWideOf(`midi-${t.channel}`) && (
                <div className="px-1 pt-1.5 pb-1 border-b border-gray-800/80 flex flex-col items-center gap-1 bg-black/20">
                  <span
                    className="text-[9px] font-bold truncate max-w-full leading-tight track-color-label"
                    style={{ color: trackColor(t.channel) }}
                    title={t.label}
                  >
                    {t.label}
                  </span>
                  <button
                    onClick={() => toggleMixerWide(`midi-${t.channel}`)}
                    className="text-[11px] leading-none px-1.5 py-0.5 rounded bg-gray-700/70 text-gray-200 hover:bg-gray-600"
                    title="Afficher la piste en grand (instrument, kit, canal MIDI, FX, mute, solo, duplication…)"
                    aria-label="Élargir la piste"
                  >
                    …
                  </button>
                </div>
              )}

              {/* Fader-vumètre pleine hauteur, entouré des potards FX */}
              <div className="flex-1 min-h-0 flex items-stretch justify-center gap-1 py-2 bg-black/10">
                {mixerWideOf(`midi-${t.channel}`) && (
                <div className="flex flex-col items-center justify-center gap-1">
                  <Knob label="Rv" value={t.fx?.reverb ?? 0} onChange={(v) => onUpdateTrack(t.channel, { fx: { ...(t.fx ?? FX_ZERO), reverb: v } })} />
                  <Knob label="Ch" value={t.fx?.chorus ?? 0} onChange={(v) => onUpdateTrack(t.channel, { fx: { ...(t.fx ?? FX_ZERO), chorus: v } })} />
                </div>
                )}
                <FaderVU
                  volume={t.volume}
                  level={levels[t.channel] ?? 0}
                  onVolume={(v) => onUpdateTrack(t.channel, { volume: v })}
                />
                {mixerWideOf(`midi-${t.channel}`) && (
                <div className="flex flex-col items-center justify-center gap-1">
                  <Knob label="Dl" value={t.fx?.delay ?? 0} onChange={(v) => onUpdateTrack(t.channel, { fx: { ...(t.fx ?? FX_ZERO), delay: v } })} />
                  <Knob label="Dr" value={t.fx?.drive ?? 0} onChange={(v) => onUpdateTrack(t.channel, { fx: { ...(t.fx ?? FX_ZERO), drive: v } })} />
                </div>
                )}
              </div>

              {/* Bas : mute / supprimer */}
              {mixerWideOf(`midi-${t.channel}`) && (
              <div className="px-2 pb-2 pt-1.5 border-t border-gray-800/80 bg-black/20 flex flex-col gap-1.5">
                <div className="flex items-center justify-center gap-1">
                  <button
                    onClick={() => onUpdateTrack(t.channel, { mute: !t.mute })}
                    className={`text-[10px] px-2 py-0.5 rounded font-bold ${t.mute ? 'bg-red-900/40 text-red-400' : 'bg-gray-700 text-gray-400'}`}
                  >
                    {t.mute ? 'MUTE' : 'On'}
                  </button>
                  {/* SOLO — coupe toutes les autres pistes (MIDI ET audio) */}
                  <button
                    onClick={() => onUpdateTrack(t.channel, { solo: !t.solo })}
                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${t.solo ? 'bg-amber-400 text-black' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'}`}
                    title={t.solo
                      ? 'Couper le solo de cette piste MIDI'
                      : 'Solo : n’écouter que cette piste MIDI — coupe TOUTES les autres pistes (MIDI et audio)'}
                  >
                    S
                  </button>
                  <button
                    onClick={() => onDuplicateTrack(t.channel)}
                    className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-gray-800 text-gray-500 hover:bg-blue-900/30 hover:text-blue-300"
                    title="Dupliquer cette piste (instrument, effets et notes) sur un canal libre"
                  >
                    ⧉
                  </button>
                  <button
                    onClick={() => onRemoveTrack(t.channel)}
                    className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-gray-800 text-gray-500 hover:bg-red-900/30 hover:text-red-400"
                    title="Supprimer cette piste"
                  >
                    🗑
                  </button>
                </div>
              </div>
              )}
            </div>
          ))}
          {/* Pistes AUDIO — colonnes du mixeur (fader, mute, suppression) */}
          {audioTracks.map(t => {
            const clips = t.clips ?? [];
            const totalSec = clips.reduce((a, c) => a + Math.max(0, c.srcEndSec - c.srcStartSec), 0);
            const vol127 = Math.round((t.volume ?? 80) * 127 / 100);
            const isRec = audioRecTarget === t.id && audioRecState === 'on';
            return (
              <div
                key={t.id}
                className={`shrink-0 ${mixerWideOf(`audio-${t.id}`) ? 'w-40' : 'w-[72px]'} h-[320px] rounded-xl border flex flex-col overflow-hidden ${effectiveMute(t, soloOn) ? 'border-gray-800 bg-gray-900/40 opacity-60' : 'border-cyan-900/60 bg-gradient-to-b from-gray-800/70 to-gray-900/80'}`}
              >
                {/* En-tête : nom + résumé */}
                {mixerWideOf(`audio-${t.id}`) && (
                <div className="px-2 pt-2 pb-1.5 border-b border-gray-800/80 flex flex-col gap-1 bg-black/20">
                  <div className="flex items-center gap-1">
                    <span className="shrink-0 w-[18px]" aria-hidden="true" />
                    <input
                      value={t.name}
                      onChange={(e) => onUpdateAudioTrack(t.id, { name: e.target.value })}
                      className="flex-1 min-w-0 bg-transparent text-center text-xs font-bold outline-none border-b border-transparent focus:border-gray-500 truncate"
                      style={{ color: t.mute ? '#375061' : '#26d3ff' }}
                      title="Renommer la piste audio"
                      spellCheck={false}
                    />
                    {/* BOUTON « … » : replie la piste audio (nom + volume) */}
                    <button
                      onClick={() => toggleMixerWide(`audio-${t.id}`)}
                      className="shrink-0 w-[18px] h-[18px] flex items-center justify-center text-[11px] leading-none rounded bg-gray-700/70 text-gray-200 hover:bg-gray-600"
                      title="Replier la piste audio (forme condensée : nom + volume)"
                      aria-label="Réduire la piste"
                    >
                      …
                    </button>
                  </div>
                  <span className="text-center text-[9px] text-gray-500">
                    {clips.length > 0
                      ? `🎙️ ${clips.length} prise${clips.length > 1 ? 's' : ''} · ${totalSec.toFixed(1)} s${clips.some(c => !c.file) ? ' ⚠️' : ''}`
                      : clips.some(c => c.file && !c.buffer) ? '🎙️ chargement…' : '🎙️ vierge — ● REC'}
                  </span>
                </div>
                )}

                {/* Forme RÉDUITE (par défaut) : nom + bouton « … » + volume */}
                {!mixerWideOf(`audio-${t.id}`) && (
                  <div className="px-1 pt-1.5 pb-1 border-b border-cyan-950/60 flex flex-col items-center gap-1 bg-black/20">
                    <span
                      className="text-[9px] font-bold truncate max-w-full leading-tight"
                      style={{ color: t.mute ? '#375061' : '#26d3ff' }}
                      title={t.name}
                    >
                      {t.name}
                    </span>
                    <button
                      onClick={() => toggleMixerWide(`audio-${t.id}`)}
                      className="text-[11px] leading-none px-1.5 py-0.5 rounded bg-gray-700/70 text-gray-200 hover:bg-gray-600"
                      title="Afficher la piste audio en grand (pan, compresseur, mute, solo, suppression…)"
                      aria-label="Élargir la piste audio"
                    >
                      …
                    </button>
                  </div>
                )}

                {/* Fader (volume 0-100) + panoramique + compresseur/limiteur */}
                <div className="flex-1 min-h-0 flex items-center justify-center gap-1 py-2 bg-black/10">
                  {/* Pan potentiomètre — visible en forme ÉLARGIE */}
                  {mixerWideOf(`audio-${t.id}`) && (
                  <div className="flex flex-col items-center gap-0.5 shrink-0">
                    <Knob
                      label="Pan"
                      value={Math.round(((normalizePan(t.pan) + 1) / 2) * 100)}
                      onChange={(v) => onUpdateAudioTrack(t.id, { pan: Math.round(((v / 100) * 2 - 1) * 100) / 100 })}
                      fmt={(v) => (v === 50 ? 'C' : v > 50 ? `R${v - 50}` : `L${50 - v}`)}
                    />
                  </div>
                  )}
                  {mixerWideOf(`audio-${t.id}`) && t.compressor?.enabled && (
                    <div className="flex flex-col items-center gap-0.5 shrink-0">
                      <Knob
                        label="Seuil"
                        value={Math.round(((t.compressor?.threshold ?? -24) + 60) * (100 / 60))}
                        onChange={(v) => onUpdateAudioTrack(t.id, {
                          compressor: {
                            enabled: true,
                            threshold: Math.round((-60 + v * 0.6) * 10) / 10,
                            ratio: t.compressor?.ratio ?? 4,
                          },
                        })}
                      />
                    </div>
                  )}
                  <FaderVU
                    volume={vol127}
                    level={isRec ? (audioRecLevel || 0) / 100 : (audioLevels[t.id] ?? 0)}
                    onVolume={(v) => onUpdateAudioTrack(t.id, { volume: Math.max(0, Math.min(100, Math.round(v * 100 / 127))) })}
                  />
                  {mixerWideOf(`audio-${t.id}`) && t.compressor?.enabled && (
                    <div className="flex flex-col items-center gap-0.5 shrink-0">
                      <Knob
                        label="Ratio"
                        value={Math.round((((t.compressor?.ratio ?? 4) - 1) / 19) * 100)}
                        onChange={(v) => onUpdateAudioTrack(t.id, {
                          compressor: {
                            enabled: true,
                            threshold: t.compressor?.threshold ?? -24,
                            ratio: Math.round((1 + (v / 100) * 19) * 10) / 10,
                          },
                        })}
                      />
                    </div>
                  )}
                </div>
                {/* Bas : mute / supprimer */}
                {mixerWideOf(`audio-${t.id}`) && (
                <div className="px-2 pb-2 pt-1.5 border-t border-gray-800/80 bg-black/20 flex flex-col gap-1.5">
                  <div className="flex items-center justify-center gap-1">
                    <button
                      onClick={() => {
                        const cur = t.compressor ?? { enabled: false, threshold: -24, ratio: 4 };
                        onUpdateAudioTrack(t.id, { compressor: { ...cur, enabled: !cur.enabled } });
                      }}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${t.compressor?.enabled ? 'bg-cyan-900/50 text-cyan-300 border border-cyan-700/60' : 'bg-gray-800 text-gray-500 hover:bg-gray-700'}`}
                      title={t.compressor?.enabled ? 'Compresseur/limiteur ACTIF — cliquer pour couper' : 'Activer le compresseur/limiteur de la piste (seuil −24 dB, ratio 4)'}
                    >
                      🧴
                    </button>
                    <button
                      onClick={() => onUpdateAudioTrack(t.id, { mute: !t.mute })}
                      className={`text-[10px] px-2 py-0.5 rounded font-bold ${t.mute ? 'bg-red-900/40 text-red-400' : 'bg-gray-700 text-gray-400'}`}
                    >
                      {t.mute ? 'MUTE' : 'On'}
                    </button>
                    {/* SOLO — coupe toutes les autres pistes (MIDI ET audio) */}
                    <button
                      onClick={() => onUpdateAudioTrack(t.id, { solo: !t.solo })}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${t.solo ? 'bg-amber-400 text-black' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'}`}
                      title={t.solo
                        ? 'Couper le solo de cette piste audio'
                        : 'Solo : n’écouter que cette piste audio — coupe TOUTES les autres pistes (MIDI et audio)'}
                    >
                      S
                    </button>
                    <button
                      onClick={() => onRemoveAudioTrack(t.id)}
                      className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-gray-800 text-gray-500 hover:bg-red-900/30 hover:text-red-400"
                      title="Supprimer cette piste audio"
                    >
                      🗑
                    </button>
                  </div>
                </div>
                )}
              </div>
            );
          })}
          {/* ═══ PISTE MASTER — compresseur + limiteur (WAV/MP3 final) ═══ */}
          <div data-mixer-master="1" className="shrink-0 w-[92px] h-[320px] rounded-xl border border-[#c9a45c66] bg-gradient-to-b from-[#1b2116] to-[#12160f] flex flex-col overflow-hidden">
            <div className="px-1.5 pt-2 pb-1.5 border-b border-[#c9a45c33] text-center bg-black/25">
              <div className="text-[9px] font-bold uppercase tracking-wider text-[#c9a45c]">Master</div>
            </div>
            <div className="flex-1 min-h-0 flex flex-col items-center gap-1.5 px-1.5 py-1">
              {/* Potentiomètre de volume master (comme les autres pistes) */}
              <FaderVU volume={masterVolume} level={0} onVolume={onMasterVolume} />
              <button
                onClick={onToggleMasterComp}
                title="Compresseur master (seuil -12 dB, ratio 2:1, makeup +4 dB) — resserre la dynamique"
                className={`w-full py-1 rounded text-[10px] font-bold border transition-colors ${masterComp ? 'bg-emerald-900/60 text-emerald-200 border-emerald-700' : 'bg-gray-800 text-gray-500 border-gray-700 hover:text-gray-300'}`}
              >Comp</button>
              <button
                onClick={onToggleMasterLim}
                title="Limiteur master (plafond -1 dBFS, lookahead 2 ms) — évite tout écrêtage"
                className={`w-full py-1 rounded text-[10px] font-bold border transition-colors ${masterLim ? 'bg-amber-900/60 text-amber-200 border-amber-700' : 'bg-gray-800 text-gray-500 border-gray-700 hover:text-gray-300'}`}
              >Lim</button>
              <div className="text-[8px] text-gray-500 text-center leading-tight">WAV / MP3</div>
            </div>
          </div>

          {/* Ajouter une piste */}
          <button
            onClick={onAddTrack}
            className="shrink-0 w-24 h-[320px] rounded-xl border border-dashed border-gray-700 hover:border-gray-500 hover:bg-gray-800/40 text-gray-500 hover:text-gray-300 text-xs font-bold flex flex-col items-center justify-center gap-1"
            title="Ajouter une piste instrument (canal MIDI libre)"
          >
            <span className="text-lg">➕</span>
            Piste
          </button>
        </div>
  );
}
