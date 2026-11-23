/**
 * Aide intégrée — HelpStart.
 */
import React from 'react';
import { Section, Row, Key } from './ui';
import LivePiano from '../LivePiano';
import type { HelpProps } from './ui';

export default function HelpStart({ onSpeak, speakingId }: HelpProps) {
  return (
    <>
          <Section id="demarrage" icon="🚀" title="Démarrage rapide" onSpeak={onSpeak} speaking={speakingId === 'demarrage'}>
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

          <Section id="accords" icon="🎼" title="Saisie des accords" onSpeak={onSpeak} speaking={speakingId === 'accords'}>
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

          <Section id="capsules" icon="🧱" title="Capsules & structure (Live)" onSpeak={onSpeak} speaking={speakingId === 'capsules'}>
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

          <Section id="reperes" icon="🚩" title="Piste Repères" onSpeak={onSpeak} speaking={speakingId === 'reperes'}>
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
    </>
  );
}
