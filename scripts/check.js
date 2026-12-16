#!/usr/bin/env node
// Contrôle du dépôt, joué par `npm run check` sur le poste, avant chaque commit.
// 1. syntaxe de tous les scripts .js de analyzer/, bin/, demo/, scripts/ et viewer/ ;
// 2. tests (`node --test`).
// Sans dépendance, et parcours des dossiers en Node : sous Windows les scripts npm
// passent par cmd.exe, qui n'a ni joker de shell, ni grep, ni xargs.
// `node --check` ne fait qu'analyser les fichiers de viewer/ (ils utilisent three et
// le DOM) : il ne les exécute pas.
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = fileURLToPath(new URL('..', import.meta.url));
const DOSSIERS = ['analyzer', 'bin', 'demo', 'scripts', 'viewer'];

function listerJs(dossier) {
  let trouves = [];
  for (const nom of readdirSync(dossier).sort()) {
    const chemin = path.join(dossier, nom);
    if (statSync(chemin).isDirectory()) trouves = trouves.concat(listerJs(chemin));
    else if (nom.endsWith('.js')) trouves.push(chemin);
  }
  return trouves;
}

function node(args, heritage) {
  return spawnSync(process.execPath, args, {
    cwd: RACINE,
    windowsHide: true,
    ...(heritage ? { stdio: 'inherit' } : { encoding: 'utf8' }),
  });
}

const fichiers = DOSSIERS.flatMap((dossier) => listerJs(path.join(RACINE, dossier)));
const casses = fichiers
  .map((fichier) => ({ fichier, resultat: node(['--check', fichier]) }))
  .filter(({ resultat }) => resultat.status !== 0);

for (const { fichier, resultat } of casses) {
  console.error(`Syntaxe incorrecte : ${path.relative(RACINE, fichier)}\n${resultat.stderr}`);
}
if (casses.length) {
  console.error(`Syntaxe : ${casses.length} fichier(s) en échec sur ${fichiers.length}, tests non joués.`);
  process.exit(1);
}
console.log(`Syntaxe : ${fichiers.length} fichiers JS contrôlés.`);

const tests = node(['--test', '--test-reporter=spec'], true);
process.exit(tests.status ?? 1);
