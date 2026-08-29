// Output reusable, categorized image prompt templates you can copy into the
// Image tab. Payload: { category?, lang? } to narrow results.
const payload = (() => {
  try { return JSON.parse(process.argv[2] || "{}"); } catch (_) { return {}; }
})();

const fr = (payload.lang || "fr") === "fr";

const LIBRARY = {
  portrait: fr
    ? { prompt: "portrait rapproche d'une <sujet>, lumiere doree, objectif 85 mm, faible profondeur de champ, peau naturelle", negative: "flou, vetements deformes, dents en trop, artefacts" }
    : { prompt: "tight portrait of a <subject>, golden hour light, 85mm lens, shallow depth of field, natural skin", negative: "blurry, deformed clothing, extra teeth, artifacts" },
  landscape: fr
    ? { prompt: "paysage vaste <lieu> au lever du soleil, brume, lignes de fuite, couleurs chaudes, 8k, detail", negative: "ciel brouille, aberrations, sursature" }
    : { prompt: "expansive <location> landscape at sunrise, atmospheric haze, leading lines, warm tones, 8k detail", negative: "blown sky, aberrations, oversaturation" },
  cyberpunk: fr
    ? { prompt: "ruelle cyberpunk au neon, pluie, reflets sur le bitume, <personnage>, ambiance dystopique", negative: "texte, logo, animaux a 6 pattes" }
    : { prompt: "cyberpunk alley in the rain, neon glow, reflections on wet asphalt, <character>, dystopian mood", negative: "text, logo, six-fingered hands" },
  fantasy: fr
    ? { prompt: "scene fantastique <sujet>, pays des merveilles, lumiere magique, rendu painterly, couleurs riches", negative: "bas resolution, artefact, corps hors proportion" }
    : { prompt: "fantasy scene of <subject>, wonderland, magical lighting, painterly render, rich colors", negative: "lowres, artifacts, wonky proportions" },
  stillLife: fr
    ? { prompt: "nature morte <objets>, eclairage de musee, texture detaillee, tons proches, photographie", negative: "surbrillance, grain excessif" }
    : { prompt: "still life of <objects>, museum lighting, detailed texture, muted tones, photography", negative: "blown highlights, excess grain" },
  product: fr
    ? { prompt: "photo produit du <objet>, studio, eclairage doux, fond propre, rendu commercial premium", negative: "ombre dure, fond a motifs" }
    : { prompt: "studio product shot of <objet/object>, softbox lighting, clean backdrop, premium commercial render", negative: "harsh shadow, patterned backdrop" },
};

const keys = Object.keys(LIBRARY);
const wanted = payload.category ? [String(payload.category).toLowerCase()] : keys;
const out = {};
for (const k of keys) {
  if (wanted.includes(k)) out[k] = LIBRARY[k];
}

console.log(JSON.stringify({
  ok: true,
  lang: fr ? "fr" : "en",
  categories: Object.keys(out),
  templates: out,
  hint: fr
    ? "Remplacez <sujet>/<objet> entre chevrons, copiez 'prompt' dans l'onglet Image, collez 'negative' dans prompt negatif."
    : "Replace <subject>/<object>, copy 'prompt' into the Image tab, paste 'negative' as the negative prompt.",
}, null, 2));