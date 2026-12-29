const TEXTS = {
  en: {
    ask: "Ask me something", send: "Send", choose: "Which room is this screen in?",
    none: "Create a room in Home Assistant first: Settings, then Areas.",
    failed: "The lamp isn't answering me.", stuck: "The shutter isn't answering me.", error: "I couldn't do it. Try again.",
    call: "Call the mascot here", away: "Call it here", settings: "Appearance", mascot: "Mascot",
    room: "Room", decor: "Decor of this room", auto: "Automatic", close: "Close",
    full: "Full screen", menu: "Menu", height: "Height (pixels)", input: "Show the text field",
    notready: "The mascot is not ready. Is the integration installed?", webgl: "This screen cannot show 3D.",
    wander: "Walks from room to room", weather: "Weather in the window", yes: "Yes", no: "No", where: (room) => `It is in: ${room}. Call it`,
    second: "Another screen in this room already shows the mascot.",
  },
  fr: {
    ask: "Demande-moi quelque chose", send: "Envoyer", choose: "Dans quelle pièce est cet écran ?",
    none: "Crée d'abord une pièce dans Home Assistant : Paramètres, puis Pièces.",
    failed: "La lampe ne me répond pas.", stuck: "Le volet ne me répond pas.", error: "Je n'ai pas réussi. Réessaie.",
    call: "Appeler la mascotte ici", away: "L'appeler ici", settings: "Apparence", mascot: "Mascotte",
    room: "Pièce", decor: "Décor de cette pièce", auto: "Automatique", close: "Fermer",
    full: "Plein écran", menu: "Menu", height: "Hauteur (pixels)", input: "Afficher la zone de texte",
    notready: "La mascotte n'est pas prête. L'intégration est-elle installée ?", webgl: "Cet écran ne peut pas afficher la 3D.",
    wander: "Se promène de pièce en pièce", weather: "Météo par la fenêtre", yes: "Oui", no: "Non", where: (room) => `Elle est partie : ${room}. L'appeler`,
    second: "Un autre écran de cette pièce montre déjà la mascotte.",
  },
};
export const texts = (language = "en") => TEXTS[language.slice(0, 2)] ?? TEXTS.en;
