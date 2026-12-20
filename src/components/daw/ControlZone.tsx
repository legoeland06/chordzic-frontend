/**
 * Zone « controle » — panneaux des rangées 2-3 du DAW : clic & boucles,
 * réglages musicaux (volume master, 432 Hz, walking bass, extensions
 * diatoniques, pattern, mesure, mode, groove).
 *
 * Extrait de DawView.tsx le 15/11/2026, SANS changement de comportement :
 * le JSX est identique, les valeurs passent désormais par des props.
 */
import React from 'react';
import { Repeat } from 'lucide-react';
import ClickControl from '../ClickControl';
import MetroButton from '../MetroButton';
import LoopControl from '../LoopControl';
import LiveSettingsBar from '../LiveSettingsBar';
import type { SampleLoopCfg } from '../../lib/browserSynth';
import type { PlayState } from './dawTypes';

export interface ControlZoneProps {
  /* transport / contexte */
  tempo: number;
  sig: string;
  positionMetro: () => { beats: number; epochMs: number } | null;
  midiPlaying: boolean;
  startMidi: (fromBeats?: number, excludeChannel?: number, recAfterBeats?: number) => Promise<boolean>;
  getPlayheadPosition: () => number;
  playState: PlayState;
  /* boucle */
  loopOn: boolean;
  onSetLoop: (v: boolean) => void;
  sampleLoop: SampleLoopCfg;
  onSampleLoopChange: (patch: Partial<SampleLoopCfg>) => void;
  /* réglages musicaux */
  volume: number; onSetVolume: (v: number) => void;
  use432: boolean; onSet432: (v: boolean) => void;
  walkingBass: boolean; onSetWalkingBass: (v: boolean) => void;
  diatonicExt?: boolean; onSetDiatonicExt?: (v: boolean) => void;
  drumPattern: string; onSetDrumPattern: (v: string) => void;
  mode?: string; onSetMode?: (v: string) => void;
  groove: 'ternaire' | 'binaire'; onSetGroove: (v: 'ternaire' | 'binaire') => void;
  onSetSig: (v: string) => void;
  /* automatisations (courbes pitch/volume) */
  autoOpen: boolean;
  onToggleAuto: () => void;
  autoKind: 'pitch' | 'volume';
  onSetAutoKind: (k: 'pitch' | 'volume') => void;
  /** Visualisation des automations de volume sur les faders du mixeur. */
  visualizeAutomations?: boolean;
  onToggleVisualizeAutomations?: () => void;
  /** Ouvre le laboratoire de patterns batterie. */
  onOpenDrumLab?: () => void;
  /* styles partagés du panneau */
  tBtn: string;
  tSep: string;
}

export default function ControlZone({
  tempo, sig, positionMetro,
  midiPlaying, startMidi, getPlayheadPosition, playState,
  loopOn, onSetLoop, sampleLoop, onSampleLoopChange,
  volume, onSetVolume, use432, onSet432,
  walkingBass, onSetWalkingBass, diatonicExt, onSetDiatonicExt,
  drumPattern, onSetDrumPattern, mode, onSetMode,
  groove, onSetGroove, onSetSig,
  tBtn, tSep, autoOpen, onToggleAuto, autoKind, onSetAutoKind, onOpenDrumLab,
  visualizeAutomations = false, onToggleVisualizeAutomations,
}: ControlZoneProps) {
  return (
  <>
  {/* ── Panneau de contrôle (rangées 2-3) : clic & boucles, réglages
      musicaux, fichiers & vues — défile normalement sous la barre
      sticky de transport ── */}
  <div className="w-full flex flex-col gap-1.5 py-1.5 px-2 bg-[var(--c-bg-2)] border border-[var(--c-line-2)] rounded-lg">
    {/* Rangée 2 — clic & boucles */}
    <div className="flex flex-wrap items-center gap-1.5">
    {/* Piste de clic (métronome + sortie dédiée + rendu) */}
    <ClickControl />

    {/* Métronome EXTERNE (script metro1.2.py d'Eric) — tempo + signature du
        morceau, lancé/arrêté d'un clic (voir MetroButton). */}
    <MetroButton tempo={tempo} sig={sig} position={positionMetro} />

    {/* Boucle sample (répétée pendant la lecture, offset en direct) */}
    <LoopControl tempo={tempo} sig={sig} cfg={sampleLoop} onChange={onSampleLoopChange} />

    <div className={tSep} />

    {onOpenDrumLab && (
      <button onClick={onOpenDrumLab} className={tBtn} title="Labo patterns batterie (K/L/R, portée 7 lignes)">🧪</button>
    )}

    {/* Courbes de contrôle (pitch / volume) sous les pistes MIDI */}
    <button
      onClick={onToggleAuto}
      className={autoOpen ? `${tBtn} bg-emerald-900/40 border-emerald-500 text-emerald-300` : tBtn}
      title="Afficher / masquer les courbes de contrôle (pitch, volume) sous les pistes MIDI"
    >🎚</button>
    {autoOpen && (
      <select
        value={autoKind}
        onChange={(e) => onSetAutoKind(e.target.value as 'pitch' | 'volume')}
        className="text-[10px] bg-[var(--c-bg)] border border-[var(--c-line-2)] rounded px-1 py-0.5 text-gray-300"
        title="Contrôle affiché sous les pistes"
      >
        <option value="pitch">Pitch</option>
        <option value="volume">Volume</option>
      </select>
    )}

    {onToggleVisualizeAutomations && (
      <button
        onClick={onToggleVisualizeAutomations}
        aria-pressed={visualizeAutomations}
        data-tel="automation:visualize"
        className={'px-2 h-7 flex items-center gap-1 rounded-md text-[10px] font-bold border transition-colors shrink-0 ' + (visualizeAutomations
          ? 'bg-violet-900/50 border-violet-500 text-violet-200'
          : 'bg-transparent border-[var(--c-line-2)] text-[var(--c-muted-2)] hover:text-white hover:bg-[var(--c-raise)]')}
        title="Visualiser les automations de volume sur les faders des pistes MIDI, audio et Master : leur position suit la courbe à la tête de lecture"
      >🎬 Visualiser les automations {visualizeAutomations ? '●' : '○'}</button>
    )}

    {/* Boucle + extraction WAV */}
    <button
      onClick={() => {
        onSetLoop(!loopOn);
        // La lecture MIDI tourne déjà avec l'ancien réglage → relance à
        // la position courante pour appliquer le repeat immédiatement
        // (le serveur n'applique loop_enabled qu'au démarrage).
        if (midiPlaying) startMidi(getPlayheadPosition());
      }}
      disabled={playState === 'playing'}
      className={loopOn ? `${tBtn} bg-purple-900/40 border-purple-500 text-purple-400` : tBtn}
      title="Lecture en boucle"
    >
      <Repeat className="w-3.5 h-3.5" />
    </button>
    </div>
    {/* Rangée 2b — réglages musicaux (volume master, 432Hz, WB, pattern,
        mesure) — partagés avec le mode Live, style affiné */}
    <div className="flex flex-wrap items-center gap-1.5 pt-2 mt-1 border-t border-[var(--c-line-2)]/80">
      <LiveSettingsBar
        volume={volume} onSetVolume={onSetVolume}
        use432={use432} onSet432={onSet432}
        loopOn={loopOn} onSetLoop={onSetLoop}
        walkingBass={walkingBass} onSetWalkingBass={onSetWalkingBass}
        diatonicExt={diatonicExt} onSetDiatonicExt={onSetDiatonicExt}
        drumPattern={drumPattern} onSetDrumPattern={onSetDrumPattern}
        mode={mode} onSetMode={onSetMode}
        groove={groove} onSetGroove={onSetGroove}
        sig={sig} onSetSig={onSetSig}
        playing={playState === 'playing'}
        showLoop={false}
      />
    </div>
    
    
    
    
    
    
    {/* Accord en cours pendant la lecture : rendu UNE SEULE FOIS dans
        ChordApp (highlight du moteur) — plus ici (doublon). */}
  </div>

  </>
  );
}
