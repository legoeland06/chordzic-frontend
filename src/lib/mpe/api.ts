/**
 * api.ts — communication serveur du système MPE (routes /mpe*).
 *
 * Tous les modules envoient leurs gestes par ici : le serveur injecte les
 * modulations (bend / aftertouch / timbre / LFO) en direct dans le flux MIDI
 * renvoyé au clavier (Roland ou FluidSynth) et horodate les gestes pendant
 * une session Rec MIDI.
 */
import { backendUrl } from '../chordUtils';
import { EMPTY_MPE_STATE, MpePatch, MpeState } from './types';

const API_BASE = backendUrl();

/** POST /mpe — applique un geste (ou active/désactive la modal). */
export async function sendMpe(patch: MpePatch): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/mpe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** GET /mpe-state — état courant (notes tenues, canal résolu, rec…). */
export async function fetchMpeState(): Promise<MpeState> {
  try {
    const res = await fetch(`${API_BASE}/mpe-state`);
    if (!res.ok) return { ...EMPTY_MPE_STATE };
    const j = await res.json();
    return {
      enabled: !!j.enabled,
      bend: typeof j.bend === 'number' ? j.bend : EMPTY_MPE_STATE.bend,
      pressure: typeof j.pressure === 'number' ? j.pressure : 0,
      timbre: typeof j.timbre === 'number' ? j.timbre : EMPTY_MPE_STATE.timbre,
      pitch_range_st: typeof j.pitch_range_st === 'number' ? j.pitch_range_st : 2,
      lfo_freq: typeof j.lfo_freq === 'number' ? j.lfo_freq : 0,
      lfo_depth_st: typeof j.lfo_depth_st === 'number' ? j.lfo_depth_st : 0,
      lfo_shape: (['sin', 'triangle', 'square'] as const).includes(j.lfo_shape) ? j.lfo_shape : 'sin',
      target: (['auto', 'roland', 'fluid'] as const).includes(j.target) ? j.target : 'auto',
      program: typeof j.program === 'number' ? j.program : 0,
      channel: typeof j.channel === 'number' ? j.channel : null,
      target_channel: typeof j.target_channel === 'number' ? j.target_channel : 0,
      route: (['main', 'fluid', 'none'] as const).includes(j.route) ? j.route : 'none',
      echo_active: !!j.echo_active,
      fluid_ok: !!j.fluid_ok,
      main_is_fluid: !!j.main_is_fluid,
      notes: Array.isArray(j.notes) ? j.notes : [],
      rec_active: !!j.rec_active,
      effective_bend: typeof j.effective_bend === 'number' ? j.effective_bend : EMPTY_MPE_STATE.bend,
    };
  } catch {
    return { ...EMPTY_MPE_STATE };
  }
}

/** POST /mpe-reset — remet l'expression à zéro (bend centre, AT 0, CC74 neutre). */
export async function resetMpe(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/mpe-reset`, { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

/** Les 128 instruments GM — source unique `../gmPrograms` (ré-export). */
export { GM_PROGRAMS } from '../gmPrograms';
