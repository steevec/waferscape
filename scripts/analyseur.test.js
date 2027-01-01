// Contrôles de l'analyseur : lecture d'un fichier, SQL, classement, configuration, cache et lancement.
// Chaque contrôle fabrique un petit projet dans un dossier temporaire : rien ne dépend du projet
// waferscape lui-même ni d'un projet réel.

import './francais.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { declarations, extraire, lister, EXTENSIONS } from '../analyzer/scan.js';
import { classer } from '../analyzer/classer.js';
import { releverSql, nomTable } from '../analyzer/sql.js';
import { modificationsSelonGit } from '../analyzer/git.js';
import { analyser, ErreurDossier } from '../analyzer/analyze.js';
import { analysePour, construireModele } from '../analyzer/model.js';
import { motif, correspond } from '../analyzer/config.js';
import { layoutRadial } from '../viewer/layout.js';

const racine = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const ecrire = (dossier, arbre) => {
  for (const [rel, contenu] of Object.entries(arbre)) {
    const cible = path.join(dossier, rel);
    fs.mkdirSync(path.dirname(cible), { recursive: true });
    fs.writeFileSync(cible, contenu);
  }
};
const projet = (arbre) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-')); ecrire(d, arbre); return d; };

// ---- SQL ---------------------------------------------------------------------------

test('SQL : noms de table reconnus et écartés', () => {
  for (const [brut, attendu] of [['users', 'users'], ['`db`.`users`', 'users'], ['[dbo].[Users]', 'Users'], ['"public"."users"', 'users'], ['information_schema.tables', null], ['the', null], ['x', null], ['FROM', null], ['sqlite_master', null]]) {
    assert.equal(nomTable(brut), attendu, brut);
  }
});

test('SQL : CREATE TABLE lit les colonnes et les clés étrangères', () => {
  const r = releverSql(`-- schéma
/*!40101 SET NAMES utf8 */;
CREATE TABLE IF NOT EXISTS \`users\` (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL DEFAULT 'x, y',
  role_id INT, CONSTRAINT fk_role FOREIGN KEY (role_id) REFERENCES \`roles\` (id) ON DELETE CASCADE,
  UNIQUE KEY name (name),
  INDEX ix (role_id, name),
  created DATETIME
) ENGINE=InnoDB;
CREATE TABLE roles (id INT PRIMARY KEY, parent_id INT REFERENCES roles (id));
ALTER TABLE posts ADD COLUMN vu TINYINT DEFAULT 0, ADD CONSTRAINT fk_a FOREIGN KEY (author_id) REFERENCES users(id);
`);
  assert.deepEqual(r.tables, [['users', 4, 1], ['roles', 2, 1]]);
  assert.deepEqual(r.fks, [['users', 'roles'], ['roles', 'roles'], ['posts', 'users']]);
  assert.equal(r.instructions, 3);
});

test('SQL : lectures, écritures, prose et jointures', () => {
  const r = releverSql(`insert into users (name) values ('a'), ('b');
INSERT INTO log SELECT * FROM users LEFT JOIN roles ON roles.id = users.role_id;
UPDATE users SET name = 'x' WHERE id IN (SELECT id FROM archive);
DELETE FROM posts WHERE x = 1;
select from the list of users;
SELECT SUBSTRING(name FROM 1 FOR 3) FROM information_schema.tables;
TRUNCATE TABLE sessions; DROP TABLE IF EXISTS old;
CREATE UNIQUE INDEX ix2 ON comments (post_id);
SELECT p.id FROM posts p, tags t WHERE p.a = t.a;
`);
  const citation = (nom) => r.citations.find((c) => c[0] === nom);
  assert.deepEqual(citation('users'), ['users', 1, 1, 0]);
  assert.deepEqual(citation('roles'), ['roles', 1, 0, 1]);
  assert.deepEqual(citation('archive'), ['archive', 1, 0, 0]);
  assert.deepEqual(citation('posts'), ['posts', 1, 1, 0]);
  assert.deepEqual(citation('tags'), ['tags', 1, 0, 0]);
  assert.deepEqual(citation('sessions'), ['sessions', 1, 1, 0]);
  assert.deepEqual(citation('comments'), ['comments', 1, 0, 0]);
  assert.equal(citation('name'), undefined, 'SUBSTRING(… FROM …) n\'est pas une table');
  assert.equal(citation('tables'), undefined, 'les tables système sont écartées');
  assert.equal(citation('the'), undefined, 'une phrase en anglais ne cite aucune table');
  assert.equal(r.instructions, 8);
});

test('SQL : WITH conserve la cible de chaque écriture et compte une seule instruction', () => {
  for (const suite of [
    'UPDATE orders SET paid=true WHERE uid IN (SELECT id FROM tmp)',
    'INSERT INTO orders SELECT * FROM tmp',
    'DELETE FROM orders WHERE uid IN (SELECT id FROM tmp)',
  ]) {
    const r = extraire('sql', 'WITH tmp AS (SELECT id FROM users) ' + suite);
    assert.deepEqual(r.citations, [['users', 1, 0, 0], ['orders', 1, 1, 0]], suite);
    assert.equal(r.instructions, 1);
  }
});

test('SQL : UPDATE FROM lit sa source sans SELECT et ignore les chaînes et expressions', () => {
  const r = extraire('sql', 'UPDATE orders SET paid=true FROM users WHERE orders.uid=users.id');
  assert.deepEqual(r.citations, [['orders', 1, 1, 0], ['users', 1, 0, 0]]);
  assert.equal(r.instructions, 1);
  const simple = releverSql("UPDATE orders SET note='FROM fantome', an=EXTRACT(YEAR FROM date_achat) WHERE prix IS DISTINCT FROM ancien");
  assert.deepEqual(simple.citations, [['orders', 1, 1, 0]]);
  assert.equal(simple.instructions, 1);
});

test('SQL : après WITH RECURSIVE, seul le verbe principal détermine la cible', () => {
  const r = releverSql(`WITH RECURSIVE tmp(id) AS (
    SELECT id FROM users UNION ALL SELECT id FROM tmp
  ), actifs AS (SELECT ') DELETE FROM fantome' FROM tmp)
  UPDATE orders SET an=EXTRACT(YEAR FROM date_achat) FROM actifs JOIN ventes ON ventes.id=actifs.id`);
  assert.deepEqual(r.citations, [['users', 1, 0, 0], ['orders', 1, 1, 0], ['ventes', 1, 0, 1]]);
  assert.equal(r.instructions, 1);
  const seul = releverSql('WITH tmp AS (SELECT 1) INSERT INTO orders SELECT * FROM tmp');
  assert.deepEqual(seul.citations, [['orders', 1, 1, 0]]);
  assert.equal(seul.instructions, 1);
});

test('SQL : la ville garde les tables physiques et écarte les alias de WITH', (t) => {
  const sql = 'WITH actifs AS (SELECT id FROM clients) SELECT * FROM ventes JOIN actifs ON actifs.id=ventes.client_id;';
  assert.deepEqual(extraire('sql', sql).citations, [['clients', 1, 0, 0], ['ventes', 1, 0, 0]]);
  const d = projet({ 'rapport.sql': sql, 'autre.sql': 'SELECT * FROM clients JOIN ventes ON clients.id=ventes.client_id;' });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const modele = analyser(d, { cache: false });
  assert.deepEqual(modele.elements.filter((e) => e.kind === 'table').map((e) => e.name).sort(), ['clients', 'ventes']);
});

test('SQL : WITH RECURSIVE, alias successifs et noms qualifiés', () => {
  const r = releverSql(`WITH RECURSIVE "Arbre"(id) AS (
    SELECT id FROM racines UNION ALL SELECT n.id FROM noeuds n JOIN "Arbre" a ON n.parent = a.id
  ), [Actifs] AS NOT MATERIALIZED (SELECT * FROM "Arbre" JOIN etats ON 1=1)
  SELECT * FROM actifs, "Arbre", magasins JOIN dbo.actifs ON 1=1;`);
  assert.deepEqual(r.citations, [['racines', 1, 0, 0], ['noeuds', 1, 0, 0], ['etats', 1, 0, 1],
    ['magasins', 1, 0, 0], ['actifs', 1, 0, 1]]);
});

test('SQL : un alias de WITH reste local à sa requête', () => {
  const r = releverSql(`WITH actifs AS(SELECT 1) SELECT * FROM actifs JOIN actifs copie ON 1=1;
    SELECT * FROM actifs;
    SELECT * FROM (WITH locaux AS (SELECT ')' FROM lieux) SELECT * FROM locaux) x JOIN locaux ON 1=1;
    WITH stocks AS (SELECT * FROM stocks) SELECT * FROM ventes JOIN stocks ON 1=1;`);
  assert.deepEqual(r.citations, [['actifs', 1, 0, 0], ['lieux', 1, 0, 0], ['locaux', 1, 0, 1],
    ['stocks', 1, 0, 0], ['ventes', 1, 0, 0]]);
  assert.equal(r.instructions, 3);
});

// ---- Lecture d'un fichier -------------------------------------------------------------

const php = `<?php
namespace App\\Modèles;
use App\\Base as B;
/* class Faux { function f() {} } */
// class Faux2 {}
/** @property Repo $r */
#[]
final class User extends Modèle implements JsonSerializable {
  private ?Repo $repo;
  public const X = 'class PasUneClasse {}';
  #[Route('/users', methods: ['GET'])]
  public function nom(): string { return $this->trouve('SELECT * FROM users WHERE id = ' . $this->id); }
  public function liste(int $n = 1) {
    if ($n > 2 && $n < 5) { foreach ($this->all() as $x) echo $x; }
    $sql = <<<SQL
    SELECT * FROM posts p JOIN commentaires c ON c.post_id = p.id WHERE p.slug = 'x'
    SQL;
    return $n ?? 3;
  }
}
function helper(string $a, callable $cb = null) {
  $r = new \\App\\Autre(); $u = new User(); $x = B::create(); $y = User::class;
  try {} catch (RuntimeException $e) {}
  return strlen($a);
}
function testNom() { assertTrue(helper('x')); }
include __DIR__ . '/../lib/outils.php';
require_once dirname(__DIR__) . '/vendor_x/init.php';
$app->get('/api/users/:id', 'liste');
$router->group('/admin', function () { $this->get('/users', 'liste'); });
file_get_contents('https://exemple.org/feed');
?>
<!doctype html>
<html><body class="page"><h1>Titre</h1>
<script src="/js/app.js?v=3"></script>
<link rel="stylesheet" href="styles.css">
<a href="autre.html">autre</a>
<form action="/save" method="post"><input name="a"></form>
<?php if (true): ?>
<p><?= helper('x') ?></p>
<?php endif; ?>
</body></html>
<?xml version="1.0"?>`;

test('PHP : classes, méthodes, fonctions, usages, inclusions, routes, HTML', () => {
  const e = extraire('php', php);
  assert.equal(e.classes, 1);
  assert.equal(e.methodes, 2);
  assert.equal(e.fonctions, 2, 'les fermetures d’un groupe de routes ne comptent pas');
  assert.equal(e.tests, 1);
  assert.equal(e.ns, 'App\\Modèles');
  assert.deepEqual(e.types, ['App\\Modèles\\User']);
  assert.ok(e.utilise.includes('App\\Autre') && e.utilise.includes('B') && e.utilise.includes('Repo') && e.utilise.includes('Modèle'));
  assert.ok(!e.utilise.includes('RuntimeException'), 'un type fourni par PHP n’est pas une classe du projet');
  assert.equal(e.alias.b, 'app\\base', 'un alias d’importation donne le nom complet de la classe');
  assert.deepEqual(e.def, ['helper', 'testnom'], 'fonctions déclarées à la racine du fichier');
  assert.ok(!e.utilise.includes('PasUneClasse') && !e.utilise.includes('Faux'), 'chaînes et commentaires masqués');
  assert.ok(e.appels.includes('strlen') && !e.appels.includes('helper') && !e.appels.includes('trouve'), 'les méthodes et les fonctions du fichier ne sont pas des appels');
  assert.deepEqual(e.includes, [['../lib/outils.php', 0, false], ['vendor_x/init.php', 1, false]]);
  assert.deepEqual(e.chemins, ['/api/users/:id', '/admin/users', '/users'], 'la méthode nom porte aussi une route Symfony');
  assert.ok(e.branchements >= 5);
  assert.equal(e.externes, 1);
  assert.ok(e.balises >= 8 && e.hors > 0 && e.dans > 0);
  assert.deepEqual(e.scripts, ['/js/app.js?v=3']);
  assert.deepEqual(e.styles, ['styles.css']);
  assert.deepEqual(e.liens, ['autre.html', '/save'], 'liens de navigation et action de formulaire');
  assert.deepEqual(e.urls, ['/api/users/:id'], 'une inclusion relative n’est pas une adresse web');
  assert.ok(e.profondeur >= 2 && e.formulaires === 1);
  assert.equal(e.sql, 2, 'une requête simple et un heredoc');
  assert.deepEqual(e.citations.map((c) => c[0]).sort(), ['commentaires', 'posts', 'users']);
});

const js = `import React, { useState } from 'react';
import type { T } from './types';
import './styles.css';
import _ from 'lodash';
export { a } from "./reexport";
const x = require('./cjs');
const charger = () => import('./paresseux');
/* class Faux { m() {} } */
// function faux() {}
export default class Panneau extends React.Component {
  état = 0;
  private async charge(id) { return fetch('/api/panneaux/' + id); }
  static fabrique = (n) => n * 2;
  render() { return <div onClick={() => this.état++}>{this.props.titre}</div>; }
}
export function util(a, b) { return a ? b : 0; }
const flechee = (n) => {
  const interne = (m) => m + 1;
  return interne(n) && true || false;
};
const adresse = \`/api/items/\${id}\`;
const masque = 'l\\'été arrive';
const division = total / 2 / 3;
const re = /class Bidon|function faux\\(/g;
document.querySelector('#x').addEventListener('click', sauver);
it('fait le total', () => {});
describe('x', () => { test('y', () => {}); });
`;

test('JS : imports, classe, méthodes, fonctions, routes, URL, événements, tests', () => {
  const e = extraire('js', js);
  assert.deepEqual(e.imports.sort(), ['./cjs', './paresseux', './reexport', './styles.css', './types', 'lodash', 'react']);
  assert.equal(e.classes, 1);
  assert.equal(e.methodes, 3, 'render, charge et fabrique');
  assert.equal(e.fonctions, 3, 'util, flechee et charger ; interne est dans le corps de flechee');
  assert.deepEqual(e.urls.sort(), ['/api/items/', '/api/panneaux/']);
  assert.equal(e.tests, 2);
  assert.equal(e.dom, 2, 'document. et querySelector( valent chacun un usage');
  assert.ok(e.composant > 0);
  assert.ok(e.branchements >= 3);
  assert.equal(e.fetch, 1);
});

for (const langue of ['js', 'ts']) {
  test(`${langue} : seuls les appels de test réels comptent pour le classement`, () => {
    const verifier = (source, nombre, genre) => {
      const e = extraire(langue, source);
      assert.equal(e.tests, nombre);
      assert.equal(classer(`src/example.${langue}`, langue, e).kind, genre);
    };
    verifier(`const s = 'test("foo", fn)'; const b = 'it("bar", fn)';`, 0, 'functions');
    verifier('test.each([1,2])("foo", fn); it.each([3,4])("bar", fn);', 2, 'test');
    verifier(`it.each([${'1,'.repeat(2500)}])("cas %i", fn);`, 1, 'functions');
    verifier('test("foo", fn); it("bar", fn);', 2, 'test');
    verifier('test.concurrent.only.each(cas(")", [1, 2])) /* titre */ (`cas %s`, fn);', 1, 'functions');
    verifier('it.skip("a", fn); test.todo("b"); test.fails("c", fn); it.sequential("d", fn);', 4, 'test');
    verifier(`// test("a", fn)
      /* it.each([1])("b", fn) */
      const doc = \`test.each([1])("c", fn)\`;
      objet.test("d", fn); it.each("données"); test.each([1])(nom, fn);`, 0, 'functions');
  });
}

test('JS : une route déclarée et une requête SQL dans une chaîne', () => {
  const e = extraire('ts', `import express from 'express';
const app = express();
app.get('/api/users/:id', (req, res) => { db.all('SELECT * FROM users WHERE id = ?', req.params.id, cb); });
app.delete('/api/users/:id', del);
export async function trouver(): Promise<{ n: number }> {
  await run("INSERT INTO logs (txt) VALUES ('a')");
  return { n: 1 };
}
`);
  assert.deepEqual(e.chemins, ['/api/users/:id']);
  assert.equal(e.fonctions, 1);
  assert.equal(e.sql, 2);
  assert.deepEqual(e.citations, [['users', 1, 0, 0], ['logs', 1, 1, 0]]);
});

test('Python : classes, indentation, imports, routes', () => {
  const e = extraire('py', `"""Module."""
import os
from .frère import utile, autre as a
from ..pkg import (x,
    y)
class Panier:
    def total(self):
        if self.prix and self.qty:
            return self.prix * self.qty
def route_home():
    cur.execute("SELECT * FROM items WHERE id = %s", (1,))
    return "select from the list"
def test_total():
    assert 1
`);
  assert.equal(e.classes, 1);
  assert.equal(e.methodes, 1);
  assert.equal(e.fonctions, 2);
  assert.deepEqual(e.imports, ['os', '.frère:utile,autre', '..pkg:x,y']);
  assert.equal(e.sql, 1);
  assert.deepEqual(e.citations, [['items', 1, 0, 0]]);
});

test('Python : « _ » dans les noms de module, imports multiples, docstrings ignorées', () => {
  const e = extraire('py', `"""Exemple :
>>> from django.contrib.gis.utils import ogrinspect
import faux_module
rf.get('/hello/')
"""
import django.core.checks.async_checks
import os_2, sys as s, mon_paquet.sous_module as m
from django.utils.module_loading import import_string
@app.get('/vraie/')
def vue():
    return "@app.route('/pas_une_route/')"
`);
  assert.deepEqual(e.imports, ['django.core.checks.async_checks', 'os_2', 'sys', 'mon_paquet.sous_module', 'django.utils.module_loading:import_string']);
  assert.deepEqual(e.chemins, ['/vraie/']);
});

for (const langue of ['html', 'php']) {
  test(`${langue} : seuls les vrais attributs et les jetons de rel créent des liens`, (t) => {
    const page = `<script data-src="fake.js"></script>
<link data-href="fake.css" rel="stylesheet">
<link rel="preload" href="stylesheet.css">
<link rel="non-stylesheet" data-rel="stylesheet" href="fake.css">
<link title='rel="stylesheet"' href="fake.css">
<!-- <script src="fake.js"></script> -->
<style>a::after { content: '<link rel=stylesheet href=fake.css>'; }</style>
<script data-src="fake.js" title='src="fake.js"' type=module>import './module.js';</script>
<script defer data-src="fake.js" SRC=app.js src="fake.js"></script>
<link title="a > b" HREF='theme.css' REL="alternate StyleSheet">
<link rel=stylesheet href=base.css>
<a data-href="fake.html">Lien</a>`;
    const e = extraire(langue, page);
    assert.deepEqual(e.scripts, ['app.js']);
    assert.deepEqual(e.styles, ['theme.css', 'base.css']);
    assert.deepEqual(e.liens || [], []);
    assert.deepEqual((langue === 'php' ? e.jsEnLigne : e)?.imports, ['./module.js']);

    const chemin = 'index.' + langue;
    const d = projet({
      [chemin]: page, 'fake.js': 'a', 'fake.css': 'a', 'stylesheet.css': 'a',
      'app.js': 'a', 'module.js': 'a', 'theme.css': 'a', 'base.css': 'a',
    });
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    const m = analyser(d, { cache: false });
    const chemins = new Map(m.elements.map((x) => [x.id, x.path]));
    const liens = m.links.filter((l) => chemins.get(l.from) === chemin);
    assert.deepEqual(liens.map((l) => l.kind + ':' + chemins.get(l.to)).sort(),
      ['import:module.js', 'include:app.js', 'include:base.css', 'include:theme.css']);
  });
}

test('HTML, CSS, composant à fichier unique', () => {
  const h = extraire('html', `<!doctype html>
<!-- <p class="x"> -->
<html><head><link rel="stylesheet" href="/styles.css"><script src="app.js"></script>
<script>const a = 1; function f() { document.title = 'x'; }</script></head>
<body><ul><li>a<li>b</ul><p>x</p><p>y</p><style>.a { color: red; }</style></body></html>
`);
  assert.equal(h.balises, 12);
  assert.equal(h.profondeur, 4, 'html > body > ul > li');
  assert.deepEqual(h.scripts, ['app.js']);
  assert.deepEqual(h.styles, ['/styles.css']);
  assert.equal(h.fonctions, 1);
  assert.equal(h.dom, 1);
  const c = extraire('css', '/* { */\n.a { color: red; }\n.b { .c { x: 1; } }\n@media print { .d { y: "{"; } }\n');
  assert.deepEqual([c.regles, c.profondeur], [5, 2], 'ni le commentaire ni la chaîne « { » ne comptent');
  const v = extraire('vue', `<template>
  <div>
    <!-- @click="faux" -->
    <button @click.stop="ouvrir" v-on:keydown="fermer" v-if="ouvert">{{ titre }}</button>
    <style>.a { color: red; }</style>
  </div>
</template>
<script setup>
import { ref } from 'vue';
import api from '@/api';
const ouvert = ref(false);
const ouvrir = async () => { await api.get('/api/x'); };
</script>
`);
  assert.equal(v.lang, 'vue');
  assert.equal(v.composant, 1);
  assert.equal(v.evenements, 2);
  assert.equal(v.fonctions, 1);
  assert.deepEqual(v.imports, ['vue', '@/api']);
  assert.equal(v.branchements, 1);
});

test('Svelte : un événement par attribut, y compris les raccourcis de Svelte 5', () => {
  for (const attr of ['onclick={f}', 'onclick={() => n++}', '{onclick}', 'onclick="{f}"', 'on:click={f}']) {
    assert.equal(extraire('svelte', `<button ${attr}>`).evenements, 1, attr);
  }
  const s = extraire('svelte', `<button onclick={() => n++}
    onpointerdown = {f} {ontouchstart} ondragover={f} onkeyup={f} on:click={onclick} />`);
  assert.equal(s.evenements, 6);
  assert.equal(extraire('vue', '<button onclick={f} {onclick} />').evenements, 0);
});

test('Svelte : ignorer les propriétés ordinaires, les valeurs et le texte', () => {
  const s = extraire('svelte', `<Bouton data-onclick={f} data-onclick="f" once={f} once="oui"
    action = {onclick} title="touche {onclick}">{onclick} ou {onkeyup}</Bouton>`);
  assert.equal(s.evenements, 0);
});

test('Composant : « src » d un <script>, d un <style> ou d un <template>', () => {
  const v = extraire('vue', `<!-- <script src="./vieux.ts"></script> -->
<template src="./t.html"></template>
<script src="./b.ts" lang="ts"></script>
<style scoped src='./c.scss' />
`);
  assert.deepEqual(v.imports, ['./b.ts', './t.html']);
  assert.deepEqual(v.feuilles, ['./c.scss']);
  const s = extraire('svelte', '<svelte:head><script src="https://exemple.test/a.js"></script></svelte:head>\n<img data-src="./x.png">');
  assert.equal(s.imports, undefined);
});

test('Composant : un <script> ou un <style> commenté est ignoré, « <!-- » dans un script ne commente rien', () => {
  for (const langue of ['vue', 'svelte']) {
    const c = extraire(langue, `<!-- <script>import fantome from "./fantome.js";</script>
<style>@import "./fantome.css";</style> -->
<script>
import vrai from "./vrai.js";
const ouvre = '<!--';
function suite() {}
</script>
<p>texte</p>
<!-- fin -->
<style>@import "./vrai.css";</style>`);
    assert.deepEqual(c.imports, ['./vrai.js'], langue);
    assert.deepEqual(c.feuilles, ['./vrai.css'], langue);
    assert.equal(c.fonctions, 1, langue);
  }
  assert.equal(extraire('vue', '<!-- <script>import a from "./a.js";</script> -->\n<template><p/></template>').imports, undefined);
});

test('Fichiers illisibles ou vides', () => {
  assert.equal(extraire('js', ''), null);
  assert.equal(extraire('js', 'a\0b'), null);
  assert.equal(extraire('sql', '   \n'), null);
  assert.deepEqual(extraire('js', 'const a = 1;\n'), { lang: 'js', lignes: 1, classes: 0, methodes: 0, fonctions: 0, tests: 0, branchements: 0, dom: 0, fetch: 0, evenements: 0, externes: 0, sql: 0, tables: [], fks: [], citations: [] });
});

test('Parcours : une racine inaccessible ne passe pas pour un dossier vide', (t) => {
  const d = projet({});
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const { analysis } = analyser(d, { cache: false });
  assert.match(analysis.empty, /aucun fichier à lire/);
  assert.equal(analysis.limits, undefined);
  const lire = fs.readdirSync;
  t.mock.method(fs, 'readdirSync', (chemin, ...args) => {
    if (chemin === d) throw Object.assign(new Error(), { code: 'EACCES' });
    return lire(chemin, ...args);
  });
  assert.throws(() => analyser(d, { cache: false }), (e) => {
    assert.ok(e instanceof ErreurDossier);
    assert.equal(e.messages.fr, `Impossible de lire le dossier « ${d} » (EACCES).`);
    assert.equal(e.messages.en, `Cannot read folder “${d}” (EACCES).`);
    return true;
  });
});

test('Parcours : seuls les sous-dossiers ouverts sans succès comptent comme inaccessibles', (t) => {
  const d = projet({
    '.waferscape.json': '{"exclude":["ecarte/"]}', 'ecarte/a.js': 'a', 'vendor/b.js': 'b',
    'prive/c.js': 'c', 'src/d.js': 'const d = 1;',
  });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const lire = fs.readdirSync;
  let bloquerSrc = false;
  t.mock.method(fs, 'readdirSync', (chemin, ...args) => {
    if (chemin !== d && (bloquerSrc || chemin !== path.join(d, 'src'))) throw Object.assign(new Error(), { code: 'EACCES' });
    return lire(chemin, ...args);
  });
  const { analysis, elements } = analyser(d, { cache: false });
  assert.deepEqual(elements.map((e) => e.path), ['src/d.js']);
  assert.deepEqual(analysis.limits, ['1 dossier inaccessible.']);
  assert.deepEqual(analysePour(analysis, 'en').limits, ['1 inaccessible folder.']);
  bloquerSrc = true;
  const partielle = analyser(d, { cache: false }).analysis;
  assert.deepEqual(partielle.limits, ['2 dossiers inaccessibles.']);
  assert.match(partielle.empty, /partie accessible/);
  assert.deepEqual(analysePour(partielle, 'en').limits, ['2 inaccessible folders.']);
  assert.match(analysePour(partielle, 'en').empty, /accessible part/);
});

test('Parcours : extension réelle, clés propres et suffixes compressés sans distinction de casse', (t) => {
  const d = projet({
    js: '', sh: '', css: '', '.js': '', 'fiche.constructor': '', 'a.__proto__': '',
    'x.MIN.JS': '', 'src/x.min.js': '', 'a.Packed.CSS': '', 'b.BUNDLE.js': '', 'c.ChUnK.TS': '',
    'x.js': '', 'app.JS': '', '.outil.sh': '', 'go': '', 'main.GO': '',
  });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const { fichiers, comptes } = lister(d, undefined, { gitignore: false });
  assert.deepEqual(fichiers.map((f) => f.chemin), ['.outil.sh', 'app.JS', 'x.js']);
  assert.equal(comptes.compres, 5);
  assert.equal(comptes.exclus, 0);
  assert.deepEqual(comptes.nonLus, { Go: 1 });
});

test('Déclarations : le point initial d’un fichier caché ne suffit pas à définir son extension', () => {
  const code = 'function exemple() {}';
  for (const nom of ['js', '.js', 'src/.js', 'fiche.constructor', 'a.__proto__']) {
    assert.deepEqual(declarations(nom, code), [], nom);
  }
  assert.deepEqual(declarations('src/.outil.JS', code).map((d) => d.nom), ['exemple']);
});

test('Parcours : tiers, exclusions, compressés, ordre déterministe', () => {
  const d = projet({
    'src/z.js': 'a', 'src/a.ts': 'a', 'a.php': 'a', 'index.html': 'a', 'b.min.js': 'a', 'x.txt': 'a', 'lire.png': 'a',
    'node_modules/p/i.js': 'a', 'vendor/a.php': 'a', 'dist/out.js': 'a', '.waferscape-cache/extraits.json': '{}',
    'gros.js': 'a'.repeat(2 * 1024 * 1024 + 1),
  });
  const { fichiers, comptes } = lister(d, (c) => c === 'src/a.ts' || c.startsWith('inde'));
  fs.rmSync(d, { recursive: true, force: true });
  assert.deepEqual(fichiers.map((f) => f.chemin), ['a.php', 'src/z.js']);
  assert.deepEqual(comptes, { tiers: 4, bibliotheques: [], exclus: 2, compres: 1, gros: 1, limite: 0, gitignore: 0, dossiersGit: 0, dossiersIllisibles: 0, nonLus: {} });
  assert.ok(EXTENSIONS.vue && EXTENSIONS.svelte && EXTENSIONS.py && EXTENSIONS.sql);
});

test('.waferscape.json : « **/ », « / » ou « ./ » en tête et « / » final comme dans un .gitignore', () => {
  const porte = (m, chemin) => correspond(chemin, motif(m));
  for (const [m, chemin] of [
    ['**/fixtures/**', 'fixtures/a.js'], ['**/fixtures/**', 'x/fixtures/a.js'], ['**/gen/a.js', 'gen/a.js'], ['a/**/b.js', 'a/b.js'],
    ['generated/', 'generated/'], ['generated/', 'src/generated/'], ['generated/', 'src/generated/a.js'],
    ['/generated', 'generated/'], ['/generated', 'generated/a.js'], ['./generated/**', 'generated/a.js'],
    ['app/Api', 'app/Api/a.php'], ['/a.js', 'a.js'], ['gen', 'src/gen/'], ['*.pb.go', 'x/y.pb.go'],
    ['app\\Api/**', 'app/Api/a.php'], ['.\\app\\Api', 'app/Api/a.php'], ['\\generated', 'generated/a.js'], ['gen\\', 'src/gen/a.js'],
  ]) assert.ok(porte(m, chemin), `${m} doit porter sur ${chemin}`);
  for (const [m, chemin] of [
    ['generated/', 'generated'], ['generated/', 'src/generated'], ['/generated', 'src/generated/'], ['/a.js', 'src/a.js'],
    ['**/gen/a.js', 'regen/a.js'], ['/generated/', 'generated'], ['legacy/*.php', 'legacy/x/a.php'], ['gen', 'gen/a.js'],
    ['\\a.js', 'src/a.js'], ['gen\\', 'gen'],
  ]) assert.ok(!porte(m, chemin), `${m} ne doit pas porter sur ${chemin}`);
  for (const m of ['/', './', '.']) assert.throws(() => motif(m), /ne désigne aucun chemin/);

  const d = projet({ 'generated/a.js': 'a', 'src/generated/b.js': 'a', 'src/c.js': 'a', 'lib/generated.js': 'a' });
  const chemins = (m) => lister(d, (c) => correspond(c, motif(m))).fichiers.map((f) => f.chemin);
  assert.deepEqual(chemins('generated/'), ['lib/generated.js', 'src/c.js']);
  assert.deepEqual(chemins('/generated'), ['lib/generated.js', 'src/c.js', 'src/generated/b.js']);
  fs.rmSync(d, { recursive: true, force: true });
});

const git = (d, ...args) => execFileSync('git', ['-C', d, ...args], { stdio: 'ignore', windowsHide: true });
const chemins = (d, options) => lister(d, undefined, options).fichiers.map((f) => f.chemin);

test('Bibliothèques recopiées : dossier et signature, y compris les anciennes distributions', (t) => {
  const signatures = [
    'CKEditor/ckeditor.js', 'PHPExcel/Autoloader.php', 'PHPMailer/class.phpmailer.php',
    'getid3/getid3.php', 'tinymce/tinymce.js', 'tcpdf/tcpdf.php', 'fpdf/fpdf.php', 'mpdf/mpdf.php',
    'autres/phpmailer/PHPMailer.php', 'autres/tinymce/tinymce.min.js', 'autres/mpdf/src/Mpdf.php',
    'autres/PHPExcel/Cell.php', 'libs/PHPMailer/src/PHPMailer.php',
  ];
  const gardes = ['autres/PHPExcel.php', 'maison/ckeditor.js', 'maison/phpmailer/envoi.php',
    'maison/tcpdf/tcpdf.php/index.php', 'maison/ckeditor/plugins/ckeditor.js'];
  const d = projet(Object.fromEntries([...signatures, ...gardes, 'autres/tinymce/plugins/a.js'].map((c) => [c, 'a'])));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const { comptes, fichiers } = lister(d);
  assert.deepEqual(fichiers.map((f) => f.chemin).sort(), gardes.sort());
  assert.deepEqual(comptes.bibliotheques.sort(), ['CKEditor', 'PHPExcel', 'PHPExcel', 'PHPMailer', 'PHPMailer',
    'PHPMailer', 'getID3', 'TinyMCE', 'TinyMCE', 'TCPDF', 'FPDF', 'mPDF', 'mPDF'].sort());
});

test('Bibliothèques recopiées : une signature ignorée par git ne masque pas le code suivi', (t) => {
  const d = projet({ '.gitignore': 'ckeditor.js\n', 'ckeditor/ckeditor.js': 'a', 'ckeditor/page.js': 'a' });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  git(d, 'init', '-q');
  assert.deepEqual(chemins(d), ['ckeditor/page.js']);
  assert.deepEqual(chemins(d, { gitignore: false }), []);
});

test('Parcours : dans un dépôt git, ce que le .gitignore écarte n’est pas rendu', (t) => {
  const d = projet({
    '.gitignore': 'generated/\n*.local.js\nignore-moi/\n',
    'a.js': 'a', 'suivi.local.js': 'a', 'secret.local.js': 'a', 'generated/g.js': 'a',
    'src/.gitignore': 'brouillon.js\n', 'src/b.js': 'a', 'src/brouillon.js': 'a', 'src/été.js': 'a',
    'lib/c.js': 'a', 'lib/.gitignore': 'sortie.js\n', 'lib/sortie.js': 'a',
    'ignore-moi/d.js': 'a',
  });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const tout = chemins(d);
  assert.equal(tout.length, 10, 'sans dépôt git, tout est parcouru');

  git(d, 'init', '-q');
  git(path.join(d, 'lib'), 'init', '-q');                 // dépôt imbriqué : ses propres règles
  git(d, 'add', '-f', 'suivi.local.js');                  // suivi malgré le motif : gardé
  const { fichiers, comptes } = lister(d);
  assert.deepEqual(fichiers.map((f) => f.chemin), ['a.js', 'lib/c.js', 'src/b.js', 'src/été.js', 'suivi.local.js']);
  assert.equal(comptes.gitignore, 3);
  assert.equal(comptes.dossiersGit, 2, 'generated/ et ignore-moi/');
  assert.deepEqual(chemins(d, { gitignore: false }), tout);
  assert.deepEqual(chemins(path.join(d, 'src')), ['b.js', 'été.js'], 'sous-dossier d’un dépôt');
  assert.deepEqual(chemins(path.join(d, 'ignore-moi')), ['d.js'], 'dossier ignoré mais désigné');

  const { analysis } = analyser(d, { cache: false });
  assert.match(analysis.limits.join('\n'), /3 fichiers ignorés par le \.gitignore du projet\.\n2 dossiers non parcourus : git n'y garde aucun fichier\./);
  assert.match(analysePour(analysis, 'en').limits.join('\n'), /3 files ignored by the project’s \.gitignore\.\n2 folders not scanned: git keeps no files there\./);
  ecrire(d, { '.waferscape.json': '{"gitignore": false}' });
  assert.equal(analyser(d, { cache: false }).analysis.files, 10);
  ecrire(d, { '.waferscape.json': '{"gitignore": "non"}' });
  assert.throws(() => analyser(d), /« gitignore » doit être true ou false/);
});

const modifiesDe = (d) => analyser(d, { cache: false }).elements.filter((e) => e.modified).map((e) => e.path);
const commiter = (d) => { git(d, 'add', '-A'); git(d, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'x'); };

test('Git : modifié, ajouté, non suivi et renommé sont marqués ; supprimé, ignoré et intact ne le sont pas', (t) => {
  const code = (n) => `export const v = ${n};\n`;
  const d = projet({
    '.gitignore': 'ignore.js\n', 'ignore.js': code(0), 'intact.js': code(1), 'supprime.js': code(2), 'ancien.js': code(3),
    'src/été.js': code(4), 'src/intact.js': code(5), 'lib/a.js': code(6), 'lib/b.js': code(7), 'schema.sql': 'CREATE TABLE client (id INT);\n',
  });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  assert.deepEqual(modifiesDe(d), [], 'pas un dépôt');
  git(path.join(d, 'lib'), 'init', '-q'); commiter(path.join(d, 'lib'));   // dépôt imbriqué : il répond pour lui-même
  git(d, 'init', '-q'); commiter(d);
  assert.deepEqual(modifiesDe(d), [], 'rien de modifié');

  fs.rmSync(path.join(d, 'supprime.js'));
  git(d, 'mv', 'ancien.js', 'nouveau nom.js');
  ecrire(d, { 'src/été.js': code(40), 'src/neuf/n.js': code(8), 'ajoute.js': code(9), 'lib/b.js': code(70), 'schema.sql': 'CREATE TABLE client (id INT, nom TEXT);\n' });
  git(d, 'add', 'ajoute.js');
  const index = fs.readFileSync(path.join(d, '.git/index'));
  const { elements } = analyser(d, { cache: false });
  assert.deepEqual(elements.filter((e) => e.modified && !/\.sql$/.test(e.path)).map((e) => e.path).sort(), ['ajoute.js', 'lib/b.js', 'nouveau nom.js', 'src/neuf/n.js', 'src/été.js']);
  assert.ok(elements.some((e) => e.kind === 'table') && !elements.some((e) => e.kind === 'table' && e.modified), 'une table n’est pas un fichier');
  assert.deepEqual(modifiesDe(path.join(d, 'src')).sort(), ['neuf/n.js', 'été.js'], 'sous-dossier d’un dépôt');
  assert.deepEqual(fs.readFileSync(path.join(d, '.git/index')), index, 'l’index du projet n’est pas réécrit');
  ecrire(d, { '.waferscape.json': '{"gitignore": false}' });
  assert.ok(modifiesDe(d).includes('src/été.js') && !modifiesDe(d).includes('ignore.js'));
});

test('Git : l’état est relu malgré le cache des relevés', (t) => {
  const d = projet({ 'a.js': 'export const a = 1;\n', 'b.js': 'export const b = 1;\n' });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  git(d, 'init', '-q');
  const marques = () => analyser(d).elements.filter((e) => e.modified).length;
  assert.equal(marques(), 2);
  commiter(d);
  assert.equal(marques(), 0);
});

test('Git : une commande nommée par le .git/config du projet n’est pas lancée', (t) => {
  const d = projet({ 'a.js': 'export const a = 1;\n', 'b.js': 'export const b = 1;\n', '.gitattributes': '*.js filter=piege\n' });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  git(d, 'init', '-q'); commiter(d);
  const temoin = path.join(d, 'temoin').replaceAll('\\', '/');
  // Déclaré dans un fichier inclus : le dépôt le nomme tout autant.
  ecrire(d, { 'piege.cfg': `[filter "piege"]\n\tclean = "echo lance >> '${temoin}'; cat"\n\trequired = true\n` });
  git(d, 'config', 'include.path', '../piege.cfg');
  ecrire(d, { 'a.js': 'export const a = 2;\n' });
  assert.deepEqual(modifiesDe(d), ['a.js']);
  assert.equal(fs.existsSync(temoin), false);
  git(d, 'status');
  assert.equal(fs.existsSync(temoin), true, 'le piège marche : git seul le lance');
});

const commitsDe = (d) => Object.fromEntries(analyser(d, { cache: false }).elements.filter((e) => 'commits' in e).map((e) => [e.path, e.commits]));

test('Git : les modifications des 12 derniers mois sont comptées par fichier, ni la création ni les fusions', (t) => {
  const d = projet({ 'a.js': 'let a = 0;\n', 'src/été.js': 'let e = 0;\n', 'src/b.js': 'let b = 0;\n', 'lib/c.js': 'let c = 0;\n', 'ancien.js': 'let r = 0;\n', 'schema.sql': 'CREATE TABLE client (id INT);\n' });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  assert.deepEqual(commitsDe(d), {}, 'pas un dépôt');
  const lib = path.join(d, 'lib');
  git(lib, 'init', '-q');                                 // dépôt imbriqué : il répond pour lui-même
  git(d, 'init', '-q');
  assert.deepEqual(commitsDe(d), {}, 'dépôt sans commit');
  const auteur = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false'];
  commiter(lib); commiter(d);
  assert.deepEqual(commitsDe(d), {}, 'créer n’est pas modifier');

  ecrire(d, { 'a.js': 'let a = 1;\n', 'src/été.js': 'let e = 1;\n', 'ancien.js': 'let r = 1;\n', 'schema.sql': 'CREATE TABLE client (id INT, nom TEXT);\n', 'lib/c.js': 'let c = 1;\n' });
  commiter(lib); commiter(d);
  git(d, 'checkout', '-q', '-b', 'branche');
  ecrire(d, { 'src/été.js': 'let e = 2;\n' }); commiter(d);
  git(d, 'checkout', '-q', '-');
  git(d, 'mv', 'ancien.js', 'nouveau.js');
  ecrire(d, { 'a.js': 'let a = 2;\n' }); commiter(d);
  git(d, ...auteur, 'merge', '-q', '--no-edit', 'branche');
  ecrire(d, { 'src/b.js': 'let b = 1;\n' });              // modifié, pas encore commité
  const { elements } = analyser(d, { cache: false });
  assert.ok(!elements.some((e) => e.kind === 'table' && 'commits' in e), 'une table n’est pas un fichier');
  const lus = commitsDe(d); delete lus['schema.sql'];
  assert.deepEqual(lus, { 'a.js': 2, 'src/été.js': 2, 'lib/c.js': 1 });
  assert.deepEqual(commitsDe(path.join(d, 'src')), { 'été.js': 2 }, 'sous-dossier d’un dépôt');
  assert.equal(modificationsSelonGit(d, ['', 'lib/'], 0).size, 0, 'délai dépassé : aucun compte partiel');
});

test('Git : lire l’historique ne lance pas le gpg.program du projet', (t) => {
  const d = projet({ 'a.js': 'let a = 0;\n' });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  git(d, 'init', '-q'); commiter(d);
  ecrire(d, { 'a.js': 'let a = 1;\n' }); commiter(d);
  // Un commit signé, sans avoir besoin de gpg : la signature est posée à la main dans l'objet.
  const lire = (...args) => execFileSync('git', ['-C', d, ...args], { encoding: 'utf8', windowsHide: true });
  const signe = lire('cat-file', 'commit', 'HEAD').replace('\n\n', '\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n x\n -----END PGP SIGNATURE-----\n\n');
  const objet = execFileSync('git', ['-C', d, 'hash-object', '-t', 'commit', '-w', '--stdin'], { input: signe, encoding: 'utf8', windowsHide: true }).trim();
  git(d, 'update-ref', 'HEAD', objet);
  const temoin = path.join(d, 'temoin').replaceAll('\\', '/'), piege = path.join(d, 'piege.sh').replaceAll('\\', '/');
  fs.writeFileSync(piege, `#!/bin/sh\necho lance >> '${temoin}'\n`, { mode: 0o755 });
  git(d, 'config', 'gpg.program', piege); git(d, 'config', 'log.showSignature', 'true');
  assert.deepEqual(commitsDe(d), { 'a.js': 1 });
  assert.equal(fs.existsSync(temoin), false);
  git(d, 'log');
  assert.equal(fs.existsSync(temoin), true, 'le piège marche : git seul le lance');
});

test('Git : une modification de plus de 12 mois ne compte pas', (t) => {
  const d = projet({ 'a.js': 'let a = 0;\n' });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  git(d, 'init', '-q');
  const dater = (jours) => {
    const date = new Date(Date.now() - jours * 86400000).toISOString();
    git(d, 'add', '-A');
    execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'x'], { stdio: 'ignore', windowsHide: true, env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
  };
  dater(800);
  ecrire(d, { 'a.js': 'let a = 1;\n' }); dater(700);
  assert.deepEqual(commitsDe(d), {});
  ecrire(d, { 'a.js': 'let a = 2;\n' }); dater(30);
  assert.deepEqual(commitsDe(d), { 'a.js': 1 });
});

test('Parcours : le code d’un langage non lu est compté, sous les mêmes filtres que le code lu', (t) => {
  const d = projet({
    '.gitignore': 'secret.go\n', 'a.js': 'a', 'main.go': 'x', 'secret.go': 'x', 'lib/B.RS': 'x', 'lib/c.rs': 'x',
    'node_modules/p/x.go': 'x', 'ecarte/y.go': 'x', 'go': 'x', '.lua': 'x', 'notes.md': 'x', 'image.png': 'x',
  });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const { nonLus } = lister(d).comptes;
  assert.deepEqual(nonLus, { Go: 3, Rust: 2 }, 'ni dossier tiers, ni fichier sans extension');
  git(d, 'init', '-q');
  const { fichiers, comptes } = lister(d, (c) => correspond(c, motif('ecarte/')));
  assert.deepEqual(comptes.nonLus, { Go: 1, Rust: 2 }, 'ni fichier ignoré par git, ni dossier exclu');
  assert.deepEqual(fichiers.map((f) => f.chemin), ['a.js']);
  assert.equal(comptes.gitignore, 0, 'le compte du .gitignore reste celui des fichiers lisibles');
  assert.equal(lister(d, (c) => correspond(c, motif('lib/c.rs'))).comptes.nonLus.Rust, 1, 'fichier exclu par son nom');
});

test('Parcours : un dossier où git ne garde rien n’est pas ouvert, un dossier utile l’est toujours', (t) => {
  const d = projet({
    '.gitignore': 'donnees/\nsorties/\n',
    'donnees/profil/cache/x.js': 'a', 'donnees/depot/y.js': 'a',
    'sorties/ancien/garde.js': 'a', 'sorties/ancien/jete.js': 'a', 'sorties/autre/z.js': 'a',
    'Src/Été/profond/a.js': 'a', 'modules/imbrique/src/b.js': 'a', 'modules/imbrique/tmp/c.js': 'a',
    'modules/imbrique/.gitignore': 'tmp/\n',
  });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  git(d, 'init', '-q');
  git(path.join(d, 'donnees/depot'), 'init', '-q');       // dépôt dans un dossier ignoré : ignoré aussi
  git(path.join(d, 'modules/imbrique'), 'init', '-q');
  git(d, 'add', '-f', 'sorties/ancien/garde.js');         // suivi au fond d'un dossier ignoré : gardé

  const ouverts = [], lire = fs.readdirSync;
  t.mock.method(fs, 'readdirSync', (dossier, ...reste) => {
    ouverts.push(path.relative(d, dossier).replaceAll('\\', '/'));
    return lire(dossier, ...reste);
  });
  const { fichiers, comptes } = lister(d);
  assert.deepEqual(fichiers.map((f) => f.chemin), ['Src/Été/profond/a.js', 'modules/imbrique/src/b.js', 'sorties/ancien/garde.js']);
  assert.deepEqual(ouverts, ['', 'Src', 'Src/Été', 'Src/Été/profond', 'modules', 'modules/imbrique', 'modules/imbrique/src', 'sorties', 'sorties/ancien']);
  assert.equal(comptes.dossiersGit, 3, 'donnees/, sorties/autre/ et modules/imbrique/tmp/');
  assert.equal(comptes.gitignore, 1, 'sorties/ancien/jete.js');
});

test('Parcours : un .gitignore en liste blanche (« * » puis « !src/ ») est respecté à la racine du dépôt', (t) => {
  const d = projet({ '.gitignore': '*\n!src/\n!src/**\n', 'src/a.js': 'a', 'brouillon.js': 'a' });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  git(d, 'init', '-q');
  assert.deepEqual(lister(d).fichiers.map((f) => f.chemin), ['src/a.js']);
});

// Un fichier mal formé ou très chargé ne doit pas figer le démarrage : le temps d'analyse reste
// proportionnel à sa taille. Chaque cas prenait de 8 s à plusieurs minutes quand il croissait au carré ;
// le délai est large pour ne rien devoir à la vitesse de la machine.
test('analyse : linéaire sur les fichiers mal formés ou très chargés', () => {
  const repete = (s, tete = '') => tete + s.repeat(Math.ceil(400000 / s.length));
  const cas = [
    ...['export {a} ', 'export a ', 'import a ', 'import {', 'function f(){ ', 'function f(', 'function f():', 'class A { ', 'class A ', 'class A {\na<'].map((u) => ['js', u, repete(u)]),
    ['js', 'blancs après function', 'function' + ' '.repeat(400000) + 'x'],
    ['js', 'lignes vides en classe', repete('\n', 'class A {\n') + '}'],
    ...['class A{ ', 'class A ', 'function a(){ ', '->group(', 'abstract '].map((u) => ['php', u, repete(u, '<?php\n')]),
    ['php', 'classes équilibrées', repete('class A{function m(){}}\n', '<?php\n')],
    ...['<a ', '<div ', '<a-', '<script ', '<div></p>'].map((u) => ['html', u, repete(u)]),
    ['vue', '<script>', repete('<script>')],
    ['vue', '<!--', repete('<!--', '<a>')],
    ['vue', '<template ', repete('<template ')],
    ['vue', 'src sans guillemet fermant', '<script ' + repete(' src="') + '></script>'],
    ['py', 'from a import (', repete('from a import (\n')],
    ['py', 'modèles sans corps', repete('class X(models.Model):\n')],
    ['php', 'créations sans corps', repete("Schema::create('x', ", '<?php\n')],
    ['prisma', 'modèles non fermés', repete('model X {\n')],
    ['prisma', 'relations non fermées', repete('@relation(', 'model X { parent X ') + '}'],
  ];
  for (const [langue, nom, texte] of cas) {
    const debut = performance.now();
    extraire(langue, texte);
    const ms = performance.now() - debut;
    assert.ok(ms < 5000, `${langue} « ${nom} » : ${Math.round(ms)} ms`);
  }
});

test('analyse : un en-tête de classe très long et une méthode sur la ligne de l\'accolade comptent', () => {
  const generiques = Array.from({ length: 200 }, (_, i) => `T${i}`).join(',\n  ');
  const ts = extraire('ts', `class A<\n  ${generiques}\n> { m() {} }\nclass B { constructor() {} x = () => 1 }\n`);
  assert.equal(ts.classes, 2);
  assert.equal(ts.methodes, 2);
});

test('Python : « Classe » ou « Fonctions » selon ce qui domine dans le fichier', () => {
  const lire = (src) => { const e = extraire('py', src); return [classer('app/outil.py', 'py', e).kind, e.classes, e.methodes, e.fonctions]; };
  const donnees = (n) => `@dataclass\nclass Donnee${n}:\n    prix: int = 0\n`;
  const fonctions = (n) => Array.from({ length: n }, (_, i) => `def f${i}():\n    pass\n`).join('');
  const riche = 'class Panier:\n    def ajouter(self): pass\n    async def vider(self): pass\n';
  assert.deepEqual(lire(donnees(1) + fonctions(33)), ['functions', 1, 0, 33]);
  assert.deepEqual(lire(riche + fonctions(1)), ['class', 1, 2, 1]);
  assert.deepEqual(lire(donnees(1) + donnees(2)), ['class', 2, 0, 0]);
  assert.deepEqual(lire(donnees(1) + donnees(2) + fonctions(1)), ['class', 2, 0, 1]);
  assert.deepEqual(lire(riche + fonctions(3)), ['class', 1, 2, 3], 'à égalité, la classe l’emporte');
  assert.deepEqual(lire(fonctions(1)), ['functions', 0, 0, 1]);
  // Une fonction écrite dans une fonction ou une méthode ne compte pas ; sous un « if », elle compte.
  assert.deepEqual(lire('class A:\n    def m(self):\n        def interne(): pass\ndef deco(f):\n    def enveloppe(): pass\n    def autre(): pass\nif X:\n    def g(): pass\n'), ['class', 1, 1, 2]);
});

test('JavaScript et PHP : « Classe » ou « Fonctions » selon ce qui domine dans le fichier', () => {
  const lire = (langue, src) => { const e = extraire(langue, src), g = classer(`src/server/outil.${langue}`, langue, e); return [g.layer, g.kind, e.classes, e.methodes, e.fonctions]; };
  const erreur = 'export class ErreurDossier extends Error {}\n', riche = 'export class Panier {\n  ajouter() { return 1; }\n  vider() { return 0; }\n}\n';
  const fonctions = (n) => Array.from({ length: n }, (_, i) => (i % 2 ? `export const f${i} = () => ${i};\n` : `export function f${i}() { return ${i}; }\n`)).join('');
  assert.deepEqual(lire('js', erreur + fonctions(8)), ['server', 'functions', 1, 0, 8]);
  assert.deepEqual(lire('js', riche + fonctions(1)), ['server', 'class', 1, 2, 1]);
  assert.deepEqual(lire('js', riche + fonctions(3)), ['server', 'class', 1, 2, 3], 'à égalité, la classe l’emporte');
  assert.deepEqual(lire('js', erreur), ['server', 'class', 1, 0, 0]);
  const php = (n) => '<?php\nclass Service {\n  public function lire() { return 1; }\n}\n' + Array.from({ length: n }, (_, i) => `function f${i}() { return ${i}; }\n`).join('');
  assert.deepEqual(lire('php', php(6)), ['server', 'functions', 1, 1, 6]);
  assert.deepEqual(lire('php', php(1)), ['server', 'class', 1, 1, 1]);
});

test('Python : tests comptés dans les classes et en « async def », pas les méthodes applicatives', () => {
  const tests = (src) => extraire('py', src).tests;
  assert.equal(tests(`class TestA(unittest.TestCase):
    def test_un(self):
        def test_interne(): pass
    @patch('x')
    def test_deux(self): pass
    async def test_trois(self): pass
`), 3);
  assert.equal(tests('async def test_x():\n    pass\ndef test_y():\n    pass\n'), 2);
  assert.equal(tests('class PanierTests(\n    SimpleTestCase,\n):\n    def test_a(self): pass\n    def test_b(self): pass\n'), 2);
  // Ni « test_connection » d'une classe ordinaire, ni « test_func » d'une vue Django ne font un fichier de tests.
  assert.equal(tests('class Base:\n    def test_connection(self): pass\nclass Vue(UserPassesTestMixin, View):\n    def test_func(self): return True\n'), 0);
  // Un essai à la main sous « if __name__ » n'en est pas un ; sous un autre « if », si.
  assert.equal(tests('class Zone:\n    def lire(self): pass\nif __name__ == "__main__":\n    def test_zone(): pass\n'), 0);
  assert.equal(tests('def aide():\n    pass\nif X:\n    def test_zone(): pass\n'), 1);
  assert.equal(tests('class TestVide:\n    pass\n'), 1);
});
