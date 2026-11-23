/**
 * Aide intégrée — HelpLive.
 */
import React from 'react';
import { Section, Row, Key, Figure } from './ui';
import LivePiano from '../LivePiano';
import mpeRise2Svg from '../../../docs/mpe-rise2.svg?raw';
import mpeStripSvg from '../../../docs/mpe-strip.svg?raw';
import mpePushSvg from '../../../docs/mpe-push.svg?raw';
import type { HelpProps } from './ui';

export default function HelpLive({ onSpeak, speakingId }: HelpProps) {
  return (
    <>
          <Section id="livepiano" icon="🎹" title="LivePiano" onSpeak={onSpeak} speaking={speakingId === 'livepiano'}>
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

          <Section id="graphchord" icon="🕸️" title="GraphChord" onSpeak={onSpeak} speaking={speakingId === 'graphchord'}>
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

          <Section id="mpe" icon="🎛" title="MPE — expression" onSpeak={onSpeak} speaking={speakingId === 'mpe'}>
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

          <Section id="push3" icon="🥁" title="Push 3 — pads" onSpeak={onSpeak} speaking={speakingId === 'push3'}>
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
    </>
  );
}
