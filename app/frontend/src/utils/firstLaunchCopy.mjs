// Bilingual copy for the first-launch check. It lives outside the main i18n
// catalog so the screen can be introduced without touching every language.

const EN = {
  eyebrow: "First launch",
  title: "This computer, checked",
  intro: "I looked for the three things a copied studio needs. Nothing was changed.",
  checking: "Checking the studio…",
  errorTitle: "The check did not finish",
  retry: "Try again",
  close: "Close",
  node: "Node runtime",
  nodeFound: "Found",
  nodeMissing: "Not found",
  space: "Free space",
  spaceUnknown: "Could not read the free space",
  freeOf: "free of",
  models: "Text models",
  modelOne: "model",
  modelMany: "models",
  noModel: "No text model found",
  ready: "Everything needed is here.",
  missingOne: "One thing needs attention.",
  missingMany: "things need attention.",
  readyHint: "Choose a model, load it, then write your first message.",
  footer: "This check only reads files. It never installs anything.",
  continue: "Continue to the studio",
  recheck: "Check again",
  actionNode: (platform) => {
    if (platform === "win32") return "Close the studio, then run windows.bat again from the USB drive. It downloads app/tools/node-win.";
    if (platform === "darwin") return "Close the studio, then run bash mac.sh again from the USB drive. It downloads app/tools/node-mac.";
    return "Close the studio, then run bash linux.sh again from the USB drive. It downloads app/tools/node-linux.";
  },
  actionModels: "Open Model Manager, choose Qwen2.5 0.5B (0.5 GB), press Download, wait for the end, then press Load.",
  actionSpace: "Free at least 512 MB on the USB drive, or copy the studio to a larger drive.",
  minimum: "At least 512 MB is needed.",
  downloadSmall: "Download the small model",
  downloading: "Downloading…",
  downloadStarted: "Download started. It continues in the background.",
  downloadDone: "The small model is on the stick. Open Model Manager and press Load.",
  downloadFailed: "The download did not start",
  notEnoughSpace: (needed) => `This download needs ${needed} more free space.`,
  downloadSpace: (needed, free) => `Needs ${needed}; ${free} is free.`,
};

const FR = {
  eyebrow: "Premier lancement",
  title: "Cet ordinateur, vérifié",
  intro: "J’ai cherché les trois éléments dont un studio copié a besoin. Rien n’a été modifié.",
  checking: "Vérification du studio…",
  errorTitle: "La vérification n’a pas abouti",
  retry: "Réessayer",
  close: "Fermer",
  node: "Runtime Node",
  nodeFound: "Trouvé",
  nodeMissing: "Absent",
  space: "Espace libre",
  spaceUnknown: "Impossible de lire l’espace libre",
  freeOf: "libres sur",
  models: "Modèles texte",
  modelOne: "modèle",
  modelMany: "modèles",
  noModel: "Aucun modèle texte trouvé",
  ready: "Tout ce qu’il faut est présent.",
  missingOne: "Un point demande votre attention.",
  missingMany: "points demandent votre attention.",
  readyHint: "Choisissez un modèle, chargez-le, puis écrivez votre premier message.",
  footer: "Cette vérification lit seulement les fichiers. Elle n’installe rien.",
  continue: "Continuer vers le studio",
  recheck: "Vérifier encore",
  actionNode: (platform) => {
    if (platform === "win32") return "Fermez le studio, puis relancez windows.bat depuis la clé USB. Le runtime Node sera téléchargé dans app/tools/node-win.";
    if (platform === "darwin") return "Fermez le studio, puis relancez bash mac.sh depuis la clé USB. Le runtime Node sera téléchargé dans app/tools/node-mac.";
    return "Fermez le studio, puis relancez bash linux.sh depuis la clé USB. Le runtime Node sera téléchargé dans app/tools/node-linux.";
  },
  actionModels: "Ouvrez le Gestionnaire de modèles, choisissez Qwen2.5 0.5B (0,5 GB), cliquez sur Télécharger, attendez la fin, puis cliquez sur Charger.",
  actionSpace: "Libérez au moins 512 MB sur la clé USB, ou copiez le studio sur un disque plus grand.",
  minimum: "Au moins 512 MB sont nécessaires.",
  downloadSmall: "Télécharger le petit modèle",
  downloading: "Téléchargement…",
  downloadStarted: "Téléchargement lancé. Il continue en arrière-plan.",
  downloadDone: "Le petit modèle est sur la clé. Ouvrez la Gestion des modèles et cliquez sur Charger.",
  downloadFailed: "Le téléchargement n’a pas démarré",
  notEnoughSpace: (needed) => `Il manque ${needed} d’espace libre pour ce téléchargement.`,
  downloadSpace: (needed, free) => `Nécessite ${needed} ; ${free} libres.`,
};

export const FIRST_LAUNCH_LANGUAGES = ["en", "fr"];

export function firstLaunchCopy(language = "en") {
  return language === "fr" ? FR : EN;
}

export function firstLaunchLanguage(value) {
  const id = String(value || "").slice(0, 2).toLowerCase();
  return id === "fr" ? "fr" : "en";
}
