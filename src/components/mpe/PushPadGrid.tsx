/**
 * 🥁 PushPadGrid — simulation Ableton Push 3 : 64 pads (8×8) déclenchables.
 *
 * - Chaque pad joue un sample importé (wav/mp3/ogg/flac/m4a/aiff) ; un appui
 *   ARRÊTE la lecture précédente du pad et REDÉCLENCHE sans délai (retrigger,
 *   comportement drum machine).
 * - Import par pad (bouton 🎵 ou clic droit) ou global (bouton « Import »),
 *   uploadé sur le serveur (~/samples/pads/) et joué via Web Audio.
 * - Couleurs : chaque pad peut recevoir la couleur de son choix (mode
 *   🎨 Peindre : on sélectionne une teinte puis on clique sur les pads) ;
 *   « Appliquer à tous » ramène tous les pads au dégradé global (hue +
 *   mode). Les cases ont un dégradé interne qui leur donne un relief
 *   légèrement convexe.
 * - Tempo & métronome : l'audio importé initialise le tempo du pad
 *   (détection automatique, ajustable). Le premier déclenchement démarre
 *   un MÉTRONOME qui tourne en parallèle (audible si désiré 🔉) ; tous les
 *   appuis suivants sont quantifiés sur le prochain battement (synchronisés
 *   métronomiquement). Le bouton ■ Stop arrête pads + métronome.
 * - 🔁 Mode LOOP par défaut : les samples bouclent en continu jusqu'au
 *   ■ Stop (toggle global persistant ; un nouvel appui redéclenche la
 *   boucle depuis le début — retrigger).
 * - Persistance locale (localStorage `chordzic_pads`) : slots (samples +
 *   couleurs + tempos par pad), couleur globale, volume, mode de lecture,
 *   loop — au chargement.
 */
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Upload, X, Volume2 } from 'lucide-react';
import {
  EMPTY_PAD_COLOR,
  PAD_COUNT,
  PAD_PALETTE,
  PadColorConfig,
  PadPlayer,
  PadSlot,
  GradientMode,
  clearPadColors,
  clearPadGroups,
  detectTempo,
  emptyPads,
  groupIndicesOf,
  groupNumber,
  labelFromFilename,
  padSampleUrl,
  paintPad,
  setPadGroup,
  setPadTempo,
  slotColor,
  stopPadServer,
  swapPadSlots,
  triggerPadServer,
  uploadPadSample,
} from '../../lib/padBank';
import './PushPadGrid.css';

const LS_KEY = 'chordzic_pads';

/** Anticipation (s) des déclenchements serveur : la commande part AVANT le
 *  battement pour compenser la latence réseau + démarrage ffplay. */
const SERVER_PLAY_LEAD_S = 0.06;

/** Chemin de lecture des samples. */
type PlayMode = 'browser' | 'server';

/** Mode de jeu des pads :
 * - 'mixture' : chaque clic MIXE le pad avec ceux déjà lancés (polyphonique) ;
 * - 'single'  : chaque pad (ou groupe) coupe TOUS les autres pour se lancer
 *   seul (monophonique). Les groupes sont traités comme un pad unique. */
type GameMode = 'mixture' | 'single';

interface StoredPads {
  slots: PadSlot[];
  color: PadColorConfig;
  volume: number;
  /** Lecture des samples : navigateur (Web Audio) ou serveur (ffplay). */
  playMode: PlayMode;
  /** Mode loop (défaut : vrai — les samples bouclent jusqu'au Stop). */
  loop: boolean;
  /** Mode de jeu : mixage (défaut) ou solo (un seul pad à la fois). */
  gameMode: GameMode;
}

const DEFAULT_STORED: StoredPads = {
  slots: emptyPads(),
  color: { ...EMPTY_PAD_COLOR },
  volume: 0.9,
  playMode: 'browser',
  loop: true,
  gameMode: 'mixture',
};

function loadStored(): StoredPads {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return DEFAULT_STORED;
    const j = JSON.parse(raw);
    const slots = Array.isArray(j.slots) && j.slots.length === PAD_COUNT
      ? j.slots.map((s: PadSlot) => ({
          file: s.file ?? null,
          label: s.label ?? '',
          // Migration : les anciens slots sans couleur suivent le dégradé global
          hue: typeof s.hue === 'number' ? s.hue : null,
          tempo: typeof s.tempo === 'number' ? s.tempo : null,
          groupId: typeof s.groupId === 'string' && s.groupId ? s.groupId : null,
        }))
      : emptyPads();
    return {
      slots,
      color: {
        hue: typeof j.color?.hue === 'number' ? j.color.hue : EMPTY_PAD_COLOR.hue,
        mode: (['solid', 'h', 'v', 'diag'] as const).includes(j.color?.mode) ? j.color.mode : EMPTY_PAD_COLOR.mode,
      },
      volume: typeof j.volume === 'number' ? Math.max(0, Math.min(1, j.volume)) : 0.9,
      playMode: j.playMode === 'server' ? 'server' : 'browser',
      loop: j.loop === false ? false : true, // défaut : loop ON
      gameMode: j.gameMode === 'single' ? 'single' : 'mixture',
    };
  } catch {
    return DEFAULT_STORED;
  }
}

interface PushPadGridProps {
  onClose: () => void;
}

function PushPadGrid({ onClose }: PushPadGridProps) {
  const [stored] = useState(loadStored);
  const [slots, setSlots] = useState<PadSlot[]>(stored.slots);
  const [color, setColor] = useState<PadColorConfig>(stored.color);
  const [volume, setVolume] = useState(stored.volume);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  /** Mode peinture : le clic sur un pad lui applique la couleur choisie. */
  const [painting, setPainting] = useState(false);
  /** État du métronome (badge temps réel). */
  const [metro, setMetro] = useState({ running: false, beat: 0, bpm: 120 });
  /** Pads ARMÉS (en attente du prochain battement — quantification). */
  const [armed, setArmed] = useState<ReadonlySet<number>>(new Set());
  /** Pad survolé (cible de l'édition du tempo). */
  const [hoverPad, setHoverPad] = useState<number | null>(null);
  /** Le clic du métronome est-il audible ? */
  const [metroAudible, setMetroAudible] = useState(false);
  /** Chemin de lecture : navigateur (Web Audio) ou serveur (ffplay). */
  const [playMode, setPlayModeState] = useState<PlayMode>(stored.playMode);
  /** Mode loop : les samples bouclent jusqu'au Stop (défaut : vrai). */
  const [loop, setLoop] = useState(stored.loop);
  /** Mode de jeu : 'mixture' (mixer les pads) ou 'single' (un seul à la fois). */
  const [gameMode, setGameModeState] = useState<GameMode>(stored.gameMode);
  /** Mode GROUPAGE : les clics successifs sélectionnent les pads du groupe. */
  const [groupMode, setGroupMode] = useState(false);
  /** Pads sélectionnés pour le groupage (indices). */
  const [groupSelection, setGroupSelection] = useState<ReadonlySet<number>>(new Set());
  /** Timers serveur en attente (quantification) — annulés au Stop. */
  const serverTimersRef = useRef(new Map<number, number>());
  /** Import en attente de confirmation du tempo (modale obligatoire). */
  const [pendingImport, setPendingImport] = useState<{
    index: number; file: string; label: string; tempo: number;
  } | null>(null);
  /** Index du pad source d'un glisser-déposer (swap). */
  const dragIndexRef = useRef<number | null>(null);

  // Lecteur Web Audio (créé au montage — déclenché par un clic → autoplay OK)
  const playerRef = useRef<PadPlayer | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingIndexRef = useRef<number | null>(null);

  useEffect(() => {
    const ctx = new AudioContext();
    void ctx.resume();
    const player = new PadPlayer(ctx);
    player.setVolume(stored.volume);
    // Le métronome prévient l'UI à chaque battement (badge + désarmement)
    player.onBeat = (beat, bpm) => {
      setMetro({ running: true, beat: beat % 4, bpm });
      setArmed(new Set()); // le beat est passé : les pads armés ont joué
    };
    playerRef.current = player;
    // Recharge les buffers des pads déjà assignés
    stored.slots.forEach((s, i) => {
      if (s.file) void player.load(i, padSampleUrl(s.file));
    });
    // Map des timers figée ici : le ref ne doit pas être relu au démontage.
    const timers = serverTimersRef.current;
    return () => {
      for (const [, t] of timers) window.clearTimeout(t);
      timers.clear();
      player.stopMetronome();
      player.stopAll();
      void stopPadServer();
      void ctx.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persistance à chaque changement
  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ slots, color, volume, playMode, loop, gameMode }));
    } catch {
      /* stockage plein — ignoré */
    }
  }, [slots, color, volume, playMode, loop, gameMode]);

  const setStatusFlash = useCallback((msg: string) => {
    setStatus(msg);
    window.setTimeout(() => setStatus(''), 2500);
  }, []);

  // ── Déclenchement (retrigger) ──

  /** Change le chemin de lecture (annule les armements serveur en attente). */
  const setPlayMode = useCallback((m: PlayMode) => {
    setPlayModeState(m);
    if (m === 'browser') {
      for (const [, t] of serverTimersRef.current) window.clearTimeout(t);
      serverTimersRef.current.clear();
      setArmed(new Set());
    }
  }, []);

  /** Arme un pad pour le prochain battement côté SERVEUR : la commande part
   * ANTICIPÉE (SERVER_PLAY_LEAD_S) pour arriver pile au beat. */
  const armServerPad = useCallback((index: number) => {
    const player = playerRef.current;
    const slot = slots[index];
    if (!player || !slot?.file) return;
    setArmed(prev => {
      const n = new Set(prev);
      n.add(index);
      return n;
    });
    const delayMs = Math.max(0, (player.nextBeatTime() - player.currentTime() - SERVER_PLAY_LEAD_S) * 1000);
    const timer = window.setTimeout(() => {
      serverTimersRef.current.delete(index);
      void triggerPadServer(slot.file!, volume * 100, loop);
    }, delayMs);
    serverTimersRef.current.set(index, timer);
  }, [slots, volume, loop]);

  /**
   * Déclenche un pad selon le chemin de lecture :
   * - navigateur : Web Audio local (métronome + quantification exacte) ;
   * - serveur : ffplay côté backend — le métronome local reste le maestro,
   *   la commande part ANTICIPÉE (SERVER_PLAY_LEAD_S) pour arriver au beat.
   */
  const playPad = useCallback((index: number) => {
    const player = playerRef.current;
    const slot = slots[index];
    if (!player || !slot?.file) return;
    const tempo = slot.tempo ?? 120;
    if (playMode === 'server') {
      if (!player.isMetronomeRunning()) {
        player.startMetronome(tempo);
        void triggerPadServer(slot.file, volume * 100, loop); // coup d'ancre
        return;
      }
      armServerPad(index);
      return;
    }
    const res = player.playQuantized(index, tempo, loop);
    if (res === 'armed') {
      setArmed(prev => {
        const n = new Set(prev);
        n.add(index);
        return n;
      });
    }
  }, [playMode, slots, volume, loop, armServerPad]);

  /** Déclenche un GROUPE de pads SIMULTANÉMENT (comme un seul pad) :
   * - Mix : le groupe se MIXE avec ceux déjà lancés (polyphonique) ;
   * - Single : le groupe coupe tout le reste et se lance seul ;
   * - au PREMIER lancement (métronome à l'arrêt), TOUS les pads du groupe
   *   jouent au même instant (pas seulement le premier) ;
   * - métronome en route → le groupe entier est armé pour le même beat. */
  const playPadGroup = useCallback((indices: number[]) => {
    const player = playerRef.current;
    const valid = indices.filter(i => slots[i]?.file);
    if (valid.length === 0 || !player) return;
    if (gameMode === 'single') {
      // Single : le groupe est un pad UNIQUE — il coupe tous les autres
      player.stopAll();
      void stopPadServer();
    }
    if (playMode === 'server') {
      if (!player.isMetronomeRunning()) {
        // Départ simultané : le métronome démarre au tempo du groupe et
        // TOUS les pads jouent immédiatement (coup d'ancre groupé).
        player.startMetronome(slots[valid[0]]!.tempo ?? 120);
        for (const idx of valid) void triggerPadServer(slots[idx]!.file!, volume * 100, loop);
        return;
      }
      for (const idx of valid) armServerPad(idx);
      return;
    }
    // Navigateur : tous les pads du groupe démarrent ensemble (immédiat
    // ou au même prochain battement selon l'état du métronome).
    const res = player.playGroup(valid, slots[valid[0]]!.tempo ?? 120, loop);
    if (res === 'armed') {
      setArmed(prev => {
        const n = new Set(prev);
        for (const idx of valid) n.add(idx);
        return n;
      });
    }
  }, [gameMode, playMode, slots, volume, loop, armServerPad]);

  // ── Clic sur un pad : peinture, groupage, groupe ou déclenchement ──
  const onPadClick = useCallback((index: number) => {
    if (painting) {
      // Pose la couleur choisie sur CE pad (mode peinture)
      setSlots(prev => paintPad(prev, index, color.hue));
      return;
    }
    if (groupMode) {
      // Mode GROUPAGE : sélection successive (toggle) — pas de lecture
      setGroupSelection(prev => {
        const n = new Set(prev);
        if (n.has(index)) n.delete(index); else n.add(index);
        return n;
      });
      return;
    }
    // Pad GROUPÉ → le groupe entier réagit simultanément (comme un pad unique)
    const group = groupIndicesOf(slots, index);
    if (group.length > 1) {
      playPadGroup(group);
      return;
    }
    // Pad libre : en mode SINGLE, il coupe TOUS les autres pour se lancer seul
    if (gameMode === 'single') {
      playerRef.current?.stopAll();
      void stopPadServer();
    }
    playPad(index);
  }, [painting, color.hue, groupMode, slots, playPad, playPadGroup, gameMode]);

  /** Applique le groupage : les pads sélectionnés reçoivent un groupId commun. */
  const applyGroup = useCallback(() => {
    const sel = [...groupSelection].sort((a, b) => a - b);
    if (sel.length < 2) {
      setStatusFlash('👥 Sélectionne au moins 2 pads');
      return;
    }
    const existing = new Set(slots.map(s => s.groupId).filter((g): g is string => !!g));
    let n = 1;
    while (existing.has(`g${n}`)) n++;
    const gid = `g${n}`;
    setSlots(prev => setPadGroup(prev, sel, gid));
    setGroupSelection(new Set());
    setGroupMode(false);
    setStatusFlash(`👥 Groupe ${n} créé (${sel.length} pads)`);
  }, [groupSelection, slots, setStatusFlash]);

  /** Dégroupe les pads sélectionnés. */
  const ungroup = useCallback(() => {
    const sel = [...groupSelection];
    if (sel.length === 0) {
      setStatusFlash('✕ Sélectionne des pads à dégrouper');
      return;
    }
    setSlots(prev => clearPadGroups(prev, sel));
    setGroupSelection(new Set());
    setStatusFlash(`✕ ${sel.length} pad${sel.length > 1 ? 's' : ''} dégroupé${sel.length > 1 ? 's' : ''}`);
  }, [groupSelection, setStatusFlash]);

  // ── Import ──
  const pickFile = useCallback((index: number) => {
    pendingIndexRef.current = index;
    fileRef.current?.click();
  }, []);

  const onFileSelected = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    // Pad ciblé (clic droit / 🎵), sinon import global → premier pad libre
    const target = pendingIndexRef.current;
    let index = target;
    if (index === null) {
      index = slots.findIndex(s => !s.file);
      if (index < 0) index = 0;
    }
    setBusy(true);
    const name = await uploadPadSample(file);
    setBusy(false);
    if (!name) {
      setStatusFlash('❌ Import échoué (format non supporté ou trop gros)');
      pendingIndexRef.current = null;
      return;
    }
    const ok = await playerRef.current?.load(index, padSampleUrl(name));
    // tempo_imported : détection automatique sur l'échantillon décodé
    // (pré-remplit la modale de confirmation — l'utilisateur VALIDE ou
    // corrige le tempo, il dirige le déclenchement calé du pad).
    let tempo: number | null = null;
    if (ok) {
      const buf = playerRef.current?.buffers[index];
      if (buf) tempo = detectTempo(buf.getChannelData(0), buf.sampleRate);
    }
    // ⚠️ Modale de saisie du tempo : l'import n'est confirmé qu'après
    // validation (le tempo du sample est essentiel au déclenchement calé).
    setPendingImport({
      index,
      file: name,
      label: labelFromFilename(file.name),
      tempo: tempo ?? 120,
    });
    pendingIndexRef.current = null;
  }, [slots, setStatusFlash]);

  /** Confirme l'import (modale tempo) : pose le sample + le tempo saisi. */
  const confirmImport = useCallback(() => {
    if (!pendingImport) return;
    const { index, file, label, tempo } = pendingImport;
    setSlots(prev => {
      const next = [...prev];
      next[index] = { file, label, hue: null, tempo };
      return next;
    });
    setStatusFlash(`✅ ${label} → pad ${index + 1} · ${tempo} BPM`);
    setPendingImport(null);
  }, [pendingImport, setStatusFlash]);

  const clearPad = useCallback((index: number) => {
    setSlots(prev => {
      const next = [...prev];
      // Le pad vidé quitte aussi son groupe (un pad vide ne réagit plus)
      next[index] = { file: null, label: '', hue: null, tempo: null, groupId: null };
      return next;
    });
    playerRef.current?.stopAll();
  }, []);

  /** Glisser-déposer : la position du pad d'ARRIVÉE remplace celle du pad
   * de DÉPART (échange des deux slots). */
  const onPadDrop = useCallback((target: number) => {
    const from = dragIndexRef.current;
    dragIndexRef.current = null;
    if (from !== null && from !== target) {
      setSlots(prev => swapPadSlots(prev, from, target));
    }
  }, []);

  const onContextMenu = useCallback((e: React.MouseEvent, index: number) => {
    e.preventDefault();
    pickFile(index); // clic droit = assigner
  }, [pickFile]);

  /** Tempo affiché/éditable : pad survolé (tempo importé) sinon métronome. */
  const tempoTarget = hoverPad !== null && slots[hoverPad]?.tempo !== null
    ? { pad: hoverPad, bpm: slots[hoverPad]?.tempo ?? 120 }
    : { pad: null, bpm: metro.bpm };

  const onTempoChange = (v: number) => {
    if (tempoTarget.pad !== null) {
      setSlots(prev => setPadTempo(prev, tempoTarget.pad!, v));
    } else {
      playerRef.current?.setBpm(v);
      setMetro(m => ({ ...m, bpm: v }));
    }
  };

  /** ■ Stop : arrête tous les pads + le métronome + les lectures serveur. */
  const onStop = useCallback(() => {
    for (const [, t] of serverTimersRef.current) window.clearTimeout(t);
    serverTimersRef.current.clear();
    playerRef.current?.stopAll();
    playerRef.current?.stopMetronome();
    void stopPadServer();
    setArmed(new Set());
    setMetro(m => ({ ...m, running: false }));
  }, []);

  const setHue = (hue: number) => setColor(prev => ({ ...prev, hue }));
  const setMode = (mode: GradientMode) => setColor(prev => ({ ...prev, mode }));
  const onVolume = (v: number) => {
    const vol = v / 100;
    setVolume(vol);
    playerRef.current?.setVolume(vol);
  };

  const MODES: { value: GradientMode; label: string }[] = [
    { value: 'solid', label: '■' },
    { value: 'h', label: '▶' },
    { value: 'v', label: '▼' },
    { value: 'diag', label: '⤡' },
  ];

  return (
    <div className="fixed inset-1 sm:inset-2 z-50 flex items-stretch bg-black/70 backdrop-blur-sm p-1 sm:p-2">
      <div className="w-full max-w-[1100px] mx-auto bg-[var(--c-panel-2)] border border-gray-700 rounded-2xl shadow-2xl p-2 sm:p-3 flex flex-col gap-2 max-h-full">
        {/* ── Titre ── */}
        <div className="flex items-center justify-between shrink-0">
          <h2 className="text-sm font-bold text-gray-200 tracking-wide">
            🥁 Push 3 — Pads <span className="text-gray-500 font-normal">(64 · retrigger immédiat)</span>
          </h2>
          <div className="flex items-center gap-2">
            {status && <span className="text-[10px] text-cyan-300">{status}</span>}
            <button
              onClick={() => {
                pendingIndexRef.current = null; // import global
                fileRef.current?.click();
              }}
              disabled={busy}
              className="px-2.5 py-1 text-[10px] font-bold rounded-md bg-[#2f6ba8] border border-[#3a7ab8] text-white hover:bg-[#3a7ab8] transition-colors disabled:opacity-40"
              title="Importer un sample audio (wav/mp3/ogg/flac/m4a/aiff) vers le premier pad libre"
            >
              <Upload className="w-3 h-3 inline mr-1" /> Importer
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-md text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
              title="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ── Grille 8×8 ── */}
        <div className="flex-1 min-h-0 grid grid-cols-8 gap-1 sm:gap-1.5 rounded-xl p-1.5 border border-gray-800 bg-[var(--c-grad)]">
          {slots.map((slot, i) => {
            const bg = slotColor(slot, i, color);
            const has = !!slot.file;
            const isArmed = armed.has(i);
            const isSelected = groupSelection.has(i);
            const gNum = groupNumber(slot.groupId);
            return (
              <div
                key={i}
                onClick={() => onPadClick(i)}
                onContextMenu={(e) => onContextMenu(e, i)}
                onMouseEnter={() => setHoverPad(i)}
                onMouseLeave={() => setHoverPad(h => (h === i ? null : h))}
                draggable={!painting && !groupMode && has}
                onDragStart={(e) => {
                  dragIndexRef.current = i;
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(i));
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); onPadDrop(i); }}
                className={`push-pad relative rounded-lg border transition-transform active:scale-95 hover:brightness-110 select-none cursor-pointer ${isArmed ? 'push-pad-armed' : ''} ${isSelected ? 'push-pad-selected' : ''} ${
                  has ? 'border-black/40' : 'border-gray-700/40'
                }`}
                style={{ background: bg, opacity: has ? 1 : 0.3 }}
                title={`Pad ${i + 1}${has ? ` — ${slot.label}${slot.tempo ? ` · ${slot.tempo} BPM` : ''}` : ''}${gNum !== null ? ` · Groupe ${gNum}` : ''} (clic = jouer calé${groupMode ? ' — sélection de groupe' : ''}, clic droit = remplacer, glisser = déplacer)${painting ? ' — 🎨 clic = peindre' : ''}${isArmed ? ' — ⏳ en attente du prochain temps' : ''}`}
              >
                {has ? (
                  <>
                    {/* ✕ Remove : vide le pad (stopPropagation — ne joue pas) */}
                    <button
                      onClick={(e) => { e.stopPropagation(); clearPad(i); }}
                      onMouseDown={(e) => e.stopPropagation()}
                      className="push-pad-remove absolute top-0.5 left-0.5 z-10 w-4 h-4 flex items-center justify-center rounded bg-black/50 text-white/80 hover:bg-red-600 hover:text-white text-[9px] font-bold leading-none"
                      title={`Vider le pad ${i + 1}`}
                    >
                      ✕
                    </button>
                    <span className="push-pad-label absolute inset-x-0 bottom-0.5 text-center text-[8px] sm:text-[9px] font-bold text-black/70 truncate px-0.5">
                      {slot.label}
                    </span>
                    {slot.tempo !== null && (
                      <span className="push-pad-label absolute top-0.5 right-1 text-[7px] font-mono font-bold text-black/60">
                        ⚡{slot.tempo}
                      </span>
                    )}
                    {gNum !== null && (
                      <span className="push-pad-label absolute top-0.5 left-4 text-[7px] font-mono font-bold text-black/60">
                        G{gNum}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="push-pad-label absolute inset-0 flex items-center justify-center text-[10px] text-black/40 font-bold">
                    {i + 1}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* ── Barre d'outils : couleurs, dégradé, volume, astuces ── */}
        <div className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 shrink-0">Couleur</span>
          <div className="flex items-center gap-1 shrink-0">
            {PAD_PALETTE.map(p => (
              <button
                key={p.name}
                onClick={() => setHue(p.hue)}
                className={`w-5 h-5 rounded-md border transition-transform hover:scale-110 ${
                  color.hue === p.hue ? 'border-white ring-1 ring-white' : 'border-black/40'
                }`}
                style={{ background: p.hue < 0 ? '#e9e9e9' : `hsl(${p.hue}, 85%, 55%)` }}
                title={p.name}
              />
            ))}
          </div>
          <div className="w-px h-4 bg-gray-700/60 shrink-0" />
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 shrink-0">Dégradé</span>
          <div className="flex items-center gap-1 shrink-0">
            {MODES.map(m => (
              <button
                key={m.value}
                onClick={() => setMode(m.value)}
                className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-colors ${
                  color.mode === m.value
                    ? 'bg-cyan-900/40 border-cyan-500/50 text-cyan-300'
                    : 'bg-gray-800/60 border-gray-700/60 text-gray-500 hover:text-gray-300'
                }`}
                title={m.value === 'solid' ? 'Solide' : m.value === 'h' ? 'Horizontal' : m.value === 'v' ? 'Vertical' : 'Diagonal'}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="w-px h-4 bg-gray-700/60 shrink-0" />
          <button
            onClick={() => setPainting(p => !p)}
            className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-colors shrink-0 ${
              painting
                ? 'bg-pink-900/50 border-pink-500/60 text-pink-200'
                : 'bg-gray-800/60 border-gray-700/60 text-gray-500 hover:text-gray-300'
            }`}
            title="Mode peinture : clique sur les pads pour leur poser la couleur choisie (le clic ne joue plus le sample)"
          >
            🎨 Peindre {painting ? '●' : ''}
          </button>
          <button
            onClick={() => setSlots(prev => clearPadColors(prev))}
            className="px-2 py-0.5 text-[10px] font-bold rounded border border-gray-700/60 bg-gray-800/60 text-gray-500 hover:text-gray-300 transition-colors shrink-0"
            title="Tous les pads suivent le dégradé global (hue + mode) — les couleurs posées pad par pad sont effacées"
          >
            Appliquer à tous
          </button>

          <div className="w-px h-4 bg-gray-700/60 shrink-0" />
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 shrink-0">Tempo</span>
          <input
            type="range" min={40} max={240} value={tempoTarget.bpm}
            onChange={(e) => onTempoChange(parseInt(e.target.value))}
            className="w-20 accent-cyan-500"
            title={tempoTarget.pad !== null
              ? `Tempo importé du pad ${tempoTarget.pad + 1} (métronome au déclenchement de ce pad)`
              : 'Tempo du métronome (survole un pad pour régler SON tempo)'}
          />
          <span className="text-[10px] font-mono text-cyan-300 w-9 text-right shrink-0">{tempoTarget.bpm} BPM</span>
          {tempoTarget.pad !== null && (
            <span className="text-[9px] text-gray-500 shrink-0">pad {tempoTarget.pad + 1}</span>
          )}
          <button
            onClick={() => {
              const a = !metroAudible;
              setMetroAudible(a);
              playerRef.current?.setMetroAudible(a);
            }}
            className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-colors shrink-0 ${
              metroAudible
                ? 'bg-green-900/40 border-green-500/50 text-green-300'
                : 'bg-gray-800/60 border-gray-700/60 text-gray-500 hover:text-gray-300'
            }`}
            title="Métronome audible / muet (il tourne dès le premier appui sur un pad ; tu peux l'écouter ou non)"
          >
            🔉 {metroAudible ? 'Son' : 'Muet'}
          </button>
          <span className={`text-[10px] font-mono shrink-0 ${metro.running ? 'text-green-400' : 'text-gray-600'}`}>
            {metro.running ? `● ${metro.bpm} BPM · ${metro.beat + 1}` : '● —'}
          </span>
          <button
            onClick={onStop}
            className="px-2.5 py-1 text-[10px] font-bold rounded-md bg-red-900/60 border border-red-500/60 text-red-200 hover:bg-red-800/70 transition-colors shrink-0"
            title="■ Stop : arrête tous les pads et le métronome"
          >
            ■ Stop
          </button>
          <div className="w-px h-4 bg-gray-700/60 shrink-0" />
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 shrink-0">Lecture</span>
          <button
            onClick={() => setPlayMode('browser')}
            className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-colors shrink-0 ${
              playMode === 'browser'
                ? 'bg-cyan-900/40 border-cyan-500/50 text-cyan-300'
                : 'bg-gray-800/60 border-gray-700/60 text-gray-500 hover:text-gray-300'
            }`}
            title="Les samples sont joués par le NAVIGATEUR (Web Audio) — synchronisation exacte avec le métronome"
          >
            🖥 Navig.
          </button>
          <button
            onClick={() => setPlayMode('server')}
            className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-colors shrink-0 ${
              playMode === 'server'
                ? 'bg-cyan-900/40 border-cyan-500/50 text-cyan-300'
                : 'bg-gray-800/60 border-gray-700/60 text-gray-500 hover:text-gray-300'
            }`}
            title="Les samples sont joués par le SERVEUR (ffplay — sortie audio du PC). Le métronome reste local ; les déclenchements sont anticipés pour arriver sur le battement"
          >
            🖧 Serveur
          </button>
          <button
            onClick={() => setLoop(l => !l)}
            className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-colors shrink-0 ${
              loop
                ? 'bg-emerald-900/40 border-emerald-500/50 text-emerald-300'
                : 'bg-gray-800/60 border-gray-700/60 text-gray-500 hover:text-gray-300'
            }`}
            title="Mode LOOP (défaut : ON) : les samples bouclent en continu jusqu'au ■ Stop — désactive pour un déclenchement one-shot"
          >
            🔁 Loop {loop ? 'ON' : 'OFF'}
          </button>

          <div className="w-px h-4 bg-gray-700/60 shrink-0" />
          <span className="text-[9px] font-bold uppercase tracking-wider text-gray-500 shrink-0">Mode</span>
          <button
            onClick={() => setGameModeState('mixture')}
            className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-colors shrink-0 ${
              gameMode === 'mixture'
                ? 'bg-sky-900/40 border-sky-500/50 text-sky-300'
                : 'bg-gray-800/60 border-gray-700/60 text-gray-500 hover:text-gray-300'
            }`}
            title="Mode MIXTURE : chaque clic joue le pad en le MIXANT avec ceux déjà lancés (polyphonique)"
          >
            🔀 Mix
          </button>
          <button
            onClick={() => setGameModeState('single')}
            className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-colors shrink-0 ${
              gameMode === 'single'
                ? 'bg-amber-900/40 border-amber-500/50 text-amber-300'
                : 'bg-gray-800/60 border-gray-700/60 text-gray-500 hover:text-gray-300'
            }`}
            title="Mode SINGLE : chaque pad (ou groupe) coupe TOUS les autres pour se lancer seul (monophonique)"
          >
            ① Single
          </button>
          <button
            onClick={() => {
              setGroupMode(g => {
                if (g) setGroupSelection(new Set());
                return !g;
              });
            }}
            className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-colors shrink-0 ${
              groupMode
                ? 'bg-violet-900/40 border-violet-500/50 text-violet-300'
                : 'bg-gray-800/60 border-gray-700/60 text-gray-500 hover:text-gray-300'
            }`}
            title="Mode GROUPAGE : clique successivement sur les pads à grouper (sélection), puis « ✓ Grouper » — les pads groupés réagissent simultanément, comme un seul pad (dans les deux modes Mix/Single)"
          >
            👥 Grouper {groupMode ? '●' : ''}
          </button>
          {groupMode && (
            <>
              <button
                onClick={applyGroup}
                disabled={groupSelection.size < 2}
                className="px-2 py-0.5 text-[10px] font-bold rounded border transition-colors shrink-0 bg-violet-900/40 border-violet-500/50 text-violet-200 hover:bg-violet-800/40 disabled:opacity-40 disabled:hover:bg-violet-900/40"
                title="Crée le groupe avec les pads sélectionnés (2 minimum)"
              >
                ✓ Grouper ({groupSelection.size})
              </button>
              <button
                onClick={ungroup}
                className="px-2 py-0.5 text-[10px] font-bold rounded border transition-colors shrink-0 bg-gray-800/60 border-gray-700/60 text-gray-400 hover:text-white hover:bg-gray-700/60"
                title="Retire les pads sélectionnés de leur groupe"
              >
                ✕ Dégrouper
              </button>
            </>
          )}
          <div className="w-px h-4 bg-gray-700/60 shrink-0" />
          <div className="flex items-center gap-1.5 shrink-0">
            <Volume2 className="w-3 h-3 text-gray-500" />
            <input
              type="range" min={0} max={100} value={Math.round(volume * 100)}
              onChange={(e) => onVolume(parseInt(e.target.value))}
              className="w-24 accent-green-500"
              title="Volume des pads"
            />
          </div>
          <div className="flex-1" />
          <span className="text-[9px] text-gray-500 shrink-0">
            Clic = jouer (calé métronome) · ✕ au survol = vider le pad · glisser = déplacer (échange) · 🔀 Mix = mixer les pads · ① Single = un seul à la fois · 👥 Grouper = sélection successive (les groupes réagissent ensemble) · 🖥/🖧 = lecture navigateur ou serveur · 🎨 Peindre = couleur par pad · Clic droit / 🎵 = assigner (tempo demandé) · {PAD_COUNT} pads
          </span>
        </div>

        {/* Input fichier caché (assignation pad ou import global) */}
        <input
          ref={fileRef}
          type="file"
          accept=".wav,.mp3,.ogg,.flac,.m4a,.aiff,audio/*"
          className="hidden"
          onChange={onFileSelected}
        />
      </div>

      {/* ── Modale : tempo du sample à l'import (obligatoire) ── */}
      {pendingImport && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60"
          onClick={() => setPendingImport(null)}
        >
          <div
            className="bg-[var(--c-raise)] border border-gray-600 rounded-xl p-4 w-80 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-gray-100 mb-1">🎵 Tempo du sample</h3>
            <p className="text-[10px] text-gray-400 mb-3 truncate">{pendingImport.label}</p>
            <p className="text-[10px] text-gray-500 mb-1">
              Tempo en BPM — il dirige le déclenchement calé sur le métronome :
            </p>
            <div className="flex items-center gap-2 mb-4">
              <input
                type="range" min={40} max={240} value={pendingImport.tempo}
                onChange={(e) => setPendingImport(p => p ? { ...p, tempo: parseInt(e.target.value) } : p)}
                className="flex-1 accent-cyan-500"
                autoFocus
              />
              <input
                type="number" min={40} max={240} value={pendingImport.tempo}
                onChange={(e) => setPendingImport(p => p ? { ...p, tempo: Math.max(40, Math.min(240, parseInt(e.target.value) || 120)) } : p)}
                className="w-14 bg-gray-800 text-[11px] font-mono text-cyan-300 rounded-md border border-gray-600 px-1 py-0.5 text-center outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPendingImport(null)}
                className="px-3 py-1 text-[10px] font-bold rounded-md bg-gray-800 border border-gray-600 text-gray-300 hover:bg-gray-700 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={confirmImport}
                className="px-3 py-1 text-[10px] font-bold rounded-md bg-[#2f6ba8] border border-[#3a7ab8] text-white hover:bg-[#3a7ab8] transition-colors"
              >
                Importer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(PushPadGrid);
