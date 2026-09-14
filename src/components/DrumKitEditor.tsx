/**
 * DrumKitEditor — ÉDITEUR DU KIT DE BATTERIE PERSO (🥁 sampler maison).
 *
 * Importe TES échantillons (wav · mp3 · ogg · flac · m4a · aiff), les mappe
 * sur les pads de percussion (table GM : 36 grosse caisse, 38 caisse claire,
 * 42/46 charley, 56 cloche…), règle gain / pan / accordage / choke, écoute
 * chaque pad, et sauvegarde le kit côté serveur.
 *
 * Le kit ainsi créé se branche sur la piste Drums (canal 9) comme n'importe
 * quel autre instrument de rendu.
 *
 * Demande Eric 14/09/2026 (v1 : import + mapping + écoute navigateur).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, Upload, Trash2, Save, Play, FileAudio } from 'lucide-react';
import {
  CHOKE_GROUPS,
  DEFAULT_PAD,
  KIT_ALLOWED_EXTS,
  KIT_MAX_BYTES,
  KIT_PAD_GROUPS,
  isEmptyKit,
  isAllowedAudio,
  kitSummary,
  parseKit,
  sampleForNote,
  updateSample,
  withSample,
  withoutSample,
  type DrumKit,
  type KitInfo,
} from '../lib/drumKit';
import { deleteKit, duplicateKit, kitFileUrl, listKits, loadKit, saveKit, uploadKitSample } from '../lib/drumKitApi';
import { DrumSampler } from '../lib/drumSampler';
import { GM_DRUM_NAMES } from '../lib/drumNames';
import PadWaveform from './PadWaveform';

export interface DrumKitEditorProps {
  /** Kit actuellement assigné à la piste Drums (pré-sélectionné). */
  currentKit?: string | null;
  /** Prévient le parent que ce kit est désormais celui de la piste Drums. */
  onKitChange?: (kitName: string | null) => void;
  /** S'abonne aux coups JOUÉS par le sampler de lecture (le pad s'illumine).
   *  Retourne la fonction de désabonnement. */
  subscribeHits?: (cb: (note: number) => void) => () => void;
  onClose: () => void;
  onStatus?: (msg: string, color?: string) => void;
}

/** Nom lisible d'une percussion GM. */
const padLabel = (note: number) => GM_DRUM_NAMES[note] ?? `Note ${note}`;

/** Bulles d'aide des réglages de pad. */
const PAD_HELP: Record<string, string> = {
  gain: 'Niveau du pad (× le volume de la piste)',
  pan: 'Position stéréo',
  tune: 'Accordage (demi-tons)',
  velSens: 'Sensibilité à la vélocité : 0 = toujours à plein niveau, 1 = nuancé comme tu joues',
  startMs: 'Départ dans l’échantillon (ms) — saute l’attaque',
};

/** Dossier/nom de kit validé côté client (miroir du serveur). */
function validKitName(name: string): boolean {
  const n = name.trim();
  return n.length > 0 && n.length <= 48 && !/[\\/]/.test(n) && !n.includes('..');
}

export default function DrumKitEditor({ currentKit, onKitChange, subscribeHits, onClose, onStatus }: DrumKitEditorProps) {
  const [kits, setKits] = useState<KitInfo[]>([]);
  const [name, setName] = useState(currentKit ?? '');
  const [kit, setKit] = useState<DrumKit>({ name: currentKit ?? '', samples: [] });
  const [selected, setSelected] = useState<number | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingNote = useRef<number | null>(null);
  const samplerRef = useRef<DrumSampler | null>(null);

  const say = useCallback(
    (msg: string, color = 'text-gray-400') => {
      setStatus(msg);
      onStatus?.(msg, color);
    },
    [onStatus],
  );

  /** Pads en cours d'illumination (coup joué à l'instant) — note → timeout. */
  const [flash, setFlash] = useState<Record<number, number>>({});

  /** Illumine un pad pendant 140 ms (coup joué). */
  const lightPad = useCallback((note: number) => {
    setFlash(f => ({ ...f, [note]: (f[note] ?? 0) + 1 }));
    window.setTimeout(() => {
      setFlash(f => {
        const n = { ...f };
        delete n[note];
        return n;
      });
    }, 140);
  }, []);

  // Coups joués PENDANT LA LECTURE DE LA SÉQUENCE (sampler du DAW) → le pad
  // correspondant s'illumine, façon boîte à rythmes.
  useEffect(() => {
    if (!subscribeHits) return;
    return subscribeHits(lightPad);
  }, [subscribeHits, lightPad]);

  // ── Chargement initial : liste des kits (+ kit courant) ────────────────
  useEffect(() => {
    let cancelled = false;
    listKits()
      .then(async ks => {
        if (cancelled) return;
        setKits(ks);
        if (currentKit && ks.some(k => k.name === currentKit)) {
          setKit(await loadKit(currentKit));
          setName(currentKit);
        } else if (!currentKit && ks.length > 0) {
          // Propose le premier kit existant (pratique au 1er usage).
          setKit(await loadKit(ks[0].name));
          setName(ks[0].name);
        }
      })
      .catch(() => say('⚠️ Serveur injoignable', 'text-red-400'));
    return () => { cancelled = true; };
  }, [currentKit, say]);

  // ── Lecteur Web Audio (créé à la 1re écoute) ───────────────────────────
  const sampler = useCallback((): DrumSampler | null => {
    if (!samplerRef.current) {
      try {
        const s = new DrumSampler(new AudioContext());
        // L'écoute dans l'éditeur illumine AUSSI le pad.
        s.onTrigger = (note: number) => lightPad(note);
        samplerRef.current = s;
      } catch {
        return null;
      }
    }
    return samplerRef.current;
  }, [lightPad]);

  /** (Re)charge les pads du kit courant dans le lecteur. Stable (lit le kit
   *  via une ref) pour ne PAS re-décoder à chaque mouvement de slider. */
  const kitRef = useRef(kit);
  kitRef.current = kit;
  const reloadSampler = useCallback(async () => {
    const s = sampler();
    if (s) await s.loadKit(kitRef.current, f => kitFileUrl(kitRef.current.name, f));
  }, [sampler]);

  // Recharge les ÉCHANTILLONS seulement quand la liste des fichiers change
  // (ajout/retrait/reverse) — pas à chaque réglage de gain/pan/tune.
  const filesSig = useMemo(
    () => kit.samples.map(s => `${s.note}:${s.file}:${s.reverse ? 'r' : ''}`).join('|'),
    [kit.samples],
  );
  useEffect(() => { void reloadSampler(); }, [filesSig, kit.name, reloadSampler]);

  // ── Import d'un fichier (drag & drop ou sélecteur) ─────────────────────
  const importFile = useCallback(
    async (note: number, file: File) => {
      if (!validKitName(kit.name)) {
        say('⚠️ Donne d’abord un nom au kit', 'text-amber-400');
        return;
      }
      if (!isAllowedAudio(file.name)) {
        say(`❌ Format non supporté (${KIT_ALLOWED_EXTS.join(', ')})`, 'text-red-400');
        return;
      }
      if (file.size > KIT_MAX_BYTES) {
        say('❌ Fichier trop gros (max 25 Mo)', 'text-red-400');
        return;
      }
      setBusy(true);
      try {
        const stored = await uploadKitSample(kit.name, file);
        setKit(k => {
          const existing = sampleForNote(k, note);
          const s = {
            note,
            file: stored,
            name: file.name,
            gain: existing?.gain ?? DEFAULT_PAD.gain,
            pan: existing?.pan ?? DEFAULT_PAD.pan,
            tune: existing?.tune ?? DEFAULT_PAD.tune,
            loop: existing?.loop ?? false,
            choke: existing?.choke ?? DEFAULT_PAD.choke,
            velSens: existing?.velSens ?? DEFAULT_PAD.velSens,
            startMs: existing?.startMs ?? DEFAULT_PAD.startMs,
            reverse: existing?.reverse ?? DEFAULT_PAD.reverse,
          };
          return withSample(k, s);
        });
        setSelected(note);
        setDirty(true);
        say(`✅ ${padLabel(note)} ← ${file.name}`, 'text-green-400');
      } catch (e) {
        say(`❌ ${(e as Error).message}`, 'text-red-400');
      } finally {
        setBusy(false);
      }
    },
    [kit.name, say],
  );

  const onDropPad = (e: React.DragEvent, note: number) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) void importFile(note, f);
  };

  const pickFileFor = (note: number) => {
    pendingNote.current = note;
    fileRef.current?.click();
  };

  // ── Écoute d'un pad ────────────────────────────────────────────────────
  const audition = useCallback(
    async (note: number) => {
      const s = sampler();
      const pad = sampleForNote(kit, note);
      if (!s || !pad) return;
      if (!s.has(note)) await s.loadKit(kit, f => kitFileUrl(kit.name, f));
      s.noteOn(note, pad, 1);
    },
    [kit, sampler],
  );

  // ── Sauvegarde / suppression de kit ────────────────────────────────────
  const save = useCallback(async () => {
    if (!validKitName(kit.name)) {
      say('⚠️ Nom de kit invalide', 'text-amber-400');
      return;
    }
    setBusy(true);
    try {
      await saveKit({ ...kit, name: kit.name.trim() });
      setKits(await listKits());
      setDirty(false);
      onKitChange?.(kit.name.trim());
      say('💾 Kit sauvegardé', 'text-green-400');
    } catch (e) {
      say(`❌ ${(e as Error).message}`, 'text-red-400');
    } finally {
      setBusy(false);
    }
  }, [kit, onKitChange, say]);

  const removeKit = useCallback(async () => {
    if (!validKitName(kit.name)) return;
    if (!window.confirm(`Supprimer définitivement le kit « ${kit.name} » (échantillons compris) ?`)) return;
    try {
      await deleteKit(kit.name);
      setKit({ name: '', samples: [] });
      setName('');
      setKits(await listKits());
      setDirty(false);
      onKitChange?.(null);
      say('🗑️ Kit supprimé', 'text-gray-400');
    } catch (e) {
      say(`❌ ${(e as Error).message}`, 'text-red-400');
    }
  }, [kit.name, onKitChange, say]);

  const sel = useMemo(() => (selected === null ? null : sampleForNote(kit, selected) ?? null), [kit, selected]);

  // ── Waveform du pad sélectionné (enveloppe + durée) ────────────────
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [durMs, setDurMs] = useState(0);
  useEffect(() => {
    if (selected === null) {
      setPeaks(null);
      setDurMs(0);
      return;
    }
    const s = sampler();
    const p = s?.getPeaks(selected) ?? null;
    setPeaks(p);
    setDurMs(s ? s.durationOf(selected) * 1000 : 0);
  }, [selected, kit, sampler]);

  const patch = (p: Partial<Parameters<typeof updateSample>[2]>) => {
    if (selected === null) return;
    setKit(k => updateSample(k, selected, p));
    setDirty(true);
  };

  /** Crée un KIT VIERGE (vide) — pour repartir de zéro sans copier un kit. */
  const newKit = useCallback(() => {
    if (dirty && !window.confirm('Abandonner les modifications non sauvegardées ?')) return;
    setSelected(null);
    setPeaks(null);
    setDurMs(0);
    setKit({ name: '', samples: [] });
    setName('');
    setDirty(false);
    samplerRef.current?.stopAll();
    say('➕ Nouveau kit vide — importe des échantillons puis nomme-le', 'text-sky-300');
  }, [dirty, say]);

  /** DUPLIQUE le kit courant (mapping + échantillons) sous un NOUVEAU nom. */
  const duplicate = useCallback(async () => {
    if (!validKitName(kit.name)) {
      say('⚠️ Nomme puis sauvegarde le kit avant de le dupliquer', 'text-amber-400');
      return;
    }
    const input = window.prompt('Nom du nouveau kit :', `${kit.name.trim()} copie`);
    if (input === null) return;
    const to = input.trim();
    if (!validKitName(to)) { say('⚠️ Nom de kit invalide', 'text-amber-400'); return; }
    if (kits.some(k => k.name === to)) { say('⚠️ Un kit de ce nom existe déjà', 'text-amber-400'); return; }
    setBusy(true);
    try {
      // La copie se fait côté SERVEUR : on sauvegarde d'abord les réglages courants.
      if (dirty) await saveKit({ ...kit, name: kit.name.trim() });
      await duplicateKit(kit.name.trim(), to);
      setKits(await listKits());
      setSelected(null);
      setKit(await loadKit(to));
      setName(to);
      setDirty(false);
      onKitChange?.(to);
      say(`📑 Kit dupliqué → « ${to} »`, 'text-green-400');
    } catch (e) {
      say(`❌ ${(e as Error).message}`, 'text-red-400');
    } finally {
      setBusy(false);
    }
  }, [kit, kits, dirty, onKitChange, say]);

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center bg-black/70 overflow-y-auto p-3 sm:p-6">
      <div className="w-full max-w-4xl bg-gray-900 rounded-xl border border-gray-700 shadow-2xl">
        {/* En-tête */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-800">
          <span className="text-lg">🥁</span>
          <h3 className="text-white font-bold">Kit de batterie perso</h3>
          <span className="text-xs text-gray-500">tes échantillons, mappés sur les pads MIDI</span>
          <button
            onClick={onClose}
            className="ml-auto p-1 rounded hover:bg-gray-800 text-gray-400 hover:text-white"
            title="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barre kit : nom + kits existants + actions */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-gray-800 bg-black/20">
          <label className="text-[11px] text-gray-400">Kit</label>
          <input
            value={name}
            onChange={e => { setName(e.target.value); setKit(k => ({ ...k, name: e.target.value })); setDirty(true); }}
            placeholder="Nom du kit (ex. Mon kit rock)"
            className="px-2 py-1 rounded bg-gray-800 border border-gray-700 text-sm text-white w-56"
            spellCheck={false}
          />
          <select
            value=""
            onChange={async e => {
              const n = e.target.value;
              if (!n) return;
              setKit(await loadKit(n));
              setName(n);
              setDirty(false);
              say(`Kit « ${n} » chargé`);
            }}
            className="px-2 py-1 rounded bg-gray-800 border border-gray-700 text-sm text-gray-200"
            title="Charger un kit existant"
          >
            <option value="">📂 Charger…</option>
            {kits.map(k => (
              <option key={k.name} value={k.name}>{k.name} ({k.samples})</option>
            ))}
          </select>
          <span className="text-[11px] text-gray-500">{kitSummary(kit)}</span>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={newKit}
              className="px-2.5 py-1 rounded text-xs bg-sky-900/40 border border-sky-700/50 text-sky-300 hover:bg-sky-800/40 flex items-center gap-1"
              title="Créer un kit VIERGE (vide)"
            >
              ➕ Nouveau
            </button>
            <button
              onClick={duplicate}
              disabled={busy || !validKitName(kit.name)}
              className="px-2.5 py-1 rounded text-xs bg-indigo-900/40 border border-indigo-700/50 text-indigo-300 hover:bg-indigo-800/40 disabled:opacity-40 flex items-center gap-1"
              title="Dupliquer ce kit (mapping + échantillons)"
            >
              📑 Dupliquer
            </button>
            <button
              onClick={save}
              disabled={busy || !validKitName(kit.name)}
              className="px-2.5 py-1 rounded text-xs font-semibold bg-green-900/40 border border-green-700/50 text-green-300 hover:bg-green-800/40 disabled:opacity-40 flex items-center gap-1"
              title="Sauvegarder le kit (le branche sur la piste Drums)"
            >
              <Save className="w-3.5 h-3.5" /> {dirty ? 'Sauvegarder' : 'Sauvegardé'}
            </button>
            <button
              onClick={removeKit}
              disabled={busy || !validKitName(kit.name)}
              className="px-2.5 py-1 rounded text-xs bg-red-900/30 border border-red-800/50 text-red-300 hover:bg-red-900/50 disabled:opacity-40 flex items-center gap-1"
              title="Supprimer le kit"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Grille des pads par famille */}
        <div className="px-4 py-3 max-h-[46vh] overflow-y-auto">
          {KIT_PAD_GROUPS.map(g => (
            <div key={g.label} className="mb-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">{g.label}</div>
              <div className="flex flex-wrap gap-2">
                {g.notes.map(note => {
                  const s = sampleForNote(kit, note);
                  return (
                    <div
                      key={note}
                      onDragOver={e => e.preventDefault()}
                      onDrop={e => onDropPad(e, note)}
                      onClick={() => { setSelected(note); if (s) void audition(note); }}
                      className={`w-[112px] h-[74px] rounded-lg border p-1.5 cursor-pointer transition-colors flex flex-col justify-between ${
                        flash[note]
                          ? 'border-amber-400 bg-amber-500/25 ring-2 ring-amber-400/80'
                          : selected === note
                            ? 'border-sky-500 bg-sky-900/20'
                            : 'border-gray-700 bg-gray-800/50 hover:border-gray-500'
                      }`}
                      data-playing={flash[note] ? 'true' : undefined}
                      title={s ? `${s.name ?? s.file} — clic pour écouter` : 'Glisse un fichier audio ici (ou clic pour choisir)'}
                    >
                      <div className="text-[10px] text-gray-400 truncate">{padLabel(note)}</div>
                      <div className="flex items-center gap-1 min-w-0">
                        {s ? <FileAudio className="w-3 h-3 text-cyan-400 shrink-0" /> : <Upload className="w-3 h-3 text-gray-600 shrink-0" />}
                        <span className={`text-[9px] truncate ${s ? 'text-cyan-300' : 'text-gray-600'}`}>
                          {s ? (s.name ?? s.file) : 'vide'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] text-gray-600">{note}</span>
                        {s && (
                          <span className="flex gap-1">
                            <button
                              onClick={e => { e.stopPropagation(); void audition(note); }}
                              className="text-cyan-400 hover:text-cyan-200"
                              title="Écouter"
                            >
                              <Play className="w-3 h-3" />
                            </button>
                            <button
                              onClick={e => { e.stopPropagation(); setKit(k => withoutSample(k, note)); setDirty(true); }}
                              className="text-red-400 hover:text-red-200"
                              title="Retirer ce pad"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="text-[11px] text-gray-500">
            Glisse un fichier audio sur un pad (ou clique sur un pad vide) : {KIT_ALLOWED_EXTS.join(' · ')} — 25 Mo max.
          </p>
        </div>

        {/* Réglages du pad sélectionné */}
        <div className="px-4 py-3 border-t border-gray-800">
          {sel ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm text-white font-semibold">
                {padLabel(sel.note)} <span className="text-gray-500 font-normal">({sel.name ?? sel.file})</span>
              </span>
              {([
                ['Gain', 'gain', 0, 2, 0.01],
                ['Pan', 'pan', -1, 1, 0.01],
                ['Tune', 'tune', -12, 12, 1],
                ['Vélocité', 'velSens', 0, 1, 0.05],
                ['Départ', 'startMs', 0, 500, 1],
              ] as const).map(([label, key, min, max, step]) => (
                <label key={key} className="flex items-center gap-1 text-[11px] text-gray-400" title={PAD_HELP[key]}>
                  {label}
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={sel[key] as number}
                    onChange={e => patch({ [key]: parseFloat(e.target.value) } as never)}
                    className="w-24 accent-sky-500"
                  />
                  <span className="text-gray-300 w-10 text-right">{(sel[key] as number).toFixed(2)}</span>
                </label>
              ))}
              <label className="flex items-center gap-1 text-[11px] text-gray-400" title="Un pad du même groupe coupe les autres">
                Choke
                <select
                  value={sel.choke ?? ''}
                  onChange={e => patch({ choke: e.target.value || null })}
                  className="px-1 py-0.5 rounded bg-gray-800 border border-gray-700 text-gray-200 text-[11px]"
                >
                  {CHOKE_GROUPS.map(g => (
                    <option key={g.value} value={g.value}>{g.label}</option>
                  ))}
                  {sel.choke && !CHOKE_GROUPS.some(g => g.value === sel.choke) && (
                    <option value={sel.choke}>{sel.choke} (perso)</option>
                  )}
                </select>
              </label>
              <label className="flex items-center gap-1 text-[11px] text-gray-400" title={`Partir après le début : ${sel.startMs} ms`}>
                {sel.startMs} ms
              </label>
              <label className="flex items-center gap-1 text-[11px] text-gray-400" title="Boucle le sample">
                <input
                  type="checkbox"
                  checked={!!sel.loop}
                  onChange={e => patch({ loop: e.target.checked })}
                  className="accent-sky-500"
                />
                Boucle
              </label>
              <label className="flex items-center gap-1 text-[11px] text-gray-400" title="Joue le sample à l'envers">
                <input
                  type="checkbox"
                  checked={!!sel.reverse}
                  onChange={e => patch({ reverse: e.target.checked })}
                  className="accent-sky-500"
                />
                Inversé
              </label>
              <button
                onClick={() => void audition(sel.note)}
                className="px-2 py-1 rounded text-xs bg-cyan-900/40 border border-cyan-700/50 text-cyan-300 hover:bg-cyan-800/40 flex items-center gap-1"
              >
                <Play className="w-3.5 h-3.5" /> Écouter
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-gray-500">
              Sélectionne un pad pour régler gain / panoramique / accordage / choke.
            </p>
          )}

          {/* Waveform du pad + LOCATOR de départ (façon sampler) */}
          {sel && (
            <div className="mt-2">
              {peaks && peaks.length > 0 ? (
                <PadWaveform
                  peaks={peaks}
                  durationMs={durMs}
                  startMs={sel.startMs}
                  onChange={ms => patch({ startMs: ms })}
                />
              ) : (
                <p className="text-[11px] text-gray-500">
                  Waveform disponible quand l’échantillon est chargé (clique ▶ Écouter d’abord).
                </p>
              )}
            </div>
          )}
          {status && <p className="text-[11px] mt-2 text-gray-300">{status}</p>}
        </div>

        {/* Choix de fichier (pad en attente) */}
        <input
          ref={fileRef}
          type="file"
          accept=".wav,.mp3,.ogg,.flac,.m4a,.aiff,audio/*"
          className="hidden"
          onChange={e => {
            const f = e.target.files?.[0];
            const note = pendingNote.current;
            if (f && note !== null) void importFile(note, f);
            e.target.value = '';
            pendingNote.current = null;
          }}
        />
      </div>
    </div>
  );
}

/** Ré-export pratique pour les tests. */
export { isEmptyKit, parseKit };
