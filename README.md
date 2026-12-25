# BordelParty

Jeu de soirée : la télé (ou le PC) affiche la partie, les téléphones servent de manettes.
Premier mini-jeu : **La Fosse**, une arène où il faut éliminer les autres, dans l'ambiance « Matsuri de Sang ».

## Jouer en local

```bash
npm install
npm run dev
```

1. Sur le PC branché à la télé, ouvrez l'adresse **Network** affichée par le terminal (par exemple `http://192.168.1.52:5173`), pas `localhost`.
2. Scannez le QR avec chaque téléphone, sur le même wifi.
3. Le premier téléphone connecté est l'**hôte** : il lance la partie, la met en pause et revient au salon.

## Son et commentateur

Le navigateur bloque le son tant qu'on n'a pas cliqué : cliquez sur le bouton rouge en haut à droite de l'écran (ou appuyez sur une touche).
Touche **M** : couper ou remettre le son. Touche **V** : couper ou remettre la voix du commentateur.
Tous les sons et la musique sont générés par le navigateur ; la voix est la synthèse vocale française du système (elle est plus naturelle dans Chrome ou Edge).

## Commandes de La Fosse

- **Joystick** : se déplacer. **Saut**, **Dash** (bouscule ceux qu'on traverse).
- **Coup** : frapper, ou utiliser l'arme en main (maintenir pour la tronçonneuse).
- **Agir** : ramasser une arme, attraper un joueur puis le lancer, tirer le levier des trappes.
- Toutes les 20 à 35 secondes, un événement secoue l'arène : vent divin, saké renversé (ça glisse), pleine lune (gravité faible), pluie de lanternes en feu, livraison d'armes.
- Mort, on devient fantôme : **Coup** pousse les vivants, **Agir** près du levier ouvre les trappes.

## En ligne (GitHub Pages)

Chaque push sur `main` déclenche `.github/workflows/deploy.yml`, qui construit le site et le publie.
À faire une seule fois dans le dépôt GitHub : **Settings › Pages › Source : GitHub Actions**.

- Écran : `https://<compte>.github.io/<dépôt>/`
- Manette : le QR affiché à l'écran mène à `manette.html?c=CODE`.

## Comment c'est construit

| Dossier | Rôle |
|---|---|
| `src/ecran/` | Écran principal : salon (React) et partie (Phaser). L'écran fait office de serveur. |
| `src/manette/` | Téléphone : rejoindre, choisir son personnage, manette. |
| `src/shared/net/` | Réseau pair-à-pair (PeerJS / WebRTC) : connexion, reconnexion, envoi des commandes. |
| `src/shared/art/` | Personnages dessinés en SVG (style « Chibi Taisho »). |
| `src/shared/protocol.ts` | Les messages échangés entre l'écran et les téléphones. |
| `prototypes/` | Essais jetables (test de latence réseau). |

Le réseau passe par le serveur public gratuit de PeerJS uniquement pour mettre les appareils en relation ;
ensuite, les téléphones parlent directement à l'écran.
