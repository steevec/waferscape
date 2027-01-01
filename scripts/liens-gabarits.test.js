import assert from 'node:assert/strict';
import test from 'node:test';
import { EXTENSIONS, extraire } from '../analyzer/scan.js';
import { construireLiens } from '../analyzer/liens.js';

function liensDe(fichiers) {
  const recs = Object.entries(fichiers).map(([chemin, texte], n) => {
    const langue = EXTENSIONS[chemin.split('.').at(-1)];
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

test('Symfony : appels, attributs et vues Blade coexistent sans suivre les noms calculés', () => {
  assert.deepEqual(liensDe({
    'src/Page.php': '<?php use Symfony\\Bridge\\Twig\\Attribute\\Template as Vue; class Page {' +
      '#[Vue(template: "a.twig")] #[Template("b.twig")] public function page() {' +
      '$this->render("d/c.html.twig", []); $twig->renderView("d.twig"); view("menu");' +
      '$this->render("non.twig" . $suffixe); /* $this->render("non.twig"); */ }}',
    'templates/a.twig': '<p/>', 'templates/b.twig': '<p/>', 'templates/d/c.html.twig': '<p/>',
    'templates/d.twig': '<p/>', 'templates/non.twig': '<p/>', 'resources/views/menu.blade.php': '<p/>',
  }), [
    'include src/Page.php > resources/views/menu.blade.php',
    'include src/Page.php > templates/a.twig',
    'include src/Page.php > templates/b.twig',
    'include src/Page.php > templates/d.twig',
    'include src/Page.php > templates/d/c.html.twig',
  ]);
});

test('Twig : directives et fonctions dans les blocs, HTML et scripts en dehors', () => {
  const e = extraire('html', `
    {% extends "base.twig" %}{%- include 'a.twig' with {x: 1} -%}
    {% embed 'b.twig' %}{% endembed %}{% import 'c.twig' as c %}{% from 'd.twig' import d %}
    {{ include('e.twig', {x: 1}) }}{% set f = include("f.twig") %}
    {# {{ include("non.twig") }} #}<!-- {% include 'non.twig' %} -->
    {{ include('non.twig' ~ nom) }}{{ "include('non.twig') <form>" }}
    <main>include('non.twig')</main><script src="oui.js"></script>
  `, 'page.html.twig');
  assert.deepEqual(e.gabarits, ['base.twig', 'a.twig', 'b.twig', 'c.twig', 'd.twig', 'e.twig', 'f.twig']);
  assert.equal(e.balises, 2);
  assert.deepEqual(e.scripts, ['oui.js']);
  assert.deepEqual(liensDe({
    'templates/blog/page.twig': "{{ include('menu.twig') }}", 'templates/menu.twig': '<nav/>',
  }), ['include templates/blog/page.twig > templates/menu.twig']);
});

test('Express et EJS : vues locales à l’application, inclusions relatives au gabarit', () => {
  assert.deepEqual(liensDe({
    'a/src/app.ts': 'res.render("blog/page", {}); response.render("menu.ejs"); res.render("non" + id); // res.render("non")',
    'a/views/blog/page.ejs': '<%- include("../menu") %><%= include("pied.ejs", {}) %>',
    'a/views/blog/pied.ejs': '<p/>', 'a/views/menu.ejs': '<nav/>', 'a/views/non.ejs': '<p/>',
    'b/views/blog/page.ejs': '<p/>', 'b/views/menu.ejs': '<nav/>',
  }), [
    'include a/src/app.ts > a/views/blog/page.ejs',
    'include a/src/app.ts > a/views/menu.ejs',
    'include a/views/blog/page.ejs > a/views/blog/pied.ejs',
    'include a/views/blog/page.ejs > a/views/menu.ejs',
  ]);
});

test('EJS : commentaires, chaînes et code sans effet sur la page ni les inclusions', () => {
  const e = extraire('html', `
    <%# include('non') %><% // include('non') %><% const x = "include('non') <form>"; %>
    <%- include('non' + id) %><p>include('non')</p><% if (a < b) { %><b/><% } %>
  `, 'page.ejs');
  assert.equal(e.gabarits, undefined);
  assert.equal(e.balises, 2);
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
  assert.equal(extraire('html', '{% include'.repeat(20000), 'page.twig').gabarits, undefined);
  assert.equal(extraire('html', '<%- include('.repeat(20000), 'page.ejs').gabarits, undefined);
  assert.equal(extraire('py', 'render('.repeat(20000)).gabarits, undefined);
});
