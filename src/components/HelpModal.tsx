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
import LivePiano from './LivePiano';
import { backendUrl } from '../lib/chordUtils';
import mpeRise2Svg from '../../docs/mpe-rise2.svg?raw';
import mpeStripSvg from '../../docs/mpe-strip.svg?raw';
import mpePushSvg from '../../docs/mpe-push.svg?raw';

const API_BASE = backendUrl();

/** Illustration SVG (schéma d'un module MPE) — silencieuse pour la lecture vocale. */
function Figure({ svg, caption }: { svg: string; caption: string }) {
  return (
    <figure data-nospeak className="my-2 rounded-xl border border-gray-700/60 bg-[var(--c-grad)]/60 p-2">
      <div className="[&_svg]:w-full [&_svg]:h-auto" dangerouslySetInnerHTML={{ __html: svg }} />
      <figcaption className="mt-1 text-[10px] text-gray-500">{caption}</figcaption>
    </figure>
  );
}

interface HelpModalProps {
  show: boolean;
  onClose: () => void;
}

/** Filtre les rubriques d'aide par mots-clés (titre + keys) — pur, testé. */
export function filterSections<T extends { title: string; keys: string }>(sections: T[], query: string): T[] {
  return sections.filter(s =>
    !query.trim() || (s.title + ' ' + s.keys).toLowerCase().includes(query.trim().toLowerCase())
  );
}

/** Petite section avec titre + contenu. */
function Section({ id, icon, title, children, onSpeak, speaking }: {
  id: string; icon: string; title: string; children: React.ReactNode;
  onSpeak?: (id: string) => void; speaking?: boolean;
}) {
  return (
    <section id={id} className="mb-8 scroll-mt-20">
      <h3 className="text-lg font-bold text-white mb-3 flex items-center gap-2">
        <span>{icon}</span> {title}
        {onSpeak && (
          <button
            onClick={() => onSpeak(id)}
            className={`ml-auto text-[10px] px-2 py-1 rounded-md border transition-colors shrink-0 ${
              speaking
                ? 'bg-sky-900/40 border-sky-700/50 text-sky-300'
                : 'bg-gray-800 border-gray-600 text-sky-300 hover:text-white hover:border-sky-400 hover:bg-gray-700'
            }`}
            title={speaking ? 'Arrêter la lecture' : 'Lire la rubrique à voix haute (Piper)'}
          >
            {speaking ? '⏹ Stop' : '🔊 Lire'}
          </button>
        )}
      </h3>
      <div className="text-gray-300 text-sm leading-relaxed space-y-2">{children}</div>
    </section>
  );
}

/** Ligne d'un tableau de raccourcis / boutons. */
function Row({ k, v }: { k: React.ReactNode; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-3 py-1.5 border-b border-gray-800 last:border-0">
      <div className="w-36 sm:w-44 shrink-0 font-mono text-yellow-300 text-xs">{k}</div>
      <div className="text-xs text-gray-400">{v}</div>
    </div>
  );
}

/** Pastille de raccourci clavier. */
function Key({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-block px-1.5 py-0.5 rounded bg-gray-800 border border-gray-700 text-gray-300 font-mono text-[10px]">
      {children}
    </span>
  );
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
    { id: 'livepiano', icon: '🎹', title: 'LivePiano', keys: 'piano live accord détecté illumination illumination multi-pistes couleur piste roland midi timer program sustain son' },
    { id: 'graphchord', icon: '🕸️', title: 'GraphChord', keys: 'graph graphe accords 24 triades variantes molette zoom inserer insertion clic souris Cm7 Cm6 Cm9 Cm11 graphchord survol pré-écoute écouter boucle rollup rolldown' },
    { id: 'mpe', icon: '🎛', title: 'MPE — expression', keys: 'mpe bend pitch aftertouch pression timbre brillance cc74 lfo vibrato seaboard roli osmose enregistrement rec expression jouer sur le son' },
    { id: 'push3', icon: '🥁', title: 'Push 3 — pads', keys: 'push ableton pads sample échantillon import wav mp3 ogg flac retrigger drum machine loop boucle couleur dégradé palette peinture peindre tempo bpm métronome quantifié synchronisé stop lecture navigateur serveur ffplay déclencher' },
    { id: 'controles', icon: '🎛️', title: 'Barre de contrôle', keys: 'analyser jouer stop effacer tempo extract wav pdf' },
    { id: 'disposition', icon: '🧱', title: 'Disposition (zones)', keys: 'disposition zone zones panneau panneaux onglet onglets structure capsules variabilités apprentissage mixer piano redimensionner poignée glisser taille hauteur mémorisée colonne pistes largeur pixels réordonner ordre transport bas flex extensible écran scroll défilement réinitialiser reset' },
    { id: 'pdf', icon: '📄', title: 'PDF de présentation', keys: 'pdf imprimer export document morceau titre tempo style type binaire ternaire structure notes lyrics' },
    { id: 'clic', icon: '🥁', title: 'Clic & sortie dédiée', keys: 'clic métronome metronome sortie device casque hub usb latence accent synchro externe standalone tempo script metro1.2 fenêtre visualiseur' },
    { id: 'pistes', icon: '🎚️', title: 'Pistes & réglages', keys: 'piste canal instrument mute volume 432hz navig loop walking pattern mesure reggae groove binaire ternaire percus clavier liaison midi disconnect' },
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
    { id: 'pistesaudio', icon: '🎙️', title: 'Pistes audio (enregistrement)', keys: 'audio enregistrer rec stop prise bloc waveform wave déplacer réduire élargir couper supprimer roland micro gain normalisation latence vumètre play-along volée entrée source wav 24' },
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
          <Section id="demarrage" icon="🚀" title="Démarrage rapide" onSpeak={speakSection} speaking={speakingId === 'demarrage'}>
            <p>
              chordZic est un <b className="text-white">moteur harmonique</b> : vous écrivez une grille
              d'accords, il la joue avec un arrangement automatique complet (lead, basse, nappes,
              batterie, accent) en temps réel.
            </p>
            <ol className="list-decimal list-inside space-y-1.5 text-gray-300">
              <li>Saisissez vos accords dans la zone de texte (une grille d'exemple est déjà chargée).</li>
              <li>Cliquez <b className="text-green-400">▶ Jouer</b> pour écouter. <b className="text-red-400">■ Stop</b> arrête.</li>
              <li>Réglez le <b>Tempo</b>, le <b>Pattern</b> (style de batterie) et la <b>Mesure</b>.</li>
              <li>L'application est la vue <b>DAW</b> (panneau supérieur <b>🎹 Piano / 🎚 Mixer</b> + pistes horizontales) et rend le WAV du morceau sur le PC. <b className="text-amber-400">Extract Wav</b> télécharge le fichier.</li>
              <li>Sauvegardez vos grilles avec <b className="text-emerald-400">Save</b>, retrouvez-les avec <b className="text-cyan-400">Load</b>.</li>
            </ol>
            <p className="text-xs text-gray-500">
              Chaque piste peut être éditée note par note dans le <b>Piano Roll</b> (bouton 🎹 sur la piste).
            </p>
            <p className="text-xs text-gray-500">
              Une mesure où tu écris ou modifies des notes devient <b className="text-amber-300">propriété utilisateur</b> : le
              générateur ne la remplit plus (elle reste comme tu l'as laissée — même vidée). L'en-tête de la piste,
              quand son Piano Roll intégré est ouvert, affiche alors <b className="text-amber-300">🔒 N mesure(s)
              verrouillée(s)</b> (survol = liste des mesures) et propose <b className="text-amber-300">♻ Régénérer</b> pour
              les rendre au générateur — tes notes y seront remplacées.
            </p>
          </Section>

          {/* ── Saisie des accords ── */}
          <Section id="accords" icon="🎼" title="Saisie des accords" onSpeak={speakSection} speaking={speakingId === 'accords'}>
            <p>Format : <code className="text-yellow-300 bg-gray-800 px-1.5 py-0.5 rounded text-xs">{'durée:Accord'}</code> séparés par des espaces.</p>
            <div className="bg-gray-800/60 rounded-lg px-3 py-2 font-mono text-xs text-green-300">
              4:Cm7 2:FM7 4:G7 4:C
            </div>
            <Row k="durée" v={<>le nombre avant les deux-points <b>divise la mesure</b> (défaut : <code>4</code> = 1 temps). Dans une mesure de 4 temps : <code>1</code> = ronde (mesure entière) · <code>2</code> = blanche (2 temps) · <code>3</code> = 3 accords égaux par mesure · <code>4</code> = noire (1 temps) · <code>6</code> = triolet de noire · <code>8</code> = croche · <code>12</code> = triolet de croche · <code>16</code> = double croche · <code>32</code> = triple croche. Ex. <code>3:Cm7/Fx3</code> plaque 3 accords Cm7 espacés également dans une mesure de 4 temps. Dans la grille, la durée est indiquée en badge compact sur chaque capsule (ex. <code>1 t</code>, <code>½ t</code>).</>} />
            <Row k="répétition" v={<><code>xN</code> après l'accord : répète l'accord (avec sa durée) N fois. Ex. <code className="text-yellow-300 bg-gray-800 px-1 py-0.5 rounded text-xs">2:Cm7x3</code> = <code className="text-yellow-300 bg-gray-800 px-1 py-0.5 rounded text-xs">2:Cm7 2:Cm7 2:Cm7</code>.</>} />
            <Row k="affichage" v={<>les accords majeurs simples s'affichent sans suffixe (<code>C</code>, <code>F#</code>…), et le <code>/</code> n'apparaît que pour une basse alternative (ex. <code>Am7/D</code>).</>} />
            <Row k="fondamentale" v={<>note de <code>A</code> à <code>G</code>, avec dièse <code>#</code> ou bémol <code>b</code> (ex. <code>F#</code>, <code>Bb</code>).</>} />
            <Row k="qualité" v={<>plus de 70 types : triades (<code>m</code>, <code>dim</code>, <code>sus4</code>…), 7tes (<code>7</code>, <code>m7</code>, <code>M7</code>, <code>7#9</code>…), 9/11/13 (<code>9</code>, <code>m9</code>, <code>13b9</code>…), <code>ø</code>, <code>°</code>, <code>add9</code>… Vide ou inconnu → accord <b>majeur</b>.</>} />
            <Row k="basse alt." v={<>après <code>/</code> (ex. <code>Cm7/Bb</code>) : la basse joue la note indiquée (octave grave).</>} />
            <Row k="silence" v={<><code>_</code> (ex. <code>2:_</code>) : vrai silence — aucun instrument ne joue, le tempo continue.</>} />
            <p className="pt-2">
              <b className="text-white">Autocomplétion :</b> tapez <code>4:Cm</code> puis <Key>Tab</Key> →
              menu des qualités (naviguez <Key>↑</Key> <Key>↓</Key>, validez <Key>Tab</Key>/<Key>Enter</Key>, fermez <Key>Esc</Key>).
              Tapez <code>4:</code> pour proposer le <b>dernier accord tapé</b>.
            </p>
            <p>
              <b className="text-white">Édition :</b> chaque accord est une <b className="text-white">capsule</b> — cliquez dessus
              → modal détail (notes, intervalles, clavier visuel) ; cliquez sur le chiffrage pour le modifier.
              Glissez une capsule (↕) pour <b>réordonner</b> dans son groupe (voir section « 🧱 Capsules & structure »).
            </p>
            <p className="pt-2">
              <b className="text-white">Commentaires (lyrics) :</b> toute ligne commençant par <code>**</code> est
              ignorée par le parseur — aucune erreur. Pratique pour garder les paroles sous les accords.
            </p>
            <p>
              <b className="text-white">Balises de structure :</b> <code>&lt;Titre&gt;</code>, <code>&lt;Lyrics&gt;</code>,
              <code>&lt;Intro&gt;</code>, <code>&lt;Couplet&gt;</code>, <code>&lt;Refrain&gt;</code>, <code>&lt;Pont&gt;</code>, <code>&lt;Final&gt;</code>, <code>&lt;Changement&gt;</code>, <code>&lt;Interlude&gt;</code>
              et leurs fermetures <code>&lt;/…&gt;</code> — jamais parsées comme des accords. Tapez <code>&lt;</code> pour les
              proposer en complétion ; valider une ouvrante (sauf <code>&lt;Titre&gt;</code>) insère la <b>fermeture
              automatiquement</b> avec une ligne intérieure indentée de 4 espaces, curseur posé dedans. Les balises
              peuvent se répéter ; leur contenu alimente le <b>PDF de présentation</b> (rubrique 📄).
            </p>
            <p>
              <b className="text-white">&lt;Lyrics&gt; : texte LIBRE multi-lignes.</b> Tout ce qui est écrit entre
              <code>&lt;Lyrics&gt;</code> et <code>&lt;/Lyrics&gt;</code> est conservé <b>tel quel, un vers par ligne</b>
              (retours chariot inclus) et n'est <b>jamais</b> interprété comme des accords — on peut donc écrire ses
              paroles directement dans le champ :
              <code>{'<Lyrics>\n   Voilà mon texte\n</Lyrics>'}</code>. Hors de cette balise, une ligne de texte reste
              une erreur d'accord (comportement inchangé).
            </p>
            <p>
              <b className="text-white">Annotations musicales :</b> une ligne <code>**</code> peut porter une
              <b> instruction</b> (mot entier, insensible à la casse et aux accents) que le <b>générateur</b> respecte.
              Le texte non reconnu reste des paroles (ignoré). Vocabulaire reconnu :
            </p>
            <div className="bg-gray-800/60 rounded-lg px-3 py-2 font-mono text-[11px] text-green-300 leading-relaxed">
              <div>** FILL · ROLL · TOM FILL → fill de batterie</div>
              <div>** BREAK · STOP · TACET · SILENCE → coupure mélodique</div>
              <div>** DRUMS ONLY · BATTERIE SEULE → seul le rythme joue</div>
              <div>** NO DRUMS · SANS BATT → batterie muette, mélodique gardé</div>
              <div>** BUILD · MONTE · CRESCENDO → montée (densification)</div>
              <div>** DROP → retour plein + crash · ** SHOT → coup d'arrêt + crash</div>
              <div>** BREAK2 · CYMBAL BREAK · PÊCHE → caisse claire + crash sur 2 temps, reprise sans cymbales</div>
              <div>** SOLO → lead en avant · ** VAMP → comping seul</div>
              <div>** STAB → accord court accentué · ** RIFF → phrase de lead (voir ci-dessous) · ** GIMIC → figure de piano adaptée à l'accord (plusieurs figures, octaves variées) · ** WB → walking bass LOCALISÉ (aussi <code>&lt;WB&gt;…&lt;/WB&gt;</code> pour une plage)</div>
              <div>** NO SKANK → coupe la pompe/skank du LEAD <b>et l'Accent</b> (le RIFF éventuel est CONSERVÉ) · ** NO BASS → coupe la BASSE · ** NAPPES → force la piste Nappes en accord TENU (legato) et <b>impose son instrument</b> : violons GM, ou Pad 2 (warm) avec <code>&lt;NAPPES PAD&gt;</code> — en plage (<code>&lt;NAPPES&gt;…&lt;/NAPPES&gt;</code>) ; si la piste n'existe pas, elle est créée (visible/éditable, muette, activée par la balise)</div>
              <div className="mt-1 text-white">Mutes par instrument : <span className="text-green-300">CUT LEAD · CUT PERCUS · CUT NAPPES · CUT ACCENT · CUT BASS · CUT DRUMS · CUT SKANK</span> (synonymes NO/SANS/MUTE/COUPE/OFF). <b>DRUMS ONLY</b> est désormais STRICTEMENT la batterie (percussions muettes).</div>
              <div className="text-white">Réactivations : <span className="text-green-300">LEAD ON · BASS ON · DRUMS ON · PERCUS ON · NAPPES ON · ACCENT ON · SKANK ON</span> — un tag interne annule le mute externe.</div>
              <div className="text-white">Isolations : <span className="text-green-300">BASS ONLY · SKANK ONLY · LEAD ONLY · NAPPES ONLY · PERCUS ONLY · ACCENT ONLY</span> — la piste absente est CRÉÉE (non muette).</div>
              <div className="text-white">Styles locaux : <span className="text-green-300">REGGAE · JAZZ · SALSA</span> (+ <code>DRUMS</code> / <code>BASSE</code>), suffixe <b>T</b> (ternaire) ou <b>B</b>/rien (binaire par défaut) — ex. <code>&lt;JAZZ T&gt;</code>, <code>&lt;SALSA DRUMS B&gt;</code>.</div>
              <div className="text-white">Transposition locale : <span className="text-green-300">** Transpo +4</span> ou <code>&lt;Transpo +4&gt;</code> — toutes les pistes MIDI <b>sauf batteries/percussions</b> (|v| ≤ 36).</div>
              <div className="text-white">Dynamique globale : <span className="text-green-300">PP · P · DOUX · SOFT · MP · MEZZO · MOYEN · MF · F · FORT · FORTE · FF · FORTISSIMO · CRESC · DIM · DIMINUENDO · DECRESCENDO</span> — module la vélocité de TOUTES les pistes, batterie comprise.</div>
              <div className="text-white">Sections : <span className="text-green-300">&lt;Intro&gt; · &lt;Couplet&gt; · &lt;Refrain&gt; · &lt;Pont&gt; · &lt;Final&gt; · &lt;Changement&gt; · &lt;Interlude&gt;</span> — transitions (fill/crash) + profils de densité dérivés du corpus.</div>
              <div className="text-gray-400">Autocomplétion : tapez <code>&lt;</code> ou <code>**</code> pour les annotations du catalogue (balises ouvrantes/fermantes, multi-mots, <code>TRANSPO +4</code>). La validation signale une balise non fermée ou une fermante inattendue.</div>
              <div>RIFF et GIMIC respectent le <b>type rythmique</b> du contexte : en <b>ternaire</b> (♪) leurs contretemps sont swingués sur le 3<sup>e</sup> triolet, en <b>binaire</b> (♫) ils restent sur la croche (les doubles-croches et syncopes du RIFF ne sortent qu'en binaire, les triolets qu'en ternaire).</div>
              <div className="text-gray-400">
                <b className="text-white">RIFF — banque de PHRASES</b> : arpèges, pédales, syncopes,
                question-réponse, montées, phrases allégées et cellules en doubles-croches / triolets.
                Une phrase dure <b className="text-white">1, 2 ou 4 mesures</b> (tirage par PHRASE, curseur
                « <b className="text-white">Variantes de RIFF</b> » du panneau 🥁 Variabilité reggae) et joue le <b className="text-white">voicing regroupé</b>
                de l'accord enrichi des <b className="text-white">degrés de la gamme</b> — elle se transpose donc
                mesure par mesure sur les changements d'accords. Le contexte guide le choix :
                <b className="text-white">FILL / respiration</b> → phrase allégée ; <b className="text-white">fin de phrase,
                fin de plage ou veille de section</b> → <b className="text-white">montée</b> en crescendo ; l'octave de la
                phrase voyage d'une phrase à l'autre, et si un demi-temps reste libre avant un accord
                <b className="text-white"> différent</b>, une <b className="text-white">approche</b> diatonique (chromatique
                sans tonalité connue) l'amène.
              </div>
              <div className="text-gray-400">
                <b className="text-white">Humanisation du RIFF</b> (curseur du panneau 🥁 Variabilité reggae,
                défaut <b className="text-white">70 %</b>) : le lead n'est plus mécanique — <b className="text-white">micro-timing</b>
                (la phrase est posée un peu avant/après le temps, chaque note dérive de quelques millisecondes),
                <b className="text-white">dynamique</b> (nuance de phrase : crescendo, decrescendo ou vague, + variation
                de vélocité par note), <b className="text-white">articulation</b> (durées staccato ↔ tenuto),
                <b className="text-white">respiration</b> (un pas non accentué peut être allégé : le lead respire) et
                <b className="text-white">ornements</b> (appoggiature courte avant un pas accentué). À
                <b className="text-white">0</b> le riff retombe pile sur la grille de la banque. Le jeu reste
                <b className="text-white">déterministe</b> : la lecture rejoue exactement le rendu du Navig.
              </div>
              <div className="text-gray-400">Citations de sections : une balise écrite SEULE (<code>&lt;Couplet&gt;</code> ou <code>&lt;Couplet/&gt;</code>) reprend le contenu de sa DÉFINITION (1re occurrence avec des accords) — plus besoin de copier/coller la paire de balises. Modifier la définition met à jour toutes les citations (affichage, lecture, export, PDF).</div>
            </div>
            <p className="mt-2">
              <b className="text-white">Annotations sur PLUSIEURS mesures :</b> encadrez les accords avec une balise
              ouvrante ET fermante — l'effet s'applique à <b>toute la plage</b> :
            </p>
            <div className="bg-gray-800/60 rounded-lg px-3 py-2 font-mono text-[11px] text-green-300 leading-relaxed whitespace-pre">
{`<DRUMS ONLY>
    1:C 1:G
    1:Am 1:F
</DRUMS ONLY>`}
            </div>
            <p>
              Les balises de section (<code>&lt;Couplet&gt;</code>…) restent des sections ; les noms d'<b>annotations</b>
              (<code>DRUMS ONLY</code>, <code>NO DRUMS</code>, <code>SHOT</code>, <code>FILL</code>…) deviennent des plages.
              Les plages peuvent <b className="text-white">s'imbriquer</b> — en cas de conflit, la plus <b>interne</b> gagne.
              Le bouton <b className="text-white">🪄 Réorganiser la structure</b> indente et ferme les plages pour la lisibilité, et recoupe les lignes d'accords trop longues (<b className="text-white">au plus 8 accords par ligne</b>).
            </p>
            <p>
              <b className="text-white">Insertion au curseur :</b> les accords insérés depuis le <b>LivePiano</b> ou le
              <b> GraphChord</b> se placent à la position du curseur dans le champ (respecte l'indentation des balises),
              pas en fin de contenu.
            </p>
            <p>
              Le panneau « 📝 Accords & structure » est <b className="text-white">rétractable</b> (chevron, comme le
              LivePiano) et le champ est <b className="text-white">redimensionnable verticalement</b> (tirez le coin
              inférieur droit — 9 lignes par défaut).
            </p>
            <p>
              <b className="text-amber-200">🏷️ Panneau Annotations :</b> dès que vous <b className="text-white">cliquez dans
              le champ</b>, la liste de <b className="text-white">toutes les annotations reconnues par le générateur</b>
              s'affiche en haut du panneau (avec leur <b className="text-white">effet</b> sur la génération).
              Chaque entrée est <b className="text-white">cliquable</b> : l'annotation s'insère
              <b className="text-white"> à l'emplacement du curseur</b> sous forme de paire de balises
              (<code>&lt;FILL&gt;</code> … <code>&lt;/FILL&gt;</code>), le curseur restant <b className="text-white">à
              l'intérieur</b> de la paire pour écrire la plage. La liste vient du <b className="text-white">catalogue du
              moteur</b> (route serveur) : toute nouvelle annotation implémentée y apparaîtra automatiquement.
            </p>
          </Section>

          {/* ── Capsules & structure (vue 🎹 Piano) ── */}
          <Section id="capsules" icon="🧱" title="Capsules & structure (Live)" onSpeak={speakSection} speaking={speakingId === 'capsules'}>
            <p>
              La grille d'accords (vue <b className="text-white">🎹 Piano</b>) s'affiche en{' '}
              <b className="text-white">capsules carrées</b> (bords arrondis) côte à côte — plus compact et lisible
              qu'une ligne par accord.
            </p>
            <Row k="Regroupement" v={<>quand le champ d'édition utilise les <b>balises de structure</b>
              (<code>&lt;Couplet&gt;</code>, <code>&lt;Refrain&gt;</code>…), chaque balise forme un <b className="text-white">groupe</b>
              avec son en-tête (les sections répétées sont numérotées : <b>Couplet 1</b>, <b>Couplet 2</b>…). Les accords
              hors balise restent affichés dans un groupe sans en-tête. Sans balise du tout, toute la grille est un
              seul groupe de capsules.</>} />
            <Row k="Sections répétées (×N)" v={<>si <b className="text-white">N blocs consécutifs</b> d'une même balise sont
              strictement identiques (mêmes accords, mêmes durées — ex. <code>&lt;Couplet&gt;</code> écrit 5× à
              l'identique), le panneau les <b className="text-white">compacte</b> : le contenu n'est affiché
              <b> qu'une seule fois</b> et l'en-tête porte un badge <b className="text-white">×N</b> (joué N fois —
              la longueur du morceau ne change jamais). Pendant la lecture, la section reste surlignée pendant
              TOUS ses passages. Le PDF de présentation fait le même compactage (×N dans le titre de rubrique).</>} />
            <Row k="Couleurs" v={<>en présence de structure, chaque <b className="text-white">groupe a sa couleur</b> — deux
              groupes ne se ressemblent jamais, même deux couplets. Sans balise : palette cyclique (chaque accord sa
              couleur). Au <b className="text-white">survol</b>, le contour de la capsule passe au <b className="text-white">blanc</b> ;
              l'accord en cours de lecture garde son anneau ambre.</>} />
            <Row k="Contenu" v={<>le chiffrage (ex. <code>Cm7add11</code>) tient <b className="text-white">toujours</b> dans sa
              capsule (police adaptée à la longueur — rien ne déborde) ; la durée est en badge compact (ex. <code>4 t</code>,
              <code>½ t</code>) ; les notes sont en micro-texte sous le chiffrage. <b className="text-white">Survol</b> : libellé
              complet (durée + notes).</>} />
            <Row k="Durée & largeur" v={<>la <b className="text-white">largeur d'une capsule est proportionnelle à sa durée</b> :
              la capsule de base vaut <b className="text-white">4 temps</b> (une mesure) ; <code>2:Dm</code> (2 temps) = moitié
              moins large ; une noire <code>4:G</code> = quart ; <code>1:Cm7x4</code> = 4× plus large qu'une mesure.
              La hauteur est fixe (le rythme se lit à la largeur).</>} />
            <Row k="Fusion des identiques" v={<>les accords <b className="text-white">identiques consécutifs</b> (même accord ET
              même durée, ex. <code>1:Cm7x4</code>, <code>1:Fm 1:Fm</code>) sont <b className="text-white">collés en une seule
              capsule</b> : l'information (chiffrage, notes, durée) n'est affichée qu'<b>une seule fois</b> et la
              largeur totalise les durées. Le ✕ supprime alors tout le groupe fusionné.</>} />
            <Row k="Clic" v={<>ouvre le modal de détail — le « ▶ Jouer » <b className="text-white">génère la capsule
              entière une seule fois</b> (pas de boucle) : même algorithme que la pré-écoute GraphChord — la durée
              exacte de la capsule (ex. 8 mesures) est envoyée au moteur de génération complet (lead, basse,
              nappes, drums, percus, fills) dans le style courant, puis la lecture s'arrête seule.</>} />
            <Row k="Réordonner" v={<>glissez une capsule pour la déplacer <b className="text-white">dans son groupe</b> (↕,
              désactivé pendant la lecture) — une capsule fusionnée se déplace <b>entière</b>. Déposer sur un
              <b> autre</b> groupe est refusé (⛔) : la structure reste intacte. Pour déplacer un accord dans une
              autre section, éditez le texte du champ d'édition.</>} />
            <Row k="✕" v="supprime l'accord — ou TOUT le groupe fusionné s'il s'agit d'une capsule collée (le groupe et ses balises restent, même vide)." />
            <p className="pt-1">
              <b className="text-white">La structure est préservée :</b> réordonner, supprimer ou modifier un accord dans
              la grille <b>réécrit le champ d'édition sans jamais perdre les balises</b> (ni les commentaires <code>**</code>,
              ni la mise en page par lignes) — l'affichage reste groupé après chaque édition. Chaque bloc garde ses
              accords (Couplet 1 et Couplet 2 ne sont jamais mélangés).
            </p>
          </Section>

          {/* ── Piste Repères ── */}
          <Section id="reperes" icon="🚩" title="Piste Repères" onSpeak={speakSection} speaking={speakingId === 'reperes'}>
            <p>
              La <b className="text-white">piste Repères</b> est la première bande de la timeline, <b>au-dessus de
              toutes les pistes</b>. Chaque repère est un <b className="text-white">intervalle nommé et coloré</b>
              [début, fin[ qui sert de repère visuel de structure (Intro, Couplet, Pont, solo…).
            </p>
            <Row k="Créer" v="Double-clic sur une zone libre de la piste (le repère fait une mesure) — ou bouton ➕ du panneau de gauche (repère à la tête de lecture)." />
            <Row k="Déplacer" v="Glissez le corps du repère (la bande entière suit, largeur conservée) ou l'un de ses deux bords pour ajuster début/fin. Tout passe par le snap-to-grid courant (même réglage que les notes et les locators)." />
            <Row k="Intervalles" v="Deux repères ne peuvent jamais se chevaucher : chaque déplacement est borné par les voisins et les largeurs se recalculent en direct." />
            <Row k="Éditer" v="Clic sur un repère : bandeau d'édition (nom du drapeau, début, fin en mesure.temps, couleur libre ou pastilles, suppression 🗑)." />
            <Row k="Auto (structure)" v="Dès que la grille contient des balises de structure (<Intro>, <Couplet>, <Refrain>…), les repères correspondants sont créés automatiquement (couleur par type de section) — avant même que vous n'en créiez un. Les repères automatiques portent 🚩, les vôtres 📍 ; dès que vous en modifiez un, il devient manuel et n'est plus régénéré." />
            <p className="text-xs text-gray-500">
              💡 Exemple : <code className="text-gray-300">&lt;Intro&gt;1:Cm 1:Dm&lt;/Intro&gt;</code> (2 mesures en 4/4)
              crée un repère « Intro » de <b>1.1</b> à <b>3.1</b>. Modifier la grille met les repères automatiques à jour ;
              vos repères et vos couleurs sont conservés.
            </p>
            <p className="text-xs text-gray-500">
              💡 La piste Repères est sauvegardée avec le projet (Save / auto-sauvegarde / export JSON) et restaurée au
              chargement.
            </p>
          </Section>

          {/* ── LivePiano ── */}
          <Section id="livepiano" icon="🎹" title="LivePiano" onSpeak={speakSection} speaking={speakingId === 'livepiano'}>
            <p>
              Le <b className="text-white">LivePiano</b> occupe le <b className="text-white">panneau supérieur</b> de
              l'application (rétractable via le chevron ▲/▼ — la reconnaissance continue de tourner même panneau replié).
              Il propose <b className="text-white">deux vues</b> : <b className="text-white">🎹 Piano</b> (reconnaissance →
              insertion dans la PISTE cible <b className="text-white">ou</b> dans la GRILLE) et
              <b className="text-white"> 🎚 Mixer</b>. Il n'y a plus qu'<b className="text-white">un seul mode</b> :
              la vue <b className="text-white">🎼 Live</b> a été <b className="text-white">supprimée le 24/09/2026</b>
              — elle ne servait plus qu'à écrire dans la grille, c'est aujourd'hui le bouton
              <b className="text-white"> « + Grille »</b>.
            </p>
            <p className="font-bold text-white mt-3">🎹 Le piano</p>
            <Row k="88 touches" v="Couvre l'étendue réelle du clavier MIDI (A0 → C8) : chaque touche jouée s'illume en bleu en direct (Roland). Le piano s'adapte à la largeur de l'écran (tient toujours sur une ligne)." />
            <Row k="Cliquable" v={<>
              Le piano se joue à la <b className="text-white">souris ou au doigt</b> : chaque touche appuyée envoie
              sa note au <b className="text-white">Roland</b> (note-on à l'appui, note-off au relâchement).
              Un <b className="text-white">clic rapide</b> laisse sonner la note ~0,3 s → on plaque un
              <b className="text-white"> accord en cliquant vite</b> (les notes se chevauchent) ; un maintien
              prolongé = tenue ; plusieurs doigts (écran tactile) = plusieurs notes. En vue
              <b className="text-white">🎹 Piano</b> la note sort sur le <b className="text-white">canal de la piste cible</b> (elle sonne avec l'instrument de
              la piste).
            </>} />
            <Row k="🎛️ Son du Roland (vue 🎹 Piano)" v={<>
              Le panneau affiche un <b className="text-white">badge cliquable</b> avec le son actuellement choisi
              pour le Roland (ex : <b className="text-cyan-300">🔌 Roland GM</b>, <b className="text-emerald-300">🎸 Surge — DX EP</b>,
              <b className="text-sky-300">🎹 FluidSynth — Electric Piano 1</b>). Un clic ouvre le
              <b className="text-white"> sélecteur d'instruments</b> (moteur live 3 sources : Roland GM / Surge XT /
              FluidSynth) : le pianiste change de son <b className="text-white">sans quitter la vue</b> et
              l'entend <b className="text-white">immédiatement</b> quand il joue sur le Roland.
              Pendant le chargement (changement de preset, ~1-3 s) le badge affiche
              <b className="text-amber-300"> ⏳ chargement…</b> ; en cas de problème (FluidSynth non branché,
              preset introuvable…) il passe en <b className="text-red-300">⚠️</b> avec le message — un clic
              rouvre le sélecteur pour corriger ou réessayer.
              <br/><br/>
              ⚠️ <b className="text-white">Roland absent</b> (éteint ou débranché au démarrage) : le son
              bascule automatiquement sur <b className="text-sky-300">🎹 FluidSynth</b> — le seul moteur qui
              sonne sans le Roland (les notes envoyées à un Roland éteint bouclaient et
              devenaient inarrêtables). Rechange le son via le badge dès que le Roland est là.
            </>} />
            <Row k="Tactile" v="Écran tactile : l'appui prolongé = tenue (le menu contextuel du clic droit est désactivé), le double-tap ne zoome plus, pas de sélection de texte au glissé — gestes fluides sur tablette." />
            <Row k="Illustration" v={<>
              <div className="rounded-lg border border-gray-800 bg-gray-900/40 p-3 mt-1">
                <div className="text-[10px] text-gray-500 mb-2">
                  Exemple : accord de <b className="text-cyan-300">Do majeur</b> illuminé (C4·E4·G4) — les deux
                  fondamentales <b className="text-cyan-300">C2·C3</b> à l'octave dans la basse
                </div>
                <div className="w-[440px] max-w-full mx-auto">
                  <LivePiano activePitches={[36, 48, 60, 64, 67]} pitchMin={36} pitchMax={71} />
                </div>
              </div>
            </>} />
            <Row k="Accord détecté" v="Le badge affiche l'accord plaqué en TRÈS GROS + ses notes en clair (ex. C · E · G). Règles : 2 notes = stricte ; 3+ = tolérance ; 1 note = la note seule. La basse réelle départage (C6 vs Am7) ; une basse imposée (≥ 1 octave sous le reste) est notée après un / (ex. C/G, Am7/D)." />
            <p className="font-bold text-white mt-3">📥 Insertion — « + Grille » (dans la grille)</p>
            <Row k="Geste principal" v="Clic sur le GRAND accord détecté (ou bouton « + Grille », ou clic dans GraphChord) → l'accord s'écrit dans la GRILLE (1 ronde). AUCUNE piste sélectionnée requise — c'est le geste par défaut." />
            <Row k="⏱ Timer" v="Un accord tenu ≥ 3 s (réglable 1/2/3/5 s sur le badge) s'écrit automatiquement dans la GRILLE, sans lâcher le clavier. ⚠️ Pendant la LECTURE l'insertion automatique est SUSPENDUE (tu accompagnes, tu ne composes pas) : le timer repart de zéro à l'arrêt — le dernier accord entendu ne s'injecte jamais tout seul après un Stop. Sans clavier MIDI détecté, l'insertion est désactivée." />
            <p className="font-bold text-white mt-3">📥 Insertion — « + Piste » (notes dans la piste)</p>
            <Row k="+ Piste (action secondaire)" v="Insère l'accord en NOTES dans la piste cible — celle dont le Piano Roll intégré est ouvert (mention « → nom de la piste » dans le bandeau). Fin de la piste, durée = 1 mesure. Les notes insérées sont celles réellement jouées (hauteurs exactes, inversions comprises), dans l'ORDRE d'appui." />
            <p className="font-bold text-white mt-3">✨ Illumination (vue 🎹 Piano)</p>
            <Row k="✨ Pistes ON/OFF" v="Pendant la lecture (WAV ou MIDI), les touches s'illument au contenu de TOUTES les pistes MIDI à la fois, chacune de SA couleur (bleu piste 1, or piste 3, violet piste 4, vert piste 5, rouge batterie) — plus besoin d'ouvrir le Piano Roll d'une piste pour la voir jouer. Une touche jouée par PLUSIEURS pistes MÉLANGE leurs couleurs (superposition à transparence égale : rouge + cyan donne un gris-bleu, et un calque diagonal rappelle la 2e teinte). Les pistes muettes (MUTE ou coupées par un SOLO) n'allument rien : leurs notes ne sonnent pas. Fidèle à la même tête de lecture que la barre de progression. Le piano s'illume TOUJOURS quand tu joues sur le clavier (en bleu). Préférence mémorisée." />
            <p className="font-bold text-white mt-3">🎛️ Son de la piste (vue 🎹 Piano)</p>
            <Row k="Program change" v="Avec une piste sélectionnée et ✨ ON, le Roland reçoit le program change de la piste : tes notes sont renvoyées au clavier sur son canal → tu entends l'instrument de la piste en jouant. La pédale de sustain est relayée (les notes renvoyées durent avec la pédale)." />
            <p className="font-bold text-white mt-3">🔀 Boutons charnières</p>
            <Row k="🎹 Piano / 🎚 Mixer" v="Les DEUX vues du panneau supérieur (un seul mode) : 🎹 Piano gère la reconnaissance d'accords (insertion dans la piste cible « + Piste » ou dans la grille « + Grille »), 🎚 Mixer règle les pistes. La vue 🎼 Live a été supprimée le 24/09/2026." />
          </Section>

          {/* ── GraphChord ── */}
          <Section id="graphchord" icon="🕸️" title="GraphChord" onSpeak={speakSection} speaking={speakingId === 'graphchord'}>
            <p>
              Le bouton <b className="text-white">🕸️ GraphChord</b> (bandeau du LivePiano, vue 🎹 Piano)
              ouvre un <b className="text-white">graphe interactif animé</b> (adapté du « Modèle de Monde
              Interactif ») : insère des accords <b className="text-white">au clic de la souris</b>, sans clavier.
            </p>
            <p className="font-bold text-white mt-3">🕸️ Le graphe</p>
            <Row k="24 triades" v="Au premier plan : les 24 accords triades (12 fondamentales × majeur/mineur : C, C#, D, Eb… à B). Liens primaires bien visibles (notes communes, courbes de Bézier avec particules de flux animées) + liens à 1 note commune en filigrane. Le réseau est animé en permanence (simulation de forces — il « respire »). Les cercles sont ajustés au contenu (le chiffrage tient entièrement dedans, police réduite pour les labels longs)." />
            <Row k="⬆️ Roll UP (molette ↑ sur une triade)" v="Le graphe zoome sur l'accord et révèle ses VARIANTES secondaires — familles ENRICHIES : 16 pour les majeures (C → Cmaj7, C7, C6, C9, C69, C13, Csus4, Csus2, C7b9, C7#9, C7#11…), 12 pour les mineures (Cm → Cm7, Cm6, Cm9, Cm11, Cm7b5, Cm7add11, Cdim7, Cm13…). Les variantes passent AU PREMIER PLAN en couleur ambre vive pendant que le reste du graphe s'estompe en arrière-plan nuancé (le parent focalisé reste en pleine lumière)." />
            <Row k="⬇️ Roll DOWN (molette ↓)" v="Les variantes disparaissent de la même façon (retour vers le parent) et le zoom revient à la vue normale. Coupe aussi la pré-écoute en cours (ce survol ne redéclenche pas)." />
            <Row k="🖱️ Clic = insertion" v="Un clic sur un accord (triade ou variante) l'insère dans la grille (1 ronde, comme un accord détecté) : halo vert + badge « ✓ inséré ». L'accord se place à la POSITION DU CURSEUR du champ d'édition (respecte l'indentation des balises)." />
            <Row k="⏱️ Pré-écoute (survol > 4 s)" v="Survol MAINTENU 4 secondes sur un accord : il est joué EN BOUCLE (4 mesures du même accord) avec TOUTE l'instrumentation dans le style contextuel courant (groove, signature, walking, pistes, volume) — par le moteur MIDI du serveur. Un anneau de progression se remplit autour du nœud ; la boucle s'arrête dès qu'on quitte le nœud, sort du canvas, ferme le graphe ou rollDown." />
            <Row k="🔍 Zoom / ✋ déplacement" v="Molette sur le vide = zoom global · glisser un nœud = le déplacer (il reste où tu le poses) · glisser le fond = panorama. Le survol affiche les notes de l'accord." />
          </Section>

          {/* ── MPE — expression ── */}
          <Section id="mpe" icon="🎛" title="MPE — expression" onSpeak={speakSection} speaking={speakingId === 'mpe'}>
            <p>
              Le bouton <b className="text-white">🎛 MPE</b> (barre de transport) est <b className="text-white">unique</b> : il ouvre un <b className="text-white">menu</b> listant{' '}
              <b className="text-white">tous les contrôleurs MPE simulés</b> (MIDI Polyphonic Expression) —
              ceux déjà développés (🎹 Seaboard, 🎛 ROLI Seaboard RISE 2, 🥁 Push 3 — pads) et ceux à venir
              (LinnStrument, Osmose…). Le choix ouvre la modal du module, qui permet de{' '}
              <b className="text-white">jouer sur le son en direct</b> — bend, pression et timbre — pendant que tu
              joues sur le Roland <b className="text-white">ou pendant un enregistrement</b> (les gestes sont alors
              horodatés avec les notes et réappliqués au rendu). Le serveur relaie tes notes
              (Local Control OFF) et y injecte les modulations : ce que tu entends est modulé en
              temps réel.
            </p>
            <p className="font-bold text-white mt-3">🧩 Modules disponibles</p>
            <Row k="🎹 Seaboard (strip)" v="Bande tactile plein écran — glisser ◀ ▶ = pitch bend, ▲ ▼ = timbre (CC74), molette = pression." />
            <Row k="🎛 ROLI Seaboard RISE 2" v="25 keywaves (C3 → C5, 2 octaves) — un piano assombri : touches blanches pleine hauteur, noires plus courtes, palette sombre, relief par les lumières. Appui = note · glissé vertical = bend (pose = juste) · glissé horizontal (petit) = vibrato · molette = pression · multi-touch. Voir le détail plus bas." />
            <Row k="🥁 Push 3 — pads" v="64 pads échantillonnés (import de samples, retrigger, mode loop par défaut, couleur posable par pad, tempo importé par pad, métronome synchronisé, lecture navigateur OU serveur, stop) — voir la section dédiée plus bas." />
            <p className="font-bold text-white mt-3">🖐 Le strip tactile (type Seaboard)</p>
            <Row k="Glisser ◀ ▶ (X)" v="Pitch bend : glisse à gauche = grave, à droite = aigu. Le range est réglable (±2 à ±48 demi-tons, RPN 0 posé automatiquement) — défaut ±2 (bend musical)." />
            <Row k="Glisser ▲ ▼ (Y)" v="Timbre / brillance (CC74) : en haut = brillant, en bas = sombre." />
            <Row k="Molette 🖱" v="Pression (aftertouch, channel pressure 0-127) : molette vers le haut = plus de pression, vers le bas = moins — comme si tu enfonçais la touche." />
            <Row k="Retour auto / Maintien" v="Au relâchement : 🔄 retour auto ramène le bend au centre (style Seaboard — le silicone revient) ; 📌 maintien garde la valeur (style Osmose)." />
            <p className="font-bold text-white mt-3">🎛 Le ROLI Seaboard RISE 2</p>
            <Row k="2 octaves · C3 → C5" v="25 keywaves (C3, D3… C4… C5) — un piano assombri : touches blanches pleine hauteur, touches noires plus courtes (comme un vrai piano), palette sombre à faible contraste, relief sculpté par les lumières (liserés, ombres, courbes du sommet). Le repère lumineux marque les notes C." />
            <Row k="🎨 Couleurs de l'instrument" v="Pastilles en haut à droite : un choix de couleurs appliqué globalement à toutes les keywaves (Gris nuit, Bleu nuit, Vert sombre, Ambre sombre, Rose nuit) — persistant." />
            <Row k="🖐 Pose = accord JUSTE" v="Quand tu poses tes doigts, le moteur enregistre la hauteur exacte de CHAQUE doigt et la postule comme valeur par défaut juste : tes doigts peuvent être à des hauteurs différentes, l'accord est parfaitement juste à la pose (indispensable en multi-touch sur écran tactile)." />
            <Row k="Glissé ▲ ▼ (vertical)" v="Pitch bend par TRANSLATION du poignet : à partir de la pose, glisser vers le HAUT = aigu, vers le BAS = grave (une translation d'environ 1/3 de la hauteur = bend max). Range réglable ±2..±48 demi-tons." />
            <Row k="Glissé ◀ ▶ (horizontal, petit)" v="VIBRATO : l'intensité suit le décalage autour du centre de la touche (au centre = rien, vers les bords = vibrato maximal). Fréquence (Hz) et profondeur max (st) réglables dans le bandeau — persistants. Traverser une keywave voisine = glissando (la note change, comme sur le vrai Seaboard)." />
            <Row k="Molette 🖱" v="Pression (aftertouch, channel pressure 0-127)." />
            <Row k="🖐 Multi-touch" v="Plusieurs doigts = plusieurs notes en même temps (chacun garde sa note, son origine de pose et son glissando). Le bend / vibrato suivent le dernier doigt bougé ; quand un doigt se lève, le doigt restant reprend la main." />
            <p className="font-bold text-white mt-3">📐 En pratique (schémas)</p>
            <Figure svg={mpeRise2Svg} caption="ROLI Seaboard RISE 2 — 25 keywaves (2 octaves) : la pose est juste, le glissé vertical bend (translation du poignet), le glissé horizontal fait le vibrato." />
            <Figure svg={mpeStripSvg} caption="Seaboard (strip) — bande tactile : X = bend, Y = timbre, molette = pression." />
            <Figure svg={mpePushSvg} caption="Push 3 — 64 pads échantillonnés (8×8) : import de samples, retrigger immédiat, couleurs par dégradés." />
            <p className="font-bold text-white mt-3">🎚 Sliders & LFO</p>
            <Row k="Bend / Pression / Timbre" v="Réglages fins indépendants du strip, avec valeurs affichées." />
            <Row k="LFO (vibrato auto)" v="Fréquence (0-10 Hz), profondeur (0-24 demi-tons) et forme (sinus / triangle / carré) : le bend oscille tout seul — idéal pour un vibrato pendant une tenue ou un enregistrement." />
            <p className="font-bold text-white mt-3">📊 Affichage temps réel</p>
            <Row k="Notes tenues / Canal / Bend eff." v="Les notes que tu joues sur le Roland (avec leur nom), le canal cible résolu (écho ✨ de la piste si actif, sinon le canal 1), et le bend effectif LFO inclus." />
            <Row k="● REC" v="Rouge quand une session d'enregistrement MIDI tourne : tes gestes MPE sont enregistrés avec les notes et réappliqués au rendu WAV." />
            <Row k="↺ Reset" v="Remet l'expression à zéro (bend centre, pression 0, timbre neutre) — à utiliser si une note semble « bloquée » en bend." />
            <p className="font-bold text-white mt-3">ℹ️ Notes</p>
            <Row k="Fermeture" v="Fermer la modal remet automatiquement l'expression à zéro (jamais de note qui reste bendée)." />
            <Row k="Canal cible" v="Le canal 1 par défaut (ton canal de jeu). Si l'écho ✨ d'une piste est actif (vue 🎹 Piano), les modulations suivent le canal de la piste." />
          </Section>

          {/* ── Push 3 — pads ── */}
          <Section id="push3" icon="🥁" title="Push 3 — pads" onSpeak={speakSection} speaking={speakingId === 'push3'}>
            <p>
              Le bouton <b className="text-white">🥁 Push</b> (barre de transport) ouvre une <b className="text-white">simulation de l'Ableton Push 3</b> : une grille de{' '}
              <b className="text-white">64 pads (8×8)</b>, chacun déclenchant un échantillon audio importé.{' '}
              À chaque appui, le son du pad s'arrête et se <b className="text-white">redéclenche sans délai</b>
              (retrigger — comportement drum machine). Accessible via le menu <b className="text-white">🎛 MPE →
              « Push 3 — pads »</b>.
            </p>
            <p className="font-bold text-white mt-3">📥 Importer des samples</p>
            <Row k="Bouton Importer" v="Importe un fichier audio (wav / mp3 / ogg / flac / m4a / aiff, max 25 Mo) vers le premier pad libre — sinon le pad 1 (remplacé). Une MODALE demande le tempo (détection auto pré-remplie, 40-240) : il dirige le déclenchement calé." />
            <Row k="Par pad" v="Clic droit (ou touche 🎵 du pad) pour assigner/remplacer le sample d'un pad précis. Le sample est uploadé sur le serveur (~/samples/pads/) et joué via Web Audio." />
            <Row k="✕ Remove" v="Au survol d'un pad, le bouton ✕ (coin) vide le pad (stopPropagation : ne joue pas le sample)." />
            <Row k="Formats" v="Tout ce que le navigateur sait décoder (wav, mp3, ogg, flac, m4a, aiff…). Un sample illisible est signalé." />
            <p className="font-bold text-white mt-3">🎹 Déclenchement & métronome</p>
            <Row k="Clic = jouer" v="Chaque appui arrête la lecture précédente du pad et redéclenche depuis le début — zéro délai, idéal pour les breaks et les coups." />
            <Row k="🔁 Mode LOOP (défaut)" v="Par défaut, les samples BOUCLENT en continu jusqu'au ■ Stop : tu construis des boucles rythmiques en empilant les pads. Un nouvel appui sur un pad en boucle le redéclenche depuis le début (retrigger). Désactive le toggle 🔁 pour un déclenchement one-shot." />
            <Row k="⏱ Tempo importé" v="À l'import, le tempo du sample est DÉTECTÉ automatiquement (tempo_imported du pad, affiché ⚡N sur la case) et ajustable : survole un pad, le curseur Tempo règle SON tempo." />
            <Row k="🎵 Métronome synchronisé" v="Le premier appui sur un pad démarre un MÉTRONOME qui tourne en parallèle au tempo du pad (battements + accent sur le temps 1). TOUS les appuis suivants sont quantifiés : le pad est armé (pulsation cyan) et joue au PROCHAIN battement — toujours calé, même si tu cliques entre deux temps." />
            <Row k="🔉 Audible / muet" v="Le métronome tourne toujours ; le bouton 🔉 Son/Muet décide si tu l'entends. Le badge ● BPM · temps affiche l'état en direct." />
            <Row k="🖥 / 🖧 Chemin de lecture" v="Au choix : 🖥 Navigateur = les samples sont joués par le navigateur (Web Audio, synchronisation exacte avec le métronome) ; 🖧 Serveur = ils sont joués par le serveur (ffplay, sortie audio du PC) — le métronome reste local, les déclenchements sont anticipés pour arriver sur le battement. Choix persistant." />
            <Row k="■ Stop" v="Arrête tous les pads ET le métronome (badge ● —)." />
            <Row k="🔀 Mix / ① Single" v="Deux façons d'empiler : Mix = chaque clic MIXE le pad avec ceux déjà lancés (batterie complète) ; ① Single = chaque pad COUPE tous les autres (sources + serveur) avant de se lancer — un seul son à la fois. Persistant." />
            <Row k="👥 Groupes" v="Mode groupage : clique successivement les pads à réunir (surlignage jaune) puis « ✓ Grouper (N) » — un clic sur un pad groupé déclenche TOUT le groupe au même battement (armés ensemble). « ✕ Dégrouper » retire. Les groupes = pad unique dans les deux chemins de lecture." />
            <Row k="Volume" v="Slider global (0-100 %) pour l'ensemble des pads." />
            <p className="font-bold text-white mt-3">🎨 Couleurs par pad (mode peinture)</p>
            <Row k="🎨 Peindre" v="Active le mode peinture : sélectionne une teinte dans la palette puis CLIQUE sur les pads pour leur poser LA couleur de ton choix, case par case (le clic ne joue plus le sample tant que le mode est actif)." />
            <Row k="Palette" v="9 teintes de base (rouge, orange, jaune, vert, cyan, bleu, violet, rose, blanc). Le blanc = pads « éteints » (style Push)." />
            <Row k="Dégradé + Appliquer à tous" v="4 modes : ■ solide, ▶ horizontal, ▼ vertical, ⤡ diagonal — les 64 pads s'échelonnent en luminosité sur la grille. « Appliquer à tous » ramène TOUS les pads au dégradé global (efface les couleurs posées pad par pad)." />
            <Row k="Relief convexe" v="Chaque case a un dégradé interne qui bombe la surface : la lumière accroche le haut de la case, les bords retombent dans l'ombre." />
            <p className="font-bold text-white mt-3">💾 Persistance</p>
            <Row k="Local" v="Les samples assignés, les couleurs par pad, le dégradé global et le volume sont mémorisés dans le navigateur (localStorage) : retrouvés au prochain chargement." />
          </Section>

          {/* ── Barre de contrôle ── */}
          <Section id="controles" icon="🎛️" title="Barre de contrôle" onSpeak={speakSection} speaking={speakingId === 'controles'}>
            <p className="text-xs text-gray-400">
              La rangée de <b className="text-white">transport</b> (▶ ⏸ ■ ⏮, compteurs Mes./Temps/Durée, locators L/R,
              tempo, signature) est une <b className="text-white">zone de premier niveau</b>, toujours visible en haut de
              l'écran. Le <b className="text-white">statut du dernier geste</b> et l'heure de la <b className="text-white">💾
              auto-sauvegarde locale</b> — auparavant dans l'en-tête en haut de page — y sont affichés à
              droite : ils restent visibles en permanence. Voir la rubrique « Disposition ».
            </p>
            <Row k="▶ Jouer" v="Lance la lecture de la grille entière (désactivé si la grille est vide). L'analyse de la grille est automatique (0,6 s après la frappe) : plus de bouton « Analyser »." />
            <Row k="■ Stop" v="Arrête la lecture." />
            <Row k="⚙ Transport" v="Regroupe les contrôles RARES : Revenir au début, lien MIDI clavier, modules MPE, extraction du dernier WAV et export de la section [L, R[. Les commandes du quotidien (Play/Stop/Pause/MIDI) restent dans la barre." />
            <Row k="🎼 Accord en cours" v="La modal circulaire est maintenant FERMÉE PAR DÉFAUT : le bouton 🎼 l'ouvre à la demande (elle reste affichée même hors lecture). ✕ / Échap la referme sans arrêter la lecture. Le TITRE du cercle n'est plus « En lecture » : il affiche le NOM DU REPÈRE dans lequel se trouve la tête de lecture (Intro, Couplet, Refrain…), dans la couleur du repère — tu sais toujours quelle section tu joues (police agrandie). JUSTE EN DESSOUS, le cercle affiche la RUBRIQUE de la grille — la balise (<Intro>, <Couplet>, <Refrain>…) qui regroupe les capsules affichées, avec son numéro d'occurrence (« Couplet 2 ») et la pastille « ×N » quand plusieurs passages identiques sont regroupés : tu vois d'un coup d'œil le repère ET la rubrique de l'accord en cours. Hors de tout repère, le titre retombe sur « En lecture » / « Accord » ; hors balise, la ligne de rubrique est absente." />
            <Row k={<>💾 <Key>Ctrl</Key>+<Key>S</Key></>} v="Sauvegarde rapide : ouvre la modale Save (nom du projet)." />
            <Row k="Extract Wav" v="Télécharge le dernier rendu WAV en fichier .wav — la boucle sample active y est MIXÉE (mention « sample inclus » dans le statut)." />
            <Row k="🗑 Effacer" v="Arrête et vide la grille." />
            <Row k="💾 Save / 📂 Load" v="Sauvegarde / charge une grille sur le serveur (fichier JSON)." />
            <Row k="📤 / 📥" v="Exporte la grille en fichier JSON / importe un fichier JSON." />
            <Row k="📄 PDF" v="Génère le PDF de présentation du morceau (lyrics + accords + structure) — voir la rubrique PDF." />
            <Row k="📄 Grille PDF" v="Importe une grille DEPUIS un PDF. PDF exporté par chordZIC = restitution EXACTE (la grille et les réglages voyagent dans le fichier : structure, citations, tempo, signature, style). Chart avec couche texte = accords récupérés dans l'ordre (une mesure par accord, à ajuster). Scan (Real Book) = signalé honnêtement : les accords sont des pixels, la lecture demande la vision." />
            <Row k="Tempo" v="Slider 40–260 BPM + champ numérique éditable (rangée de réglages sous la barre de contrôle, à droite de la Mesure)." />
          </Section>

          {/* ── Disposition (zones) ── */}
          <Section id="disposition" icon="🧱" title="Disposition (zones)" onSpeak={speakSection} speaking={speakingId === 'disposition'}>
            <p>
              L'écran est découpé en <b className="text-white">zones</b> : <b className="text-white">Transport</b>,
              <b className="text-white"> Panneau de contrôle</b>, <b className="text-white">Panneau supérieur</b>
              (six onglets) et <b className="text-white">Pistes (timeline)</b>. On les redimensionne en
              glissant les <b className="text-white">poignées</b> entre elles ; chaque zone défile en interne.
            </p>
            <Row k="Onglets du panneau" v={<><b className="text-white">Six onglets</b> : 🎹 <b className="text-white">Piano</b> (défaut : LivePiano + « + Grille »), 📝 <b className="text-white">Structure</b> (édition du texte, réorganisation, annotations, tonalité), 🧱 <b className="text-white">Capsules</b> (grille en capsules), 🎛 <b className="text-white">Variabilités</b> (sous-onglets 🎺 Salsa / 🥁 Reggae / 🎷 Jazz), 🎓 <b className="text-white">Apprentissage</b> (corpus, règles, influence), 🎚 <b className="text-white">Mixer</b> (faders, MUTE, effets). L'onglet actif est <b className="text-white">mémorisé</b> (F5 compris).</>} />
            <Row k="Tailles" v={<>Les hauteurs sont <b className="text-white">mémorisées</b> (survivent à l'actualisation de la page).</>} />
            <Row k="Colonne des pistes" v={<>La colonne des <b className="text-white">noms de pistes</b> (timeline) se règle avec la poignée <b className="text-white">verticale</b> ; sa largeur (168 px par défaut) est mémorisée <b className="text-white">en pixels</b> — elle ne change pas quand la fenêtre s'élargit.</>} />
            <Row k="⠿ Réordonner" v={<><b className="text-white">Glissez</b> la poignée ⠿ du <b>bord gauche</b> d'une zone (elle apparaît au survol) et déposez-la sur une autre zone pour la déplacer — par ex. mettre le transport <b className="text-white">en bas</b>. Au <b className="text-white">clavier</b> : focus sur la poignée puis <b className="text-white">↑</b> / <b className="text-white">↓</b>. Le réordonnancement ne démonte rien : les zooms et les réglages des Piano Rolls sont conservés.</>} />
            <Row k="Hauteur extensible" v={<>L'app occupe exactement la hauteur de l'écran ; si le <b className="text-white">projet</b> demande plus de place (beaucoup de pistes), elle <b className="text-white">grandit</b> et la page défile au lieu d'écraser les zones.</>} />
            <Row k="↺ Réinitialiser" v={<>Le bouton <b className="text-white">↺</b> (panneau supérieur) remet la disposition par défaut : panneaux ouverts/repliés, ordre des zones, largeur de la colonne des pistes. <span className="text-gray-500">(Le plan de travail peut dépasser la hauteur de l'écran.)</span></>} />
          </Section>

          {/* ── PDF de présentation ── */}
          <Section id="pdf" icon="📄" title="PDF de présentation" onSpeak={speakSection} speaking={speakingId === 'pdf'}>
            <p>
              Le bouton <b className="text-white">PDF</b> de la barre de contrôle génère un document A4
              téléchargeable (<code className="text-yellow-300 bg-gray-800 px-1.5 py-0.5 rounded text-xs">&lt;nom-du-morceau&gt;.pdf</code>)
              à partir du champ d'édition — design fluide et lisible, grosses polices aux traits fins.
            </p>
            <p className="pt-2">
              <b className="text-white">Contenu :</b>
            </p>
            <div className="bg-gray-800/60 rounded-lg px-3 py-2 text-xs space-y-1 text-gray-300">
              <div>• <b className="text-white">Titre</b> (balise <code>&lt;Titre&gt;</code>, sinon nom du projet) en gros, trait fin souligné</div>
              <div>• <b className="text-white">Métadonnées</b> : tempo · signature · <b>style musical</b> (reggae, jazz… ) · <b>type</b> binaire/ternaire · nombre d'accords</div>
              <div>• <b className="text-white">Structure</b> : rubriques colorées par type — <span className="text-blue-400">Intro</span>,
                <span className="text-green-600"> Couplet</span>, <span className="text-purple-400">Refrain</span>,
                <span className="text-orange-500"> Pont</span> — avec paroles en vert sapin et <b>accords assortis à la rubrique</b></div>
              <div>• <b className="text-white">Notes</b> : les commentaires hors balises en fin de document</div>
              <div>• Sans balises : la grille d'accords s'affiche en 2 colonnes</div>
            </div>
            <p className="pt-2">
              Astuce : écrivez la structure avec les balises (<code>&lt;Couplet&gt;</code>… ) et les paroles en
              <code> **</code> dans le champ d'édition — le PDF les met en page automatiquement.
            </p>
          </Section>

          {/* ── Clic & sortie dédiée ── */}
          <Section id="clic" icon="🥁" title="Clic (barre de transport)" onSpeak={speakSection} speaking={speakingId === 'clic'}>
            <p>
              Le <b className="text-amber-400">Clic</b> (barre de transport) est un{' '}
              <b className="text-white">métronome intégré au rendu WAV</b> : un tick par temps, accentué
              sur le 1ᵉʳ temps de chaque mesure. Le bouton <b className="text-white">🔇</b> coupe le clic
              (mute) et le réactive au dernier volume. Pendant la <b className="text-white">lecture MIDI</b>
              (bouton 🔌), le clic est joué <b className="text-white">en MIDI temps réel</b> (même son,
              métronome GM canal 9 ou sons mélodiques canal 15) : le 🔇 mute et le volume
              agissent <b className="text-white">instantanément</b>, sans relancer la lecture. Deux modes au choix :
            </p>
            <Row k="Dans le rendu" v={<>
              Cochez pour <b className="text-white">mélanger le clic au WAV</b> rendu — synchronisation{' '}
              <b className="text-white">échantillon-parfaite par construction</b> (même passe de rendu,
              même tempo, aucun décalage possible). Le clic sort alors avec le son principal
              (table de mixage comprise). C'est l'état enregistré <b className="text-white">côté serveur</b> :
              pas besoin de changer de mode avant de jouer.
            </>} />
            <Row k="Sortie" v={<>
              Choisissez une <b className="text-white">sortie audio dédiée</b> (ex : la 2ᵉ sortie casque du
              hub USB-C). Le clic est alors joué <b className="text-white">par le serveur</b> en{' '}
              <b className="text-white">double canaux</b> : le son principal sur les canaux 1-2, le clic sur
              les canaux 3-4 d'un <b className="text-white">appareil MULTICANAL</b> — UNE seule horloge →
              <b className="text-white"> synchro échantillon-parfaite</b> entre les deux sorties.
              Sur Mac : crée un <b className="text-white">Agrégat</b> dans « Configuration Audio-MIDI »
              (sortie intégrée + hub USB-C, horloge maîtresse = sortie intégrée) et choisis-le ici.
              Sur Linux : crée un appareil <b className="text-white">« multi » ALSA</b> dans ~/.asoundrc
              (2 sorties → 4 canaux, ex : sortie principale + Roland Piano) et choisis-le ici.
              Le navigateur ne joue plus dans ce mode : la tête de lecture est <b className="text-white">estimée</b>
              (horloge locale) et continue de bouger ; un clic sur une lane relance la lecture
              depuis la position cliquée, <b className="text-white">sans couper le clic</b>.
            </>} />
            <Row k="Son" v={<>
              4 sons au choix : <b className="text-white">Métronome GM</b> (clic + cloche sur le 1ᵉʳ temps),
              <b className="text-white">Woodblock</b>, <b className="text-white">Agogo</b> et{' '}
              <b className="text-white">Taiko</b>.
            </>} />
            <Row k="Volume / Accent" v="Puissance du clic (0–100) et accentuation du 1ᵉʳ temps de mesure." />
            <Row k="Décalage" v={<>
              Plage <b className="text-white">−200…+200 ms</b> (slider + champ, ±1/±10 ms) : si le clic sort{' '}
              <b className="text-white">en avance</b> (chemin USB direct vs PipeWire), augmentez (+) ; s'il sort{' '}
              <b className="text-white">en retard</b>, diminuez (−). Lu <b className="text-white">en direct pendant la
              lecture</b> — mode « Sortie » ET lecture MIDI (🔌) — comme le volume : le clic se cale à
              l'oreille sans relancer.
            </>} />
            <Row k="🥁 Métronome (script)" v={<>
              Le bouton <b className="text-amber-400">Métronome</b> (juste à côté du clic) lance le{' '}
              <b className="text-white">métronome standalone d'Eric</b> —{' '}
              <code className="text-gray-400">metro1.2.py</code>, avec la <b className="text-white">priorité
              temps réel</b> de son wrapper (venv + SCHED_FIFO) — sur le{' '}
              <b className="text-white">tempo et la signature DU MORCEAU</b>, au <b className="text-white">volume</b>{' '}
              choisi et sur la <b className="text-white">sortie audio</b> choisie (piano, casque… ou « défaut »
              du système). Re-cliquer l'arrête : le bouton s'allume en <b className="text-amber-400">ambre</b>{' '}
              pendant la marche et l'état est relu du serveur (il s'éteint aussi si la fenêtre du script est
              fermée ou le processus interrompu). La case <b className="text-white">fenêtre</b> ouvre le
              visualiseur du script (compteur de mesures ; tempo et signature modifiables à la souris).
              Sortie, volume et fenêtre sont <b className="text-white">appliqués au lancement</b> (le script ne
              les change pas à chaud) et <b className="text-white">mémorisés</b> pour la prochaine fois. C'est un
              programme audio <b className="text-white">indépendant</b> de l'application : aucun lien avec
              l'horloge du morceau — pour la piste de clic calée sur le rendu, voir les modes ci-dessus.
              <br />
              <b className="text-amber-300">Enregistrement</b> : le métronome est lancé <b className="text-white">tout seul</b>{' '}
              dès qu'un ● REC démarre (piste MIDI ou audio, play-along) — il fait le <b className="text-white">décompte
              de 4 temps</b> puis continue de cliquer pendant toute la prise (le clic interne est alors coupé,
              jamais de double métronome). Son premier clic est calé à la <b className="text-white">milliseconde</b>{' '}
              sur la grille du morceau (le script attend une date absolue) : si la musique démarre en retard
              après le clic sur REC, le décompte reste pile dessus. Il s'arrête avec la prise.
              <br />
              Le rendu du morceau (FluidSynth, 1-3 s) est fait <b className="text-white">AVANT le décompte</b>
              (« préparation… » sur la piste) : la musique démarre donc <b className="text-white">immédiatement</b>{' '}
              après les 4 temps du métronome, au lieu d'attendre le rendu (c'était ce décalage qui
              désalignait musique et métronome).
            </>} />
            <p className="text-xs text-gray-500">
              Le clic est joué par le moteur de rendu (WAV) — retiré du moteur live car les deux horloges audio
              ne pouvaient pas rester synchronisées. « Dans le rendu » = synchro parfaite ; « Sortie » =
              clic dans vos oreilles via l'agrégat multicanal, également échantillon-parfait.
            </p>
            <p className="mt-2">
              <b className="text-emerald-400">🎵 Loop</b> (à côté du clic, même barre) : un{' '}
              <b className="text-white">sample audio de quelques mesures</b> (fichiers{' '}
              <code className="text-gray-400">&lt;nom&gt;_&lt;tempo&gt;.wav</code> dans{' '}
              <code className="text-gray-400">~/samples/drums/</code>) est répété en boucle{' '}
              <b className="text-white">pendant la lecture</b>, joué par le navigateur en parallèle du WAV
              principal (même horloge Web Audio → synchro parfaite par construction). Le sélecteur ne
              propose que les samples du tempo courant, avec un badge <b className="text-white">durée · mesures</b>{' '}
              (ex. « 4,0s·2mes »). Le <b className="text-white">Décalage</b> (±1/±10 ms, slider + champ)
              décale la phase de la boucle <b className="text-white">EN DIRECT pendant la lecture</b> :
              tournez-le jusqu'à ce que le sample tombe pile sur les temps — vérification immédiate à
              l'oreille, comme le décalage du clic. La config est sauvegardée avec le projet
              (Save/Load/auto-sauvegarde) et l'offset du fichier est restauré automatiquement au
              chargement. Note : à l'extraction (Extract Wav), la boucle est MIXÉE au morceau — le WAV
              extrait reflète la lecture (seul le clic en mode « Sortie » en est absent).
            </p>
          </Section>

          {/* ── Pistes & réglages ── */}
          <Section id="pistes" icon="🎚️" title="Pistes & réglages" onSpeak={speakSection} speaking={speakingId === 'pistes'}>
            <p>
              <b className="text-white">Pistes dynamiques</b> : 5 pistes par défaut, mais vous pouvez{' '}
              <b className="text-white">ajouter</b> ou <b className="text-white">supprimer</b> (bouton 🗑) des pistes.
              Au clic sur <b>➕ Piste</b>, choisissez le type :
              <b className="text-white"> 🎹 Piste instrument</b> (128 instruments GM au choix) ou{' '}
              <b className="text-white">🥁 Piste drums / percussion</b> (kit de percussion GM, canal 9 s'il est
              libre, sinon un canal libre — le kit sonne sur n'importe quel canal). Les pistes drums ont un
              sélecteur d'instrument désactivé (« Kit drums ») et une plage de notes percussion dans leur piano roll.
              La suppression demande{' '}
              <b className="text-white">toujours une confirmation</b> (la piste et ses notes du piano roll
              sont alors définitivement supprimées — il n'y a pas d'annulation possible). Le{' '}
              <b className="text-white">nom</b> de
              chaque piste est <b className="text-white">modifiable</b> (cliquez dessus, Entrée valide, Esc annule)
              et est sauvegardé avec la grille (Save).
            </p>
            <p>Pistes par défaut (canal, instrument GM, rôle dans l'arrangement) :</p>
            <div className="rounded-lg border border-gray-700 overflow-hidden text-xs">
              {[
                ['🎹 Lead', 'Canal 0', 'Synth Strings 1 (51)', '#60a5fa', 'mélodie / pompe skank'],
                ['🎸 Bass', 'Canal 2', 'Electric Bass finger (33)', '#fbbf24', 'basse (tenue ou walking)'],
                ['🎻 Nappes', 'Canal 3', 'String Ensemble 2 (48)', '#c084fc', "tenues d'accords"],
                ['🥁 Drums', 'Canal 9', 'Kit standard (fixe)', '#f87171', 'batterie (pattern)'],
                ['🎹 Accent', 'Canal 4', 'Electric Grand Piano (2)', '#34d399', 'backbeat 2&4'],
                ['🥁 Percus', 'Canal 1', 'Kit drums (générée)', '#fca5a5', 'percus AUTO (reggae/jazz)'],
              ].map(([label, ch, inst, color, role]) => (
                <div key={ch as string} className="flex items-center gap-2 px-3 py-1.5 border-b border-gray-800 last:border-0">
                  <span className="w-20 font-bold" style={{ color: color as string }}>{label}</span>
                  <span className="text-gray-500 w-16">{ch}</span>
                  <span className="text-gray-400 w-44">{inst}</span>
                  <span className="text-gray-500">{role}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-500">
              💡 Les <b>accords plaqués</b> (Lead/pompe, Nappes/comping, Accent, appuis, Stab) sont joués en
              <b> voicing REGROUPÉ</b> : les notes d'un même accord restent serrées dans le registre médian
              (fondamentale entre <b>G3</b> et <b>F#4</b>, ambitus borné à une 9e M) — plus d'accord écrasé dans
              le grave (CM7 = C-E-G-B tout en bas) ni étalé vers l'aigu (B13 dont la 13e montait à G#5).
              Au-delà de l'ambitus, les notes sont <b>re-empilées en position serrée</b> (renversement) — recalculé
              à <b>chaque accord</b>. La basse n'est jamais concernée, et le <b>skank reggae</b> garde son registre
              grave historique.
            </p>
            <p className="text-xs text-gray-500">
              💡 Une piste ajoutée n'a pas de rôle automatique : remplissez-la dans son
              <b> Piano Roll</b> (les notes personnalisées jouent en lecture Navig).
            </p>
            <p className="text-xs text-gray-500">
              💡 La piste 🥁 <b>Percus</b> (canal 1) est générée <b>automatiquement</b> en style reggae/jazz :
              cycle de 8 mesures (bongos, congas, cabasa, cowbell, vibraslap, agogo — ternaire ou binaire,
              humanisé par le seed) et sonne par le kit drums (canal 9).
            </p>
            <p>Les pistes se règlent dans le <b className="text-white">mixeur</b> (onglet 🎚 Mixer) : nom, <b>MUTE</b>, instrument, volume, effets (reverb/chorus/delay/drive).</p>
            <p>
              <b className="text-white">MUTE et SOLO</b> — chaque piste a son <b>M</b> (mute) et son <b>S</b> (solo),
              dans sa <b>lane</b> comme dans sa <b>colonne de mixeur</b>, pour les pistes MIDI <b>et</b> audio.
              Activer un solo <b className="text-white">coupe TOUTES les autres pistes, MIDI comme audio</b>
              (les deux sont indissociés — écouter une seule prise audio au milieu d'un arrangement complet,
              par exemple). Une piste en solo s'entend même si son propre mute est actif.
            </p>
            <p className="text-xs text-gray-500">
              💡 Le solo est appliqué partout : lecture (Navig, MIDI/Roland), pré-écoute, et surtout les{' '}
              <b>exports WAV / MP3 / MIDI</b> et le bounce PostProd — on exporte exactement ce qu'on entend.
              Les pistes coupées par un solo sont estompées dans les lanes et le mixeur.
            </p>
            <Row k="Vol:" v="Volume master (10–127)." />
            <Row k="Groove:" v={<><b>♪/♫ Type rythmique</b> : <b className="text-white">Binaire</b> (croches — skank sur le contretemps) ou <b className="text-white">Ternaire</b> (triolets de croches — le reggae classique, défaut). Toujours respecté, quel que soit le tempo.</>} />
            <Row k="🔌 Clavier" v={<>Bouton de liaison MIDI (barre de transport : 🔌/⛔) : coupe la communication MIDI avec le Roland comme un <b className="text-white">débranchement physique</b> — le pianiste s'entraîne avec ses propres sons (local control on) sans envoyer de données au PC ; le rebranchement relance la reconnaissance d'accords et l'écho.</>} />
            <Row k="432Hz" v="Accordage A=432 Hz (au lieu de 440 Hz) — appliqué au RENDU sonore (lecture navigateur, exports WAV/MP3, bounce). Désactivé par défaut (440 Hz)." />
            <Row k="🎯 Accord en lecture" v={<><b>Modal circulaire translucide</b> (pendant la lecture) : l'accord joué par la séquence s'affiche en <b>très gros</b> (l'accord suivant en petit — un tiret <code>—</code> pour un silence). <b>Déplaçable à la souris</b> : glisser le cercle, <b>double-clic</b> pour le recentrer, <b>✕</b> le masque sans arrêter la lecture.</>} />
            <Row k="Vue DAW (mode unique)" v={<><b>Un seul mode</b> : l'application affiche directement la vue DAW (panneau supérieur 🎹 Piano / 🎚 Mixer + pistes horizontales), rend le WAV du PC, permet « Extract Wav » et le travail sur les notes de chaque piste. Le bouton <b className="text-amber-400">🔌 MIDI</b> de la barre de transport joue <b>toutes les pistes</b> sur le port MIDI choisi (ex. Roland) — <b>tête de lecture synchronisée</b>, arrêt par re-clic (⏹) ou Stop, clic sur une piste pour relancer depuis là. Réglage des ports via <b className="text-amber-400">⚙</b>.</>} />
            <Row k="🔁 Loop" v={<>
              Répète la grille en boucle (désactivé pendant la lecture). Avec les{' '}
              <b className="text-white">locators L/R</b> (barre au-dessus des pistes), la boucle couvre{' '}
              <b className="text-white">uniquement l'intervalle [L, R[</b> — en lecture WAV <b className="text-white">et</b> en lecture MIDI
              (🔌 MIDI). Les locators sont <b className="text-white">draggables</b> avec <b className="text-white">snap-to-grid</b>
              (alignement au temps entier) : L (bleu) = début, R (orange) = fin de l'intervalle — la zone est
              surlignée en bleu. Les locators suivent le <b className="text-white">snap de la grille</b> (celui du Piano Roll
              intégré : 1/32 → 1/1, triolets, sextolets) comme les notes insérées. Deux champs{' '}
              <b className="text-white">L/R</b> dans la rangée supérieure du transport (entre Mes. et Temps) permettent un réglage
              précis au format <b className="text-white">mesure.temps</b> (ex. <code className="text-gray-400">005.3</code> = 3ᵉ temps de la 5ᵉ mesure —
              cohérent avec la signature), flèches ▲▼ = ±1 temps. Par défaut L=0 et R=fin du morceau (boucle complète). Le clic sur une piste
              (déplacement de la tête) reste libre : au wrap, la lecture revient à L.
            </>} />
            <Row k="✂ Export L–R" v={<>Exporte en <b className="text-white">MP3</b> (320 kbit/s) la musique <b className="text-white">exactement entre les locators [L, R[</b> : le serveur re-rend la portion (les notes avant L et après R ne sont pas jouées), le navigateur la convertit et télécharge <code>&lt;titre&gt;_&lt;tempo&gt;_&lt;pos1&gt;_&lt;pos2&gt;.mp3</code> (titre = nom du projet, sinon début de la grille). La section exportée est la musique pure (sans le clic métronome), au tempo et avec les instruments courants (pistes, notes du Piano Roll incluses).</>} />
            <Row k="▶ Play (audio)" v={<><b>Rendu WAV interne</b> (FluidSynth, rapide et silencieux) : le Play joue TOUJOURS l'audio rendu par le PC — il ne déclenche jamais le synthé externe. Pour entendre le morceau avec le son du Roland (ou du synthé choisi), utilise le bouton <b>▶ MIDI</b> du transport : seul le MIDI joue alors.</>} />
            <Row k="🎛️ Instruments" v={<>
              Le bouton <b className="text-white">🎛️</b> de la barre de transport ouvre le sélecteur
              d'<b className="text-white">instruments du rendu</b> : chaque piste peut jouer avec une banque
              <b className="text-cyan-300"> SFZ</b> libre (piano Salamander, kit de batterie, orchestral VSCO2…)
              ou un plugin <b className="text-emerald-300">VST3</b> natif (Surge XT…) au lieu du FluidSynth GM.
              Piste sans instrument → <b>FluidSynth (GM)</b> comme avant. La sélection est mémorisée
              (localStorage) et s'applique au <b>Play audio</b> comme à l'<b>export ✂ L–R</b> et à
              l'<b>Extract Wav</b>. Le bouton 🎛️ est surligné quand des instruments sont actifs.
            </>} />
            <Row k="🎸 Moteur live" v={<>
              En haut du sélecteur 🎛️ : ce que tu entends <b>en jouant</b>. Trois
              sources — <b className="text-amber-300">🔌 Roland GM</b> (thru MIDI, son interne
              du piano, défaut), <b className="text-emerald-300">🎸 Surge XT</b> (les presets
              d'usine → audio USB → <b>haut-parleurs du Roland</b>) et
              <b className="text-sky-300"> 🎹 FluidSynth</b> (SoundFont GM du serveur, son PC —
              choisis ton instrument GM dans la liste des 128).
              <b className="text-white"> Navigation au clavier</b> : <b>←/→</b> change de source,
              <b>↑/↓</b> incrémente l'instrument (⭐ best-of curaté par catégorie :
              Leads, Pads, Basses, Plucks, Polysynths, Keys, Brass…), le choix
              s'applique immédiatement. La préférence est mémorisée et réactivée
              au chargement. ⚠️ Le Roland doit être branché en USB ; pendant que
              Surge tourne, le thru est coupé (pas de double son).
            </>} />
            <Row k="📦 Rendu par piste" v={<>
              Dans le même sélecteur 🎛️ : <b>glisse un instrument</b> (⭐ Best-of,
              🎸 Surge, 🎻 SFZ dont piano Salamander, 🗂 SF2/SF3 de
              <code>~/soundfonts</code>) <b>sur une piste</b> pour l'assigner au
              <b>rendu WAV</b> — l'instrument est utilisé par le serveur au clic
              sur <b>▶ Play</b>, à l'<b>Extract Wav</b> et à l'export <b>✂ L–R</b>.
              Le <b>&lt;select&gt;</b> de chaque piste fait pareil. Piste sans
              instrument → <b>FluidSynth (GM)</b>. Les SoundFonts assignées
              remplacent la GM pour cette piste. Le bouton 🎛️ est surligné dès
              qu'un instrument ou le moteur live est actif.
            </>} />
            <Row k="🎵 WB" v="Walking bass : la basse joue 4 notes par mesure au lieu d'une tenue. Réglable dans la rangée de réglages du transport — pris en compte IMMÉDIATEMENT (les notes sont régénérées automatiquement, plus besoin de cliquer « Analyser »). Le vocabulaire couvre toute l'harmonie (fondamentale, tierce, quinte, septième…) et la ligne suit la TONALITÉ du morceau (détectée automatiquement à partir des accords) : les notes de passage et les approches sont diatoniques (montées/descentes de gamme). Sur un accord MULTIPLIÉ (ex. 1:Fm7x8), la ligne est créée sur la longueur totale des répétitions : la fondamentale n'est pas ré-ancrée à chaque début de mesure — elle ne revient que quand un accord différent arrive." />
            <Row k="Pattern:" v="Style de batterie : 🎸 Rock (défaut), 🎤 Pop, 🌴 Reggae, ⏬ OneDrop, 🌊 Bossa, 🎷 Jazz. Réglable dans le transport." />
            <Row k="Mesure:" v="Signature rythmique : 4/4 (défaut), 3/4, 6/8." />
            <Row k="🎛️ MIDI:" v="Choisit la sortie MIDI : FluidSynth (logiciel) ou Roland (piano numérique) — réglage dans le panneau ⚙ des ports MIDI & Audio." />
            <Row k="🎹 (icône Piano Roll)" v={<><b>Bouton du mixeur</b> (onglet 🎚 Mixer) : sur chaque carte de piste, l'<b>icône 🎹</b> — placée <b>à gauche du titre de la piste</b>, en haut de sa barre de volume — ouvre/ferme le <b>Piano Roll intégré</b> de cette piste (équivalent au clic sur son nom dans les pistes). Elle s'allume en jaune quand la piste est dépliée. Dans la barre d'outils du Piano Roll intégré, le bouton <b>⛶</b> ouvre le même Piano Roll en <b>modal plein écran</b> (100 % de l'écran, hauteur et largeur — le registre s'étend automatiquement pour remplir toute la hauteur) pour travailler à de meilleures échelles — les deux restent <b>parfaitement synchronisés</b> (mêmes notes, modification instantanée des deux côtés). <b>Sélecteur de piste</b> en haut du modal : sauter d'une piste à l'autre <b>sans fermer</b> (même position de lecture / scroll / zoom — seules les notes changent).</>} />
            <Row k="🎹 LivePiano" v={<>
              Le <b>panneau piano</b> (vue 🎹 Piano) : 88 touches illuminées en direct, accord détecté en
              gros + notes en clair, insertion dans la piste (« + Piste ») ou dans la grille (« + Grille »), ✨ illumination
              piste, 🎛️ son de la piste (program change + sustain) — voir la section <b>« LivePiano »</b>.
            </>} />
            <p className="text-xs text-gray-500">
              💡 Le panneau supérieur donne accès à la fois à la <b>grille d'accords</b> et aux
              <b> notes</b> des pistes (vue 🎹 Piano) : le travail peut se faire sur la grille ou piste par piste.
              Les réglages (pattern, walking bass, 432Hz, mesure, volume) sont dans la rangée de réglages du transport.
            </p>
            <p className="font-bold text-white mt-3">Vue DAW (mode unique)</p>
            <p>
              L'<b className="text-white">onglet 🎚 Mixer</b> du panneau supérieur (en haut, à la place du champ texte) : une colonne
              par piste. Par défaut les colonnes sont en <b className="text-white">forme RÉDUITE</b>
              (<b>nom + volume</b> seulement, 72 px) ; le bouton <b className="text-white">« … »</b>
              <b>élargit la piste</b> pour retrouver la carte complète (instrument, kit, canal MIDI,
              FX, MUTE, SOLO, duplication, suppression) — re-cliquer replie. La carte
              <b>➕ Piste</b> ajoute un instrument.
            </p>
            <p className="font-bold text-white mt-2">Canal MIDI de la piste (0-15)</p>
            <p>
              Sous le nom, un <b className="text-white">sélecteur de canal MIDI</b> propose les{' '}
              <b>16 canaux</b>. Changer de canal <b>déménage la piste entière</b> : sa configuration,
              son <b>instrument</b>, son <b>kit</b> et toutes ses <b>notes</b> suivent. Les canaux déjà
              occupés par une autre piste sont affichés <b>« — occupé »</b> et indisponibles (on ne peut
              pas superposer deux pistes).
            </p>
            <p>
              Une piste de <b className="text-white">percussion</b> (Drums, Percus…) n'affiche pas de
              sélecteur : ses notes sortent <b>toujours sur le canal 10 (9, percussion GM — le kit)</b>,
              on affiche donc son <b>routage</b> « 🥁 Percussion → canal 10 (kit) ». Son canal porteur
              (9 pour la Drums, 1 pour la Percus) sert uniquement à la garder <b>indépendante</b> :
              volume, mute et <b>kit</b> propres. Le canal 1 est d'ailleurs <b>réservé à la Percus</b> —
              les nouveaux instruments mélodiques prennent 5-8 / 10-16.
            </p>
            <p className="font-bold text-white mt-2">Fader-vumètre fusionné</p>
            <p>
              Le <b className="text-white">fader de volume</b> occupe toute la hauteur du cadre et sert{' '}
              <b className="text-white">aussi de vumètre</b> : pendant la lecture, sa course s'allume
              (vert → jaune → rouge) selon l'activité de la piste, le curseur doré indiquant le volume.
              Clic ou drag n'importe où sur la course = régler le volume.
            </p>
            <p className="font-bold text-white mt-2">Modules d'effets (FX) par piste</p>
            <p>
              Chaque piste possède 4 <b className="text-white">potentiomètres circulaires</b> disposés{' '}
              <b className="text-white">autour du fader-vumètre</b> (2 à gauche : <b>Rv</b> reverb, <b>Ch</b> chorus ;
              2 à droite : <b>Dl</b> delay, <b>Dr</b> overdrive, 0-100) :{' '}
              <b className="text-white">drag vertical</b> pour régler (vers le haut = +). Ils sont appliqués{' '}
              <b className="text-white">avant le mixage final</b> : chaque piste est rendue séparément, passe dans sa chaîne d'effets
              (overdrive → delay → chorus → reverb), puis les pistes sont mixées. Réglés à 0 (défaut),
              le rendu reste le rendu classique rapide. Sauvegardés avec la grille (Save).
            </p>
            <p className="text-xs text-gray-500">
              💡 Reverb/Chorus sont aussi audibles en moteur live (envoyés au synthé via CC91/93) ;
              delay et overdrive ne s'entendent qu'au rendu WAV.
            </p>
            <p className="font-bold text-white mt-2">Transposition globale de la piste (hors percussion)</p>
            <p>
              Chaque piste <b className="text-white">mélodique</b> possède un potentiomètre cranté{' '}
              <b className="text-white">Transpo</b> qui décale <b>toutes les notes de la piste</b> de{' '}
              <b className="text-white">−36 à +36 demi-tons</b> (chromatique). Le <b>Piano Roll SUIT</b>
              la transposition : les notes <b>se déplacent verticalement</b> (vers le haut si +, vers le
              bas si −), et le <b>son</b> (rendu WAV, MIDI, exports) est décalé d'autant.
              <b>Drag vertical</b> pour régler (vers le haut = +), <b>double-clic</b> pour remettre à 0 ;
              la valeur s'affiche en <b>+N / −N</b>. Les pistes de <b className="text-white">percussion</b>
              n'ont pas ce contrôle (la hauteur d'un kit GM n'a pas de sens musical). Sauvegardé avec la grille.
            </p>
            <p className="font-bold text-white mt-4">Mode 🎚 PostProd (post-traitement audio)</p>
            <p>
              Quand le travail MIDI est terminé, le bouton{' '}
              <b className="text-amber-400">🎚 PostProd</b> (barre de transport) <b>bounce</b> chaque piste
              en WAV (avec ses effets MIDI) et ouvre l'<b>éditeur audio multipiste</b> : les pistes sont
              figées en audio, on n'édite plus de notes mais des <b>clips</b> (waveforms).
            </p>
            <p className="font-bold text-white mt-2">Outils (rail de gauche)</p>
            <p>
              <b className="text-white">V Sélecteur</b> : clic = sélectionner un clip, glisser = le déplacer
              (la timeline s'étend si on pousse un clip au-delà de la fin), glisser sur le fond = sélection de
              région (plusieurs clips), poignées de fade aux coins du clip sélectionné. <b className="text-white">B Ciseaux</b> :
              couper au point cliqué (ligne de coupe au survol). <b className="text-white">E Gomme</b> : supprimer
              (le clip survolé s'illumine en rouge). <b className="text-white">G Main</b> : déplacer.
              <b className="text-white"> T Trimmer</b> : étirer par les bords. <b className="text-white">S</b> : snap
              magnétique ON/OFF. Le <b className="text-white">sélecteur de snap</b> (barre de transport) propose les
              <b> mêmes subdivisions que le Piano Roll</b> : 1/32 → 1/1 (défaut : <b className="text-white">1 temps</b>),
              triolets (1/12, 1/6, 1/3) et sextolets (1/24, 1/18). <b className="text-white">↑↓</b> : gain du clip sélectionné. <b className="text-white">Ctrl+Z</b> :
              annuler. <b className="text-white">Delete</b> : effacer. <b className="text-white"> Espace</b> : lecture.
              Molette : zoom temporel centré curseur.
              <b className="text-white">Dans le Piano Roll</b> (intégré ou modal) : la molette simple fait un
              <b>scroll vertical du registre</b> (aller chercher les notes hors champ — le clavier de piano en
              marge suit), <b>Ctrl+molette</b> ou <b>G/H</b> zoome, <b>Shift+molette</b> défile horizontalement.
              À l'ouverture, le registre s'adapte automatiquement au contenu de la piste (fit vertical).
              Le <b>clavier de piano en marge</b> est rétractable via le bouton <b>🎹</b> de la barre d'outils
              (préférence mémorisée).
            </p>
            <p className="font-bold text-white mt-2">Table de mixage (au-dessus des pistes)</p>
            <p>
              Horizontale, dans le <b>même ordre que les pistes</b> : fader-vumètre, pan L/R, Mute/Solo par
              piste, master à droite. Le chevron <b className="text-amber-400">▲/▼</b> ouvre/ferme la table.
              Pour une piste <b className="text-white">🥁 drums</b>, le menu <b className="text-white">Kit</b> choisit le kit de
              percussion envoyé au synthé MIDI : <b className="text-white">Kit standard</b> (GM) ou les banques du Roland
              <b className="text-white"> JUNO-D</b> (PR-A 01-37, COMMON 01-74, USER 01-16) — banque MSB/LSB + program appliqués
              en MIDI live, lecture Navig et lecture d'une piste.
            </p>
            <p className="font-bold text-white mt-2">Importer un fichier audio</p>
            <p>
              Le bouton <b className="text-amber-400">📁 Importer audio</b> ajoute une piste 🎧 (WAV, MP3, FLAC,
              OGG…) avec <b>toutes les fonctionnalités des autres pistes</b> : clips, coupe, déplacement, fades,
              gain, volume, pan, mute/solo. Les pistes importées sont <b>conservées</b> quand on re-bounce les
              pistes MIDI depuis le DAW.
            </p>
            <p className="font-bold text-white mt-2">Mixage et export</p>
            <p>
              Le bouton <b className="text-amber-400">Exporter WAV</b> rend le mix complet (clips, fades, gains,
              faders, pan) en WAV stéréo via un rendu hors-ligne — le fichier exporté est <b>exactement</b> ce
              qu'on entend. Retour au MIDI : bouton <b className="text-blue-400">↩ Navig</b>. Le bounce reste
              valide tant que la grille ne change pas.
            </p>
            <p className="text-xs text-gray-500">
              💡 Édition non destructive : couper/déplacer/effacer ne modifie jamais les WAV d'origine.
            </p>
            <p>
              En dessous, chaque piste est affichée <b className="text-white">horizontalement</b> (une ligne par
              piste, comme dans un DAW) avec ses notes en petits rectangles (position, durée, hauteur = note).
              À l'ouverture, les pistes sont en <b className="text-white">mode aperçu</b> (petite hauteur) ; le{' '}
              <b className="text-white">chevron ▶</b> à gauche les agrandit : le <b className="text-white">Piano Roll intégré</b>{' '}
              s'affiche directement dans la piste (édition complète : créer, déplacer, redimensionner, sélectionner,
              vélocité, couper/copier/coller, undo/redo, audition locale) — ses <b className="text-white">contrôles sont
              dans la barre du haut</b> (juste au-dessus de la table de mixage, polices réduites). Le bouton <b className="text-white">🔌 MIDI</b>
              envoie les notes (même les dernières insérées) sur le <b className="text-white">port MIDI choisi</b> (instrument externe,
              ex. Roland) — le routage se règle via le bouton <b className="text-white">⚙ (en-tête)</b> : ports MIDI et sortie audio.
              Le panneau supérieur (<b className="text-white">🎹 Piano / 🎚 Mixer</b>, onglets) reste ouvert pendant
              l'édition — <b className="text-white">▼</b> le replie.
              Un <b className="text-white">clic sur le nom</b> d'une piste fait la même chose (agrandir/réduire le Piano Roll intégré).
              À <b className="text-white">droite du nom</b> de chaque piste, un <b className="text-white">mini-vumètre</b>
              (4 petits tirets vert/jaune/rouge) indique l'activité de la piste pendant la lecture.
            </p>
            <p>
              Les noms des pistes sont dans un <b className="text-white">panneau fixe à gauche</b> : la molette
              (zoom) et le défilement horizontal ne concernent que <b className="text-white">le contenu</b> des pistes.
              Pour <b className="text-white">réordonner les pistes</b>, glissez-déposez le nom d'une piste
              (le nouvel ordre s'applique partout : table de mixage, pistes et panneau supérieur).
              À l'ouverture du Piano Roll, le <b className="text-white">registre s'adapte automatiquement au contenu</b>
              de la piste (fit vertical) ; vos modifications ne sont jamais écrasées.
            </p>
            <p className="font-bold text-white mt-3">Lecture (barre de transport)</p>
            <Row k="▶ Play" v="Lance le rendu WAV et la lecture depuis la tête de lecture (re-rendu automatique si le contenu a changé)." />
            <Row k="⏸ Pause" v="Gèle le son ET la tête de lecture (reprise exacte)." />
            <Row k="■ Stop" v="Arrête et remet la tête au début." />
            <Row k="⏮ Begin" v="Remet la tête de lecture au début." />
            <Row k="Ligne rouge verticale" v="Indique la position de lecture dans les pistes. Elle court pendant la lecture, se fige à la pause, et se déplace au <b>clic de souris</b> sur une piste (scrub — la lecture repart de l'endroit cliqué)." />
            <Row k="Afficheurs" v="La barre de transport affiche en continu : <b>Mes.</b> (mesure courante · temps dans la mesure, ex. 003.1), <b>Temps</b> écoulé (m:ss.d), <b>Durée</b> totale, <b>BPM</b> et <b>Sig.</b> (signature). Une LED rouge clignote en lecture, ambre en pause." />
            <p className="text-xs text-gray-400">
              📌 <b className="text-white">Transport toujours visible :</b> la barre (▶ Play…) reste{' '}
              <b className="text-white">collée en haut de l'écran</b> quand vous scrollez dans les pistes — Play/Stop
              restent accessibles pendant l'édition. Seule cette ligne de transport est fixe ; les réglages en dessous
              (clic &amp; boucles, fichiers…) défilent normalement.
            </p>
            <p className="text-xs text-gray-500">
              💡 Choisir le pattern <b>Reggae</b> applique automatiquement une configuration
              complète (orgue drawbar, piano électrique, basse acoustique, nappes piano, loop activé).
            </p>
          </Section>

          {/* ── Piano Roll ── */}
          <Section id="pianoroll" icon="🎹" title="Piano Roll" onSpeak={speakSection} speaking={speakingId === 'pianoroll'}>
            <p>
              Ouvert par l'icône <b className="text-white">🎹</b> du mixeur (à gauche du titre de la piste), le <b className="text-white">clic sur le nom</b>
              d'une piste ou son <b className="text-white">chevron ▶</b> (vue DAW).
            </p>
            <p className="font-bold text-white mt-3">Mode ✏️ Édition (défaut)</p>
            <Row k="Clic sur le vide" v="Crée une note (audition immédiate). Glisser ajuste la durée." />
            <Row k="Drag sur une note" v="La déplace (le curseur devient une main)." />
            <Row k="Bord droit (↔)" v="Redimensionne la note (le curseur devient une flèche bidirectionnelle)." />
            <Row k="Double-clic" v="Supprime la note." />
            <Row k="Clic simple" v="Sélectionne la note et la joue instantanément." />
            <p className="font-bold text-white mt-3">Mode 🖱 Sélection</p>
            <Row k="Clic" v="Sélectionne (⇧+clic : ajoute/retire)." />
            <Row k="Drag sur le vide" v="Rectangle de sélection (marquee jaune)." />
            <Row k="Drag sur une note" v="Déplace toute la sélection." />
            <p className="font-bold text-white mt-3">Outils de la barre</p>
            <Row k="🧲 Snap / ✋ Libre" v="Snap magnétique sur la grille, ou placement 100 % libre (positions et durées)." />
            <Row k="Snap: 1/16…" v="Subdivision de la grille : 1/32 → 1/1 ; 1/12, 1/6, 1/3 = triolets ; 1/24, 1/18 = sextolets." />
            <Row k="🎯 Quantiser" v="Aligne début ET fin des notes sélectionnées (ou toutes) sur la grille." />
            <Row k="Vel:" v="Vélocité (1–127) des notes sélectionnées." />
            <Row k="Dur:" v="Durée en subdivisions de grille des notes sélectionnées." />
            <Row k="📋 Copier / ✂ Couper / 📌 Coller" v="Presse-papiers du PROJET : Copier prend la sélection — ou TOUTE la piste si rien n'est sélectionné. Coller dans la même piste se fait à l'endroit du dernier clic ; coller dans une AUTRE piste place les notes aux mêmes emplacements et valeurs (voir la section « Copier / coller entre pistes »)." />
            <Row k="⛓ Grouper / Dégrouper" v="Les notes groupées se sélectionnent et se déplacent ensemble (le bord droit reste individuel)." />
            <Row k="↩ Annuler / ↪ Rétablir" v="Historique de 100 gestes." />
            <Row k="🔍 Zoom / défilement" v="Ctrl+molette ou G/H = zoom horizontal (bornes : fit-to-width → 400 %) ; molette simple = scroll vertical du registre (1 demi-ton par cran, « de case en case ») ; Shift+molette = défilement horizontal. Le modal s'ouvre calé sur tout le morceau (fit-to-width) et le registre remplit toute la hauteur de l'écran (fit-to-height, marge clavier comprise)." />
            <Row k="📐 Registre vertical" v="S'adapte automatiquement au contenu de la piste à l'ouverture (fit vertical) ; la molette le déplace (les notes hors champ deviennent accessibles — le clavier en marge suit)." />
            <Row k="⛶ Zoom sur la sélection" v="Recentre et zoome la vue (temps + registre) sur les notes sélectionnées." />
            <Row k="🎹 Clavier en marge" v="Le clavier de piano vertical (à droite) se rétracte/réaffiche via le bouton 🎹 posé sur la marge elle-même (préférence mémorisée). Sur une piste de batterie (canal 9), la marge affiche les NOMS des percussions (Grosse caisse, Caisse claire, Hi-Hat, Ride, Crash…) — ceux du kit SFZ assigné dans 🎛️ s'il y en a un, sinon le kit GM — pour placer les notes au bon endroit sans compter les touches." />
            <Row k="▶ Lecture" v="Écoute la piste seule (rendu WAV du canal) avec curseur rouge ; Espace = lecture/pause." />
            <Row k="🔴 Rec MIDI" v="Enregistre ce que vous jouez sur le clavier (Roland) : un <b>décompte de 4 temps</b> (métronome) puis l'enregistrement démarre — les notes jouées s'affichent <b>en direct en cyan</b> dans le piano roll et sont <b>insérées dans la piste</b> (à la position de la tête de lecture) quand vous arrêtez (re-clic sur REC). <b>Play-along</b> : les AUTRES pistes jouent automatiquement en accompagnement (la piste enregistrée est exclue — vous la jouez vous-même) ; choisissez ce que vous voulez entendre avec les <b>MUTE</b> du mixeur. Le <b>décompte et l'accompagnement sont pilotés par le serveur</b> sur la même horloge (aucun décalage) ; la lecture continue après l'arrêt (▶ MIDI ou Stop pour la couper)." />
            <Row k="Blocs MIDI" v="Même menu que les blocs audio (clic droit) : Scinder ici, Copier / Couper / Coller, Dupliquer ×2 / ×4 dans un NOUVEAU bloc, Supprimer (efface les notes, Ctrl+Z). La bande supérieure déplace le bloc (aimanté au Snap) ; les deux poignées de bord resserrent la FENÊTRE de lecture sans toucher aux notes : hors fenêtre = ne joue pas, dépassement = coupé à la borne (rallonger fait réentendre)." />
            <p className="font-bold text-white mt-3">⌨️ Raccourcis clavier</p>
            <Row k="E / V" v="Outil Édition ↔ outil Sélection." />
            <Row k="Ctrl+G / Ctrl+U" v="Grouper / dégrouper la sélection." />
            <Row k="Q" v="Quantiser (aligne les notes sur la grille)." />
            <Row k="*" v="REC : démarre / arrête l'enregistrement." />
            <Row k="0 · 1 · 2" v="Tête de lecture : début du morceau [1.1] · locator L · locator R." />
            <Row k="O" v="Zoom sur la sélection." />
            <Row k="Ctrl+Espace / Shift+Espace" v="Lecture AUDIO globale / lecture MIDI (Roland). Espace seul = écoute de la piste." />
            <Row k="G / H" v="Zoom horizontal (arrière / avant)." />
            <p className="text-xs text-gray-500">
              📱 Tactile : pincer pour zoomer, double-tap sur une note = supprimer, barre de défilement en bas.
            </p>
          </Section>

          {/* ── Copier / coller entre pistes ── */}
          <Section id="copiercoller" icon="📋" title="Copier / coller entre pistes" onSpeak={speakSection} speaking={speakingId === 'copiercoller'}>
            <p>
              Le presse-papiers est <b className="text-white">partagé entre tous les piano rolls</b> du projet :
              vous pouvez recopier les notes d'une piste (positions, durées, hauteurs, vélocités) dans une
              autre piste, <b className="text-white">aux mêmes emplacements et valeurs</b>.
            </p>
            <p className="font-bold text-white mt-3">Copier</p>
            <Row k="📋 Copier / Ctrl+C" v="Copie la sélection. Sans sélection, copie TOUTE la piste (le plus courant : dupliquer un pattern vers un autre instrument)." />
            <p className="font-bold text-white mt-3">Coller</p>
            <Row k="📌 Coller / Ctrl+V — même piste" v="Colle à l'endroit du dernier clic (comportement historique, décalé)." />
            <Row k="📌 Coller / Ctrl+V — autre piste" v="Colle les notes aux mêmes emplacements et valeurs que la piste d'origine (collage « miroir »). Si la piste de destination contient déjà des notes, une confirmation demande si vous voulez les fusionner (les notes copiées s'ajoutent aux notes existantes — annulable avec Ctrl+Z)." />
            <p className="text-xs text-gray-500">
              💡 Le badge <b className="text-yellow-300">📋 Source · N</b> dans la barre d'outils indique
              le contenu du presse-papiers (piste d'origine + nombre de notes) ; le ✕ le vide.
              Les groupes ⛓ sont préservés, mais détachés des groupes d'origine.
            </p>
          </Section>

          {/* ── Raccourcis clavier ── */}
          <Section id="raccourcis" icon="⌨️" title="Raccourcis clavier" onSpeak={speakSection} speaking={speakingId === 'raccourcis'}>
            <p className="text-xs text-gray-500">(Piano Roll ouvert — les raccourcis ⌘ fonctionnent aussi sur Mac)</p>
            <Row k={<><Key>Ctrl</Key>+<Key>Z</Key></>} v="Annuler" />
            <Row k={<><Key>Ctrl</Key>+<Key>Shift</Key>+<Key>Z</Key> / <Key>Ctrl</Key>+<Key>Y</Key></>} v="Rétablir" />
            <Row k={<><Key>Ctrl</Key>+<Key>C</Key> / <Key>X</Key> / <Key>V</Key></>} v="Copier / Couper / Coller" />
            <Row k={<><Key>Ctrl</Key>+<Key>A</Key></>} v="Tout sélectionner" />
            <Row k={<><Key>Delete</Key> / <Key>Backspace</Key></>} v="Supprimer la sélection" />
            <Row k={<Key>Espace</Key>} v="Lecture / pause de la piste (hors saisie)" />
            <Row k={<Key>Esc</Key>} v="Fermer le piano roll / le menu contextuel" />
            <Row k={<><Key>Ctrl</Key>+<Key>S</Key></>} v="Sauvegarde rapide (modale Save)" />
            <Row k={<><Key>Ctrl</Key>+molette</>} v="Zoom horizontal" />
            <Row k={<Key>Molette</Key>} v="Scroll vertical du registre (piano roll)" />
            <Row k={<><Key>G</Key> / <Key>H</Key></>} v="Zoom arrière / zoom avant (piano roll)" />
            <Row k={<><Key>Shift</Key>+molette</>} v="Défilement horizontal" />
          </Section>

          {/* ── Sauvegarde & fichiers ── */}
          <Section id="sauvegarde" icon="💾" title="Sauvegarde & fichiers" onSpeak={speakSection} speaking={speakingId === 'sauvegarde'}>
            <p>
              <b className="text-white">Save / Load</b> utilisent le serveur : les grilles sont stockées en
              fichiers JSON dans <code className="text-gray-400">~/ChordZIC/grilles/</code> (nom, tempo, mesure,
              pistes, pattern, 432 Hz, volume, locators [L, R[, boucle sample et notes du piano roll).
            </p>
            <p>
              À l'ouverture du <b className="text-white">💾 Save</b>, le champ est <b className="text-white">pré-rempli
              avec le nom du projet courant</b> (modifiable) : <b className="text-white">« sansTitre »</b> tant que
              le projet n'a jamais été enregistré. Sauvegarder sous un nom qui <b className="text-white">existe déjà</b>
              (autre grille) demande une <b className="text-white">confirmation « Écraser ? »</b> — ré-enregistrer la
              même grille reste une simple mise à jour, sans confirmation.
            </p>
            <p>
              Le <b className="text-white">nom du projet courant</b> (grille chargée, sauvegardée ou importée,
              sans extension) s'affiche à côté du titre : <b className="text-white">chordZic — MonProjet</b>.
            </p>
            <p>
              Dans <b className="text-white">📂 Load</b>, la liste affiche nom, début de grille et date
              (la liste est légère ; le contenu complet est chargé au clic). Supprimer une grille (✕) demande
              une <b className="text-white">confirmation</b> — jamais de suppression directe.
            </p>
            <p>
              <b className="text-white">📤 Export</b> télécharge un fichier <code className="text-gray-400">.json</code>
              autonome ; <b className="text-white">📥 Import</b> le relit (les anciens formats sont convertis
              automatiquement, y compris les projets à grille vide — contenu dans les notes).
            </p>
            <p>
              <b className="text-white">✨ Nouveau projet</b> (bouton <b className="text-fuchsia-400">Nouveau</b>,
              à côté de Save/Load) efface la grille, les pistes (retour aux 5 par défaut), les notes des piano
              rolls et tous les réglages pour <b className="text-white">repartir de zéro</b>. Une
              <b className="text-white"> confirmation</b> est demandée si le projet contient des données
              (jamais de suppression silencieuse). L'auto-sauvegarde locale est purgée : un rechargement
              après « Nouveau projet » démarre bien sur un projet vierge.
            </p>
            <p>
              <b className="text-white">Extract Wav</b> : après un rendu WAV (<b className="text-purple-400">▶ Play</b>), cliquez — le WAV rendu est téléchargé (nom = début de grille + horodatage).
            </p>
            <p className="font-bold text-white mt-3">Auto-sauvegarde locale (anti-perte) 💾</p>
            <p>
              Depuis la v2.5, le projet est <b className="text-white">auto-sauvegardé automatiquement</b> dans
              le navigateur (localStorage) quelques centaines de ms après chaque modification : grille, tempo,
              mesure, pistes, notes des piano rolls, pattern, 432 Hz, <b className="text-white">volume, locators
              [L, R[ et nom du projet</b>… L'indicateur{' '}
              <b className="text-emerald-400">💾 HH:MM</b> (à côté du statut) montre l'heure du dernier
              enregistrement. En cas d'<b className="text-white">actualisation (F5)</b> ou de fermeture
              accidentelle, la session est <b className="text-white">restaurée automatiquement</b> au
              prochain chargement (« ♻️ Session restaurée ») : plus rien n'est perdu (le flush de fermeture
              écrit le dernier état, même pendant la fenêtre d'attente de 800 ms).
            </p>
            <p className="text-xs text-gray-500">
              💡 L'auto-sauvegarde est locale au navigateur : elle ne remplace pas Save/Load (qui stockent
              la grille sur le serveur, pour la retrouver sur un autre appareil). Pensez à faire un
              <b> Save</b> pour archiver une version importante.
            </p>
          </Section>

          {/* ── Presets de session ── */}
          <Section id="presets" icon="🎛" title="Presets de session" onSpeak={speakSection} speaking={speakingId === 'presets'}>
            <p>
              Le bouton <b className="text-white">🎛</b> (barre d'outils, à côté de Load) mémorise la
              <b className="text-white"> session</b> — tout ce qui n'est PAS le morceau :
              <b className="text-white"> kit de batterie de chaque piste</b>, <b className="text-white">instruments</b> de
              rendu (SFZ / Surge / SF2), <b className="text-white">pattern</b>, <b className="text-white">groove</b>,
              <b className="text-white"> walking</b>, <b className="text-white">signature</b>,
              <b className="text-white"> variabilité reggae</b>, <b className="text-white">FX</b> et
              <b className="text-white"> volumes</b>.
            </p>
            <Row k="Appliquer" v={<>Un clic sur <b className="text-white">Appliquer</b> réapplique le preset au projet courant : les pistes seed sont <b className="text-white">régénérées dans le nouveau style</b>. La <b className="text-white">grille et les notes ne sont jamais touchées</b>, et les <b className="text-white">pistes absentes du preset sont conservées</b> (fusion par canal) — un preset ne peut donc rien effacer du morceau.</>} />
            <Row k="Presets d'usine" v={<>Trois presets livrés : <b className="text-white">Reggae Cool</b> (reggae binaire, walking, nappes coupées), <b className="text-white">Jazz Trio</b> (jazz ternaire, piano + contrebasse + batterie) et <b className="text-white">Rock</b>. Ils n'imposent aucun kit perso (kit GM par défaut).</>} />
            <Row k="Mes presets" v={<>Le champ du bas (« Enregistrer la session courante ») crée un preset au nom de votre choix (<b className="text-white">Reggae Cool</b>, <b className="text-white">Jazz Trio</b>…). Ils sont stockés côté serveur en JSON dans <code className="text-gray-400">~/ChordZIC/presets/</code>, donc <b className="text-white">partageables et backupables</b>. La suppression (✕) demande toujours une <b className="text-white">confirmation</b>.</>} />
          </Section>

          {/* ── Export MIDI ── */}
          <Section id="midiexport" icon="🎼" title="Export MIDI" onSpeak={speakSection} speaking={speakingId === 'midiexport'}>
            <p>
              Le bouton <b className="text-white">🎼</b> (barre d'outils, à côté du 📄 PDF) exporte l'arrangement
              en fichier <code className="text-gray-400">.mid</code> — de quoi rouvrir le morceau dans un
              séquenceur (Cubase, Reaper, Logic, Ableton…).
            </p>
            <Row k="Multi-pistes (format 1)" v={<>Un seul fichier contenant <b className="text-white">une piste par piste du projet</b>, chacune <b className="text-white">nommée d'après son libellé</b> (Lead, Bass, Nappes, Drums, Accent, Percus…). Le tempo et la signature sont dans une piste conducteur ; chaque piste porte son <b className="text-white">programme</b> et son <b className="text-white">volume</b>. Les percussions sont écrites sur le <b className="text-white">canal 9</b> (kit GM). Le WAV, lui, passe par un format 0 (toutes pistes mêlées) : d'où cette fonction.</>} />
            <Row k="Par piste" v={<>Le bouton <b className="text-white">⬇ .mid</b> de chaque ligne exporte <b className="text-white">cette piste seule</b> (format 0) — pour retravailler une partie sans les autres.</>} />
            <Row k="Ce qu'on exporte" v={<>Le fichier correspond à la <b className="text-white">lecture courante</b> (même seed de session, même groove, mêmes kits). La case <b className="text-white">« inclure les pistes muettes »</b> permet d'emporter aussi ce qui ne joue pas (le mute ne concerne que la lecture).</>} />
          </Section>

          {/* ── Export4Musicians ── */}
          <Section id="export4musicians" icon="🎧" title="Export4Musicians" onSpeak={speakSection} speaking={speakingId === 'export4musicians'}>
            <p>
              Le bouton <b className="text-white">🎧 Export4Musicians</b> (barre d'outils) exporte le morceau en
              <b className="text-white"> MP3 SANS une ou plusieurs pistes</b> : coche dans la modale les pistes que le
              musicien doit entendre <b className="text-white">sans</b> (ex. la <b className="text-white">Bass</b> pour le
              bassiste), valide, et l'application produit <b className="text-white">un fichier par piste cochée</b> —
              le mix complet privé de cette seule piste. De quoi travailler sa partie en accompagnement.
            </p>
            <Row k="Nom des fichiers" v={<>Chaque fichier s'appelle <code className="text-gray-400">&lt;morceau&gt;_&lt;tempo&gt;_&lt;piste&gt;_LESS.mp3</code> (ex. <code className="text-gray-400">Mon_Morceau_120_Bass_LESS.mp3</code>). 3 pistes cochées ⇒ 3 MP3.</>} />
            <Row k="Décompte en tête" v={<>Chaque fichier commence par <b className="text-white">2 mesures de décompte</b> (le morceau n'entre donc pas pile sur le premier temps à l'écoute). Son choisi dans la modale : <b className="text-white">⏱ Métronome</b> (clic), <b className="text-white">🥁 Charley</b> (hi-hat) ou <b className="text-white">∅ Aucun</b>. Le décompte suit le tempo et la signature (accent sur le temps 1).</>} />
            <Row k="Contenu du mix" v={<>Le mix exporté est celui qu'on entend (tempo, groove, instruments, patterns, kits, ext. 9e/6e, 432 Hz, pistes audio et boucle sample inclus), <b className="text-white">moins la piste cochée</b>. Le clic métronome n'y figure pas (seul le décompte de tête en contient). Les pistes MIDI comme les pistes audio peuvent être cochées.</>} />
            <Row k="Arrière-plan" v={<>L'export est <b className="text-white">séquentiel et non bloquant</b> : tu peux fermer la modale, l'appli reste utilisable pendant que les fichiers se rendent et se téléchargent (progression dans le bouton et la barre d'état). Un export peut être long : compte quelques secondes par piste.</>} />
          </Section>

          {/* ── Assistant d'harmonie ── */}
          <Section id="harmony" icon="🎼" title="Assistant d'harmonie" onSpeak={speakSection} speaking={speakingId === 'harmony'}>
            <p>
              Sous le champ d'édition, le panneau <b className="text-white">🎼 Harmonie</b> analyse les accords
              déjà écrits (et leurs <b className="text-white">durées</b>) pour déduire la <b className="text-white">tonalité</b>
              probable — puis propose les <b className="text-white">3 accords suivants les plus probables</b>.
            </p>
            <Row k="Exemple" v={<>Tu poses un <b className="text-white">C</b> → il propose <b className="text-white">F</b> (IV), <b className="text-white">G7</b> (V) et <b className="text-white">Am</b> (vi). Chaque proposition affiche son <b className="text-white">degré</b> et sa <b className="text-white">raison</b> en infobulle (relatif mineur, cadence, ii–V…).</>} />
            <Row k="Cliquer = insérer" v={<>Le clic insère l'accord <b className="text-white">au curseur</b> dans le champ d'édition (même mécanique que GraphChord et le LivePiano). Les propositions en <b className="text-amber-300">ambre</b> sont des <b className="text-white">emprunts</b> (bVII, sous-dominante mineure) — fréquents mais hors gamme.</>} />
            <Row k="Tonalité" v={<>Détectée à partir des notes ET des durées (la fondamentale pèse double, le silence n'existe pas) : « <b className="text-white">C majeur</b> », « <b className="text-white">F mineur</b> »… Un badge suivi d'un <b className="text-white">?</b> signale une tonalité peu marquée (propositions indicatives). Un accord hors tonalité ne renverse pas le contexte.</>} />
            <Row k="Et pour le générateur" v={<>La tonalité est <b className="text-white">transmise au serveur</b> et sert à <b className="text-white">tous les générateurs mélodiques</b> : <b className="text-white">walking bass</b> et <b className="text-white">basse reggae</b> (approches diatoniques), motif de <b className="text-white">RIFF</b> (qui puise dans les degrés de la gamme), <b className="text-white">relance de BREAK</b> (approche diatonique en fin de mesure). Sans tonalité fournie, le générateur la <b className="text-white">détecte lui-même</b> sur les accords — rien n'est perdu.</>} />
            <Row k="Modulations" v={<><b className="text-white">Un morceau peut moduler</b> : dès que des balises de section (<code>&lt;Couplet&gt;</code>, <code>&lt;Refrain&gt;</code>…) délimitent le morceau, la tonalité est <b className="text-white">détectée SECTION PAR SECTION</b> (sur les accords réellement joués) et les générateurs suivent le changement de gamme en cours de morceau — pas seulement la tonalité globale de l'assistant.</>} />
            <Row k="🎶 Ext. 9e/6e (commutable)" v={<><b className="text-white">Option</b> de la barre de réglages : quand la tonalité est connue, les instruments d'<b className="text-white">ACCORD</b> (nappes, comping piano, appuis Lead/Accent, stab) enrichissent leur voicing de la <b className="text-white">9e</b> (puis la <b className="text-white">6e</b>) <b className="text-white">diatonique</b> de la gamme — placée au-dessus du voicing, jamais en doublon. <b className="text-white">Décoché (défaut) = approche standard</b> (notes de l'accord uniquement). La mélodie, la basse, la pompe et les percussions ne sont jamais enrichies ; le GIMIC garde sa figure de référence. L'option est sauvegardée avec le projet et s'applique à la lecture comme aux <b className="text-white">exports</b>.</>} />
          </Section>

          {/* ── Kit de batterie perso (sampler maison) ── */}
          <Section id="kitdrum" icon="🥁" title="Kit de batterie perso" onSpeak={speakSection} speaking={speakingId === 'kitdrum'}>
            <p>
              Le bouton <b className="text-white">🥁 Kit</b> de la barre d'outils ouvre l'
              <b className="text-white">éditeur de kit</b> : un mapping <b className="text-white">note MIDI → ton échantillon</b>,
              pour faire sonner la piste Drums avec <b className="text-white">tes propres sons</b> au lieu du kit standard.
              Formats acceptés : <b className="text-white">wav · mp3 · ogg · flac · m4a · aiff</b> (25 Mo max).
            </p>
            <Row k="Import" v={<>Glisse un fichier audio sur un pad (ou clique sur un pad vide). Les pads sont rangés par <b className="text-white">famille</b> : grosse caisse, caisse claire, charley, cymbales, toms, percussions (table GM).</>} />
            <Row k="Réglages du pad" v={<>Gain, pan, <b className="text-white">accordage</b> (tune en demi-tons), <b className="text-white">boucle</b> (one-shot par défaut), <b className="text-white">groupe de choke</b> (un pad du même groupe coupe les autres — ex. « hh »), <b className="text-white">sensibilité à la vélocité</b> (0 = toujours à plein niveau, 1 = nuancé comme tu joues), <b className="text-white">départ</b> (ms — saute l'attaque) et <b className="text-white">reverse</b>.</>} />
            <Row k="Éditeur visuel" v={<>Enveloppe + durée de l'échantillon du pad sélectionné ; les pads <b className="text-white">s'illuminent</b> à l'écoute ET pendant la lecture de la séquence (un coup joué = un flash).</>} />
            <Row k="Lecture" v={<>Pendant ▶ Play, la batterie est jouée par le <b className="text-white">navigateur</b> (Web Audio) : le sampler suit le <b className="text-white">ticker du playhead</b>, partage le <b className="text-white">contexte audio</b> de la lecture (même sortie, même horloge), respecte le <b className="text-white">mixeur</b> (mute, volume de piste ET master) et une normalisation anti-saturation. Le kit est aussi <b className="text-white">mixé aux exports</b> (✂ MP3, bounce).</>} />
            <Row k="Sauvegarde" v={<>Les kits vivent côté serveur (<code>~/samples/drums/kits/&lt;kit&gt;/</code>, routes <code>/kits</code>, <code>/kit/&lt;nom&gt;</code>, <code>/kit/&lt;nom&gt;/duplicate</code>). Sauvegarder un kit le <b className="text-white">branche sur la piste ciblée</b>.</>} />
            <Row k="➕ Nouveau / 📑 Dupliquer" v={<><b className="text-white">Nouveau</b> = kit vierge (pads vides) ; <b className="text-white">Dupliquer</b> = copie le kit courant (<b className="text-white">mapping + échantillons</b>, côté serveur) sous un nouveau nom.</>} />
            <Row k="Un kit PAR piste" v={<>Chaque piste de percussion (Drums, Percus…) a <b className="text-white">son kit</b>, choisi dans le <b className="text-white">Mixer</b> (sélecteur + bouton 🥁 qui ouvre l'éditeur <b className="text-white">pour cette piste</b>). Les grilles existantes sont <b className="text-white">migrées</b> (leur kit global s'applique à toutes les pistes de percussion).</>} />
            <Row k="🔎 Diagnostic" v={<>Affiche les notes de batterie jouées au navigateur, l'état du sampler et du contexte audio. Si les notes sont 0 ou l'audio non « running », c'est le <b className="text-white">serveur</b> qui joue la batterie (aucun silence).</>} />
          </Section>

          {/* ── Boucle sample (vue DAW) ── */}
          <Section id="boucles" icon="🎵" title="Boucle sample (vue DAW)" onSpeak={speakSection} speaking={speakingId === 'boucles'}>
            <p>
              Depuis la v2.6.1, les boucles de samples se font <b className="text-white">uniquement dans la vue{' '}
              <b className="text-purple-400">DAW</b></b> : le contrôle <b className="text-emerald-400">🎵 Loop</b>{' '}
              (barre de transport, à côté du clic) répète un sample de quelques mesures en boucle{' '}
              <b className="text-white">pendant la lecture</b>, joué par le navigateur en Web Audio en
              parallèle du WAV principal (synchro parfaite par construction). Sélecteur limité au tempo
              courant, badge durée·mesures, volume et <b className="text-white">décalage −2000…+2000 ms</b>{' '}
              (±1/±10 ms, slider + champ) réglable à l'oreille PENDANT la lecture : positif si le sample
              tombe en AVANCE, négatif s'il tombe en RETARD — voir la section du clic pour le principe.
              Au <b className="text-white">changement de tempo</b>, le sample bascule automatiquement sur un
              sample du nouveau tempo (ou la boucle se coupe s'il n'y en a pas). Le{' '}
              <b className="text-emerald-400">verrou 🔒</b> mémorise le décalage POUR CE SAMPLE (préférence
              globale, retrouvée à chaque sélection — le spinner se grise tant qu'il est verrouillé).
              Le décalage est <b className="text-white">sauvegardé avec le projet</b> (Save/Load/auto-sauvegarde,
              si le sample est actif) et <b className="text-white">restauré automatiquement</b> au chargement :
              la position du fichier prime sur la préférence locale — elle est appliquée dès la lecture,
              sans avoir à re-cliquer Stop.
              À l'<b className="text-white">extraction</b> (Extract Wav), le sample est <b className="text-white">MIXÉ</b> au
              morceau (mêmes volume et décalage que la lecture) : le WAV extrait reflète exactement ce
              qu'on entend — mention « sample inclus » dans le statut. (Seul le clic en mode « Sortie », joué
              par le serveur, reste absent du WAV extrait.)
            </p>
            <p>
              <b className="text-white">🎯 Recadrage automatique sur la grille :</b> pour que le sample ne
              dérive JAMAIS du métronome (même après des dizaines de mesures), la période de boucle est
              forcée à un <b className="text-white">multiple entier de la mesure</b> (calculée depuis le tempo
              et la signature). Si la durée réelle du sample n'est pas déjà parfaite, elle est ajustée
              automatiquement : <b className="text-emerald-400">✂ coupée</b> si le sample est trop long,{' '}
              <b className="text-sky-400">silence ajouté</b> s'il est trop court (espace entre chaque
              répétition). Le badge durée·mesures l'indique (✂−X ms / +Y ms) ; le recadrage suit
              immédiatement tout changement de tempo ou de signature.
            </p>
            <p className="text-xs text-gray-500">
              Fichiers attendus : <code className="text-gray-400">&lt;nom&gt;_&lt;tempo&gt;.wav</code> dans{' '}
              <code className="text-gray-400">~/samples/drums/</code> (ex. snap5_160.wav pour 160 BPM).
            </p>
          </Section>

          {/* ── Pistes audio (enregistrement) ── */}
          <Section id="pistesaudio" icon="🎙️" title="Pistes audio (enregistrement)" onSpeak={speakSection} speaking={speakingId === 'pistesaudio'}>
            <p>
              Les pistes <b className="text-cyan-300">🎙️ audio</b>{' '}
              enregistrent ce que vous jouez sur le clavier branché — ex. <b className="text-white">Roland FP-60X en USB</b>,
              qui est aussi une interface audio (le son du piano arrive au PC par le même câble, 24 bits / 44,1 kHz).
            </p>
            <Row k="Bloc audio — clic droit" v="Menu contextuel complet : Scinder (✂️), Dupliquer (facteur ×N), Copier, Couper, Coller ici, Supprimer. Toutes ces actions passent par l'historique UNDO." />
            <Row k="Bloc MIDI — clic droit" v="Les pistes MIDI ont les MÊMES blocs que l'audio : Scinder ici (✂️, la note à cheval est partagée en deux), Copier, Couper, Coller ici, Dupliquer ×2 / ×4 (les copies vont dans un NOUVEAU bloc), Supprimer (EFFACE définitivement les notes du bloc, Ctrl+Z pour revenir). La bande supérieure d'un bloc le fait glisser (aimanté sur le Snap) ; les deux poignées de bord resserrent la FENÊTRE de lecture sans toucher aux notes : une note qui commence hors du bloc ne joue pas, une note qui dépasse est coupée à la borne — rallonger le bloc la fait réentendre." />
            <p className="mt-2">
              <b className="text-white">Créer une piste :</b> onglet Mixer → <b className="text-emerald-400">➕ Piste</b> →{' '}
              <b className="text-cyan-300">🎙️ Piste audio</b> (ou le bouton « ➕ Piste audio » de la barre{' '}
              <b className="text-cyan-300">🎙️ Entrée</b>). La piste apparaît <b className="text-white">vierge</b> sous les
              pistes MIDI (lane + colonne mixeur).
            </p>
            <p className="mt-2">
              <b className="text-white">Enregistrer</b> (le <b className="text-red-400">●</b> de la lane alterne avec{' '}
              <b className="text-red-400">■</b>) :
            </p>
            <ul className="list-disc list-inside space-y-1 text-gray-300">
              <li><b className="text-white">Pendant la lecture</b> : capture <b className="text-emerald-400">à la volée</b>, sans précompte, le morceau continue ;</li>
              <li><b className="text-white">À l'arrêt</b> : 4 clics de décompte puis le morceau démarre au <b className="text-white">1er temps de la mesure en cours</b> (play-along) pendant que vous jouez ;</li>
              <li>la <b className="text-amber-300">waveform se dessine en direct</b> (bloc ambre qui grandit) ;</li>
              <li>à l'arrêt, la prise est <b className="text-white">AJOUTÉE en bloc</b> (les prises précédentes restent), encodée en{' '}
                <b className="text-white">WAV 24 bits</b> et sauvegardée avec la grille (<code className="text-gray-400">~/ChordZIC/audio/</code>).</li>
            </ul>
            <p className="mt-2">
              <b className="text-white">Éditer un bloc :</b> <b className="text-emerald-400">glisser</b> = déplacer ·{' '}
              <b className="text-emerald-400">bords</b> = réduire/élargir (le contenu coupé reste disponible : élargir le
              restaure) · <b className="text-white">clic</b> = sélectionner puis <b className="text-red-400">✂️ Couper</b> au
              playhead (ou au centre) ou <b className="text-red-400">🗑 Supprimer</b> le bloc. Couper scinde le bloc en deux
              (même fichier). Le bloc supprimé, la piste reste (vierge s'il était seul).
            </p>
            <p className="mt-2">
              <b className="text-white">🧬 Dupliquer un bloc :</b> le bouton <b className="text-cyan-300">🧬</b> du bloc
              sélectionné le <b className="text-white">concatène avec lui-même</b> (une copie collée juste après, bout à bout
              — le bloc devient deux fois plus long). <b className="text-white">Clic droit</b> sur un bloc ouvre la
              <b className="text-white"> multiduplication</b> : saisissez le <b className="text-white">facteur</b> (nombre de
              copies) — le bloc est répété autant de fois à la suite. Les copies sont indépendantes (déplacer, couper,
              supprimer une copie ne touche pas les autres).
            </p>
            <p className="mt-2">
              <b className="text-white">Barre « 🎙️ Entrée » :</b> source (Roland par défaut, mémorisée) ; vu-mètre — zone
              cible des crêtes <b className="text-amber-300">−18/−6 dBFS</b>, saturation rouge ; <b className="text-white">AGC coupé</b>{' '}
              (le niveau capté = niveau réel du piano). <b className="text-white">Latence ±5 ms</b> : compensation du délai
              matériel (USB/PipeWire), régler jusqu'à ce que la waveform soit calée sur la grille (zoom).{' '}
              <b className="text-white">Gain 0-24 dB</b> + case <b className="text-white">Norm.</b> (crête −1 dBFS) : appliqués à
              l'arrêt de la prise — la capture reste brute (pas de saturation). Volume de piste par défaut : 100.
            </p>
            <p className="mt-2">
              <b className="text-white">Réordonner les pistes audio :</b> glissez le nom d'une piste audio (panneau des
              pistes) pour la déplacer <b>au-dessus / en dessous</b> d'une autre — comme les pistes MIDI. L'ordre est
              partagé (lanes, mixeur) et le geste s'annule (<Key>Ctrl</Key>+<Key>Z</Key>).
            </p>
            <p className="mt-2 text-xs text-gray-500">
              <b className="text-gray-400">Overdub propre :</b> l'audio que le PC envoie au piano (rendu WAV, clic) n'est{' '}
              <b>pas</b> ré-enregistré (pas de boucle USB) ; en revanche un playback sonorisé par le moteur interne du
              Roland (thru/écho MIDI) SERAIT capté — pour un overdub net, écouter le rendu WAV (enceintes) ou le moteur
              live audio-USB. Le mixeur affiche la colonne audio (fader + vumètre réel pendant la
              lecture) et un <b className="text-white">compresseur/limiteur 🧴</b> par piste : clic pour
              activer (seuil −24 dB, ratio 4), puis <b className="text-white">Seuil</b> (−60…0 dB) et{' '}
              <b className="text-white">Ratio</b> (1…20 — élevé = limiteur) au potard ; la config est
              sauvegardée avec la grille.
            </p>
          </Section>

          {/* ── Dépannage ── */}
          <Section id="depannage" icon="🛠️" title="Dépannage" onSpeak={speakSection} speaking={speakingId === 'depannage'}>
            <Row k="Pas de son ?" v="Vérifiez que le synthétiseur FluidSynth tourne et que la sortie MIDI est sur FluidSynth (ou Roland). Le backend se reconnecte automatiquement si FluidSynth redémarre." />
            <Row k="Rendu WAV muet" v="Relancez la lecture : le WAV est re-synthétisé à chaque lecture. Puis « Extract Wav » pour récupérer le fichier." />
            <Row k="« ❌ Erreur: … »" v="Le serveur a refusé la demande (séquence vide, etc.) — relisez le message affiché dans la ligne de statut." />
            <Row k="Save échoue" v="« Sauvegarde impossible (serveur injoignable) » : le serveur :4000 doit être accessible." />
            <Row k="Boucles absentes" v="Ajoutez des fichiers .wav nommés par tempo (ex. snap_120.wav) dans ~/samples/drums/." />
            <Row k="Registre piano roll" v="Piloté par le contenu (fit vertical à l'ouverture) ; déplacez-le à la molette (scroll vertical) — le clavier en marge suit." />
          </Section>

          <p className="text-center text-[10px] text-gray-600 pt-4">
            chordZIC V2 · Moteur Harmonique · by Legoeland — documentation intégrée
          </p>
        </div>
      </div>
    </div>
  );
}
