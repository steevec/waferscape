// Ce que dit la fiche d'un élément sélectionné : noms affichés, lignes de description, liens.
// Sans DOM ni three.js : tout se calcule et se teste hors navigateur (scripts/fiche.test.js).
// La visionneuse (main.js) ne fait que poser ces résultats dans des nœuds de texte : le nom et le
// chemin viennent du projet analysé, qui n'est pas de confiance, et ne sont jamais lus comme du HTML.

// Le genre, par la lumière qu'il porte. Libellés communs à toutes les langues de l'analyseur (PHP,
// JS/TS, Python, SQL, HTML, CSS) : le genre dit le rôle du fichier, jamais sa langue.
export const NOMS = { entry: 'Interface (cœur)', page: 'Page / vue', component: 'Composant', style: 'Feuille de style', class: 'Classe', functions: 'Fonctions', routes: 'Routes / API', test: 'Tests', model: 'Accès aux données', table: 'Table de base' };
export const COUCHES = { interface: 'Interface', front: 'Front', server: 'Serveur', data: 'Données', database: 'Base de données' };

// Clés de `features` (analyzer/model.js, traits ; demo/generate-demo.js). Une clé inconnue ne s'affiche pas.
const NOMS_TRAIT = {
  pages: 'pages', scripts: 'scripts', styles: 'feuilles de style', fetch: 'appels réseau', events: 'événements', dom: 'opérations DOM',
  externalCalls: 'appels externes', sql: 'requêtes SQL', methods: 'méthodes', routes: 'routes', tables: 'tables citées', functions: 'fonctions', tests: 'tests',
  columns: 'colonnes', foreignKeys: 'clés étrangères', rows: 'lignes de données',
};

// Genre d'un lien, dit par l'élément sélectionné : ce qu'il fait (lien sortant), ce qu'on lui fait (entrant).
export const NOMS_LIEN = {
  include: ['Inclut', 'Inclus dans'], import: ['Importe', 'Importé par'], http: ['Appelle (HTTP)', 'Appelé par (HTTP)'],
  call: ['Appelle', 'Appelé par'], sql: ['Interroge (SQL)', 'Interrogé par (SQL)'], fk: ['Référence (clé étrangère)', 'Référencé par (clé étrangère)'],
};

const nomDe = (e) => e?.name || e?.id || e?.kind || '';
const nombre = (v) => v.toLocaleString('fr-FR');

// Lignes de description de l'élément : [libellé, valeur]. Une valeur absente ne donne pas de ligne ;
// une couche ou un genre inconnu s'affiche tel quel.
export function lignesDe(e) {
  const lignes = [];
  if (e.layer) lignes.push(['Couche', COUCHES[e.layer] || e.layer]);
  lignes.push(['Genre', NOMS[e.kind] || e.kind]);
  // Le cœur (module « * ») est à tout le monde : la ligne ne le distinguerait de rien.
  if (e.module && e.module !== '*') lignes.push(['Module', e.module]);
  if (Number.isFinite(e.lines)) lignes.push([e.kind === 'table' ? 'Colonnes' : 'Lignes', nombre(e.lines)]);
  if (Number.isFinite(e.complexity)) lignes.push(['Complexité', Math.round(e.complexity * 100) + ' %']);
  return lignes;
}

// Traits de l'élément, une mention chacun (« 12 méthodes »). Un trait nul dit « aucun » : la fiche n'encombre pas.
export function traitsDe(e) {
  const mentions = [];
  for (const [cle, valeur] of Object.entries(e.features || {})) {
    if (NOMS_TRAIT[cle] && Number.isFinite(valeur) && valeur > 0) mentions.push(`${nombre(valeur)} ${NOMS_TRAIT[cle]}`);
  }
  return mentions;
}

// Liens qui concernent un élément, groupés par autre bout et par genre.
//   sortants : [{ autre, kind, n }] — ce que l'élément fait aux autres (from === id)
//   entrants : ce que les autres lui font (to === id)
// n compte les liens identiques entre les deux mêmes éléments. Un lien vers un élément que le
// modèle ne contient plus est ignoré : sa fiche n'aurait rien à montrer.
// Tri par nom de l'autre bout, puis par genre. Les deux tableaux sont neufs à chaque appel : la
// visionneuse les demande une fois par sélection, jamais par image.
export function liensDe(model, id) {
  const presents = new Set((model.elements || []).map((e) => e.id));
  const groupes = new Map();
  const ajouter = (sens, kind, autre) => {
    const cle = sens + '\u0000' + kind + '\u0000' + autre;
    const g = groupes.get(cle);
    if (g) g.n++; else groupes.set(cle, { sens, kind, autre, n: 1 });
  };
  for (const l of model.links || []) {
    if (l.from === id && presents.has(l.to)) ajouter('sortant', l.kind, l.to);
    if (l.to === id && presents.has(l.from)) ajouter('entrant', l.kind, l.from);
  }
  const parId = new Map((model.elements || []).map((e) => [e.id, e]));
  const parNom = (a, b) => nomDe(parId.get(a.autre)).localeCompare(nomDe(parId.get(b.autre)), 'fr') || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0);
  const tri = (sens) => [...groupes.values()].filter((g) => g.sens === sens).sort(parNom);
  return { sortants: tri('sortant'), entrants: tri('entrant') };
}
