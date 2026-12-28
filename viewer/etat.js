// État partageable de la visionneuse ↔ fragment d'adresse (« #fichier=…&genre=… ») : bâtiment ouvert,
// filtre, genres masqués et caméra. Le fragment, et non « ? » : le changer ne recharge pas la page.
// Sans DOM ni three.js : se teste hors navigateur (scripts/etat.test.js).
//
// Un fichier s'écrit par son CHEMIN : l'identifiant « eN » dépend de l'ordre des fichiers et change d'une
// analyse à l'autre. Une table porte le chemin du fichier qui la déclare, partagé avec ses voisines : son nom
// l'accompagne alors. Un bâtiment regroupé, dont le numéro change aussi, s'écrit par son premier fichier,
// sous une clé à part (« groupe », « liens-groupe ») : ce fichier a aussi sa propre fiche et ses propres liens.

// Repère stable d'un élément ou d'un bâtiment regroupé : { chemin, nom, groupe }, ou null s'il est inconnu.
// entrees : celles de recherche.js (indexer).
export function repereDe(entrees, id) {
  const exact = entrees.find((e) => e.id === id), entree = exact || entrees.find((e) => e.batiment === id);
  if (!entree) return null;
  const seul = entree.chemin && entrees.filter((e) => e.chemin === entree.chemin).length === 1;
  return { chemin: entree.chemin, nom: seul ? null : entree.nom, groupe: !exact };
}

// Entrée désignée par un repère, ou null. Sans nom, la première de ce chemin : le fichier précède ses tables.
export function trouver(entrees, repere) {
  if (!repere || (!repere.chemin && !repere.nom)) return null;
  return entrees.find((e) => e.chemin === repere.chemin && (repere.nom == null || e.nom === repere.nom)) || null;
}

// Filtres qui n'ont pas de valeur : leur seule présence les pose.
const SANS_VALEUR = ['sans-lien', 'modifies', 'boucles', 'sans-test'];

// etat : { choix: repère, filtre: { type, valeur } (valeur : un repère pour « liens »), camera: [x, y, z, cx, cy, cz] },
// chaque partie pouvant être null ; masques : genres masqués. Rend le fragment sans « # », vide quand il n'y a rien à dire.
export function ecrireEtat({ choix = null, filtre = null, masques = [], camera = null }) {
  const p = new URLSearchParams();
  if (choix) {
    p.set(choix.groupe ? 'groupe' : 'fichier', choix.chemin);
    if (choix.nom != null) p.set('nom', choix.nom);
  }
  if (filtre?.type === 'liens' || filtre?.type === 'dependants') {
    p.set(filtre.valeur.groupe ? 'liens-groupe' : filtre.type, filtre.valeur.chemin);
    if (filtre.valeur.nom != null) p.set(filtre.type + '-nom', filtre.valeur.nom);
  } else if (filtre) p.set(filtre.type, filtre.valeur ?? '1'); // ceux de SANS_VALEUR
  if (masques.length) p.set('masques', masques.join());
  if (camera) p.set('camera', camera.map((v) => Number(v.toFixed(2))).join());
  // « / » et « , » sont permis dans un fragment : l'adresse reste lisible.
  return p.toString().replace(/%2F/g, '/').replace(/%2C/g, ',');
}

// Titre de l'onglet, du plus précis au plus général : un onglet étroit n'en montre que le début.
export function titreOnglet(projet, batiment = null) {
  return [batiment, projet, 'Waferscape'].filter(Boolean).join(' · ');
}

// Lecture inverse. Ne lève jamais d'erreur : une partie absente ou mal formée vaut null (masques : liste vide).
export function lireEtat(fragment) {
  const p = new URLSearchParams(String(fragment ?? '').replace(/^#/, ''));
  const repere = (cle, cleNom) => (p.has(cle) ? { chemin: p.get(cle), nom: p.get(cleNom), groupe: cle.endsWith('groupe') } : null);
  const type = ['couche', 'genre', 'module', 'langue', 'liens', 'liens-groupe', 'dependants', ...SANS_VALEUR].find((t) => p.has(t));
  const cible = type === 'liens-groupe' ? 'liens' : type;
  const nombres = (p.get('camera') || '').split(',').map((v) => (v.trim() ? Number(v) : NaN));
  return {
    choix: repere('fichier', 'nom') || repere('groupe', 'nom'),
    filtre: !type ? null : cible === 'liens' || cible === 'dependants' ? { type: cible, valeur: repere(type, cible + '-nom') } : { type, valeur: SANS_VALEUR.includes(type) ? null : p.get(type) },
    masques: [...new Set((p.get('masques') || '').split(',').filter(Boolean))],
    camera: nombres.length === 6 && nombres.every(Number.isFinite) ? nombres : null,
  };
}
