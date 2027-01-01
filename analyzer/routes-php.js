import { joindreRoute } from './routeurs.js';

// null rend tout le sous-groupe incertain. Une chaîne vide conserve le préfixe parent.
function composer(base, suite) {
  if (base === null || suite === null) return null;
  if (!suite) return base;
  const chemin = joindreRoute(base, suite);
  return chemin.length <= 200 ? chemin : null;
}

function adresse(texte) {
  const valeur = /^\s*(['"])([^'"\\$\s]*)\1\s*(?=[,)])/.exec(texte)?.[2];
  if (valeur === undefined || valeur.startsWith('//')) return null;
  return valeur.startsWith('/') ? valeur : '/' + valeur;
}

// Ne lire que les entrées de premier niveau du tableau Laravel. Les virgules des
// chaînes sont masquées et celles des options imbriquées ne séparent pas les clés.
function options(code, masque, debut) {
  let niveau = 0, depart = debut, prefixe = '';
  for (let i = debut; i < masque.length; i++) {
    const c = masque[i];
    if (!niveau && (c === ',' || c === ']')) {
      const entree = code.slice(depart, i).trim();
      if (entree) {
        const cle = /^(['"])(\w+)\1\s*=>/.exec(entree);
        if (!cle) return null;
        if (cle[2] === 'prefix') prefixe = adresse(entree.slice(cle[0].length) + ',');
      }
      if (c === ']') return /^\s*,/.test(code.slice(i + 1)) ? prefixe : null;
      depart = i + 1;
    } else if ('([{'.includes(c)) niveau++;
    else if (')]}'.includes(c)) niveau--;
  }
  return null;
}

function ressource(chemins, chemin) {
  const nom = chemin.split('/').pop();
  if (!/^[\w-]+$/.test(nom)) return;
  const parametre = nom.replace(/-/g, '_').replace(/([^aeiou])ies$/, '$1y')
    .replace(/(ch|sh|ss|x|z)es$/, '$1').replace(/(?<![su])s$/, '');
  chemins.add(chemin);
  chemins.add(chemin + '/{' + parametre + '}');
}

// Un seul passage dans l'ordre des appels. Une chaîne Route::… transmet son
// préfixe au prochain « -> » après ses arguments, jamais aux appels à l'intérieur.
export function routesPhp(code, m, fermeture, e) {
  const chemins = new Set(), suites = new Map(), groupes = [{ fin: m.length, prefixe: '' }];
  const appels = /(?:(\bRoute\s*::)|(?:->|::)(?<!\b(?:client|http|api|guzzle|request|curl|fetch)->))\s*(\w+)\s*\(|\b(register_rest_route|require(?:_once)?)\b/g;
  for (const r of code.matchAll(appels)) {
    if (m[r.index] !== code[r.index]) continue;
    while (groupes.at(-1).fin < r.index) groupes.pop();
    const parent = groupes.at(-1), debut = r.index + r[0].length;
    // Borner la lecture des en-têtes, même avec des appels imbriqués incomplets.
    const args = code.slice(debut, debut + 4000);
    if (r[3] === 'register_rest_route') {
      const route = /^\s*\(\s*['"][^'"]+['"]\s*,\s*(['"])(\/[^'"]*)\1/.exec(args);
      if (route) chemins.add(route[2]);
      continue;
    }
    if (r[3]) {
      if (parent.laravel) montage(e, args, parent.prefixe);
      continue;
    }
    const methode = r[2], fin = fermeture(debut - 1, Infinity);
    const laravel = !!r[1] || suites.has(r.index);
    let prefixe = suites.has(r.index) ? suites.get(r.index) : '';
    if (laravel && methode === 'prefix') prefixe = composer(prefixe, adresse(args));
    if (laravel && fin >= 0 && methode !== 'group') {
      let i = fin + 1;
      while (i < code.length && /\s/.test(code[i])) i++;
      if (code.startsWith('->', i)) suites.set(i, prefixe);
    }
    if (methode === 'group') {
      if (fin < 0) continue;
      const tableau = /^\s*\[/.exec(args);
      if (tableau) prefixe = composer(prefixe, options(args, m.slice(debut, debut + 4000), tableau[0].length));
      else if (!laravel) prefixe = /^\s*['"]\//.test(args) ? adresse(args) : null;
      else if (!/^\s*(?:static\s+)?(?:function|fn|base_path)\b/.test(args)) prefixe = null;
      prefixe = composer(parent.prefixe, prefixe);
      groupes.push({ fin, prefixe, laravel });
      if (laravel) montage(e, args, prefixe);
      continue;
    }
    const collection = laravel && /^(?:apiResource|resource)$/.test(methode);
    if (!collection && !/^(?:get|post|put|patch|delete|any|all|head|options|route|map|match|addRoute)$/.test(methode)) continue;
    if (!laravel && !/^\s*['"]\//.test(args)) continue;
    const chemin = composer(composer(parent.prefixe, prefixe), adresse(args));
    if (chemin === null) continue;
    if (collection) ressource(chemins, chemin);
    else chemins.add(chemin);
  }
  return chemins;
}

function montage(e, args, prefixe) {
  const fichier = /^\s*base_path\s*\(\s*(['"])(routes\/[\w/-]+\.php)\1\s*\)\s*(?=[;)])/.exec(args)?.[2];
  if (fichier) (e.montagesPhp ??= []).push({ fichier, prefixe });
}

// base_path part de la racine de l'application, même dans un dépôt qui en contient plusieurs.
// Ne pas modifier le relevé en cache, le fournisseur peut changer seul.
export function monterRoutesPhp(recs) {
  const montages = new Map();
  for (const r of recs) {
    if (!r.e.montagesPhp || r.kind === 'test' || r.role?.kind === 'test') continue;
    const racine = /^(.*\/)?(?:app|bootstrap)\//.exec(r.chemin);
    if (!racine) continue;
    for (const { fichier, prefixe } of r.e.montagesPhp) {
      const cible = (racine[1] || '') + fichier;
      if (!montages.has(cible)) montages.set(cible, new Set());
      montages.get(cible).add(prefixe);
    }
  }
  if (!montages.size) return;
  for (const r of recs) {
    const prefixes = montages.get(r.chemin);
    if (!prefixes || !r.e.chemins) continue;
    const chemins = new Set();
    for (const prefixe of prefixes) {
      if (prefixe !== null) for (const chemin of r.e.chemins) chemins.add(joindreRoute(prefixe, chemin));
    }
    r.e = { ...r.e, chemins: [...chemins], routes: chemins.size };
  }
}
