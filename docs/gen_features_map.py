#!/usr/bin/env python3
"""Génère docs/features-map.html — carte INTERACTIVE des features de chordZIC V2.
Chaque feature est cliquable → panneau de détail avec les fichiers
d'implémentation (liens locaux), les fonctions clés, les routes backend et
les tests associés. Les chemins sont vérifiés avant génération.
"""

import html as H
import json
import os
from datetime import date

_gen_date = date.today().strftime("%d/%m/%Y")

FE = "/home/legoeland/Dev/chord-frontend"      # repo frontend
BE = "/home/legoeland/Dev/zic_dev/dev/play_chords/server-rs"  # repo backend

W, Hh = 1640, 1180

# ── Données : domaines + features détaillées ────────────────────────────
# files: (chemin relatif frontend, note) · server: (chemin relatif backend, note)
# tests: chemins relatifs frontend (vérifiés)
DOMAINS = [
    {
        "key": "modes", "x": 40, "y": 40, "w": 500, "h": 330,
        "color": "#2563eb", "bg": "#eff6ff", "border": "#bfdbfe", "icon": "🎹",
        "title": "Vue unique & Interface",
        "features": [
            {"label": "Vue 🎹 Piano — saisie d'accords + piano", "note": "Une des DEUX vues du panneau supérieur (avec 🎚 Mixer) : grille d'accords texte + LivePiano qui reconnaît l'accord plaqué et l'insère soit en NOTES dans la piste cible (« ➕ Piste »), soit dans la GRILLE (« + Grille »). La vue 🎼 Live a été supprimée le 24/09/2026 (elle ne servait plus qu'à écrire dans la grille). Le bouton 🪄 Réorganise la structure (max 8 accords par ligne).",
             "files": [("src/components/ChordApp.tsx", "orchestration (mode unique)"), ("src/components/ChordInput.tsx", "saisie texte"), ("src/components/LiveSettingsBar.tsx", "réglages musicaux"), ("src/lib/structureFormat.ts", "reorganizeStructure + MAX_CHORDS_PER_LINE")],
             "server": [("src/main.rs", "routes /play /config /stop")], "tests": [("src/lib/structureFormat.test.ts", "réorganisation / recoupe 8 accords")]},
            {"label": "Vue DAW — l'application (mode unique)", "note": "Depuis la fusion, l'application n'a plus qu'UN mode : la vue DAW. Le « Live » est devenu une vue : panneau supérieur à DEUX vues 🎹 Piano (reco → piste ou grille) / 🎚 Mixer. Rendu WAV silencieux (Web Audio) + pistes, piano rolls, mixage. Barre de transport STICKY : la rangée ▶ Play/■ Stop reste collée en haut de l'écran au scroll (les réglages du dessous défilent) — Play toujours accessible en manipulant les pistes.",
             "files": [("src/components/DawView.tsx", "vue DAW complète + 2 vues du panneau + transport sticky"), ("src/lib/browserSynth.ts", "lecture WAV"), ("src/components/ChordApp.tsx", "pré-remplissage seed (plus de setNavigMode)")],
             "server": [("src/render.rs", "rendu WAV hors-ligne"), ("src/main.rs", "routes /navig-*")], "tests": [("src/components/DawView.fusion.test.tsx", "modes/vues : onglets, insertion grille/piste")]},
            {"label": "Mode PostProd — bounce + édition audio", "note": "Bounce multitrack → session d'édition audio (clips, faders, coupes).",
             "files": [("src/components/PostProdView.tsx", "éditeur multipiste"), ("src/lib/postProdEngine.ts", "moteur d'édition"), ("src/lib/postProdTypes.ts", "types session/pistes")],
             "server": [("src/render.rs", "POST /render-tracks")], "tests": [("src/lib/postProdTypes.test.ts", "types + helpers")]},
            {"label": "LivePiano 88 touches cliquable", "note": "A0→C8, multi-touches, envoi note-on/off via file FIFO (ordre garanti).",
             "files": [("src/components/LivePiano.tsx", "rendu + interactions"), ("src/lib/livePiano.ts", "mapping touches/notes"), ("src/lib/pianoNote.ts", "file FIFO d'envoi")],
             "server": [("src/live_input.rs", "réception des notes")], "tests": [("src/lib/livePiano.test.ts", "mapping"), ("src/lib/pianoNote.test.ts", "FIFO")]},
            {"label": "Badge 🎛️ son Roland (3 sources)", "note": "Badge cliquable sur le panneau : thru / Surge XT / FluidSynth, avec ⏳ et ⚠️.",
             "files": [("src/components/LiveSettingsBar.tsx", "badge + état"), ("src/components/InstrumentPicker.tsx", "sélecteur complet"), ("src/lib/liveInstrument.ts", "état persisté + API")],
             "server": [("src/live_instrument.rs", "moteur live (thru/vst3/fluid)")], "tests": [("src/lib/liveInstrument.test.ts", "état + API")]},
            {"label": "Panneaux, statut, mode tactile", "note": "Panneaux rétractables (contenu monté), barre de statut, inhibition contextmenu/zoom tactile.",
             "files": [("src/components/CollapsiblePanel.tsx", "panneau rétractable"), ("src/components/ChordApp.tsx", "status + onContextMenu")],
             "server": [], "tests": [("src/components/CollapsiblePanel.test.tsx", "monté/replié")]},
            {"label": "HelpModal : doc + lecture vocale", "note": "Documentation utilisateur recherchable, lue à voix haute par Piper (proxy serveur).",
             "files": [("src/components/HelpModal.tsx", "doc + filterSections")],
             "server": [("src/main.rs", "POST /tts → Piper")], "tests": [("src/components/HelpModal.test.tsx", "rendu + recherche")]},
            {"label": "🎛️ Panneau variabilité reggae (onglets)", "note": "Densité / couleur du jeu reggae (défauts = comportement historique) : Structure / Charley / Ornements / Motifs / Basse en ONGLETS, presets (Sobre/Historique/Varié/Max), jauge avec repère de la valeur historique, reset par réglage.",
             "files": [("src/components/ReggaeVarsPanel.tsx", "panneau (onglets + sliders)"), ("src/lib/reggaeVars.ts", "champs / presets / défauts")],
             "server": [("src/reggae.rs", "ReggaeVars + GET /reggae-vars")],
             "tests": [("src/components/ReggaeVarsPanel.test.tsx", "rendu / onglets / presets / reset")]},
            {"label": "🪟 Modal « accord en lecture » (déplaçable)", "note": "Cercle translucide affichant l'accord joué (et le suivant). Rendu UNE SEULE FOIS (doublon corrigé) ; DÉPLAÇABLE à la souris (glisser ; double-clic = recentrer ; ✕ masque sans arrêter la lecture).",
             "files": [("src/components/ChordNowModal.tsx", "cercle + glisser")],
             "server": [], "tests": [("src/components/ChordNowModal.test.tsx", "rendu + masquage")]},
        ],
    },
    {
        "key": "saisie", "x": 570, "y": 40, "w": 500, "h": 330,
        "color": "#0891b2", "bg": "#ecfeff", "border": "#a5f3fc", "icon": "🎼",
        "title": "Saisie & Reconnaissance",
        "features": [
            {"label": "Grille texte : durées + silences", "note": "Format « temps:chiffrage » (4/2/1/8/16), silences 4:_ — parseur pur et testé.",
             "files": [("src/components/ChordInput.tsx", "champ de saisie"), ("src/types/chord.ts", "parseGrille + types")],
             "server": [], "tests": [("src/lib/chordParse.test.ts", "parseur")]},
            {"label": "Analyse automatique (600 ms)", "note": "Re-parse debouncé à chaque frappe, plus de bouton Analyser.",
             "files": [("src/components/ChordApp.tsx", "useEffect analyse auto")], "server": [], "tests": []},
            {"label": "Reco d'accords MIDI temps réel", "note": "Notes tenues du Roland → accord reconnu (ordre d'appui conservé), affiché en très gros.",
             "files": [("src/lib/chordRecognition.ts", "reconnaissance"), ("src/components/PianoLivePanel.tsx", "affichage + insertion")],
             "server": [("src/live_input.rs", "notes tenues /live-input")], "tests": [("src/lib/chordRecognition.test.ts", "reco")]},
            {"label": "Auto-insertion par timer", "note": "Timer 1-5 s : le dernier accord entendu s'insère tout seul (suspendu pendant la lecture).",
             "files": [("src/components/PianoLivePanel.tsx", "timer d'auto-insertion")], "server": [], "tests": [("src/components/PianoLivePanel.test.tsx", "timer fake")]},
            {"label": "Modals accord (lecture / détail)", "note": "Modal circulaire en lecture + modal d'édition détaillée de l'accord.",
             "files": [("src/components/ChordNowModal.tsx", "accord en lecture"), ("src/components/ChordDetailModal.tsx", "édition")],
             "server": [], "tests": [("src/components/ChordNowModal.test.tsx", "rendu")]},
            {"label": "Grille en capsules groupées (vue 🎹 Piano)", "note": "Capsules côte à côte groupées par les balises (<Couplet>, <Refrain>…) : une couleur PAR groupe (même deux couplets), contour blanc au survol, sections identiques consécutives COMPACTÉES en « ×N » (contenu affiché une fois, badge ×N — longueur du morceau inchangée, PDF idem). LARGEUR proportionnelle à la durée (base = 4 temps ; 2 temps = moitié ; 1:Cm7x4 = 4×) — le rythme se lit à la largeur ; accords IDENTIQUES consécutifs FUSIONNÉS en une capsule (info unique, largeur totalisée). Clic = modal qui joue la capsule ENTIÈRE (durée totale), ✕ = supprime le run entier, drag & drop du run dans SON groupe (ailleurs refusé). L'édition réécrit le champ d'édition SANS perdre les balises ni les lignes (structure préservée).",
             "files": [("src/components/ChordGrid.tsx", "capsules + groupes + hover blanc"), ("src/types/chord.ts", "grilleGroups (blocs par balise)"), ("src/lib/grilleInput.ts", "structuredInputFromChords (reconstruction structurée)"), ("src/lib/chordCapsule.ts", "police du chiffrage + durée compacte"), ("src/lib/grilleSections.ts", "couleurs de rubriques"), ("src/components/ChordApp.tsx", "rebuild structuré (drag/suppression/édition)")],
             "server": [], "tests": [("src/lib/grilleInput.test.ts", "reconstruction structurée"), ("src/components/ChordGrid.test.tsx", "capsules/groupes/drop/hooks"), ("src/lib/chordCapsule.test.ts", "police + durée")]},
            {"label": "Autocomplétion du chiffrage", "note": "Suggestions basées sur le dernier accord tapé (harmonie voisine).",
             "files": [("src/lib/autocomplete.ts", "suggestions"), ("src/components/ChordInput.tsx", "affichage")],
             "server": [], "tests": [("src/lib/autocomplete.test.ts", "suggestions")]},
            {"label": "🪄 Réorganiser la structure (max 8 accords/ligne)", "note": "Reformate le champ « Accords & structure » pour la lisibilité : indentation selon les balises, fermeture explicite des plages ouvertes, et recoupe les lignes d'accords à 8 accords maximum par ligne (règle 14/09/2026) — même indentation, ordre préservé ; lignes de texte et paroles ** jamais touchées. Idempotent.",
             "files": [("src/lib/structureFormat.ts", "reorganizeStructure + MAX_CHORDS_PER_LINE"), ("src/components/DawView.tsx", "bouton 🪄 (panneau 📝 Accords & structure)")],
             "server": [], "tests": [("src/lib/structureFormat.test.ts", "indentation + recoupe 8 accords + idempotence")]},
            {"label": "🔗 Citations de sections (`<Couplet/>`)", "note": "Une balise écrite SEULE (`<Couplet/>` ou `<Couplet></Couplet>` sur une ligne) reprend le contenu de sa DÉFINITION (1re occurrence avec des accords) — plus de copier/coller de la paire de balises. L'expansion est faite à la LECTURE de la grille : modifier la définition met à jour TOUTES les citations (capsules, lecture, export, PDF). `collapseDuplicateSections` rétablit la forme citée après une édition (une citation modifiée est écrite en clair).",
             "files": [("src/lib/sectionRefs.ts", "expansion + collapseDuplicateSections"), ("src/types/chord.ts", "parseGrille + grilleGroups"), ("src/lib/grilleInput.ts", "inputSegments (indices alignés)")],
             "server": [], "tests": [("src/lib/sectionRefs.test.ts", "expansion / collapsage"), ("src/lib/grilleInput.test.ts", "segmentation + citations")]},
            {"label": "🎹 Annotations de structure & `** GIMIC`", "note": "Annotations `** …` agissant sur LEUR mesure (FILL, BREAK, DRUMS ONLY, BUILD, DROP, SHOT, RIFF, STAB, SOLO, VAMP…) + figure de piano `** GIMIC` / `<GIMIC>` calée sur l'accord contextuel (positions en fractions de mesure, hauteurs transposées ; plusieurs figures et octaves variées via le slider « Figures de GIMIC »).",
             "files": [("src/types/chord.ts", "parse des balises + annotations"), ("src/lib/reggaeVars.ts", "variété GIMIC")],
             "server": [("src/render.rs", "annot_kind + struct_flags + figure GIMIC"), ("src/reggae.rs", "variété (GIMIC/charley/ornements)")],
             "tests": [("src/lib/chordParse.test.ts", "balises + annotations")]},
            {"label": "🏷️ Balises & annotations locales (styles, mutes, isolations)", "note": "Annotations de PLAGE (`<TAG>…</TAG>`) ou ponctuelles (`** TAG`), parseur combinatoire (ordre libre, synonymes) : styles locaux `<REGGAE>`/`<JAZZ>`/`<SALSA>` ± `DRUMS`/`BASSE` (suffixe T/B), mutes par instrument (`CUT LEAD`…), réactivations (`LEAD ON`…), isolations (`BASS ONLY`, `NAPPES ONLY`… avec création de la piste), `DRUMS ONLY` strictement batterie, transposition locale (`** Transpo +4`, hors drums) et dynamique globale (`DOUX`, `FORT`, `CRESC`, `DIM`…).",
             "files": [("src/types/chord.ts", "isAnnotationWord (vocabulaire)"), ("src/lib/styleTags.ts", "styles locaux T/B + isolations + pistes"), ("src/lib/annotations.ts", "catalogue /annotations"), ("src/components/ChordInput.tsx", "saisie + suggestions")],
             "server": [("src/render.rs", "annotations_catalog + StructFlags + appliquer_sections/transpositions/dynamique"), ("src/salsa.rs", "SalsaVars"), ("src/jazz.rs", "JazzVars")],
             "tests": [("src/lib/chordParse.test.ts", "vocabulaire + plages"), ("src/lib/styleTags.test.ts", "styles/isolations/pistes"), ("src/render.rs", "génération par style, mute/ON, transpo, dynamique", "BE")]},
            {"label": "⌨️ Autocomplétion & validation des balises", "note": "Taper `<` ou `**` propose les annotations du catalogue moteur (balises ouvrantes/fermantes, multi-mots `<DRUMS ONLY>`, `** FILL`, valeurs `<TRANSPO +4>`), avec navigation ↑↓ et validation Tab/Entrée. La validation en direct signale une balise non fermée ou une fermante inattendue.",
             "files": [("src/components/ChordInput.tsx", "détection brouillon <… / **…"), ("src/lib/autocomplete.ts", "getTagSuggestions / getPointAnnotationSuggestions / validateTags"), ("src/lib/annotations.ts", "catalogue moteur")],
             "server": [("src/main.rs", "GET /annotations")],
             "tests": [("src/lib/autocomplete.test.ts", "suggestions multi-mots + validation"), ("src/lib/chordParse.test.ts", "reconnaissance des tags")]},
        ],
    },
    {
        "key": "pianoroll", "x": 1100, "y": 40, "w": 500, "h": 330,
        "color": "#16a34a", "bg": "#f0fdf4", "border": "#bbf7d0", "icon": "🎹",
        "title": "Piano Roll & Pistes",
        "features": [
            {"label": "Piano roll intégré + modal ⛶", "note": "Éditeur de notes par piste, modal plein écran avec fit-to-height.",
             "files": [("src/components/PianoRoll.tsx", "éditeur"), ("src/lib/pianoRollCoords.ts", "conversion temps/pixels")],
             "server": [], "tests": [("src/lib/pianoRollCoords.test.ts", "coordonnées")]},
            {"label": "Édition complète (snap, quantiser…)", "note": "Dessin, sélection, snap 1/32→1/1 + triolets, quantiser, undo/redo, drag multi-notes sans quantization.",
             "files": [("src/lib/pianoRollEngine.ts", "moteur d'édition pur"), ("src/components/PianoRoll.tsx", "UI")],
             "server": [], "tests": [("src/lib/pianoRollEngine.test.ts", "édition + drag")]},
            {"label": "Copier / coller inter-pistes", "note": "Presse-papiers global, collage miroir aux mêmes emplacements, fusion annulable.",
             "files": [("src/lib/projectClipboard.ts", "presse-papiers")], "server": [],
             "tests": [("src/lib/projectClipboard.test.ts", "copier/coller")]},
            {"label": "REC MIDI + play-along", "note": "Enregistrement horodaté du clavier (décompte 4 temps, autres pistes en accompagnement).",
             "files": [("src/lib/recMidi.ts", "session REC"), ("src/components/ChordApp.tsx", "playMidiAll")],
             "server": [("src/live_input.rs", "RecSession horodatée"), ("src/main.rs", "/rec-midi /navig-play-midi")],
             "tests": [("src/lib/recMidi.test.ts", "logique REC")]},
            {"label": "Pistes dynamiques", "note": "Ajout instrument/drums, suppression confirmée, réordonnancement drag & drop (MIDI ET audio), canaux 1-15.",
             "files": [("src/components/ChordApp.tsx", "addTrack/removeTrack/reorder"), ("src/lib/trackChannels.ts", "nextChannel")],
             "server": [], "tests": [("src/lib/trackChannels.test.ts", "choix du canal")]},
            {"label": "Pistes audio réordonnables", "note": "Drag & drop du nom d'une piste audio (panneau des pistes) pour la déplacer au-dessus/en dessous d'une autre — comme les pistes MIDI ; ordre partagé (panneau, lanes, mixeur), geste annulable (Ctrl+Z).",
             "files": [("src/components/DawView.tsx", "reorderAudioTracks + dragAudioIdx"), ("src/lib/grilleInput.ts", "moveChord (générique)")],
             "server": [], "tests": [("src/lib/grilleInput.test.ts", "moveChord appliqué aux pistes audio")]},
            {"label": "Mixeur (MUTE, faders, effets, transposition)", "note": "Table de mixage : fader-vumètre, effets reverb/chorus/delay/drive par piste, et TRANSPOSITION GLOBALE de la piste (potentiomètre Transpo, −36..+36 demi-tons, pistes mélodiques uniquement, appliquée à la sortie du générateur — le Piano Roll SUIT la transposition, les notes se déplacent verticalement).",
             "files": [("src/components/DawView.tsx", "table de mixage + knob Transpo"), ("src/lib/audioEngine.ts", "application effets + transpose au payload"), ("src/lib/transpose.ts", "shiftNotes (décalage des notes du Piano Roll)")],
             "server": [("src/render.rs", "apply_transpose à la sortie de generate_notes")], "tests": [("src/lib/transpose.test.ts", "shiftNotes (clamp, delta 0)"), ("src/components/DawView.mixerChannel.test.tsx", "knob Transpo (présence, drag, bornes)")]},
            {"label": "Instruments par piste (SFZ/VST3/SF2)", "note": "Drag & drop d'un instrument sur une piste → utilisé au rendu WAV (SFZ, Surge, SoundFonts).",
             "files": [("src/lib/browserSynth.ts", "deriveRenderEngine + RenderInstrument"), ("src/components/InstrumentPicker.tsx", "sélecteur")],
             "server": [("src/engine.rs", "moteurs de rendu sfz/vst3/sf2")], "tests": [("src/lib/renderInstruments.test.ts", "dérivation moteur")]},
        ],
    },
    {
        "key": "lecture", "x": 40, "y": 430, "w": 500, "h": 330,
        "color": "#16a34a", "bg": "#f0fdf4", "border": "#bbf7d0", "icon": "🔊",
        "title": "Lecture & Audio",
        "features": [
            {"label": "Lecture MIDI temps réel", "note": "Séquence d'accords → MIDI FluidSynth/Roland, highlight synchronisé.",
             "files": [("src/lib/audioEngine.ts", "playGrille + highlight")],
             "server": [("src/main.rs", "POST /play"), ("src/midi.rs", "sortie MIDI")], "tests": []},
            {"label": "Lecture WAV : Web Audio", "note": "Rendu complet puis lecture par le navigateur, boucle sample synchronisée.",
             "files": [("src/lib/browserSynth.ts", "playBufferFrom/loopBufferFor")],
             "server": [("src/render.rs", "rendu WAV")], "tests": [("src/lib/sampleLoop.test.ts", "recadrage")]},
            {"label": "Play-along MIDI (toutes pistes)", "note": "Envoi de toutes les pistes sur le port choisi (Roland), exclut la piste en REC.",
             "files": [("src/components/ChordApp.tsx", "playMidiAll + excludeChannel"), ("src/lib/backendRequests.ts", "tracksToApi")],
             "server": [("src/main.rs", "/navig-play-midi /navig-stop-midi")], "tests": [("src/lib/backendRequests.test.ts", "mapping API")]},
            {"label": "Walking bass enrichi", "note": "Ligne diatonique : tonalité détectée (24 gammes), tierce/septième sous la fondamentale, runs xN.",
             "files": [],
             "server": [("src/walking.rs", "generate_walking_line + detect_key"), ("src/render.rs", "génération des notes"), ("src/midi.rs", "play_seq")],
             "tests": []},
            {"label": "6 patterns batterie + pompe", "note": "Rock/pop/funk… + pompe skank (contretemps 8e) + accent 2&4.",
             "files": [("src/lib/audioEngine.ts", "setPattern")],
             "server": [("src/patterns.rs", "patterns batterie")], "tests": []},
            {"label": "432 Hz, volume, repeat [L, R[", "note": "Accordage 432 Hz (RPN Channel Fine Tuning injecté au rendu FluidSynth — lecture et exports), master volume, boucle [L, R[ (locators) avec buffer tronqué à R.",
             "files": [("src/lib/audioEngine.ts", "set432Hz/setVolume"), ("src/components/LoopControl.tsx", "locators"), ("src/lib/browserSynth.ts", "_rebuildLoopBuffer")],
             "server": [("src/midi.rs", "boucle serveur start/end")], "tests": []},
            {"label": "Métronome + extraction + MP3", "note": "Clic paramétrable (sortie dédiée), extraction WAV, export de section [L,R[ en MP3 320 kbit/s.",
             "files": [("src/components/ClickControl.tsx", "clic"), ("src/lib/clickPrefs.ts", "préférences"), ("src/lib/wavToMp3.ts", "conversion lamejs")],
             "server": [("src/click.rs", "métronome serveur")], "tests": [("src/lib/wavToMp3.test.ts", "sanitisation + conversion"), ("src/lib/clickPrefs.test.ts", "préférences")]},
        ],
    },
    {
        "key": "pads", "x": 1100, "y": 430, "w": 500, "h": 330,
        "color": "#ea580c", "bg": "#fff7ed", "border": "#fed7aa", "icon": "🥁",
        "title": "Samples, Pads & MPE",
        "features": [
            {"label": "Boucle sample recadrée sur la mesure", "note": "Période forcée à un multiple exact de la mesure, offset mémorisé par sample, mixé à l'extraction.",
             "files": [("src/lib/sampleLoop.ts", "recadrage"), ("src/lib/sampleOffsets.ts", "offsets persistés"), ("src/lib/browserSynth.ts", "setSampleLoop")],
             "server": [], "tests": [("src/lib/sampleLoop.test.ts", "recadrage"), ("src/lib/sampleOffsets.test.ts", "persistance")]},
            {"label": "64 pads Push (import, loop, tempo)", "note": "8×8 pads échantillonnés : import avec tempo détecté, retrigger, loop, métronome quantifié.",
             "files": [("src/components/mpe/PushPadGrid.tsx", "grille + lecteur PadPlayer"), ("src/lib/padBank.ts", "banque pure")],
             "server": [("src/main.rs", "routes /pad-*"), ("src/samples.rs", "stockage des samples")],
             "tests": [("src/lib/padBank.test.ts", "banque")]},
            {"label": "Modes 🔀 Mix / ① Single + 👥 groupes", "note": "Mix = empilement ; Single = coupe les autres ; groupes synchronisés au battement.",
             "files": [("src/components/mpe/PushPadGrid.tsx", "gameMode + setPadGroup"), ("src/lib/padBank.ts", "swapPadSlots")],
             "server": [], "tests": [("src/lib/padBank.test.ts", "swap + groupes")]},
            {"label": "ROLI RISE 2 — 25 keywaves", "note": "Touches pleine/½ hauteur, pose multi-doigts juste, bend par translation, vibrato horizontal.",
             "files": [("src/components/mpe/Rise2Keywaves.tsx", "rendu + gestes"), ("src/lib/mpe/gestures.ts", "mapping pur")],
             "server": [], "tests": [("src/lib/mpe/gestures.test.ts", "mapping"), ("src/components/mpe/Rise2Keywaves.test.tsx", "gestes")]},
            {"label": "Seaboard strip tactile", "note": "X = bend, Y = timbre CC74, molette = pression ; retour auto au centre ou maintien.",
             "files": [("src/components/mpe/MpeStrip.tsx", "strip"), ("src/components/mpe/ExpressionFrame.tsx", "cadre commun")],
             "server": [], "tests": [("src/components/mpe/MpeStrip.test.tsx", "gestes pointer")]},
            {"label": "Expression MPE (range, LFO, cible)", "note": "Range ±2..48 (RPN 0), LFO vibrato sin/tri/carré, cible Auto/Roland/PC, REC horodaté.",
             "files": [("src/components/mpe/ExpressionFrame.tsx", "contrôles"), ("src/lib/mpe/api.ts", "appels /mpe"), ("src/lib/mpe/types.ts", "état MPE")],
             "server": [("src/mpe.rs", "injection MIDI en direct")], "tests": [("src/components/mpe/ExpressionFrame.test.tsx", "contrôles + reset")]},
            {"label": "🥁 Kit de batterie perso (multi-kit PAR PISTE)", "note": "Importe TES échantillons (wav/mp3/ogg/flac/m4a/aiff), mappe-les sur les pads MIDI (table GM), règle gain/pan/accordage/boucle/choke/vélocité/départ/reverse (éditeur visuel du pad). Pendant la lecture, la batterie est jouée par le NAVIGATEUR (Web Audio, même horloge que la lecture, respecte le mixeur) ; le kit est aussi MIXÉ aux exports (section/bounce). Stockage serveur + diagnostic à l'écran. MULTI-KIT : un kit PAR piste de percussion (sélecteur + bouton 🥁 dans le Mixer, éditeur qui édite la PISTE ciblée) ; ➕ Nouveau (vierge) / 📑 Dupliquer (copie serveur mapping + échantillons) ; migration de l'ancien kit global vers chaque piste.",
             "files": [("src/components/DrumKitEditor.tsx", "éditeur de kit"), ("src/lib/drumKit.ts", "modèle + défauts"), ("src/lib/kitPlayback.ts", "lecture par le ticker du playhead"), ("src/lib/drumSampler.ts", "sampler Web Audio"), ("src/lib/drumKitApi.ts", "API serveur"), ("src/components/PadWaveform.tsx", "waveform du pad")],
             "server": [("src/kits.rs", "stockage des kits + samples"), ("src/main.rs", "routes /kits /kit/* — rendu avec le kit")],
             "tests": [("src/lib/drumKit.test.ts", "modèle"), ("src/lib/kitPlayback.test.ts", "playback"), ("src/components/DrumKitEditor.test.tsx", "éditeur")]},
        ],
    },
    {
        "key": "sauvegarde", "x": 40, "y": 820, "w": 500, "h": 320,
        "color": "#d97706", "bg": "#fffbeb", "border": "#fde68a", "icon": "💾",
        "title": "Sauvegarde & Sessions",
        "features": [
            {"label": "Autosave localStorage fiable", "note": "Debounce 800 ms + flush beforeunload du DERNIER état (ref mis à jour immédiatement).",
             "files": [("src/components/ChordApp.tsx", "effet autosave + beforeunload"), ("src/lib/grilleDoc.ts", "buildGrilleDoc/parseAutosave")],
             "server": [], "tests": [("src/lib/grilleDoc.test.ts", "round-trip autosave")]},
            {"label": "🎛 Presets de session (kit + instruments + FX)", "note": "Mémorise la SESSION — kit de batterie PAR PISTE, instruments de rendu (SFZ/VST3/SF2), pattern, groove, walking, signature, variabilité reggae, FX et volumes — et la réapplique au projet courant (bouton Appliquer). Presets d'usine (Reggae Cool / Jazz Trio / Rock) + « Enregistrer la session courante » sous un nom ; stockage serveur JSON dans ~/ChordZIC/presets/. La grille et les notes ne sont JAMAIS touchées et les pistes absentes du preset sont conservées (fusion par canal).",
             "files": [("src/components/SessionPresetModal.tsx", "modale (liste, Appliquer, enregistrer, supprimer)"), ("src/lib/sessionPreset.ts", "modèle pur + fusion des pistes + presets d'usine"), ("src/lib/presetApi.ts", "API /presets"), ("src/components/ChordApp.tsx", "applySessionPreset + branchements"), ("src/components/DawView.tsx", "bouton 🎛")],
             "server": [("src/presets.rs", "GET /presets + GET/POST/DELETE /presets/<nom> (fichiers ~/ChordZIC/presets/)")],
             "tests": [("src/lib/sessionPreset.test.ts", "modèle / fusion / presets d'usine"), ("src/components/SessionPresetModal.test.tsx", "modale (appliquer, enregistrer, suppression confirmée)"), ("src/presets.rs", "5 tests : sanitize, path traversal, cycle CRUD, body invalide, dossier absent", "BE")]},
            {"label": "🎼 Export MIDI (multi-pistes / par piste)", "note": "Exporte l'arrangement en .mid : SMF FORMAT 1 multi-pistes (une piste nommée par piste du projet, tempo + signature en piste conducteur, programme et volume par piste, percussions sur le canal 9) ou une piste seule (format 0). Même seed de session que la lecture ; option « inclure les pistes muettes ». Le WAV, lui, utilise un format 0 interne.",
             "files": [("src/components/MidiExportModal.tsx", "modale (multi-pistes + une piste)"), ("src/lib/midiExport.ts", "nommage de fichier + appel /export-midi"), ("src/lib/backendRequests.ts", "libellés de pistes transmis (label)"), ("src/components/DawView.tsx", "bouton 🎼")],
             "server": [("src/midi_export.rs", "build_export_tracks + smf_format1/smf_single"), ("src/main.rs", "POST /export-midi")],
             "tests": [("src/lib/midiExport.test.ts", "nommage + appel + erreurs"), ("src/components/MidiExportModal.test.tsx", "modale (liste, mute, par piste)"), ("src/midi_export.rs", "10 tests : regroupement par piste, mute, orphelins, format 1, ticks, format 0, canal 9, nommage", "BE")]},
            {"label": "🎧 Export4Musicians (MP3 sans une piste)", "note": "Modale de choix MULTIPLE : cocher une ou plusieurs pistes produit UN MP3 par piste — le morceau SANS cette piste — nommé <morceau>_<tempo>_<piste>_LESS.mp3, pour qu'un musicien travaille sa partie en accompagnement (ex. le bassiste sans la basse). Chaque fichier s'ouvre par 2 MESURES DE DÉCOMPTE (métronome, charley ou aucun — au choix) pour que le morceau n'entre pas pile sur le premier temps à l'écoute. Le mix correspond à ce qu'on entend (tempo, groove, instruments, kits, 432 Hz, ext. 9e/6e, pistes audio, boucle sample), sans la piste cochée et sans le clic métronome ; pistes MIDI comme pistes audio. Export séquentiel et NON bloquant (rendu serveur par piste, mix Web Audio hors-ligne, encodage MP3 par tranches) : la modale peut être fermée, l'application reste fluide.",
             "files": [("src/components/Export4MusiciansModal.tsx", "modale (liste + choix multiple + avancement)"), ("src/lib/export4musicians.ts", "helpers purs (liste, sélection, mutes, nommage)"), ("src/lib/wavToMp3.ts", "encodage non bloquant (yieldEvery/onProgress)"), ("src/lib/browserSynth.ts", "mixForExport + prependCountIn (décompte métronome/charley)"), ("src/lib/countIn.ts", "plan du décompte (pur)"), ("src/components/DawView.tsx", "bouton 🎧 Export4Musicians"), ("src/components/ChordApp.tsx", "export séquentiel (un MP3 par piste)")],
             "server": [("src/routes/render.rs", "POST /render-wav (mute de la piste cochée)")],
             "tests": [("src/lib/export4musicians.test.ts", "liste, sélection, mutes, nommage"), ("src/components/Export4MusiciansModal.test.tsx", "modale (cases, maître, export, avancement)"), ("src/lib/wavToMp3.test.ts", "encodage par tranches")]},
            {"label": "🎼 Tonalité → générateur (RIFF & break diatoniques)", "note": "La tonalité détectée par l'assistant d'harmonie part au serveur (`tonality: { tonic, minor }` → `RenderCfg.tonality`) : le MOTIF DE RIFF puise dans les degrés de la gamme (deux jeux de cellules majeures/mineures) au lieu des seules notes de l'accord, et chaque mesure de BREAK reçoit une APPROCHE DIATONIQUE sur son dernier demi-temps, menant à l'accord qui suit. Sans tonalité : comportement historique (aucune régression).",
             "files": [("src/lib/harmony.ts", "tonalityPayload (envoi au serveur)"), ("src/lib/audioEngine.ts", "setTonality + champ dans tous les payloads"), ("src/components/ChordApp.tsx", "synchro moteur + corps de requêtes")],
             "server": [("src/render.rs", "Tonality (gammes, step_below) + riff_pool/riff_cell_ton + approche de BREAK après le filtre final"), ("src/main.rs", "champ tonality du PlayReq → RenderCfg")],
             "tests": [("src/lib/harmony.test.ts", "tonalityPayload"), ("src/render.rs", "4 tests : gammes/approche, réserve du riff, riff diatonique, approche de BREAK", "BE")]},
            {"label": "🎼 Assistant d'harmonie (tonalité + suites probables)", "note": "Analyse les accords de la grille (notes + DURÉES) pour donner la tonalité probable (24 gammes : majeur/mineur, armure dièses/bémols, bonus de tonique/dominante/sous-dominante) puis propose les 3 accords suivants les plus probables, avec leur degré et leur raison (transitions I→IV/V/vi, V→I, ii→V, cadences, emprunts bVII/iv). Le clic insère l'accord au curseur. 100 % local, aucune requête ; la tonalité alimente AUSSI le générateur de figures (voir feature dédiée).",
             "files": [("src/lib/harmony.ts", "detectKey + suggestNext (fonctions pures)"), ("src/components/HarmonyAssistant.tsx", "panneau (tonalité + propositions cliquables)"), ("src/components/DawView.tsx", "branchement sous le champ d'édition")],
             "server": [],
             "tests": [("src/lib/harmony.test.ts", "21 tests : hauteurs, armures, détection majeure/mineure, durées, degrés, suites, emprunts"), ("src/components/HarmonyAssistant.test.tsx", "6 tests : rendu, tonalité, insertion, infobulles, limite")]},
            {"label": "Save / Load serveur (JSON v3)", "note": "Documents complets (~/ChordZIC/grilles) : pistes, notes, réglages, volume, locators, sample loop.",
             "files": [("src/components/SaveLoadModal.tsx", "modals"), ("src/components/ChordApp.tsx", "handleSave/handleLoad")],
             "server": [("src/grilles.rs", "save_grille + fichiers JSON")], "tests": [("src/components/SaveLoadModal.test.tsx", "modals")]},
            {"label": "Liste légère + GET complet", "note": "GET /grilles = métadonnées ; le contenu complet est chargé au clic (GET /grilles/:name).",
             "files": [("src/components/ChordApp.tsx", "refreshGrilles + handleLoad")],
             "server": [("src/grilles.rs", "list_grilles (léger) + get_grille (complet)")], "tests": []},
            {"label": "Save pré-rempli + écrasement confirmé", "note": "Nom du projet pré-rempli (« sansTitre »), confirmation si le nom sanitisé existe (autre grille).",
             "files": [("src/components/SaveLoadModal.tsx", "initialName + pendingOverwrite"), ("src/lib/grilleDoc.ts", "sanitizeGrilleName")],
             "server": [], "tests": [("src/components/SaveLoadModal.test.tsx", "pré-remplissage + écrasement")]},
            {"label": "Suppression de grille confirmée", "note": "Jamais de suppression directe : confirmation dans le LoadModal avant DELETE.",
             "files": [("src/components/SaveLoadModal.tsx", "pendingDelete")],
             "server": [("src/grilles.rs", "delete_grille")], "tests": [("src/components/SaveLoadModal.test.tsx", "suppression")]},
            {"label": "Migration locale → serveur sans perte", "note": "Collisions de noms conservées en local, contenu complet migré, legacy v2 → v3.",
             "files": [("src/lib/grilleDoc.ts", "planMigration + legacyToV3"), ("src/components/ChordApp.tsx", "migrateLocalStorage")],
             "server": [], "tests": [("src/lib/grilleDoc.test.ts", "migration")]},
            {"label": "Export/Import JSON complet", "note": "Projets à grille vide inclus (contenu dans les notes), boucle sample restaurée, anciens formats convertis.",
             "files": [("src/components/ChordApp.tsx", "doExport + handleImport"), ("src/lib/grilleDoc.ts", "parseImportedGrille")],
             "server": [], "tests": [("src/lib/grilleDoc.test.ts", "parseImportedGrille")]},
        ],
    },
    {
        "key": "moteur", "x": 570, "y": 430, "w": 500, "h": 330,
        "color": "#9333ea", "bg": "#faf5ff", "border": "#e9d5ff", "icon": "🎼",
        "title": "Moteur musical (génération)",
        "features": [
            {"label": "🥁 Piste PERCUS automatique", "note": "Une piste de percussions (canal 1, kit drums, vol 80) est générée automatiquement comme la drums reggae : cycle de 8 mesures ternaire/binaire (cabasa, cowbell, bongos, congas, vibraslap, agogo) calqué sur la piste créée à la main dans coolre.json, allégée pendant les FILL/BREAT, humanisée par le seed. Le son sort par le kit drums (le serveur redirige les notes drums ≠ canal 9 vers le canal 9).",
             "files": [("src/components/ChordApp.tsx", "piste Percus par défaut (canal 1, drums)"), ("src/lib/drumKit.ts", "mapping GM du canal 1"), ("src/lib/sessionPreset.ts", "piste Percus dans les presets d'usine")],
             "server": [("src/patterns.rs", "percus_hits : cycle de 8 mesures + variantes par seed"), ("src/render.rs", "génération de la piste percussion + redirection drums→canal 9")],
             "tests": [("src/lib/audioEngine.test.ts", "TOUTES LES PISTES JOUENT (Percus comprise)"), ("src/patterns.rs", "5 tests : socle, variantes, fill/breath", "BE")]},
            {"label": "🎸 Humanisation du RIFF (0-100)", "note": "Le RIFF n'est plus une grille exacte : micro-timing (feel de phrase + dérive par note), dynamique (nuance crescendo/decrescendo + jitter de vélocité), articulation (staccato ↔ tenuto sans chevauchement), respiration (un pas non accentué peut être allégé) et ornements (appoggiature avant un pas accentué). Déterministe (hseed = mix64(host_seed, phrase)) : le Live rejoue exactement le rendu du Navig. Presets Sobre 25 / Historique 70 / Varié 85 / Max 100.",
             "files": [("src/components/ReggaeVarsPanel.tsx", "curseur « Humanisation du RIFF » + presets"), ("src/lib/reggaeVars.ts", "valeurs + persistance"), ("src/lib/browserSynth.ts", "transmission au serveur")],
             "server": [("src/riff.rs", "expand(..., human, seed) : les 5 axes"), ("src/render.rs", "réglage riff_human du RenderCfg")],
             "tests": [("src/lib/reggaeVars.test.ts", "valeurs/presets"), ("src/riff.rs", "2 tests : human=0 = grille exacte / human=70 = micro-timing", "BE")]},
            {"label": "🎶 Extensions diatoniques 9e/6e (commutable)", "note": "Option de la barre de réglages : quand la tonalité est connue, les instruments d'ACCORD (nappes, comping, appuis Lead/Accent, stab) enrichissent leur voicing de la 9e (puis la 6e) DIATONIQUE, placée au-dessus et jamais en doublon d'une note de l'accord. La mélodie, la basse, la pompe et les percussions ne sont jamais enrichies. Persisté avec le projet et appliqué à la lecture, aux aperçus et aux exports.",
             "files": [("src/components/LiveSettingsBar.tsx", "toggle « 🎶 Ext. 9e/6e »"), ("src/lib/audioEngine.ts", "setDiatonicExt + tous les payloads"), ("src/lib/grilleDoc.ts", "persistance (doc v3)")],
             "server": [("src/render.rs", "diatonic_extension() + harmony_voicing()")],
             "tests": [("src/lib/grilleDoc.test.ts", "round-trip du réglage"), ("src/render.rs", "3 tests : extension depuis la fondamentale, hors gamme, non-doublon", "BE")]},
            {"label": "🎹 Voicing regroupé des accords plaqués", "note": "Les accords plaqués (nappes/comping, appuis Lead/Accent, stab, pompe lead) sont recalculés à chaque accord : empilement par degrés tant que l'ambitus tient dans une 9e M, sinon RE-EMPILEMENT COMPACT (renversement), puis translation d'octave pour poser la fondamentale dans la fenêtre G3 → F#4. Le skank reggae garde son registre grave historique (−12) et la basse n'est jamais concernée.",
             "files": [("src/components/ChordApp.tsx", "aucun changement — côté serveur")],
             "server": [("src/render.rs", "voicing_regroupe() + constantes VOICING_ROOT_LOW / VOICING_AMBITUS_MAX")],
             "tests": [("src/render.rs", "3 tests : voicing, suite complète, lead hors reggae", "BE")]},
            {"label": "🎼 Tonalité par section (KeyMap)", "note": "Quand la structure délimite des sections (balises), la tonalité est détectée SECTION PAR SECTION sur les accords réellement joués et une carte des tonalités est construite : chaque générateur (walking bass, basse reggae, RIFF, relance de BREAK) consulte la tonalité EN VIGUEUR à sa mesure. Sans structure : comportement historique.",
             "files": [("src/lib/harmony.ts", "tonalité transmise au moteur")],
             "server": [("src/render.rs", "KeyMap + keymap.at(mes)"), ("src/walking.rs", "detect_key_tonality = source unique"), ("src/host.rs", "relance de BREAK diatonique")],
             "tests": [("src/render.rs", "4 tests : gammes, sections, relance, repli", "BE")]},
            {"label": "🏷️ Catalogue d'annotations servi par le moteur", "note": "Cliquer dans le champ d'édition ouvre la liste EXHAUSTIVE des annotations reconnues par le générateur avec leur effet, servie par GET /annotations (catalogue défini dans le moteur Rust) : le frontend ne recopie rien et une annotation non enregistrée fait échouer un test. Chaque entrée s'insère au curseur sous forme de paire de balises.",
             "files": [("src/components/AnnotationsPanel.tsx", "panneau + insertion au curseur"), ("src/lib/annotations.ts", "appel /annotations")],
             "server": [("src/render.rs", "annotations_catalog + test de complétude"), ("src/main.rs", "GET /annotations")],
             "tests": [("src/lib/annotations.test.ts", "catalogue + insertion"), ("src/render.rs", "catalogue complet (échec si annotation non enregistrée)", "BE")]},
            {"label": "🎺 Générateurs reggae / jazz / salsa", "note": "Trois générateurs dédiés avec variabilité : reggae (one-drop, charley, ghost, fills, variabilité 25 réglages), jazz (ride/comping/pédale, walking automatique sous `<JAZZ>`, 14 réglages) et salsa (batterie/clave 2-3 ou 3-2, tumbao, montuno fidèle au relevé, 16 réglages). Styles locaux par balises, avec groove T/B par instrument.",
             "files": [("src/components/LiveSettingsBar.tsx", "sélecteur Pattern"), ("src/components/ReggaeVarsPanel.tsx", "panneaux de variabilité"), ("src/lib/reggaeVars.ts", "catalogue de style")],
             "server": [("src/reggae.rs", "ReggaeVars"), ("src/jazz.rs", "JazzVars + walking jazz"), ("src/salsa.rs", "SalsaVars + montuno/clave"), ("src/patterns.rs", "patterns drums"), ("src/render.rs", "routage styles/variabilités")],
             "tests": [("src/components/ReggaeVarsPanel.test.tsx", "panneau"), ("src/render.rs", "montuno 8/8, walking jazz, styles locaux", "BE")]},
            {"label": "🎚️ Profils de section (Intro/Couplet/Refrain…)", "note": "Les balises de section influencent les transitions (fill de fin, crash d'attaque) et la DENSITÉ de jeu : profils par type (Intro/Couplet/Refrain/Pont/Final/Transition/Interlude), avec des gains calculés depuis le corpus (section Couplet/Verse comme référence) et réinstallés au démarrage et à chaque `/learn` ; la salsa reste fidèle au relevé.",
             "files": [("src/types/chord.ts", "balises de section"), ("src/components/HelpModal.tsx", "aide intégrée")],
             "server": [("src/render.rs", "SectionKind + profils + appliquer_sections"), ("src/learn.rs", "compute_section_profiles (corpus)")],
             "tests": [("src/render.rs", "profils de section + snapshots", "BE"), ("src/learn.rs", "profils dérivés du corpus", "BE")]},
        ],
    },
    {
        "key": "audio", "x": 570, "y": 820, "w": 500, "h": 320,
        "color": "#0d9488", "bg": "#f0fdfa", "border": "#99f6e4", "icon": "🎙️",
        "title": "Audio, pistes & repères",
        "features": [
            {"label": "🎙️ Pistes audio (REC, blocs éditables, duplication)", "note": "Enregistrement de l'instrument branché (ex. Roland en USB) sur de vraies pistes audio : capture 100 % navigateur (AudioWorklet → WAV 16/24 bits), waveform live, prise AJOUTÉE à l'arrêt ; blocs déplaçables/redimensionnables, ✂️ coupe au playhead, 🧬 duplication (concaténation) et multiduplication au clic droit avec facteur ; réordonnancement des pistes au drag. Barre d'entrée : source, vu-mètre, latence ±5 ms, gain, normalisation.",
             "files": [("src/lib/recordAudio.ts", "capture AudioWorklet → WAV"), ("src/lib/audioClip.ts", "modèle clips/prises (pur)"), ("src/components/AudioClipEditor.tsx", "édition des blocs"), ("src/components/DawView.tsx", "lanes + barre d'entrée"), ("public/recorder-worklet.js", "worklet servi")],
             "server": [("src/main.rs", "POST /audio-upload (256 Mo), GET /audio-files|/audio-file/:name, GET/POST /audio-in-latency")],
             "tests": [("src/lib/audioClip.test.ts", "clips, découpe, duplication"), ("src/lib/recordAudio.test.ts", "encodeur WAV 16/24 bits")]},
            {"label": "🚩 Piste Repères (intervalles nommés)", "note": "Première bande de la timeline, au-dessus de toutes les pistes : intervalles nommés et colorés [début, fin[, déplaçables (bords ou bande entière) avec snap-to-grid, JAMAIS de chevauchement (bornage par les voisins), édition complète (nom, bornes en mesure.temps, couleur, suppression) et création automatique depuis les balises de structure avec une couleur par type de section.",
             "files": [("src/lib/markers.ts", "modèle pur (bornes, couleurs, bornage)"), ("src/components/MarkerTrack.tsx", "bande interactive"), ("src/components/DawView.tsx", "intégration en tête de timeline")],
             "server": [],
             "tests": [("src/lib/markers.test.ts", "32 tests : bornes, couleurs, chevauchements"), ("src/components/MarkerTrack.test.tsx", "12 tests : drag, édition, auto")]},
            {"label": "🔇 SOLO (MIDI + audio indissociés)", "note": "Chaque piste (MIDI et audio) a son M et son S, dans sa lane comme dans le mixeur. Un solo coupe TOUTES les autres pistes MIDI ET audio, est appliqué à la lecture, à la pré-écoute et aux exports WAV/MP3/MIDI (et au bounce PostProd) : on exporte ce qu'on entend. Pistes coupées estompées.",
             "files": [("src/lib/solo.ts", "résolution du solo (pur)"), ("src/components/DawView.tsx", "boutons S dans les lanes et le mixeur"), ("src/lib/audioEngine.ts", "application à la lecture et aux exports")],
             "server": [],
             "tests": [("src/lib/solo.test.ts", "13 tests"), ("src/components/DawView.fusion.test.tsx", "solo dans le mixeur")]},
            {"label": "📌 Transport STICKY + informations persistantes", "note": "La rangée de transport (▶ Play/■ Stop, locators L/R, tempo…) reste COLLÉE en haut de l'écran au scroll : Play reste accessible en manipulant les pistes, et le statut du dernier geste + l'heure de la dernière auto-sauvegarde restent visibles en permanence (ex-en-tête de page).",
             "files": [("src/components/DawView.tsx", "sticky top-2 z-40 + afficheurs déplacés")],
             "server": [],
             "tests": [("src/components/DawView.fusion.test.tsx", "transport sticky / infos")]},
        ],
    },
    {
        "key": "backend", "x": 1100, "y": 820, "w": 500, "h": 320,
        "color": "#dc2626", "bg": "#fef2f2", "border": "#fecaca", "icon": "⚙️",
        "title": "Backend Rust — serveur :4000",
        "features": [
            {"label": "Serveur Axum + frontend embarqué", "note": "Routes HTTP + rust-embed (feature standalone) : le frontend React est dans le binaire.",
             "files": [], "server": [("src/main.rs", "routes + FrontendAssets")],
             "tests": [("src/main.rs", "16 tests API : cycle de vie des grilles, render-wav, section locators", "BE")]},
            {"label": "MIDI out + FluidSynth", "note": "Sortie MIDI (midir), auto-détection du port Roland, FluidSynth pour le son PC.",
             "files": [], "server": [("src/midi.rs", "connexion + envoi")],
             "tests": [("src/midi.rs", "3 tests : apply_tracks (ajout, mute, réactivation)", "BE")]},
            {"label": "Live input (reco, écho, sustain)", "note": "Notes tenues du pianiste, écho MIDI + program change de la piste, pédale de sustain relayée.",
             "files": [], "server": [("src/live_input.rs", "monitor + echo + sustain")],
             "tests": [("src/live_input.rs", "30 tests : ordre d'arrivée, doublures, écho, sustain, program change, RecSession", "BE")]},
            {"label": "Moteur live 3 sources", "note": "thru / Surge XT (thread dédié, callback try_lock) / FluidSynth ; preset à chaud au démarrage.",
             "files": [], "server": [("src/live_instrument.rs", "engine_loop + engine_start")],
             "tests": [("src/live_instrument.rs", "7 tests : scan presets ≥ 600, best-of ⭐, résolution de chemins, SoundFonts", "BE")]},
            {"label": "Rendu WAV multi-moteurs", "note": "FluidSynth, SFZ (Sfizz), VST3 (Surge), SF2 par piste ; normalisation anti-saturation.",
             "files": [], "server": [("src/render.rs", "rendu hors-ligne"), ("src/engine.rs", "moteurs"), ("src/external_render.rs", "rendu périphérique")],
             "tests": [("src/render.rs", "14 tests : ticks SMF, durées, triolets, walking (tests_courtes/triolets)", "BE"),
                       ("src/engine.rs", "8 tests : normalisation anti-saturation, resampling", "BE"),
                       ("src/external_render.rs", "8 tests : plan_events, durées, vélocité minimale", "BE")]},
            {"label": "Samples, métronome, REC MIDI", "note": "Samples uploadés/recadrés, métronome /navig-*, session d'enregistrement horodatée.",
             "files": [], "server": [("src/samples.rs", "échantillons"), ("src/click.rs", "métronome"), ("src/live_input.rs", "RecSession")],
             "tests": [("src/samples.rs", "2 tests : drum_dir, groupement par tempo", "BE"),
                       ("src/click.rs", "4 tests : signatures, accent, timing", "BE")]},
            {"label": "TTS Piper, MPE, grilles", "note": "Proxy /tts vers Piper, routes /mpe (injection MIDI), persistance des grilles.",
             "files": [], "server": [("src/main.rs", "proxy TTS"), ("src/mpe.rs", "état MPE"), ("src/grilles.rs", "save/list/get/delete")],
             "tests": [("src/main.rs", "TTS : serveur Piper factice", "BE"),
                       ("src/mpe.rs", "10 tests : état MPE, reset, is_neutral", "BE"),
                       ("src/grilles.rs", "4 tests : sanitize_name, path traversal, dates, iso_now", "BE")]},
            {"label": "Kits de batterie perso (upload, mapping, rendu)", "note": "Kits personnels : `~/samples/drums/kits/<kit>/` (mapping + échantillons). Les échantillons sont MIXÉS aux rendus WAV (section/bounce) ; réglages par pad (gain, pan, tune, boucle, choke, vélocité, départ, reverse) ; route POST /kit/<nom>/duplicate (copie du dossier) ; `kits` par CANAL dans le rendu (multi-kit).",
             "files": [], "server": [("src/kits.rs", "list/load/save/delete + samples"), ("src/main.rs", "routes /kits /kit/<nom> /kit-file/* — kit dans render-wav")],
             "tests": [("src/kits.rs", "sanitize, chemins, stockage", "BE")]},
        ],
    },
]

CENTER = {
    "x": 570, "y": 430, "w": 500, "h": 330,
    "color": "#7c3aed", "bg": "#f5f3ff", "border": "#ddd6fe", "icon": "🎵",
    "title": "chordZIC V2 — cœur de l'application",
    "sub": "React 19 + TypeScript · Backend Rust (Axum) · FluidSynth / Surge XT / Sfizz",
    "features": [
        "Le pianiste joue (Roland) → reco d'accords → grille → arrangement",
        "Vue unique (le DAW), à deux vues de panneau : 🎹 Piano (accords → piste ou grille), 🎚 Mixer",
        "Clique sur une feature pour voir son implémentation (code, routes, tests)",
    ],
}

# ── Layout auto-ajusté : hauteur de panneau = nb de features ─────────────
from collections import defaultdict as _dd

_ROW_GAP = 52
for _d in DOMAINS:
    _d["h"] = 78 + 30 * len(_d["features"])        # en-tête + 1 ligne par feature
CENTER["h"] = 92 + 30 * len(CENTER["features"])

_rows = _dd(list)
for _d in DOMAINS:
    _rows[_d["y"]].append(_d)

_y = min(_rows)
for _k in sorted(_rows):
    _doms = _rows[_k]
    _hs = [_d["h"] for _d in _doms]
    if CENTER["y"] == _k:
        _hs.append(CENTER["h"])
    _rh = max(_hs)
    for _d in _doms:
        _d["y"] = _y
    if CENTER["y"] == _k:
        CENTER["y"] = _y
    _y += _rh + _ROW_GAP
Hh = _y - _ROW_GAP + 40

# ── Vérification des chemins ────────────────────────────────────────────
missing = []
def check(path, repo):
    full = os.path.join(repo, path)
    if not os.path.exists(full):
        missing.append(f"{path} (dans {repo})")

for dom in DOMAINS:
    for feat in dom["features"]:
        for p, _ in feat.get("files", []): check(p, FE)
        for p, _ in feat.get("server", []): check(p, BE)
        for t in feat.get("tests", []):
            check(t[0], BE if len(t) > 2 and t[2] == "BE" else FE)

if missing:
    print("⚠️ FICHIERS MANQUANTS (liens désactivés) :")
    for m in missing: print("  -", m)
else:
    print("✅ Tous les chemins de code existent")

# ── Rendu SVG ───────────────────────────────────────────────────────────
def render_panel(d):
    x, y, w, h = d["x"], d["y"], d["w"], d["h"]
    out = [f'<g>']
    out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="{d["bg"]}" stroke="{d["color"]}" stroke-width="2"/>')
    title = H.escape(f"{d['icon']} {d['title']}")
    out.append(f'<text x="{x+18}" y="{y+32}" font-size="16" font-weight="700" fill="{d["color"]}">{title}</text>')
    out.append(f'<line x1="{x+14}" y1="{y+46}" x2="{x+w-14}" y2="{y+46}" stroke="{d["border"]}" stroke-width="2"/>')
    ty = y + 74
    for i, f in enumerate(d["features"]):
        fid = f"{d['key']}-{i}"
        out.append(
            f'<text x="{x+18}" y="{ty}" font-size="12" fill="#1f2937" class="feat" '
            f'onclick="showDetail(\'{fid}\')" onmouseover="this.style.fill=\'{d["color"]}\'" '
            f'onmouseout="this.style.fill=\'#1f2937\'" cursor="pointer">'
            f'<tspan font-weight="700" fill="{d["color"]}">▸ </tspan>{H.escape(f["label"])}</text>'
        )
        ty += 30
    out.append('</g>')
    return "\n".join(out)

def render_center(d):
    x, y, w, h = d["x"], d["y"], d["w"], d["h"]
    out = [f'<g>']
    out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="{d["bg"]}" stroke="{d["color"]}" stroke-width="2.5"/>')
    title = H.escape(f"{d['icon']} {d['title']}")
    out.append(f'<text x="{x+18}" y="{y+32}" font-size="17" font-weight="800" fill="{d["color"]}">{title}</text>')
    out.append(f'<line x1="{x+14}" y1="{y+46}" x2="{x+w-14}" y2="{y+46}" stroke="{d["border"]}" stroke-width="2"/>')
    ty = y + 80
    for f in d["features"]:
        out.append(f'<text x="{x+18}" y="{ty}" font-size="12.5" fill="#374151">• {H.escape(f)}</text>')
        ty += 30
    out.append(f'<text x="{x+18}" y="{ty+8}" font-size="12.5" font-weight="600" fill="{d["color"]}">{H.escape(d["sub"])}</text>')
    out.append('</g>')
    return "\n".join(out)

panels = [render_panel(d) for d in DOMAINS] + [render_center(CENTER)]

ccx, ccy = CENTER["x"] + 250, CENTER["y"] + 165
conns = []
for d in DOMAINS:
    conns.append(f'<line x1="{ccx}" y1="{ccy}" x2="{d["x"]+250}" y2="{d["y"]+20}" stroke="#9ca3af" stroke-width="1.5" stroke-dasharray="5,4"/>')

# ── JSON des features pour le panneau de détail ─────────────────────────
def linkify(path, repo):
    full = os.path.join(repo, path)
    if os.path.exists(full):
        if repo == FE:
            href = "../" + path
        else:
            href = "file://" + full
        return {"path": path, "href": href}
    return {"path": path, "href": None}

def linkify_test(t):
    repo = BE if len(t) > 2 and t[2] == "BE" else FE
    item = linkify(t[0], repo)
    item["note"] = t[1] if len(t) > 1 else ""
    return item

feats_json = []
for dom in DOMAINS:
    for i, f in enumerate(dom["features"]):
        feats_json.append({
            "id": f"{dom['key']}-{i}",
            "domain": dom["title"],
            "color": dom["color"],
            "label": f["label"],
            "note": f["note"],
            "files": [linkify(p, FE) | {"note": n} for p, n in f.get("files", [])],
            "server": [linkify(p, BE) | {"note": n} for p, n in f.get("server", [])],
            "tests": [linkify_test(t) for t in f.get("tests", [])],
        })

html = f"""<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8"/>
<title>chordZIC V2 — Carte des fonctionnalités → code</title>
<style>
  body {{ margin: 0; background: #111827; font-family: 'Segoe UI', system-ui, sans-serif; }}
  .wrap {{ max-width: 1680px; margin: 0 auto; padding: 20px; }}
  h1 {{ color: #e5e7eb; font-size: 22px; margin: 8px 0 4px; }}
  .sub {{ color: #9ca3af; font-size: 13px; margin-bottom: 12px; }}
  .legend {{ display: flex; gap: 18px; flex-wrap: wrap; color: #d1d5db; font-size: 12px; margin-bottom: 6px; }}
  .legend span {{ display: inline-flex; align-items: center; gap: 6px; }}
  .sw {{ width: 12px; height: 12px; border-radius: 3px; display: inline-block; }}
  svg {{ background: #0f172a; border-radius: 12px; }}
  .feat {{ user-select: none; }}
  /* Panneau de détail */
  #detail {{ position: fixed; top: 0; right: 0; width: 560px; height: 100vh; background: #1f2937;
             border-left: 3px solid #4b5563; box-shadow: -8px 0 24px rgba(0,0,0,.5);
             transform: translateX(105%); transition: transform .25s ease; z-index: 50; overflow-y: auto; }}
  #detail.open {{ transform: translateX(0); }}
  #detail .inner {{ padding: 22px 24px 40px; }}
  #detail h2 {{ color: #fff; font-size: 17px; margin: 0 0 4px; }}
  #detail .dom {{ font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; margin-bottom: 10px; }}
  #detail .note {{ color: #d1d5db; font-size: 13px; line-height: 1.55; margin: 0 0 18px; }}
  #detail h3 {{ color: #9ca3af; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; margin: 16px 0 8px; }}
  #detail .file {{ background: #111827; border: 1px solid #374151; border-radius: 8px; padding: 8px 12px; margin-bottom: 6px; }}
  #detail .file a {{ color: #60a5fa; font-family: 'Cascadia Code', Consolas, monospace; font-size: 12px; text-decoration: none; }}
  #detail .file a:hover {{ text-decoration: underline; }}
  #detail .file .n {{ color: #9ca3af; font-size: 11px; margin-top: 2px; }}
  #detail .file .miss {{ color: #f87171; font-family: monospace; font-size: 12px; }}
  #close {{ position: sticky; top: 14px; float: right; background: #374151; border: none; color: #e5e7eb;
            width: 30px; height: 30px; border-radius: 8px; font-size: 15px; cursor: pointer; }}
  #close:hover {{ background: #4b5563; }}
  .hint {{ color: #6b7280; font-size: 11.5px; margin-bottom: 10px; }}
</style>
</head>
<body>
<div class="wrap">
  <h1>🗺️ chordZIC V2 — Carte des fonctionnalités → implémentation</h1>
  <div class="sub">Clique sur une feature ▸ pour voir le code qui l'implémente (fichiers, routes backend, tests) · généré le {_gen_date}</div>
  <div class="legend">
    <span><span class="sw" style="background:#9333ea"></span> Moteur musical</span>
    <span><span class="sw" style="background:#0d9488"></span> Audio & repères</span>
    <span><span class="sw" style="background:#2563eb"></span> Interface & modes</span>
    <span><span class="sw" style="background:#0891b2"></span> Saisie / reco</span>
    <span><span class="sw" style="background:#16a34a"></span> Édition & lecture</span>
    <span><span class="sw" style="background:#ea580c"></span> Samples / MPE</span>
    <span><span class="sw" style="background:#d97706"></span> Persistance</span>
    <span><span class="sw" style="background:#dc2626"></span> Backend</span>
  </div>
  <svg viewBox="0 0 {W} {Hh}" width="{W}" height="{Hh}" xmlns="http://www.w3.org/2000/svg">
    {chr(10).join(conns)}
    {chr(10).join(panels)}
  </svg>
</div>

<aside id="detail">
  <div class="inner">
    <button id="close" onclick="closeDetail()">✕</button>
    <div class="dom" id="d-dom"></div>
    <h2 id="d-label"></h2>
    <p class="note" id="d-note"></p>
    <h3>📁 Frontend — implémentation</h3>
    <div id="d-files"></div>
    <h3>⚙️ Backend — routes & moteurs</h3>
    <div id="d-server"></div>
    <h3>🧪 Tests</h3>
    <div id="d-tests"></div>
  </div>
</aside>

<script>
const FEATURES = {json.dumps(feats_json, ensure_ascii=False)};

function fileHtml(item) {{
  if (!item.href) return '<div class="file"><span class="miss">⚠ ' + item.path + ' (introuvable)</span></div>';
  const n = item.note ? '<div class="n">' + item.note + '</div>' : '';
  return '<div class="file"><a href="' + item.href + '" target="_blank">' + item.path + '</a>' + n + '</div>';
}}

function showDetail(id) {{
  const f = FEATURES.find(x => x.id === id);
  if (!f) return;
  document.getElementById('d-dom').textContent = f.domain;
  document.getElementById('d-dom').style.color = f.color;
  document.getElementById('d-label').textContent = f.label;
  document.getElementById('d-note').textContent = f.note;
  document.getElementById('d-files').innerHTML = f.files.length
    ? f.files.map(fileHtml).join('') : '<div class="hint">Feature purement serveur — voir colonne Backend.</div>';
  document.getElementById('d-server').innerHTML = f.server.length
    ? f.server.map(fileHtml).join('') : '<div class="hint">Aucune route backend dédiée (logique 100 % frontend).</div>';
  document.getElementById('d-tests').innerHTML = f.tests.length
    ? f.tests.map(fileHtml).join('') : '<div class="hint">Pas de test unitaire dédié (couvert par les tests de module voisins).</div>';
  document.getElementById('detail').classList.add('open');
}}
function closeDetail() {{ document.getElementById('detail').classList.remove('open'); }}
document.addEventListener('keydown', e => {{ if (e.key === 'Escape') closeDetail(); }});
</script>
</body>
</html>"""

with open("docs/features-map.html", "w") as f:
    f.write(html)
print("OK — docs/features-map.html généré")
