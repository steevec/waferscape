import { retoursDe } from './boucles.js';
import { langagesDe } from './langages.js';
import { langue, texte, pourcentage } from './langue.js';

// Ce que dit la fiche d'un élément sélectionné : noms affichés, lignes de description, liens.
// Sans DOM ni three.js : tout se calcule et se teste hors navigateur (scripts/fiche.test.js).
// La visionneuse (main.js) ne fait que poser ces résultats dans des nœuds de texte : le nom et le
// chemin viennent du projet analysé, qui n'est pas de confiance, et ne sont jamais lus comme du HTML.

// Le genre, par la lumière qu'il porte. Libellés communs à toutes les langues de l'analyseur (PHP,
// JS/TS, Python, C#, Razor, Dart, Shell, PowerShell, Batch, SQL, HTML, CSS) : le genre dit le rôle du fichier, jamais sa langue.
export const NOMS = { entry: texte('Interface (core)', 'Interface (cœur)'), page: texte('Page / view', 'Page / vue'), component: texte('Component', 'Composant'), style: texte('Stylesheet', 'Feuille de style'), class: texte('Class', 'Classe'), functions: texte('Functions', 'Fonctions'), routes: 'Routes / API', test: 'Tests', model: texte('Data access', 'Accès aux données'), table: texte('Database table', 'Table de base') };
export const COUCHES = { interface: 'Interface', front: texte('Front end', 'Front'), server: texte('Server', 'Serveur'), data: texte('Data', 'Données'), database: texte('Database', 'Base de données') };

// Clés de `features` (analyzer/model.js, traits ; demo/generate-demo.js) : [singulier, pluriel]. Une clé inconnue ne s'affiche pas.
export const NOMS_TRAIT = {
  pages: ['page', 'pages'], scripts: ['script', 'scripts'], styles: [texte('stylesheet', 'feuille de style'), texte('stylesheets', 'feuilles de style')],
  fetch: [texte('network call', 'appel réseau'), texte('network calls', 'appels réseau')], events: [texte('event', 'événement'), texte('events', 'événements')], dom: [texte('DOM operation', 'opération DOM'), texte('DOM operations', 'opérations DOM')],
  externalCalls: [texte('external call', 'appel externe'), texte('external calls', 'appels externes')], sql: [texte('SQL query', 'requête SQL'), texte('SQL queries', 'requêtes SQL')], methods: [texte('method', 'méthode'), texte('methods', 'méthodes')],
  routes: ['route', 'routes'], tables: [texte('referenced table', 'table citée'), texte('referenced tables', 'tables citées')], functions: [texte('function', 'fonction'), texte('functions', 'fonctions')], tests: ['test', 'tests'],
  columns: [texte('column', 'colonne'), texte('columns', 'colonnes')], foreignKeys: [texte('foreign key', 'clé étrangère'), texte('foreign keys', 'clés étrangères')], rows: [texte('data row', 'ligne de données'), texte('data rows', 'lignes de données')],
};

// Genre d'un lien, dit par l'élément sélectionné : ce qu'il fait (lien sortant), ce qu'on lui fait (entrant).
export const NOMS_LIEN = {
  include: [texte('Includes', 'Inclut'), texte('Included in', 'Inclus dans')], import: [texte('Imports', 'Importe'), texte('Imported by', 'Importé par')], http: [texte('Calls (HTTP)', 'Appelle (HTTP)'), texte('Called by (HTTP)', 'Appelé par (HTTP)')],
  call: [texte('Calls', 'Appelle'), texte('Called by', 'Appelé par')], path: [texte('Points to', 'Désigne'), texte('Pointed to by', 'Désigné par')], sql: [texte('Queries (SQL)', 'Interroge (SQL)'), texte('Queried by (SQL)', 'Interrogé par (SQL)')], fk: [texte('References (foreign key)', 'Référence (clé étrangère)'), texte('Referenced by (foreign key)', 'Référencé par (clé étrangère)')],
};

const nomDe = (e) => e?.name || e?.id || e?.kind || '';
const nombre = (v) => v.toLocaleString(langue);
export function compteDependants({ fichiers, tests }) {
  const pluriel = (n) => (langue === 'fr' ? n > 1 : n !== 1) ? 's' : '';
  return `${nombre(fichiers)} ${texte('file', 'fichier')}${pluriel(fichiers)}, ${nombre(tests)} test${pluriel(tests)}`;
}
// Taille d'un élément, accordée : « 1 ligne », « 12 lignes », « 3 colonnes » pour une table.
export const tailleDe = (n, kind) => `${nombre(n)} ${kind === 'table' ? NOMS_TRAIT.columns[n === 1 ? 0 : 1] : n === 1 ? texte('line', 'ligne') : texte('lines', 'lignes')}`;

// Genre affiché. Un serveur ou un script placé au cœur faute de page d'entrée porte `role`, sa couche et
// son genre réels (analyzer/model.js) : c'est eux qui se lisent, avec la mention de sa place.
export const genreDe = (e) => e.role ? (NOMS[e.role.kind] || e.role.kind) + texte(' (at the city core)', ' (au cœur de la ville)') : NOMS[e.kind] || e.kind;

// Lignes de description de l'élément : [libellé, valeur]. Une valeur absente ne donne pas de ligne ;
// une couche ou un genre inconnu s'affiche tel quel. `nonTestes` : ids de sans-test.js ; un bâtiment regroupé le dit dans son contenu.
export function lignesDe(e, nonTestes = null) {
  const lignes = [];
  const couche = e.role?.layer || e.layer;
  if (couche) lignes.push([texte('Layer', 'Couche'), COUCHES[couche] || couche]);
  lignes.push([texte('Kind', 'Genre'), genreDe(e)]);
  const langages = langagesDe(e);
  if (langages.length) lignes.push([langages.length > 1 ? texte('Languages', 'Langues') : texte('Language', 'Langue'), langages.join(', ')]);
  // Le cœur (module « * ») est à tout le monde : la ligne ne le distinguerait de rien.
  if (e.module && e.module !== '*') lignes.push(['Module', e.module]);
  if (e.moduleOrigine) lignes.push([texte('Original module', 'Module d’origine'), e.moduleOrigine]);
  // Bâtiment regroupé (regroupement.js) : lignes additionnées, complexité de son fichier le plus complexe.
  if (Array.isArray(e.membres)) lignes.push([texte('Contains', 'Regroupe'), `${nombre(e.membres.length)} ${e.kind === 'table' ? 'tables' : texte('files', 'fichiers')}`]);
  if (Number.isFinite(e.lines)) lignes.push([e.kind === 'table' ? texte('Columns', 'Colonnes') : texte('Lines', 'Lignes'), nombre(e.lines)]);
  if (Number.isFinite(e.complexity)) lignes.push([Array.isArray(e.membres) ? texte('Peak complexity', 'Complexité (la plus forte)') : texte('Complexity', 'Complexité'), pourcentage(e.complexity)]);
  // Commits des 12 derniers mois qui ont modifié le fichier (analyzer/git.js).
  if (Number.isFinite(e.commits) && e.commits > 0) lignes.push([texte('History', 'Historique'), texte(`Modified ${e.commits === 1 ? 'once' : nombre(e.commits) + ' times'} in 12 months`, `Modifié ${nombre(e.commits)} fois en 12 mois`)]);
  // Fichier changé depuis le dernier commit (analyzer/git.js) ; un bâtiment regroupé le dit dans son contenu.
  if (e.modified) lignes.push(['Git', texte('Uncommitted changes', 'Modifié depuis le dernier commit')]);
  if (nonTestes?.has(e.id)) lignes.push(['Tests', texte('No test imports it, even indirectly', 'Aucun test ne l’importe, même indirectement')]);
  return lignes;
}

// Contenu d'un bâtiment regroupé, dans l'ordre des chemins : [{ id, nom, chemin, detail }] ; au-delà de
// `max`, `reste` dit combien ne sont pas listés. Un module d'origine différent du secteur est rappelé
// (secteur « autres modules »). Liste vide pour un bâtiment d'un seul élément.
// `cherche` (id d'un membre, dont on vient de quitter la fiche) marque ce fichier (`cherche: true`) ;
// s'il tombe au-delà des `max` listés, il prend la tête de la liste pour rester visible.
// `isoles` (filtre.js, sansLien) : ids sans aucun lien détecté ; ces fichiers le disent dans leur détail, et
// `sansLien` les compte tous, même au-delà des `max` listés. `modifies` : de même pour les fichiers changés selon git,
// `enBoucle` (boucles.js) pour ceux qui dépendent les uns des autres en boucle, `nonTestes` (sans-test.js)
// pour ceux qu'aucun test n'importe.
export function membresDe(e, max = 200, cherche = null, isoles = null, modifies = null, enBoucle = null, nonTestes = null) {
  const membres = Array.isArray(e?.membres) ? e.membres : [];
  let choisis = membres.slice(0, max);
  const rang = cherche == null ? -1 : membres.findIndex((m) => m.id === cherche);
  if (rang >= max && max > 0) choisis = [membres[rang], ...choisis.slice(0, max - 1)];
  const liste = choisis.map((m) => ({
    id: m.id,
    nom: m.name || m.id || '',
    chemin: m.path || '',
    detail: [Number.isFinite(m.lines) ? tailleDe(m.lines, e.kind) : '', m.module && m.module !== e.module ? m.module : '', isoles?.has(m.id) ? texte('no link', 'sans lien') : '', modifies?.has(m.id) ? texte('modified', 'modifié') : '', enBoucle?.has(m.id) ? texte('in a loop', 'en boucle') : '', nonTestes?.has(m.id) ? texte('no test', 'sans test') : ''].filter(Boolean).join(' · '),
    cherche: rang >= 0 && m === membres[rang],
  }));
  const compter = (ids) => (ids ? membres.filter((m) => ids.has(m.id)).length : 0);
  return { liste, reste: Math.max(0, membres.length - liste.length), sansLien: compter(isoles), modifies: compter(modifies), enBoucle: compter(enBoucle), sansTest: compter(nonTestes) };
}

// La boucle d'un fichier (boucles.js) : { total, autres: [{ id, nom, chemin }], reste }, les autres par nom, `max` au
// plus ; null s'il n'est dans aucune. parId : les fichiers d'avant le regroupement.
export function boucleDe(groupes, id, parId, max = 200) {
  const groupe = groupes.get(id);
  if (!groupe) return null;
  const autres = groupe.filter((x) => x !== id).map((x) => ({ id: x, nom: nomDe(parId.get(x)) || x, chemin: parId.get(x)?.path || '' }))
    .sort((a, b) => a.nom.localeCompare(b.nom, langue) || (a.chemin < b.chemin ? -1 : 1));
  return { total: groupe.length, autres: autres.slice(0, max), reste: Math.max(0, autres.length - max) };
}

// Traits de l'élément, une mention chacun (« 12 méthodes »). Un trait nul dit « aucun » : la fiche n'encombre pas.
export function traitsDe(e) {
  const mentions = [];
  for (const [cle, valeur] of Object.entries(e.features || {})) {
    if (NOMS_TRAIT[cle] && Number.isFinite(valeur) && valeur > 0) mentions.push(`${nombre(valeur)} ${NOMS_TRAIT[cle][valeur === 1 ? 0 : 1]}`);
  }
  return mentions;
}

// Adresses que sert un fichier (`routes`, analyzer/model.js), dans l'ordre alphabétique. Un bâtiment regroupé n'en
// liste pas : chacun de ses fichiers a sa fiche, et la recherche y mène.
export const adressesDe = (e) => (Array.isArray(e?.routes) ? e.routes.filter((a) => typeof a === 'string' && a) : []).sort((a, b) => a.localeCompare(b, langue));

// Liens qui concernent un élément, groupés par autre bout et par genre.
//   sortants : [{ autre, kind, n }] — ce que l'élément fait aux autres (from === id)
//   entrants : ce que les autres lui font (to === id)
// Deux fichiers qui s'importent l'un l'autre n'ont qu'un lien : son retour (boucles.js, retoursDe) compte dans l'autre sens.
// n compte les liens identiques entre les deux mêmes éléments. Un lien vers un élément que le
// modèle ne contient plus est ignoré : sa fiche n'aurait rien à montrer.
// Tri par nom de l'autre bout, puis par genre. Les deux tableaux sont neufs à chaque appel : la
// visionneuse les demande une fois par sélection, jamais par image.
export function liensDe(model, id) {
  const presents = new Set((model.elements || []).map((e) => e.id));
  const groupes = new Map();
  const ajouter = (sens, kind, autre, n) => {
    const cle = sens + '\u0000' + kind + '\u0000' + autre;
    const g = groupes.get(cle);
    if (g) g.n += n; else groupes.set(cle, { sens, kind, autre, n });
  };
  for (const l of model.links || []) {
    // Un lien entre bâtiments regroupés (regroupement.js) en porte plusieurs : son `n`.
    const n = Number.isFinite(l.n) && l.n > 0 ? l.n : 1;
    if (l.from === id && presents.has(l.to)) ajouter('sortant', l.kind, l.to, n);
    if (l.to === id && presents.has(l.from)) ajouter('entrant', l.kind, l.from, n);
    if (l.from === l.to) continue;
    for (const [kind, r] of Object.entries(retoursDe(l))) {
      if (l.to === id && presents.has(l.from)) ajouter('sortant', kind, l.from, r);
      if (l.from === id && presents.has(l.to)) ajouter('entrant', kind, l.to, r);
    }
  }
  const parId = new Map((model.elements || []).map((e) => [e.id, e]));
  const parNom = (a, b) => nomDe(parId.get(a.autre)).localeCompare(nomDe(parId.get(b.autre)), langue) || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0);
  const tri = (sens) => [...groupes.values()].filter((g) => g.sens === sens).sort(parNom);
  return { sortants: tri('sortant'), entrants: tri('entrant') };
}

// Au-delà de LIENS_A_PLAT lignes, une liste de liens (un des deux tableaux de liensDe) se lit par groupes :
// { par: 'module' | 'dossier', groupes: [{ nom, liens, kind }] }, du plus fourni au moins fourni, sans changer l'ordre
// des liens dans un groupe. `kind` : genre commun à tout le groupe, null s'ils diffèrent. Rend null quand la liste
// se lit mieux à plat : courte, d'un seul tenant, ou éparpillée en groupes de moins de deux liens en moyenne.
// Par module d'abord. Si un seul module porte plus de la moitié des liens (« racine » en prend 184 sur 192 pour le
// serveur de Nexa, 24/12/2026), son nom n'apprend rien : par dossier, dès que cela le partage.
export const LIENS_A_PLAT = 12;
export function rangerLiens(liste, parId) {
  if (liste.length <= LIENS_A_PLAT) return null;
  const ranger = (par, nomDuGroupe) => {
    const groupes = new Map();
    for (const l of liste) {
      const nom = nomDuGroupe(parId.get(l.autre)), g = groupes.get(nom);
      if (g) { g.liens.push(l); if (g.kind !== l.kind) g.kind = null; } else groupes.set(nom, { nom, liens: [l], kind: l.kind });
    }
    return { par, groupes: [...groupes.values()].sort((a, b) => b.liens.length - a.liens.length || a.nom.localeCompare(b.nom, langue)) };
  };
  const utile = ({ groupes }) => groupes.length > 1 && groupes.length * 2 <= liste.length;
  const modules = ranger('module', (e) => (e?.module === '*' ? texte('City core', 'Cœur de la ville') : e?.module || texte('no module', 'sans module')));
  const plusGros = modules.groupes[0].liens.length;
  if (plusGros * 2 > liste.length) {
    // Le chemin d'un bâtiment regroupé est déjà un dossier.
    const dossiers = ranger('dossier', (e) => (Array.isArray(e?.membres) ? e.path : e?.path?.replace(/\/?[^/]*$/, '')) || texte('project root', 'racine du projet'));
    if (utile(dossiers) && dossiers.groupes[0].liens.length < plusGros) return dossiers;
  }
  return utile(modules) ? modules : null;
}

// Ce que montre la fiche ouverte sur `id`, bâtiment ou fichier : { element, batiment, groupe, liens }, ou null.
//   element  : ce qu'elle décrit ; un fichier d'un bâtiment regroupé garde ses propres traits et son chemin ;
//   batiment : celui de la ville, à surligner et à cadrer ;
//   groupe   : le même s'il réunit plusieurs fichiers et qu'on n'en regarde qu'un (la fiche y ramène), sinon null ;
//   liens    : comme liensDe. D'un fichier d'un gros projet, ce sont les siens, de fichier à fichier, y compris
//              ceux qui ne sortent pas du bâtiment ; d'un bâtiment regroupé, ceux de tout le groupe.
export function vueDe(model, id) {
  const { origine } = model, idBatiment = batimentDe(model, id);
  const batiment = (model.elements || []).find((e) => e?.id === idBatiment);
  if (!batiment) return null;
  const liens = liensDe(origine?.vers.has(id) ? origine : model, id);
  if (idBatiment === id) return { element: batiment, batiment, groupe: null, liens };
  const { module } = batiment.membres.find((m) => m.id === id), fichier = origine.elements.find((e) => e.id === id);
  const element = { ...fichier, module: batiment.module, ...(module === batiment.module ? {} : { moduleOrigine: module }) };
  return { element, batiment, groupe: batiment, liens };
}

// Adresse qui ouvre un fichier dans VS Code. `racine` : dossier absolu du projet, Windows (C:\…, \\serveur\…)
// ou POSIX ; `chemin` : relatif à elle, avec des « / ». Chaque segment est encodé (espaces, accents, #, %),
// sauf les deux-points du lecteur. Sous POSIX, une barre inverse fait partie du nom.
export function adresseEditeur(racine, chemin) {
  const windows = /^(?:[a-z]:[\\/]|\\\\)/i.test(racine);
  const segments = `${(windows ? racine.replaceAll('\\', '/') : racine).replace(/\/+$/, '')}/${chemin}`.split('/');
  const absolu = segments.map((s, i) => (windows && i === 0 && /^[a-z]:$/i.test(s) ? s : encodeURIComponent(s))).join('/');
  return 'vscode://file' + (absolu.startsWith('/') ? '' : '/') + absolu;
}
// Le fichier derrière la fiche : { chemin, editeur }, ou null s'il n'y en a pas un et un seul sur le disque :
// table, bâtiment regroupé (chacun de ses fichiers a sa fiche), démonstration (seul un projet analysé a une
// `project.key`). `editeur` est null sans `model.racine`, que seul bin/waferscape.js transmet.
export function fichierDe(model, e) {
  if (!model.project?.key || !e?.path || e.kind === 'table' || Array.isArray(e.membres)) return null;
  return { chemin: e.path, editeur: model.racine ? adresseEditeur(model.racine, e.path) : null };
}
// Bâtiment qui porte un fichier ; un bâtiment, ou un élément d'un projet non regroupé, se porte lui-même.
export const batimentDe = (model, id) => model.origine?.vers.get(id) ?? id;
