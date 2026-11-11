# Historique des versions — chord-frontend

> Ce fichier reprend l'historique auparavant contenu dans le README.
> Les entrées sont classées de la plus récente à la plus ancienne.

- **v2.27.0 (11/11/2026) — 🔗 Push d'état entre clients (WebSocket)** : le
  serveur expose `/ws`, un relais qui rediffuse les changements d'état (tempo,
  signature, onglet actif) entre navigateurs. Chaque client ignore son propre
  écho grâce à `origin` ; en **poste unique**, aucun changement de
  comportement. Le canal ne détient aucun état métier : les composants restent
  la source de vérité. Tests : 1409 verts.

- **v2.26.0 (04/11/2026) — 📚 Documentation alignée sur le code** : README,
  GUIDE et aide intégrée mis à jour (six onglets du panneau supérieur, blocs
  MIDI éditables, compteur de tests réel). Version `2.22.1` → **`2.26.0`**,
  qui rattrape les fonctionnalités livrées du 16/10 au 30/10 (panneaux en
  onglets, flux de document, mode clair, blocs MIDI, Lyrics en texte libre).
  1409 tests verts, tsc 0 erreur.

- **30/10/2026 — 🎛 Blocs MIDI éditables (Option A)** : les pistes MIDI reçoivent le
  menu de blocs des pistes audio — Scinder ici, Copier/Couper/Coller, Dupliquer
  ×2/×4 dans un bloc distinct, Supprimer (avec Ctrl+Z), glisser la bande
  supérieure (aimanté au Snap) et **trim non destructif** par les poignées de
  bord (fenêtre de lecture : les notes hors fenêtre ne jouent pas, celles qui
  dépassent sont coupées aux bornes). Undo/redo audio et MIDI, notes hors
  fenêtre grisées dans le Piano Roll et la vue pistes. 1409 tests verts.

- **26/10/2026 — 🧱 Panneaux migrés en ONGLETS + zones en flux de document** :
  le panneau supérieur passe à **six onglets** (🎹 Piano · 📝 Structure ·
  🧱 Capsules · 🎛 Variabilités · 🎓 Apprentissage · 🎚 Mixer), avec
  sous-onglets Salsa/Reggae/Jazz dans Variabilités. Le type `panelTab` est
  étendu et normalisé (les anciennes valeurs restent valides), l'onglet actif
  est mémorisé. Les zones passent en **flux de document** : la page grandit
  avec le projet (`--chordzic-work-min-h`) au lieu d'écraser les panneaux.
  Test `DawView.fusion` adapté (activation de l'onglet Structure) — 1328 tests
  verts à l'époque.

- **30/10/2026 — 📝 `<Lyrics>` en TEXTE LIBRE multi-lignes** : le contenu entre
  `<Lyrics>` et `</Lyrics>` est conservé tel quel, **un vers par ligne**, et
  n'est plus parsé comme des accords — on écrit les paroles directement dans le
  champ (`<Lyrics>` / `   Voilà mon texte` / `</Lyrics>`). Trois passeurs mis à
  jour : `parseGrille` (aucun accord produit), `grilleGroups` (indices des
  capsules alignés) et `inputSegments` (les lignes de paroles restent `raw`
  lors d'une réécriture structurée). Vérifié : grille de test → **4 accords**
  (C, G, Am, F), paroles intactes, aucune erreur. 1409 tests verts.

- **29/10/2026 — 🎼 Modal circulaire : repère en GROS + rubrique (balise) en dessous** :
  le nom du repère passe de **10 px à 18 px** (`text-base sm:text-lg`, gras) et,
  **juste en dessous**, le cercle affiche la **rubrique** qui regroupe les capsules
  (`Intro`, `Couplet`, `Couplet 2`, `Refrain`…) avec la pastille **×N** quand des
  passages identiques sont regroupés. Logique pure `src/lib/nowSection.ts`
  (`displayedSections` + `sectionAtChord`) : mêmes sections que la grille
  (`grilleGroups` + `mergeRepeatedGroups`), repli sans rubrique si l'input est
  désynchronisé. Au passage, un seul **index d'accord effectif** alimente l'accord,
  le repère et la rubrique — sinon la rubrique restait vide **1,75 s** après Play.
  Mesuré : repère `18 px` + rubrique `12 px` dès le chargement, puis
  `Intro → Couplet → Refrain → Couplet 2` en phase avec les accords. 1360 tests verts.

- **29/10/2026 — 🎼 Modal circulaire : le titre affiche le REPÈRE courant** :
  pendant la lecture, le cercle n'affiche plus « En lecture » mais le **nom du
  repère** dans lequel se trouve la tête de lecture (`Intro`, `Couplet 1`,
  `Refrain`…), **dans la couleur du repère**. La position vient de la tête de
  lecture partagée + `markerAtBeat` ; l'évaluation est faite **immédiatement à
  l'abonnement** (`getPlayheadPosition`), sinon la section ne s'affichait
  qu'au premier tick de lecture (mesuré : **4,25 s** de retard). Hors de tout
  repère, repli sur « En lecture » / « Accord ». Mesuré dans le navigateur
  piloté sur un projet à 3 repères : titre « Intro » (`rgb(38,211,255)`)
  avant même le Play, puis bascule sur « Couplet 1 » à **3,5 s** (8 temps à
  126 BPM) — 1350 tests frontend verts.

- **29/10/2026 — 🎹 Illumination MULTI-PISTES du LivePiano (couleurs de piste)** :
  le bouton ✨ allume désormais le piano sur **toutes les pistes MIDI
  simultanément**, chacune de **sa couleur** (`trackColor`) — plus seulement la
  piste dont le Piano Roll intégré est ouvert. Une note jouée par **plusieurs
  pistes** est **mélangée** (superposition à transparence égale : `blendColors`,
  + calque diagonal de la 2e teinte pour que les deux couleurs restent
  perceptibles). Les pistes effectivement muettes (MUTE / coupées par un SOLO)
  n'allument rien. Le bouton devient « ✨ Pistes ON » dès qu'il y a plusieurs
  pistes sources. Logique pure testée (`activePitchColorsAt`,
  `samePitchColors`, `blendColors`, `lightenHex`, `withAlpha`) — 1347 tests
  frontend verts. Mesuré dans le navigateur piloté pendant la lecture :
  C4 commune aux pistes 1+3 → `#aeb28f` avec calque, E4 piste 4 → `#c084fc`,
  G4 piste 5 → `#34d399`, G3 batterie → `#f87171`.

- **21/10/2026 — 🏷️ Balises & annotations avancées** : styles locaux
  (`<REGGAE>`, `<JAZZ>`, `<SALSA>` ± `DRUMS`/`BASSE`, suffixe `T`/`B`),
  sections avec profils de densité, mutes par instrument (`CUT LEAD`…),
  réactivations (`LEAD ON`…), isolations (`BASS ONLY`, `NAPPES ONLY`… avec
  création de la piste), `DRUMS ONLY` strictement batterie, transposition
  locale (`** Transpo +4`, hors drums), dynamique globale (`DOUX`, `FORT`,
  `CRESC`, `DIM`…), autocomplétion du catalogue `/annotations` et validation
  des balises au fil de la frappe. Tests : 1307 frontend, 435 serveur.

- **15/10/2026 — 🔒 Mesures verrouillées visibles + « ♻ Régénérer » (nouveau)** : quand tu
  écris ou modifies des notes dans une mesure du Piano Roll, cette mesure devient
  **propriété utilisateur** — le générateur des pistes seed ne la remplit plus (règle du
  10/09/2026). C'était **invisible** : une piste pouvait paraître presque vide sans
  explication. L'en-tête de la piste, dès que son **Piano Roll intégré est ouvert**,
  affiche maintenant **« 🔒 N mesure(s) verrouillée(s) »** (le survol donne la liste des
  mesures) et un bouton **« ♻ Régénérer »** qui rend ces mesures au générateur
  (confirmation demandée ; les notes que tu y avais écrites sont remplacées). Au passage :
  **au déplacement d'une piste, les mesures verrouillées suivent la piste** — avant, un
  déplacement les perdait et le générateur réécrasait tes mesures vidées (revue du 15/10).
  20 tests ajoutés (13 purs + 7 d'interface).

- **13/10/2026 — 🎼 Transposition globale par piste (nouveau)** : chaque piste MIDI
  **mélodique** du Mixer reçoit un potentiomètre cranté **Transpo** (−36 à **+36**
  demi-tons, drag vertical, double-clic = 0, valeur affichée **+N / −N**). Il décale
  **toutes les notes de la piste** (chromatique) : le **Piano Roll SUIT** la
  transposition (les notes **se déplacent verticalement**) et le **son** est décalé
  d'autant (rendu WAV, lecture MIDI, exports WAV/MP3/MIDI, pré-écoutes). Les pistes de
  **percussion** n'ont pas le contrôle (hauteur d'un kit GM). Sauvegardé avec la grille
  (et les presets de session). Côté serveur : la transposition est appliquée à la
  sortie de `generate_notes` (choke point de tous les chemins) — les notes du Piano
  Roll étant déjà transposées côté client, il n'y a jamais de double décalage.
  6 tests serveur + 6 tests frontend ajoutés.

- **26/09/2026 — 🎧 Export4Musicians + décompte de tête (nouveau)** : bouton
  **🎧 Export4Musicians** dans la barre d'outils. Il ouvre une modale où l'on
  **coche une ou plusieurs pistes** ; chaque piste cochée produit **un MP3 du morceau
  privé de cette piste**, nommé `<morceau>_<tempo>_<piste>_LESS.mp3` — pour qu'un
  musicien travaille sa partie en accompagnement (ex. le bassiste sans la basse).
  Chaque fichier s'ouvre par **2 mesures de décompte** (choix dans la modale :
  **métronome**, **charley** ou aucun) pour que le morceau n'entre pas pile sur le
  premier temps à l'écoute. Le mix exporté correspond à ce qu'on entend (tempo,
  groove, instruments, patterns, kits, 432 Hz, ext. 9e/6e, pistes audio
  et boucle sample), **sans la piste cochée** et **sans le clic métronome** du
  morceau ; pistes MIDI **comme** pistes audio. L'export est **séquentiel et en
  arrière-plan** : rendu serveur par piste, mix Web Audio hors-ligne, décompte,
  encodage MP3 **par tranches** (l'application reste fluide, la modale peut être
  fermée pendant l'export). Nouveautés techniques : modules purs
  `lib/export4musicians.ts` + `lib/countIn.ts` (+ tests), composant
  `Export4MusiciansModal`, `wavBlobToMp3` rendu non bloquant
  (`yieldEvery`/`onProgress`), `BrowserSynth.mixForExport` (mix sample + clips à la
  demande) et `BrowserSynth.prependCountIn` (décompte métronome/charley).

- **24/09/2026 — 🎼 VUE LIVE SUPPRIMÉE (fusionnée dans la vue 🎹 Piano)** : l'onglet
  🎼 Live n'apportait plus qu'une capacité propre — insérer l'accord reconnu dans la
  **GRILLE**. Elle est désormais le bouton **« + Grille »** de la vue 🎹 Piano (les
  notes de la piste restent sur « ➕ Piste » ; l'auto-insertion vise la piste et reste
  **suspendue pendant la lecture**). Tout le reste (piano illuminé, reconnaissance,
  badge du son du Roland, GraphChord + pré-écoute) était déjà partagé. Un onglet
  mémorisé « live » retombe sur 🎹 Piano (`normalizePanelTab`). Nettoyage : prop morte
  `liveOnly` de l'InstrumentPicker supprimée. Tests : insertion en GRILLE testée en
  vue Piano, garde « pas d'insertion pendant la lecture », migration de l'onglet.

- **Refacto interne (24/09/2026)** — 🧹 **listes et types en SOURCE UNIQUE** :
  les 128 instruments GM étaient **copiés trois fois** (`lib/liveInstrument.ts`,
  `lib/mpe/api.ts`, `static AudioEngine.INSTRUMENTS`) et avaient déjà divergé
  (« Honky-Tonk Piano » vs « Honky-tonk Piano », « Bagpipe » vs « Bag pipe ») →
  extraits dans **`lib/gmPrograms.ts`** (noms officiels GM), les trois points
  d'entrée le réexportent. De même, l'interface `RenderInstrument` (dupliquée
  dans `browserSynth.ts` et `liveInstrument.ts`) n'a plus qu'une définition
  (réexport de type, aucun impact à l'exécution). Tests : 91 fichiers / 1141,
  `tsc` 0 erreur.
  ✨ **Suite du même audit (24/09, plus tard) — projet vierge en SOURCE UNIQUE** :
  `lib/newProject.ts` (`NEW_PROJECT_SETTINGS` + `CLASSIFICATION_ETAT`) remplace les
  ~25 `set…` en dur de `confirmNewProject()` : chaque champ de `GrilleState` est
  classé **neuf / conservé / contenu**, et **ajouter un champ casse `tsc`** tant que
  la décision n'est pas prise (impossible de laisser un réglage « fuir » dans le
  projet suivant). **Remise à zéro élargie** (demande d'Eric) : signature **4/4**,
  groove **ternaire**, locators **1.1 → 2.1**, variabilité reggae au preset
  **« sobre »** (servi par le catalogue du moteur, jamais recopié côté front) et kit
  de batterie **standard** (les pistes repartent de `DEFAULT_TRACKS`).
  Tests : 92 fichiers / **1155**, `tsc` 0.
  🛡️ **`vitest` : « Tests no tests » = mauvais répertoire d'exécution** (et non un flake
  de charge !) : les `setupFiles` sont résolus depuis le cwd, donc lancer vitest depuis
  `src/` cherchait `src/src/test/setup.ts` et TOUS les fichiers échouaient à la collecte.
  Corrigé par un chemin **absolu** dans `vite.config.ts`, verrouillé par
  `src/test/vitestConfig.test.ts`. Détail : section dédiée de `AGENTS.md`.
  🧩 **Découpage de `DawView.tsx` (en cours)** : les briques feuilles partent dans
  `src/components/daw/` — `dawLayout.ts` (constantes + `trackColor`/`trackIcon`/
  `laneHeightFor`), `knobGeometry.ts`, `Knob`, `FaderVU`, `MiniVU`, `TrackLane`,
  `Locators`, et les hooks `useTimelineSplit` (split NOMS ⇄ LANES, en pixels),
  `useZoneOrder` (ordre des zones ⠿ + ▲/▼), `useLaneZoom` (zoom molette +
  fit-to-width), `useWorkMinHeight` (plancher de hauteur du plan de travail) et
  `useLocators` (barre des locators, snap, drag), `useLevels` (vumètres),
  `useMidiTransport` (lecture MIDI globale), `useAudioRecording` (**tout
  l'enregistrement d'une piste audio** : périphériques, latence, session REC,
  commit du clip), `useKitPlayers` (lecteurs/samplers du kit de batterie) et
  `useNavigTransport` (Play/Pause/Stop/Begin + scrub + ticker de la tête, avec le
  kit programmé par ce même ticker) et `useDawPanels` (état d'UI : mixeur,
  panneaux rétractables, onglets, modales), `useMarkers` (piste Repères) et
  `useDrumKit` (chargement des samplers de kit, notes à jouer, diagnostic, file de
  sécurité serveur/navigateur). `DawView.tsx` : 4 276 → **2 694 lignes**
  (20 fichiers dans `components/daw/`).
  🥁 **REC audio — le morceau ne part plus sur un `setTimeout`** : le décompte
  attend l'instant visé en **horloge murale** (timer + attente active des 20
  derniers ms) puis démarre immédiatement (une planification via `ctx.currentTime`
  mélangeait deux horloges → mesure de +125 ms sur la sortie). Le **décalage
  résiduel** (chemins de sortie métronome PyAudio ↔ morceau Web Audio) se règle
  dans le panneau du métronome : **« Décalage REC (ms) »** (préférence locale,
  positif = morceau plus tôt). `lib/recSync.ts` + tests.
  🥁 **Le métronome n'est PLUS lancé automatiquement par la lecture** (26/09/2026) :
  le transport ne le démarre plus au ▶ Play (ni ne le réajuste au scrub ni ne
  l'arrête à Stop/Pause) — le morceau peut démarrer sur un RENDU (1-3 s de retard)
  ou sur un cache, et le script met ~1 s à ouvrir sa sortie : l'alignement
  automatique finissait décalé d'un nombre entier de temps.
  C'est désormais **l'utilisateur qui déclenche le métronome** (bouton
  « Métronome » du transport, à l'arrêt comme en lecture). La seule règle tenue par
  l'app : le **1ᵉʳ clic est son temps FORT** (accent) → il doit tomber sur le
  **temps 1 d'une mesure**. Lancé PENDANT la lecture, le 1ᵉʳ clic est donc posé sur
  le **prochain temps 1** de la mesure du morceau (pré-roll + « Décalage
  LECTURE (ms) » appliqués) ; lancé à l'arrêt, il clique immédiatement.
  Il tourne jusqu'à ce qu'on le stoppe (le bouton bascule).
  L'option « Décompte d'une mesure au ▶ Play » a été **supprimée** avec le reste.

- **v2.19.1 (20/09/2026)** — 🐛 **DEUX CORRECTIFS signalés par Eric**

  1. **Piste REPÈRES : plus de dépassement d'un temps.** Le dépassement était
     *systématique* dès qu'il y avait des notes générées (donc après un ▶ Play), et il
     survivait à l'actualisation (il était sauvegardé) : la fin du morceau était arrondie
     au temps SUPÉRIEUR, et l'humanisation du moteur (micro-timing du riff ±0,05 temps,
     drums ±1/48) fait finir une note une poussière après la dernière mesure — mesuré :
     **32,0146** pour une grille de 8 mesures, que `Math.ceil` transformait en **33**.
     `markerTotalBeats` (lib/markers.ts) absorbe désormais tout dépassement
     < **1/16 de temps** (≈ 31 ms à 120 BPM) — large pour l'humanisation, étroit pour du
     vrai contenu (une note posée au snap 1/4 n'est jamais absorbée). 4 tests, dont un
     regression-test qui échoue sur l'ancien comportement.

  2. **Preset de session « Reggae Cool » : walking bass À L'ARRÊT, piste Percus
     garantie.** Le preset n'a plus de walking (le style tient sur la basse « drop ») ;
     la piste **Percus** (canal 1, kit) en fait partie, et la **configuration reggae
     automatique** la CRÉE si le projet n'en a pas — jamais si le canal 1 est occupé par
     une piste mélodique (aucune conversion destructive) ni si une autre percussion
     existe (pas de doublon). Décisions pures dans `lib/reggaeAutoConfig.ts` + 6 tests.

- **v2.19.0 (19/09/2026)** — 🎛️ **CANAL MIDI PAR PISTE (mixeur)** (demande Eric) :
  sous le nom de chaque colonne du mixeur, un **sélecteur des 16 canaux MIDI**
  permet de changer le canal d'une piste. Le changement **déménage la piste
  entière** — configuration, instrument GM, instrument de rendu (SFZ/VST3/SF2),
  kit de batterie perso et **toutes ses notes** — et resynchronise le moteur
  (l'ancien canal est retiré, le nouveau posé). Les canaux déjà occupés par une
  autre piste apparaissent **« — occupé »** et sont désactivés (aucune
  superposition possible) ; le **canal 10 (9)** est étiqueté **percussion GM**
  (c'est le canal des pistes Drums/Percus). Logique pure et testée dans
  `src/lib/trackChannels.ts` (`changeTrackChannel`, `moveChannelKey`,
  `isChannelTaken`, `channelLabel`, `isPercussion`) — **11 nouveaux tests** (suite : 1063).
  · Les pistes de **percussion** (Drums, Percus…) n'affichent pas de sélecteur : leurs notes
  sortent **toujours** sur le **canal 10 (9, percussion GM — le kit)**, on affiche donc leur
  **routage** (« 🥁 Percussion → canal 10 (kit) ») ; leur canal porteur (9 pour la Drums, 1 pour
  la Percus) ne sert qu'à les garder indépendantes (volume, mute, kit).
  · **Colonnes du mixeur en forme RÉDUITE par défaut** : une colonne = **nom + volume** (72 px)
  au lieu de 160 px ; le bouton **« … »** de chaque piste **élargit sa colonne** pour afficher la
  carte complète (instrument, kit, canal MIDI, FX, mute, solo, duplication, suppression) — re-cliquer
  replie. Même principe pour les pistes audio (pan, compresseur). Le bouton Piano Roll est passé en
  **icône seule 🎹**, placée à gauche du titre de la piste.
  · **Le canal 1 est réservé à la Percus** : `nextChannel` ne le propose plus aux instruments
  mélodiques (`MELODIC_CHANNELS` = 5-8 / 10-16), ce qui empêche la récidive du conflit corrigé
  dans 15 grilles (un instrument mélodique qui prenait le canal 1 chassait la Percus).

- **v2.18.6 (18/09/2026)** — 🎸 **HUMANISATION DU RIFF** (demande Eric : « ça manque
  d'humanisation ») : nouveau curseur **« Humanisation du RIFF »** (panneau 🥁
  Variabilité reggae, **0-100, défaut 70**) — **micro-timing** (feel de phrase
  laid-back/pushed + dérive par note ≈ ±25 ms à 120 BPM), **dynamique** (nuance
  de phrase crescendo/decrescendo/vague + jitter de vélocité par note),
  **articulation** (durées staccato ↔ tenuto ±30 %, sans chevauchement),
  **respiration** (un pas non accentué peut être allégé) et **ornements**
  (appoggiature courte avant un pas accentué). À 0 : grille exacte de la banque.
  Le jeu reste **déterministe** (le Live rejoue le rendu du Navig). Presets :
  Sobre 25 % · Historique 70 % · Varié 85 % · Max 100 %. HelpModal à jour.

- **v2.18.5 (18/09/2026)** — 🎼 **PHRASES DE RIFF ENRICHIES** (demande Eric, 5 axes) :
  ① **rythmes et longueurs variés** (phrases de **1, 2 ou 4 mesures**, croches,
  syncopes, doubles-croches en binaire, triolets en ternaire) ; ② **banque
  catégorisée** (arpège, pédale, syncope, question-réponse, montée, allégée) et
  **tirage par phrase** ; ③ **geste musical** (accents par pas, crescendo des
  montées, **octave** de phrase, **approche** diatonique/chromatique avant
  l'accord suivant) ; ④ **contexte** : FILL/respiration → phrase allégée, fin de
  phrase / de plage / veille de section → montée ; ⑤ **réserve alignée sur le
  voicing regroupé** (l'index 0 = la fondamentale, les degrés de la gamme
  suivent). Le tout dans le nouveau module moteur `riff.rs` (banque + tirage +
  écriture, 24 phrases) — HelpModal à jour, « Variantes de RIFF » pilote le
  nombre de motifs actifs.

- **v2.18.4 (18/09/2026)** — 🥁 **GIMIC & RIFF suivent le GROOVE du contexte**
  (demande Eric) : en **ternaire** (♪) leurs contretemps sont **swingués sur le
  3ᵉ triolet** (comme la pompe lead et les ghost notes), en **binaire** (♫) ils
  restent sur la croche. `gimic_figure(..., binaire)` applique le swing à ses
  positions (ex. 4/4 : 1.0 → 1.5/2.5 deviennent 1⅔ et 2⅔) et le RIFF swingue
  la 2ᵉ croche de chaque temps. Cellules, hauteurs et variantes par mesure
  inchangées.

- **v2.18.3 (18/09/2026)** — 🎹 **VOICING REGROUPÉ des accords plaqués** (demande
  Eric) : « les notes d'un accord doivent rester regroupées dans un intervalle ni
  trop bas (CM7 = C-E-G-B écrasé dans le grave) ni trop haut (B13 dont la 13e
  montait à G#5) — préférer des renversements calculés à chaque accord ».
  Les instruments d'accord (Lead/pompe, Nappes/comping, Accent, appuis, Stab)
  jouent désormais un voicing **recalculé à chaque accord** : fondamentale dans
  la fenêtre **G3 → F#4** (une seule octave possible), ambitus borné à une **9e M**.
  Empilement par degrés conservé tant que l'ambitus tient (CM7 = C4-E4-G4-B4,
  m9 = D-F-A-C-E) ; au-delà, **re-empilement compact** (renversement) — B13 :
  B-C#-D#-F#-G#-A au lieu d'un accord étalé sur presque deux octaves. Le Skank
  **reggae** garde son registre grave historique ; la basse n'est jamais concernée.

- **v2.18.2 (18/09/2026)** — 🎶 **EXTENSIONS DIATONIQUES 9e/6e (option COMMUTABLE)**.
  Nouveau toggle **« 🎶 Ext. 9e/6e »** de la barre de réglages : quand la
  tonalité est connue (assistant d'harmonie ou détection, modulations
  comprises), les instruments d'**ACCORD** — nappes, comping piano, appuis
  Lead/Accent, stab — enrichissent leur voicing de la **9ᵉ** (puis la **6ᵉ**)
  **diatonique** de la gamme, placée au-dessus du voicing (jamais en doublon
  d'une note de l'accord, jamais hors gamme). **Décoché = approche standard**
  (notes de l'accord). La mélodie, la basse, la pompe et les percussions ne
  sont jamais enrichies ; le GIMIC garde sa figure de référence. L'option est
  **sauvegardée avec le projet** (doc v3) et suit la lecture, les aperçus et
  les **exports** (WAV/MP3/MIDI, bounce).
- **v2.18.1 (18/09/2026)** — 🎼 **LA (LES) TONALITÉ(S) DU MORCEAU ALIMENTENT TOUS LES
  GÉNÉRATEURS MÉLODIQUES**.
  ① **Source unique de tonalité** : `detect_key_tonality` (tonique + mode) côté
  moteur sert désormais de base à `detect_key` (masque de gamme) — plus de
  divergence entre la détection interne et la tonalité de l'assistant d'harmonie.
  ② **Modulations** : quand la structure délimite des sections (`<Intro>`,
  `<Couplet>`…), la tonalité est détectée **section par section** (sur les
  accords réellement joués) et une **carte des tonalités** (`render::KeyMap`)
  est construite : chaque générateur consulte la tonalité **en vigueur à sa
  mesure**. Sans structure (ou sans changement de tonalité), le comportement
  est inchangé.
  ③ **Générateurs branchés** : **walking bass** et **basse reggae** (approches
  diatoniques de la section), **RIFF** du lead (réserve accord + degrés de la
  gamme de la section), **relance de BREAK** (approche diatonique — elle
  fonctionne maintenant même sans tonalité fournie, le générateur la détectant
  lui-même).
  ④ `cfg.tonality` (assistant d'harmonie) reste prioritaire comme tonalité
  globale ; elle sert de repli hors sections.
  Vérifié en réel sur :4000 : sur un morceau Do majeur → Lab majeur, la ligne
  de basse de la 2ᵉ section reste **entièrement en Lab majeur**, alors qu'elle
  sort de la gamme sans les balises.
- **v2.18.0 (18/09/2026)** — 🏷️ **PANNEAU ANNOTATIONS** du champ d'édition +
  🧬 **DUPLICATION DE BLOCS AUDIO**.
  ① Cliquer dans le champ d'édition ouvre le panneau **🏷️ Annotations** : la
  liste **exhaustive** des annotations reconnues par le générateur, avec leur
  **effet** (fills/montées, coupures, jeu & rôles, basse). Chaque entrée
  s'insère **au curseur** en **paire de balises** (`<FILL> … </FILL>`, curseur
  dedans). Le catalogue est **défini dans le moteur** (Rust,
  `render::annotations_catalog`, route **`GET /annotations`**) : le frontend ne
  le duplique pas, et un test Rust échoue si une nouvelle annotation n'y est
  pas enregistrée → **toujours à jour** des futures implémentations.
  ② **Duplication de blocs audio** : le bouton **🧬** d'un bloc le **concatène
  avec lui-même** (copie collée juste après) ; **clic droit** sur un bloc ouvre
  la **multiduplication** avec un **facteur** à saisir (N copies à la suite).
- **v2.17.0 (18/09/2026)** — 🚩 **PISTE REPÈRES** + 🔇 **SOLO** (pistes MIDI et audio) +
  **informations figées en haut d'écran**.
  ① **Piste Repères** : première bande de la timeline, au-dessus de toutes les pistes — intervalles
  nommés/colorés, déplacement de la bande entière ou de chacun de ses bords avec le **snap-to-grid**
  courant, **aucun chevauchement possible** (bornage par les voisins), édition complète (nom, début/fin
  en mesure.temps, couleur, suppression) et **création automatique depuis la structure** :
  `<Intro>1:Cm 1:Dm</Intro>` → repère « Intro » de **1.1 à 3.1**, une couleur par type de section ;
  éditer un repère automatique le rend manuel (il n'est plus régénéré). Persisté avec le projet.
  ② **SOLO** sur toutes les pistes (MIDI **et** audio, indissociés) : bouton **S** dans les lanes et le
  mixeur, coupe les autres pistes, pris en compte dans les **exports WAV/MP3/MIDI** et le bounce PostProd.
  ③ Les **informations du haut d'écran** (statut du dernier geste + heure d'auto-sauvegarde) sont
  **figées dans la barre de transport sticky** (plus de scroll qui les fait disparaître).
  Modules purs testés : `lib/markers.ts` (32 TU), `lib/solo.ts` (13 TU) + intégrations
  (`MarkerTrack` 12 TU, mixeur/solo 3 TU, moteur 4 TU, clips audio, backendRequests, doc).
- **v2.16.0 (15/09/2026)** — 🎼 **ASSISTANT D'HARMONIE** (panneau sous le champ
  d'édition) : analyse des accords et de leurs **durées** pour donner la
  **tonalité probable** (majeur/mineur, armure dièses/bémols), puis propose les
  **3 accords suivants les plus probables** avec **degré** et **raison** —
  « tu poses un C → F, G7, Am ». Le **clic insère au curseur**. Transitions par
  degrés (I→IV/V/vi, V→I…), emprunts au mode mineur en majeur (bVII, iv),
  accords chromatiques robustes. Tout est **local et pur** (`lib/harmony.ts` +
  `components/HarmonyAssistant.tsx`), aucun appel serveur. La **tonalité
  détectée est transmise au GÉNÉRATEUR** (champ `tonality`) : le motif de
  **RIFF** puise dans les degrés de la gamme et une mesure de **BREAK** reçoit
  une **approche diatonique** qui relance (figures accordées à la tonalité).
- **v2.15.0 (15/09/2026)** — 🎼 **EXPORT MIDI** (bouton 🎼 de la barre d'outils,
  à côté du PDF) : l'arrangement est exporté en fichier `.mid` — **multi-pistes**
  (**SMF format 1** : une piste MTrk par piste du projet, **nommée d'après son
  libellé** — Lead, Bass, Drums… — tempo et signature dans une piste conducteur)
  ou **par piste** (un `.mid` par piste, format 0). Le fichier correspond à la
  **lecture courante** (même seed de session) ; option « inclure les pistes
  muettes » ; les percussion sont écrites sur le **canal 9** (kit GM). Nouveau
  module `lib/midiExport.ts` + `components/MidiExportModal.tsx` ; les libellés de
  pistes sont transmis au serveur (nommage des pistes du fichier).
- **v2.14.0 (15/09/2026)** — 🎛 **PRESETS DE SESSION** (bouton 🎛 de la vue DAW,
  à côté de Load) : un preset mémorise le **kit de batterie de chaque piste**, les
  **instruments** de rendu (SFZ/VST3/SF2), le **pattern**, le **groove**, le
  **walking**, la **signature**, la **variabilité reggae**, les **FX** et les
  **volumes** — et les réapplique au projet courant d'un clic sur **Appliquer**.
  Presets d'**usine** livrés (*Reggae Cool*, *Jazz Trio*, *Rock*) + « Enregistrer
  la session courante » sous le nom de son choix ; stockage serveur JSON dans
  `~/ChordZIC/presets/` (liste, chargement, suppression confirmée). La **grille et
  les notes ne sont jamais touchées** et les **pistes absentes du preset sont
  conservées** (fusion par canal). Nouveau module pur `lib/sessionPreset.ts`
  (+ `lib/presetApi.ts`).
- **v2.13.0 (15/09/2026)** — 🥁 **KITS MULTIPLES par piste** : chaque piste de
  percussion porte **son** kit, choisi dans le **Mixer** (sélecteur + bouton 🥁)
  et l'éditeur édite la piste **ciblée** ; au chargement, l'ancien kit global est
  **migré** vers chaque piste de percussion (rétro-compatibilité). La lecture par
  le navigateur utilise **un sampler par kit** (routage par piste, boucle/stop
  synchronisés, mute par canal côté serveur). · ➕ **Nouveau kit (vierge)** et
  📑 **Dupliquer** (copie serveur du mapping ET des échantillons). · 🎛️ **Panneau
  de variabilité reggae** remanié (cartes par thème → **onglets**, jauge avec
  repère de la valeur historique, reset par réglage) + réglage « Ornements
  doubles-croches ». · 🥁 **Drums reggae binaire enrichis** : contour dynamique
  (accents temps 2 & 4) + ornements de charley en **16es**. · 🪟 **Modal « accord
  en lecture »** : doublon supprimé (un seul) et **déplaçable** à la souris
  (double-clic recentre). · 🎸 **Annotation `** WB` / `<WB>…</WB>`** :
  **walking bass LOCALISÉ** sur la (les) mesure(s) concernée(s), même si le
  walking global du morceau est désactivé.

- **v2.12.0 (14/09/2026)** — 🥁 **Kit de batterie perso** : importe TES
  échantillons (wav/mp3/ogg/flac/m4a/aiff), mappe-les sur les pads MIDI
  (table GM), règle gain / pan / accordage / boucle / **choke** / **vélocité**
  / **départ** / **reverse** (éditeur visuel du pad, pads illuminés) ; pendant
  la lecture, la batterie est jouée par le **navigateur** (Web Audio, même
  horloge que la lecture, respecte le mixeur) et le kit est **mixé aux exports**.
  · 🎹 **Annotation `** GIMIC`** : figure de piano calée sur l'accord
  contextuel (positions en fractions de mesure, hauteurs transposées) —
  plusieurs figures et octaves variées (slider « Figures de GIMIC »). ·
  🔗 **Citations de sections** : une balise écrite SEULE (`<Couplet/>` ou
  `<Couplet></Couplet>` sur une ligne) reprend sa définition → modifier la
  définition met à jour TOUTES les citations (capsules, lecture, export, PDF).
  · 🐛 Fix balise auto-fermée en fin de grille (`</PartieA/>` parasite), boucle
  qui couvrait mal R, échelle verticale du PianoRoll intégré (alignement des
  temps).

- **v2.11.0 (14/09/2026)** — 🧩 **Un seul mode, des vues** : l'application
  n'a plus qu'**un mode** (la vue **DAW**) ; le « Live » devient une **vue**
  du panneau supérieur : **🎼 Live** (reconnaissance → insertion dans la
  GRILLE), **🎹 Piano** (reconnaissance → insertion dans la PISTE cible) et
  **🎚 Mixer** — la bascule 🖥 Live / 📱 Navig. est supprimée. · 🕸️
  **GraphChord** : la pré-écoute (survol > 4 s) fonctionne désormais dans
  **les deux vues** (elle n'était branchée qu'en Live). · 🪄 **Réorganiser la
  structure** : **au plus 8 accords par ligne** (recoupe des lignes trop
  longues, même indentation, ordre préservé ; texte et paroles intouchés).

- **v2.10.0 (08/09/2026)** — 🧱 **Capsules & structure** : la grille du
  mode Live s'affiche en capsules groupées par les balises du champ
  d'édition (une couleur par groupe, contour blanc au survol) — **largeur
  proportionnelle à la durée** (base = 4 temps ; 2 temps = moitié), accords
  **identiques consécutifs fusionnés** (une capsule, info unique, largeur
  totalisée ; le modal « ▶ Jouer » génère la capsule entière UNE seule fois
  via l'algorithme complet — comme la pré-écoute GraphChord) — et **la
  structure est préservée** à l'édition (`structuredInputFromChords`). · 📱
  **Mode Navig** : barre de transport **sticky** et **pistes audio
  réordonnables** au drag & drop comme les pistes MIDI.

- **v2.9.2 (27/08/2026)** — 🎯 **Règle GLOBALE locators/repeat** : quel que
  soit le mode (Live MIDI, Navig MIDI, Navig WAV, séparé), le repeat se
  réfère UNIQUEMENT à la position exacte des locators [L, R[ — fix du Play
  Live qui bouclait le morceau complet (locators envoyés au `/play`).

- **v2.9.1 (27/08/2026)** — 📄 **Bouton PDF** : génère le PDF de
  présentation du morceau (jsPDF vectoriel) — titre, métadonnées (tempo,
  signature, **style musical** + **type binaire/ternaire**), **rubriques
  colorées par type de section** (Intro bleu nuit, Couplet vert forêt,
  Refrain violet prune, Pont orange, Lyrics bleu pétrole) avec **accords
  assortis à leur rubrique** et paroles en vert sapin, commentaires hors
  balises en rubrique NOTES, grille seule si pas de balises, grosses
  polices aux traits fins, pagination auto.

- **v2.9.0 (27/08/2026)** — 📝 **Champ d'édition enrichi** : parseur LIGNE
  PAR LIGNE — commentaires `**` (lyrics) ignorés sans erreur, balises de
  structure `<Titre>`/`<Lyrics>`/`<Intro>`/`<Couplet>`/`<Refrain>`/`<Pont>`
  (+ fermetures `</…>`) non parsées en accords et collectées dans
  `grille.sections` (concaténation via `sectionContent`, prêt pour le PDF
  détaillé) ; complétion des balises (taper `<`) avec **insertion auto de
  la balise fermante** (sauf `<Titre>`) : ligne intérieure indentée de 4
  espaces, curseur positionné dedans ; **insertion des accords
  LivePiano/GraphChord à la position du curseur** (respecte l'indentation
  des balises) ; panneau rétractable (chevron) + textarea redimensionnable
  (9 lignes, resize vertical).

- **v2.8.7 (27/08/2026)** — 🕸️ **GraphChord** : graphe des 24 triades
  insérables au clic (mode Live) — rollUp = variantes au premier plan en
  ambre vif (16 maj / 12 min), arrière-plan estompé, liens en courbes de
  Bézier, cercles ajustés au contenu (police adaptative), **pré-écoute au
  survol > 4 s** : l'accord joué **en boucle sur 4 mesures** avec toute
  l'instrumentation dans le style contextuel (moteur MIDI serveur), arrêt à
  la sortie du nœud ou au rollDown.

- **v2.8.6 (27/08/2026)** — 🥁 Piste **Percus** automatique (nouvelle piste
  par défaut, canal 1, kit drums) : générée comme la drums reggae — cycle
  de 8 mesures ternaire/binaire (bongos, congas, cabasa, cowbell,
  vibraslap, agogo) calqué sur le pattern créé à la main dans
  `ChordZIC/grilles/coolre.json`, allégé pendant les fills, humanisé par le
  seed. Le son sort par le kit drums (canal 9).

- **v2.8.5 (26/08/2026)** — 🎛️ GROOVE libre : suppression de l'auto-bascule
  ternaire → binaire au-delà de 180 BPM (jazz) — le groove choisi est
  TOUJOURS respecté, quel que soit le tempo. · 🔌 Bouton disconnect /
  reconnect du clavier (mode Navig, barre de transport) : coupe l'écoute
  MIDI du Roland comme un débranchement physique — le pianiste s'entraîne
  avec ses propres sons (local control on) sans envoyer de données au PC ;
  le rebranchement relance la reconnaissance d'accords et l'écho.

- **v2.8.3 (25/08/2026)** — 🔀 Toggle GROOVE Binaire/Ternaire (♪/♫) dans la
  barre de réglages : le reggae se joue en triolets de croches (ternaire,
  défaut) ou en croches (binaire — pompe lead sur le contretemps, drums et
  basse sur la grille 8ème, ghost notes 1 croche avant la noire). Le toggle
  déclenche une régénération complète du générateur-hôte comme un
  changement de tempo, et le groove est persisté dans les grilles (save /
  load / autosave / import). L'Accent 2&4 ne change pas.

- **v2.8.2 (25/08/2026)** — 🐛 Pré-remplissage des pistes + boucle sample
  calée à chaque répétition :
  • Pistes Drums/Lead/Nappes/Bass : le serveur ne générait PAS les notes
    des canaux MUTÉS → une piste en sourdine au moment d'une génération
    (changement de tempo) gardait l'ancien contenu à l'écran. Le
    pré-remplissage demande désormais les notes de TOUS les canaux
    (`ignoreMute` — le mute coupe le son, pas la visibilité) ; le
    changement de PATTERN (jazz/reggae) ou de SIGNATURE régénère les
    pistes seed (deps ajoutées + moteur synchronisé avant l'appel).
  • Boucle sample : la période du sample DIVISE la durée de la boucle de
    lecture (`bars | N`, diviseur de N le plus proche de sa durée
    naturelle) → au wrap global (mode loop / repeat [L, R[), le sample
    revient PILE à sa phase initiale, calé au 1 de la 1re mesure, offset
    compris — plus aucun déphasage cumulatif à force de répétitions.
    Locators [L, R[ convertis sur la grille effective (tempo MIDI µs
    arrondi) au lieu de 60/tempo théorique. 457 tests.

- **v2.8.1 (25/08/2026)** — 🐛 Boucles sample sans dérive, correction STRUCTURELLE :
  le calage est calculé UNE fois (aucun recalage continu) mais sur la bonne grille —
  le serveur convertit désormais TOUTES les durées beats → secondes avec le tempo MIDI
  EFFECTIF (`floor(60e6/tempo)` µs/noire, la grille réelle du rendu FluidSynth) au lieu
  de 60/tempo flottant : durée du WAV, locators [L, R[, start_at, clic MIDI, rendu
  externe. Conséquence : la durée du morceau est un multiple exact de la mesure effective
  → la fin du morceau tombe sur une frontière de mesure et le wrap ne décale plus le
  sample (avant : ~26 µs de décalage par répétition à 133 BPM, cumulés → le sample
  « se décale du métronome » à la fin et à chaque répétition). Le sample est recadré sur
  la même grille effective (mesure) et **s'arrête avec le morceau** à la fin de la
  lecture (avant : il continuait de boucler seul). MÉTRONOME : le clic du 64-pads avance
  au pas EFFECTIF exact (la quantification échantillon le faisait dériver du temps réel
  de ~6 µs/noire à 133 BPM → « le clic n'est plus calé à partir d'un certain temps ») ;
  le métronome de secours du REC DAW passe d'un setInterval (dérive/throttling) à un
  scheduler Web Audio lookahead échantillon-exact ; countdown aligné sur la grille
  effective. 451 tests frontend + 160 serveur.

- **v2.8.0 (24/08/2026)** — 🎸 Groove & comping côté serveur (aucun changement
  de code frontend, comportement sonore du mode classique) : ghost notes de
  walking bass (toutes les 2 mesures, 1 triolet de croche avant une noire,
  note précédente lâchée plus tôt), comping piano sur la piste Nappes en
  piano GM (accords plaqués façon jazz, espacement min, pas de plaqué en
  2e partie avant changement d'accord) et seed musical aléatoire par rendu
  (plus de motifs récurrents d'une écoute à l'autre).
- **v2.7.6 (23/08/2026)** — 🐛 Sauvegarde des sessions : flush beforeunload fiable
  (dernier état connu, même pendant le debounce de 800 ms), migration localStorage
  sans perte (collisions de noms conservées, contenu complet migré, legacy → v3),
  persistance complète (volume, locators [L, R[, nom du projet), Save pré-rempli
  (« sansTitre ») + confirmation d'écrasement, suppression de grille confirmée,
  import des projets Navig + boucle sample, liste /grilles légère (contenu chargé
  au clic). Module `grilleDoc.ts` + 28 tests.
- **v2.7.5 (23/08/2026)** — 🐛 Repeat [L, R[ fiable en lecture Audio (buffer tronqué
  à R) ; déplacement multi-notes sans quantization (snap sur la note de référence).
- **v2.7.4 (23/08/2026)** — 🐛 Fix 4 bugs : Roland absent → FluidSynth à l'ouverture,
  insertion Live suspendue pendant la lecture, walking bass sans bouton Analyser
  (régénération auto), walking bass sur accords multipliés (xN) + enrichissement
  (harmonie complète, approches diatoniques, tierce/septième sous la fondamentale).
- **v2.7.3 (21/08/2026)** — 🎛️ Sélecteur d'instruments : moteur live 3 sources
  (thru Roland / Surge XT → haut-parleurs du Roland / FluidSynth GM), navigation
  clavier ←/→ et ↑/↓, best-of ⭐ par catégorie, drag & drop par piste pour le
  rendu WAV (SFZ, presets Surge, SoundFonts .sf2/.sf3).
- **v2.7.2 (20/08/2026)** — 📱 Mode tactile : inhibition des réactions
  navigateur/OS (appui long = clic droit, double-tap = zoom, sélection,
  rebond, surbrillance).
- **v2.7.1 (20/08/2026)** — 🐛 Fix notes coincées en jeu rapide : les envois
  de notes (LivePiano cliquable, clavier ROLI virtuel) passent par une file
  FIFO → l'ordre note-on/note-off est garanti (plus de note qui sonne
  indéfiniment en jouant vite).
