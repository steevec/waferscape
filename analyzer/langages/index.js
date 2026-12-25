// Waferscape — les langages lus par un module à part.
//
// Ajouter un langage : écrire `langages/<nom>.js`, l'ajouter à la liste ci-dessous, puis retirer son nom
// de NON_LUS (scan.js) et donner celui de ses extensions à la légende (viewer/langages.js, un test le rappelle).
// Rien d'autre à toucher, ni dans l'analyseur, ni dans la visionneuse.
//
// Le contrat, un objet exporté par défaut :
//   langue       code court, unique (« cs ») : langue du fichier dans l'analyse, et `lang` de son relevé
//   extensions   extensions de fichier, sans point, en minuscules
//   extraire(texte, chemin)   ce qu'un fichier montre et cite. Mêmes champs que scan.js pour ce que la
//                ville sait déjà dessiner (lignes, classes, methodes, fonctions, tests, branchements,
//                externes, fetch, evenements, routes, chemins, sql, tables, fks, citations) ; tout champ de plus sert à
//                `classer` et à `relier`. Le résultat va dans le cache : du JSON, sans Map ni Set.
//                Coût linéaire, comme partout (voir l'en-tête de scan.js) ; outils dans texte.js
//   classer({ nom, base, dossiers }, e)   { layer, kind } ; base et dossiers en minuscules pour les dossiers
//   relier(recs, ajouter, { racine, tous })   les liens qui partent des fichiers de ce langage (`recs`) ;
//                `tous` : ceux du projet entier, pour citer une autre langue (un script qui lance un .py).
//                `ajouter(de, vers, nature, poids, differe)` se charge des doublons (`differe` : voir `deferred`, liens.js). Un lien incertain ne s'ajoute pas
//   contenants   (facultatif) dossiers propres à ce langage qui rangent sans nommer un module
//   parType      (facultatif) ceux de `contenants` qui nomment quand même un secteur si « racine » avale la ville
//   entrees      (facultatif) noms de fichiers qui font le cœur de la ville si aucune page ne le fait
//   sansVoix     (facultatif) vrai si ces fichiers ne disent rien du côté (navigateur ou serveur) du JavaScript
//                sans indice rangé dans le même module
//   genere(chemin)   (facultatif) vrai pour un fichier écrit par un outil : compté, jamais ouvert

import batch from './batch.js';
import csharp from './csharp.js';
import dart from './dart.js';
import powershell from './powershell.js';
import shell from './shell.js';

export const LANGAGES = new Map([batch, csharp, dart, powershell, shell].map((l) => [l.langue, l]));
