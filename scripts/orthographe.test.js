// Garde d'orthographe : « requête » s'écrit avec un ê (U+00EA), jamais avec un è.
// #21217 avait corrigé la minuscule et laissé « Requète » en majuscule : ce test empêche la récidive.
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = fileURLToPath(new URL('..', import.meta.url));
// Le mot fautif est assemblé par points de code pour que ce fichier lui-même reste irréprochable.
const fautif = `requ${String.fromCharCode(0xE8)}te`;

function fichiersJs(dossier) {
  const sortie = [];
  for (const nom of readdirSync(join(racine, dossier), { withFileTypes: true })) {
    if (nom.isDirectory()) continue;
    if (nom.name.endsWith('.js')) sortie.push(join(racine, dossier, nom.name));
  }
  return sortie;
}

test('aucune source ne contient le mot « requète » mal orthographié', () => {
  const coupables = [];
  for (const chemin of ['analyzer', 'bin', 'demo', 'viewer'].flatMap(fichiersJs)) {
    const lignes = readFileSync(chemin, 'utf8').split('\n');
    lignes.forEach((ligne, i) => {
      if (ligne.toLowerCase().includes(fautif)) coupables.push(`${chemin}:${i + 1}`);
    });
  }
  if (coupables.length) {
    throw new Error(`« requète » (avec un è) est revenu dans : ${coupables.join(', ')}`);
  }
});
