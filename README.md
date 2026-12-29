# Home Mascotte

Une petite mascotte en 3D qui vit sur les écrans de la maison. On lui demande
quelque chose, elle le fait : pour allumer la lumière, elle tire le fil de la lampe ;
pour ouvrir les volets, elle tourne une manivelle.

*English summary: a single 3D mascot that lives on your Home Assistant screens and
acts out what Assist does. Code and [model guide](docs/MODELS.md) are in English.*

Demandes à la voix ou par écrit, gestes pour les lampes et les volets, et une mascotte
qui vit toute seule.

## Installer

Il faut Home Assistant 2026.10 ou plus récent, et au moins une pièce avec une lampe
exposée à Assist (Paramètres > Assistants vocaux > Exposer).

[![Ajouter à Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Arysis&repository=homeMascotte&category=integration)

1. Clique sur le bouton ci-dessus, ou va dans Paramètres > Marketplace > **Ajouter grâce
   à un lien** et colle `https://github.com/Arysis/homeMascotte`. Puis **Installer**. Home Assistant
   demande une seule fois de relier un compte GitHub. Avant la version 2026.11,
   passe par HACS > Dépôts personnalisés, type Intégration.
2. Redémarre Home Assistant.
3. Paramètres > Appareils et services > Ajouter une intégration > **Home Mascotte**.
4. Ouvre **Mascotte** dans le menu et choisis la pièce de l'écran.

**Mettre à jour** : Paramètres > Mises à jour, puis redémarre Home Assistant. Les
écrans se rechargent tout seuls.

## Utiliser

- **Page complète** : `/mascotte/<pièce>`. Chaque écran garde sa propre adresse, et
  le bouton en haut à droite passe en plein écran.
- **Carte** : dans un dashboard, ajoute la carte « Home Mascotte » et choisis sa pièce.
- **Deux pièces sur un PC** : ouvre deux fenêtres côte à côte, une par pièce. Un
  écran sans mascotte propose de l'appeler.
- **Apparence** : le bouton palette change la mascotte et le décor de la pièce.
- **Tes propres modèles** : voir [docs/MODELS.md](docs/MODELS.md).
- **Automatisations** : `select.mascotte_piece` déplace la mascotte et
  `sensor.mascotte_humeur` dit ce qu'elle fait.

## Lui parler

Tout vient de l'assistant préféré de Home Assistant (Paramètres > Assistants vocaux) : la
reconnaissance vocale, le mot de réveil et la voix.

- **Micro** : appuie dessus et parle. Un second appui annule.
- **Oreille** : l'écran attend le mot de réveil choisi dans Assist, « Okay Nabu » par
  exemple. La mascotte accourt dans la pièce où on l'a dit. Ce choix se fait écran par
  écran, et il est gardé.
- **Voix** : celle d'Assist. Le bouton palette permet d'en prendre une autre parmi
  toutes celles de Home Assistant, y compris une voix personnelle ajoutée par une
  intégration, ou aucune.

Un nom de pièce ou d'appareil mal entendu, « coulour » pour « couloir », est retrouvé
quand Assist ne comprend pas la demande. Dans le doute entre deux noms, ou pour une
serrure ou une alarme, elle ne devine pas.

Il faut :

- une adresse sécurisée (`https`), par exemple celle de Nabu Casa : les navigateurs ne
  prêtent pas le micro à une adresse `http` du réseau local ;
- pour l'oreille, un moteur de mot de réveil côté Home Assistant, comme l'app
  openWakeWord, choisi dans l'assistant.

Tant que l'oreille est allumée et la page visible, le son du micro va en continu à ton
Home Assistant, qui y cherche le mot de réveil. Page cachée ou oreille éteinte, le micro est rendu.

## Par la fenêtre

La fenêtre du décor montre le vrai dehors : le soleil suit sa course du matin au soir, la
nuit tombe à la bonne heure, et il pleut, neige ou tonne quand c'est le cas chez toi. La
lumière de la pièce suit. C'est un décor : aucun chiffre n'est affiché.

Le dehors est un monde 3D à part, autour de la maison : il marche avec tous les décors,
les tiens compris.

Il faut le soleil et une météo dans Home Assistant, présents dans la plupart des
installations. S'il y a plusieurs météos, le bouton palette permet de choisir.

## Les volets

« Ouvre les volets », « ferme les volets », « ouvre les volets à 50 % » : elle va à la
manivelle et la tourne, et le volet du décor suit la vraie position du tien. Volets,
stores et rideaux comptent ; portes de garage et portails, non.

Il faut que le volet soit exposé à Assist et rangé dans la pièce de l'écran. Un volet
bougé à la main ou par une automatisation bouge aussi dans le décor, sans la mascotte.

## Sa vie à elle

- **De pièce en pièce** : toutes les 30 à 90 secondes, elle peut partir vers une autre
  pièce qui a un écran ouvert et visible, plutôt là où la lumière est allumée. Elle
  sort d'un écran avant d'entrer dans l'autre.
- **Dans sa pièce** : elle se promène, s'assoit, regarde par la fenêtre, danse, salue.
- **Avec toi** : elle reste au moins 25 secondes après une demande, et s'approche quand
  tu commences à écrire.
- **La nuit** : lumière éteinte et 10 minutes sans demande, elle s'endort. La lumière ou
  une demande la réveille.
- **Pour qu'elle reste en place** : bouton palette, ou `switch.mascotte_promenade`.

## Comment ça marche

Home Assistant décide, les écrans jouent. L'intégration confie la demande à Assist,
guette la commande envoyée à la lampe, puis attend que la lampe ait vraiment changé
avant de faire tirer le fil. Sans confirmation au bout de 3 secondes, le fil reste
dans la main de la mascotte. Un volet est plus lent : elle attend sa réponse jusqu'à
45 secondes. Un moteur qui ne répond jamais (radio à sens unique) est cru sur parole.

## Développer

```sh
npm ci
npm run models   # redessine les modèles 3D
npm run build    # construit l'affichage dans custom_components/home_mascotte/www
python -m pytest
```

Home Assistant propose une mise à jour à chaque changement de `main` : développe sur une
autre branche. Pour une nouvelle version, change `version` dans `manifest.json` et
`const.py`, lance `npm run build`, puis fusionne dans `main`.

Licence MIT.
