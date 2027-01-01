import assert from 'node:assert/strict';
import test from 'node:test';
import { extraire } from '../analyzer/scan.js';
import { construireLiens } from '../analyzer/liens.js';

function liensDe(fichiers) {
  const recs = Object.entries(fichiers).map(([chemin, texte], n) => {
    const langue = chemin.split('.').at(-1);
    return { chemin, langue, n, e: extraire(langue, texte, chemin) };
  });
  const { liens } = construireLiens({ recs, tables: [], aliasTs: [] });
  const chemin = id => recs[Number(id.slice(1))].chemin;
  return liens.map(l => `${l.kind} ${chemin(l.from)} > ${chemin(l.to)}`).sort();
}

test('Laravel : le contrôleur affiche une vue qui étend et inclut d’autres vues', () => {
  assert.deepEqual(liensDe({
    'app/Page.php': `<?php view('pages.home'); View::make("pages.home"); response()->view('pages.home');`,
    'resources/views/pages/home.blade.php': `@extends('base') @include('nav') <x-menu.item />`,
    'resources/views/base.blade.php': '<main/>',
    'resources/views/nav.blade.php': '<nav/>',
    'resources/views/components/menu/item.blade.php': '<li/>',
  }), [
    'include app/Page.php > resources/views/pages/home.blade.php',
    'include resources/views/pages/home.blade.php > resources/views/base.blade.php',
    'include resources/views/pages/home.blade.php > resources/views/components/menu/item.blade.php',
    'include resources/views/pages/home.blade.php > resources/views/nav.blade.php',
  ]);
});

test('Blade : arguments conditionnels, liste de repli, commentaires et noms calculés', () => {
  const e = extraire('php', `
    <?php View::make('a'); response()->view('b'); // view('non')
    view('non' . $id); $s = "view('non')"; ?>
    @includeIf("c") @includeWhen(ok($x, 'a,b'), 'd', $data)
    @includeUnless($x['clé'], 'e') @includeFirst(['f', "g"], $data)
    @each('h', $items, 'item') @component('i') @endcomponent
    {{-- @include('non') <x-non /> --}} @@extends('non')
    @include('notifications::non') @include("non.$id") @include('non' . $id)
  `, 'exemple.blade.php');
  assert.deepEqual(e.gabarits, [...'abcdefghi'].map(n => n + '.blade.php'));
  assert.equal(extraire('php', "@include('non')", 'page.php').gabarits, undefined);
});

test('Django et Flask : appels imbriqués et attribut, sans docstrings ni expressions', () => {
  const e = extraire('py', `
render(req(a, b), 'a.html', context)
TemplateResponse(req, "b.html")
render_template('c.html')
get_template('d.html')
render_to_string('e.html')
template_name = "pages/f.html" # page
"""render_template('non.html')"""
# template_name = 'non.html'
render_template(f"{nom}.html")
template_name = 'non' + suffix
render(req, 'non' + suffix)
  `);
  assert.deepEqual(e.gabarits, ['a.html', 'b.html', 'c.html', 'd.html', 'e.html', 'pages/f.html']);
});

test('Django et Jinja : héritage, inclusions et macros hors commentaires', () => {
  const e = extraire('html', `
    {% extends "base.html" %}{%- include 'a.html' with context -%}
    {% import 'b.html' as b %}{% from 'c.html' import c %}
    {# {% include 'non.html' %} #}<!-- {% extends 'non.html' %} -->
    {% comment %}{% include 'non.html' %}{% endcomment %}
    {% include 'non.html' ~ suffix %}{% include nom %}
  `);
  assert.deepEqual(e.gabarits, ['base.html', 'a.html', 'b.html', 'c.html']);
});

test('les homonymes restent dans leur application et les chemins ambigus sont écartés', () => {
  assert.deepEqual(liensDe({
    'a/views.py': 'template_name = "page.html"',
    'b/templates/home.html': "{% extends 'page.html' %}",
    'c/views.py': "render_template('page.html')",
    'a/templates/page.html': '<p/>',
    'b/templates/page.html': '<p/>',
    'c/page.html': '<p/>',
    'a/app/Page.php': "<?php view('page');",
    'a/resources/views/page.blade.php': '<p/>',
    'b/resources/views/page.blade.php': '<p/>',
  }), [
    'include a/app/Page.php > a/resources/views/page.blade.php',
    'include a/views.py > a/templates/page.html',
    'include b/templates/home.html > b/templates/page.html',
  ]);
});

test('des ouvertures répétées sans fermeture ne font pas relire la suite du fichier', () => {
  assert.equal(extraire('php', '@includeWhen('.repeat(20000), 'page.blade.php').gabarits, undefined);
  assert.equal(extraire('html', '{# {% include'.repeat(20000)).gabarits, undefined);
  assert.equal(extraire('py', 'render('.repeat(20000)).gabarits, undefined);
});
