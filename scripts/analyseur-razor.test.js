// Contrôles des écrans Razor (.razor, .cshtml), lus avec C# (analyzer/langages/razor.js).
// Chaque projet est écrit pour l'occasion dans un dossier temporaire.

import './francais.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyser } from '../analyzer/analyze.js';
import { classer } from '../analyzer/classer.js';
import { extraire } from '../analyzer/scan.js';

function modele(t, arbre) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-razor-'));
  t.after(() => fs.rmSync(racine, { recursive: true, force: true }));
  for (const [rel, contenu] of Object.entries(arbre)) {
    const cible = path.join(racine, rel);
    fs.mkdirSync(path.dirname(cible), { recursive: true });
    fs.writeFileSync(cible, contenu);
  }
  return analyser(racine, { cache: false });
}
// Liens du modèle : « de > vers », par nom de fichier, triés.
const liens = (m) => {
  const nom = new Map(m.elements.map((e) => [e.id, e.name]));
  return m.links.map((l) => `${nom.get(l.from)} > ${nom.get(l.to)}`).sort();
};
const lire = (texte, chemin = 'Ecran.razor') => extraire('cs', texte, chemin);
const genre = (chemin, texte = '<p></p>') => { const { layer, kind } = classer(chemin, 'cs', lire(texte, chemin)); return `${layer}/${kind}`; };

test('Razor : le code est trié des balises, des commentaires et du texte', () => {
  const e = lire(`@page "/panier"
@inject ServicePanier Panier
@* <Cache /> @Secret.Lire() *@
<!-- <Cache2 /> -->
<h1 title="Faux.Type">Écrire à nom@Domaine.fr, 10 @@Compte.Lire</h1>
<Ligne Etat="Etat.Ouvert" Texte="Titre. Simple" @onclick="() => Outil.Agir()" TItem="Produit" />
@if (Panier.Vide) { <p>Rien pour new Fantome()</p> } else if (Droits.Ok) { <Total Valeur="@Calcul.Somme(1)" /> }
@foreach (var l in Lignes.Toutes("</p> } @{")) {
    // <Commentaire />
    <li>@l.Nom</li>
}
@code {
  Brouillon? brouillon;
  bool Petit(int a, int b) => a < b;
  RenderFragment Vue() => @<Pied />;
}
<Apres />`);
  assert.deepEqual([...e.composants].sort(), ['Apres', 'Ligne', 'Pied', 'Total']);
  for (const n of ['ServicePanier', 'Etat.Ouvert', 'Outil.Agir', 'Produit', 'Droits.Ok', 'Calcul.Somme', 'Lignes.Toutes', 'Brouillon']) assert.ok(e.emploie.includes(n), n);
  for (const n of e.emploie) assert.doesNotMatch(n, /Faux|Domaine|Compte|Secret|Titre|Fantome|Panier\.Vide/);
  assert.equal(e.pages, 1);
  assert.equal(e.evenements, 1);
  assert.equal(e.classes, 0, 'la classe de l’écran n’est écrite nulle part');
  assert.equal(e.lignes, 17);
  assert.deepEqual(JSON.parse(JSON.stringify(e)), e, 'le relevé va dans le cache, en JSON');
});

test('Razor : page si l’écran a une adresse ou si un contrôleur le rend, composant sinon', () => {
  assert.equal(genre('App/Pages/Accueil.razor', '@page "/"\n<p></p>'), 'interface/page');
  assert.equal(genre('App/Pages/Accueil.razor', '@attribute [Route("/")]\n<p></p>'), 'interface/page');
  assert.equal(genre('App/Pages/Bouton.razor'), 'front/component');
  assert.equal(genre('Web/Views/Home/Index.cshtml'), 'interface/page');
  assert.equal(genre('Web/Views/Home/_Ligne.cshtml'), 'front/component');
  assert.equal(genre('Web/Views/Shared/Erreur.cshtml'), 'front/component');
  assert.equal(genre('Web/Pages/Index.cshtml', '@page\n<p></p>'), 'interface/page');
});

test('Razor : composants, types injectés, _Imports et code associé', (t) => {
  const m = modele(t, {
    'src/Web/Web.csproj': '<Project><PropertyGroup><RootNamespace>eBoutique.Web</RootNamespace></PropertyGroup></Project>',
    'src/Web/_Imports.razor': '@using eBoutique.Services\n@using eBoutique.Web.Partage',
    'src/Web/Partage/Bouton.razor': '<button @onclick="Agir">@Texte</button>\n@code { void Agir() { } }',
    'src/Web/Partage/Bouton.razor.cs': 'namespace eBoutique.Web.Partage;\npublic partial class Bouton { }',
    'src/Web/Pages/Accueil.razor': '@page "/"\n@inject Panier Panier\n@inject eBoutique.Stock.Reserve Reserve\n<Bouton /><eBoutique.Web.Autre.Carte /><Inconnu />',
    'src/Web/Autre/Carte.razor': '<p>Panier</p>',
    'src/Services/Panier.cs': 'namespace eBoutique.Services;\npublic class Panier { }',
    'src/Services/Reserve.cs': 'namespace eBoutique.Stock;\npublic class Reserve { }',
    'hors/Seul.razor': '@inject Panier Panier\n<Bouton />',
  });
  assert.deepEqual(liens(m), [
    'Accueil.razor > Bouton.razor', 'Accueil.razor > Carte.razor', 'Accueil.razor > Panier.cs', 'Accueil.razor > Reserve.cs',
    'Bouton.razor > Bouton.razor.cs',
  ], '_Imports.razor ne vaut que pour son dossier');
});

test('Razor : modèle, vues partielles, mise en page et ressources d’une vue', (t) => {
  const m = modele(t, {
    'Web/Web.csproj': '<Project />',
    'Web/Models/Compte.cs': 'namespace Web.Models;\npublic class Compte { }',
    'Web/Views/_ViewImports.cshtml': '@using Web.Models',
    'Web/Views/_ViewStart.cshtml': '@{\n    Layout = "_Cadre";\n}',
    'Web/Views/Shared/_Cadre.cshtml': '<link rel="stylesheet" href="~/css/site.css"><script src="~/js/site.js?v=2"></script>@RenderBody()',
    'Web/Views/Home/Index.cshtml': '@model Compte\n<partial name="_Ligne" />\n@await Html.PartialAsync("_Pied")\n@Html.Raw("_Cadre")',
    'Web/Views/Home/_Ligne.cshtml': '<p>@Model.Nom</p>',
    'Web/Views/Shared/_Pied.cshtml': '<p></p>',
    'Web/wwwroot/css/site.css': 'p { color: red }',
    'Web/wwwroot/js/site.js': 'export const a = 1;',
  });
  assert.deepEqual(liens(m), [
    'Index.cshtml > Compte.cs', 'Index.cshtml > _Ligne.cshtml', 'Index.cshtml > _Pied.cshtml',
    '_Cadre.cshtml > site.css', '_Cadre.cshtml > site.js', '_ViewStart.cshtml > _Cadre.cshtml',
  ]);
});

test('Razor : une balise qui nomme un paramètre ou un homonyme ne lie rien', (t) => {
  const m = modele(t, {
    'A/A.csproj': '<Project />',
    'A/Page.razor': '@using A.Un\n@using A.Deux\n<Entete>Texte</Entete><Carte />',
    'A/Entete.cs': 'namespace A;\npublic class Entete { }',
    'A/Un/Carte.razor': '<p></p>',
    'A/Deux/Carte.razor': '<p></p>',
  });
  assert.deepEqual(liens(m), []);
});

// Même exigence que pour les autres langues : le temps reste proportionnel à la taille.
test('Razor : linéaire sur les fichiers mal formés ou très chargés', () => {
  const unites = ['@', '@(', '@{', '@{ <p>', '@if (a) { ', '@if (a) { <p>', '@if (a) { } else ', '@do { } while ', '@code {', '@section A {', '@a.b', '@a.b(', '@a[', '@await a.b(', '@@', '@*', '@{ @* ', '@: ', '@{ @:a\n',
    '<', '<a', '<a ', '<a b="', '<a b=\'@', '<A B="@(', '<A B="C.D" ', '<p>', '</p>', '<!--', '@{ <!--', '<script>', '<style>', '@{ <script>', '@{ "', '@{ $"{', '@{ @"', "@{ '", '@{ """', '@{ /*', '@{ //', '@{ #',
    '@using A\n', '@inject A B\n', '@model ', '@inherits A\n', '@page "/"\n', '@attribute [A]\n', '@{ @model A\n', '<partial name="a" />', '@Html.Partial("a")', 'Layout = "a"', '@{ Layout = "a"; ', '{', '}', '(', 'a ', 'a@b.fr ', 'TItem="A" ', ' ', '\n'];
  for (const [nom, debutCode] of [['Z.razor', ''], ['Z.razor', '@code {\n'], ['Z.cshtml', '']]) for (const u of unites) {
    const texte = debutCode + u.repeat(Math.ceil(120000 / u.length)), debut = performance.now();
    lire(texte, nom);
    const ms = performance.now() - debut;
    assert.ok(ms < 3000, `${nom}, « ${debutCode}${u} » : ${Math.round(ms)} ms`);
  }
});

test('Razor : l’adresse écrite en entier d’un écran est relevée, jusque dans le modèle', (t) => {
  const texte = '@page "/panier/{Id:int}"\n@page "/cart"\n@attribute [Route("/basket")]\n<p></p>';
  assert.deepEqual(lire(texte).chemins, ['/panier/{Id:int}', '/cart', '/basket']);
  for (const sans of ['<p></p>', '@page\n<p></p>', '@page "{id}"\n<p></p>', '@attribute [Route(Adresses.Panier)]\n<p></p>']) assert.equal(lire(sans).chemins?.length || 0, 0, sans);
  const m = modele(t, { 'App/Pages/Panier.razor': texte });
  assert.deepEqual(m.elements.find((e) => e.name === 'Panier.razor').routes, ['/panier/{Id:int}', '/cart', '/basket']);
});
