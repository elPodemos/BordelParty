# BordelParty

Jeu de soirée : la télé (ou le PC) affiche la partie, les téléphones servent de manettes.
Deux jeux, dans l'ambiance « Matsuri de Sang » : **La Fosse**, une arène où il faut éliminer les autres, et **Action ou Vérité**.

## Jouer en local

```bash
npm install
npm run dev
```

1. Sur le PC branché à la télé, ouvrez l'adresse **Network** affichée par le terminal (par exemple `http://192.168.1.52:5173`), pas `localhost`.
2. Scannez le QR avec chaque téléphone, sur le même wifi.
3. Le premier téléphone connecté est l'**hôte** : il lance la partie, la met en pause et revient au salon.
4. Un téléphone en veille ou une page perdue ? Au bout de quelques secondes, l'écran affiche le **QR code personnel** du joueur : le scanner lui rend sa place, même depuis un autre navigateur ou un autre téléphone. Rouvrir la page suffit aussi. L'hôte peut retirer quelqu'un qui est parti.

## Son et commentateur

Le navigateur bloque le son tant qu'on n'a pas cliqué : cliquez sur le bouton rouge en haut à droite de l'écran (ou appuyez sur une touche).
Touche **M** : couper ou remettre le son. Touche **V** : couper ou remettre la voix du commentateur.
Les bruitages sont générés par le navigateur. Le commentateur et les cris des personnages sont des voix neuronales **enregistrées à l'avance** (Supertonic 3) : elles sont identiques sur tous les PC. Le menu **Volume** permet de choisir la voix (homme ou femme).
Le commentateur connaît environ 370 prénoms ([prenoms.json](src/ecran/audio/prenoms.json)) ; pour un pseudo inconnu, il annonce la couleur du joueur. Pour ajouter un pseudo ou une réplique : voir [outils/voix/generer.py](outils/voix/generer.py).
Menu **Volume** → **Effets** : « Élevés » (lueurs, contours lumineux, couleurs vives) ou « Légers » pour les PC sans vraie carte graphique. Le changement s'applique à la manche suivante.

### Musiques (libres de droits)

- Salon : « Hot Springs Town » par Kistol — CC0
- Combat : « Taiko drums (seamless loop) » par jobro — CC-BY 3.0
- Mort subite : « Blackmoor Ninjas » par Matthew Pablo — CC-BY 3.0

Détails et liens dans [public/music/CREDITS.md](public/music/CREDITS.md).

## Commandes de La Fosse

- **Joystick** : se déplacer. **Saut**, **Dash** (bouscule ceux qu'on traverse).
- **Saut** une deuxième fois en l'air : salto. Il freine une projection et rattrape une chute dans le vide ou l'eau, si on appuie tout de suite.
- **Coup** : frapper, ou utiliser l'arme en main (maintenir pour la tronçonneuse).
- **Agir** : ramasser une arme, attraper un joueur puis le lancer, actionner un levier, le gong ou le bouton du stand de tir.
- Toutes les 20 à 35 secondes, un événement secoue l'arène : vent divin, saké renversé (ça glisse), pleine lune (gravité faible), pluie de lanternes en feu, livraison d'armes.
- Mort, on devient fantôme : **Coup** pousse les vivants, **Agir** actionne les leviers, le gong et le bouton.

## Action ou Vérité

L'hôte choisit le jeu dans le salon, sur son téléphone. Il faut être au moins deux. Une roue désigne quelqu'un, qui choisit action ou vérité sur son téléphone. Ni points ni votes.

- **On écrit les cartes** : l'hôte règle le nombre de vérités et d'actions par personne (0 à 10 de chaque). C'est anonyme, on ne tombe jamais sur sa propre carte, et on peut en ajouter en cours de partie. Rien n'est enregistré.
- **Cartes du jeu** : 480 cartes prêtes ([cartes.json](src/ecran/av/cartes.json)), en six ambiances à combiner (Drôle, Trash, Coquin, Apéro, Nouvel An, Dilemmes) et trois niveaux (Tranquille, Mélangé, Osé). `{j}` y est remplacé par le nom d'un autre joueur.
- **Tours spéciaux** (désactivables), tous les 3 à 8 tours, dans les deux modes : « Qui ici… » et « Tu préfères » (tout le monde vote sur son téléphone), duo, duel et équipes (à partir de 4). Le groupe désigne le gagnant, l'hôte l'indique, et les perdants reçoivent un petit gage. 306 cartes dans [speciales.json](src/ecran/av/speciales.json) ; un dilemme s'y écrit `choix A | choix B`.
- **Chrono** : si une action annonce une durée (« pendant trente secondes », « 2 min »), même écrite par un joueur, un compte à rebours se lance depuis le téléphone.
- **Skip** change de carte, trois fois par tour (en commun pour un duo) ; pour un vote ou un défi d'équipe, c'est l'hôte qui skippe. L'hôte peut aussi passer un absent ou arrêter.

## Les pièges du Sanctuaire

- **Véranda** : la hache-pendule balaie la bande marquée ; le gong (ou le temps) lance la roue de feu.
- **Cour** : scies sur rail (grosse entaille si on est encore frais, mortelles au-delà de 35 %), presse, trappes et leur levier, feux d'artifice (cercles d'alerte), parade du dragon de papier.
- **Allée des stands** : le mur de pics avance jusqu'au bout de l'allée (montez sur un stand ou fuyez dans la cour) ; le bouton « TIR » arrose la zone de bouchons.
- **Rivière** : les carpes sautent sur ceux qui traînent sur les ponts ; le levier « PONTS » les fait s'effondrer quelques secondes.
- **Bosquet** : des bambous tombent sur la bande qui clignote.
- **Onsen** : les geysers projettent en l'air ; le bassin est bouillant.
- En feu, on prend des dégâts jusqu'à la carbonisation.

## En ligne (GitHub Pages)

Chaque push sur `main` déclenche `.github/workflows/deploy.yml`, qui construit le site et le publie.
À faire une seule fois dans le dépôt GitHub : **Settings › Pages › Source : GitHub Actions**.

- Écran : `https://<compte>.github.io/<dépôt>/`
- Manette : le QR affiché à l'écran mène à `manette.html?c=CODE`.

## Comment c'est construit

| Dossier | Rôle |
|---|---|
| `src/ecran/` | Écran principal : salon (React) et partie (Phaser). L'écran fait office de serveur. |
| `src/ecran/av/` | Action ou Vérité : règle du jeu, cartes et affichage. |
| `src/manette/` | Téléphone : rejoindre, choisir son personnage, manette. |
| `src/shared/net/` | Réseau pair-à-pair (PeerJS / WebRTC) : connexion, reconnexion, envoi des commandes. |
| `src/shared/art/` | Personnages dessinés en SVG (style « Chibi Taisho »). |
| `src/shared/protocol.ts` | Les messages échangés entre l'écran et les téléphones. |
| `prototypes/` | Essais jetables (test de latence réseau). |

Le réseau passe par le serveur public gratuit de PeerJS uniquement pour mettre les appareils en relation ;
ensuite, les téléphones parlent directement à l'écran.
