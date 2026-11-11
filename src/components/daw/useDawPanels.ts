/**
 * ÉTAT D'UI des panneaux et du mixeur de la vue Navig : largeur des tranches du
 * mixeur (clés `midi-<canal>` / `audio-<id>`), panneaux rétractables (reggae,
 * accords en capsules, accords & structure, annotations), panneau supérieur
 * (onglet 🎹 Piano / 🎚 Mixer) et modales (Instruments, Kit de batterie).
 *
 * Les préférences passent par `useLayoutPref` (mémorisées) ; `panelTab` est
 * NORMALISÉ (`normalizePanelTab`) car l'onglet 🎼 Live a disparu le 24/09/2026.
 *
 * Extrait de DawView.tsx (découpage du 24/09/2026) — logique inchangée.
 */
import { useEffect, useRef, useState } from 'react';

import { LAYOUT_DEFAULTS, normalizePanelTab, useLayoutPref, type PanelTab } from '../../lib/layoutPrefs';
import { onSync, sendSync, applyRemote } from '../../lib/stateSync';

export function useDawPanels() {
  /** Tranches du mixeur dépliées (clé `midi-<canal>` ou `audio-<id>`). */
  const [mixerWide, setMixerWide] = useState<Set<string>>(new Set());
  const mixerWideOf = (key: string) => mixerWide.has(key);
  const toggleMixerWide = (key: string) => setMixerWide(prev => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  /** Panneau « Variabilité reggae » (mode Navig) déployé ? */
  const [reggaeVarsOpen, setReggaeVarsOpen] = useLayoutPref('reggaeVarsOpen', LAYOUT_DEFAULTS.reggaeVarsOpen);
  /** Panneaux « Variabilité salsa » et « Variabilité jazz » (18/10/2026). */
  const [salsaVarsOpen, setSalsaVarsOpen] = useState(false);
  const [jazzVarsOpen, setJazzVarsOpen] = useState(false);
  /** Panneau « Accords (capsules) » (mode Navig) déployé ? */
  const [chordGridOpen, setChordGridOpen] = useLayoutPref('chordGridOpen', LAYOUT_DEFAULTS.chordGridOpen);
  /** Panneau « Accords & structure » (champ texte, mode Navig) déployé ? */
  const [chordInputOpen, setChordInputOpen] = useLayoutPref('chordInputOpen', LAYOUT_DEFAULTS.chordInputOpen);
  /** Panneau « 📁 Fichiers & vues » (Save/Load/Presets/Export/PostProd…)
   *  déployé ? — remonté au-dessus des autres rangées du panneau de contrôle
   *  (Eric, 15/10/2026). Préférence mémorisée comme les autres panneaux. */
  const [filesPanelOpen, setFilesPanelOpen] = useLayoutPref('filesPanelOpen', LAYOUT_DEFAULTS.filesPanelOpen);
  /** Panneau Annotations du champ d'édition — s'ouvre au clic dans le champ. */
  const [annotationsOpen, setAnnotationsOpen] = useState(false);
  /** Retour visuel du bouton « Réorganiser la structure ». */

  const [panelOpen, setPanelOpen] = useLayoutPref('panelOpen', LAYOUT_DEFAULTS.panelOpen);
  const [panelTabStored, setPanelTab] = useLayoutPref<PanelTab>('panelTab', LAYOUT_DEFAULTS.panelTab);
  const panelTab = normalizePanelTab(panelTabStored);

  // Sync de l'onglet actif entre clients (observation seule ; poste unique :
  // notre propre écho est ignoré, donc aucun changement de comportement).
  const panelSyncReady = useRef(false);
  useEffect(() => {
    const off = onSync((m) => {
      if (m.type === 'panel' && typeof m.tab === 'string') {
        applyRemote(() => setPanelTab(normalizePanelTab(m.tab as PanelTab)));
      }
    });
    const t = window.setTimeout(() => { panelSyncReady.current = true; }, 0);
    return () => { window.clearTimeout(t); off(); };
  }, [setPanelTab]);
  useEffect(() => {
    if (panelSyncReady.current) sendSync('panel', { tab: panelTab });
  }, [panelTab]);
  /** Modal 🎛️ Instruments du rendu (SFZ/VST3 par piste). */
  const [showInstruments, setShowInstruments] = useState(false);
  const [showDrumKit, setShowDrumKit] = useState(false);

  return {
    mixerWideOf,
    toggleMixerWide,
    reggaeVarsOpen,
    setReggaeVarsOpen,
    salsaVarsOpen,
    setSalsaVarsOpen,
    jazzVarsOpen,
    setJazzVarsOpen,
    chordGridOpen,
    setChordGridOpen,
    chordInputOpen,
    setChordInputOpen,
    filesPanelOpen,
    setFilesPanelOpen,
    annotationsOpen,
    setAnnotationsOpen,
    panelOpen,
    setPanelOpen,
    panelTab,
    setPanelTab,
    showInstruments,
    setShowInstruments,
    showDrumKit,
    setShowDrumKit,
  };
}
