// Export d'une ville en dossier autonome (`waferscape mon-projet --export ville/`) : la visionneuse, la part de
// three.js qu'elle charge et le modèle en JSON. Rien que des fichiers statiques, à déposer sur n'importe quel
// hébergement. La page reconnaît l'export à sa balise <meta name="waferscape-model"> et n'appelle alors aucune /api/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analysePour } from '../analyzer/model.js';
import { texte } from '../viewer/langue.js';
import { modelPath, piecesDe } from './modeles.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const MODELE = 'model.json';

// `code` : code de sortie du lanceur (2, erreur d'utilisation ; 1, écriture interrompue).
export class ErreurExport extends Error { code = 2; }

// Le dossier doit être absent ou vide : un export ne se mélange à rien et n'écrase rien.
export function verifierSortie(sortie) {
  let contenu;
  try { contenu = fs.readdirSync(sortie); }
  catch (err) {
    if (err.code === 'ENOENT') return;
    throw new ErreurExport(err.code === 'ENOTDIR' ? texte(`Not a folder: “${sortie}”.`, `Ce n’est pas un dossier : « ${sortie} ».`)
      : texte(`Cannot read the export folder “${sortie}” (${err.code}).`, `Dossier d’export illisible : « ${sortie} » (${err.code}).`));
  }
  if (contenu.length) throw new ErreurExport(texte(`The export folder is not empty: “${sortie}”. Choose a new folder or empty it first.`, `Le dossier d’export n’est pas vide : « ${sortie} ». Choisis un nouveau dossier, ou vide celui-ci.`));
}

// Le modèle tel qu'il peut quitter le poste. Liste de champs admis, et non de champs retirés : `project.key` et
// `racine` portent le chemin absolu du projet, l'empreinte ne sert qu'au serveur local, et un champ ajouté demain au
// modèle ne partira pas sans qu'on l'ait décidé ici.
export function modelePartageable(m) {
  const bilan = (cible) => {
    const { empty, limits, mostlyUnread } = analysePour(m.analysis, cible) || {};
    return { empty, limits, mostlyUnread };
  };
  return {
    format: m.format,
    // Une clé, quelle qu'elle soit, dit à la fiche que les fichiers existent : « Copier le chemin » reste (viewer/fiche.js, fichierDe).
    project: { name: m.project.name, ...(m.project.key ? { key: 'export' } : {}) },
    layers: m.layers, modules: m.modules, elements: m.elements, links: m.links, maxLinks: m.maxLinks,
    models: piecesDe(m),
    // Le visiteur lit les limites dans sa langue, pas dans celle du poste qui a exporté.
    analyses: { en: bilan('en'), fr: bilan('fr') },
  };
}

// Modules que la page charge, de proche en proche depuis viewer/main.js : { adresse dans l'export → fichier source }.
// Les adresses de three viennent de l'importmap de la page. Tout three/examples/jsm pèserait 11 Mo de plus.
function modulesDe(page, threeRoot) {
  const { imports } = JSON.parse(page.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  const adresse = (cite, depuis) => {
    if (cite.startsWith('.')) return path.posix.join(path.posix.dirname(depuis), cite);
    const cle = Object.keys(imports).find((k) => k === cite || (k.endsWith('/') && cite.startsWith(k)));
    if (!cle) throw new Error(`import non résolu : ${cite} (${depuis})`);
    return path.posix.normalize(imports[cle] + cite.slice(cle.length));
  };
  const trouves = new Map(), attente = ['viewer/main.js'];
  while (attente.length) {
    const a = attente.pop();
    if (trouves.has(a)) continue;
    const source = a.startsWith('three/') ? path.join(threeRoot, a.slice(6)) : path.join(root, a);
    trouves.set(a, source);
    // En début de ligne ou après un point-virgule : les exemples d'import des commentaires (« * import … ») n'y sont pas.
    for (const [, cite] of fs.readFileSync(source, 'utf8').matchAll(/(?:^|;)[ \t]*(?:import|export)\b(?:[^'";]*?\bfrom)?\s*['"]([^'"]+)['"]/gm)) attente.push(adresse(cite, a));
  }
  return trouves;
}

// Écrit l'export dans `sortie` et rend { fichiers, octets }.
export function exporter(m, sortie, threeRoot) {
  verifierSortie(sortie);
  const page = fs.readFileSync(path.join(root, 'viewer', 'index.html'), 'utf8'), modele = modelePartageable(m);
  const copies = modulesDe(page, threeRoot);
  for (const nom of fs.readdirSync(path.join(root, 'viewer', 'textures'))) copies.set('viewer/textures/' + nom, path.join(root, 'viewer', 'textures', nom));
  for (const nom of modele.models) copies.set(`viewer/models/${nom}.glb`, modelPath(nom));
  // Les licences suivent le code recopié.
  copies.set('LICENSE', path.join(root, 'LICENSE'));
  copies.set('CREDITS.md', path.join(root, 'docs', 'CREDITS.md'));
  copies.set('three/LICENSE', path.join(threeRoot, 'LICENSE'));
  const textes = new Map([
    // Avant le script de garde, qui lit la balise.
    ['index.html', page.replace('<meta charset="utf-8">', `$&\n<meta name="waferscape-model" content="./${MODELE}">`)],
    [MODELE, JSON.stringify(modele)],
  ]);
  let octets = 0;
  const poser = (adresse, ecrire) => {
    const cible = path.join(sortie, adresse);
    fs.mkdirSync(path.dirname(cible), { recursive: true });
    ecrire(cible);
    octets += fs.statSync(cible).size;
  };
  try {
    for (const [adresse, source] of copies) poser(adresse, (cible) => fs.copyFileSync(source, cible));
    for (const [adresse, contenu] of textes) poser(adresse, (cible) => fs.writeFileSync(cible, contenu));
  } catch (err) {
    throw Object.assign(new ErreurExport(texte(`Export interrupted, the folder is incomplete: ${err.message}`, `Export interrompu, le dossier est incomplet : ${err.message}`)), { code: 1 });
  }
  return { fichiers: copies.size + textes.size, octets };
}
