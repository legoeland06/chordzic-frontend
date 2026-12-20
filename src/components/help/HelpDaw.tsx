/**
 * Aide intégrée — HelpDaw.
 */
import React from 'react';
import { Section, Row, Key } from './ui';
import LivePiano from '../LivePiano';
import type { HelpProps } from './ui';

export default function HelpDaw({ onSpeak, speakingId }: HelpProps) {
  return (
    <>
          <Section id="controles" icon="🎛️" title="Barre de contrôle" onSpeak={onSpeak} speaking={speakingId === 'controles'}>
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
            <Row k="Tempo" v="Slider 40–260 BPM + champ numérique éditable à 2 décimales (ex. 172.65 ou 172,65) ; la balise <TEMPO 172.65> dans la grille fixe le tempo. Rangée de réglages sous la barre de contrôle, à droite de la Mesure." />
            <Row k="🎬 Visualiser les automations" v="Active le suivi des courbes de volume sur les faders du mixeur : pistes MIDI, pistes audio et Master bougent à la tête de lecture (valeur automatisée en violet, volume manuel conservé). État mémorisé." />
          </Section>

          <Section id="disposition" icon="🧱" title="Disposition (zones)" onSpeak={onSpeak} speaking={speakingId === 'disposition'}>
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

          <Section id="pdf" icon="📄" title="PDF de présentation" onSpeak={onSpeak} speaking={speakingId === 'pdf'}>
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

          <Section id="clic" icon="🥁" title="Clic (barre de transport)" onSpeak={onSpeak} speaking={speakingId === 'clic'}>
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

          <Section id="pistes" icon="🎚️" title="Pistes & réglages" onSpeak={onSpeak} speaking={speakingId === 'pistes'}>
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
            <Row k="📁 Répertoire de pistes" v="Bouton 📁 ➕ Répertoire au-dessus des pistes : autant de dossiers repliables que voulu. Glisser une piste MIDI/audio sur la ligne du répertoire la range dedans ; glisser sur l'en-tête 🎹 Pistes ou cliquer ⤴ l'en sort. Double-clic pour renommer, ✏ renommer, ✕ supprimer (les pistes restent). Le repli masque les enfants dans les noms et les lanes ; folders + folderId sont sauvegardés dans le projet." />
            <Row k="Automations" v="Lanes sous les pistes (bouton 🎚) : clic dans le vide = point, glisser = déplacer, clic droit = supprimer. Double-clic sur une transition ouvre la modale de forme : Linéaire, S, Concave, Convexe, Palier. L'axe suit le zoom et le scroll horizontal. Le bouton 🎬 Visualiser les automations fait bouger les faders (pistes + Master) à la tête de lecture." />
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

          <Section id="pianoroll" icon="🎹" title="Piano Roll" onSpeak={onSpeak} speaking={speakingId === 'pianoroll'}>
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

          <Section id="copiercoller" icon="📋" title="Copier / coller entre pistes" onSpeak={onSpeak} speaking={speakingId === 'copiercoller'}>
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
    </>
  );
}
