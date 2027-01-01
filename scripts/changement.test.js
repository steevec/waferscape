// Le code a changé depuis l'affichage : empreinte du projet (analyzer/analyze.js) et contrôle fait par la page au
// retour sur l'onglet (viewer/changement.js). La route du serveur est jouée par analyseur-cli.test.js.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyser, empreinte, ErreurDossier } from '../analyzer/analyze.js';
import { DELAI_MS, creerControle } from '../viewer/changement.js';

const git = (d, ...args) => execFileSync('git', ['-C', d, '-c', 'user.name=essai', '-c', 'user.email=essai@example.invalid', '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore', windowsHide: true });

function projet(t, fichiers) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-changement-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const ecrire = (nom, contenu) => {
    fs.mkdirSync(path.dirname(path.join(d, nom)), { recursive: true });
    fs.writeFileSync(path.join(d, nom), contenu);
  };
  for (const [nom, contenu] of Object.entries(fichiers)) ecrire(nom, contenu);
  return { d, ecrire, retirer: (nom) => fs.rmSync(path.join(d, nom)) };
}

test('empreinte : racine vide, sous-dossier inaccessible et racine inaccessible sont distincts', (t) => {
  const { d } = projet(t, {});
  const vide = empreinte(d);
  assert.match(vide, /^[0-9a-f]{16}$/);
  assert.equal(vide, analyser(d, { cache: false }).analysis.fingerprint);
  let interdit = path.join(d, 'prive');
  fs.mkdirSync(interdit);
  const lire = fs.readdirSync;
  t.mock.method(fs, 'readdirSync', (chemin, ...args) => {
    if (chemin === interdit) throw Object.assign(new Error(), { code: 'EACCES' });
    return lire(chemin, ...args);
  });
  const partielle = empreinte(d);
  assert.notEqual(partielle, vide);
  assert.equal(partielle, analyser(d, { cache: false }).analysis.fingerprint);
  interdit = d;
  assert.throws(() => empreinte(d), ErreurDossier);
});

test('empreinte : celle du modèle, tant que rien ne bouge, cache écrit ou non', (t) => {
  const { d } = projet(t, { 'a.js': 'let a;\n', 'package.json': '{"name":"x"}' });
  const { fingerprint } = analyser(d).analysis;
  assert.match(fingerprint, /^[0-9a-f]{16}$/);
  assert.equal(empreinte(d), fingerprint);
  assert.equal(analyser(d).analysis.fingerprint, fingerprint);
});

test('empreinte : un fichier modifié, ajouté ou supprimé, un réglage ou un commit la changent', (t) => {
  const { d, ecrire, retirer } = projet(t, { '.gitignore': '*.local.js\nsortie/\n', 'src/a.js': 'let a;\n', 'src/b.js': 'let b;\n', 'package.json': '{"name":"x"}' });
  git(d, 'init', '-q'); git(d, 'add', '.'); git(d, 'commit', '-q', '-m', 'depart');
  let avant = empreinte(d);
  const change = (quoi, geste) => { geste(); const apres = empreinte(d); assert.notEqual(apres, avant, quoi); avant = apres; };
  const inchange = (quoi, geste) => { geste(); assert.equal(empreinte(d), avant, quoi); };
  change('modifié', () => ecrire('src/a.js', 'let a = 1;\n'));
  change('ajouté', () => ecrire('src/c.js', 'let c;\n'));
  change('supprimé', () => retirer('src/b.js'));
  change('nom de paquet', () => ecrire('package.json', '{"name":"autre"}'));
  change('réglage de Waferscape', () => ecrire('.waferscape.json', '{"name":"Essai"}'));
  inchange('fichier ignoré par git', () => ecrire('src/secret.local.js', 'let s;\n'));
  inchange('dossier ignoré par git', () => ecrire('sortie/x.js', 'let x;\n'));
  inchange('texte que la ville ne montre pas', () => ecrire('NOTES.md', 'rien\n'));
  inchange('dépendance', () => ecrire('node_modules/z/index.js', 'let z;\n'));
  change('commit : plus rien n’est « modifié »', () => { git(d, 'add', '.'); git(d, 'commit', '-q', '-m', 'suite'); });
});

test('empreinte : seul le nombre de fichiers par langage non lu compte', (t) => {
  const { d, ecrire, retirer } = projet(t, { 'app.js': 'let a;\n' });
  const bilan = () => {
    const analyse = analyser(d, { cache: false }).analysis;
    assert.equal(empreinte(d), analyse.fingerprint);
    return analyse;
  };
  const depart = bilan();
  ecrire('Un.java', '');
  const un = bilan();
  assert.notEqual(un.fingerprint, depart.fingerprint);
  assert.ok(!un.mostlyUnread);
  ecrire('Deux.java', '');
  const deux = bilan();
  assert.equal(deux.mostlyUnread, true);
  assert.notEqual(deux.fingerprint, un.fingerprint);
  ecrire('Un.java', 'class Un {}');
  assert.equal(empreinte(d), deux.fingerprint);
  retirer('Deux.java');
  ecrire('Deux.kt', '');
  const mixte = bilan();
  assert.notEqual(mixte.fingerprint, deux.fingerprint);
  retirer('Un.java');
  ecrire('Trois.java', '');
  assert.equal(empreinte(d), mixte.fingerprint);
  retirer('Deux.kt');
  assert.equal(empreinte(d), un.fingerprint);
  retirer('Trois.java');
  assert.equal(empreinte(d), depart.fingerprint);
});

test('empreinte : les fichiers de langages non lus exclus ou ignorés restent sans effet', (t) => {
  const { d, ecrire } = projet(t, { '.gitignore': '*.local.java\n', '.waferscape.json': '{"exclude":["generated/**"]}' });
  git(d, 'init', '-q');
  const avant = empreinte(d);
  ecrire('Un.local.java', '');
  ecrire('generated/Deux.java', '');
  ecrire('node_modules/trois/Trois.java', '');
  assert.equal(empreinte(d), avant);
});

// Horloge et réponses pilotées : `retour` rejoue un retour sur la page.
function page({ reference = 'aaa', reponses }) {
  const vu = { demandes: 0, signaux: 0, instant: 0 };
  const controle = creerControle({
    reference, horloge: () => vu.instant, signaler: () => vu.signaux++,
    demander: async () => { const r = reponses[Math.min(vu.demandes++, reponses.length - 1)]; if (r instanceof Error) throw r; return r; },
  });
  return { vu, retour: (ms = DELAI_MS) => { vu.instant += ms; return controle(); } };
}

test('page : signalé une fois, à la première différence, puis plus rien n’est demandé', async () => {
  const { vu, retour } = page({ reponses: ['aaa', 'bbb'] });
  await retour(); assert.deepEqual([vu.demandes, vu.signaux], [1, 0]);
  await retour(); assert.deepEqual([vu.demandes, vu.signaux], [2, 1]);
  await retour(); assert.deepEqual([vu.demandes, vu.signaux], [2, 1]);
});

test('page : deux retours rapprochés ou simultanés ne comptent que pour un', async () => {
  const { vu, retour } = page({ reponses: ['aaa'] });
  await Promise.all([retour(), retour()]);
  assert.equal(vu.demandes, 1);
  await retour(DELAI_MS - 1); assert.equal(vu.demandes, 1);
  await retour(1); assert.equal(vu.demandes, 2);
});

test('page : serveur arrêté ou projet illisible se taisent, le retour suivant réessaie', async () => {
  const { vu, retour } = page({ reponses: [new TypeError('Failed to fetch'), null, 'bbb'] });
  await retour(); await retour(); assert.equal(vu.signaux, 0);
  await retour(); assert.equal(vu.signaux, 1);
});

test('page : sans empreinte de départ (démonstration), rien n’est demandé', async () => {
  const { vu, retour } = page({ reference: null, reponses: ['bbb'] });
  await retour();
  assert.deepEqual([vu.demandes, vu.signaux], [0, 0]);
});
