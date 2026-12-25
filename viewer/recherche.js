// Recherche d'un fichier ou d'une table par son nom, ou par une adresse qu'il sert : requête → résultats rangés.
// Sans DOM ni three.js : se calcule et se teste hors navigateur (scripts/recherche.test.js).
// La visionneuse (main.js) pose les résultats dans des nœuds de texte : les noms viennent du projet
// analysé, qui n'est pas de confiance, et ne sont jamais lus comme du HTML.
//
// Pas d'index : un parcours de toutes les entrées à chaque frappe. Mesuré le 17/12/2026 (Node 24,
// modèles analysés de kanboard, 1 857 éléments, et django, 2 804) : index en 4 ms au chargement,
// médiane de 0,3 ms par requête, 12 ms au pire (première requête, avant optimisation du moteur JS),
// sous une image (16,7 ms) ; la recherche suit donc la frappe, sans attendre de pause.
// Avec les adresses, le 25/12/2026 (Nexa, 2 493 entrées, 352 adresses) : 0,1 à 0,6 ms par requête.

// Forme comparable d'un texte : minuscules, sans accents, séparateurs de chemin unifiés.
export function normaliser(texte) {
  return String(texte ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\\/g, '/');
}

// Entrées cherchables d'un modèle, calculées une fois au chargement. Un bâtiment regroupé
// (regroupement.js) n'est pas une entrée : chacun de ses fichiers l'est, et `batiment` dit lequel
// surligner. Le nom du bâtiment (`dans`) accompagne le résultat : c'est lui que la ville montre.
//   { id, batiment, nom, chemin, genre, module, dans }
// Les adresses d'un fichier (`routes`, analyzer/model.js) restent sur son entrée : un fichier, un résultat.
export function indexer(model) {
  const entrees = [];
  const ajouter = (e, batiment, dans) => {
    const nom = String(e.name || e.id || e.kind || ''), chemin = String(e.path || '');
    const adresses = Array.isArray(e.routes) ? e.routes.filter((a) => typeof a === 'string' && a).map((a) => [normaliser(a), a]) : [];
    entrees.push({ id: e.id, batiment, nom, chemin, genre: e.genre ?? e.role?.kind ?? e.kind, module: e.module ?? '', dans, nomN: normaliser(nom), cheminN: normaliser(chemin), adresses });
  };
  for (const e of Array.isArray(model?.elements) ? model.elements : []) {
    if (!e || typeof e !== 'object') continue;
    if (Array.isArray(e.membres)) {
      // Un fichier d'un bâtiment regroupé garde son module d'origine (déjà porté par `membres`).
      for (const m of e.membres) if (m && typeof m === 'object') ajouter({ ...m, genre: e.kind }, e.id, e.name || e.id);
    } else ajouter({ ...e, module: e.moduleOrigine || e.module }, e.id, null);
  }
  return entrees;
}

// Rang d'une entrée pour une requête normalisée (plus petit = meilleur), ou -1 si elle ne correspond pas.
//   0 nom identique · 1 nom qui commence par la requête · 2 un mot du nom qui commence par elle
//   (après « . _ - / » ou une espace) · 3 nom qui la contient · 4 chemin qui la contient ·
//   5 adresse servie qui la contient (adressePour) · 6 requête de plusieurs mots, chacun trouvé dans le nom ou le chemin.
const DEBUT_DE_MOT = /[^a-z0-9]/;
function rang(entree, q, mots) {
  const { nomN, cheminN } = entree;
  if (nomN === q) return 0;
  const i = nomN.indexOf(q);
  if (i === 0) return 1;
  if (i > 0) {
    for (let j = i; j > 0; j = nomN.indexOf(q, j + 1)) if (DEBUT_DE_MOT.test(nomN[j - 1])) return 2;
    return 3;
  }
  if (cheminN.includes(q)) return 4;
  if (mots.length > 1 && mots.every((m) => nomN.includes(m) || cheminN.includes(m))) return 6;
  return -1;
}

// L'adresse d'une entrée qui répond le mieux à la requête : { r, a: [normalisée, d'origine] }, ou null.
// r : 0 identique · 1 commence par la requête · 2 la contient ; puis la plus courte.
function adressePour(entree, q) {
  let mieux = null;
  for (const a of entree.adresses) {
    const i = a[0].indexOf(q);
    if (i < 0) continue;
    const r = a[0] === q ? 0 : i === 0 ? 1 : 2;
    if (!mieux || r < mieux.r || (r === mieux.r && a[0].length < mieux.a[0].length)) mieux = { r, a };
  }
  return mieux;
}

// Résultats d'une requête : les `max` premiers et le nombre total de correspondances.
// Rangement : rang (le nom avant le chemin, le début avant le milieu), puis nom le plus court,
// puis ordre alphabétique du nom, puis du chemin. Requête vide : aucun résultat.
// Une requête qui commence par « / » est une adresse : celles qui répondent passent avant les noms et les chemins.
// `adresse` : celle qui a fait trouver le fichier, absente s'il l'a été par son nom ou son chemin.
export function chercher(entrees, requete, max = 20) {
  const q = normaliser(requete).trim().replace(/\s+/g, ' ');
  if (!q) return { resultats: [], total: 0 };
  const mots = q.split(' ');
  const trouves = [];
  for (const e of entrees) {
    let r = rang(e, q, mots), adresse = null;
    if (e.adresses.length && (q[0] === '/' || r < 0 || r > 5)) {
      adresse = adressePour(e, q);
      if (adresse) r = q[0] === '/' ? adresse.r - 3 : 5;
    }
    if (r >= 0 || adresse) trouves.push({ r, e, a: adresse?.a });
  }
  trouves.sort((a, b) => a.r - b.r || (a.a && b.a ? a.a[0].length - b.a[0].length : 0) || a.e.nomN.length - b.e.nomN.length
    || (a.e.nomN < b.e.nomN ? -1 : a.e.nomN > b.e.nomN ? 1 : 0)
    || (a.e.cheminN < b.e.cheminN ? -1 : a.e.cheminN > b.e.cheminN ? 1 : 0));
  const resultats = trouves.slice(0, max).map(({ e, a }) => ({ id: e.id, batiment: e.batiment, nom: e.nom, chemin: e.chemin, genre: e.genre, module: e.module, dans: e.dans, ...(a && { adresse: a[1] }) }));
  return { resultats, total: trouves.length };
}
