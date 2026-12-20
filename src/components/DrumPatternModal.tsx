/**
 * DrumPatternLab — laboratoire de patterns batterie (multi-mesures).
 *
 * 1 à 4 mesures ; CHAQUE mesure a sa propre combinaison (A-B, A-B-C-D).
 * Blocs contigus 3/4/5/6/8, K remplace L/R, pas 3 K consécutifs.
 * Portées par groupes de 2 mesures max ; capsules alignées au-dessus des
 * points. Clic sur un point = l'instrument sonne (échantillon rendu par
 * /render-wav, mis en cache). Play = rendu complet en boucle (Web Audio).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BaseName, DrumCombo, Spread, Token } from '../lib/drumPatterns';
import { BLOCK_SIZES, generateCombos, hasThreeConsecutiveK } from '../lib/drumPatterns';
import { backendUrl } from '../lib/chordUtils';

type Instrument = 'ride' | 'hihat' | 'snare' | 'tom1' | 'tom2' | 'tom3' | 'kick';
const INSTRUMENTS: Instrument[] = ['ride', 'hihat', 'snare', 'tom1', 'tom2', 'tom3', 'kick'];
const STAFF_ROWS: Instrument[] = ['ride', 'hihat', 'snare', 'tom1', 'tom2', 'tom3', 'kick'];
const BLOCK_COLORS = ['#38bdf8', '#a78bfa', '#f59e0b', '#34d399', '#f472b6', '#facc15'];
const GM: Record<Instrument, number> = { kick: 36, snare: 38, hihat: 42, ride: 51, tom1: 45, tom2: 47, tom3: 50 };

const defaultInstrument = (t: Token): Instrument => (t === 'K' ? 'kick' : t === 'R' ? 'ride' : 'hihat');

/** Points de boucle EXACTS : on repère le premier échantillon audible du
 *  buffer (le rendu peut laisser un silence de tête) puis on projette la
 *  durée musicale (N mesures × 4 temps) à partir de ce point, arrondie à
 *  l'échantillon. Évite trou de tête ET queue de silence. */
function loopPoints(buf: AudioBuffer, measures: number, tempo: number): { start: number; end: number } {
  const sr = buf.sampleRate;
  const data = buf.getChannelData(0);
  const thr = 0.004; // -48 dB
  let first = 0;
  while (first < data.length && Math.abs(data[first]) < thr) first++;
  if (first >= data.length) first = 0;
  const startSample = Math.max(0, first - Math.round(0.002 * sr)); // 2 ms de garde
  const musicalSamples = Math.round(((measures * 4 * 60) / Math.max(40, tempo)) * sr);
  const endSample = Math.min(data.length, startSample + musicalSamples);
  return { start: startSample / sr, end: endSample / sr };
}

/** Contexte audio partagé par le labo. */
let actx: AudioContext | null = null;
const audioCtx = (): AudioContext => {
  if (!actx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    actx = new C();
  }
  return actx;
};

/** Sprites SVG remplis (ride, hihat, snare, toms, kick). */
function StaffSprite({ inst }: { inst: Instrument }) {
  const gold = '#e7b34a', goldDark = '#b8862f', head = '#e8edf4', rim = '#5b6676', shell = '#3c4657';
  switch (inst) {
    case 'ride':
      return (<svg viewBox="0 0 24 18" width={18} height={14} aria-hidden>
        <ellipse cx="12" cy="7" rx="10" ry="3.4" fill={gold} stroke={goldDark} strokeWidth="1" />
        <ellipse cx="12" cy="6.2" rx="3.2" ry="1.2" fill="#f6d488" />
        <path d="M12 10.4v5.2M8.5 16h7" stroke={rim} strokeWidth="1.2" strokeLinecap="round" /></svg>);
    case 'hihat':
      return (<svg viewBox="0 0 24 18" width={18} height={14} aria-hidden>
        <ellipse cx="12" cy="8.4" rx="9" ry="3" fill={gold} stroke={goldDark} strokeWidth="1" />
        <ellipse cx="12" cy="5.6" rx="9" ry="3" fill="#f2c66a" stroke={goldDark} strokeWidth="1" />
        <path d="M12 11.4v4.2M8.5 16h7" stroke={rim} strokeWidth="1.2" strokeLinecap="round" /></svg>);
    case 'snare':
      return (<svg viewBox="0 0 24 18" width={18} height={14} aria-hidden>
        <rect x="3" y="5" width="18" height="7" rx="2.2" fill={shell} />
        <ellipse cx="12" cy="5" rx="9" ry="2.4" fill={head} stroke={rim} strokeWidth="1" />
        <path d="M6 13.5l2.6-2.2M10.6 13.5l2.6-2.2M15.2 13.5l2.6-2.2" stroke="#c9d3df" strokeWidth="1" strokeLinecap="round" /></svg>);
    case 'tom1': case 'tom2': case 'tom3': {
      const w = inst === 'tom1' ? 11 : inst === 'tom2' ? 9 : 7;
      return (<svg viewBox="0 0 24 18" width={18} height={14} aria-hidden>
        <rect x={12 - w} y="7" width={w * 2} height="6" rx="1.6" fill={shell} />
        <ellipse cx="12" cy="7" rx={w} ry={w * 0.3} fill={head} stroke={rim} strokeWidth="1" /></svg>);
    }
    case 'kick':
      return (<svg viewBox="0 0 24 18" width={18} height={14} aria-hidden>
        <circle cx="12" cy="10" r="7" fill={shell} stroke={rim} strokeWidth="1" />
        <circle cx="12" cy="10" r="4.6" fill={head} />
        <circle cx="12" cy="10" r="1.3" fill={rim} />
        <path d="M12 1.4v2.4" stroke={gold} strokeWidth="1.6" strokeLinecap="round" /></svg>);
    default:
      return <svg viewBox="0 0 24 18" width={18} height={14} aria-hidden><circle cx="12" cy="9" r="6" fill={head} /></svg>;
  }
}

const pickKey = (m: number, slot: number) => `${m}:${slot}`;

export default function DrumPatternModal({
  onClose,
  onInsert,
}: {
  onClose: () => void;
  /** Insère les notes (toutes mesures) dans la piste Drums, à la tête de lecture. */
  onInsert?: (notes: Array<{ pitch: number; startTime: number; duration: number; velocity: number }>) => void;
}) {
  const [measures, setMeasures] = useState(1);
  const [bases, setBases] = useState<BaseName[]>(['paradiddle']);
  const [sizes, setSizes] = useState<number[]>([3, 4, 5, 6]);
  const [singles, setSingles] = useState(2);
  const [singlesSpread, setSinglesSpread] = useState<Spread>('even');
  const [doubles, setDoubles] = useState(1);
  const [doublesSpread, setDoublesSpread] = useState<Spread>('downbeats');
  const [cap, setCap] = useState(60);
  const [picks, setPicks] = useState<number[]>([0, 0, 0, 0]);
  const [ov, setOv] = useState<Record<string, { inst?: Instrument; hand?: 'L' | 'R' }>>({});
  const [tempo, setTempo] = useState(120);
  const [metroOn, setMetroOn] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'staff' | 'combos' | 'params'>('staff');

  const combos = useMemo(() => generateCombos({
    bases, blockSizes: sizes, cap,
    kick: { singles, singlesSpread, doubles, doublesSpread },
  }), [bases, sizes, singles, singlesSpread, doubles, doublesSpread, cap]);

  const comboFor = useCallback((m: number): DrumCombo | null => {
    if (combos.length === 0) return null;
    return combos[Math.min(picks[m] ?? 0, combos.length - 1)];
  }, [combos, picks]);

  const effToken = (m: number, slot: number): Token => {
    const c = comboFor(m);
    if (!c) return 'L';
    const o = ov[pickKey(m, slot)];
    return o?.inst === 'kick' ? 'K' : (o?.hand ?? c.tokens[slot]);
  };
  const instrumentAt = (m: number, slot: number): Instrument => {
    const c = comboFor(m);
    const t = effToken(m, slot);
    return t === 'K' ? 'kick' : (ov[pickKey(m, slot)]?.inst ?? defaultInstrument(t));
  };

  /** Cycle : ride → hihat → snare → tom1 → tom2 → tom3 → kick → ride. */
  const cycleInstrument = (m: number, slot: number) => {
    const c = comboFor(m);
    if (!c) return;
    const k = pickKey(m, slot);
    const cur = instrumentAt(m, slot);
    const next = INSTRUMENTS[(INSTRUMENTS.indexOf(cur) + 1) % INSTRUMENTS.length];
    if (next === 'kick') {
      const tokens = c.tokens.map((_t, i) => effToken(m, i));
      tokens[slot] = 'K';
      if (hasThreeConsecutiveK(tokens)) { setMsg('Trois K consécutifs interdits'); return; }
      setOv(prev => ({ ...prev, [k]: { inst: 'kick', hand: effToken(m, slot) as 'L' | 'R' } }));
      return;
    }
    if (cur === 'kick') {
      const hand = (ov[k]?.hand ?? (c.tokens[slot] === 'K' ? 'R' : (c.tokens[slot] as 'L' | 'R')));
      setOv(prev => ({ ...prev, [k]: { hand, inst: 'ride' } }));
      return;
    }
    setOv(prev => ({ ...prev, [k]: { ...prev[k], inst: next } }));
  };

  const blockRanges = (c: DrumCombo) => {
    let start = 0;
    return c.blocks.map((n, i) => { const r = { start, end: start + n, color: BLOCK_COLORS[i % BLOCK_COLORS.length] }; start += n; return r; });
  };
  const colorAt = (m: number, slot: number): string => {
    const c = comboFor(m);
    if (!c) return BLOCK_COLORS[0];
    return (blockRanges(c).find(x => slot >= x.start && slot < x.end) ?? { color: BLOCK_COLORS[0] }).color;
  };

  /** Toutes les notes (toutes mesures) du labo. */
  const allNotes = () => {
    const out: Array<{ pitch: number; startTime: number; duration: number; velocity: number }> = [];
    for (let m = 0; m < measures; m++) {
      for (let slot = 0; slot < 16; slot++) {
        const inst = instrumentAt(m, slot);
        out.push({ pitch: GM[inst], startTime: (m * 16 + slot) * 0.25, duration: 0.12, velocity: inst === 'kick' ? 110 : 88 });
      }
    }
    if (metroOn) {
      for (let b = 0; b < measures * 4; b++) {
        out.push({ pitch: 37, startTime: b, duration: 0.08, velocity: 58 });
      }
    }
    // QUEUE INaudible : force le rendu à couvrir la FIN de la dernière mesure.
    // Sans elle, le serveur arrête le buffer à la dernière note (≈ 3,08 temps)
    // et la boucle était écrêtée à cette durée → timing faux.
    out.push({ pitch: 37, startTime: measures * 4 - 0.02, duration: 0.02, velocity: 1 });
    return out.sort((a, b) => a.startTime - b.startTime);
  };

  /* ---------- pré-écoute d'un coup (échantillon render-wav, en cache) ---------- */
  const hitCache = useRef<Map<Instrument, AudioBuffer>>(new Map());
  const hitLoading = useRef<Set<Instrument>>(new Set());
  const loadHit = async (inst: Instrument): Promise<AudioBuffer | null> => {
    const cached = hitCache.current.get(inst);
    if (cached) return cached;
    if (hitLoading.current.has(inst)) return null;
    hitLoading.current.add(inst);
    try {
      const resp = await fetch(`${backendUrl()}/render-wav`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tempo, sig: '4/4', master_vol: 127,
          tracks: [{ channel: 9, program: 0, volume: 100, mute: false, drums: true }],
          custom_notes: [{ channel: 9, start_time: 0, pitch: GM[inst], duration: 0.18, velocity: 110 }],
          custom_channels: [9],
        }),
      });
      if (!resp.ok) return null;
      const buf = await audioCtx().decodeAudioData(await resp.arrayBuffer());
      hitCache.current.set(inst, buf);
      return buf;
    } catch { return null; } finally { hitLoading.current.delete(inst); }
  };
  const playHit = async (inst: Instrument) => {
    const buf = await loadHit(inst);
    if (!buf) return;
    const c = audioCtx();
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain(); g.gain.value = 1;
    src.connect(g); g.connect(c.destination);
    src.start();
  };

  /* ---------- lecture en boucle du pattern complet (render-wav) ---------- */
  const loopSrc = useRef<AudioBufferSourceNode | null>(null);
  const stopLoop = useCallback(() => {
    try { loopSrc.current?.stop(); } catch { /* déjà arrêté */ }
    loopSrc.current = null;
    setPlaying(false);
  }, []);
  const startLoop = useCallback(async () => {
    stopLoop();
    setMsg(null);
    const notes = allNotes();
    try {
      const resp = await fetch(`${backendUrl()}/render-wav`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tempo, sig: '4/4', master_vol: 127,
          tracks: [{ channel: 9, program: 0, volume: 100, mute: false, drums: true }],
          // /render-wav attend du snake_case : start_time (pas startTime).
          custom_notes: notes.map(n => ({
            channel: 9,
            start_time: n.startTime,
            pitch: n.pitch,
            duration: n.duration,
            velocity: n.velocity,
          })),
          custom_channels: [9],
        }),
      });
      if (!resp.ok) throw new Error(await resp.text());
      const buf = await audioCtx().decodeAudioData(await resp.arrayBuffer());
      const c = audioCtx();
      const src = c.createBufferSource();
      src.buffer = buf;
      // BOUCLE EXACTE : le rendu contient une queue de silence ; boucler sur
      // tout le buffer produisait un trou à chaque tour. On limite la boucle
      // à la durée musicale (N mesures × 4 temps), échantillon-précis.
      const lp = loopPoints(buf, measures, tempo);
      src.loop = true;
      src.loopStart = lp.start;
      src.loopEnd = lp.end;
      const g = c.createGain(); g.gain.value = 1;
      src.connect(g); g.connect(c.destination);
      src.start(0, lp.start);
      // Trace de contrôle : valeurs réelles du buffer.
      const sr = buf.sampleRate;
      const expected = Math.round(((measures * 4 * 60) / Math.max(40, tempo)) * sr);
      console.log('[drumlab]',
        'sr', sr,
        '| buffer', buf.length, 'ech. (' + buf.duration.toFixed(4) + 's)',
        '| boucle', Math.round(lp.start * sr), '→', Math.round(lp.end * sr), 'ech.',
        '| attendu', expected, 'ech.',
        '| écart', Math.round(lp.end * sr) - (Math.round(lp.start * sr) + expected), 'ech.');
      loopSrc.current = src;
      setPlaying(true);
    } catch (e) {
      setMsg(`Lecture impossible : ${String((e as Error).message).slice(0, 80)}`);
      setPlaying(false);
    }
  }, [tempo, measures, metroOn, combos, picks, ov]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mise à jour à chaud : toute modification relance la boucle.
  const playingRef = useRef(false); playingRef.current = playing;
  useEffect(() => {
    if (!playingRef.current) return;
    const t = setTimeout(() => { void startLoop(); }, 250);
    return () => clearTimeout(t);
  }, [startLoop]);

  useEffect(() => () => { stopLoop(); }, [stopLoop]);

  const insert = () => {
    if (!onInsert) return;
    onInsert(allNotes().filter(n => n.pitch !== 37));
    setMsg('✅ Pattern inséré à la tête de lecture (piste Drums)');
  };

  const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

  /** Mesures par portée : 2 maximum. */
  const staffGroups: number[][] = [];
  for (let m = 0; m < measures; m += 2) staffGroups.push(Array.from({ length: Math.min(2, measures - m) }, (_, i) => m + i));

  return (
    <div className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-black/70 sm:p-3" onClick={onClose}>
      <div data-mobile-tab={mobileTab}
        className="drumlab-panel w-full h-full sm:h-auto sm:max-w-6xl sm:max-h-[92vh] overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-gray-700 bg-gray-950 flex flex-col"
        onClick={e => e.stopPropagation()}>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-800 px-2 sm:px-4 py-2">
          <h2 className="text-sm font-bold text-white">🥁 Patterns batterie</h2>
          <div className="flex flex-wrap items-center gap-2 text-[10px] sm:text-[11px] text-gray-300">
            <label className="flex items-center gap-1">Mesures
              <select value={measures} onChange={e => setMeasures(+e.target.value)} className="bg-gray-900 border border-gray-700 rounded px-1">
                {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1" title="Clic dans le même flux que le pattern">
              <input type="checkbox" checked={metroOn} onChange={e => setMetroOn(e.target.checked)} /> Métronome
            </label>
            <label className="flex items-center gap-1">Tempo
              <input type="number" step={0.01} min={40} max={240} value={tempo}
                onChange={e => { const v = Number(e.target.value.replace(',', '.')); if (Number.isFinite(v)) setTempo(Math.max(40, Math.min(240, Math.round(v * 100) / 100))); }}
                className="w-16 bg-gray-900 border border-gray-700 rounded px-1" /> BPM
            </label>
            <button onClick={() => (playing ? stopLoop() : startLoop())}
              className={`px-3 py-1 rounded border text-xs font-bold ${playing ? 'border-red-500 text-red-300 bg-red-950/40' : 'border-emerald-600 text-emerald-300 bg-emerald-950/30'}`}>
              {playing ? '⏹ Stop' : '▶ Play'}</button>
            <button onClick={insert} disabled={!onInsert}
              className="px-3 py-1 rounded border border-sky-600 text-sky-300 bg-sky-950/30 text-xs font-bold disabled:opacity-40">
              ⬇ Insérer</button>
            {msg && <span className="text-amber-300">{msg}</span>}
          </div>
          <button onClick={onClose} className="px-2 py-1 text-xs rounded border border-gray-700 text-gray-400 hover:text-white">✕</button>
        </div>

        <div className="drumlab-tabs border-b border-gray-800 text-[11px]">
          {([['staff', 'Portée'], ['combos', 'Combinaisons'], ['params', 'Paramètres']] as const).map(([id, label]) => (
            <button key={id} onClick={() => setMobileTab(id)}
              className={`flex-1 py-2 ${mobileTab === id ? 'text-sky-300 border-b-2 border-sky-500' : 'text-gray-500'}`}>{label}</button>
          ))}
        </div>

        {/* PARAMÈTRES */}
        <div className="drumlab-params flex flex-wrap items-end gap-2 sm:gap-3 border-b border-gray-800 px-2 sm:px-4 py-2 text-[10px] sm:text-[11px] text-gray-300">
          <label className="flex flex-col gap-1">Patterns
            <span className="flex flex-wrap gap-2">
              {(['paradiddle', 'doublestroke', 'singlestroke'] as BaseName[]).map(b => (
                <label key={b} className="flex items-center gap-1">
                  <input type="checkbox" checked={bases.includes(b)} onChange={() => setBases(v => toggle(v, b))} />{b}
                </label>
              ))}
            </span>
          </label>
          <label className="flex flex-col gap-1">Blocs
            <span className="flex flex-wrap gap-2">
              {BLOCK_SIZES.map(s => (
                <label key={s} className="flex items-center gap-1">
                  <input type="checkbox" checked={sizes.includes(s)} onChange={() => setSizes(v => toggle(v, s))} />{s}
                </label>
              ))}
            </span>
          </label>
          <label className="flex flex-col gap-1">K isolés : {singles}
            <input type="range" min={0} max={6} value={singles} onChange={e => setSingles(+e.target.value)} />
            <select value={singlesSpread} onChange={e => setSinglesSpread(e.target.value as Spread)} className="bg-gray-900 border border-gray-700 rounded px-1">
              <option value="even">répartis</option><option value="downbeats">temps forts</option><option value="clustered">groupés</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">KK : {doubles}
            <input type="range" min={0} max={5} value={doubles} onChange={e => setDoubles(+e.target.value)} />
            <select value={doublesSpread} onChange={e => setDoublesSpread(e.target.value as Spread)} className="bg-gray-900 border border-gray-700 rounded px-1">
              <option value="even">répartis</option><option value="downbeats">temps forts</option><option value="clustered">groupés</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">Plafond : {cap}
            <input type="range" min={12} max={200} step={4} value={cap} onChange={e => setCap(+e.target.value)} />
          </label>
          <span className="ml-auto text-gray-500">{combos.length} combinaison(s)</span>
        </div>

        {/* COMBINAISONS */}
        <div className="drumlab-combos flex-1 overflow-y-auto p-3 space-y-2">
          {combos.map((c, i) => (
            <div key={i} className="rounded-lg border border-gray-800 p-2">
              <div className="flex items-center justify-between text-[10px] text-gray-500 mb-1">
                <span>{c.base} · rot {c.rotation}{c.mirrored ? ' · miroir' : ''} · {c.kicks} K · {c.blocks.join('+')}</span>
                <span className="flex gap-1">
                  {Array.from({ length: measures }, (_, m) => (
                    <button key={m} onClick={() => setPicks(p => p.map((v, j) => (j === m ? i : v)))}
                      className={`px-1.5 py-0.5 rounded border text-[9px] ${(picks[m] ?? 0) === i ? 'border-sky-500 text-sky-300' : 'border-gray-700 text-gray-500'}`}
                      title={`Utiliser pour la mesure ${m + 1}`}>M{m + 1}</button>
                  ))}
                </span>
              </div>
              <div className="flex gap-[2px] sm:gap-[3px] overflow-x-auto">
                {blockRanges(c).map((b, bi) => (
                  <div key={bi} className="flex gap-[2px] sm:gap-[3px] p-[2px] rounded" style={{ background: `${b.color}22` }}>
                    {c.tokens.slice(b.start, b.end).map((t, s) => (
                      <span key={s} className="w-5 h-5 sm:w-6 sm:h-6 shrink-0 flex items-center justify-center rounded-[5px] text-[9px] sm:text-[10px] font-bold"
                        style={{ background: `${b.color}33`, border: `1px solid ${b.color}`, color: b.color }}>{t}</span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* PORTÉE : une grille à 16 colonnes par mesure — les capsules et les
            points partagent EXACTEMENT les mêmes colonnes (alignement garanti).
            2 mesures maximum par ligne sur grand écran, empilées sur mobile. */}
        <div className="drumlab-staff flex-1 min-h-0 border-t border-gray-800 p-2 sm:p-3 overflow-y-auto">
          {staffGroups.map((group, gi) => (
            <div key={gi} className="flex flex-col sm:flex-row gap-3 mb-3">
              {group.map(m => {
                const c = comboFor(m);
                return (
                  <div key={m} className="flex-1 min-w-0">
                    <div className="text-[9px] text-gray-500 mb-0.5 truncate">
                      Mesure {m + 1}{c ? ` · ${c.base} · ${c.blocks.join('+')}` : ''}
                    </div>
                    <div className="flex items-stretch">
                      {/* colonne des sprites (hauteur = capsules + 7 lignes) */}
                      <div className="w-6 shrink-0 flex flex-col">
                        <div style={{ height: 22 }} />
                        {STAFF_ROWS.map(row => (
                          <div key={row} className="flex items-center justify-center" style={{ height: 15 }}>
                            <StaffSprite inst={row} />
                          </div>
                        ))}
                      </div>
                      {/* grille 16 colonnes : ligne 1 = capsules, lignes 2-8 = portée */}
                      <div className="flex-1 min-w-0" style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(16, minmax(0, 1fr))',
                        gridTemplateRows: '22px repeat(7, 15px)',
                      }}>
                        {Array.from({ length: 16 }, (_, slot) => {
                          const t = effToken(m, slot);
                          const color = colorAt(m, slot);
                          return (
                            <button key={`cap-${slot}`} onClick={() => cycleInstrument(m, slot)}
                              title={`${t} → ${instrumentAt(m, slot)} (clic : instrument suivant)`}
                              className="m-[1px] rounded-[4px] flex items-center justify-center font-bold leading-none"
                              style={{ background: `${color}33`, border: `1px solid ${color}`, color, fontSize: 8 }}>{t}</button>
                          );
                        })}
                        {STAFF_ROWS.map(row => Array.from({ length: 16 }, (_, slot) => (
                          <div key={`${row}-${slot}`} className="border-t border-gray-800/70 flex items-center justify-center">
                            {instrumentAt(m, slot) === row && (
                              <button onClick={() => playHit(row)} title={`${row} — cliquez pour écouter`}
                                className="w-1.5 h-1.5 rounded-full hover:scale-150"
                                style={{ background: colorAt(m, slot) }} />
                            )}
                          </div>
                        )))}
                      </div>
                    </div>
                    {/* barre des blocs, alignée sous la grille */}
                    <div className="flex mt-1 ml-6 h-1.5 rounded overflow-hidden">
                      {c ? blockRanges(c).map((b, k) => (
                        <div key={k} style={{ flexGrow: b.end - b.start, background: b.color }} title={`Bloc ${b.end - b.start}`} />
                      )) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
