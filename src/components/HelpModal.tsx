/**
 * HelpModal — documentation utilisateur de chordZIC V2.
 *
 * ⚠️ RÈGLE DE RELEASE : ce composant DOIT être mis à jour à CHAQUE release
 * (nouvelles fonctionnalités, boutons, raccourcis, changements de
 * comportement visibles). C'est la documentation utilisateur intégrée,
 * accessible via le bouton ❓ du header. Ne jamais livrer une release
 * dont l'aide ne reflète pas l'état réel de l'application.
 *
 * Modal plein écran avec sommaire cliquable et sections détaillées :
 * démarrage rapide, format des accords, barre de contrôle, pistes,
 * piano roll, sauvegarde, extraction WAV, boucles drums et dépannage.
 *
 * Contenu en dur (JSX) : aucune dépendance externe, cohérent avec le
 * thème sombre de l'application.
 */
import React, { useRef, useState } from 'react';
import { backendUrl } from '../lib/chordUtils';
import HelpStart from './help/HelpStart';
import HelpLive from './help/HelpLive';
import HelpDaw from './help/HelpDaw';
import HelpFiles from './help/HelpFiles';

const API_BASE = backendUrl();

/** Filtre les rubriques d'aide par mots-clés (titre + keys) — pur, testé. */
export function filterSections<T extends { title: string; keys: string }>(sections: T[], query: string): T[] {
  return sections.filter(s =>
    !query.trim() || (s.title + ' ' + s.keys).toLowerCase().includes(query.trim().toLowerCase())
  );
}

interface HelpModalProps {
  show: boolean;
  onClose: () => void;
}

export default function HelpModal({ show, onClose }: HelpModalProps) {
  const [query, setQuery] = useState('');

  // ── Lecture vocale des rubriques (Piper via le backend :4000) ──
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const audioRef = useRef<{ ctx: AudioContext; source: AudioBufferSourceNode } | null>(null);

  /** Nettoie le texte avant synthèse : emojis/symboles retirés, espaces
   * normalisés (Piper lit le texte, pas les pictogrammes). */
  const cleanSpeakText = (raw: string): string => {
    return raw
      // eslint-disable-next-line no-misleading-character-class -- plage emoji volontaire
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{2705}\u{2795}\u{2796}\u{2714}\u{2716}]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const stopSpeaking = () => {
    if (audioRef.current) {
      try { audioRef.current.source.stop(); } catch { /* déjà arrêté */ }
      try { audioRef.current.ctx.close(); } catch { /* déjà fermé */ }
      audioRef.current = null;
    }
    setSpeakingId(null);
  };

  /** Lit la rubrique à voix haute (Piper) ; re-clic = arrêt. */
  const speakSection = async (id: string) => {
    if (speakingId === id) { stopSpeaking(); return; }
    stopSpeaking();
    const el = document.getElementById(id);
    if (!el) return;
    // Ignore les illustrations (data-nospeak) : la lecture vocale ne lit que
    // le texte explicatif.
    const clone = el.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[data-nospeak]').forEach(n => n.remove());
    const text = cleanSpeakText(clone.textContent ?? '');
    if (text.length < 2) return;
    try {
      const resp = await fetch(`${API_BASE}/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (!resp.ok) throw new Error(`TTS HTTP ${resp.status}`);
      const wav = await resp.arrayBuffer();
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const buffer = await ctx.decodeAudioData(wav);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.onended = () => { setSpeakingId(null); audioRef.current = null; };
      await ctx.resume();
      audioRef.current = { ctx, source };
      setSpeakingId(id);
      source.start();
    } catch (e) {
      console.warn('⚠️ Lecture vocale indisponible (Piper ?) :', e);
      setSpeakingId(null);
    }
  };

  if (!show) return null;

  // Sommaire : sections + mots-clés de recherche
  const sections = [
    { id: 'demarrage', icon: '🚀', title: 'Démarrage rapide', keys: 'démarrer jouer premier accord grille' },
    { id: 'accords', icon: '🎼', title: 'Saisie des accords', keys: 'format durée qualité basse silence autocomplétion éditer balises commentaires lyrics paroles structure titre intro couplet refrain pont complétion curseur insertion' },
    { id: 'capsules', icon: '🧱', title: 'Capsules & structure (vue Piano)', keys: 'capsules affichage grille accords groupés groupes bloc balises couleur survol blanc bordure réordonner drag structure conservée préservée édition suppression déborder durée notes vide' },
    { id: 'reperes', icon: '🚩', title: 'Piste Repères', keys: 'repères markers marqueurs piste temps mesure navigation' },
    { id: 'livepiano', icon: '🎹', title: 'LivePiano', keys: 'piano live accord détecté illumination illumination multi-pistes couleur piste roland midi timer program sustain son' },
    { id: 'graphchord', icon: '🕸️', title: 'GraphChord', keys: 'graph graphe accords 24 triades variantes molette zoom inserer insertion clic souris Cm7 Cm6 Cm9 Cm11 graphchord survol pré-écoute écouter boucle rollup rolldown' },
    { id: 'mpe', icon: '🎛', title: 'MPE — expression', keys: 'mpe bend pitch aftertouch pression timbre brillance cc74 lfo vibrato seaboard roli osmose enregistrement rec expression jouer sur le son' },
    { id: 'push3', icon: '🥁', title: 'Push 3 — pads', keys: 'push ableton pads sample échantillon import wav mp3 ogg flac retrigger drum machine loop boucle couleur dégradé palette peinture peindre tempo bpm métronome quantifié synchronisé stop lecture navigateur serveur ffplay déclencher' },
    { id: 'controles', icon: '🎛️', title: 'Barre de contrôle', keys: 'analyser jouer stop effacer tempo extract wav pdf visualiser automations faders mixer master' },
    { id: 'disposition', icon: '🧱', title: 'Disposition (zones)', keys: 'disposition zone zones panneau panneaux onglet onglets structure capsules variabilités apprentissage mixer piano redimensionner poignée glisser taille hauteur mémorisée colonne pistes largeur pixels réordonner ordre transport bas flex extensible écran scroll défilement réinitialiser reset' },
    { id: 'pdf', icon: '📄', title: 'PDF de présentation', keys: 'pdf imprimer export document morceau titre tempo style type binaire ternaire structure notes lyrics' },
    { id: 'clic', icon: '🥁', title: 'Clic & sortie dédiée', keys: 'clic métronome metronome sortie device casque hub usb latence accent synchro externe standalone tempo script metro1.2 fenêtre visualiseur' },
    { id: 'pistes', icon: '🎚️', title: 'Pistes & réglages', keys: 'piste canal instrument mute volume 432hz navig loop walking pattern mesure reggae groove binaire ternaire percus clavier liaison midi disconnect répertoire dossier folder replier déplier automatisation automation courbe interpolation concave convexe palier S visualiser faders mixer master' },
    { id: 'kitdrum', icon: '🥁', title: 'Kit de batterie perso', keys: 'kit batterie batterie-percu sampler échantillon sample import wav mp3 ogg flac m4a aiff mapping pad note midi grosse caisse caisse claire charley cymbale tom percussion gain pan accordage tune boucle one-shot choke groupe vélocité velocity departure start reverse début attaque waveform enveloppe navigator web audio lecteur diagnostic exporter bounce mixeur' },
    { id: 'pianoroll', icon: '🎹', title: 'Piano Roll', keys: 'note édition sélection créer déplacer redimensionner snap libre quantiser vélocité durée grouper zoom' },
    { id: 'raccourcis', icon: '⌨️', title: 'Raccourcis clavier', keys: 'ctrl z y c x v a suppr espace escape annuler copier coller' },
    { id: 'sauvegarde', icon: '💾', title: 'Sauvegarde & fichiers', keys: 'save load export import json grilles auto restauration actualisation perte' },
    { id: 'presets', icon: '🎛', title: 'Presets de session', keys: 'preset presets session appliquer enregistrer kit batterie instruments pattern groove walking signature reggae variabilite fx effets volume reggae cool jazz trio rock usine' },
    { id: 'midiexport', icon: '🎼', title: 'Export MIDI', keys: 'midi export smf midifile format 1 multi-pistes multipiste piste sequencer cubase reaper logic daw program change tempo signature canal 9 drums percussion import' },
    { id: 'export4musicians', icon: '🎧', title: 'Export4Musicians', keys: 'export4musicians export 4 musicians musicien mp3 sans piste moins piste muette basse bassiste travailler partie accompagnement playback moins un fichier par piste less mute arrière-plan décompte compte count-in métronome clic charley hi-hat 2 mesures quatre temps', },
    { id: 'harmony', icon: '🎼', title: 'Assistant d’harmonie', keys: 'harmonie tonalite tonalité analyse accord suivant suite probable degre degré majeur mineur cadence dominante sous-dominante relatif emprunt bVII suggestion proposer composer assistant grille' },
    { id: 'copiercoller', icon: '📋', title: 'Copier / coller entre pistes', keys: 'copier coller piste presse-papiers miroir emplacements valeurs' },
    { id: 'boucles', icon: '🎵', title: 'Boucle sample (DAW)', keys: 'boucle échantillon sample offset drums navig' },
    { id: 'pistesaudio', icon: '🎙️', title: 'Pistes audio (enregistrement)', keys: 'audio enregistrer rec stop prise bloc waveform wave déplacer réduire élargir couper supprimer étirer stretch pitch tempo roland micro gain normalisation latence vumètre play-along volée entrée source wav 24 répertoire dossier folder' },
    { id: 'depannage', icon: '🛠️', title: 'Dépannage', keys: 'pas de son fluidsynth midi muet erreur' },
  ];

  const filtered = filterSections(sections, query);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4"
      onClick={() => { stopSpeaking(); onClose(); }}
    >
      <div
        className="bg-gray-900 rounded-xl border border-gray-700 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col select-text"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-gray-700 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-lg">❓</span>
            <h2 className="text-base sm:text-lg font-bold text-white truncate">Aide — chordZic V2</h2>
          </div>
          <button
            onClick={() => { stopSpeaking(); onClose(); }}
            className="px-3 py-1.5 text-sm bg-gray-800 text-gray-400 rounded-lg border border-gray-700 hover:text-white hover:border-gray-500 transition-colors shrink-0"
          >
            ✕ Fermer
          </button>
        </div>

        {/* Recherche */}
        <div className="px-4 sm:px-5 py-2 border-b border-gray-800 shrink-0">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="🔍 Rechercher dans l'aide…"
            className="w-full bg-gray-800 text-gray-200 text-sm rounded-lg border border-gray-700 px-3 py-1.5 outline-none focus:border-blue-500 placeholder:text-gray-600"
          />
        </div>

        {/* Corps scrollable */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
          {/* Sommaire */}
          <nav className="mb-8 flex flex-wrap gap-1.5">
            {filtered.map(s => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="px-2.5 py-1 rounded-lg bg-gray-800 border border-gray-700 text-gray-300 text-xs hover:bg-gray-700 hover:text-yellow-300 transition-colors"
              >
                {s.icon} {s.title}
              </a>
            ))}
            {filtered.length === 0 && (
              <span className="text-xs text-gray-600">Aucune section ne correspond à « {query} »</span>
            )}
          </nav>

          {/* ── Démarrage rapide ── */}
          <HelpStart onSpeak={speakSection} speakingId={speakingId} />
          <HelpLive onSpeak={speakSection} speakingId={speakingId} />
          <HelpDaw onSpeak={speakSection} speakingId={speakingId} />
          <HelpFiles onSpeak={speakSection} speakingId={speakingId} />

          <p className="text-center text-[10px] text-gray-600 pt-4">
            chordZIC V2 · Moteur Harmonique · by Legoeland — documentation intégrée
          </p>
        </div>
      </div>
    </div>
  );
}
