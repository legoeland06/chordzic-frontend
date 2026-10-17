/**
 * LearningPanel — panneau « 🎓 Apprentissage » (phase 3).
 *
 * L'algorithme de génération a des règles en dur ; ce panneau lui permet de
 * les AFFINER depuis un corpus d'exemples (des grilles JSON déposées dans
 * `~/ChordZIC/corpus/` géré par le serveur) :
 *   - voir la liste du corpus (pattern / groove / mesures) ;
 *   - ajouter un exemple (fichier JSON) ou en retirer un ;
 *   - relancer l'apprentissage et lire le RAPPORT différentiel
 *     (profil appris vs règles en dur du moteur) ;
 *   - ACTIVER le profil appris (le moteur suit alors le corpus) ou le couper.
 *
 * Toutes les données viennent du serveur (aucune logique métier ici).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addCorpus,
  clearRules,
  deleteCorpus,
  getRulesReport,
  getRulesState,
  listCorpus,
  runLearn,
  setRulesEnabled,
  setRulesInfluence,
  type CorpusFile,
  type RulesReport,
  type RulesState,
} from '../lib/learningApi';

/** Style affiché (« reggae|binaire » → « reggae · binaire »).
 *  Depuis le 18/10/2026, le style vient du SOUS-DOSSIER du corpus. */
function styleLabel(f: CorpusFile): string {
  const p = f.style || f.pattern || 'inconnu';
  const g = f.groove || 'ternaire';
  return `${p} · ${g}`;
}

function dateLabel(ms: number): string {
  if (!ms) return '—';
  try {
    return new Date(ms * 1000).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  } catch {
    return '—';
  }
}

function LearningPanel() {
  const [files, setFiles] = useState<CorpusFile[]>([]);
  const [state, setState] = useState<RulesState | null>(null);
  const [report, setReport] = useState<RulesReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);
  /** Pondération des notes manuelles (vérité terrain), en % (100 = neutre). */
  const [weight, setWeight] = useState(100);
  /** Influence : mode automatique (gradué par les données) ou manuel. */
  const [inflAuto, setInflAuto] = useState(true);
  const [inflValue, setInflValue] = useState(30);
  const [fullMeasures, setFullMeasures] = useState(6000);
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const [f, s, r] = await Promise.all([listCorpus(), getRulesState(), getRulesReport()]);
      setFiles(f);
      setState(s);
      setReport(r);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Synchronise le curseur de pondération avec l'état serveur. */
  useEffect(() => {
    if (state) setWeight(state.manualWeight || 100);
  }, [state]);

  /** Synchronise le réglage d'influence avec l'état serveur. */
  useEffect(() => {
    if (!state) return;
    if (state.influence === null) {
      setInflAuto(true);
    } else {
      setInflAuto(false);
      setInflValue(state.influence);
    }
    setFullMeasures(state.fullMeasures || 6000);
  }, [state]);

  /** Exécute une action serveur avec verrou + rafraîchissement. */
  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await fn();
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  const onPickFile = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const doc = JSON.parse(text);
      await act(() => addCorpus(doc));
    } catch (e) {
      setError(`Fichier illisible : ${e instanceof Error ? e.message : String(e)}`);
    }
    if (inputRef.current) inputRef.current.value = '';
  };

  const active = Boolean(state?.enabled);

  /** Applique la pondération des notes manuelles (POST /rules-enabled). */
  const applyWeight = (w: number) => {
    setWeight(w);
    void act(() => setRulesEnabled(active, w));
  };

  /** Applique l'influence du profil (POST /rules-influence). */
  const applyInfluence = (auto: boolean, val: number, full: number) => {
    setInflAuto(auto);
    setInflValue(val);
    setFullMeasures(full);
    void act(() => setRulesInfluence(auto ? null : val, full));
  };

  return (
    <div className="rounded-xl border border-gray-800 bg-gradient-to-b from-gray-900/80 to-gray-950/60 shadow-inner text-gray-300">
      {/* ── En-tête : statut + actions ── */}
      <div className="flex flex-wrap items-center gap-2 px-3 pt-2.5 pb-2 border-b border-gray-800/80">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-300">
          <span className="text-sm">🎓</span> Apprentissage
        </span>
        {active ? (
          <span
            className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
            title="Le profil appris pondère le moteur (batterie/percussions et ajouts mélodiques) sans l'écraser"
          >
            ACTIF
          </span>
        ) : (
          <span
            className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-gray-800 text-gray-500 border border-gray-700"
            title="Le moteur garde ses règles historiques en dur"
          >
            inactif
          </span>
        )}
        {state && (
          <span className="text-[10px] text-gray-500">
            {state.filesAnalyzed} exemple{state.filesAnalyzed > 1 ? 's' : ''} appris
            {state.styles.length > 0 && ` · ${state.styles.join(', ')}`}
          </span>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => act(runLearn)}
            disabled={busy}
            className="px-2 py-1 rounded-md text-[11px] border border-sky-700/50 bg-sky-900/20 text-sky-200 hover:border-sky-500 hover:bg-sky-900/40 disabled:opacity-40 transition-colors"
            title="Relire tout le corpus et reconstruire le profil de règles"
          >
            ♻ Réapprendre
          </button>
          <button
            onClick={() => act(() => setRulesEnabled(!active, state?.manualWeight))}
            disabled={busy}
            className={`px-2 py-1 rounded-md text-[11px] border transition-colors disabled:opacity-40 ${
              active
                ? 'border-rose-700/50 bg-rose-900/20 text-rose-200 hover:border-rose-500 hover:bg-rose-900/40'
                : 'border-emerald-700/50 bg-emerald-900/20 text-emerald-200 hover:border-emerald-500 hover:bg-emerald-900/40'
            }`}
            title={active ? 'Revenir aux règles historiques du moteur' : 'Faire suivre le corpus au moteur'}
          >
            {active ? '⏻ Désactiver' : '⏻ Activer'}
          </button>
          <button
            onClick={() => act(clearRules)}
            disabled={busy}
            className="px-2 py-1 rounded-md text-[11px] border border-gray-700 bg-gray-800/40 text-gray-400 hover:text-gray-200 hover:border-gray-500 disabled:opacity-40 transition-colors"
            title="Effacer le profil appris (le corpus est conservé)"
          >
            🗑 Effacer
          </button>
        </div>
      </div>

      {error && (
        <p className="px-3 py-1.5 text-[11px] text-rose-300 bg-rose-950/30 border-b border-rose-900/40">
          {error}
        </p>
      )}

      {/* ── Corpus ── */}
      <div className="px-3 py-2">
        <div className="flex items-center gap-2 mb-1.5">
          <span className="text-[10px] uppercase tracking-wider text-gray-500">
            Corpus d'exemples (~/ChordZIC/corpus/)
          </span>
          <span className="text-[10px] text-gray-500">{files.length}</span>
          <button
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="ml-auto px-2 py-0.5 rounded-md text-[11px] border border-gray-700 bg-gray-800/40 text-gray-300 hover:text-white hover:border-gray-500 disabled:opacity-40 transition-colors"
            title="Déposer une grille JSON comme exemple (le moteur ré-apprend aussitôt)"
          >
            ＋ Ajouter un exemple
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            aria-label="Fichier d'exemple"
            onChange={e => void onPickFile(e.target.files)}
          />
        </div>

        {files.length === 0 ? (
          <p className="text-[11px] text-gray-500 py-1">
            Aucun exemple. Dépose une grille JSON pour que l'algorithme apprenne tes patterns.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {files.map(f => (
              <li
                key={f.file}
                className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] border ${
                  f.valid
                    ? 'border-gray-700 bg-gray-800/40 text-gray-300'
                    : 'border-rose-900/50 bg-rose-950/20 text-rose-300'
                }`}
                title={`${f.path ?? f.file} — ${styleLabel(f)} — ${f.measures} mesure(s) — ${dateLabel(f.date)}`}
              >
                <span className="truncate max-w-[16rem]">{f.file.replace(/\.json$/, '')}</span>
                <span className="text-gray-500">{styleLabel(f)}</span>
                <span className="text-gray-600 tabular-nums">{f.measures} m</span>
                <button
                  onClick={() => act(() => deleteCorpus(f.file.replace(/\.json$/, '')))}
                  disabled={busy}
                  className="text-gray-500 hover:text-rose-300 disabled:opacity-40"
                  title="Retirer cet exemple du corpus"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ── Pondération des notes manuelles (vérité terrain) ── */}
      <div className="flex flex-wrap items-center gap-2 px-3 pb-2">
        <span className="text-[10px] uppercase tracking-wider text-gray-500" title="1.00 = distribution observée ; au-delà, une note que tu as écrite pèse plus lourd qu'une note générée">
          Poids des notes manuelles
        </span>
        <input
          type="range"
          min={100}
          max={500}
          step={25}
          value={weight}
          onChange={e => applyWeight(Number(e.target.value))}
          disabled={busy}
          aria-label="Poids des notes manuelles"
          className="w-40 h-1.5 appearance-none rounded-full bg-gray-700 cursor-pointer disabled:opacity-40
            [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
            [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-violet-400 [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-gray-950
            [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-violet-400"
        />
        <span className="text-[11px] tabular-nums font-semibold text-gray-200">
          ×{(weight / 100).toFixed(2)}
        </span>
        <span className="text-[10px] text-gray-600">
          1.00 = distribution observée · &gt; 1 = le terrain domine
        </span>
      </div>

      {/* ── Influence du profil (pondère le moteur sans l'écraser) ── */}
      <div className="px-3 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="text-[10px] uppercase tracking-wider text-gray-500"
            title="Poids du profil appris sur le moteur : 0 % = moteur seul, 100 % = le profil prend le pas. Le moteur n'est jamais écrasé (influence progressive)."
          >
            Influence du profil
          </span>
          <label className="flex items-center gap-1 text-[11px] text-gray-400 cursor-pointer">
            <input
              type="checkbox"
              checked={inflAuto}
              disabled={busy}
              onChange={e => applyInfluence(e.target.checked, inflValue, fullMeasures)}
              className="accent-emerald-400"
            />
            Auto
          </label>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={inflValue}
            disabled={busy || inflAuto}
            onChange={e => applyInfluence(false, Number(e.target.value), fullMeasures)}
            aria-label="Influence du profil"
            className="w-40 h-1.5 appearance-none rounded-full bg-gray-700 cursor-pointer disabled:opacity-40
              [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
              [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-emerald-400 [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-gray-950
              [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-emerald-400"
          />
          <span className="text-[11px] tabular-nums font-semibold text-gray-200">
            {inflAuto ? 'auto' : `${inflValue} %`}
          </span>
          <label
            className="flex items-center gap-1 text-[10px] text-gray-500"
            title="Mode auto : nombre de mesures à partir duquel l'influence atteint son maximum (plus le corpus grandit, plus la pondération du moteur diminue)."
          >
            saturation&nbsp;
            <input
              type="number"
              min={200}
              max={200000}
              step={500}
              value={fullMeasures}
              disabled={busy || !inflAuto}
              onChange={e => setFullMeasures(Number(e.target.value))}
              onBlur={e =>
                applyInfluence(true, inflValue, Math.max(200, Number(e.target.value) || 6000))
              }
              className="w-20 bg-gray-800/60 border border-gray-700 rounded px-1 py-0.5 text-[10px] tabular-nums text-gray-200 disabled:opacity-40"
            />
            m
          </label>
        </div>
        <p className="text-[10px] text-gray-600 mt-0.5">
          Auto : l'influence grandit avec le corpus (aujourd'hui légère, plus forte à mesure que tu
          ajoutes des morceaux). Décoche « Auto » pour la fixer à la main.
        </p>
      </div>

      {/* ── Rapport ── */}
      {report && report.filesAnalyzed > 0 && (
        <div className="border-t border-gray-800/80">
          <div className="flex items-center gap-2 px-3 py-1.5">
            <button
              onClick={() => setShowReport(v => !v)}
              className="flex items-center gap-1.5 text-[11px] text-gray-400 hover:text-gray-200 transition-colors"
              aria-expanded={showReport}
            >
              <span>{showReport ? '▼' : '▶'}</span> Rapport différentiel
              {report.styles.length > 0 && (
                <span className="text-gray-600">({report.styles.length} style(s))</span>
              )}
            </button>
            <span className="ml-auto text-[10px] text-gray-600">
              empreinte {report.corpusHash.slice(0, 8)} · {report.generatedAt.slice(0, 16).replace('T', ' ')}
            </span>
          </div>
          {showReport && (
            <pre className="mx-3 mb-2 max-h-72 overflow-auto rounded-lg bg-black/40 border border-gray-800/80 px-2.5 py-2 text-[10.5px] leading-snug text-gray-300 whitespace-pre">
              {report.text}
            </pre>
          )}
        </div>
      )}

      {/* ── Pied : rappel ── */}
      <p className="text-[10px] text-gray-500 px-3 py-2 leading-snug border-t border-gray-800/60">
        Les notes <b className="text-gray-400">manuelles</b> du corpus font foi (vérité terrain).
        Tant que le profil est <b className="text-gray-400">inactif</b>, le moteur garde ses règles
        historiques : aucune régression.
      </p>
    </div>
  );
}

export default LearningPanel;
