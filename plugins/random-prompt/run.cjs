// Random photorealistic image prompt generator.
// Payload (JSON, argv[2]):
//   { count: 3, lang: "fr" }  -> return that many prompts in French (default EN).
// The list below is SFW but artistically expressive; swap/extend to taste.
const payload = (() => {
  try { return JSON.parse(process.argv[2] || "{}"); } catch (_) { return {}; }
})();

const count = Math.min(Math.max(parseInt(payload.count, 10) || 1, 1), 20);
const fr = (payload.lang || "fr") === "fr";

const SUBJECTS = [
  "portrait of a young woman", "cinematic close-up of a man", "landscape at golden hour",
  "street scene in rain at night", "moody forest path in fog", "desert dune at sunrise",
  "cyberpunk city alley", "snowy mountain range", "calm ocean with pale light",
  "artist in a sunlit studio", "old european library", "neon-lit subway platform",
  "field of wildflowers", "vintage car on a coastal road", "cafe terrace in the morning",
  "fisherman at dawn on a lake", "starry desert night", "red-lit industrial warehouse",
  "silhouette on a rooftop at dusk", "lonely country road in autumn",
];
const SUBJECTS_FR = [
  "portrait d'une jeune femme", "gros plan cinematique d'un homme", "paysage a l'heure doree",
  "scene de rue sous la pluie la nuit", "sentier forestier brumeux", "dune de desert au lever du soleil",
  "ruelle cyberpunk", "chaine de montagnes enneigee", "ocean calme sous une lumiere pale",
  "artiste dans un atelier ensoleille", "vieille bibliotheque europeenne", "quai de metro neons",
  "champ de fleurs sauvages", "voiture ancienne sur une route cotiere", "terrasse de cafe au matin",
  "pecheur a l'aube sur un lac", "nuit etoilee dans le desert", "entrepot industriel a la lumiere rouge",
  "silhouette sur un toit au crepuscule", "route de campagne en automne",
];
const STYLES = [
  "photorealistic, 85mm, shallow depth of field, dramatic rim lighting",
  "ultra detailed, 8k, soft cinematic lighting, film grain",
  "sharp focus, atmospheric haze, warm golden light, high contrast",
  "editorial photography, natural light, muted colors, medium format",
];
const QUALITY_FR = ["photorealiste, objectif 85 mm, faible profondeur de champ, eclairage dramatique",
  "ultra detaille, 8K, eclairage cinema doux, grain de film",
  "nettete parfaite, brume atmospherique, lumiere chaude, fort contraste",
  "photographie editoriale, lumiere naturelle, couleurs douces, moyen format",
];
const NEGATIVES = [
  "blurry, watermark, lowres, deformed, bad anatomy",
  "oversaturated, cartoon, extra fingers, jpeg artifacts",
  "distorted, grainy, text, logo, aliasing",
];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

const prompts = [];
for (let i = 0; i < count; i++) {
  const subjects = fr ? SUBJECTS_FR : SUBJECTS;
  const styles = fr ? QUALITY_FR : STYLES;
  prompts.push({
    prompt: `${pick(subjects)}, ${pick(styles)}`,
    negative_prompt: pick(NEGATIVES),
    lang: fr ? "fr" : "en",
  });
}

console.log(JSON.stringify({
  ok: true,
  count: prompts.length,
  lang: fr ? "fr" : "en",
  prompts,
  hint: "Copy one prompt into the Image tab, or use a batch like count:5.",
}, null, 2));