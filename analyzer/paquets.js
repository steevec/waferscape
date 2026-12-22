// Waferscape — les paquets d'un dépôt : imports d'un paquet à l'autre et imports « #… ».
//
// Les package.json sont relus à chaque analyse (le cache ne garde que le relevé des fichiers de code).
// Seuls comptent ceux des dossiers qui contiennent du code analysé : node_modules et les autres
// dossiers ignorés n'en font pas partie. Les noms suffisent : ni « workspaces » ni
// pnpm-workspace.yaml ne sont lus. Un nom qu'aucun package.json du projet ne porte est un paquet
// externe : pas de lien.

import fs from 'node:fs';
import path from 'node:path';

// Dossiers de sortie d'une compilation : une entrée qui les nomme est cherchée dans src/.
const SORTIES = new Set(['dist', 'build', 'out', 'lib', 'esm', 'cjs', 'es', 'mjs', 'types']);
// Un paquet rangé sous des jeux d'essai porte souvent le nom d'un vrai : visible d'eux seuls.
const ESSAIS = /^(?:.*?\/)?(?:fixtures|__fixtures__|__mocks__|mocks)\//;

// chemins : les fichiers analysés, relatifs à la racine. Rend { parDossier, parNom } ; un dossier
// s'écrit avec sa barre finale, la racine est la chaîne vide.
export function lirePaquets(racine, chemins) {
  const parDossier = new Map(), parNom = new Map(), vus = new Set();
  for (const chemin of chemins) {
    for (let fin = chemin.lastIndexOf('/'); ; fin = chemin.lastIndexOf('/', fin - 1)) {
      const dossier = chemin.slice(0, fin + 1);
      if (vus.has(dossier)) break;
      vus.add(dossier);
      let doc;
      try { doc = JSON.parse(fs.readFileSync(path.join(racine, dossier, 'package.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { doc = null; }
      if (doc && typeof doc === 'object') {
        const paquet = { dossier, doc };
        parDossier.set(dossier, paquet);
        if (typeof doc.name === 'string' && doc.name) {
          if (!parNom.has(doc.name)) parNom.set(doc.name, []);
          parNom.get(doc.name).push(paquet);
        }
      }
      if (fin < 0) break;
    }
  }
  return { parDossier, parNom };
}

// Toutes les cibles écrites sous une entrée d'« exports » ou d'« imports » (conditions, tableaux).
function feuilles(valeur, trouve = [], profondeur = 0) {
  if (typeof valeur === 'string') trouve.push(valeur);
  else if (valeur && typeof valeur === 'object' && profondeur < 6) for (const v of Object.values(valeur)) feuilles(v, trouve, profondeur + 1);
  return trouve;
}

// L'entrée d'une carte « exports » ou « imports » qui répond à `cle` : exacte, sinon le motif « * »
// au préfixe le plus long, comme Node. null si aucune.
function selonCarte(carte, cle) {
  if (Object.hasOwn(carte, cle) && !cle.includes('*')) return feuilles(carte[cle]);
  let choix = null;
  for (const motif of Object.keys(carte)) {
    const i = motif.indexOf('*');
    if (i < 0 || (choix && i <= choix.i)) continue;
    const fin = motif.slice(i + 1);
    if (cle.length >= i + fin.length && cle.startsWith(motif.slice(0, i)) && cle.endsWith(fin)) choix = { motif, i, milieu: cle.slice(i, cle.length - fin.length) };
  }
  return choix && feuilles(carte[choix.motif]).map((c) => c.replaceAll('*', () => choix.milieu));
}

// « dist/esm/index.d.ts » -> « src/index » ; null si la cible ne nomme pas un dossier de sortie.
function source(cible) {
  const parts = cible.replace(/^(?:\.\/)+/, '').split('/');
  let i = 0;
  while (i < parts.length - 1 && SORTIES.has(parts[i])) i++;
  return i ? 'src/' + parts.slice(i).join('/').replace(/(?:\.d)?\.[cm]?[jt]sx?$/, '') : null;
}

// Les chemins où chercher ces cibles d'un paquet : telles qu'écrites, puis leur source dans src/.
const depuis = (dossier, cibles) => [...cibles.map((c) => dossier + c), ...cibles.map(source).filter(Boolean).map((c) => dossier + c)];

// « nom » ou « nom/sous/chemin » d'un paquet du projet.
function parNomDePaquet(spec, dossier, { parNom }) {
  const parts = spec.split('/'), n = spec.startsWith('@') ? 2 : 1;
  const homonymes = (parNom.get(parts.slice(0, n).join('/')) || []).filter((p) => {
    const essais = ESSAIS.exec(p.dossier)?.[0];
    return !essais || dossier.startsWith(essais);
  });
  if (!homonymes.length) return [];
  // Plusieurs paquets du même nom : celui qui partage le plus de dossiers avec le fichier qui importe.
  const commun = (p) => { const d = p.dossier.split('/'), ici = dossier.split('/'); let i = 0; while (i < d.length - 1 && d[i] === ici[i]) i++; return i; };
  const { dossier: base, doc } = homonymes.reduce((a, b) => (commun(b) > commun(a) ? b : a));
  const sous = parts.slice(n).join('/');
  if (doc.exports) {
    const carte = typeof doc.exports === 'object' && Object.keys(doc.exports).some((k) => k.startsWith('.')) ? doc.exports : { '.': doc.exports };
    const cibles = selonCarte(carte, sous ? './' + sous : '.');
    // Un sous-chemin que « exports » ne déclare pas est refusé par Node.
    if (sous && !cibles?.length) return [];
    return [...depuis(base, cibles || []), ...(sous ? [base + 'src/' + sous, base + sous] : [base + 'src/index', base + 'index'])];
  }
  if (sous) return [base + sous, base + 'src/' + sous];
  const entrees = [doc.source, doc.svelte, doc.main, doc.module, doc.browser, doc.types, doc.typings].filter((c) => typeof c === 'string' && c);
  return [...depuis(base, entrees), base + 'src/index', base + 'index'];
}

// Les chemins (relatifs à la racine, à résoudre dans l'ordre) que `spec` peut désigner depuis
// `dossier` : un « #… » par le champ « imports » du package.json le plus proche, un nom par les
// paquets du projet. Liste vide pour un paquet externe.
export function ciblesDePaquet(spec, dossier, paquets) {
  if (!spec.startsWith('#')) return parNomDePaquet(spec, dossier, paquets);
  let d = dossier;
  while (d && !paquets.parDossier.has(d)) d = d.slice(0, d.lastIndexOf('/', d.length - 2) + 1);
  const carte = paquets.parDossier.get(d)?.doc.imports;
  if (!carte || typeof carte !== 'object') return [];
  // Une cible sans « ./ » nomme un paquet, du projet ou externe.
  return (selonCarte(carte, spec) || []).flatMap((c) => (c.startsWith('.') ? depuis(d, [c]) : c.startsWith('#') ? [] : parNomDePaquet(c, dossier, paquets)));
}
