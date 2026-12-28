# Home Mascotte

Une petite mascotte en 3D qui vit sur les écrans de la maison. On lui demande
quelque chose, elle le fait : pour allumer la lumière, elle tire le fil de la lampe.

*English summary: a single 3D mascot that lives on your Home Assistant screens and
acts out what Assist does. Code and [model guide](docs/MODELS.md) are in English.*

**Version 0.1 : première étape.** Demandes écrites et geste pour les lampes. La
voix, les volets et le chauffage viendront ensuite.

## Installer

Il faut Home Assistant 2026.10 ou plus récent, et au moins une pièce avec une lampe
exposée à Assist (Paramètres > Assistants vocaux > Exposer).

1. Copie le dossier `custom_components/home_mascotte` dans le dossier
   `custom_components` de ta configuration Home Assistant (crée-le s'il manque).
2. Redémarre Home Assistant.
3. Paramètres > Appareils et services > Ajouter une intégration > **Home Mascotte**.
4. Ouvre **Mascotte** dans le menu et choisis la pièce de l'écran.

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

## Comment ça marche

Home Assistant décide, les écrans jouent. L'intégration confie la demande à Assist,
guette la commande envoyée à la lampe, puis attend que la lampe ait vraiment changé
avant de faire tirer le fil. Sans confirmation au bout de 3 secondes, le fil reste
dans la main de la mascotte.

## Développer

```sh
npm ci
npm run models   # redessine les modèles 3D
npm run build    # construit l'affichage dans custom_components/home_mascotte/www
python -m pytest
```

Licence MIT.
