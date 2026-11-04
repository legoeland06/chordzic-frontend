# chord-frontend — Frontend de chordZIC V2

Interface web **React + TypeScript + Vite** de **chordZIC V2** : un séquenceur
de grilles d'accords avec reconnaissance MIDI temps réel, piano 88 touches
illuminé, piano rolls, pistes drums, boucles d'échantillons, table de mixage
et export audio.

- Backend : [chordzic-server](https://github.com/legoeland06/chordzic-server)
- Dev server : **http://localhost:5176**
- Appli complète (frontend embarqué) : **http://localhost:4000**

> 📖 **Guide d'utilisation** (pour les utilisateurs, pas les développeurs) :
> [GUIDE.md](GUIDE.md) — démarrage, modes, grille & capsules, piano roll,
> pistes audio, instruments, PDF…

---

## Vue unique — six onglets de panneau

Depuis la fusion du 14/09, l'application n'a plus **qu'un seul mode** : la vue
**DAW** (panneau supérieur + pistes horizontales). Depuis le 26/10, le panneau
supérieur (rétractable) regroupe **six onglets** — l'onglet actif est mémorisé
(`panelTab` dans les préférences de disposition) :

| Onglet | Contenu |
|---|---|
| 🎹 **Piano** (défaut) | LivePiano : reconnaissance d'accords → insertion dans la PISTE cible **ou** dans la GRILLE (+ Grille) |
| 📝 **Structure** | Accords & structure : champ d'édition, réorganisation, annotations, tonalité |
| 🧱 **Capsules** | Grille d'accords en capsules groupées (voir § Capsules) |
| 🎛 **Variabilités** | Sous-onglets 🎺 Salsa / 🥁 Reggae / 🎷 Jazz (catalogues servis par le serveur) |
| 🎓 **Apprentissage** | Corpus d'exemples, réapprentissage, rapport différentiel, influence du profil |
| 🎚 **Mixer** | Faders, instruments, MUTE, effets, colonnes audio |

> **24/09/2026 : la vue 🎼 Live a été SUPPRIMÉE.** Elle n'apportait plus qu'une
> seule capacité propre — écrire l'accord reconnu dans la grille — désormais
> assurée par le bouton **« + Grille »** de la vue 🎹 Piano. Tout le reste (piano
> illuminé, reconnaissance, badge du son du Roland, GraphChord, timer
> d'auto-insertion) existait déjà à l'identique dans la vue Piano.

### 🎹 LivePiano

Le cœur de l'interface : un **piano 88 touches (A0 → C8)** aligné sur l'étendue
réelle du clavier MIDI (Roland), dont les touches s'illument en bleu **en direct**
quand vous jouez. **Cliquable** : un appui sur une touche (souris ou doigt, multi-touches)
envoie sa note au Roland (note-on / note-off comme un vrai clavier). Selon la
**vue** du panneau : il reconnaît l'accord plaqué (affiché en très gros) et
l'insère soit en **notes** dans la piste cible (« ➕ Piste »), soit dans la
**grille** (« + Grille », 1 ronde) ; il illumine au contenu de la piste jouée et
fait sonner le Roland avec l'instrument de la piste (program change + sustain).
Le piano s'adapte toujours à la largeur de l'écran.

Dans la vue 🎹 Piano, un **badge 🎛️ cliquable** sur le panneau
affiche le son actuellement choisi pour le Roland (ex : « 🔌 Roland GM »,
« 🎸 Surge — DX EP », « 🎹 FluidSynth — Electric Piano 1 ») : un clic ouvre le
sélecteur d'instruments (moteur live 3 sources) et le nouveau son s'entend
**immédiatement** en jouant. Pendant le chargement d'un preset (1-3 s) le badge
passe en « ⏳ chargement… » ; en cas de problème (FluidSynth non branché,
preset introuvable…) il affiche « ⚠️ » + le message, et un clic rouvre le
sélecteur pour réessayer.

![LivePiano — Do majeur illuminé, fondamentales à l'octave en basse](screenshots/livePiano.png)
*LivePiano : accord de Do majeur illuminé (C4·E4·G4), fondamentales C2·C3 à l'octave en basse*

### 🎹 Vue Piano (saisie d'accords + piano)
- **Vue Piano du panneau supérieur** 🎹 (avec 🎚 Mixer ; rétractable — la reconnaissance d'accords continue même replié)
- Saisie d'accords avec durée (4, 2, 1, 8, 16 temps) et **silences réels** (`4:_`, `2:_`, `1:_`)
- **🎹 LivePiano** : piano **88 touches (A0 → C8)** aligné sur le clavier MIDI (Roland) dont les
  touches s'illument en bleu quand vous jouez — reconnaissance d'accords en temps réel
  (accord affiché en très gros + notes en clair), insertion dans la piste cible (« ➕ Piste »)
  **ou** dans la grille (« + Grille », 1 ronde) ; **⏱ timer d'auto-insertion** 1-5 s
  (cible : la piste sélectionnée, suspendu pendant la lecture)
- **🎛️ Son du Roland en direct (panneau supérieur)** : badge cliquable sur le panneau (son actuel affiché) →
  sélecteur d'instruments (moteur live : Roland GM / Surge XT / FluidSynth) — le pianiste
  change de son sans quitter la vue et l'entend dès qu'il joue ; ⏳ pendant le
  chargement, ⚠️ + message en cas d'erreur
- **🎯 Accord en lecture** : modal circulaire translucide montrant l'accord joué par la séquence
- Réglages musicaux (LiveSettingsBar) : volume master, 432 Hz, Loop, Walking Bass, Pattern,
  Mesure, Tempo
- Mode serveur (MIDI → FluidSynth) ; la sortie du synthé se fait via **▶ MIDI**

### 🧱 Grille d'accords — capsules groupées (vue 🎹 Piano)

La grille d'accords (chordPanel) est affichée en **capsules carrées** (bords
arrondis) côte à côte, **groupées par la structure du champ d'édition** :

- chaque balise (`<Intro>`, `<Couplet>`, `<Refrain>`, `<Pont>`…) forme un
  **groupe** avec son en-tête coloré — les sections répétées sont numérotées
  (« Couplet 2 ») ; **sections identiques consécutives compactées** : si N
  blocs d'une même balise sont strictement identiques (accords + durées), le
  contenu n'est affiché qu'une fois avec un badge **×N** sur l'en-tête (joué
  N fois — la longueur du morceau ne change jamais ; la section reste
  surlignée pendant tous ses passages ; le PDF fait le même compactage) ;
  les accords hors balise restent affichés (groupe sans en-tête) ; sans
  balise, toute la grille est un seul groupe de capsules ;
- **couleurs par groupe** : en présence de structure, chaque bloc a sa
  couleur propre (deux couplets ≠ deux couleurs, tous les accords d'un bloc
  la partagent) ; sans balise : palette cyclique par accord ; **contour
  blanc au survol** ;
- **contenu** : la LARGEUR d'une capsule est proportionnelle à sa durée
  (base = 4 temps / 1 mesure ; `2:Dm` = moitié moins large ; une noire =
  quart) — le rythme se lit à la largeur ; les accords **identiques
  consécutifs** (même accord ET même durée, ex. `1:Cm7x4`, `1:Fm 1:Fm`)
  sont **fusionnés en une seule capsule** : info affichée une seule fois,
  largeur totalisant les durées. Le chiffrage tient toujours dans sa
  capsule (police adaptée, rien ne déborde), durée en badge compact
  (`4 t`, `16 t`), notes en micro-texte (complètes au survol) ;
- **clic** : ouvre le modal détail — le « ▶ Jouer » joue la capsule
  ENTIÈRE (durée totale cumulée) ;
- **réordonner** : glisser une capsule déplace son run entier dans SON
  groupe (désactivé en lecture) — déposer sur un autre groupe est refusé ;
  **✕** supprime tout le run (le groupe et ses balises restent) ;
- **la structure est préservée** : réordonner/supprimer/modifier un accord
  réécrit le champ d'édition **sans jamais perdre les balises ni les
  commentaires** (chaque bloc garde ses accords — Couplet 1 et Couplet 2 ne
  sont jamais mélangés). Logique pure : `structuredInputFromChords`
  (`src/lib/grilleInput.ts`), groupage `grilleGroups` (`src/types/chord.ts`),
  fusion/largeurs `sameRun`/`runBounds`/`capsuleWidthPx`
  (`src/lib/chordCapsule.ts`).

![ChordPanel — grille en capsules + clavier (vue 🎹 Piano)](screenshots/pianoKeyboard_chordPanel.png)
*Le chordPanel (vue 🎹 Piano) : grille d'accords en capsules et piano cliquable*

![Modal de détail d'un accord](screenshots/chordDetails.png)
*Modal de détail : propriétés, durée de la capsule, clavier, notes — « ▶ Jouer » génère la capsule entière*

### 📝 Champ d'édition des accords — commentaires, balises & complétion

Le champ texte des accords (éditeur 📝 « Accords & structure ») est parsé
**ligne par ligne** et accepte, en plus des accords (`4:Cm7 2:FM7 4:G7 4:C`) :

- **Commentaires** : toute ligne commençant par `**` (ex: les lyrics) est
  ignorée par le parseur — aucune erreur, pratique pour garder les paroles
  sous les accords ; ceux hors balises sont collectés dans `grille.comments`
  et affichés dans le PDF (rubrique NOTES) ;
- **Balises de structure** : `<Titre>`, `<Lyrics>`, `<Intro>`, `<Couplet>`,
  `<Refrain>`, `<Pont>` et leurs fermetures `</…>` — elles ne sont pas
  parsées comme des accords, peuvent se répéter, et leur contenu est
  collecté dans `grille.sections` (concaténable via `sectionContent`) pour
  le PDF détaillé (lyrics + accords + structure) ;
- **Complétion** : taper `<` dans l'éditeur propose les balises ouvrantes ET
  fermantes (Tab/Entrée pour valider, ↑↓ pour naviguer) ; valider une
  ouvrante (sauf `<Titre>`) insère automatiquement la fermeture avec une
  ligne intérieure indentée de 4 espaces, curseur posé dedans. Les
  **annotations** du catalogue moteur sont aussi proposées (balises
  multi-mots `<DRUMS ONLY>`, `** FILL`, valeurs `<TRANSPO +4>`) ; une
  **validation en direct** signale une balise non fermée ou une fermante
  inattendue ;
- **Insertion au curseur** : les accords insérés depuis le LivePiano ou le
  GraphChord se placent À LA POSITION DU CURSEUR (respecte l'indentation des
  balises), pas en fin de champ ;
- **Panneau** : le champ est rétractable (chevron) et redimensionnable
  verticalement (9 lignes par défaut, resize) ;
- **⚙ Transport** : les contrôles rares (Begin, lien MIDI, MPE, extraction
  WAV, export de section) sont regroupés dans un menu déroulant ; Play/Stop/
  Pause/MIDI restent dans la barre. **🎼 Accord en cours** est fermé par
  défaut et s'ouvre à la demande ; **Ctrl+S** ouvre la sauvegarde rapide ;
- **🏷️ Panneau Annotations** : cliquer dans le champ affiche en haut du
  panneau la liste **complète des annotations reconnues par le générateur**
  avec leur **effet** sur la génération (source unique de vérité : catalogue
  défini dans le moteur Rust, servi par `GET /annotations` — donc toujours à
  jour des futures implémentations). Chaque entrée est **cliquable** et
  s'insère **au curseur** sous forme de paire de balises
  (`<FILL>\n    \n</FILL>`, curseur placé dedans) : le vocabulaire n'est
  jamais recopié côté frontend (`src/lib/annotations.ts` + composant
  `AnnotationsPanel`).
- **Familles d'annotations** : jeu/coupes (`FILL`, `BREAK`, `DRUMS ONLY`
  strictement batterie, `BUILD`, `SHOT`…), mutes par instrument
  (`CUT LEAD`, `CUT PERCUS`, `CUT NAPPES`, `CUT ACCENT`, `CUT BASS`,
  `CUT DRUMS`, `CUT SKANK`), réactivations (`LEAD ON`, `BASS ON`…),
  isolations (`BASS ONLY`, `NAPPES ONLY`… — la piste absente est créée),
  styles locaux (`<REGGAE>`, `<JAZZ>`, `<SALSA>` ± `DRUMS`/`BASSE`, suffixe
  `T`/`B`), **transposition locale** (`** Transpo +4`, hors drums) et
  **dynamique globale** (`DOUX`, `MEZZO`, `FORT`, `FF`, `CRESC`, `DIM`…).
- **Règles** : une ligne SANS balise = ligne d'accords (une ligne invalide
  reste une erreur signalée) ; une ligne AVEC balise = contenu texte de la
  section (jamais parsé comme accord).
- **🪄 Réorganiser la structure** (bouton au-dessus du champ) : reformate pour
  la lisibilité — indente selon les balises, ferme explicitement les plages
  ouvertes, et **recoupe les lignes à 8 accords maximum par ligne** (règle du
  14/09/2026) : les accords en trop passent à la ligne, à la même indentation,
  dans l'ordre. Les lignes de texte / paroles `**` ne sont jamais touchées
  (`src/lib/structureFormat.ts`, `MAX_CHORDS_PER_LINE`).

### 📄 PDF de présentation du morceau

Bouton **PDF** dans la barre de contrôle : génère un PDF A4 téléchargeable
(`<nom-du-morceau>.pdf`) depuis le champ d'édition — design fluide et
lisible, grosses polices aux traits fins :

- **Titre** (balise `<Titre>`, sinon nom du projet) en gros, trait fin
  souligné, métadonnées (tempo, signature, **style musical** reggae/jazz/
  pop/rock…, **type binaire/ternaire**, nombre d'accords) ;
- **Structure** : chaque section avec son **titre de rubrique COLORÉ par
  type** (Intro bleu nuit, Couplet vert forêt, Refrain violet prune, Pont
  orange brûlé, Lyrics bleu pétrole — fine ligne assortie) ; les **accords
  adoptent la couleur de leur rubrique**, les **paroles** (lignes `**`)
  restent en **vert sapin** ; les sections répétées restent distinctes ;
  les **commentaires hors balises** apparaissent dans une rubrique
  **NOTES** en fin de document ;
- Sans balises : la **grille d'accords** s'affiche en 2 colonnes ;
- Pagination automatique, pied de page `page X / Y`.

Génération vectorielle **jsPDF** (`src/lib/grillePdf.ts` — `classifyLine`,
`buildPdfSections` purs et testés).


![Export PDF d'une grille (WalkingOnMyFeets)](screenshots/pdfExportGrille.png)
*PDF de présentation : titre, métadonnées, rubriques colorées par section (Intro, Couplets, Refrains)*
### 🕸️ GraphChord — graphe d'accords interactif (vue 🎹 Piano)

Bouton **🕸️** dans le bandeau du PianoLivePanel (vue 🎹 Piano) : un
réseau animé de **24 triades** (12 fondamentales × majeur/mineur) reliées par
leurs notes communes, pour insérer des accords **au clic souris**.

- **RollUp** (molette ↑ sur une triade) : zoom + la famille de **variantes**
  arrive au **premier plan en couleur ambre vive** (majeur : 16 variantes —
  maj7, 7, 6, 9, maj9, add9, 69, 13, sus4, sus2, 7sus4, aug, dim, 7b9, 7#9,
  7#11 ; mineur : 12 — m7, m6, m9, m11, m7b5, madd9, mM7, m69, m7add11,
  madd4, dim7, m13) pendant que le reste du graphe **s'estompe en
  arrière-plan** (le parent focalisé reste en pleine lumière). **RollDown**
  (molette ↓) = retour.
- **Pré-écoute** : survol maintenu **> 4 s** sur un accord → il est joué
  **EN BOUCLE** (4 mesures du même accord, 4 × 4 temps — le générateur-hôte
  déploie ses variations : fills, breath, appuis) avec **toute
  l'instrumentation** dans le **style contextuel** courant (groove,
  signature, walking, pistes, volume) — par le moteur MIDI du serveur
  (`POST /play` avec `seq` → `generate_notes`, le même moteur que le
  DAW). Un anneau de progression entoure le nœud pendant le chrono ; la
  boucle s'arrête dès qu'on **quitte le nœud, sort du canvas, ou rollDown**
  (molette ↓ — ce survol ne redéclenche pas).
- **Clic** sur un accord = insertion dans la grille (1 ronde).
- Molette sur le vide = zoom global · glisser un nœud = le déplacer ·
  glisser le fond = panorama.
- Les cercles sont **ajustés au contenu** (`fittedRadius`) : le chiffrage
  tient entièrement dedans, police réduite pour les labels longs.

Données pures : `src/lib/graphChordData.ts` (24 triades, familles,
`GRAPH_QUINT_CYCLE` en bémols, `fittedRadius`/`secondaryFontSize`) ; rendu +
simulation : `src/components/GraphChord.tsx` (forces maison zéro-dépendance,
liens en courbes de Bézier, zoom/pan interpolés).

![GraphChord — graphe des 24 triades et variantes](screenshots/chordGrapheExtends.png)
*GraphChord : le réseau des triades, variantes au premier plan (ambre) après un rollUp*

### 🖥 Vue DAW (mode unique)
- Panneau supérieur **🎹 Piano / 🎚 Mixer** (rétractable) : 🎹 Piano insère l'accord reconnu
  en **notes** dans la piste cible (« ➕ Piste ») **ou** dans la **grille** (« + Grille »)
  (la piste cible étant celle dont
  le Piano Roll intégré est ouvert), illumine au contenu de la piste jouée (✨, WAV ou MIDI) et
  transmet au Roland le **program change** de la piste (son de la piste, pédale de sustain relayée)
- **Table de mixage** : nom, instrument, **MUTE**, **SOLO (S)**, fader-vumètre, effets (reverb/chorus/delay/drive),
  **transposition globale** de la piste (potentiomètre **Transpo**, −36..+36 demi-tons, pistes mélodiques
  uniquement — le Piano Roll suit la transposition : les notes se déplacent verticalement),
  ajout/suppression/réordonnancement des pistes
- **MUTE / SOLO** — chaque piste (MIDI **et** audio) a son **M** et son **S**, dans sa lane comme dans
  sa colonne de mixeur. Un solo **coupe TOUTES les autres pistes, MIDI comme audio** (les deux sont
  indissociés), est appliqué à la lecture, à la pré-écoute et aux **exports WAV / MP3 / MIDI** (et au
  bounce PostProd) : on exporte ce qu'on entend. Les pistes coupées sont estompées (lanes + mixeur).
- **🚩 Piste Repères** — première bande de la timeline, **au-dessus de toutes les pistes** : intervalles
  nommés et colorés [début, fin[, déplaçables (bords ou bande entière) avec **snap-to-grid**, **jamais de
  chevauchement** (bornage par les voisins, largeurs recalculées en direct), édition (nom, début/fin en
  mesure.temps, couleur, suppression) et **création automatique depuis les balises de structure**
  (`<Intro>`, `<Couplet>`…) avec une couleur par type de section.
- **Pistes horizontales** avec mini-vumètres, locators L/R draggables (boucle [L, R[), tête de
  lecture (scrub au clic)
- **Règle GLOBALE (locators / repeat)** : quel que soit le moteur de lecture
  (MIDI live, Navig MIDI, Navig WAV, mode séparé), le **repeat se réfère
  UNIQUEMENT à la position exacte des locators [L, R[** — jamais au morceau
  complet quand un intervalle est défini ; sans locators, le repeat boucle
  le morceau entier.
- Lecture **▶ Play** = rendu audio interne (FluidSynth, silencieux) ; **▶ MIDI** = toutes les
  pistes sur le port choisi (Roland)
- **Barre de transport STICKY** : la rangée de transport (▶ Play/■ Stop,
  locators L/R, tempo…) reste **collée en haut de l'écran au scroll** —
  Play reste accessible en manipulant les pistes ; le reste des réglages
  (clic & boucles, fichiers…) défile normalement sous la barre. Le **statut
  du dernier geste** et l'heure de la **💾 auto-sauvegarde** y sont affichés
  à droite : ces informations (ex-en-tête de page) restent visibles en
  permanence, même après un long scroll.
- **🥁 Bouton Métronome** (rangée « clic & boucles ») : lance le **métronome standalone
  d'Eric** (`metro1.2.py`, avec la priorité temps réel de son wrapper — venv +
  SCHED_FIFO) sur le **tempo et la signature du morceau** (`POST /metro-start`),
  au **volume** choisi et sur la **sortie audio** choisie (sinks PipeWire : piano,
  casque… ou « défaut » du système, via `GET /metro-devices`). Re-clic = arrêt
  (`POST /metro-stop`). La case **fenêtre** ouvre le visualiseur du script.
  Sortie/volume/fenêtre s'appliquent au lancement et sont mémorisés (localStorage).
  L'état est relu du serveur (le bouton s'éteint seul si le script s'arrête) ;
  c'est un programme audio **indépendant** de l'horloge du morceau — la piste de
  clic calée sur le rendu, c'est le panneau « Clic ».

![Grille d'accords en vue 🎹 Piano](screenshots/grille_accords_texte_vueLive.png)
*Grille d'accords en saisie texte (vue 🎹 Piano)*

![Vue piste dans la vue DAW](screenshots/trackView_vueDAW.png)
*Vue d'une piste (vue DAW)*

![Table de mixage (vue DAW)](screenshots/controlPanel_tableMixage_vueDAW.png)
*Table de mixage (vue 🎚 Mixer du panneau supérieur)*

![Panneau des pistes (vue DAW)](screenshots/trackPanel.png)
*Panneau des pistes : pistes MIDI + pistes audio (REC ●), réordonnables au drag*

![Piano Roll intégré (vue DAW)](screenshots/pianoRollIntegre.png)
*Piano Roll intégré d'une piste — édition des notes dans la lane agrandie*

### 🎛️ Sélecteur d'instruments (moteur live + rendu par piste)

Le bouton **🎛️** (barre de transport du DAW, surligné dès qu'un instrument ou le
moteur live est actif) ouvre le sélecteur complet :

![Sélecteur d'instruments (moteur live)](screenshots/instrumentChecker.png)
*Sélecteur d'instruments : moteur live (Roland / Surge / FluidSynth) et rendu par piste*

**🎹 Ce que tu entends en jouant** — le **moteur live**, 3 sources en un clic :
- 🔌 **Roland GM** (thru MIDI, son interne du piano — défaut)
- 🎸 **Surge XT** (637 presets d'usine → audio USB → **haut-parleurs du Roland**)
- 🎹 **FluidSynth** (SoundFont GM du serveur, les **128 instruments GM** au choix)

**Navigation clavier** : **← / →** change de source, **↑ / ↓** incrémente
l'instrument (⭐ best-of curaté par catégorie, rebouclage), le choix s'applique
immédiatement. Boutons ◀ ▶ équivalents. Préférence mémorisée et réactivée au
chargement.

**Listes d'instruments** (onglets + recherche) : ⭐ **Best-of** (75 presets curatés),
🎸 **Surge** (les 637), 🎻 **SFZ** (piano Salamander, kit drums, VSCO2…),
🗂 **SF2/SF3** (tes banques de `~/soundfonts` + système).

**📦 Par piste (rendu WAV)** : **glisser-déposé** d'un instrument sur une piste
(ou `<select>` par piste) → l'instrument est utilisé par le serveur au **▶ Play**,
à l'**Extract Wav** et à l'export **✂ L–R**. Piste sans instrument → FluidSynth (GM).

## 🧱 Disposition (zones redimensionnables, réordonnables, extensible)

Le chantier « disposition » (23/09) rend l'interface adaptable sans jamais
casser les zooms des Piano Rolls.

- **Zones redimensionnables** : le cœur est une pile verticale — **Transport** /
  **Panneau de contrôle** / **Panneau supérieur** (6 onglets : Piano · Structure ·
  Capsules · Variabilités · Apprentissage · Mixer) /
  **Pistes (timeline)** — séparée par des **poignées glissables**. Chaque zone
  défile **en interne** ; les **tailles sont mémorisées** (F5 compris).
- **Colonne des pistes** : la colonne des **noms de pistes** (timeline) et la
  zone des **lanes** sont séparées par une poignée verticale. La largeur de la
  colonne est mémorisée **en pixels** (168 px par défaut, réglable) : elle ne
  dérive pas quand la fenêtre change de taille.
- **Ordre des zones personnalisable** : une poignée **⠿** sur le **bord
  gauche** de chaque zone (visible au survol) se **glisse** sur une autre zone
  (ex. : transport en bas). Au **clavier** : focus sur le rail puis **↑/↓**.
  Le réordonnancement ne **démonte rien** : zooms, scrolls et onglets des
  Piano Rolls sont conservés.
- **Hauteur extensible** : l'app occupe exactement la hauteur de l'écran ; si
  le **projet** exige davantage (beaucoup de pistes MIDI/audio), elle **grandit**
  et la **page défile** au lieu d'écraser les zones.
- **↺** (dans le panneau supérieur) réinitialise la disposition : états
  ouverts/repliés, ordre des zones, largeur de la colonne des pistes.

## Piano Roll (intégré + modal plein écran)

- **Sélecteur de piste** dans le modal ⛶ : liste déroulante en haut pour
  sauter d'une piste à l'autre **sans fermer** — la position (tête de
  lecture, scroll horizontal, zoom, registre) est **conservée**, seules les
  notes changent
- **Barre d'outils « studio » unique** (intégré et modal ⛶, parfaitement synchronisés) :
  édition/sélection, copier/couper/coller (presse-papiers global + badge), grouper ⛓,
  vélocité/durée (slider Dur 2× plus long pour la visée), snap 🧲 + quantiser, transport local ▶, undo/redo
- **⌨️ Raccourcis clavier** : E/V = outils Édition/Sélection · Ctrl+G/U = grouper/dégrouper ·
  Q = quantiser · * = REC · 0/1/2 = tête au début / locator L / locator R · O = zoom sur la sélection ·
  Ctrl+Espace = lecture audio · Shift+Espace = lecture MIDI · G/H = zoom horizontal
- **● Rec MIDI** : enregistrement du clavier (Roland) dans la piste agrandie — décompte de
  4 temps au métronome, les notes jouées s'affichent en direct (cyan), insertion à la tête
  de lecture à l'arrêt (événements horodatés côté serveur, ordre d'appui conservé,
  repiquage ignoré). **Play-along** : au démarrage, les AUTRES pistes jouent en
  accompagnement (la piste enregistrée est exclue) ; les MUTE du mixeur choisissent ce
  qu'on entend ; le décompte et l'accompagnement sont sur la MÊME horloge serveur (aucun
  décalage) ; la lecture continue après l'arrêt du REC
- **Snap par défaut : 1 temps (1/1)** (subdivisions 1/32 → 1/1, triolets et sextolets au choix)
- **Fit vertical automatique** : le registre s'adapte au contenu de la piste à l'ouverture ;
  en **modal ⛶ plein écran**, il s'étend en plus pour **remplir toute la hauteur de l'écran**
  (fit-to-height, marge clavier à droite comprise) — 100 % de l'écran utilisé
- **Molette** : scroll vertical du registre (1 demi-ton/cran « de case en case », le clavier en marge suit) ·
  Ctrl+molette / G-H = zoom · Shift+molette = horizontal · **⛶ Scan** = zoom sur la sélection
- **Clavier en marge rétractable** (bouton 🎹 sur la marge, préférence mémorisée)
- **Copier / coller inter-pistes** : collage miroir aux mêmes emplacements, fusion annulable Ctrl+Z
- **Blocs MIDI éditables** (30/10, même menu que les blocs audio via clic droit) : **Scinder ici** (✂️, la note à cheval est partagée), Copier / Couper / Coller ici, **Dupliquer ×2 / ×4** (les copies vont dans un NOUVEAU bloc), **Supprimer** (efface définitivement les notes, Ctrl+Z pour revenir). La **bande supérieure** du bloc le fait glisser (aimanté au Snap) ; les **deux poignées de bord** resserrent la **fenêtre de lecture** sans toucher aux notes : une note qui commence hors du bloc ne joue pas, une note qui dépasse est coupée à la borne — rallonger le bloc la fait réentendre.
- Pistes 🎹 instrument et 🥁 **drums** (canal 9)

## Samples (boucles)

- Boucle d'échantillon : volume, **offset/décalage** mémorisés par sample
- **Recadrage automatique sur la grille** (v2.6.7, amélioré v2.8.1) : période forcée à un
  multiple exact de la **longueur effective d'une mesure** de la séquence — le tempo MIDI du
  rendu serveur est arrondi à la µs (`floor(60e6/tempo)`, meta event 0x51) : le WAV, le clic
  et la boucle sample partagent la même grille → **le calage est calculé UNE seule fois et
  tient indéfiniment** (fin du morceau, répétition, loop [L, R[) : la durée réelle du WAV est
  un multiple exact de la mesure effective (le serveur convertit beats → secondes avec le
  tempo MIDI arrondi, plus 60/tempo flottant qui décalait la fin du morceau et le wrap de
  ~26 µs par répétition à 133 BPM). Sample trop long **coupé**, trop court **complété par du
  silence**, fade-out anti-clic ; le sample s'arrête avec le morceau à la fin de la lecture
- Extraction WAV : le sample actif est **mixé** au morceau exporté

## 🥁 Kit de batterie perso (sampler maison)

Le bouton **🥁 Kit** de la barre d'outils du DAW ouvre l'**éditeur de kit** :
un mapping **note MIDI (table GM) → ton échantillon**, pour faire sonner la
piste Drums avec **tes propres sons** au lieu du kit standard.

- **Import** : glisse un fichier audio sur un pad (ou clique sur un pad vide) —
  **wav · mp3 · ogg · flac · m4a · aiff**, 25 Mo max. Les pads sont rangés par
  famille (grosse caisse, caisse claire, charley, cymbales, toms, percussions).
- **Réglages par pad** : gain, pan, **accordage** (tune en demi-tons), **boucle**
  (one-shot par défaut), **groupe de choke** (un pad du même groupe coupe les
  autres — ex. « hh » pour les charleys), **sensibilité à la vélocité**
  (0 = toujours à plein niveau, 1 = nuancé comme tu joues), **départ** dans
  l'échantillon en ms (saute l'attaque) et **reverse**. Un **éditeur visuel**
  affiche l'enveloppe et la durée du pad ; les pads **s'illuminent** à l'écoute
  ET pendant la lecture de la séquence.
- **Lecture** : pendant ▶ Play, la batterie est jouée par le **navigateur**
  (Web Audio) — le sampler suit le **ticker du playhead** et partage le
  **contexte audio de la lecture** (même sortie, même horloge), respecte le
  **mixeur** (mute, volume de piste ET master) et une normalisation
  anti-saturation. Le kit est aussi **mixé aux exports** (section MP3, bounce).
- **Sauvegarde** : les kits vivent côté serveur (`~/samples/drums/kits/<kit>/`,
  routes `/kits`, `/kit/<nom>`, `/kit/<nom>/duplicate`, `/kit-file/<kit>/<fichier>`) ;
  sauvegarder un kit le branche sur la piste ciblée. Un bouton **🔎 Diagnostic**
  affiche les notes de batterie jouées au navigateur, l'état du sampler et du
  contexte audio.
- **➕ Nouveau kit (vierge)** : repart de zéro (pads vides, demande confirmation
  si des modifications ne sont pas sauvegardées). **📑 Dupliquer** : copie le kit
  courant (**mapping + échantillons**, côté serveur) sous un nouveau nom.
- **Plusieurs kits dans un même morceau** : chaque **piste de percussion**
  (Drums, Percus…) a **son propre kit**, choisi dans le **Mixer** (sélecteur de
  kit + bouton **🥁** qui ouvre l'éditeur **pour cette piste**). Les grilles
  existantes (un seul kit global) sont **migrées** : leur kit s'applique à toutes
  leurs pistes de percussion.

## 🎛 MPE Modules (expression en direct)

Le bouton **🎛 MPE** (unique dans l'interface) ouvre un **menu** qui liste TOUS les modules de
contrôleurs MPE simulés (MIDI Polyphonic Expression) ; le choix ouvre la modal du module, dont
les gestes sont routés vers le serveur qui les injecte en direct dans le flux MIDI renvoyé au
clavier (Roland / FluidSynth) ou les horodate pendant un Rec.

- **Architecture modulaire** : chaque contrôleur est un module (`components/mpe/registry.ts`)
  qui fournit une MODAL complète (`{ onClose }`) — le menu (`MpeMenu.tsx`) les liste. Pour
  ajouter un contrôleur : créer sa modal puis l'ajouter à `MPE_MODULES`.
- **Modules actuels** : 🎹 Seaboard (strip tactile), 🎛 ROLI Seaboard RISE 2 (25 keywaves,
  2 octaves) et 🥁 Push 3 — pads (64 pads échantillonnés). À venir : LinnStrument, Expressive
  E Osmose.
- **Cadre commun (`ExpressionFrame`)** : sliders bend/pression/timbre, range ±2..±48 (RPN 0),
  LFO vibrato (sin/tri/carré), cible du son (Auto / Roland / PC-FluidSynth), instrument GM
  (mode PC), retour auto ou maintien, état temps réel (notes tenues, canal, REC, bend effectif).
- **Performance** : les zones de manipulation sont isolées (aucun state React pendant le
  glissé — gestes échantillonnés à ~60 Hz en rAF) → zéro re-render. La lib partagée vit dans
  `lib/mpe/` (types, api, gestures) et `lib/padBank.ts` (pads Push).

### 🎛 ROLI Seaboard RISE 2 — 25 keywaves, 2 octaves

Un « piano assombri » : touches **blanches pleine hauteur**, touches **noires plus courtes**
(~58 %, comme un vrai piano), palette **sombre à faible contraste** — le relief est sculpté par les
lumières (liserés, ombres, courbes du sommet). Un **choix de couleurs** sombres s'applique
globalement à l'instrument (5 thèmes persistés).

<img src="docs/mpe-rise2.svg" alt="ROLI Seaboard RISE 2 — gestes" width="680">

| Geste | Effet |
| --- | --- |
| Appui (Strike) | Note-on (vélocité 100), touche illuminée |
| **Pose multi-doigts** | Le moteur enregistre la hauteur exacte de **chaque doigt** et la postule comme **valeur par défaut juste** → l'accord posé est toujours parfaitement juste, même si les doigts sont à des hauteurs différentes (écrans tactiles) |
| **Glissé vertical ▲▼** | **Bend** par *translation du poignet* : haut = aigu, bas = grave (une translation d'environ ⅓ de la hauteur = bend max, range ±2..±48) |
| **Glissé horizontal ◀▶ (petit)** | **Vibrato** : l'intensité suit le décalage autour du centre de la touche (fréquence Hz + profondeur max st réglables, persistés) |
| Traverser une keywave | Glissando : la note change (note-off + note-on), comme sur le vrai Seaboard |
| Molette 🖱 | Pression / aftertouch (channel pressure) |
| Relâchement (Lift) | Note-off + retour auto du bend au centre (ou maintien) |

**Multi-touch** : chaque doigt tient sa propre note (avec son origine de pose) ; le bend et le
vibrato étant globaux côté serveur, ils suivent le **dernier doigt bougé** — au relâchement
d'un doigt, le doigt restant reprend la main.

### 🎹 Seaboard (strip tactile)

Bande tactile plein écran : **X = pitch bend**, **Y = timbre (CC74)**, molette = pression.

<img src="docs/mpe-strip.svg" alt="Seaboard strip — gestes" width="680">

- Glisser ◀ ▶ = bend (gauche = grave, droite = aigu), range ±2..±48 (RPN 0) ;
- Glisser ▲ ▼ = timbre / brillance (en haut = brillant) ;
- Retour auto au centre au relâchement (style Seaboard) ou maintien (style Osmose).

### 🥁 Push 3 — pads

Grille de **64 pads (8×8)** échantillonnés : import de samples (wav/mp3/ogg/flac/m4a/aiff),
**retrigger immédiat** (drum machine) et **couleur posable sur chaque pad** :

- **🎨 Mode peinture** : sélectionne une teinte dans la palette puis clique sur les pads pour
  leur poser **la couleur de ton choix, case par case** (persistée) ;
- **Dégradé + « Appliquer à tous »** : solide / horizontal / vertical / diagonal — le bouton
  ramène tous les pads au dégradé global ;
- **Relief convexe** : dégradé interne qui bombe chaque case (lumière en haut, ombre sur les
  bords) ;
- **🔁 Mode LOOP par défaut** : les samples **bouclent en continu** jusqu'au ■ Stop (toggle
  🔁 Loop ON/OFF, persistant — OFF = one-shot) ; un nouvel appui redéclenche la boucle ;
  métronome et boucles sur la **grille effective** du rendu (tempo MIDI µs arrondi) : le
  clic reste aligné sur le WAV de la séquence, même après des heures ;
- **🔀 Mix / ① Single** : Mix = chaque clic mixe le pad avec ceux déjà lancés ;
  Single = chaque pad coupe TOUS les autres (sources + serveur) avant de se lancer ;
  persistant ;
- **👥 Groupes de pads** : sélection successive (surlignage jaune) → « ✓ Grouper (N) » ;
  un clic sur un pad groupé déclenche TOUT le groupe au même battement (armés ensemble) ;
- **⏱ Tempo importé par pad** : détecté automatiquement à l'import (badge ⚡N, ajustable au
  survol) ;
- **🎵 Métronome synchronisé** : le premier appui démarre un métronome au tempo du pad ; tous
  les appuis suivants sont **quantifiés sur le prochain battement** (le pad s'arme en cyan et
  joue calé) ; 🔉 Son/Muet pour l'entendre ou non ;
- **🖥 / 🖧 Chemin de lecture au choix** : 🖥 Navigateur (Web Audio — synchro exacte) ou
  🖧 Serveur (ffplay côté backend, sortie audio du PC — métronome local, déclenchements
  anticipés de la latence) ; persistant ;
- **■ Stop** : arrête les pads, le métronome et les lectures serveur ;
- Clic = jouer (retrigger) · clic droit = assigner un sample · volume global.

Le déclenchement (retrigger), la quantification et le loop fonctionnent dans les DEUX chemins
de lecture (🖥 navigateur et 🖧 serveur).

<img src="docs/mpe-push.svg" alt="Push 3 — 64 pads" width="680">

## Performances (lecture temps réel)

- **Lignes de lecture en overlay** : les têtes de lecture (pistes + piano roll) sont des
  divs animées par `transform`/rAF via un store partagé hors React — plus aucun redraw de
  canvas ni re-render global à chaque tick de lecture (les canvas ne redessinent que quand
  le contenu change)
- **Ticker découplé** : le DAW ne re-rend plus à ~25 fps ; les afficheurs
  Mesure/Temps/Durée s'abonnent seuls (~10 fps), l'illumination de la piste suit à ~12 fps,
  les vumètres sont throttlés à ~10 fps
- **React.memo** sur les composants lourds (props stabilisées)

## Sauvegarde

- **Autosave local** (localStorage, debounce 800 ms + flush beforeunload) — F5 ne perd
  rien, même pendant la fenêtre d'attente : le flush écrit le **dernier état connu**
- Save / Load / Import côté serveur (JSON) ; **« Nouveau » garde le mode courant**
- **💾 Save pré-rempli** : nom du projet courant (modifiable, « sansTitre » si jamais
  enregistré) ; écraser un AUTRE fichier → confirmation « Écraser ? » ; ré-enregistrer
  la même grille = simple mise à jour
- **📂 Load** : liste légère (nom, début de grille, date — le contenu complet est chargé
  au clic via `GET /grilles/:name`) ; suppression avec **confirmation** (jamais directe)
- **Persistance complète** : grille, tempo, mesure, pistes, notes des piano rolls, pattern,
  432 Hz, boucle sample, **volume, locators [L, R[ et nom du projet** — restaurés par
  Load, Import et l'autosave (F5)
- **Import** : accepte les projets sans accords (grille vide + notes), restaure tous les réglages
  (dont la boucle sample) ; la **migration** des anciennes grilles locales est sans perte
  (collisions de noms conservées en local, jamais purgées)
- **Export ✂ [L, R[ → MP3** : conversion navigateur (320 kbit/s), nom
  `<titre>_<tempo>_<pos1>_<pos2>.mp3`
- Sérialisation centralisée dans `src/lib/grilleDoc.ts` (pur, testé)

## Post-production

- Vue PostProd : bounce des pistes MIDI en audio (WAV, avec effets) puis édition multipiste

## 🎙️ Pistes audio (enregistrement d'instrument)

Le DAW sait enregistrer l'instrument branché (ex. **Roland FP-60X
en USB** — interface audio : le son du piano arrive par le même câble, 24
bits) sur de vraies **pistes audio**, à la suite des pistes MIDI.

- **Créer** : Mixer → ➕ Piste → 🎙️ Piste audio (vierge) — lane + colonne mixeur.
- **REC** (● alterne ■ STOP) : en lecture = **à la volée** (sans précompte) ;
  à l'arrêt = 4 clics puis **play-along** au 1er temps de la mesure. Waveform
  **live** pendant la prise (bloc ambre). À l'arrêt, la prise est **ajoutée**
  (les précédentes restent), WAV **24 bits**, uploadée sur le serveur
  (`~/ChordZIC/audio/`) et sauvegardée avec la grille (doc v3 `audioTracks`).
- **Blocs éditables** : glisser (déplacer), bords (réduire/élargir — fenêtre
  sur le buffer complet), ✂️ couper au playhead, 🗑 supprimer.
- **🧬 Dupliquer un bloc** : bouton 🧬 du bloc sélectionné = **concaténation du
  bloc avec lui-même** (une copie collée juste après) ; **clic droit** sur un
  bloc = **multiduplication** avec **facteur** à saisir (le bloc est répété N
  fois à la suite). Les copies sont des clips indépendants (`duplicateClipConcat`).
- **Réordonner les pistes audio** : glisser le nom d'une piste (panneau des
  pistes) pour la déplacer au-dessus / en dessous d'une autre — comme les
  pistes MIDI ; l'ordre est partagé (lanes, mixeur) et le geste s'annule
  (Ctrl+Z).
- **Barre « 🎙️ Entrée »** : source persistée, vu-mètre (cible −18/−6 dBFS),
  **latence** ±5 ms (compensation matérielle, variable serveur
  `/audio-in-latency`), **gain** 0-24 dB + **Norm.** −1 dBFS (appliqués à
  l'arrêt, capture brute). Volume de piste par défaut 100.
- **Vumètres réels** pendant la lecture (AnalyserNode par piste).

Architecture : capture 100 % navigateur (`src/lib/recordAudio.ts` —
AudioWorklet → PCM → encodeur WAV 16/24 bits) ; modèle clips/prises
(`src/lib/audioClip.ts`, pur + testé) ; lecture multi-sources synchronisée
(`browserSynth.setAudioClips`, même horloge que la boucle sample) ; édition
UI `src/components/AudioClipEditor.tsx` ; worklet servi :
`public/recorder-worklet.js`. Backend : `POST /audio-upload` (256 Mo),
`GET /audio-files`, `GET /audio-file/:name`, `GET/POST /audio-in-latency`.

## Aide intégrée

- Bouton ❓ → **HelpModal** : documentation utilisateur complète (recherchable), **lecture
  vocale des rubriques à voix haute** (bouton 🔊, synthèse Piper locale)

![HelpModal — sommaire des rubriques](screenshots/helpmodal.png)
*HelpModal : sommaire cliquable + recherche plein texte*

![HelpModal — rubrique Capsules & structure](screenshots/helpmodal-capsules.png)
*Rubrique « 🧱 Capsules & structure » : capsules groupées par balises, largeurs ∝ durée, sections ×N*

![HelpModal — recherche filtrée](screenshots/helpmodal-recherche.png)
*Recherche : « capsules » ne garde que les rubriques pertinentes*

---

## Développement

```bash
npm install
npm run dev      # serveur de dev → http://localhost:5176
npm run build    # build de production (tsc && vite build) → dist/
npm run test     # tests unitaires (vitest)
npm run preview  # prévisualisation du build
```

## Stack

React 19 · TypeScript 5 · Vite 6 · Tailwind CSS 4 · Vitest 4 · lucide-react

## Structure

```
src/
├── components/   # ChordApp, ChordGrid, PianoRoll, DawView, PianoLivePanel,
│                 # LivePiano, LiveSettingsBar, ControlBar, ChordNowModal,
│                 # LoopControl, ClickControl, PostProdView, PlayheadLine,
│                 # TransportReadout, HelpModal, GraphChord (graphe
│                 # d'accords interactif)…
│                 # mpe/         # MPE Modules : MpeMenu (menu du bouton 🎛),
│                 #              # registry (modules), SeaboardModal, MpeStrip,
│                 #              # PushPadGrid (module Push 3 — pads)
├── lib/          # audioEngine, browserSynth, livePiano, pitchesToNotes,
│                 # chordRecognition, pianoRollEngine, playGuard, navPosition,
│                 # sampleLoop, projectClipboard, postProdEngine, playhead,
│                 # grilleDoc (sérialisation v3 : buildGrilleDoc, planMigration,
│                 #              legacyToV3, sanitizeGrilleName),
│                 # graphChordData (24 triades, familles de variantes,
│                 #              fittedRadius, cycle des quintes),
│                 # grilleInput (inputFromChords, moveChord, inputSegments,
│                 #              structuredInputFromChords — reconstruction
│                 #              qui PRÉSERVE les balises à l'édition),
│                 # chordCapsule (police du chiffrage + durée compacte des
│                 #              capsules — rien ne déborde),
│                 # grilleSections (couleurs de rubriques partagées PDF/Live)…
│                 # mpe/         # types, api (/mpe*), gestures (mapping pur)
└── types/
```

La **logique de la grille est pure et testée** (vitest, `npm run test`) :
`grilleInput` (drag, reconstruction structurée), `chordParse` (parseGrille,
grilleGroups), `chordCapsule` (capsules), `chordUtils`, `autocomplete`…
et les composants clés ont leurs tests jsdom (`ChordGrid`, `PianoLivePanel`,
`SaveLoadModal`…).

## Intégration

Le build (`dist/`) est embarqué dans le binaire standalone du backend
(`chords-server-rs --features standalone`, via `frontend_dist/`).

## 📱 Mode tactile (tablette / écran tactile)

L'appli est pensée pour le jeu au doigt (LivePiano multi-touches, keywaves ROLI,
Piano Roll…) et **neutralise les réactions parasites du navigateur/OS** sur
écran tactile :

- **Appui prolongé = menu contextuel** → désactivé (sauf champs de saisie
  et pads Push où le clic droit sert à assigner un fichier)
- **Double-tap = zoom** → désactivé (le pinch et le défilement restent possibles)
- **Sélection de texte au glissé** → désactivée (sauf champs de saisie)
- **Rebond / pull-to-refresh / halo de fin de page** → supprimé
- **Surbrillance au tap** → supprimée

Les zones de jeu (LivePiano, keywaves, Piano Roll, lanes) ont `touch-action:
none` : le doigt ne déclenche ni défilement ni zoom pendant qu'on joue.

> 💡 Windows : pour être 100 % propre, désactiver « Longue pression »
> (Paramètres → Accessibilité → Interaction → Tactile) — c'est Windows qui
> traduit l'appui prolongé en clic droit, le navigateur ne peut pas l'en empêcher.

---

## Standalone — MacBook Air & PC Windows

Le binaire standalone (backend Rust + frontend React dans UN fichier) se compile
sur la machine cible :

- **🍎 macOS (MacBook Air)** : `~/Dev/zic_dev/dev/play_chords/install_mac.sh` —
  installe Homebrew, FluidSynth, la SoundFont, Rust, compile le frontend (Node ≥ 20)
  puis le backend (`--features standalone`) et crée le lanceur `chordzic-midi`.
- **🪟 Windows 10/11 (tablette HP)** : `install_windows.ps1` (à la racine du dépôt
  `chordzic-server`) — installe Git, Rust (+ Build Tools C++), FluidSynth (exe + DLL,
  release officielle v2.6.0), la SoundFont MuseScore General Full, clone le dépôt
  (le frontend est DÉJÀ embarqué dans `frontend_dist/` → pas besoin de Node) puis
  compile. Crée `chordzic.bat` (lancement + ouverture de http://localhost:4000) et
  `chordzic-stop.bat`. Usage :
  `powershell -ExecutionPolicy Bypass -File install_windows.ps1`.

Le serveur écoute sur **http://localhost:4000** (MIDI via WinMM/CoreMIDI, sortie audio
via WASAPI/CoreAudio, rendu WAV via l'exécutable FluidSynth + SoundFont).

---

## Développement

**Eric BRUNEAU** — vibe coding Deepseek (legoeland)

*1409 tests unitaires (Vitest) — tsc strict à 0 erreur*

## Notes de version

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
