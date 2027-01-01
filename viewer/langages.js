// La langue d'un fichier, déduite de son extension : la fiche la dit, la légende compte et éclaire (filtre.js).
// Sans DOM ni three.js : se calcule et se teste hors navigateur (scripts/langages.test.js).
//
// Le navigateur ne peut pas lire la liste de l'analyseur (EXTENSIONS, analyzer/scan.js, qui dépend de Node) : le test
// vérifie que celle-ci nomme exactement les mêmes extensions. Un langage ajouté là-bas sans son nom ici le fait échouer.
const NOMS_LANGAGE = {
  PHP: 'php phtml', JavaScript: 'js mjs cjs jsx', TypeScript: 'ts tsx mts cts', Vue: 'vue', Svelte: 'svelte',
  Python: 'py', 'C#': 'cs', Razor: 'razor cshtml', Dart: 'dart', Shell: 'sh bash zsh bats', PowerShell: 'ps1 psm1', Batch: 'bat cmd',
  SQL: 'sql', Prisma: 'prisma', HTML: 'html htm', Twig: 'twig', EJS: 'ejs', CSS: 'css pcss', Sass: 'scss sass', Less: 'less', Stylus: 'styl',
};
export const LANGAGES = new Map(Object.entries(NOMS_LANGAGE).flatMap(([nom, extensions]) => extensions.split(' ').map((x) => [x, nom])));

// Lue sur le nom, plus sûr que le chemin : celui des fichiers de la démo n'a pas toujours d'extension.
const parNom = (e) => LANGAGES.get(/\.([^./\\]+)$/.exec(e?.name || '')?.[1].toLowerCase());

// Langues d'un bâtiment, de la plus à la moins fréquente : une pour un fichier, plusieurs s'il en regroupe. Une table
// porte le chemin du fichier qui la déclare, mais n'est pas un fichier : aucune.
export function langagesDe(e) {
  return e?.kind === 'table' ? [] : [...compter(Array.isArray(e?.membres) ? e.membres : [e]).keys()];
}

// Nombre de fichiers par langue, d'avant le regroupement : Map(nom → nombre), du plus au moins fréquent.
export const langagesDuProjet = (model) => compter(((model.origine ?? model).elements || []).filter((e) => e?.kind !== 'table'));

// Ids des fichiers d'une langue, d'avant le regroupement.
export const fichiersEn = (model, langage) => new Set(((model.origine ?? model).elements || []).filter((e) => e && e.kind !== 'table' && parNom(e) === langage).map((e) => e.id));

function compter(fichiers) {
  const comptes = new Map();
  for (const e of fichiers) { const l = parNom(e); if (l) comptes.set(l, (comptes.get(l) || 0) + 1); }
  return new Map([...comptes].sort(([a, n], [b, m]) => m - n || (a < b ? -1 : 1)));
}
